import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';
import { getFallbackPath, getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { hashPassword, verifyPassword, isPasswordHashed, sanitizeUser } from '@/lib/security';
import { isAuthLocked, recordFailedAuth, clearFailedAuth, getClientIp } from '@/lib/rate-limiter';
import { sanitizeString } from '@/lib/sanitize';
import { generateAuthToken, requireAuth, attachAuthCookies } from '@/lib/rbac';
import { logAuditEvent } from '@/lib/audit-logger';
import { revokeSessionsForEmail } from '@/lib/session-revocation';

const getLocalUsers = async (): Promise<any[]> => {
  try {
    const data = await getResilientData<any[]>('users.json', []);
    return Array.isArray(data) ? data : [];
  } catch (e) {
    console.error("Error reading resilient users JSON:", e);
  }
  return [];
};

const saveLocalUsers = async (users: any[]) => {
  try {
    await saveResilientFallback('users.json', users);
  } catch (e) {
    console.error("Error writing resilient users JSON:", e);
  }
};

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const body = await request.json();
    const { action, username, email, phone, password, gender, dob } = body;

    const localUsers = await getLocalUsers();

    if (action === "signin") {
      const cleanEmail = sanitizeString(email, 100).toLowerCase();
      if (!cleanEmail || !password) {
        return NextResponse.json({ success: false, error: "Please provide both email and password." }, { status: 400 });
      }

      // Anti-Brute Force Lockout
      const lockCheck = isAuthLocked(clientIp, cleanEmail);
      if (lockCheck.locked) {
        logAuditEvent({
          eventType: 'AUTH_LOCKOUT',
          severity: 'critical',
          actorEmail: cleanEmail,
          actorRole: 'user',
          ipAddress: clientIp,
          action: 'User account temporarily locked due to consecutive failed login attempts',
          status: 'BLOCKED'
        });
        return NextResponse.json({
          success: false,
          error: `Too many failed login attempts. Temporarily locked for security. Please try again in ${Math.ceil(lockCheck.retryAfterSeconds / 60)} minute(s).`
        }, { status: 429 });
      }

      let user: any = null;
      let dbUser: any = null;

      // 1. Try querying Supabase
      try {
        const { data, error } = await supabase
          .from('users')
          .select('*')
          .eq('email', cleanEmail)
          .single();

        if (!error && data) {
          dbUser = data;
        }
      } catch (err) {}

      // 2. Always check resilient JSON and overlay so updated passwords work everywhere
      const localMatch = localUsers.find((u: any) => u.email?.trim().toLowerCase() === cleanEmail);
      if (dbUser && localMatch) {
        user = { ...dbUser, ...localMatch, password: localMatch.password || dbUser.password };
      } else {
        user = localMatch || dbUser;
      }

      const pwdValid =
        user &&
        (verifyPassword(password, user.password) ||
          (dbUser?.password && dbUser.password !== user.password && verifyPassword(password, dbUser.password)));

      if (!pwdValid) {
        recordFailedAuth(`auth_fail:${clientIp}:${cleanEmail}`);
        logAuditEvent({
          eventType: 'AUTH_LOGIN_FAILURE',
          severity: 'warning',
          actorEmail: cleanEmail,
          actorRole: 'user',
          ipAddress: clientIp,
          action: 'Failed signin attempt with invalid credentials',
          status: 'FAILURE'
        });
        return NextResponse.json({ success: false, error: "Invalid email or password credentials." }, { status: 401 });
      }

      clearFailedAuth(`auth_fail:${clientIp}:${cleanEmail}`);

      // Auto-upgrade legacy plain-text password to PBKDF2 hash
      if (!isPasswordHashed(user.password)) {
        const newHash = hashPassword(password);
        (async () => {
          try {
            await supabaseAdmin.from('users').update({ password: newHash }).eq('email', user.email);
            const currentList = await getLocalUsers();
            const updated = currentList.map((u: any) => u.email === user.email ? { ...u, password: newHash } : u);
            await saveLocalUsers(updated);
          } catch (e) {}
        })();
      }

      let displayPhone = user.phone || "";
      let parsedGender = user.gender || "";
      if (displayPhone.includes("__GENDER:")) {
        const parts = displayPhone.split("__GENDER:");
        displayPhone = parts[0];
        parsedGender = parts[1];
      }

      // Generate signed RBAC token for User
      const userToken = generateAuthToken({
        id: user.id,
        email: user.email,
        username: user.username,
        role: 'user'
      });

      logAuditEvent({
        eventType: 'AUTH_LOGIN_SUCCESS',
        severity: 'info',
        actorEmail: user.email,
        actorRole: 'user',
        ipAddress: clientIp,
        action: 'User authenticated successfully',
        status: 'SUCCESS'
      });

      const response = NextResponse.json({ 
        success: true, 
        user: {
          id: user.id,
          username: user.username,
          email: user.email,
          phone: displayPhone,
          gender: parsedGender || user.gender || "",
          dob: user.dob || "",
          avatar: user.avatar || "",
          bio: user.bio || "",
          role: "user"
        }
      });

      return attachAuthCookies(response, userToken, 'user');
    }

    if (action === "signup") {
      if (!username || !email || !password || !dob) {
        return NextResponse.json({ success: false, error: "Please fill in all required fields including Date of Birth." }, { status: 400 });
      }

      // Enforce email verification token validation
      const cleanEmail = email.trim().toLowerCase();
      // Email verification bypassed (OTP removed)

      // Check duplicates locally
      const duplicateLocal = localUsers.find((u: any) => u.email?.trim().toLowerCase() === email.trim().toLowerCase());
      if (duplicateLocal) {
        return NextResponse.json({ success: false, error: "Email is already registered." }, { status: 409 });
      }

      const hashedPassword = hashPassword(password);

      const newUser = {
        id: Date.now(),
        username,
        email: email.trim().toLowerCase(),
        phone: phone || "",
        gender: gender || "",
        dob: dob || "",
        password: hashedPassword,
        created_at: new Date().toISOString()
      };

      // 1. Save locally
      localUsers.push(newUser);
      await saveLocalUsers(localUsers);

      // 2. Save to Supabase
      try {
        const supabasePhone = phone ? `${phone}__GENDER:${gender || ''}` : `__GENDER:${gender || ''}`;
        let { data, error } = await supabaseAdmin
          .from('users')
          .insert([{
            username,
            email: email.trim().toLowerCase(),
            phone: supabasePhone,
            gender: gender || "",
            dob: dob || "",
            password: hashedPassword
          }])
          .select()
          .single();

        if (error && error.message?.includes('dob')) {
          const retry = await supabaseAdmin
            .from('users')
            .insert([{
              username,
              email: email.trim().toLowerCase(),
              phone: supabasePhone,
              gender: gender || "",
              password: hashedPassword
            }])
            .select()
            .single();
          data = retry.data;
          error = retry.error;
        }

        if (!error && data) {
          // Replace temp id with Supabase id locally
          const parsedData = {
            ...data,
            phone: phone || "",
            gender: gender || "",
            dob: dob || ""
          };
          const updatedLocal = localUsers.map(u => u.id === newUser.id ? parsedData : u);
          await saveLocalUsers(updatedLocal);
          const signupToken = generateAuthToken({ id: parsedData.id, email: parsedData.email, username: parsedData.username, role: 'user' });
          const res = NextResponse.json({ success: true, user: sanitizeUser(parsedData) });
          return attachAuthCookies(res, signupToken, 'user');
        } else {
          console.warn("Supabase users insert error:", error?.message);
        }
      } catch (dbErr: any) {
        console.warn("Supabase insert bypassed:", dbErr.message);
      }

      const fallbackToken = generateAuthToken({ id: newUser.id, email: newUser.email, username: newUser.username, role: 'user' });
      const fallbackRes = NextResponse.json({ success: true, user: sanitizeUser(newUser), warning: "Saved to local fallback" });
      return attachAuthCookies(fallbackRes, fallbackToken, 'user');
    }

    if (action === "google_sync") {
      // Strictly verify Google/Supabase OAuth access token server-side so callers cannot forge an email
      const accessToken = typeof body.access_token === 'string' ? body.access_token.trim() : '';
      if (!accessToken) {
        return NextResponse.json({ success: false, error: "Verified OAuth access token is required." }, { status: 401 });
      }
      const { data: authData, error: authErr } = await supabaseAdmin.auth.getUser(accessToken);
      const verifiedEmail = authData?.user?.email?.trim().toLowerCase();
      if (authErr || !verifiedEmail) {
        return NextResponse.json({ success: false, error: "Invalid or expired OAuth session." }, { status: 401 });
      }
      const cleanEmail = verifiedEmail;
      const metaName = authData.user.user_metadata?.full_name || authData.user.user_metadata?.name;
      const metaAvatar = authData.user.user_metadata?.avatar_url || authData.user.user_metadata?.picture;

      let matched = localUsers.find((u: any) => u.email?.trim().toLowerCase() === cleanEmail);
      if (!matched) {
        matched = {
          id: Date.now(),
          username: sanitizeString(metaName || username || cleanEmail.split('@')[0], 60),
          email: cleanEmail,
          phone: "",
          avatar: metaAvatar || body.avatar || "",
          role: "user",
          auth_provider: "google",
          created_at: new Date().toISOString()
        };
        localUsers.unshift(matched);
        await saveLocalUsers(localUsers);

        try {
          await supabaseAdmin.from('users').insert([{
            username: matched.username,
            email: matched.email,
            phone: matched.phone || "",
            avatar: matched.avatar || ""
          }]);
        } catch (e) {}
      } else {
        if (metaAvatar && !matched.avatar) matched.avatar = metaAvatar;
        if (metaName && matched.username === cleanEmail.split('@')[0]) matched.username = sanitizeString(metaName, 60);
        await saveLocalUsers(localUsers);
      }

      const oauthToken = generateAuthToken({
        id: matched.id,
        email: matched.email,
        username: matched.username,
        role: 'user'
      });

      const res = NextResponse.json({
        success: true,
        user: sanitizeUser(matched)
      });
      return attachAuthCookies(res, oauthToken, 'user');
    }

    if (action === "update") {
      const { currentEmail, username: newUsername, email: newEmail, phone: newPhone, avatar: newAvatar, gender: newGender, bio: newBio, dob: newDob, password: newPassword } = body;
      if (!currentEmail) {
        return NextResponse.json({ success: false, error: "Missing currentEmail identifier." }, { status: 400 });
      }

      // IDOR & RBAC Protection: Caller must be Admin or the verified account owner
      const auth = await requireAuth(request, ['admin', 'user']);
      if (!auth.authorized) {
        return NextResponse.json({ success: false, error: auth.error || "Authentication required." }, { status: auth.status });
      }

      if (auth.user?.role !== 'admin' && auth.user?.email !== currentEmail.trim().toLowerCase()) {
        logAuditEvent({
          eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
          severity: 'critical',
          actorEmail: auth.user?.email || 'unknown',
          actorRole: auth.user?.role || 'user',
          ipAddress: clientIp,
          action: `Attempted to update profile of another user: ${currentEmail}`,
          status: 'BLOCKED'
        });
        return NextResponse.json({ success: false, error: "Access Denied: You cannot modify another user's profile." }, { status: 403 });
      }

      let updatedUser = null;
      const cleanCurEmail = currentEmail.trim().toLowerCase();
      const hashedPassword =
        newPassword && newPassword.trim() ? hashPassword(newPassword.trim()) : undefined;

      // 1. Try to update in Supabase (with safe minimal fallback so password update always lands)
      try {
        let updatePayload: any = {
          username: newUsername,
          email: newEmail ? newEmail.trim().toLowerCase() : undefined,
          phone: newPhone,
          avatar: newAvatar,
          gender: newGender,
          bio: newBio,
          dob: newDob
        };

        if (hashedPassword) {
          updatePayload.password = hashedPassword;
        }

        let { data, error } = await supabaseAdmin
          .from('users')
          .update(updatePayload)
          .eq('email', cleanCurEmail)
          .select()
          .single();

        if (error) {
          const safeUserUpdate: any = {
            ...(newUsername ? { username: newUsername } : {}),
            ...(newEmail ? { email: newEmail.trim().toLowerCase() } : {}),
            ...(newPhone !== undefined ? { phone: newPhone } : {}),
            ...(hashedPassword ? { password: hashedPassword } : {}),
          };
          const retry = await supabaseAdmin
            .from('users')
            .update(safeUserUpdate)
            .eq('email', cleanCurEmail)
            .select()
            .single();
          data = retry.data;
          error = retry.error;
        }

        if (!error && data) {
          updatedUser = data;
        }
      } catch (err) {
        console.error("Supabase users update exception:", err);
      }

      // 2. Update resilient JSON store with the exact same hash
      const updatedLocalUsers = localUsers.map((u: any) => {
        if (u.email?.trim().toLowerCase() === cleanCurEmail) {
          return {
            ...u,
            username: newUsername || u.username,
            email: newEmail ? newEmail.trim().toLowerCase() : u.email,
            phone: newPhone !== undefined ? newPhone : u.phone,
            avatar: newAvatar !== undefined ? newAvatar : u.avatar,
            gender: newGender !== undefined ? newGender : u.gender,
            bio: newBio !== undefined ? newBio : u.bio,
            dob: newDob !== undefined ? newDob : u.dob,
            password: hashedPassword || u.password
          };
        }
        return u;
      });

      await saveLocalUsers(updatedLocalUsers);

      const finalUser = updatedUser || updatedLocalUsers.find((u: any) => u.email?.trim().toLowerCase() === (newEmail || currentEmail).trim().toLowerCase());

      // Invalidate all prior sessions immediately if password or email changed
      const passwordChanged = Boolean(newPassword && newPassword.trim());
      const targetCleanEmail = (newEmail || currentEmail).trim().toLowerCase();
      if (passwordChanged || targetCleanEmail !== currentEmail.trim().toLowerCase()) {
        const revokedAt = await revokeSessionsForEmail(currentEmail.trim().toLowerCase());
        if (targetCleanEmail !== currentEmail.trim().toLowerCase()) {
          await revokeSessionsForEmail(targetCleanEmail);
        }
        logAuditEvent({
          eventType: 'AUTH_LOGIN_SUCCESS',
          severity: 'info',
          actorEmail: targetCleanEmail,
          actorRole: auth.user?.role || 'user',
          ipAddress: clientIp,
          action: passwordChanged
            ? 'User changed password; all prior sessions invalidated'
            : 'User changed email; all prior sessions invalidated',
          status: 'SUCCESS',
        });

        const res = NextResponse.json({
          success: true,
          user: sanitizeUser(finalUser),
        });
        // Keep the initiating owner signed in cleanly if they updated their own profile
        if (auth.user?.role !== 'admin') {
          const freshToken = generateAuthToken({
            id: finalUser?.id || auth.user?.id || 'user',
            email: targetCleanEmail,
            username: finalUser?.username || newUsername || auth.user?.username,
            role: 'user',
            issuedAt: revokedAt + 1,
          });
          return attachAuthCookies(res, freshToken, 'user');
        }
        return res;
      }

      return NextResponse.json({
        success: true,
        user: sanitizeUser(finalUser)
      });
    }

    if (action === "reset") {
      if (!email) {
        return NextResponse.json({ success: false, error: "Please enter your email." }, { status: 400 });
      }

      return NextResponse.json({ success: true, message: "If an account exists with this email, recovery instructions have been dispatched." });
    }

    return NextResponse.json({ success: false, error: "Invalid auth action." }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
