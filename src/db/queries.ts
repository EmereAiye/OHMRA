import crypto from 'node:crypto';
import { and, asc, desc, eq, lte, ne, or, sql } from 'drizzle-orm';
import { db } from './index.ts';
import {
  adminConfig,
  deposits,
  investmentCycles,
  investmentPools,
  notifications,
  referralCommissions,
  transactions,
  users,
  withdrawals,
} from './schema.ts';

const REGISTRATION_BONUS_NGN = 1500;
const REFERRAL_SIGNUP_BONUS_NGN = 1500;
const MIN_WITHDRAWAL_ELIGIBILITY_NGN = 20000;
const MAX_UNLOCKED_MACHINE_NGN = 39999;
const LOCKED_GENERATOR_TIER_IDS = new Set(['gen_40k', 'gen_80k', 'gen_150k']);
const PRIMARY_OWNER_EMAIL = 'emmymasterwise@gmail.com';

function assertUnlockedGeneratorTier(tierId: string, amount: number): void {
  if (LOCKED_GENERATOR_TIER_IDS.has(tierId) || amount > MAX_UNLOCKED_MACHINE_NGN) {
    throw new BusinessRuleError(
      'The ₦40,000, ₦80,000, and ₦150,000 generator plans are locked (Coming Soon). Please start with ₦5,000, ₦10,000, or ₦20,000.',
      400
    );
  }
}

export function sanitizeUser<T extends { passwordHash?: string }>(user: T): Omit<T, 'passwordHash'> {
  const { passwordHash: _omitted, ...safe } = user;
  return safe;
}

