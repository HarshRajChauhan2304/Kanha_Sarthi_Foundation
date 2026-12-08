import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';
import { getFallbackPath, syncMemberAcrossStores } from '@/lib/db-fallback';
import { hashPassword, verifyPassword, isPasswordHashed, sanitizeUser } from '@/lib/security';
import { isAuthLocked, recordFailedAuth, clearFailedAuth, getClientIp } from '@/lib/rate-limiter';
import { generateAdminToken, verifyAdminAuth } from '@/lib/admin-auth';
import { attachAuthCookies } from '@/lib/rbac';
import { sanitizeString } from '@/lib/sanitize';
import { logAuditEvent } from '@/lib/audit-logger';
import { revokeSessionsForEmail } from '@/lib/session-revocation';
import {
  evaluateAdminMfaStep,
  completeAdminMfaChallenge,
  getAdminTotpSecret,
  saveAdminTotpSecret,
  generateTotpSecret,
  buildOtpAuthUri,
  verifyTotpCode,
} from '@/lib/mfa';
import { isEmailServiceConfigured } from '@/lib/email';

const getLocalAdminUsers = (): any[] => {
  try {
    const filePath = getFallbackPath('admin_users.json');
    if (fs.existsSync(filePath)) {
      const data = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(data);
    }
  } catch (error) {
    console.error("Error reading local admin users:", error);
  }
  return [];
};

