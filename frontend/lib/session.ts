/**
 * Universal Client-Side Session & Auto-Logout Manager
 *
 * Security hardening:
 * - Zero secrets, JWT tokens, passwords, Aadhaar numbers, emails, phone numbers,
 *   DOBs, or private PII are ever persisted in localStorage.
 * - Authoritative identity & role checks always verify the signed HttpOnly server cookie
 *   via `GET /api/auth/me`.
 * - Automatically expires and cleans up sessions after:
 *   1. Inactivity Timeout: 10 minutes of no user interaction (clicks, scrolls, keypresses)
 *   2. Max Session Lifetime: 24 hours absolute maximum from login time
 */

export const INACTIVITY_TIMEOUT_MS = 10 * 60 * 1000; // 10 minutes
export const MAX_SESSION_LIFETIME_MS = 24 * 60 * 60 * 1000; // 24 hours

export type SessionRole = 'user' | 'admin' | 'volunteer';

let lastTouchTime = 0;

/**
 * Scrubs any legacy PII or token keys so nothing sensitive lingers in browser localStorage.
 */
function scrubSensitiveLocalStorageKeys() {
  if (typeof window === 'undefined') return;
  const legacySensitiveKeys = [
    'auth_token',
    'admin_token',
    'user_email',
    'user_phone',
    'user_dob',
    'user_gender',
    'user_bio',
    'admin_email',
    'admin_phone',
    'password',
  ];
  for (const key of legacySensitiveKeys) {
    localStorage.removeItem(key);
  }
}

/**
 * Creates a non-PII client UI session hint alongside the server HttpOnly cookie.
 */
export function createSession(role: SessionRole, userData?: any) {
  if (typeof window === 'undefined') return;

  scrubSensitiveLocalStorageKeys();

  const now = Date.now();
  localStorage.setItem('session_created_at', String(now));
  localStorage.setItem('session_last_active', String(now));
  localStorage.setItem('session_role', role);

  const resolvedRole =
    role === 'admin'
      ? 'Admin'
      : role === 'volunteer'
      ? 'Volunteer'
      : 'Donor & Supporter';
  localStorage.setItem('user_role', resolvedRole);

  if (role === 'admin') {
    localStorage.removeItem('auth');
    localStorage.removeItem('volunteer_session');
    localStorage.setItem('admin_auth', 'true');
    if (userData?.username) localStorage.setItem('admin_username', String(userData.username));
    if (userData?.avatar) localStorage.setItem('admin_avatar', String(userData.avatar));
  } else if (role === 'volunteer') {
    localStorage.removeItem('auth');
    localStorage.removeItem('admin_auth');
    // Store ONLY non-sensitive display metadata for navbar rendering
    const minimalVolUI = {
      id: userData?.id,
      name: userData?.name || userData?.username || 'Volunteer',
      profile_photo: userData?.profile_photo || userData?.avatar || '',
      role: 'volunteer',
      status: userData?.status || 'Approved',
    };
    localStorage.setItem('volunteer_session', JSON.stringify(minimalVolUI));
  } else {
    localStorage.removeItem('admin_auth');
    localStorage.removeItem('volunteer_session');
    localStorage.setItem('auth', 'true');
    if (userData?.username) localStorage.setItem('user_name', String(userData.username));
    if (userData?.avatar) localStorage.setItem('user_avatar', String(userData.avatar));
  }

  window.dispatchEvent(new Event('session_update'));
  window.dispatchEvent(new Event('storage'));
}

/**
 * Verifies the active session against the server HttpOnly cookie via `/api/auth/me`.
 * Prevents DevTools/console localStorage spoofing (e.g., setting `admin_auth = "true"`).
 */
export async function verifyServerSession(): Promise<{
  authenticated: boolean;
  role: SessionRole | null;
  user: any | null;
}> {
  if (typeof window === 'undefined') {
    return { authenticated: false, role: null, user: null };
  }
  scrubSensitiveLocalStorageKeys();

  try {
    const res = await fetch('/api/auth/me', {
      method: 'GET',
      credentials: 'include',
      cache: 'no-store',
    });
    if (!res.ok) {
      clearAllSessions(true);
      return { authenticated: false, role: null, user: null };
    }
    const data = await res.json();
    if (!data?.authenticated || !data?.role) {
      clearAllSessions(true);
      return { authenticated: false, role: null, user: null };
    }

    // Keep UI display hint synchronized with verified server session without storing PII
    const now = Date.now();
    if (!localStorage.getItem('session_created_at')) {
      localStorage.setItem('session_created_at', String(now));
    }
    localStorage.setItem('session_last_active', String(now));
    localStorage.setItem('session_role', data.role);

    if (data.role === 'admin') {
      localStorage.setItem('admin_auth', 'true');
      localStorage.setItem('user_role', 'Admin');
      if (data.user?.username) localStorage.setItem('admin_username', String(data.user.username));
      if (data.user?.avatar) localStorage.setItem('admin_avatar', String(data.user.avatar));
    } else if (data.role === 'volunteer') {
      localStorage.setItem('user_role', 'Volunteer');
      localStorage.setItem(
        'volunteer_session',
        JSON.stringify({
          id: data.user?.id,
          name: data.user?.name || data.user?.username || 'Volunteer',
          profile_photo: data.user?.profile_photo || data.user?.avatar || '',
          role: 'volunteer',
          status: data.user?.status || 'Approved',
        })
      );
    } else {
      localStorage.setItem('auth', 'true');
      localStorage.setItem('user_role', 'Donor & Supporter');
      if (data.user?.username) localStorage.setItem('user_name', String(data.user.username));
      if (data.user?.avatar) localStorage.setItem('user_avatar', String(data.user.avatar));
    }

    return {
      authenticated: true,
      role: data.role as SessionRole,
      user: data.user,
    };
  } catch {
    return { authenticated: false, role: null, user: null };
  }
}

