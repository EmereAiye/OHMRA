import crypto from 'node:crypto';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import type { Request, Response } from 'express';
import { createServer as createViteServer } from 'vite';
import {
  BusinessRuleError,
  activateFreeOwnerMachine,
  activatePaidMachine,
  applyReferralCode,
  claimAdminCredentials,
  claimOwnerPassword,
  createDepositRequest,
  createPendingPaystackMachine,
  createWithdrawalRequest,
  getActiveGeneratorTiers,
  getAdminConfigValue,
  getAdminOverview,
  getInvestorDashboard,
  getUserByEmail,
  markNotificationsRead,
  purchaseMachineFromWallet,
  registerInvestorWithPassword,
  reviewDeposit,
  reviewWithdrawal,
  sanitizeUser,
  setInvestorStatus,
  settleCycle,
  updateInvestorProfile,
  updateMachinePaystackUrl,
} from './src/db/queries.ts';
import {
  PRIMARY_ADMIN_EMAIL,
  hashPasscode,
  isOwnerUser,
  requireAdmin,
  requireFirebaseAuth,
  signAdminToken,
  signInvestorToken,
  verifyPasscode,
} from './src/middleware/auth.ts';
import type { AuthRequest } from './src/middleware/auth.ts';

dotenv.config();

const PORT = Number(process.env.PORT || 3000);
const MIN_MACHINE_NGN = 5000;
const MAX_UNLOCKED_MACHINE_NGN = 39999;
const MIN_DEPOSIT_NGN = 5000;
const MIN_WITHDRAWAL_NGN = 20000;

function getPaystackSecret(): string {
  return process.env.PAYSTACK_SECRET_KEY?.trim() || '';
}

function isValidEmail(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) && email.length <= 160;
}

function sanitizeString(value: unknown, maxLen: number): string {
  if (typeof value !== 'string') return '';
  return value.trim().slice(0, maxLen);
}

function verifyEnvAdminPasscode(input: string, configured: string): boolean {
  const hashA = crypto.createHash('sha256').update(input).digest();
  const hashB = crypto.createHash('sha256').update(configured).digest();
  return crypto.timingSafeEqual(hashA, hashB);
}

function handleRouteError(res: Response, error: unknown, fallbackMessage: string): void {
  if (error instanceof BusinessRuleError) {
    res.status(error.statusCode).json({ error: error.message });
    return;
  }
  const message = error instanceof Error ? error.message : fallbackMessage;
  res.status(500).json({ error: message || fallbackMessage });
}

interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

