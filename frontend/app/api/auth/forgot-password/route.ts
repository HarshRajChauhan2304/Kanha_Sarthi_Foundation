import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin } from '@/lib/supabase';
import { getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { hashPassword } from '@/lib/security';
import { sendEmail, isEmailServiceConfigured } from '@/lib/email';
import { checkRateLimit, clearFailedAuth, getClientIp, isAuthLocked, recordFailedAuth } from '@/lib/rate-limiter';
import { sanitizeString } from '@/lib/sanitize';
import { revokeSessionsForEmail } from '@/lib/session-revocation';
import { logAuditEvent } from '@/lib/audit-logger';

export const dynamic = 'force-dynamic';

const OTP_FILE = 'otps.json';

interface OtpStoreEntry {
  otp: string;
  expiresAt: number;
}

function maskEmail(email: string): string {
  const [user, domain] = email.split('@');
  if (!domain) return email;
  const shown = user.length <= 2 ? user[0] || '' : user.slice(0, 2);
  return `${shown}***@${domain}`;
}

async function resolveAccountByIdentifier(rawIdentifier: string): Promise<{
  email: string;
  name: string;
  isAdmin: boolean;
  isVolunteer: boolean;
  isUser: boolean;
} | null> {
  const clean = rawIdentifier.trim().toLowerCase();
  if (!clean) return null;

  let resolvedEmail = clean.includes('@') ? clean : '';
  let resolvedName = '';
  let isAdmin = false;
  let isVolunteer = false;
  let isUser = false;

  const [localAdmins, localVols, localUsers] = await Promise.all([
    getResilientData<any[]>('admin_users.json', []),
    getResilientData<any[]>('volunteer_applications.json', []),
    getResilientData<any[]>('users.json', []),
  ]);

  const adminMatchLocal = (Array.isArray(localAdmins) ? localAdmins : []).find(
    (a) => a.email?.trim().toLowerCase() === clean || a.username?.trim().toLowerCase() === clean
  );
  if (adminMatchLocal) {
    isAdmin = true;
    resolvedEmail = resolvedEmail || String(adminMatchLocal.email || '').trim().toLowerCase();
    resolvedName = resolvedName || adminMatchLocal.username || '';
  }

  const volMatchLocal = (Array.isArray(localVols) ? localVols : []).find(
    (v) => v.email?.trim().toLowerCase() === clean || v.name?.trim().toLowerCase() === clean
  );
  if (volMatchLocal) {
    isVolunteer = true;
    resolvedEmail = resolvedEmail || String(volMatchLocal.email || '').trim().toLowerCase();
    resolvedName = resolvedName || volMatchLocal.name || '';
  }

  const userMatchLocal = (Array.isArray(localUsers) ? localUsers : []).find(
    (u) => u.email?.trim().toLowerCase() === clean || u.username?.trim().toLowerCase() === clean
  );
  if (userMatchLocal) {
    isUser = true;
    resolvedEmail = resolvedEmail || String(userMatchLocal.email || '').trim().toLowerCase();
    resolvedName = resolvedName || userMatchLocal.username || '';
  }

  // Also check Supabase tables if still unmatched or to catch DB-only accounts
  if (!isAdmin) {
    try {
      const { data } = await supabaseAdmin
        .from('admin_users')
        .select('email, username')
        .or(`email.eq.${clean},username.eq.${clean}`)
        .maybeSingle();
      if (data?.email) {
        isAdmin = true;
        resolvedEmail = resolvedEmail || String(data.email).trim().toLowerCase();
        resolvedName = resolvedName || data.username || '';
      }
    } catch {}
  }

  if (!isVolunteer) {
    try {
      const { data } = await supabaseAdmin
        .from('volunteer_applications')
        .select('email, name')
        .or(`email.eq.${clean},name.eq.${clean}`)
        .maybeSingle();
      if (data?.email) {
        isVolunteer = true;
        resolvedEmail = resolvedEmail || String(data.email).trim().toLowerCase();
        resolvedName = resolvedName || data.name || '';
      }
    } catch {}
  }

  if (!isUser) {
    try {
      const { data } = await supabase
        .from('users')
        .select('email, username')
        .or(`email.eq.${clean},username.eq.${clean}`)
        .maybeSingle();
      if (data?.email) {
        isUser = true;
        resolvedEmail = resolvedEmail || String(data.email).trim().toLowerCase();
        resolvedName = resolvedName || data.username || '';
      }
    } catch {}
  }

  if (!resolvedEmail || (!isAdmin && !isVolunteer && !isUser)) {
    return null;
  }

  return { email: resolvedEmail, name: resolvedName || 'Member', isAdmin, isVolunteer, isUser };
}

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const body = await request.json();
    const action = String(body.action || '').trim();
    const rawIdentifier = sanitizeString(body.identifier || body.email || '', 150);

    if (!rawIdentifier) {
      return NextResponse.json(
        { success: false, error: 'Please enter your registered email address or username.' },
        { status: 400 }
      );
    }

    if (action === 'send_otp') {
      const account = await resolveAccountByIdentifier(rawIdentifier);
      if (!account) {
        return NextResponse.json(
          { success: false, error: 'No registered account found with that email or username.' },
          { status: 404 }
        );
      }

      const rateCheck = checkRateLimit(`forgot_otp:${clientIp}:${account.email}`, 4, 10 * 60 * 1000);
      if (!rateCheck.allowed) {
        return NextResponse.json(
          {
            success: false,
            error: `Too many reset requests. Please try again in ${Math.ceil(rateCheck.retryAfterSeconds / 60)} minute(s).`,
          },
          { status: 429 }
        );
      }

      const code = Math.floor(100000 + Math.random() * 900000).toString();
      const otpKey = `reset:${account.email}`;
      const rawOtps = await getResilientData<Record<string, OtpStoreEntry>>(OTP_FILE, {});
      const otps = rawOtps && typeof rawOtps === 'object' && !Array.isArray(rawOtps) ? { ...rawOtps } : {};
      otps[otpKey] = {
        otp: code,
        expiresAt: Date.now() + 10 * 60 * 1000,
      };
      await saveResilientFallback(OTP_FILE, otps);

      const emailConfigured = isEmailServiceConfigured();
      let emailSent = false;
      if (emailConfigured) {
        const sendRes = await sendEmail({
          to: account.email,
          subject: `${code} - Reset Your Kanha Sarthi Foundation Password`,
          html: `
            <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 16px;">
              <h2 style="color: #1E4D2B; margin-top: 0;">Kanha Sarthi Foundation - Password Reset</h2>
              <p style="color: #374151; font-size: 14px;">Namaste ${account.name},</p>
              <p style="color: #374151; font-size: 14px;">Use this 6-digit verification code to reset your account password:</p>
              <div style="background-color: #f0fdf4; border: 2px dashed #16a34a; border-radius: 12px; padding: 16px; text-align: center; margin: 20px 0;">
                <span style="font-size: 30px; font-weight: 900; letter-spacing: 6px; color: #1E4D2B; font-family: monospace;">${code}</span>
              </div>
              <p style="color: #6b7280; font-size: 12px;">Valid for 10 minutes. If you did not request a password reset, you can safely ignore this email.</p>
            </div>
          `,
        });
        emailSent = sendRes.sent;
      }

      if (process.env.NODE_ENV !== 'production') {
        console.log(`\n[DEV FORGOT-PASSWORD OTP] Account: ${account.email} | OTP: ${code}\n`);
      }

      if (!emailSent) {
        return NextResponse.json(
          {
            success: false,
            error: emailConfigured
              ? 'Could not deliver reset OTP email right now. Please try again shortly or contact Admin.'
              : 'Email service (SMTP/Resend) is not configured on the server. Please contact Kanha Sarthi Foundation Admin to reset your password.',
          },
          { status: 503 }
        );
      }

      return NextResponse.json({
        success: true,
        resolvedEmail: account.email,
        maskedEmail: maskEmail(account.email),
        message: `A 6-digit reset OTP has been sent to ${maskEmail(account.email)}.`,
      });
    }

    if (action === 'reset_password') {
      const otp = String(body.otp || '').trim();
      const newPassword = String(body.newPassword || '').trim();

      if (!otp || !newPassword) {
        return NextResponse.json(
          { success: false, error: '6-digit OTP and new password are required.' },
          { status: 400 }
        );
      }

      const account = await resolveAccountByIdentifier(rawIdentifier);
      if (!account) {
        return NextResponse.json(
          { success: false, error: 'Account not found.' },
          { status: 404 }
        );
      }

      const lockCheck = isAuthLocked(clientIp, `reset:${account.email}`);
      if (lockCheck.locked) {
        return NextResponse.json(
          {
            success: false,
            error: `Too many invalid OTP attempts. Please retry in ${Math.ceil(lockCheck.retryAfterSeconds / 60)} minute(s).`,
          },
          { status: 429 }
        );
      }

      if (account.isAdmin && newPassword.length < 8) {
        return NextResponse.json(
          { success: false, error: 'Admin password must be at least 8 characters long.' },
          { status: 400 }
        );
      }
      if (newPassword.length < 6) {
        return NextResponse.json(
          { success: false, error: 'Password must be at least 6 characters long.' },
          { status: 400 }
        );
      }

      const otpKey = `reset:${account.email}`;
      const rawOtps = await getResilientData<Record<string, OtpStoreEntry>>(OTP_FILE, {});
      const otps = rawOtps && typeof rawOtps === 'object' && !Array.isArray(rawOtps) ? { ...rawOtps } : {};
      const entry = otps[otpKey];

      if (!entry || entry.otp !== otp || entry.expiresAt <= Date.now()) {
        recordFailedAuth(`auth_fail:${clientIp}:reset:${account.email}`);
        return NextResponse.json(
          { success: false, error: 'Invalid or expired OTP code. Please request a new code.' },
          { status: 400 }
        );
      }

      clearFailedAuth(`auth_fail:${clientIp}:reset:${account.email}`);
      clearFailedAuth(`auth_fail:${clientIp}:${account.email}`);
      clearFailedAuth(`auth_fail:${clientIp}:${rawIdentifier.toLowerCase()}`);

      delete otps[otpKey];
      await saveResilientFallback(OTP_FILE, otps);

      const hashedPassword = hashPassword(newPassword);

      // Update across all stores matching this account's email
      const [localAdmins, localVols, localUsers] = await Promise.all([
        getResilientData<any[]>('admin_users.json', []),
        getResilientData<any[]>('volunteer_applications.json', []),
        getResilientData<any[]>('users.json', []),
      ]);

      if (Array.isArray(localAdmins)) {
        let changed = false;
        const nextAdmins = localAdmins.map((a) => {
          if (a.email?.trim().toLowerCase() === account.email) {
            changed = true;
            return { ...a, password: hashedPassword };
          }
          return a;
        });
        if (changed) await saveResilientFallback('admin_users.json', nextAdmins);
        if (account.isAdmin) {
          try {
            await supabaseAdmin
              .from('admin_users')
              .update({ password: hashedPassword })
              .eq('email', account.email);
          } catch {}
        }
      }

      if (Array.isArray(localVols)) {
        let changed = false;
        const nextVols = localVols.map((v) => {
          if (v.email?.trim().toLowerCase() === account.email) {
            changed = true;
            return { ...v, password: hashedPassword };
          }
          return v;
        });
        if (changed) await saveResilientFallback('volunteer_applications.json', nextVols);
        if (account.isVolunteer) {
          try {
            await supabaseAdmin
              .from('volunteer_applications')
              .update({ password: hashedPassword })
              .eq('email', account.email);
          } catch {}
        }
      }

      if (Array.isArray(localUsers)) {
        let changed = false;
        const nextUsers = localUsers.map((u) => {
          if (u.email?.trim().toLowerCase() === account.email) {
            changed = true;
            return { ...u, password: hashedPassword };
          }
          return u;
        });
        if (changed) await saveResilientFallback('users.json', nextUsers);
        if (account.isUser) {
          try {
            await supabaseAdmin
              .from('users')
              .update({ password: hashedPassword })
              .eq('email', account.email);
          } catch {}
        }
      }

      await revokeSessionsForEmail(account.email);

      logAuditEvent({
        eventType: 'AUTH_PASSWORD_CHANGE',
        severity: 'warning',
        actorEmail: account.email,
        actorRole: account.isAdmin ? 'admin' : account.isVolunteer ? 'volunteer' : 'user',
        ipAddress: clientIp,
        action: `Completed email OTP password reset for ${account.email}`,
        status: 'SUCCESS',
      });

      return NextResponse.json({
        success: true,
        message: 'Password has been reset successfully! You can now sign in with your new password.',
      });
    }

    return NextResponse.json({ success: false, error: 'Invalid forgot-password action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Password reset error. Please try again.' },
      { status: 500 }
    );
  }
}