function makeId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function makeReferralCode(): string {
  return `GEN-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function formatNairaDb(amount: number): string {
  return `₦${amount.toLocaleString('en-NG', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export class BusinessRuleError extends Error {
  statusCode: number;
  constructor(message: string, statusCode = 400) {
    super(message);
    this.statusCode = statusCode;
  }
}

export async function getActiveGeneratorTiers() {
  try {
    return await db
      .select()
      .from(investmentPools)
      .where(eq(investmentPools.isActive, true))
      .orderBy(asc(investmentPools.minAmount));
  } catch (error) {
    console.error('Failed to fetch generator tiers:', error);
    throw new Error('Unable to load generator machine tiers. Please try again later.', { cause: error });
  }
}

export function resolveTierForAmount(
  amount: number,
  tiers: Awaited<ReturnType<typeof getActiveGeneratorTiers>>
) {
  if (!tiers.length) return null;
  const sorted = [...tiers].sort((a, b) => a.minAmount - b.minAmount);
  const directMatch = sorted.find((t) => amount >= t.minAmount && amount <= t.maxAmount);
  if (directMatch) return directMatch;
  if (amount >= sorted[sorted.length - 1].minAmount) return sorted[sorted.length - 1];
  return null;
}

export async function getOrCreateInvestor(
  uid: string,
  email: string,
  fullName: string,
  referralCodeParam?: string
) {
  try {
    const existing = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    if (existing.length > 0) {
      const current = existing[0];
      if (!current.referralCode || current.email !== email) {
        const updated = await db
          .update(users)
          .set({
            email,
            referralCode: current.referralCode || makeReferralCode(),
          })
          .where(eq(users.uid, uid))
          .returning();
        return updated[0];
      }
      return current;
    }

    const cleanRef = (referralCodeParam || '').trim().toUpperCase();

    const result = await db.transaction(async (tx) => {
      const existingInTx = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
      if (existingInTx.length > 0) {
        return existingInTx[0];
      }

      let referrerUid = '';
      if (cleanRef) {
        const [refUser] = await tx
          .select({ uid: users.uid })
          .from(users)
          .where(and(eq(users.referralCode, cleanRef), ne(users.uid, uid)))
          .limit(1);
        if (refUser) {
          referrerUid = refUser.uid;
        }
      }

      const newRefCode = makeReferralCode();
      const inserted = await tx
        .insert(users)
        .values({
          uid,
          email,
          fullName: fullName || email.split('@')[0] || 'Investor',
          phone: '',
          role: 'investor',
          status: 'active',
          bonusBalance: REGISTRATION_BONUS_NGN,
          hasPurchasedMachine: false,
          referralCode: newRefCode,
          referredBy: referrerUid,
        })
        .returning();

      await tx.insert(notifications).values({
        id: makeId('ntf'),
        userId: uid,
        title: '₦1,500 Registration Bonus Credited',
        message:
          'Welcome! A ₦1,500.00 registration bonus has been added to your Bonus Ledger. Buy your first generator to start your mining journey and unlock withdrawal eligibility after mining completes (min. ₦20,000.00).',
        category: 'account',
        isRead: false,
      });

      if (referrerUid) {
        const [referrer] = await tx.select().from(users).where(eq(users.uid, referrerUid)).limit(1);
        if (referrer) {
          const newRefAvailable = Math.round((referrer.availableBalance + REFERRAL_SIGNUP_BONUS_NGN) * 100) / 100;
          const newRefTotal = Math.round((referrer.totalReferralEarnings + REFERRAL_SIGNUP_BONUS_NGN) * 100) / 100;

          await tx
            .update(users)
            .set({
              availableBalance: newRefAvailable,
              totalReferralEarnings: newRefTotal,
            })
            .where(eq(users.uid, referrer.uid));

          await tx.insert(transactions).values({
            id: makeId('tx'),
            userId: referrer.uid,
            type: 'referral_bonus',
            amount: REFERRAL_SIGNUP_BONUS_NGN,
            direction: 'credit',
            balanceAfter: newRefAvailable,
            referenceId: uid,
            description: `₦1,500 referral bonus for inviting ${fullName || email}`,
            status: 'completed',
          });

          await tx.insert(notifications).values({
            id: makeId('ntf'),
            userId: referrer.uid,
            title: '₦1,500 Referral Bonus Credited',
            message: `${fullName || email} registered using your referral code (${cleanRef}). ₦1,500.00 has been added to your Available Balance, plus you earn 5% mining of what they buy.`,
            category: 'referral',
            isRead: false,
          });
        }
      }

      return inserted[0];
    });

    return result;
  } catch (error) {
    console.error('Failed to upsert investor user:', error);
    throw new Error('Unable to synchronize investor profile. Please try again later.', { cause: error });
  }
}

export async function applyReferralCode(uid: string, rawCode: string) {
  const code = rawCode.trim().toUpperCase();
  if (!code) {
    throw new BusinessRuleError('Please enter a valid referral code.', 400);
  }
  try {
    return await db.transaction(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.uid, uid)).limit(1);
      if (!user) throw new BusinessRuleError('Investor account not found.', 404);
      if (user.referredBy) {
        throw new BusinessRuleError('A referrer is already linked to your account.', 400);
      }
      if (user.hasPurchasedMachine) {
        throw new BusinessRuleError('Referral codes must be applied before your first machine purchase.', 400);
      }

      const [referrer] = await tx
        .select()
        .from(users)
        .where(and(eq(users.referralCode, code), ne(users.uid, uid)))
        .limit(1);

      if (!referrer) {
        throw new BusinessRuleError('Referral code not found. Double-check the code and try again.', 404);
      }

      const [updated] = await tx
        .update(users)
        .set({ referredBy: referrer.uid })
        .where(eq(users.uid, uid))
        .returning();

      const existingBonus = await tx
        .select({ id: transactions.id })
        .from(transactions)
        .where(
          and(
            eq(transactions.userId, referrer.uid),
            eq(transactions.type, 'referral_bonus'),
            eq(transactions.referenceId, uid)
          )
        )
        .limit(1);

      if (existingBonus.length === 0) {
        const newRefAvailable = Math.round((referrer.availableBalance + REFERRAL_SIGNUP_BONUS_NGN) * 100) / 100;
        const newRefTotal = Math.round((referrer.totalReferralEarnings + REFERRAL_SIGNUP_BONUS_NGN) * 100) / 100;

        await tx
          .update(users)
          .set({
            availableBalance: newRefAvailable,
            totalReferralEarnings: newRefTotal,
          })
          .where(eq(users.uid, referrer.uid));

        await tx.insert(transactions).values({
          id: makeId('tx'),
          userId: referrer.uid,
          type: 'referral_bonus',
          amount: REFERRAL_SIGNUP_BONUS_NGN,
          direction: 'credit',
          balanceAfter: newRefAvailable,
          referenceId: uid,
          description: `₦1,500 referral bonus for inviting ${user.fullName || user.email}`,
          status: 'completed',
        });

        await tx.insert(notifications).values({
          id: makeId('ntf'),
          userId: referrer.uid,
          title: '₦1,500 Referral Bonus Credited',
          message: `${user.fullName || user.email} linked your referral code (${code}). ₦1,500.00 has been added to your Available Balance, plus you earn 5% mining of what they buy.`,
          category: 'referral',
          isRead: false,
        });
      }

      return updated;
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to apply referral code:', error);
    throw new Error('Unable to apply referral code.', { cause: error });
  }
}

export async function updateInvestorProfile(uid: string, fullName: string, phone: string) {
  try {
    const updated = await db
      .update(users)
      .set({ fullName, phone })
      .where(eq(users.uid, uid))
      .returning();
    if (!updated.length) {
      throw new BusinessRuleError('Investor account not found.', 404);
    }
    return updated[0];
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to update investor profile:', error);
    throw new Error('Unable to update profile details.', { cause: error });
  }
}

/**
 * Tracks daily mining progress across 3-day (72h) or 5-day (120h) generator
 * lifecycles and pays out the full generation total (plus 5% referral mining
 * commission) ONLY when the full 3-day or 5-day generation completes.
 */
export async function syncActiveGeneratorMachines(targetUid?: string) {
  try {
    const now = new Date();
    const dueCondition = or(
      lte(investmentCycles.nextIntervalAt, now),
      lte(investmentCycles.maturesAt, now)
    );
    const dueQuery = targetUid
      ? and(eq(investmentCycles.userId, targetUid), eq(investmentCycles.status, 'active'), dueCondition)
      : and(eq(investmentCycles.status, 'active'), dueCondition);

    const dueMachines = await db.select().from(investmentCycles).where(dueQuery);

    for (const candidate of dueMachines) {
      await db.transaction(async (tx) => {
        const [machine] = await tx
          .select()
          .from(investmentCycles)
          .where(and(eq(investmentCycles.id, candidate.id), eq(investmentCycles.status, 'active')))
          .limit(1);

        if (!machine) return;
        const totalDays = Math.max(1, machine.totalDays || 3);
        const intervalMs = 24 * 60 * 60 * 1000;
        const startedMs = machine.startedAt.getTime();
        const maturesMs = machine.maturesAt.getTime();
        const nowMs = now.getTime();
        const isCompleted = nowMs >= maturesMs;

        if (!isCompleted) {
          const elapsedDays = Math.min(
            totalDays - 1,
            Math.max(0, Math.floor((nowMs - startedMs) / intervalMs))
          );
          if (elapsedDays > machine.daysCredited) {
            await tx
              .update(investmentCycles)
              .set({
                daysCredited: elapsedDays,
                nextIntervalAt: new Date(startedMs + (elapsedDays + 1) * intervalMs),
                settlementNote: `Mining Day ${elapsedDays}/${totalDays} · Payout credits on full ${totalDays}-day completion`,
              })
              .where(eq(investmentCycles.id, machine.id));
          }
          return;
        }

        const [investor] = await tx
          .select()
          .from(users)
          .where(eq(users.uid, machine.userId))
          .limit(1);
        if (!investor) return;

        const dailyGenerated = machine.dailyYieldAmount || Math.round(machine.principal * 1 * 100) / 100;
        const totalMachineOutput = Math.round(dailyGenerated * totalDays * 100) / 100;

        const newAvailable = Math.round((investor.availableBalance + totalMachineOutput) * 100) / 100;
        const newTotalPnl = Math.round((investor.totalRealizedPnl + totalMachineOutput) * 100) / 100;
        const newLocked = Math.max(0, Math.round((investor.lockedBalance - machine.principal) * 100) / 100);

        await tx
          .update(users)
          .set({
            availableBalance: newAvailable,
            lockedBalance: newLocked,
            totalRealizedPnl: newTotalPnl,
          })
          .where(eq(users.uid, investor.uid));

        await tx.insert(transactions).values({
          id: makeId('tx'),
          userId: investor.uid,
          type: 'machine_generation',
          amount: totalMachineOutput,
          direction: 'credit',
          balanceAfter: newAvailable,
          referenceId: machine.id,
          description: `${machine.poolName} (${machine.machineSize}) — Full ${totalDays}-day (${totalDays * 24}h) generation payout`,
          status: 'completed',
        });

        await tx.insert(notifications).values({
          id: makeId('ntf'),
          userId: investor.uid,
          title: `Full ${totalDays}-day generation paid out`,
          message: `Your ${machine.machineSize} generator completed its full ${totalDays}-day (${totalDays * 24}h) cycle and credited ${formatNairaDb(totalMachineOutput)} to your Available Balance. Buy another generator to start a new cycle.`,
          category: 'cycle',
          isRead: false,
        });

        if (investor.referredBy) {
          const [referrer] = await tx
            .select()
            .from(users)
            .where(eq(users.uid, investor.referredBy))
            .limit(1);

          if (referrer) {
            const commission = Math.round(totalMachineOutput * 0.05 * 100) / 100;
            const newRefAvailable = Math.round((referrer.availableBalance + commission) * 100) / 100;
            const newRefTotal = Math.round((referrer.totalReferralEarnings + commission) * 100) / 100;

            await tx
              .update(users)
              .set({
                availableBalance: newRefAvailable,
                totalReferralEarnings: newRefTotal,
              })
              .where(eq(users.uid, referrer.uid));

            await tx.insert(referralCommissions).values({
              id: makeId('ref'),
              referrerUid: referrer.uid,
              referredUid: investor.uid,
              cycleId: machine.id,
              dayNumber: totalDays,
              machineDailyGenerated: totalMachineOutput,
              commissionAmount: commission,
            });

            await tx.insert(transactions).values({
              id: makeId('tx'),
              userId: referrer.uid,
              type: 'referral_commission',
              amount: commission,
              direction: 'credit',
              balanceAfter: newRefAvailable,
              referenceId: machine.id,
              description: `5% referral mining commission from ${investor.fullName || investor.email} (Full ${totalDays}-day cycle)`,
              status: 'completed',
            });

            await tx.insert(notifications).values({
              id: makeId('ntf'),
              userId: referrer.uid,
              title: '5% Referral Commission Credited',
              message: `You earned ${formatNairaDb(commission)} (5%) from ${investor.fullName || investor.email}'s completed ${totalDays}-day ${machine.machineSize} generation.`,
              category: 'referral',
              isRead: false,
            });
          }
        }

        await tx
          .update(investmentCycles)
          .set({
            daysCredited: totalDays,
            nextIntervalAt: null,
            status: 'settled',
            settledAt: now,
            realizedPnl: totalMachineOutput,
            payoutAmount: totalMachineOutput,
            realizedReturnPct: Math.round((totalMachineOutput / machine.principal) * 100),
            settledBy: `${totalDays * 24}h_full_generation`,
            settlementNote: `Full ${totalDays}-day (${totalDays * 24}h) generation completed and paid out`,
          })
          .where(eq(investmentCycles.id, machine.id));
      });
    }
  } catch (error) {
    console.error('Failed to sync active generator machines:', error);
    throw new Error('Unable to synchronize generator generation cycles.', { cause: error });
  }
}

export async function getInvestorDashboard(
  uid: string,
  email: string,
  fullName: string,
  paystackConfigured: boolean,
  referralCodeParam?: string,
  isOwner = false
) {
  try {
    await getOrCreateInvestor(uid, email, fullName, referralCodeParam);
    await syncActiveGeneratorMachines(uid);

    const [
      userRows,
      tiers,
      userMachines,
      userDeposits,
      userWithdrawals,
      userTransactions,
      userNotifications,
      commissionRows,
      referredRows,
    ] = await Promise.all([
      db.select().from(users).where(eq(users.uid, uid)).limit(1),
      getActiveGeneratorTiers(),
      db
        .select()
        .from(investmentCycles)
        .where(eq(investmentCycles.userId, uid))
        .orderBy(desc(investmentCycles.startedAt)),
      db.select().from(deposits).where(eq(deposits.userId, uid)).orderBy(desc(deposits.createdAt)),
      db
        .select()
        .from(withdrawals)
        .where(eq(withdrawals.userId, uid))
        .orderBy(desc(withdrawals.createdAt)),
      db
        .select()
        .from(transactions)
        .where(eq(transactions.userId, uid))
        .orderBy(desc(transactions.createdAt))
        .limit(100),
      db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, uid))
        .orderBy(desc(notifications.createdAt))
        .limit(50),
      db
        .select({
          id: referralCommissions.id,
          referrerUid: referralCommissions.referrerUid,
          referredUid: referralCommissions.referredUid,
          referredName: users.fullName,
          cycleId: referralCommissions.cycleId,
          dayNumber: referralCommissions.dayNumber,
          machineDailyGenerated: referralCommissions.machineDailyGenerated,
          commissionAmount: referralCommissions.commissionAmount,
          createdAt: referralCommissions.createdAt,
        })
        .from(referralCommissions)
        .innerJoin(users, eq(referralCommissions.referredUid, users.uid))
        .where(eq(referralCommissions.referrerUid, uid))
        .orderBy(desc(referralCommissions.createdAt))
        .limit(50),
      db
        .select({
          uid: users.uid,
          fullName: users.fullName,
          email: users.email,
          hasPurchasedMachine: users.hasPurchasedMachine,
          createdAt: users.createdAt,
        })
        .from(users)
        .where(eq(users.referredBy, uid))
        .orderBy(desc(users.createdAt)),
    ]);

    const user = userRows[0];
    const unreadNotifications = userNotifications.filter((n) => !n.isRead).length;

    return {
      user: sanitizeUser(user),
      tiers,
      machines: userMachines,
      deposits: userDeposits,
      withdrawals: userWithdrawals,
      transactions: userTransactions,
      notifications: userNotifications,
      referralCommissions: commissionRows,
      referredUsers: referredRows,
      unreadNotifications,
      paystackConfigured,
      isOwner,
    };
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to load investor dashboard:', error);
    throw new Error('Unable to load investor dashboard data.', { cause: error });
  }
}

