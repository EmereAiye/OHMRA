import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  uid: text('uid').primaryKey(),
  fullName: text('full_name').notNull().default(''),
  email: text('email').notNull().unique(),
  passwordHash: text('password_hash').notNull().default(''),
  phone: text('phone').notNull().default(''),
  role: text('role').notNull().default('investor'),
  status: text('status').notNull().default('active'),
  availableBalance: doublePrecision('available_balance').notNull().default(0),
  lockedBalance: doublePrecision('locked_balance').notNull().default(0),
  pendingWithdrawalBalance: doublePrecision('pending_withdrawal_balance').notNull().default(0),
  bonusBalance: doublePrecision('bonus_balance').notNull().default(1500),
  hasPurchasedMachine: boolean('has_purchased_machine').notNull().default(false),
  referralCode: text('referral_code').notNull().default(''),
  referredBy: text('referred_by').notNull().default(''),
  totalReferralEarnings: doublePrecision('total_referral_earnings').notNull().default(0),
  totalDeposited: doublePrecision('total_deposited').notNull().default(0),
  totalWithdrawn: doublePrecision('total_withdrawn').notNull().default(0),
  totalRealizedPnl: doublePrecision('total_realized_pnl').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const adminConfig = pgTable('admin_config', {
  key: text('key').primaryKey(),
  value: text('value').notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true }).defaultNow().notNull(),
});

export const investmentPools = pgTable('investment_pools', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  code: text('code').notNull(),
  description: text('description').notNull(),
  riskProfile: text('risk_profile').notNull(),
  capacityKva: text('capacity_kva').notNull().default('5kVA'),
  minAmount: doublePrecision('min_amount').notNull(),
  maxAmount: doublePrecision('max_amount').notNull(),
  cycleHours: integer('cycle_hours').notNull().default(72),
  intervalHours: integer('interval_hours').notNull().default(24),
  dailyMultiplier: doublePrecision('daily_multiplier').notNull().default(3),
  targetRangeMinPct: doublePrecision('target_range_min_pct').notNull(),
  targetRangeMaxPct: doublePrecision('target_range_max_pct').notNull(),
  isActive: boolean('is_active').notNull().default(true),
});

export const deposits = pgTable('deposits', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .references(() => users.uid)
    .notNull(),
  amount: doublePrecision('amount').notNull(),
  channel: text('channel').notNull(),
  reference: text('reference').notNull(),
  senderBank: text('sender_bank').notNull(),
  status: text('status').notNull().default('pending'),
  adminNote: text('admin_note').notNull().default(''),
  reviewedBy: text('reviewed_by').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
});

export const investmentCycles = pgTable('investment_cycles', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .references(() => users.uid)
    .notNull(),
  poolId: text('pool_id')
    .references(() => investmentPools.id)
    .notNull(),
  poolName: text('pool_name').notNull(),
  machineSize: text('machine_size').notNull().default('5kVA'),
  principal: doublePrecision('principal').notNull(),
  dailyYieldAmount: doublePrecision('daily_yield_amount').notNull().default(0),
  daysCredited: integer('days_credited').notNull().default(0),
  totalDays: integer('total_days').notNull().default(3),
  paymentChannel: text('payment_channel').notNull().default('wallet'),
  paymentReference: text('payment_reference').notNull().default(''),
  paystackUrl: text('paystack_url').notNull().default(''),
  startedAt: timestamp('started_at', { withTimezone: true }).defaultNow().notNull(),
  nextIntervalAt: timestamp('next_interval_at', { withTimezone: true }),
  maturesAt: timestamp('matures_at', { withTimezone: true }).notNull(),
  settledAt: timestamp('settled_at', { withTimezone: true }),
  status: text('status').notNull().default('active'),
  realizedReturnPct: doublePrecision('realized_return_pct').notNull().default(0),
  realizedPnl: doublePrecision('realized_pnl').notNull().default(0),
  payoutAmount: doublePrecision('payout_amount').notNull().default(0),
  settledBy: text('settled_by').notNull().default(''),
  settlementNote: text('settlement_note').notNull().default(''),
});

export const referralCommissions = pgTable('referral_commissions', {
  id: text('id').primaryKey(),
  referrerUid: text('referrer_uid')
    .references(() => users.uid)
    .notNull(),
  referredUid: text('referred_uid')
    .references(() => users.uid)
    .notNull(),
  cycleId: text('cycle_id')
    .references(() => investmentCycles.id)
    .notNull(),
  dayNumber: integer('day_number').notNull(),
  machineDailyGenerated: doublePrecision('machine_daily_generated').notNull(),
  commissionAmount: doublePrecision('commission_amount').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const withdrawals = pgTable('withdrawals', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .references(() => users.uid)
    .notNull(),
  amount: doublePrecision('amount').notNull(),
  bankName: text('bank_name').notNull(),
  accountNumber: text('account_number').notNull(),
  accountName: text('account_name').notNull(),
  status: text('status').notNull().default('pending'),
  payoutReference: text('payout_reference').notNull().default(''),
  adminNote: text('admin_note').notNull().default(''),
  reviewedBy: text('reviewed_by').notNull().default(''),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
  reviewedAt: timestamp('reviewed_at', { withTimezone: true }),
});

export const transactions = pgTable('transactions', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .references(() => users.uid)
    .notNull(),
  type: text('type').notNull(),
  amount: doublePrecision('amount').notNull(),
  direction: text('direction').notNull(),
  balanceAfter: doublePrecision('balance_after').notNull(),
  referenceId: text('reference_id').notNull(),
  description: text('description').notNull(),
  status: text('status').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const notifications = pgTable('notifications', {
  id: text('id').primaryKey(),
  userId: text('user_id')
    .references(() => users.uid)
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull(),
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at', { withTimezone: true }).defaultNow().notNull(),
});

export const usersRelations = relations(users, ({ many }) => ({
  deposits: many(deposits),
  cycles: many(investmentCycles),
  withdrawals: many(withdrawals),
  transactions: many(transactions),
  notifications: many(notifications),
}));

export const depositsRelations = relations(deposits, ({ one }) => ({
  investor: one(users, { fields: [deposits.userId], references: [users.uid] }),
}));

export const cyclesRelations = relations(investmentCycles, ({ one }) => ({
  investor: one(users, { fields: [investmentCycles.userId], references: [users.uid] }),
  pool: one(investmentPools, { fields: [investmentCycles.poolId], references: [investmentPools.id] }),
}));

export const referralCommissionsRelations = relations(referralCommissions, ({ one }) => ({
  referrer: one(users, { fields: [referralCommissions.referrerUid], references: [users.uid] }),
  referred: one(users, { fields: [referralCommissions.referredUid], references: [users.uid] }),
  cycle: one(investmentCycles, { fields: [referralCommissions.cycleId], references: [investmentCycles.id] }),
}));

export const withdrawalsRelations = relations(withdrawals, ({ one }) => ({
  investor: one(users, { fields: [withdrawals.userId], references: [users.uid] }),
}));

export const transactionsRelations = relations(transactions, ({ one }) => ({
  investor: one(users, { fields: [transactions.userId], references: [users.uid] }),
}));

export const notificationsRelations = relations(notifications, ({ one }) => ({
  investor: one(users, { fields: [notifications.userId], references: [users.uid] }),
}));
