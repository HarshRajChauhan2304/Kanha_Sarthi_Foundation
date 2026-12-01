import { NextResponse } from 'next/server';
import { clearAuthCookies, requireAuth } from '@/lib/rbac';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';

export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin', 'user', 'volunteer']);

  if (auth.authorized && auth.user) {
    logAuditEvent({
      eventType: 'AUTH_LOGOUT',
      severity: 'info',
      actorEmail: auth.user.email,
      actorRole: auth.user.role,
      ipAddress: getClientIp(request),
      action: `${auth.user.role} logged out securely and session cookies invalidated`,
      status: 'SUCCESS',
    });
  }

  const response = NextResponse.json({ success: true, message: 'Logged out securely.' });
  return clearAuthCookies(response);
}