export async function createPendingPaystackMachine(
  userId: string,
  rawAmount: number,
  paymentReference: string,
  paystackUrl: string
) {
  try {
    const amount = Math.round(rawAmount * 100) / 100;
    const tiers = await getActiveGeneratorTiers();
    const tier = resolveTierForAmount(amount, tiers);
    if (!tier) {
      throw new BusinessRuleError(
        'Minimum generator machine investment is ₦5,000.00.',
        400
      );
    }
    assertUnlockedGeneratorTier(tier.id, amount);

    const now = new Date();
    const totalDays = Math.max(1, Math.round(tier.cycleHours / 24));
    const endsAt = new Date(now.getTime() + totalDays * 24 * 60 * 60 * 1000);
    const dailyYieldAmount = Math.round(amount * tier.dailyMultiplier * 100) / 100;
    const machineId = makeId('gen');

    const [created] = await db
      .insert(investmentCycles)
      .values({
        id: machineId,
        userId,
        poolId: tier.id,
        poolName: tier.name,
        machineSize: tier.capacityKva,
        principal: amount,
        dailyYieldAmount,
        daysCredited: 0,
        totalDays,
        paymentChannel: 'paystack',
        paymentReference,
        paystackUrl,
        startedAt: now,
        nextIntervalAt: null,
        maturesAt: endsAt,
        status: 'awaiting_payment',
      })
      .returning();

    return { machine: created, tier };
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to create pending Paystack machine:', error);
    throw new Error('Unable to initialize generator machine purchase.', { cause: error });
  }
}

export async function updateMachinePaystackUrl(machineId: string, paystackUrl: string) {
  await db
    .update(investmentCycles)
    .set({ paystackUrl })
    .where(eq(investmentCycles.id, machineId));
}