/**
 * Updates the last active timestamp on user interaction (throttled to once every 30s).
 */
export function touchSession() {
  if (typeof window === 'undefined') return;
  scrubSensitiveLocalStorageKeys();

  const userAuth = localStorage.getItem('auth') === 'true';
  const adminAuth = localStorage.getItem('admin_auth') === 'true';
  const volSession = !!localStorage.getItem('volunteer_session');
  if (!userAuth && !adminAuth && !volSession) return;

  const lastActiveStr = localStorage.getItem('session_last_active');
  const now = Date.now();

  if (lastActiveStr) {
    const lastActive = parseInt(lastActiveStr, 10);
    if (now - lastActive > INACTIVITY_TIMEOUT_MS) {
      triggerSessionExpired();
      return;
    }
  }

  if (now - lastTouchTime < 30000) return;
  lastTouchTime = now;

  const createdAt = localStorage.getItem('session_created_at');
  if (!createdAt) return;

  localStorage.setItem('session_last_active', String(now));
}

/**
 * Checks if the current session has expired due to inactivity or max duration.
 */
export function isSessionExpired(): boolean {
  if (typeof window === 'undefined') return false;
  scrubSensitiveLocalStorageKeys();

  const userAuth = localStorage.getItem('auth') === 'true';
  const adminAuth = localStorage.getItem('admin_auth') === 'true';
  const volSession = !!localStorage.getItem('volunteer_session');

  if (!userAuth && !adminAuth && !volSession) {
    return false;
  }

  const now = Date.now();
  const createdAtStr = localStorage.getItem('session_created_at');
  const lastActiveStr = localStorage.getItem('session_last_active');

  if (!createdAtStr || !lastActiveStr) {
    localStorage.setItem('session_created_at', String(now));
    localStorage.setItem('session_last_active', String(now));
    return false;
  }

  const createdAt = parseInt(createdAtStr, 10);
  const lastActive = parseInt(lastActiveStr, 10);

  const isIdleExpired = now - lastActive > INACTIVITY_TIMEOUT_MS;
  const isLifetimeExpired = now - createdAt > MAX_SESSION_LIFETIME_MS;

  if (isIdleExpired || isLifetimeExpired) {
    triggerSessionExpired();
    return true;
  }

  return false;
}

/**
 * Returns true if an active, non-expired session UI hint exists
 */
export function hasActiveSession(): boolean {
  if (typeof window === 'undefined') return false;
  if (isSessionExpired()) return false;

  const userAuth = localStorage.getItem('auth') === 'true';
  const adminAuth = localStorage.getItem('admin_auth') === 'true';
  const volSession = !!localStorage.getItem('volunteer_session');

  return userAuth || adminAuth || volSession;
}

/**
 * Returns the current active session role, or null
 */
export function getActiveSessionRole(): SessionRole | null {
  if (!hasActiveSession()) return null;
  const role = localStorage.getItem('session_role') as SessionRole;
  if (role) return role;

  if (localStorage.getItem('admin_auth') === 'true') return 'admin';
  if (localStorage.getItem('volunteer_session')) return 'volunteer';
  if (localStorage.getItem('auth') === 'true') return 'user';
  return null;
}

/**
 * Explicitly triggers automatic session expiration due to inactivity or timeout.
 */
export function triggerSessionExpired() {
  if (typeof window === 'undefined') return;
  clearAllSessions();
  window.dispatchEvent(new Event('session_auto_expired'));
}

/**
 * Clears all client UI session metadata and calls server `/api/auth/logout` to invalidate HttpOnly cookies.
 */
export function clearAllSessions(skipServerLogout = false) {
  if (typeof window === 'undefined') return;

  localStorage.removeItem('session_created_at');
  localStorage.removeItem('session_last_active');
  localStorage.removeItem('session_role');
  localStorage.removeItem('user_role');

  localStorage.removeItem('auth');
  localStorage.removeItem('user_name');
  localStorage.removeItem('user_avatar');

  localStorage.removeItem('admin_auth');
  localStorage.removeItem('admin_username');
  localStorage.removeItem('admin_avatar');

  localStorage.removeItem('volunteer_session');

  scrubSensitiveLocalStorageKeys();

  if (!skipServerLogout) {
    fetch('/api/auth/logout', {
      method: 'POST',
      credentials: 'include',
    }).catch(() => {});
  }

  window.dispatchEvent(new Event('session_update'));
  window.dispatchEvent(new Event('storage'));
}
