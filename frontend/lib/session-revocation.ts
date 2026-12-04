import { getResilientData, saveResilientFallback } from '@/lib/db-fallback';

/**
 * Distributed Session Revocation Registry
 * Invalidates previously issued JWT tokens immediately upon password change,
 * role modification, or account deletion across serverless instances.
 */

const FILE_NAME = 'session_revocations.json';
const CACHE_TTL_MS = 5000;
const MAX_RETENTION_MS = 48 * 60 * 60 * 1000; // 48 hours (exceeds 24h max JWT lifetime)

let cachedMap: Record<string, number> = {};
let lastLoadAt = 0;

async function loadRevocationMap(force = false): Promise<Record<string, number>> {
  const now = Date.now();
  if (!force && now - lastLoadAt < CACHE_TTL_MS) {
    return cachedMap;
  }

  try {
    const stored = await getResilientData<Record<string, number>>(FILE_NAME, {});
    if (stored && typeof stored === 'object' && !Array.isArray(stored)) {
      cachedMap = { ...cachedMap, ...stored };
    }
  } catch {
    // Keep existing in-memory cache on transient read failure
  }
  lastLoadAt = now;
  return cachedMap;
}

/**
 * Revokes all sessions for the given email issued strictly before `revokedAt`.
 * New tokens issued immediately afterward should use `iat >= revokedAt + 1`.
 */
export async function revokeSessionsForEmail(email: string): Promise<number> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) return Date.now();

  const revokedAt = Date.now();
  const map = await loadRevocationMap(true);
  const nextMap: Record<string, number> = {};

  // Prune expired revocation markers older than 48h
  for (const [k, ts] of Object.entries(map)) {
    if (typeof ts === 'number' && revokedAt - ts < MAX_RETENTION_MS) {
      nextMap[k] = ts;
    }
  }

  nextMap[cleanEmail] = revokedAt;
  cachedMap = nextMap;
  lastLoadAt = revokedAt;

  try {
    await saveResilientFallback(FILE_NAME, nextMap);
  } catch (err) {
    console.warn('Could not persist session_revocations fallback:', err);
  }

  return revokedAt;
}

/**
 * Checks whether a token issued at `iat` for `email` has been invalidated.
 */
export async function isSessionRevoked(email: string, iat: number): Promise<boolean> {
  const cleanEmail = (email || '').trim().toLowerCase();
  if (!cleanEmail) return false;

  const map = await loadRevocationMap(false);
  const revokedAt = map[cleanEmail];
  if (typeof revokedAt === 'number' && iat <= revokedAt) {
    return true;
  }
  return false;
}