export async function activatePaidMachine(
  idOrReference: string,
  confirmedBy: string,
  note?: string,
  options?: { expectedUserId?: string; paidAmountKobo?: number }
) {
  try {
    return await db.transaction(async (tx) => {
      const byId = await tx
        .select()
        .from(investmentCycles)
        .where(eq(investmentCycles.id, idOrReference))
        .limit(1);
      const byRef = byId.length
        ? byId
        : await tx
            .select()
            .from(investmentCycles)
            .where(eq(investmentCycles.paymentReference, idOrReference))
            .limit(1);

      const machine = byRef[0];
      if (!machine) {
        throw new BusinessRuleError('Generator machine order not found.', 404);
      }
      if (options?.expectedUserId && machine.userId !== options.expectedUserId) {
        throw new BusinessRuleError('You do not have permission to verify this payment reference.', 403);
      }
      if (
        typeof options?.paidAmountKobo === 'number' &&
        options.paidAmountKobo < Math.round(machine.principal * 100)
      ) {
        throw new BusinessRuleError('Paid Paystack amount does not match the machine principal.', 400);
      }
      if (machine.status !== 'awaiting_payment') {
        return { alreadyActive: true, machine };
      }

      const [user] = await tx.select().from(users).where(eq(users.uid, machine.userId)).limit(1);
      if (!user) {
        throw new BusinessRuleError('Investor account not found.', 404);
      }

      const now = new Date();
      const totalDays = Math.max(1, machine.totalDays || 3);
      const totalHours = totalDays * 24;
      const nextIntervalAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const maturesAt = new Date(now.getTime() + totalHours * 60 * 60 * 1000);

      let newAvailable = user.availableBalance;
      let newBonus = user.bonusBalance;
      let unlockedBonus = 0;

      if (!user.hasPurchasedMachine && user.bonusBalance > 0) {
        unlockedBonus = user.bonusBalance;
        newAvailable = Math.round((newAvailable + unlockedBonus) * 100) / 100;
        newBonus = 0;
      }

      const newLocked = Math.round((user.lockedBalance + machine.principal) * 100) / 100;
      const newDeposited = Math.round((user.totalDeposited + machine.principal) * 100) / 100;

      await tx
        .update(users)
        .set({
          availableBalance: newAvailable,
          lockedBalance: newLocked,
          bonusBalance: newBonus,
          hasPurchasedMachine: true,
          totalDeposited: newDeposited,
        })
        .where(eq(users.uid, user.uid));

      const [updatedMachine] = await tx
        .update(investmentCycles)
        .set({
          status: 'active',
          startedAt: now,
          nextIntervalAt,
          maturesAt,
          settledBy: confirmedBy,
          settlementNote: note || `Paystack confirmed (${machine.paymentReference})`,
        })
        .where(eq(investmentCycles.id, machine.id))
        .returning();

      await tx.insert(transactions).values({
        id: makeId('tx'),
        userId: user.uid,
        type: 'machine_purchase',
        amount: machine.principal,
        direction: 'neutral',
        balanceAfter: user.availableBalance,
        referenceId: machine.id,
        description: `Paystack confirmed: ${machine.poolName} (${machine.machineSize}) · ${totalDays}-day (${totalHours}h) run started`,
        status: 'completed',
      });

      await tx.insert(notifications).values({
        id: makeId('ntf'),
        userId: user.uid,
        title: 'Generator activated · Mining running',
        message: `Your ${machine.machineSize} generator (${formatNairaDb(machine.principal)}) is actively mining for ${totalDays} days (${totalHours} hours). Full payout (${formatNairaDb(machine.dailyYieldAmount * totalDays)}) credits upon completion at ${maturesAt.toLocaleString('en-NG')}.`,
        category: 'cycle',
        isRead: false,
      });

      if (unlockedBonus > 0) {
        await tx.insert(transactions).values({
          id: makeId('tx'),
          userId: user.uid,
          type: 'bonus_unlock',
          amount: unlockedBonus,
          direction: 'credit',
          balanceAfter: newAvailable,
          referenceId: machine.id,
          description: '₦1,500 registration bonus unlocked after first machine purchase',
          status: 'completed',
        });

        await tx.insert(notifications).values({
          id: makeId('ntf'),
          userId: user.uid,
          title: '₦1,500 Registration Bonus Unlocked',
          message:
            'Because you activated your first generator machine, your ₦1,500.00 registration bonus has moved to your Available Balance and is now eligible for withdrawal.',
          category: 'account',
          isRead: false,
        });
      }

      return { alreadyActive: false, machine: updatedMachine };
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to activate paid machine:', error);
    throw new Error('Unable to activate generator machine.', { cause: error });
  }
}

export async function purchaseMachineFromWallet(userId: string, rawAmount: number) {
  try {
    const amount = Math.round(rawAmount * 100) / 100;
    const tiers = await getActiveGeneratorTiers();
    const tier = resolveTierForAmount(amount, tiers);
    if (!tier) {
      throw new BusinessRuleError('Minimum generator machine investment is ₦5,000.00.', 400);
    }
    assertUnlockedGeneratorTier(tier.id, amount);

    return await db.transaction(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.uid, userId)).limit(1);
      if (!user) throw new BusinessRuleError('Investor account not found.', 404);
      if (user.availableBalance < amount) {
        throw new BusinessRuleError('Insufficient available balance. Use Paystack Checkout to fund and start immediately.', 400);
      }

      let newAvailable = Math.round((user.availableBalance - amount) * 100) / 100;
      let newBonus = user.bonusBalance;
      let unlockedBonus = 0;

      if (!user.hasPurchasedMachine && user.bonusBalance > 0) {
        unlockedBonus = user.bonusBalance;
        newAvailable = Math.round((newAvailable + unlockedBonus) * 100) / 100;
        newBonus = 0;
      }

      const newLocked = Math.round((user.lockedBalance + amount) * 100) / 100;

      await tx
        .update(users)
        .set({
          availableBalance: newAvailable,
          lockedBalance: newLocked,
          bonusBalance: newBonus,
          hasPurchasedMachine: true,
        })
        .where(eq(users.uid, userId));

      const now = new Date();
      const totalDays = Math.max(1, Math.round(tier.cycleHours / 24));
      const totalHours = totalDays * 24;
      const nextIntervalAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const maturesAt = new Date(now.getTime() + totalHours * 60 * 60 * 1000);
      const dailyYieldAmount = Math.round(amount * tier.dailyMultiplier * 100) / 100;
      const machineId = makeId('gen');

      const [created] = await tx
        .insert(investmentCycles)
        .values({
          id: machineId,
          userId,
          poolId: tier.id,
          poolName: tier.name,
          machineSize: tier.capacityKva,
          principal: amount,
          dailyYieldAmount,
          daysCredited: 0,
          totalDays,
          paymentChannel: 'wallet',
          paymentReference: `WAL-${machineId.toUpperCase()}`,
          paystackUrl: '',
          startedAt: now,
          nextIntervalAt,
          maturesAt,
          status: 'active',
        })
        .returning();

      await tx.insert(transactions).values({
        id: makeId('tx'),
        userId,
        type: 'machine_purchase',
        amount,
        direction: 'debit',
        balanceAfter: Math.round((user.availableBalance - amount) * 100) / 100,
        referenceId: machineId,
        description: `Purchased ${tier.name} (${tier.capacityKva}) from wallet · ${totalDays}-day (${totalHours}h) run started`,
        status: 'completed',
      });

      await tx.insert(notifications).values({
        id: makeId('ntf'),
        userId,
        title: `${tier.capacityKva} Generator activated`,
        message: `Your ${tier.name} (${formatNairaDb(amount)}) is running for ${totalDays} days (${totalHours} hours). Full payout (${formatNairaDb(dailyYieldAmount * totalDays)}) credits upon completion at ${maturesAt.toLocaleString('en-NG')}.`,
        category: 'cycle',
        isRead: false,
      });

      if (unlockedBonus > 0) {
        await tx.insert(transactions).values({
          id: makeId('tx'),
          userId,
          type: 'bonus_unlock',
          amount: unlockedBonus,
          direction: 'credit',
          balanceAfter: newAvailable,
          referenceId: machineId,
          description: '₦1,500 registration bonus unlocked after first machine purchase',
          status: 'completed',
        });

        await tx.insert(notifications).values({
          id: makeId('ntf'),
          userId,
          title: '₦1,500 Registration Bonus Unlocked',
          message:
            'Your ₦1,500.00 registration bonus is now unlocked in your Available Balance.',
          category: 'account',
          isRead: false,
        });
      }

      return created;
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to purchase machine from wallet:', error);
    throw new Error('Unable to start generator machine from wallet.', { cause: error });
  }
}

export async function activateFreeOwnerMachine(userId: string, rawAmount: number) {
  try {
    const amount = Math.round(rawAmount * 100) / 100;
    const tiers = await getActiveGeneratorTiers();
    const tier = resolveTierForAmount(amount, tiers);
    if (!tier) {
      throw new BusinessRuleError('Minimum generator machine tier is ₦5,000.00.', 400);
    }
    assertUnlockedGeneratorTier(tier.id, amount);

    return await db.transaction(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.uid, userId)).limit(1);
      if (!user) throw new BusinessRuleError('Owner account not found.', 404);

      let newAvailable = user.availableBalance;
      let newBonus = user.bonusBalance;
      let unlockedBonus = 0;

      if (!user.hasPurchasedMachine && user.bonusBalance > 0) {
        unlockedBonus = user.bonusBalance;
        newAvailable = Math.round((newAvailable + unlockedBonus) * 100) / 100;
        newBonus = 0;
      }

      const newLocked = Math.round((user.lockedBalance + amount) * 100) / 100;

      await tx
        .update(users)
        .set({
          availableBalance: newAvailable,
          lockedBalance: newLocked,
          bonusBalance: newBonus,
          hasPurchasedMachine: true,
        })
        .where(eq(users.uid, userId));

      const now = new Date();
      const totalDays = Math.max(1, Math.round(tier.cycleHours / 24));
      const totalHours = totalDays * 24;
      const nextIntervalAt = new Date(now.getTime() + 24 * 60 * 60 * 1000);
      const maturesAt = new Date(now.getTime() + totalHours * 60 * 60 * 1000);
      const dailyYieldAmount = Math.round(amount * tier.dailyMultiplier * 100) / 100;
      const machineId = makeId('gen');

      const [created] = await tx
        .insert(investmentCycles)
        .values({
          id: machineId,
          userId,
          poolId: tier.id,
          poolName: tier.name,
          machineSize: tier.capacityKva,
          principal: amount,
          dailyYieldAmount,
          daysCredited: 0,
          totalDays,
          paymentChannel: 'owner_free',
          paymentReference: `OWN-${machineId.toUpperCase()}`,
          paystackUrl: '',
          startedAt: now,
          nextIntervalAt,
          maturesAt,
          status: 'active',
          settledBy: 'owner_grant',
          settlementNote: 'Owner full-access complimentary activation (₦0.00)',
        })
        .returning();

      await tx.insert(transactions).values({
        id: makeId('tx'),
        userId,
        type: 'machine_purchase',
        amount: 0,
        direction: 'neutral',
        balanceAfter: newAvailable,
        referenceId: machineId,
        description: `Owner free activation: ${tier.name} (${tier.capacityKva}, ${formatNairaDb(amount)} unit) · ${totalDays}-day (${totalHours}h) run started at ₦0.00`,
        status: 'completed',
      });

      await tx.insert(notifications).values({
        id: makeId('ntf'),
        userId,
        title: `${tier.capacityKva} Generator activated (Owner Free)`,
        message: `Complimentary ${tier.name} (${formatNairaDb(amount)} tier) activated at ₦0.00 and running for ${totalDays} days (${totalHours} hours). Full payout (${formatNairaDb(dailyYieldAmount * totalDays)}) credits on completion.`,
        category: 'cycle',
        isRead: false,
      });

      if (unlockedBonus > 0) {
        await tx.insert(transactions).values({
          id: makeId('tx'),
          userId,
          type: 'bonus_unlock',
          amount: unlockedBonus,
          direction: 'credit',
          balanceAfter: newAvailable,
          referenceId: machineId,
          description: '₦1,500 registration bonus unlocked after first machine activation',
          status: 'completed',
        });
      }

      return created;
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to activate free owner machine:', error);
    throw new Error('Unable to activate complimentary owner generator.', { cause: error });
  }
}

