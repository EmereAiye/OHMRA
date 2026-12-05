import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { eq } from 'drizzle-orm';

export interface AuthenticatedUser {
  uid: string;
  email?: string;
  email_verified?: boolean;
  name?: string;
}

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
export const PRIMARY_ADMIN_EMAIL = 'emmymasterwise@gmail.com';

export function isOwnerUser(decoded?: AuthenticatedUser | null): boolean {
  if (!decoded) return false;
  const email = (decoded.email || '').toLowerCase().trim();
  return email === PRIMARY_ADMIN_EMAIL && decoded.email_verified === true;
}

function getSessionSecret(): string {
  const configured = process.env.SESSION_SECRET?.trim();
  return configured && configured.length >= 16 ? configured : EPHEMERAL_FALLBACK_SECRET;
}

export function hashPasscode(passcode: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(passcode, salt, 64).toString('hex');
  return `${salt}:${derived}`;
}

export function verifyPasscode(passcode: string, storedHash: string): boolean {
  const parts = storedHash.split(':');
  if (parts.length !== 2) return false;
  const [salt, expectedHex] = parts;
  if (!salt || !expectedHex) return false;
  const derived = crypto.scryptSync(passcode, salt, 64);
  const expected = Buffer.from(expectedHex, 'hex');
  if (derived.length !== expected.length) return false;
  return crypto.timingSafeEqual(derived, expected);
}

interface AdminTokenPayload {
  sub: string;
  role: 'admin';
  email: string;
  exp: number;
}

interface InvestorTokenPayload {
  sub: string;
  role: 'investor';
  email: string;
  isOwner: boolean;
  exp: number;
}

export function signAdminToken(email: string): string {
  const fullPayload: AdminTokenPayload = {
    sub: 'admin_root',
    role: 'admin',
    email,
    exp: Date.now() + 12 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

export function signInvestorToken(uid: string, email: string, isOwner: boolean): string {
  const payload: InvestorTokenPayload = {
    sub: uid,
    role: 'investor',
    email: email.toLowerCase().trim(),
    isOwner,
    exp: Date.now() + 7 * 24 * 60 * 60 * 1000,
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');
  return `${body}.${sig}`;
}

function verifyHmacToken<T>(token: string): T | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [body, sig] = parts;
  if (!body || !sig) return null;

  const expectedSig = crypto
    .createHmac('sha256', getSessionSecret())
    .update(body)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expectedBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expectedBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expectedBuf)) return null;

  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as T;
  } catch {
    return null;
  }
}

function verifyAdminToken(token: string): AdminTokenPayload | null {
  const parsed = verifyHmacToken<AdminTokenPayload>(token);
  if (!parsed || parsed.role !== 'admin' || !parsed.exp || parsed.exp < Date.now()) {
    return null;
  }
  return parsed;
}

function verifyInvestorToken(token: string): InvestorTokenPayload | null {
  const parsed = verifyHmacToken<InvestorTokenPayload>(token);
  if (
    !parsed ||
    parsed.role !== 'investor' ||
    !parsed.sub ||
    !parsed.email ||
    !parsed.exp ||
    parsed.exp < Date.now()
  ) {
    return null;
  }
  return parsed;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
  adminEmail?: string;
}

export async function requireFirebaseAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Unauthorized: Missing authentication token.' });
    return;
  }

  const token = authHeader.slice(7).trim();

  const investorPayload = verifyInvestorToken(token);
  if (investorPayload) {
    try {
      const existing = await db
        .select({ status: users.status, email: users.email, fullName: users.fullName })
        .from(users)
        .where(eq(users.uid, investorPayload.sub))
        .limit(1);

      if (existing.length === 0) {
        res.status(401).json({ error: 'Unauthorized: Account session is no longer valid.' });
        return;
      }

      if (existing[0].status === 'suspended') {
        res.status(403).json({ error: 'Your account is currently suspended. Contact compliance support.' });
        return;
      }

      const verifiedEmail = (existing[0].email || investorPayload.email).toLowerCase().trim();
      const verifiedOwner = investorPayload.isOwner && verifiedEmail === PRIMARY_ADMIN_EMAIL;

      req.user = {
        uid: investorPayload.sub,
        email: verifiedEmail,
        email_verified: verifiedOwner,
        name: existing[0].fullName || '',
      };
      next();
      return;
    } catch (error) {
      console.error('Error checking investor session:', error);
      res.status(500).json({ error: 'Unable to validate investor session.' });
      return;
    }
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    const existing = await db
      .select({ status: users.status })
      .from(users)
      .where(eq(users.uid, decodedToken.uid))
      .limit(1);

    if (existing.length > 0 && existing[0].status === 'suspended') {
      res.status(403).json({ error: 'Your account is currently suspended. Contact compliance support.' });
      return;
    }

    req.user = decodedToken;
    next();
  } catch {
    res.status(401).json({ error: 'Unauthorized: Invalid or expired session token.' });
  }
}

export async function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Administrator authorization required.' });
    return;
  }

  const token = authHeader.slice(7).trim();

  // Check HMAC-signed Admin Portal token first
  const adminPayload = verifyAdminToken(token);
  if (adminPayload) {
    req.adminEmail = adminPayload.email;
    next();
    return;
  }

  // Check HMAC-signed Investor token for primary owner
  const investorPayload = verifyInvestorToken(token);
  if (investorPayload && investorPayload.isOwner && investorPayload.email === PRIMARY_ADMIN_EMAIL) {
    try {
      const existing = await db
        .select({ status: users.status, email: users.email })
        .from(users)
        .where(eq(users.uid, investorPayload.sub))
        .limit(1);
      if (
        existing.length > 0 &&
        existing[0].status !== 'suspended' &&
        existing[0].email.toLowerCase().trim() === PRIMARY_ADMIN_EMAIL
      ) {
        req.user = {
          uid: investorPayload.sub,
          email: PRIMARY_ADMIN_EMAIL,
          email_verified: true,
          name: '',
        };
        req.adminEmail = PRIMARY_ADMIN_EMAIL;
        next();
        return;
      }
    } catch {
      res.status(500).json({ error: 'Unable to verify administrator privileges.' });
      return;
    }
  }

  // Fallback: verify Firebase ID token for primary admin/owner account
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (isOwnerUser(decoded)) {
      req.user = decoded;
      req.adminEmail = (decoded.email || PRIMARY_ADMIN_EMAIL).toLowerCase();
      next();
      return;
    }
    res.status(403).json({ error: 'Administrator privileges required.' });
  } catch {
    res.status(401).json({ error: 'Administrator session invalid or expired.' });
  }
}