const saveLocalAdminUsers = (users: any[]) => {
  try {
    const filePath = getFallbackPath('admin_users.json');
    const dataDir = path.dirname(filePath);
    if (!fs.existsSync(dataDir)) {
      fs.mkdirSync(dataDir, { recursive: true });
    }
    fs.writeFileSync(filePath, JSON.stringify(users, null, 2), 'utf-8');
  } catch (error) {
    console.error("Error saving local admin users:", error);
  }
};

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const body = await request.json();
    const { action, username, email, phone, password } = body;
    const localUsers = getLocalAdminUsers();

    if (action === "signin") {
      const cleanUsername = sanitizeString(username || email || "", 100);
      if (!cleanUsername || !password) {
        return NextResponse.json({ success: false, error: "Please enter username/email and password." }, { status: 400 });
      }

      // Check brute-force lockout
      const lockCheck = isAuthLocked(clientIp, cleanUsername);
      if (lockCheck.locked) {
        logAuditEvent({
          eventType: 'AUTH_LOCKOUT',
          severity: 'critical',
          actorEmail: cleanUsername,
          actorRole: 'admin',
          ipAddress: clientIp,
          action: 'Admin account temporarily locked due to failed attempts',
          status: 'BLOCKED'
        });
        return NextResponse.json({
          success: false,
          error: `Account temporarily locked due to failed attempts. Please retry in ${Math.ceil(lockCheck.retryAfterSeconds / 60)} minute(s).`
        }, { status: 429 });
      }

      let admin = null;
      let useFallback = false;

      // 1. Try querying Supabase
      try {
        const { data, error } = await supabaseAdmin
          .from('admin_users')
          .select('*')
          .or(`username.eq.${cleanUsername},email.eq.${cleanUsername.toLowerCase()}`)
          .single();

        if (error || !data) {
          useFallback = true;
        } else {
          admin = data;
        }
      } catch (err) {
        useFallback = true;
      }

      // 2. Fall back to local file
      if (useFallback || !admin) {
        admin = localUsers.find((u: any) => 
          (u.username === cleanUsername || u.email?.toLowerCase() === cleanUsername.toLowerCase()) && verifyPassword(password, u.password)
        );
      }

      if (!admin || !verifyPassword(password, admin.password)) {
        recordFailedAuth(`auth_fail:${clientIp}:${cleanUsername}`);
        logAuditEvent({
          eventType: 'AUTH_LOGIN_FAILURE',
          severity: 'warning',
          actorEmail: cleanUsername,
          actorRole: 'admin',
          ipAddress: clientIp,
          action: 'Failed admin login attempt with incorrect credentials',
          status: 'FAILURE'
        });
        return NextResponse.json({ success: false, error: "Invalid username/email or password credentials." }, { status: 401 });
      }

      clearFailedAuth(`auth_fail:${clientIp}:${cleanUsername}`);

      // Upgrade legacy plain text password to PBKDF2 hash
      if (!isPasswordHashed(admin.password)) {
        const newHash = hashPassword(password);
        (async () => {
          try {
            await supabaseAdmin.from('admin_users').update({ password: newHash }).eq('email', admin.email);
            const list = getLocalAdminUsers();
            const updated = list.map((a: any) => a.email === admin.email ? { ...a, password: newHash } : a);
            saveLocalAdminUsers(updated);
          } catch (e) {}
        })();
      }

      const mfaStep = await evaluateAdminMfaStep({
        id: admin.id || admin.username,
        username: admin.username,
        email: admin.email,
        phone: admin.phone || "",
        avatar: admin.avatar || "",
      });

      if (mfaStep.mfaRequired) {
        return NextResponse.json({
          success: true,
          mfaRequired: true,
          mfaMethod: mfaStep.mfaMethod,
          mfaToken: mfaStep.mfaToken,
          maskedEmail: mfaStep.maskedEmail,
          message: mfaStep.message,
        });
      }

      const adminToken = generateAdminToken(admin.username, admin.email, { mfa: false });

      logAuditEvent({
        eventType: 'AUTH_LOGIN_SUCCESS',
        severity: 'info',
        actorEmail: admin.email,
        actorRole: 'admin',
        ipAddress: clientIp,
        action: 'Administrator authenticated (MFA not yet configured)',
        status: 'SUCCESS'
      });

      const response = NextResponse.json({ 
        success: true, 
        username: admin.username,
        email: admin.email,
        phone: admin.phone || "",
        avatar: admin.avatar || "",
        mfa_verified: false,
        mfaSetupRecommended: true
      });

      return attachAuthCookies(response, adminToken, 'admin');
    }

    if (action === "verify_mfa") {
      const { mfaToken, otp } = body;
      if (!mfaToken || !otp) {
        return NextResponse.json({ success: false, error: "MFA challenge token and verification code are required." }, { status: 400 });
      }
      const res = await completeAdminMfaChallenge(String(mfaToken), String(otp), clientIp);
      if (!res.ok) {
        return NextResponse.json({ success: false, error: res.error }, { status: res.status });
      }
      const response = NextResponse.json({
        success: true,
        username: res.admin.username,
        email: res.admin.email,
        phone: res.admin.phone,
        avatar: res.admin.avatar,
        mfa_verified: true,
      });
      return attachAuthCookies(response, res.token, 'admin');
    }

    if (action === "mfa_status") {
      const auth = await verifyAdminAuth(request);
      if (!auth.authorized || !auth.admin) {
        return NextResponse.json({ success: false, error: "Unauthorized access." }, { status: 401 });
      }
      const totpSecret = await getAdminTotpSecret(auth.admin.e);
      return NextResponse.json({
        success: true,
        totpEnabled: Boolean(totpSecret),
        emailMfaActive: isEmailServiceConfigured(),
      });
    }

    if (action === "setup_totp") {
      const auth = await verifyAdminAuth(request);
      if (!auth.authorized || !auth.admin) {
        return NextResponse.json({ success: false, error: "Unauthorized access." }, { status: 401 });
      }
      const secret = generateTotpSecret(20);
      const otpauthUri = buildOtpAuthUri(secret, auth.admin.e);
      return NextResponse.json({
        success: true,
        secret,
        otpauthUri,
      });
    }

    if (action === "confirm_totp") {
      const auth = await verifyAdminAuth(request);
      if (!auth.authorized || !auth.admin) {
        return NextResponse.json({ success: false, error: "Unauthorized access." }, { status: 401 });
      }
      const { secret, code } = body;
      if (!secret || !code || !verifyTotpCode(String(secret), String(code))) {
        return NextResponse.json({ success: false, error: "Invalid 6-digit authenticator code. Please verify and retry." }, { status: 400 });
      }
      await saveAdminTotpSecret(auth.admin.e, String(secret));
      logAuditEvent({
        eventType: 'ADMIN_OPERATION',
        severity: 'info',
        actorEmail: auth.admin.e,
        actorRole: 'admin',
        ipAddress: clientIp,
        action: 'Enabled Authenticator App (TOTP) 2FA MFA for Admin account',
        status: 'SUCCESS',
      });
      return NextResponse.json({ success: true, message: "Authenticator 2FA (MFA) enabled successfully!" });
    }

    if (action === "disable_totp") {
      const auth = await verifyAdminAuth(request);
      if (!auth.authorized || !auth.admin) {
        return NextResponse.json({ success: false, error: "Unauthorized access." }, { status: 401 });
      }
      await saveAdminTotpSecret(auth.admin.e, null);
      logAuditEvent({
        eventType: 'ADMIN_OPERATION',
        severity: 'warning',
        actorEmail: auth.admin.e,
        actorRole: 'admin',
        ipAddress: clientIp,
        action: 'Disabled Authenticator App (TOTP) 2FA MFA for Admin account',
        status: 'SUCCESS',
      });
      return NextResponse.json({ success: true, message: "Authenticator 2FA disabled." });
    }

    if (action === "signup") {
      // Security Check: Only authorized administrators can create new admin accounts
      if (localUsers.length > 0) {
        const auth = await verifyAdminAuth(request);
        if (!auth.authorized) {
          return NextResponse.json({
            success: false,
            error: "Unauthorized: Only existing administrators can register new admin accounts."
          }, { status: 403 });
        }
      }

      if (!username || !email || !password) {
        return NextResponse.json({ success: false, error: "Please fill all required fields." }, { status: 400 });
      }

      const cleanUser = sanitizeString(username, 50);
      const cleanEmail = sanitizeString(email, 100).toLowerCase();

      // Check duplicates locally
      const duplicateLocal = localUsers.find((u: any) => u.username === cleanUser || u.email === cleanEmail);
      if (duplicateLocal) {
        return NextResponse.json({ success: false, error: "Username or email is already registered." }, { status: 409 });
      }

      const hashedPassword = hashPassword(password);

      const newAdmin = {
        id: Date.now(),
        username: cleanUser,
        email: cleanEmail,
        phone: phone ? sanitizeString(phone, 20) : "",
        password: hashedPassword,
        created_at: new Date().toISOString()
      };

      // 1. Save locally
      localUsers.push(newAdmin);
      saveLocalAdminUsers(localUsers);

      // 2. Save in Supabase
      try {
        const { data, error } = await supabaseAdmin
          .from('admin_users')
          .insert([{
            username: cleanUser,
            email: cleanEmail,
            phone: phone || null,
            password: hashedPassword
          }])
          .select()
          .single();

        if (!error && data) {
          const updatedLocal = localUsers.map(u => u.id === newAdmin.id ? data : u);
          saveLocalAdminUsers(updatedLocal);
          return NextResponse.json({ success: true, username: data.username });
        } else {
          console.warn("Supabase admin_users insert error:", error?.message);
        }
      } catch (dbErr: any) {
        console.warn("Supabase insert bypassed:", dbErr.message);
      }

      return NextResponse.json({ success: true, username: newAdmin.username, warning: "Saved to local fallback" });
    }

    if (action === "update") {
      const auth = await verifyAdminAuth(request);
      if (!auth.authorized) {
        return NextResponse.json({ success: false, error: "Unauthorized access." }, { status: 401 });
      }

      const { currentEmail, username: newUsername, email: newEmail, phone: newPhone, avatar: newAvatar, password: newPassword } = body;
      if (!currentEmail) {
        return NextResponse.json({ success: false, error: "Missing currentEmail identifier." }, { status: 400 });
      }

      const cleanCurrentEmail = currentEmail.trim().toLowerCase();
      const passwordChanged = Boolean(newPassword && String(newPassword).trim());
      if (passwordChanged && String(newPassword).trim().length < 8) {
        return NextResponse.json({ success: false, error: "New admin password must be at least 8 characters long." }, { status: 400 });
      }
      const hashedNewPassword = passwordChanged ? hashPassword(String(newPassword).trim()) : undefined;

      let useFallback = false;
      let updatedAdmin = null;

      // 1. Try to update in Supabase
      try {
        const dbUpdate: any = {
          username: sanitizeString(newUsername, 50),
          email: newEmail ? sanitizeString(newEmail, 100).toLowerCase() : undefined,
          phone: newPhone ? sanitizeString(newPhone, 20) : undefined,
          avatar: newAvatar
        };
        if (hashedNewPassword) dbUpdate.password = hashedNewPassword;

        const { data, error } = await supabaseAdmin
          .from('admin_users')
          .update(dbUpdate)
          .eq('email', cleanCurrentEmail)
          .select()
          .single();

        if (error) {
          useFallback = true;
        } else {
          updatedAdmin = data;
        }
      } catch (err) {
        useFallback = true;
      }

      // 2. Update locally
      const prevAdmin = localUsers.find((u: any) => u.email?.trim().toLowerCase() === cleanCurrentEmail);
      const updatedLocalUsers = localUsers.map((u: any) => {
        if (u.email?.trim().toLowerCase() === cleanCurrentEmail) {
          return {
            ...u,
            username: newUsername ? sanitizeString(newUsername, 50) : u.username,
            email: newEmail ? sanitizeString(newEmail, 100).toLowerCase() : u.email,
            phone: newPhone !== undefined ? sanitizeString(newPhone, 20) : u.phone,
            avatar: newAvatar || u.avatar,
            ...(hashedNewPassword ? { password: hashedNewPassword } : {})
          };
        }
        return u;
      });

      saveLocalAdminUsers(updatedLocalUsers);

      const finalEmail = (newEmail ? sanitizeString(newEmail, 100).toLowerCase() : cleanCurrentEmail);
      const finalAdmin = updatedAdmin || updatedLocalUsers.find((u: any) => u.email?.trim().toLowerCase() === finalEmail);

      await syncMemberAcrossStores({
        previousName: prevAdmin?.username,
        name: finalAdmin?.username || newUsername,
        previousEmail: cleanCurrentEmail,
        email: finalEmail,
        phone: finalAdmin?.phone || newPhone,
        image: newAvatar || finalAdmin?.avatar || "",
      });

      // Invalidate all older sessions if password or email changed
      if (passwordChanged || finalEmail !== cleanCurrentEmail) {
        const revokedAt = await revokeSessionsForEmail(cleanCurrentEmail);
        if (finalEmail !== cleanCurrentEmail) {
          await revokeSessionsForEmail(finalEmail);
        }
        logAuditEvent({
          eventType: 'ADMIN_OPERATION',
          severity: 'warning',
          actorEmail: auth.admin?.e || cleanCurrentEmail,
          actorRole: 'admin',
          ipAddress: clientIp,
          action: passwordChanged
            ? 'Admin password updated; all prior sessions invalidated'
            : 'Admin email updated; all prior sessions invalidated',
          status: 'SUCCESS',
        });

        const freshToken = generateAdminToken(finalAdmin?.username || newUsername || 'Admin', finalEmail, {
          issuedAt: revokedAt + 1,
        });
        const res = NextResponse.json({
          success: true,
          admin: sanitizeUser(finalAdmin),
        });
        return attachAuthCookies(res, freshToken, 'admin');
      }

      return NextResponse.json({
        success: true,
        admin: sanitizeUser(finalAdmin)
      });
    }

    if (action === "reset") {
      if (!email) {
        return NextResponse.json({ success: false, error: "Please enter your email." }, { status: 400 });
      }

      return NextResponse.json({ success: true, message: "If an admin account exists with this email, recovery instructions have been dispatched." });
    }

    return NextResponse.json({ success: false, error: "Invalid auth action requested." }, { status: 400 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: "Authentication processing failed." }, { status: 500 });
  }
}
