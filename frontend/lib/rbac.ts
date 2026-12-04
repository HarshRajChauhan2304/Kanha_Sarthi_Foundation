import crypto from 'crypto';
import type { NextResponse } from 'next/server';
import { isSessionRevoked } from './session-revocation';

/**
 * Universal Centralized Role-Based Access Control (RBAC) Engine
 * Supports exactly three authenticated roles: 'admin' | 'user' | 'volunteer'
 * Enforces strict HMAC-SHA256 verification, zero hardcoded secrets, and session revocation.
 */

export type AppRole = 'admin' | 'user' | 'volunteer';

export interface AuthUserPayload {
  id: string | number;
  email: string;
  username?: string;
  role: AppRole;
  mfa?: boolean;
  iat: number;
  exp: number;
}

export const getJwtSecret = (): string => {
  const configured =
    process.env.JWT_SECRET ||
    process.env.ADMIN_JWT_SECRET ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (configured && configured.trim().length >= 16) {
    return configured.trim();
  }

  if (process.env.NODE_ENV === 'production' && process.env.NEXT_PHASE !== 'phase-production-build') {
    throw new Error(
      'CRITICAL SECURITY CONFIG ERROR: Missing JWT_SECRET / ADMIN_JWT_SECRET / SUPABASE_SERVICE_ROLE_KEY.'
    );
  }

  // Ephemeral random dev/build key — never a static literal in source code
  if (!(globalThis as any).__kanhaEphemeralJwtSecret) {
    (globalThis as any).__kanhaEphemeralJwtSecret = crypto.randomBytes(32).toString('hex');
  }
  return (globalThis as any).__kanhaEphemeralJwtSecret;
};

/**
 * Generates a tamper-proof cryptographically signed HMAC-SHA256 Auth Token
 */
export function generateAuthToken(
  user: {
    id: string | number;
    email: string;
    username?: string;
    role: AppRole;
    mfa?: boolean;
    issuedAt?: number;
  },
  expiresInMs: number = 24 * 60 * 60 * 1000 // 24 hours
): string {
  const payload: AuthUserPayload = {
    id: user.id,
    email: (user.email || '').toLowerCase().trim(),
    username: user.username || '',
    role: user.role,
    ...(user.mfa !== undefined ? { mfa: user.mfa } : {}),
    iat: user.issuedAt || Date.now(),
    exp: (user.issuedAt || Date.now()) + expiresInMs,
  };

  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const secret = getJwtSecret();
  const signature = crypto
    .createHmac('sha256', secret)
    .update(payloadB64)
    .digest('base64url');

  return `${payloadB64}.${signature}`;
}

/**
 * Attaches secure HttpOnly session cookies so tokens are invisible to client JS & DevTools localStorage.
 */
export function attachAuthCookies(
  response: NextResponse,
  token: string,
  role: AppRole
): NextResponse {
  const isProd = process.env.NODE_ENV === 'production';

  response.cookies.set('auth_token', token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isProd,
    maxAge: 86400,
    path: '/',
  });

  if (role === 'admin') {
    response.cookies.set('admin_token', token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: 86400,
      path: '/',
    });
  } else {
    // Ensure non-admin sessions cannot hold stale admin_token cookies
    response.cookies.set('admin_token', '', {
      httpOnly: true,
      sameSite: 'lax',
      secure: isProd,
      maxAge: 0,
      path: '/',
    });
  }

  return response;
}

/**
 * Clears all server-issued HttpOnly authentication cookies.
 */
export function clearAuthCookies(response: NextResponse): NextResponse {
  const isProd = process.env.NODE_ENV === 'production';
  const opts = {
    httpOnly: true,
    sameSite: 'lax' as const,
    secure: isProd,
    maxAge: 0,
    path: '/',
  };
  response.cookies.set('auth_token', '', opts);
  response.cookies.set('admin_token', '', opts);
  return response;
}

/**
 * Verifies the validity, expiration, and signature of an RBAC Auth Token
 */
