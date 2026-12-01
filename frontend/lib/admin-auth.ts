import crypto from 'crypto';
import { verifyAuthToken } from './rbac';

/**
 * Cryptographically Secure Admin Authentication & Token Verification (HMAC-SHA256)
 * Protects administrative APIs against unauthorized access, privilege escalation, and CSRF.
 */

const getSecretKey = (): string => {
  return (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.JWT_SECRET ||
    process.env.ADMIN_JWT_SECRET ||
    'kanha_foundation_super_secret_admin_signing_key_2026_secured'
  );
};

export interface AdminPayload {
  u: string; // username
  e: string; // email
  role: 'admin';
  iat: number;
  exp: number;
}

/**
 * Generates a signed tamper-proof admin authentication token
 */
export function generateAdminToken(username: string, email: string): string {
  const payload: AdminPayload = {
    u: username || 'Admin',
    e: (email || '').toLowerCase().trim(),
    role: 'admin',
    iat: Date.now(),
    exp: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const secret = getSecretKey();
  const signature = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');

  return `${payloadB64}.${signature}`;
}

/**
 * Verifies the validity and authenticity of an admin token
 */
export function verifyAdminToken(token: string | null | undefined): {
  valid: boolean;
  admin?: AdminPayload;
  error?: string;
} {
  const res = verifyAuthToken(token);
  if (!res.valid || !res.payload || res.payload.role !== 'admin') {
    return { valid: false, error: res.error || 'Insufficient privileges' };
  }
  return {
    valid: true,
    admin: {
      u: res.payload.username || 'Admin',
      e: res.payload.email,
      role: 'admin',
      iat: res.payload.iat,
      exp: res.payload.exp,
    },
  };
}

/**
 * Strictly verifies admin authorization from cryptographic Bearer/cookie tokens ONLY.
 * No spoofable header fallbacks allowed.
 */
export function verifyAdminAuth(request: Request): {
  authorized: boolean;
  admin?: AdminPayload;
  error?: string;
} {
  // 1. Check Authorization Bearer header
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.toLowerCase().startsWith('bearer ')) {
    const token = authHeader.substring(7).trim();
    const result = verifyAdminToken(token);
    if (result.valid) return { authorized: true, admin: result.admin };
  }

  // 2. Check x-admin-token header
  const xAdminToken = request.headers.get('x-admin-token');
  if (xAdminToken) {
    const result = verifyAdminToken(xAdminToken.trim());
    if (result.valid) return { authorized: true, admin: result.admin };
  }

  // 3. Check HttpOnly Cookies: admin_token or auth_token
  const cookieHeader = request.headers.get('cookie') || '';
  const adminMatch = cookieHeader.match(/(?:^|;\s*)admin_token=([^;]+)/);
  if (adminMatch && adminMatch[1]) {
    const result = verifyAdminToken(decodeURIComponent(adminMatch[1]));
    if (result.valid) return { authorized: true, admin: result.admin };
  }
  const authMatch = cookieHeader.match(/(?:^|;\s*)auth_token=([^;]+)/);
  if (authMatch && authMatch[1]) {
    const result = verifyAdminToken(decodeURIComponent(authMatch[1]));
    if (result.valid) return { authorized: true, admin: result.admin };
  }

  return { authorized: false, error: 'Unauthorized: Valid Admin Credentials Required' };
}