export async function createDepositRequest(
  userId: string,
  amount: number,
  channel: string,
  senderBank: string,
  reference: string
) {
  try {
    return await db.transaction(async (tx) => {
      const roundedAmount = Math.round(amount * 100) / 100;
      const [created] = await tx
        .insert(deposits)
        .values({
          id: makeId('dep'),
          userId,
          amount: roundedAmount,
          channel,
          reference,
          senderBank,
          status: 'pending',
        })
        .returning();

      await tx.insert(notifications).values({
        id: makeId('ntf'),
        userId,
        title: 'Deposit submitted for verification',
        message: `Your ${formatNairaDb(roundedAmount)} deposit (${reference}) via ${channel} is awaiting treasury reconciliation.`,
        category: 'deposit',
        isRead: false,
      });

      return created;
    });
  } catch (error) {
    console.error('Failed to create deposit:', error);
    throw new Error('Unable to record deposit submission.', { cause: error });
  }
}

export async function createWithdrawalRequest(
  userId: string,
  rawAmount: number,
  bankName: string,
  accountNumber: string,
  accountName: string
) {
  try {
    const amount = Math.round(rawAmount * 100) / 100;

    return await db.transaction(async (tx) => {
      const [user] = await tx.select().from(users).where(eq(users.uid, userId)).limit(1);
      if (!user) {
        throw new BusinessRuleError('Investor account not found.', 404);
      }
      if (!user.hasPurchasedMachine) {
        throw new BusinessRuleError(
          'Withdrawals are locked until you buy a generator and complete its full mining cycle. Your ₦1,500 registration bonus unlocks upon your first machine purchase.',
          400
        );
      }

      const [completedCycle] = await tx
        .select({ id: investmentCycles.id })
        .from(investmentCycles)
        .where(and(eq(investmentCycles.userId, userId), eq(investmentCycles.status, 'settled')))
        .limit(1);

      if (!completedCycle) {
        throw new BusinessRuleError(
          'Withdrawals are locked until your generator completes its full mining cycle (3 days / 72h or 5 days / 120h).',
          400
        );
      }

      if (amount < MIN_WITHDRAWAL_ELIGIBILITY_NGN) {
        throw new BusinessRuleError(
          'Minimum withdrawal eligibility is ₦20,000.00.',
          400
        );
      }
      if (user.availableBalance < MIN_WITHDRAWAL_ELIGIBILITY_NGN) {
        throw new BusinessRuleError(
          'Your available balance must reach at least ₦20,000.00 to be eligible for withdrawal.',
          400
        );
      }
      if (user.availableBalance < amount) {
        throw new BusinessRuleError('Requested amount exceeds your eligible available balance.', 400);
      }

      const newAvailable = Math.round((user.availableBalance - amount) * 100) / 100;
      const newPending = Math.round((user.pendingWithdrawalBalance + amount) * 100) / 100;

      await tx
        .update(users)
        .set({ availableBalance: newAvailable, pendingWithdrawalBalance: newPending })
        .where(eq(users.uid, userId));

      const withdrawalId = makeId('wdr');
      const [created] = await tx
        .insert(withdrawals)
        .values({
          id: withdrawalId,
          userId,
          amount,
          bankName,
          accountNumber,
          accountName,
          status: 'pending',
        })
        .returning();

      await tx.insert(transactions).values({
        id: makeId('tx'),
        userId,
        type: 'withdrawal_request',
        amount,
        direction: 'debit',
        balanceAfter: newAvailable,
        referenceId: withdrawalId,
        description: `Withdrawal request to ${bankName} (${accountNumber})`,
        status: 'pending',
      });

      await tx.insert(notifications).values({
        id: makeId('ntf'),
        userId,
        title: 'Withdrawal request submitted',
        message: `Your withdrawal of ${formatNairaDb(amount)} to ${bankName} (${accountNumber}) is pending compliance & payout clearance.`,
        category: 'withdrawal',
        isRead: false,
      });

      return created;
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to create withdrawal:', error);
    throw new Error('Unable to submit withdrawal request.', { cause: error });
  }
}

export async function markNotificationsRead(userId: string, notificationId?: string) {
  try {
    if (notificationId) {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, notificationId), eq(notifications.userId, userId)));
    } else {
      await db.update(notifications).set({ isRead: true }).where(eq(notifications.userId, userId));
    }
  } catch (error) {
    console.error('Failed to mark notifications read:', error);
    throw new Error('Unable to update notification state.', { cause: error });
  }
}

export async function getAdminConfigValue(key: string): Promise<string | null> {
  try {
    const rows = await db.select().from(adminConfig).where(eq(adminConfig.key, key)).limit(1);
    return rows[0]?.value ?? null;
  } catch (error) {
    console.error('Failed to read admin config:', error);
    throw new Error('Unable to verify administrator configuration.', { cause: error });
  }
}