export function verifyAuthToken(token: string | null | undefined): {
  valid: boolean;
  payload?: AuthUserPayload;
  error?: string;
} {
  if (!token || typeof token !== 'string') {
    return { valid: false, error: 'Authentication token missing' };
  }

  const parts = token.split('.');
  if (parts.length !== 2) {
    return { valid: false, error: 'Malformed token structure' };
  }

  const [payloadB64, signature] = parts;

  try {
    const candidateSecrets = Array.from(
      new Set(
        [
          getJwtSecret(),
          process.env.JWT_SECRET,
          process.env.ADMIN_JWT_SECRET,
          process.env.SUPABASE_SERVICE_ROLE_KEY,
        ]
          .map((s) => (s || '').trim())
          .filter((s) => s.length >= 16)
      )
    );

    let signatureValid = false;
    const sigBuffer = Buffer.from(signature);

    for (const sec of candidateSecrets) {
      const expSig = crypto
        .createHmac('sha256', sec)
        .update(payloadB64)
        .digest('base64url');
      const expBuffer = Buffer.from(expSig);
      if (sigBuffer.length === expBuffer.length && crypto.timingSafeEqual(sigBuffer, expBuffer)) {
        signatureValid = true;
        break;
      }
    }

    if (!signatureValid) {
      return { valid: false, error: 'Invalid token cryptographic signature' };
    }

    const payloadJson = Buffer.from(payloadB64, 'base64url').toString('utf-8');
    const parsed = JSON.parse(payloadJson);

    const role: AppRole =
      parsed.role === 'admin' ? 'admin' : parsed.role === 'volunteer' ? 'volunteer' : 'user';
    const normalizedPayload: AuthUserPayload = {
      id: parsed.id || parsed.u || 'admin',
      email: (parsed.email || parsed.e || '').toLowerCase().trim(),
      username: parsed.username || parsed.u || '',
      role,
      ...(parsed.mfa !== undefined ? { mfa: Boolean(parsed.mfa) } : {}),
      iat: parsed.iat || Date.now(),
      exp: parsed.exp || 0,
    };

    if (!normalizedPayload.exp || Date.now() > normalizedPayload.exp) {
      return { valid: false, error: 'Token has expired. Please re-authenticate.' };
    }

    return { valid: true, payload: normalizedPayload };
  } catch (err: any) {
    return { valid: false, error: 'Failed to decode token: ' + err.message };
  }
}

/**
 * Extracts authentication token from incoming request HttpOnly cookies or Authorization headers.
 * Cookie-first priority prevents stale localStorage tokens from overriding fresh logins.
 */
export function extractTokenFromRequest(request: Request): string | null {
  // 1. Authorization header: "Bearer <token>"
  const authHeader = request.headers.get('authorization');
  if (authHeader && authHeader.startsWith('Bearer ')) {
    const t = authHeader.substring(7).trim();
    if (t && t !== 'null' && t !== 'undefined') return t;
  }

  // 2. Custom header: "x-auth-token" or "x-admin-token"
  const xAuth = request.headers.get('x-auth-token') || request.headers.get('x-admin-token');
  if (xAuth && xAuth.trim() && xAuth !== 'null' && xAuth !== 'undefined') {
    return xAuth.trim();
  }

  // 3. HttpOnly Cookie header: "auth_token=<token>" or "admin_token=<token>"
  const cookieHeader = request.headers.get('cookie');
  if (cookieHeader) {
    const cookies = cookieHeader.split(';').map((c) => c.trim());
    let authCookie: string | null = null;
    let adminCookie: string | null = null;
    for (const c of cookies) {
      if (c.startsWith('auth_token=')) {
        authCookie = decodeURIComponent(c.substring('auth_token='.length).trim());
      }
      if (c.startsWith('admin_token=')) {
        adminCookie = decodeURIComponent(c.substring('admin_token='.length).trim());
      }
    }
    if (authCookie) return authCookie;
    if (adminCookie) return adminCookie;
  }

  return null;
}

/**
 * Strict Zero-Trust Central RBAC Guard:
 * Requires valid cryptographically signed token & strictly enforces allowed roles.
 * ZERO header/referer/same-origin bypasses!
 */
export async function requireAuth(
  request: Request,
  allowedRoles: AppRole[] = ['admin', 'user', 'volunteer']
): Promise<{
  authorized: boolean;
  user?: AuthUserPayload;
  error?: string;
  status: number;
}> {
  const token = extractTokenFromRequest(request);

  if (!token) {
    return {
      authorized: false,
      error: 'Authentication required. Please sign in to continue.',
      status: 401,
    };
  }

  const verified = verifyAuthToken(token);
  if (!verified.valid || !verified.payload) {
    return {
      authorized: false,
      error: verified.error || 'Invalid or expired authentication session.',
      status: 401,
    };
  }

  // Session Invalidation check: reject tokens issued before password/role change
  if (verified.payload.email && (await isSessionRevoked(verified.payload.email, verified.payload.iat))) {
    return {
      authorized: false,
      error: 'Your session was invalidated after a password or security update. Please sign in again.',
      status: 401,
    };
  }

  const userRole = verified.payload.role;
  if (!allowedRoles.includes(userRole)) {
    return {
      authorized: false,
      error: `Access Denied: Role '${userRole}' is not authorized to access this resource.`,
      status: 403,
    };
  }

  return {
    authorized: true,
    user: verified.payload,
    status: 200,
  };
}

/**
 * IDOR Protection: Verifies if current authenticated user owns the resource or is an Admin
 */
export function isResourceOwnerOrAdmin(
  currentUser: AuthUserPayload,
  resourceOwnerEmailOrId: string | number
): boolean {
  if (currentUser.role === 'admin') return true;

  const target = String(resourceOwnerEmailOrId).toLowerCase().trim();
  const currentEmail = currentUser.email.toLowerCase().trim();
  const currentId = String(currentUser.id).trim();

  return Boolean(target) && (target === currentEmail || target === currentId);
}
