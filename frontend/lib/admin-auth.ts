import { generateAuthToken, verifyAuthToken, requireAuth } from './rbac';

/**
 * Cryptographically Secure Admin Authentication & Token Verification (HMAC-SHA256)
 * Delegates secret management and signing directly to RBAC with zero hardcoded secrets.
 */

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
export function generateAdminToken(
  username: string,
  email: string,
  options?: { mfa?: boolean; issuedAt?: number }
): string {
  return generateAuthToken({
    id: username || 'admin',
    email,
    username: username || 'Admin',
    role: 'admin',
    mfa: options?.mfa ?? true,
    issuedAt: options?.issuedAt,
  });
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
 * Strictly verifies admin authorization from cryptographic Bearer/cookie tokens
 * AND validates session revocation state via centralized RBAC.
 */
export async function verifyAdminAuth(request: Request): Promise<{
  authorized: boolean;
  admin?: AdminPayload;
  error?: string;
}> {
  const rbac = await requireAuth(request, ['admin']);
  if (!rbac.authorized || !rbac.user) {
    return { authorized: false, error: rbac.error || 'Unauthorized: Valid Admin Credentials Required' };
  }
  return {
    authorized: true,
    admin: {
      u: rbac.user.username || 'Admin',
      e: rbac.user.email,
      role: 'admin',
      iat: rbac.user.iat,
      exp: rbac.user.exp,
    },
  };
}