export async function claimAdminCredentials(email: string, passcodeHash: string) {
  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select()
        .from(adminConfig)
        .where(eq(adminConfig.key, 'admin_passcode_hash'))
        .limit(1);

      if (existing.length > 0) {
        throw new BusinessRuleError('Administrator credentials have already been claimed.', 409);
      }

      const now = new Date();
      await tx.insert(adminConfig).values([
        { key: 'admin_passcode_hash', value: passcodeHash, updatedAt: now },
        { key: 'admin_email', value: email, updatedAt: now },
      ]);
      return { email };
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to claim admin credentials:', error);
    throw new Error('Unable to save administrator credentials.', { cause: error });
  }
}

export async function getAdminOverview(paystackConfigured: boolean) {
  try {
    await syncActiveGeneratorMachines();

    const [allUsers, allTiers, depositRows, withdrawalRows, machineRows, txRows, commissionRows] =
      await Promise.all([
        db.select().from(users).orderBy(desc(users.createdAt)),
        getActiveGeneratorTiers(),
        db
          .select({
            id: deposits.id,
            userId: deposits.userId,
            userFullName: users.fullName,
            userEmail: users.email,
            amount: deposits.amount,
            channel: deposits.channel,
            reference: deposits.reference,
            senderBank: deposits.senderBank,
            status: deposits.status,
            adminNote: deposits.adminNote,
            reviewedBy: deposits.reviewedBy,
            createdAt: deposits.createdAt,
            reviewedAt: deposits.reviewedAt,
          })
          .from(deposits)
          .innerJoin(users, eq(deposits.userId, users.uid))
          .orderBy(desc(deposits.createdAt)),
        db
          .select({
            id: withdrawals.id,
            userId: withdrawals.userId,
            userFullName: users.fullName,
            userEmail: users.email,
            amount: withdrawals.amount,
            bankName: withdrawals.bankName,
            accountNumber: withdrawals.accountNumber,
            accountName: withdrawals.accountName,
            status: withdrawals.status,
            payoutReference: withdrawals.payoutReference,
            adminNote: withdrawals.adminNote,
            reviewedBy: withdrawals.reviewedBy,
            createdAt: withdrawals.createdAt,
            reviewedAt: withdrawals.reviewedAt,
          })
          .from(withdrawals)
          .innerJoin(users, eq(withdrawals.userId, users.uid))
          .orderBy(desc(withdrawals.createdAt)),
        db
          .select({
            id: investmentCycles.id,
            userId: investmentCycles.userId,
            userFullName: users.fullName,
            userEmail: users.email,
            poolId: investmentCycles.poolId,
            poolName: investmentCycles.poolName,
            machineSize: investmentCycles.machineSize,
            principal: investmentCycles.principal,
            dailyYieldAmount: investmentCycles.dailyYieldAmount,
            daysCredited: investmentCycles.daysCredited,
            totalDays: investmentCycles.totalDays,
            paymentChannel: investmentCycles.paymentChannel,
            paymentReference: investmentCycles.paymentReference,
            paystackUrl: investmentCycles.paystackUrl,
            startedAt: investmentCycles.startedAt,
            nextIntervalAt: investmentCycles.nextIntervalAt,
            maturesAt: investmentCycles.maturesAt,
            settledAt: investmentCycles.settledAt,
            status: investmentCycles.status,
            realizedReturnPct: investmentCycles.realizedReturnPct,
            realizedPnl: investmentCycles.realizedPnl,
            payoutAmount: investmentCycles.payoutAmount,
            settledBy: investmentCycles.settledBy,
            settlementNote: investmentCycles.settlementNote,
          })
          .from(investmentCycles)
          .innerJoin(users, eq(investmentCycles.userId, users.uid))
          .orderBy(desc(investmentCycles.startedAt)),
        db
          .select({
            id: transactions.id,
            userId: transactions.userId,
            userFullName: users.fullName,
            userEmail: users.email,
            type: transactions.type,
            amount: transactions.amount,
            direction: transactions.direction,
            balanceAfter: transactions.balanceAfter,
            referenceId: transactions.referenceId,
            description: transactions.description,
            status: transactions.status,
            createdAt: transactions.createdAt,
          })
          .from(transactions)
          .innerJoin(users, eq(transactions.userId, users.uid))
          .orderBy(desc(transactions.createdAt))
          .limit(150),
        db
          .select({
            id: referralCommissions.id,
            referrerUid: referralCommissions.referrerUid,
            referredUid: referralCommissions.referredUid,
            referredName: users.fullName,
            cycleId: referralCommissions.cycleId,
            dayNumber: referralCommissions.dayNumber,
            machineDailyGenerated: referralCommissions.machineDailyGenerated,
            commissionAmount: referralCommissions.commissionAmount,
            createdAt: referralCommissions.createdAt,
          })
          .from(referralCommissions)
          .innerJoin(users, eq(referralCommissions.referredUid, users.uid))
          .orderBy(desc(referralCommissions.createdAt))
          .limit(100),
      ]);

    const investorRows = allUsers.filter((u) => u.role === 'investor');
    const pendingDeps = depositRows.filter((d) => d.status === 'pending');
    const pendingWdrs = withdrawalRows.filter((w) => w.status === 'pending');

    return {
      metrics: {
        totalInvestors: investorRows.length,
        totalAvailableLiquidity: investorRows.reduce((acc, u) => acc + u.availableBalance, 0),
        totalLockedInCycles: investorRows.reduce((acc, u) => acc + u.lockedBalance, 0),
        pendingWithdrawalsVolume: investorRows.reduce((acc, u) => acc + u.pendingWithdrawalBalance, 0),
        pendingDepositsCount: pendingDeps.length,
        pendingDepositsVolume: pendingDeps.reduce((acc, d) => acc + d.amount, 0),
        pendingWithdrawalsCount: pendingWdrs.length,
        awaitingPaymentCount: machineRows.filter((m) => m.status === 'awaiting_payment').length,
        activeCyclesCount: machineRows.filter((m) => m.status === 'active').length,
        settledCyclesCount: machineRows.filter((m) => m.status === 'settled').length,
        totalReferralCommissions: investorRows.reduce((acc, u) => acc + u.totalReferralEarnings, 0),
        netPlatformPnl: investorRows.reduce((acc, u) => acc + u.totalRealizedPnl, 0),
      },
      users: allUsers.map(sanitizeUser),
      tiers: allTiers,
      deposits: depositRows,
      withdrawals: withdrawalRows,
      machines: machineRows,
      transactions: txRows,
      referralCommissions: commissionRows,
      paystackConfigured,
    };
  } catch (error) {
    console.error('Failed to load admin overview:', error);
    throw new Error('Unable to load administrator operations overview.', { cause: error });
  }
}