async function startServer(): Promise<void> {
  const app = express();
  app.disable('x-powered-by');
  app.use(
    express.json({
      limit: '256kb',
      verify: (req, _res, buf) => {
        (req as RawBodyRequest).rawBody = buf;
      },
    })
  );

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ status: 'ok', service: 'ohmra-power', paystackConfigured: Boolean(getPaystackSecret()) });
  });

  app.get('/api/pools', async (_req: Request, res: Response) => {
    try {
      const tiers = await getActiveGeneratorTiers();
      res.json({ tiers, pools: tiers });
    } catch (error) {
      handleRouteError(res, error, 'Unable to load generator machine tiers.');
    }
  });

  // Paystack Webhook (HMAC-SHA512 verified)
  app.post('/api/paystack/webhook', async (req: RawBodyRequest, res: Response) => {
    const secret = getPaystackSecret();
    if (!secret) {
      res.status(503).json({ error: 'Paystack secret key not configured.' });
      return;
    }
    const signature = req.headers['x-paystack-signature'];
    if (typeof signature !== 'string' || !req.rawBody) {
      res.status(401).json({ error: 'Missing Paystack signature.' });
      return;
    }

    const expected = crypto.createHmac('sha512', secret).update(req.rawBody).digest('hex');
    const sigBuf = Buffer.from(signature);
    const expBuf = Buffer.from(expected);
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      res.status(401).json({ error: 'Invalid Paystack signature.' });
      return;
    }

    try {
      const event = req.body as {
        event?: string;
        data?: { reference?: string; amount?: number; currency?: string };
      };
      if (
        event?.event === 'charge.success' &&
        event.data?.reference &&
        (!event.data.currency || event.data.currency === 'NGN')
      ) {
        await activatePaidMachine(
          event.data.reference,
          'paystack_webhook',
          `Paystack webhook confirmed (${event.data.reference})`,
          {
            paidAmountKobo: typeof event.data.amount === 'number' ? event.data.amount : undefined,
          }
        );
      }
      res.status(200).json({ received: true });
    } catch (error) {
      console.error('Paystack webhook processing error:', error);
      res.status(500).json({ error: 'Webhook processing failed.' });
    }
  });

  // Admin credential status
  app.get('/api/admin/status', async (_req: Request, res: Response) => {
    try {
      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      if (envPasscode) {
        res.json({ configuredViaEnv: true, claimRequired: false, adminEmail: null });
        return;
      }

      const [claimedHash, claimedEmail] = await Promise.all([
        getAdminConfigValue('admin_passcode_hash'),
        getAdminConfigValue('admin_email'),
      ]);

      res.json({
        configuredViaEnv: false,
        claimRequired: !claimedHash,
        adminEmail: claimedEmail,
      });
    } catch (error) {
      handleRouteError(res, error, 'Unable to check administrator status.');
    }
  });

  // One-time first-run admin setup/claim
  app.post('/api/admin/claim', async (req: Request, res: Response) => {
    try {
      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      if (envPasscode) {
        res.status(403).json({ error: 'Admin passcode is managed via server environment configuration.' });
        return;
      }

      const email = sanitizeString(req.body?.email, 160).toLowerCase();
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid administrator email.' });
        return;
      }
      if (passcode.length < 8 || passcode.length > 128) {
        res.status(400).json({ error: 'Administrator passcode must be between 8 and 128 characters.' });
        return;
      }

      const passcodeHash = hashPasscode(passcode);
      await claimAdminCredentials(email, passcodeHash);

      const token = signAdminToken(email);
      res.status(201).json({ token, admin: { email, role: 'admin' } });
    } catch (error) {
      handleRouteError(res, error, 'Unable to claim administrator access.');
    }
  });

  // Admin login via passcode
  app.post('/api/admin/login', async (req: Request, res: Response) => {
    try {
      const email = sanitizeString(req.body?.email, 160).toLowerCase();
      const passcode = typeof req.body?.passcode === 'string' ? req.body.passcode : '';

      if (!passcode) {
        res.status(400).json({ error: 'Administrator passcode is required.' });
        return;
      }

      const envPasscode = process.env.ADMIN_PASSCODE?.trim();
      if (envPasscode) {
        if (!verifyEnvAdminPasscode(passcode, envPasscode)) {
          res.status(401).json({ error: 'Invalid administrator credentials.' });
          return;
        }
        const adminEmail = isValidEmail(email) ? email : 'admin@ohmra.ng';
        const token = signAdminToken(adminEmail);
        res.json({ token, admin: { email: adminEmail, role: 'admin' } });
        return;
      }

      const [storedHash, storedEmail] = await Promise.all([
        getAdminConfigValue('admin_passcode_hash'),
        getAdminConfigValue('admin_email'),
      ]);

      if (!storedHash) {
        res.status(403).json({ error: 'First-run administrator setup is required before signing in.' });
        return;
      }

      if (storedEmail && email && email !== storedEmail) {
        res.status(401).json({ error: 'Invalid administrator email or passcode.' });
        return;
      }

      if (!verifyPasscode(passcode, storedHash)) {
        res.status(401).json({ error: 'Invalid administrator email or passcode.' });
        return;
      }

      const adminEmail = storedEmail || 'admin@ohmra.ng';
      const token = signAdminToken(adminEmail);
      res.json({ token, admin: { email: adminEmail, role: 'admin' } });
    } catch (error) {
      handleRouteError(res, error, 'Administrator login failed.');
    }
  });

  // Standard Investor Registration (Email & Password)
  app.post('/api/auth/register', async (req: Request, res: Response) => {
    try {
      const fullName = sanitizeString(req.body?.fullName, 100);
      const email = sanitizeString(req.body?.email, 160).toLowerCase();
      const phone = sanitizeString(req.body?.phone, 24);
      const password = typeof req.body?.password === 'string' ? req.body.password : '';
      const referralCode = sanitizeString(req.body?.referralCode, 32);

      if (fullName.length < 2) {
        res.status(400).json({ error: 'Please enter your full legal name.' });
        return;
      }
      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (!/^[+\d\s()-]{7,20}$/.test(phone)) {
        res.status(400).json({ error: 'Please enter a valid phone number.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
        return;
      }

      const passwordHash = hashPasscode(password);
      const user = await registerInvestorWithPassword({
        fullName,
        email,
        phone,
        passwordHash,
        referralCode,
      });

      const isOwner = user.email.toLowerCase().trim() === PRIMARY_ADMIN_EMAIL;
      const token = signInvestorToken(user.uid, user.email, isOwner);
      res.status(201).json({ token, user });
    } catch (error) {
      handleRouteError(res, error, 'Unable to register investor account.');
    }
  });

  // Standard Investor Sign-In (Email & Password)
  app.post('/api/auth/login', async (req: Request, res: Response) => {
    try {
      const email = sanitizeString(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!isValidEmail(email) || !password) {
        res.status(400).json({ error: 'Email and password are required.' });
        return;
      }

      const user = await getUserByEmail(email);
      if (!user) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }
      if (user.status === 'suspended') {
        res.status(403).json({ error: 'Your account is currently suspended. Contact compliance support.' });
        return;
      }

      const isOwner = user.email.toLowerCase().trim() === PRIMARY_ADMIN_EMAIL;
      if (!user.passwordHash || user.passwordHash.trim() === '') {
        if (isOwner) {
          res.status(403).json({
            code: 'OWNER_PASSWORD_SETUP_REQUIRED',
            error: 'Please create a password once for your owner account to continue signing in.',
          });
          return;
        }
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      if (!verifyPasscode(password, user.passwordHash)) {
        res.status(401).json({ error: 'Invalid email or password.' });
        return;
      }

      const token = signInvestorToken(user.uid, user.email, isOwner);
      res.json({ token, user: sanitizeUser(user) });
    } catch (error) {
      handleRouteError(res, error, 'Sign-in failed.');
    }
  });

  // One-time Password Setup for Existing Primary Owner Account
  app.post('/api/auth/claim-owner-password', async (req: Request, res: Response) => {
    try {
      const email = sanitizeString(req.body?.email, 160).toLowerCase();
      const password = typeof req.body?.password === 'string' ? req.body.password : '';

      if (!isValidEmail(email)) {
        res.status(400).json({ error: 'Please enter a valid email address.' });
        return;
      }
      if (password.length < 8 || password.length > 128) {
        res.status(400).json({ error: 'Password must be between 8 and 128 characters.' });
        return;
      }

      const passwordHash = hashPasscode(password);
      const user = await claimOwnerPassword(email, passwordHash);
      const token = signInvestorToken(user.uid, user.email, true);
      res.json({ token, user });
    } catch (error) {
      handleRouteError(res, error, 'Unable to complete owner password setup.');
    }
  });

  // Verify Current Investor Session
  app.get('/api/auth/me', requireFirebaseAuth, async (req: AuthRequest, res: Response) => {
    res.json({
      uid: req.user!.uid,
      email: req.user!.email || '',
      isOwner: isOwnerUser(req.user),
    });
  });

  // Investor Dashboard Data (Firebase Auth verified)
  app.get('/api/investor/dashboard', requireFirebaseAuth, async (req: AuthRequest, res: Response) => {
    try {
      const uid = req.user!.uid;
      const email = req.user!.email || `${uid}@ohmra.ng`;
      const name = typeof req.user!.name === 'string' ? req.user!.name : '';
      const refCode = sanitizeString(req.query.ref, 32);
      const dashboard = await getInvestorDashboard(
        uid,
        email,
        name,
        Boolean(getPaystackSecret()),
        refCode,
        isOwnerUser(req.user)
      );
      res.json(dashboard);
    } catch (error) {
      handleRouteError(res, error, 'Unable to load investor dashboard.');
    }
  });

  // Link Referrer Code (before first machine purchase)
  app.post('/api/investor/referral', requireFirebaseAuth, async (req: AuthRequest, res: Response) => {
    try {
      const referralCode = sanitizeString(req.body?.referralCode, 32);
      const user = await applyReferralCode(req.user!.uid, referralCode);
      res.json({ user });
    } catch (error) {
      handleRouteError(res, error, 'Unable to link referral code.');
    }
  });

  // Complete / Update Investor Profile
  app.post('/api/investor/profile', requireFirebaseAuth, async (req: AuthRequest, res: Response) => {
    try {
      const fullName = sanitizeString(req.body?.fullName, 100);
      const phone = sanitizeString(req.body?.phone, 24);

      if (fullName.length < 2) {
        res.status(400).json({ error: 'Please enter your full legal name.' });
        return;
      }
      if (!/^[+\d\s()-]{7,20}$/.test(phone)) {
        res.status(400).json({ error: 'Please enter a valid phone number.' });
        return;
      }

      const user = await updateInvestorProfile(req.user!.uid, fullName, phone);
      res.json({ user });
    } catch (error) {
      handleRouteError(res, error, 'Unable to update investor profile.');
    }
  });

  // Initialize Generator Machine Purchase with Paystack
  app.post(
    '/api/investor/machines/paystack/init',
    requireFirebaseAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const amount = Number(req.body?.amount);
        const acknowledgedRisk = req.body?.acknowledgedRisk === true;

        if (!acknowledgedRisk) {
          res.status(400).json({ error: 'Please acknowledge the operating and market risk terms.' });
          return;
        }
        if (!Number.isFinite(amount) || amount < MIN_MACHINE_NGN) {
          res.status(400).json({ error: 'Minimum generator machine investment is ₦5,000.00.' });
          return;
        }
        if (amount > MAX_UNLOCKED_MACHINE_NGN) {
          res.status(400).json({
            error:
              'The ₦40,000, ₦80,000, and ₦150,000 generator plans are locked (Coming Soon). Please start with ₦5,000, ₦10,000, or ₦20,000.',
          });
          return;
        }

        const reference = `PSK-${crypto.randomBytes(6).toString('hex').toUpperCase()}`;
        const { machine } = await createPendingPaystackMachine(req.user!.uid, amount, reference, '');

        const paystackSecret = getPaystackSecret();
        if (!paystackSecret) {
          res.status(201).json({
            mode: 'awaiting_treasury_confirmation',
            paystackConfigured: false,
            reference,
            machine,
          });
          return;
        }

        const appUrl = (process.env.APP_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
        const callbackUrl = `${appUrl}/?paystack_ref=${encodeURIComponent(reference)}`;

        const initRes = await fetch('https://api.paystack.co/transaction/initialize', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${paystackSecret}`,
            'Content-Type': 'application/json',
          },
          body: JSON.stringify({
            email: req.user!.email || `${req.user!.uid}@ohmra.ng`,
            amount: Math.round(machine.principal * 100),
            reference,
            callback_url: callbackUrl,
            metadata: {
              machineId: machine.id,
              userId: req.user!.uid,
              machineSize: machine.machineSize,
            },
          }),
        });

        const initJson = (await initRes.json()) as {
          status?: boolean;
          message?: string;
          data?: { authorization_url?: string };
        };

        if (!initRes.ok || !initJson.status || !initJson.data?.authorization_url) {
          res.status(502).json({
            error: initJson.message || 'Paystack payment initialization failed. Please try again.',
          });
          return;
        }

        await updateMachinePaystackUrl(machine.id, initJson.data.authorization_url);

        res.status(201).json({
          mode: 'paystack_checkout',
          paystackConfigured: true,
          authorizationUrl: initJson.data.authorization_url,
          reference,
          machine: { ...machine, paystackUrl: initJson.data.authorization_url },
        });
      } catch (error) {
        handleRouteError(res, error, 'Unable to initialize Paystack checkout.');
      }
    }
  );

  // Verify Paystack Payment Reference & Start 72-Hour Generator Machine
  app.post(
    '/api/investor/machines/paystack/verify',
    requireFirebaseAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const reference = sanitizeString(req.body?.reference, 80);
        if (!reference) {
          res.status(400).json({ error: 'Paystack payment reference is required.' });
          return;
        }

        const paystackSecret = getPaystackSecret();
        if (!paystackSecret) {
          res.status(400).json({
            error:
              'PAYSTACK_SECRET_KEY is not configured in server secrets yet. An administrator can confirm this order from the Admin Console.',
          });
          return;
        }

        const verifyRes = await fetch(
          `https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`,
          {
            headers: {
              Authorization: `Bearer ${paystackSecret}`,
            },
          }
        );

        const verifyJson = (await verifyRes.json()) as {
          status?: boolean;
          message?: string;
          data?: { status?: string; amount?: number; currency?: string; reference?: string };
        };

        if (!verifyRes.ok || !verifyJson.status || verifyJson.data?.status !== 'success') {
          res.status(400).json({
            error: verifyJson.message || 'Paystack payment has not been completed yet.',
          });
          return;
        }
        if (verifyJson.data.currency && verifyJson.data.currency !== 'NGN') {
          res.status(400).json({ error: 'Invalid Paystack transaction currency. Expected NGN.' });
          return;
        }

        const activation = await activatePaidMachine(
          reference,
          'paystack_verified',
          `Paystack verified (${reference})`,
          {
            expectedUserId: req.user!.uid,
            paidAmountKobo: typeof verifyJson.data.amount === 'number' ? verifyJson.data.amount : undefined,
          }
        );
        res.json(activation);
      } catch (error) {
        handleRouteError(res, error, 'Unable to verify Paystack transaction.');
      }
    }
  );

  // Buy & Activate Generator Machine directly from Available Wallet Balance
  app.post(
    '/api/investor/machines/wallet',
    requireFirebaseAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        const amount = Number(req.body?.amount);
        const acknowledgedRisk = req.body?.acknowledgedRisk === true;

        if (!acknowledgedRisk) {
          res.status(400).json({ error: 'Please acknowledge the operating and market risk terms.' });
          return;
        }
        if (!Number.isFinite(amount) || amount < MIN_MACHINE_NGN) {
          res.status(400).json({ error: 'Minimum generator machine investment is ₦5,000.00.' });
          return;
        }
        if (amount > MAX_UNLOCKED_MACHINE_NGN) {
          res.status(400).json({
            error:
              'The ₦40,000, ₦80,000, and ₦150,000 generator plans are locked (Coming Soon). Please start with ₦5,000, ₦10,000, or ₦20,000.',
          });
          return;
        }

        const machine = await purchaseMachineFromWallet(req.user!.uid, amount);
        res.status(201).json({ machine });
      } catch (error) {
        handleRouteError(res, error, 'Unable to purchase generator machine.');
      }
    }
  );

  // Owner Full Access: Activate any Generator Machine for Free (₦0.00)
  app.post(
    '/api/investor/machines/owner-free',
    requireFirebaseAuth,
    async (req: AuthRequest, res: Response) => {
      try {
        if (!isOwnerUser(req.user)) {
          res.status(403).json({
            error: 'Owner access required for complimentary machine activation.',
          });
          return;
        }

        const amount = Number(req.body?.amount);
        if (!Number.isFinite(amount) || amount < MIN_MACHINE_NGN) {
          res.status(400).json({ error: 'Minimum generator tier is ₦5,000.00.' });
          return;
        }
        if (amount > MAX_UNLOCKED_MACHINE_NGN) {
          res.status(400).json({
            error:
              'The ₦40,000, ₦80,000, and ₦150,000 generator plans are locked (Coming Soon). Please start with ₦5,000, ₦10,000, or ₦20,000.',
          });
          return;
        }

        const machine = await activateFreeOwnerMachine(req.user!.uid, amount);
        res.status(201).json({ machine });
      } catch (error) {
        handleRouteError(res, error, 'Unable to activate complimentary owner generator.');
      }
    }
  );

  // Submit Manual Deposit
  app.post('/api/investor/deposits', requireFirebaseAuth, async (req: AuthRequest, res: Response) => {
    try {
      const amount = Number(req.body?.amount);
      const channel = sanitizeString(req.body?.channel, 48);
      const senderBank = sanitizeString(req.body?.senderBank, 80);
      const reference = sanitizeString(req.body?.reference, 80);

      if (!Number.isFinite(amount) || amount < MIN_DEPOSIT_NGN || amount > 100000000) {
        res.status(400).json({ error: 'Minimum deposit is ₦5,000.00 (up to ₦100,000,000).' });
        return;
      }
      const allowedChannels = ['Paystack', 'Bank Transfer', 'Virtual Account', 'USSD / Instant Pay'];
      if (!allowedChannels.includes(channel)) {
        res.status(400).json({ error: 'Please select a valid deposit channel.' });
        return;
      }
      if (senderBank.length < 2) {
        res.status(400).json({ error: 'Please specify the originating bank or payment channel.' });
        return;
      }
      if (reference.length < 4) {
        res.status(400).json({ error: 'Please enter a valid payment reference (minimum 4 characters).' });
        return;
      }

      const deposit = await createDepositRequest(req.user!.uid, amount, channel, senderBank, reference);
      res.status(201).json({ deposit });
    } catch (error) {
      handleRouteError(res, error, 'Unable to record deposit.');
    }
  });

  // Request Withdrawal
  app.post('/api/investor/withdrawals', requireFirebaseAuth, async (req: AuthRequest, res: Response) => {
    try {
      const amount = Number(req.body?.amount);
      const bankName = sanitizeString(req.body?.bankName, 80);
      const accountNumber = sanitizeString(req.body?.accountNumber, 20);
      const accountName = sanitizeString(req.body?.accountName, 100);

      if (!Number.isFinite(amount) || amount < MIN_WITHDRAWAL_NGN) {
        res.status(400).json({ error: 'Minimum withdrawal eligibility is ₦20,000.00.' });
        return;
      }
      if (bankName.length < 2) {
        res.status(400).json({ error: 'Please select a destination bank.' });
        return;
      }
      if (!/^\d{10}$/.test(accountNumber)) {
        res.status(400).json({ error: 'Bank account number must be a valid 10-digit NUBAN.' });
        return;
      }
      if (accountName.length < 2) {
        res.status(400).json({ error: 'Please enter the destination account name.' });
        return;
      }

      const withdrawal = await createWithdrawalRequest(
        req.user!.uid,
        amount,
        bankName,
        accountNumber,
        accountName
      );
      res.status(201).json({ withdrawal });
    } catch (error) {
      handleRouteError(res, error, 'Unable to submit withdrawal request.');
    }
  });

  // Mark notifications read
  app.post('/api/investor/notifications/read', requireFirebaseAuth, async (req: AuthRequest, res: Response) => {
    try {
      const notificationId = sanitizeString(req.body?.notificationId, 64);
      await markNotificationsRead(req.user!.uid, notificationId || undefined);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Unable to update notifications.');
    }
  });

  // Admin Overview
  app.get('/api/admin/overview', requireAdmin, async (_req: AuthRequest, res: Response) => {
    try {
      const overview = await getAdminOverview(Boolean(getPaystackSecret()));
      res.json(overview);
    } catch (error) {
      handleRouteError(res, error, 'Unable to load admin overview.');
    }
  });

  // Admin Confirm Awaiting-Payment Generator Machine
  app.post('/api/admin/machines/:id/confirm', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const machineId = sanitizeString(req.params.id, 64);
      const note = sanitizeString(req.body?.note, 240);
      const result = await activatePaidMachine(
        machineId,
        req.adminEmail || 'admin',
        note || 'Confirmed by treasury operations'
      );
      res.json(result);
    } catch (error) {
      handleRouteError(res, error, 'Unable to confirm and activate generator machine.');
    }
  });

  // Admin Review Deposit
  app.post('/api/admin/deposits/:id/review', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const depositId = sanitizeString(req.params.id, 64);
      const action = req.body?.action;
      const adminNote = sanitizeString(req.body?.adminNote, 240);

      if (action !== 'approve' && action !== 'reject') {
        res.status(400).json({ error: 'Action must be approve or reject.' });
        return;
      }

      await reviewDeposit(depositId, action, adminNote, req.adminEmail || 'admin');
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Unable to review deposit.');
    }
  });

  // Admin Review Withdrawal
  app.post('/api/admin/withdrawals/:id/review', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const withdrawalId = sanitizeString(req.params.id, 64);
      const action = req.body?.action;
      const payoutReference = sanitizeString(req.body?.payoutReference, 80);
      const adminNote = sanitizeString(req.body?.adminNote, 240);

      if (action !== 'approve' && action !== 'reject') {
        res.status(400).json({ error: 'Action must be approve or reject.' });
        return;
      }

      await reviewWithdrawal(withdrawalId, action, payoutReference, adminNote, req.adminEmail || 'admin');
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Unable to process withdrawal.');
    }
  });

  // Admin Settle Cycle
  app.post('/api/admin/cycles/:id/settle', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const cycleId = sanitizeString(req.params.id, 64);
      const returnPct = Number(req.body?.returnPct);
      const settlementNote = sanitizeString(req.body?.settlementNote, 240);

      if (!Number.isFinite(returnPct) || returnPct < -50 || returnPct > 900) {
        res.status(400).json({ error: 'Realized return percentage must be between -50% and +900%.' });
        return;
      }

      await settleCycle(cycleId, returnPct, settlementNote, req.adminEmail || 'admin');
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Unable to settle generator cycle.');
    }
  });

  // Admin Toggle User Status
  app.post('/api/admin/users/:id/status', requireAdmin, async (req: AuthRequest, res: Response) => {
    try {
      const targetId = sanitizeString(req.params.id, 64);
      const status = req.body?.status;

      if (status !== 'active' && status !== 'suspended') {
        res.status(400).json({ error: 'Status must be active or suspended.' });
        return;
      }

      await setInvestorStatus(targetId, status);
      res.json({ ok: true });
    } catch (error) {
      handleRouteError(res, error, 'Unable to update investor status.');
    }
  });

  if (process.env.NODE_ENV !== 'production') {
    const hmrDisabled = process.env.DISABLE_HMR === 'true';
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        ...(hmrDisabled ? { hmr: false, ws: false } : {}),
      },
      plugins: hmrDisabled
        ? [
            {
              name: 'disable-hmr-websocket-client',
              enforce: 'post',
              transform(code, id) {
                if (id.endsWith('/dist/client/client.mjs') || id.endsWith('\\dist\\client\\client.mjs')) {
                  return {
                    code: code.replace(
                      'transport.connect(createHMRHandler(handleMessage));',
                      '/* HMR WebSocket disabled via DISABLE_HMR */'
                    ),
                    map: null,
                  };
                }
              },
            },
          ]
        : [],
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`OHMRA server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
