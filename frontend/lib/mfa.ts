import crypto from 'crypto';
import { getJwtSecret } from './rbac';
import { getConfig, saveConfig } from './config-storage';
import { isEmailServiceConfigured, sendEmail } from './email';
import { isAuthLocked, recordFailedAuth, clearFailedAuth } from './rate-limiter';
import { logAuditEvent } from './audit-logger';
import { generateAdminToken } from './admin-auth';

/**
 * Multi-Factor Authentication (MFA) Utilities
 * Supports:
 * 1. RFC-6238 Authenticator App TOTP (Google Authenticator / Authy / Microsoft Authenticator)
 * 2. Stateless HMAC-signed 5-minute Email OTP Challenge Tokens
 */

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function generateTotpSecret(numBytes = 20): string {
  const bytes = crypto.randomBytes(numBytes);
  let bits = 0;
  let value = 0;
  let output = '';

  for (let i = 0; i < bytes.length; i++) {
    value = (value << 8) | bytes[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function decodeBase32(base32: string): Buffer {
  const cleaned = (base32 || '').toUpperCase().replace(/[^A-Z2-7]/g, '');
  let bits = 0;
  let value = 0;
  const out: number[] = [];

  for (let i = 0; i < cleaned.length; i++) {
    const idx = BASE32_ALPHABET.indexOf(cleaned[i]);
    if (idx === -1) continue;
    value = (value << 5) | idx;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function buildOtpAuthUri(secret: string, email: string): string {
  const issuer = encodeURIComponent('Kanha Sarthi Foundation Admin');
  const label = encodeURIComponent(`KanhaSarthi:${email || 'admin'}`);
  return `otpauth://totp/${label}?secret=${encodeURIComponent(secret)}&issuer=${issuer}&algorithm=SHA1&digits=6&period=30`;
}

function computeTotpForStep(secret: string, step: number): string {
  const key = decodeBase32(secret);
  const msg = Buffer.alloc(8);
  msg.writeUInt32BE(Math.floor(step / 0x100000000), 0);
  msg.writeUInt32BE(step >>> 0, 4);

  const hmac = crypto.createHmac('sha1', key).update(msg).digest();
  const offset = hmac[hmac.length - 1] & 0x0f;
  const code =
    ((hmac[offset] & 0x7f) << 24) |
    ((hmac[offset + 1] & 0xff) << 16) |
    ((hmac[offset + 2] & 0xff) << 8) |
    (hmac[offset + 3] & 0xff);

  return String(code % 1000000).padStart(6, '0');
}

export function verifyTotpCode(secret: string, code: string, windowSteps = 1): boolean {
  const cleanCode = String(code || '').replace(/\D/g, '');
  if (!secret || cleanCode.length !== 6) return false;

  const currentStep = Math.floor(Date.now() / 1000 / 30);
  const inputBuf = Buffer.from(cleanCode);

  for (let delta = -windowSteps; delta <= windowSteps; delta++) {
    const expected = computeTotpForStep(secret, currentStep + delta);
    const expBuf = Buffer.from(expected);
    if (inputBuf.length === expBuf.length && crypto.timingSafeEqual(inputBuf, expBuf)) {
      return true;
    }
  }
  return false;
}

export interface MfaChallengePayload {
  purpose: 'admin_mfa';
  method: 'totp' | 'email';
  id: string | number;
  username: string;
  email: string;
  phone?: string;
  avatar?: string;
  otpHash?: string;
  nonce: string;
  iat: number;
  exp: number;
}

export function hashOtpWithSalt(otp: string, nonce: string): string {
  return crypto
    .createHmac('sha256', getJwtSecret())
    .update(`${nonce}:${String(otp).trim()}`)
    .digest('hex');
}

export function createMfaChallengeToken(params: {
  method: 'totp' | 'email';
  id: string | number;
  username: string;
  email: string;
  phone?: string;
  avatar?: string;
  otp?: string;
}): string {
  const now = Date.now();
  const nonce = crypto.randomBytes(16).toString('hex');
  const payload: MfaChallengePayload = {
    purpose: 'admin_mfa',
    method: params.method,
    id: params.id,
    username: params.username,
    email: params.email.toLowerCase().trim(),
    phone: params.phone || '',
    avatar: params.avatar || '',
    ...(params.otp ? { otpHash: hashOtpWithSalt(params.otp, nonce) } : {}),
    nonce,
    iat: now,
    exp: now + 5 * 60 * 1000, // 5-minute MFA window
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const signature = crypto
    .createHmac('sha256', getJwtSecret())
    .update(payloadB64)
    .digest('base64url');

  return `${payloadB64}.${signature}`;
}

export function verifyMfaChallengeToken(token: string): {
  valid: boolean;
  payload?: MfaChallengePayload;
  error?: string;
} {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'MFA challenge token missing.' };
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, error: 'Invalid MFA challenge token.' };
  }
  const [payloadB64, sig] = parts;

  try {
    const expSig = crypto
      .createHmac('sha256', getJwtSecret())
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
      return { valid: false, error: 'Invalid MFA signature.' };
    }

    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf-8')) as MfaChallengePayload;
    if (parsed.purpose !== 'admin_mfa' || !parsed.exp || Date.now() > parsed.exp) {
      return { valid: false, error: 'MFA verification window expired. Please sign in again.' };
    }

    return { valid: true, payload: parsed };
  } catch {
    return { valid: false, error: 'Failed to parse MFA challenge.' };
  }
}

export function maskEmailForMfa(email: string): string {
  const clean = (email || '').trim();
  const at = clean.indexOf('@');
  if (at <= 1) return clean ? '***@***' : 'admin email';
  return `${clean[0]}***${clean.slice(at - 1)}`;
}

const MFA_SECRETS_FILE = 'admin_mfa_secrets.json';

export async function getAdminTotpSecret(email: string): Promise<string | null> {
  if (process.env.ADMIN_MFA_TOTP_SECRET && process.env.ADMIN_MFA_TOTP_SECRET.trim()) {
    return process.env.ADMIN_MFA_TOTP_SECRET.trim();
  }
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return null;
  try {
    const map = await getConfig<Record<string, string>>('admin_mfa_secrets', {}, MFA_SECRETS_FILE);
    if (map && typeof map === 'object' && map[clean]) {
      return map[clean];
    }
  } catch {}
  return null;
}

export async function saveAdminTotpSecret(email: string, secret: string | null): Promise<void> {
  const clean = (email || '').trim().toLowerCase();
  if (!clean) return;
  const map = await getConfig<Record<string, string>>('admin_mfa_secrets', {}, MFA_SECRETS_FILE);
  const next = { ...(map && typeof map === 'object' ? map : {}) };
  if (secret) {
    next[clean] = secret;
  } else {
    delete next[clean];
  }
  await saveConfig('admin_mfa_secrets', next, MFA_SECRETS_FILE);
}

/**
 * Evaluates whether an Admin account requires Step-2 MFA (TOTP or Email OTP).
 * Uses Authenticator TOTP if configured, or Email OTP when an email provider is configured.
 */
export async function evaluateAdminMfaStep(admin: {
  id?: string | number;
  username: string;
  email: string;
  phone?: string;
  avatar?: string;
}): Promise<
  | { mfaRequired: false }
  | {
      mfaRequired: true;
      mfaMethod: 'totp' | 'email';
      mfaToken: string;
      maskedEmail: string;
      message: string;
    }
> {
  const cleanEmail = (admin.email || '').trim().toLowerCase();
  const maskedEmail = maskEmailForMfa(cleanEmail);

  // 1. Prefer Authenticator App TOTP if enabled
  const totpSecret = await getAdminTotpSecret(cleanEmail);
  if (totpSecret) {
    const mfaToken = createMfaChallengeToken({
      method: 'totp',
      id: admin.id || admin.username,
      username: admin.username,
      email: cleanEmail,
      phone: admin.phone || '',
      avatar: admin.avatar || '',
    });
    return {
      mfaRequired: true,
      mfaMethod: 'totp',
      mfaToken,
      maskedEmail,
      message: 'Enter the 6-digit verification code from your Authenticator app.',
    };
  }

  // 2. Fallback to Email OTP MFA when SMTP / Resend is configured
  if (isEmailServiceConfigured() && cleanEmail.includes('@')) {
    const otp = String(crypto.randomInt(100000, 999999));
    const emailRes = await sendEmail({
      to: cleanEmail,
      subject: 'Kanha Sarthi Foundation Admin Login Verification Code',
      text: `Your Kanha Sarthi Foundation Admin login verification code is: ${otp}. Valid for 5 minutes. Do not share this code with anyone.`,
      html: `
        <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #101412; color: #ffffff; padding: 24px; border-radius: 16px; border: 1px solid #1E4D2B;">
          <h2 style="color: #52c47c; margin-top: 0;">Admin Security Verification</h2>
          <p style="color: #d4d4d8; font-size: 14px;">Use this one-time 6-digit code to finish signing in to the Kanha Sarthi Foundation Admin Portal:</p>
          <div style="font-size: 28px; font-weight: bold; letter-spacing: 6px; color: #F3A61E; background: #18181b; padding: 14px 20px; border-radius: 12px; text-align: center; margin: 18px 0;">
            ${otp}
          </div>
          <p style="color: #a1a1aa; font-size: 12px;">This code expires in 5 minutes. If you did not attempt to sign in, change your admin password immediately.</p>
        </div>
      `,
    });

    if (emailRes.sent) {
      const mfaToken = createMfaChallengeToken({
        method: 'email',
        id: admin.id || admin.username,
        username: admin.username,
        email: cleanEmail,
        phone: admin.phone || '',
        avatar: admin.avatar || '',
        otp,
      });
      return {
        mfaRequired: true,
        mfaMethod: 'email',
        mfaToken,
        maskedEmail,
        message: `A 6-digit verification code has been sent to ${maskedEmail}.`,
      };
    }
  }

  return { mfaRequired: false };
}

/**
 * Completes Step-2 MFA verification and issues an MFA-verified Admin JWT.
 */
export async function completeAdminMfaChallenge(
  mfaToken: string,
  otp: string,
  clientIp: string
): Promise<
  | {
      ok: true;
      token: string;
      admin: { id: string | number; username: string; email: string; phone: string; avatar: string };
    }
  | { ok: false; error: string; status: number }
> {
  const verified = verifyMfaChallengeToken(mfaToken);
  if (!verified.valid || !verified.payload) {
    return { ok: false, error: verified.error || 'Invalid MFA session.', status: 401 };
  }

  const p = verified.payload;
  const lockKey = `mfa:${p.email}`;
  const lockCheck = isAuthLocked(clientIp, lockKey);
  if (lockCheck.locked) {
    logAuditEvent({
      eventType: 'AUTH_LOCKOUT',
      severity: 'critical',
      actorEmail: p.email,
      actorRole: 'admin',
      ipAddress: clientIp,
      action: 'Admin MFA verification locked due to repeated invalid codes',
      status: 'BLOCKED',
    });
    return {
      ok: false,
      error: `Too many invalid MFA attempts. Try again in ${Math.ceil(lockCheck.retryAfterSeconds / 60)} minute(s).`,
      status: 429,
    };
  }

  const cleanOtp = String(otp || '').replace(/\D/g, '');
  let codeValid = false;

  if (p.method === 'totp') {
    const secret = await getAdminTotpSecret(p.email);
    if (secret) {
      codeValid = verifyTotpCode(secret, cleanOtp);
    }
  } else if (p.method === 'email' && p.otpHash) {
    const candidateHash = hashOtpWithSalt(cleanOtp, p.nonce);
    const a = Buffer.from(candidateHash);
    const b = Buffer.from(p.otpHash);
    codeValid = a.length === b.length && crypto.timingSafeEqual(a, b);
  }

  if (!codeValid) {
    recordFailedAuth(`auth_fail:${clientIp}:${lockKey}`);
    logAuditEvent({
      eventType: 'AUTH_LOGIN_FAILURE',
      severity: 'warning',
      actorEmail: p.email,
      actorRole: 'admin',
      ipAddress: clientIp,
      action: `Invalid admin MFA (${p.method}) verification attempt`,
      status: 'FAILURE',
    });
    return { ok: false, error: 'Invalid verification code. Please try again.', status: 401 };
  }

  clearFailedAuth(`auth_fail:${clientIp}:${lockKey}`);

  const adminToken = generateAdminToken(p.username, p.email, { mfa: true });
  logAuditEvent({
    eventType: 'AUTH_LOGIN_SUCCESS',
    severity: 'info',
    actorEmail: p.email,
    actorRole: 'admin',
    ipAddress: clientIp,
    action: `Administrator authenticated with 2FA MFA (${p.method})`,
    status: 'SUCCESS',
  });

  return {
    ok: true,
    token: adminToken,
    admin: {
      id: p.id,
      username: p.username,
      email: p.email,
      phone: p.phone || '',
      avatar: p.avatar || '',
    },
  };
}