export async function reviewDeposit(
  depositId: string,
  action: 'approve' | 'reject',
  adminNote: string,
  adminEmail: string
) {
  try {
    await db.transaction(async (tx) => {
      const [dep] = await tx.select().from(deposits).where(eq(deposits.id, depositId)).limit(1);
      if (!dep) {
        throw new BusinessRuleError('Deposit record not found.', 404);
      }
      if (dep.status !== 'pending') {
        throw new BusinessRuleError('This deposit has already been reviewed.', 400);
      }

      const now = new Date();
      if (action === 'approve') {
        const [user] = await tx.select().from(users).where(eq(users.uid, dep.userId)).limit(1);
        if (!user) {
          throw new BusinessRuleError('Investor account not found.', 404);
        }

        const newBalance = Math.round((user.availableBalance + dep.amount) * 100) / 100;
        const newTotalDeposited = Math.round((user.totalDeposited + dep.amount) * 100) / 100;

        await tx
          .update(users)
          .set({ availableBalance: newBalance, totalDeposited: newTotalDeposited })
          .where(eq(users.uid, dep.userId));

        await tx
          .update(deposits)
          .set({
            status: 'approved',
            adminNote: adminNote || 'Treasury confirmed inflow',
            reviewedBy: adminEmail,
            reviewedAt: now,
          })
          .where(eq(deposits.id, depositId));

        await tx.insert(transactions).values({
          id: makeId('tx'),
          userId: dep.userId,
          type: 'deposit',
          amount: dep.amount,
          direction: 'credit',
          balanceAfter: newBalance,
          referenceId: depositId,
          description: `Confirmed deposit (${dep.reference})`,
          status: 'completed',
        });

        await tx.insert(notifications).values({
          id: makeId('ntf'),
          userId: dep.userId,
          title: 'Deposit confirmed and credited',
          message: `Your deposit of ${formatNairaDb(dep.amount)} (${dep.reference}) has been approved and added to your available balance.`,
          category: 'deposit',
          isRead: false,
        });
      } else {
        await tx
          .update(deposits)
          .set({
            status: 'rejected',
            adminNote: adminNote || 'Payment reference could not be verified',
            reviewedBy: adminEmail,
            reviewedAt: now,
          })
          .where(eq(deposits.id, depositId));

        await tx.insert(notifications).values({
          id: makeId('ntf'),
          userId: dep.userId,
          title: 'Deposit declined',
          message: `Your deposit of ${formatNairaDb(dep.amount)} (${dep.reference}) was declined. Note: ${adminNote || 'Reference not matched in bank feed.'}`,
          category: 'deposit',
          isRead: false,
        });
      }
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to review deposit:', error);
    throw new Error('Unable to complete deposit review.', { cause: error });
  }
}

export async function reviewWithdrawal(
  withdrawalId: string,
  action: 'approve' | 'reject',
  payoutReference: string,
  adminNote: string,
  adminEmail: string
) {
  try {
    await db.transaction(async (tx) => {
      const [wdr] = await tx.select().from(withdrawals).where(eq(withdrawals.id, withdrawalId)).limit(1);
      if (!wdr) {
        throw new BusinessRuleError('Withdrawal request not found.', 404);
      }
      if (wdr.status !== 'pending') {
        throw new BusinessRuleError('This withdrawal request has already been processed.', 400);
      }

      const [user] = await tx.select().from(users).where(eq(users.uid, wdr.userId)).limit(1);
      if (!user) {
        throw new BusinessRuleError('Investor account not found.', 404);
      }

      const now = new Date();
      if (action === 'approve') {
        const ref = payoutReference || `NIBSS-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;
        const newPending = Math.max(0, Math.round((user.pendingWithdrawalBalance - wdr.amount) * 100) / 100);
        const newTotalWithdrawn = Math.round((user.totalWithdrawn + wdr.amount) * 100) / 100;

        await tx
          .update(users)
          .set({ pendingWithdrawalBalance: newPending, totalWithdrawn: newTotalWithdrawn })
          .where(eq(users.uid, wdr.userId));

        await tx
          .update(withdrawals)
          .set({
            status: 'approved',
            payoutReference: ref,
            adminNote: adminNote || 'Disbursed to nominated bank account',
            reviewedBy: adminEmail,
            reviewedAt: now,
          })
          .where(eq(withdrawals.id, withdrawalId));

        await tx.insert(transactions).values({
          id: makeId('tx'),
          userId: wdr.userId,
          type: 'withdrawal_paid',
          amount: wdr.amount,
          direction: 'neutral',
          balanceAfter: user.availableBalance,
          referenceId: withdrawalId,
          description: `Payout disbursed to ${wdr.bankName} (${wdr.accountNumber}) · Ref ${ref}`,
          status: 'completed',
        });

        await tx.insert(notifications).values({
          id: makeId('ntf'),
          userId: wdr.userId,
          title: 'Withdrawal disbursed',
          message: `${formatNairaDb(wdr.amount)} has been paid to ${wdr.bankName} (${wdr.accountNumber}). Payout Ref: ${ref}.`,
          category: 'withdrawal',
          isRead: false,
        });
      } else {
        const newPending = Math.max(0, Math.round((user.pendingWithdrawalBalance - wdr.amount) * 100) / 100);
        const newAvailable = Math.round((user.availableBalance + wdr.amount) * 100) / 100;

        await tx
          .update(users)
          .set({ pendingWithdrawalBalance: newPending, availableBalance: newAvailable })
          .where(eq(users.uid, wdr.userId));

        await tx
          .update(withdrawals)
          .set({
            status: 'rejected',
            adminNote: adminNote || 'Returned to available balance',
            reviewedBy: adminEmail,
            reviewedAt: now,
          })
          .where(eq(withdrawals.id, withdrawalId));

        await tx.insert(transactions).values({
          id: makeId('tx'),
          userId: wdr.userId,
          type: 'withdrawal_refund',
          amount: wdr.amount,
          direction: 'credit',
          balanceAfter: newAvailable,
          referenceId: withdrawalId,
          description: `Withdrawal reversed to available balance (${adminNote || 'Compliance review'})`,
          status: 'completed',
        });

        await tx.insert(notifications).values({
          id: makeId('ntf'),
          userId: wdr.userId,
          title: 'Withdrawal returned to wallet',
          message: `Your withdrawal of ${formatNairaDb(wdr.amount)} was declined and refunded to your available balance. Note: ${adminNote || 'Verification required.'}`,
          category: 'withdrawal',
          isRead: false,
        });
      }
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to review withdrawal:', error);
    throw new Error('Unable to process withdrawal request.', { cause: error });
  }
}

export async function settleCycle(
  cycleId: string,
  returnPct: number,
  settlementNote: string,
  adminEmail: string
) {
  try {
    await db.transaction(async (tx) => {
      const [cyc] = await tx
        .select()
        .from(investmentCycles)
        .where(eq(investmentCycles.id, cycleId))
        .limit(1);

      if (!cyc) {
        throw new BusinessRuleError('Generator machine not found.', 404);
      }
      if (cyc.status === 'settled') {
        throw new BusinessRuleError('This generator machine lifecycle is already settled.', 400);
      }
      if (cyc.status === 'awaiting_payment') {
        throw new BusinessRuleError('Confirm Paystack payment before settling this generator.', 400);
      }

      const [user] = await tx.select().from(users).where(eq(users.uid, cyc.userId)).limit(1);
      if (!user) {
        throw new BusinessRuleError('Investor account not found.', 404);
      }

      const roundedPct = Math.round(returnPct * 100) / 100;
      const realizedPnl = Math.round(cyc.principal * (roundedPct / 100) * 100) / 100;
      const payoutAmount = Math.max(0, Math.round((cyc.principal + realizedPnl) * 100) / 100);

      const newLocked = Math.max(0, Math.round((user.lockedBalance - cyc.principal) * 100) / 100);
      const newAvailable = Math.round((user.availableBalance + payoutAmount) * 100) / 100;
      const newTotalPnl = Math.round((user.totalRealizedPnl + realizedPnl) * 100) / 100;

      await tx
        .update(users)
        .set({
          lockedBalance: newLocked,
          availableBalance: newAvailable,
          totalRealizedPnl: newTotalPnl,
        })
        .where(eq(users.uid, cyc.userId));

      await tx
        .update(investmentCycles)
        .set({
          status: 'settled',
          settledAt: new Date(),
          nextIntervalAt: null,
          realizedReturnPct: roundedPct,
          realizedPnl,
          payoutAmount,
          settledBy: adminEmail,
          settlementNote:
            settlementNote || `Admin settlement (${roundedPct >= 0 ? '+' : ''}${roundedPct}%)`,
        })
        .where(eq(investmentCycles.id, cycleId));

      await tx.insert(transactions).values({
        id: makeId('tx'),
        userId: cyc.userId,
        type: 'cycle_settlement',
        amount: payoutAmount,
        direction: 'credit',
        balanceAfter: newAvailable,
        referenceId: cycleId,
        description: `${cyc.totalDays * 24}h generator settled (${cyc.poolName}): ${roundedPct >= 0 ? '+' : ''}${roundedPct}% (${formatNairaDb(payoutAmount)})`,
        status: 'completed',
      });

      await tx.insert(notifications).values({
        id: makeId('ntf'),
        userId: cyc.userId,
        title: 'Generator cycle settled',
        message: `${cyc.poolName} (${cyc.machineSize}) settled. ${formatNairaDb(payoutAmount)} is now eligible in your available balance.`,
        category: 'cycle',
        isRead: false,
      });
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to settle cycle:', error);
    throw new Error('Unable to settle generator machine.', { cause: error });
  }
}

export async function setInvestorStatus(targetUid: string, status: 'active' | 'suspended') {
  try {
    await db.transaction(async (tx) => {
      const updated = await tx
        .update(users)
        .set({ status })
        .where(and(eq(users.uid, targetUid), eq(users.role, 'investor')))
        .returning();

      if (!updated.length) {
        throw new BusinessRuleError('Investor account not found.', 404);
      }

      await tx.insert(notifications).values({
        id: makeId('ntf'),
        userId: targetUid,
        title:
          status === 'suspended' ? 'Account restricted by compliance' : 'Account access restored',
        message:
          status === 'suspended'
            ? 'Your account has been placed under compliance review. Active machines remain tracked.'
            : 'Your investor account has been restored to active standing.',
        category: 'governance',
        isRead: false,
      });
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to update user status:', error);
    throw new Error('Unable to update investor standing.', { cause: error });
  }
}

export async function getUserByEmail(email: string) {
  const normalized = email.trim().toLowerCase();
  if (!normalized) return null;
  try {
    const rows = await db
      .select()
      .from(users)
      .where(sql`lower(${users.email}) = ${normalized}`)
      .limit(1);
    return rows[0] ?? null;
  } catch (error) {
    console.error('Failed to look up user by email:', error);
    throw new Error('Unable to verify account credentials.', { cause: error });
  }
}

export async function registerInvestorWithPassword(input: {
  fullName: string;
  email: string;
  phone: string;
  passwordHash: string;
  referralCode?: string;
}) {
  const normalizedEmail = input.email.trim().toLowerCase();
  const cleanName = input.fullName.trim();
  const cleanPhone = input.phone.trim();
  const cleanRef = (input.referralCode || '').trim().toUpperCase();

  try {
    return await db.transaction(async (tx) => {
      const existing = await tx
        .select({ uid: users.uid })
        .from(users)
        .where(sql`lower(${users.email}) = ${normalizedEmail}`)
        .limit(1);

      if (existing.length > 0) {
        throw new BusinessRuleError('An account with this email already exists. Please sign in instead.', 409);
      }

      const uid = makeId('usr');
      let referrerUid = '';
      if (cleanRef) {
        const [refUser] = await tx
          .select({ uid: users.uid })
          .from(users)
          .where(and(eq(users.referralCode, cleanRef), ne(users.uid, uid)))
          .limit(1);
        if (refUser) {
          referrerUid = refUser.uid;
        }
      }

      const newRefCode = makeReferralCode();
      const [inserted] = await tx
        .insert(users)
        .values({
          uid,
          email: normalizedEmail,
          fullName: cleanName,
          phone: cleanPhone,
          passwordHash: input.passwordHash,
          role: 'investor',
          status: 'active',
          bonusBalance: REGISTRATION_BONUS_NGN,
          hasPurchasedMachine: false,
          referralCode: newRefCode,
          referredBy: referrerUid,
        })
        .returning();

      await tx.insert(notifications).values({
        id: makeId('ntf'),
        userId: uid,
        title: '₦1,500 Registration Bonus Credited',
        message:
          'Welcome! A ₦1,500.00 registration bonus has been added to your Bonus Ledger. Buy your first generator to start your mining journey and unlock withdrawal eligibility after mining completes (min. ₦20,000.00).',
        category: 'account',
        isRead: false,
      });

      if (referrerUid) {
        const [referrer] = await tx.select().from(users).where(eq(users.uid, referrerUid)).limit(1);
        if (referrer) {
          const newRefAvailable = Math.round((referrer.availableBalance + REFERRAL_SIGNUP_BONUS_NGN) * 100) / 100;
          const newRefTotal = Math.round((referrer.totalReferralEarnings + REFERRAL_SIGNUP_BONUS_NGN) * 100) / 100;

          await tx
            .update(users)
            .set({
              availableBalance: newRefAvailable,
              totalReferralEarnings: newRefTotal,
            })
            .where(eq(users.uid, referrer.uid));

          await tx.insert(transactions).values({
            id: makeId('tx'),
            userId: referrer.uid,
            type: 'referral_bonus',
            amount: REFERRAL_SIGNUP_BONUS_NGN,
            direction: 'credit',
            balanceAfter: newRefAvailable,
            referenceId: uid,
            description: `₦1,500 referral bonus for inviting ${cleanName || normalizedEmail}`,
            status: 'completed',
          });

          await tx.insert(notifications).values({
            id: makeId('ntf'),
            userId: referrer.uid,
            title: '₦1,500 Referral Bonus Credited',
            message: `${cleanName || normalizedEmail} registered using your referral code (${cleanRef}). ₦1,500.00 has been added to your Available Balance, plus you earn 5% mining of what they buy.`,
            category: 'referral',
            isRead: false,
          });
        }
      }

      return sanitizeUser(inserted);
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to register investor:', error);
    throw new Error('Unable to create your OHMRA account. Please try again later.', { cause: error });
  }
}

export async function claimOwnerPassword(email: string, passwordHash: string) {
  const normalized = email.trim().toLowerCase();
  if (normalized !== PRIMARY_OWNER_EMAIL) {
    throw new BusinessRuleError('Password setup is only available for the primary owner account.', 403);
  }

  try {
    return await db.transaction(async (tx) => {
      const existingRows = await tx
        .select()
        .from(users)
        .where(sql`lower(${users.email}) = ${normalized}`)
        .limit(1);

      if (existingRows.length === 0) {
        throw new BusinessRuleError('Owner account not found. Please register normally.', 404);
      }

      const existing = existingRows[0];
      if (existing.passwordHash && existing.passwordHash.trim() !== '') {
        throw new BusinessRuleError('Owner password has already been set. Please sign in normally.', 409);
      }

      const [updated] = await tx
        .update(users)
        .set({ passwordHash, email: normalized })
        .where(eq(users.uid, existing.uid))
        .returning();

      return sanitizeUser(updated);
    });
  } catch (error) {
    if (error instanceof BusinessRuleError) throw error;
    console.error('Failed to claim owner password:', error);
    throw new Error('Unable to set owner password.', { cause: error });
  }
}

