import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users } from '../db/schema.ts';
import { eq } from 'drizzle-orm';

const EPHEMERAL_FALLBACK_SECRET = crypto.randomBytes(32).toString('hex');
const PRIMARY_ADMIN_EMAIL = 'emmymasterwise@gmail.com';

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

function verifyAdminToken(token: string): AdminTokenPayload | null {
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
    const parsed = JSON.parse(Buffer.from(body, 'base64url').toString('utf8')) as AdminTokenPayload;
    if (parsed.role !== 'admin' || !parsed.exp || parsed.exp < Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export interface AuthRequest extends Request {
  user?: DecodedIdToken;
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
  } catch (error) {
    console.error('Error verifying Firebase ID token:', error);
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

  // Fallback: verify Firebase ID token for primary admin Google account
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    const email = (decoded.email || '').toLowerCase();
    if (email === PRIMARY_ADMIN_EMAIL && decoded.email_verified) {
      req.user = decoded;
      req.adminEmail = email;
      next();
      return;
    }
    res.status(403).json({ error: 'Administrator privileges required.' });
  } catch {
    res.status(401).json({ error: 'Administrator session invalid or expired.' });
  }
}
