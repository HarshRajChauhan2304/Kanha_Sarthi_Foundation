import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';
import { getFallbackPath, getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { verifyPassword, hashPassword, isPasswordHashed } from '@/lib/security';
import { isAuthLocked, recordFailedAuth, clearFailedAuth, getClientIp } from '@/lib/rate-limiter';
import { generateAdminToken } from '@/lib/admin-auth';
import { sanitizeString } from '@/lib/sanitize';
import { generateAuthToken, attachAuthCookies } from '@/lib/rbac';
import { logAuditEvent } from '@/lib/audit-logger';
import { evaluateAdminMfaStep, completeAdminMfaChallenge } from '@/lib/mfa';

const readLocalJSON = async (filename: string): Promise<any[]> => {
  try {
    const data = await getResilientData<any[]>(filename, []);
    return Array.isArray(data) ? data : [];
  } catch (error) {
    console.error(`Error reading resilient ${filename}:`, error);
  }
  return [];
};

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const body = await request.json();

    // Handle Step-2 Admin MFA completion via unified signin
    if (body.action === 'verify_admin_mfa') {
      const { mfaToken, otp } = body;
      if (!mfaToken || !otp) {
        return NextResponse.json({ success: false, error: 'MFA challenge token and verification code are required.' }, { status: 400 });
      }
      const res = await completeAdminMfaChallenge(String(mfaToken), String(otp), clientIp);
      if (!res.ok) {
        return NextResponse.json({ success: false, error: res.error }, { status: res.status });
      }
      const response = NextResponse.json({
        success: true,
        role: 'admin',
        user: {
          username: res.admin.username,
          email: res.admin.email,
          phone: res.admin.phone,
          avatar: res.admin.avatar,
          role: 'admin',
        },
      });
      return attachAuthCookies(response, res.token, 'admin');
    }

    const { email, username, identifier, password } = body;

    const rawIdentifier = sanitizeString(identifier || username || email || "", 150);
    if (!rawIdentifier || !password) {
      return NextResponse.json({ success: false, error: "Please enter your username/email and password." }, { status: 400 });
    }

    // Anti-Brute Force Protection
    const lockCheck = isAuthLocked(clientIp, rawIdentifier);
    if (lockCheck.locked) {
      return NextResponse.json({
        success: false,
        error: `Too many failed attempts. Account temporarily locked for security. Please try again in ${Math.ceil(lockCheck.retryAfterSeconds / 60)} minute(s).`
      }, { status: 429 });
    }

    const cleanIdentifier = rawIdentifier.trim().toLowerCase();

    // ==========================================
    // 1. Search in Admin Users (merge Supabase + Resilient JSON)
    // ==========================================
    let admin = null;
    let dbAdmin: any = null;

    try {
      const { data, error } = await supabaseAdmin
        .from('admin_users')
        .select('*')
        .or(`username.eq.${cleanIdentifier},email.eq.${cleanIdentifier}`)
        .single();
      
      if (!error && data) {
        dbAdmin = data;
      }
    } catch (e) {}

    const localAdmins = await readLocalJSON('admin_users.json');
    const localAdminMatch = localAdmins.find((u: any) =>
      u.email?.trim().toLowerCase() === cleanIdentifier || u.username?.trim().toLowerCase() === cleanIdentifier
    );

    if (dbAdmin && localAdminMatch) {
      admin = { ...dbAdmin, ...localAdminMatch };
    } else {
      admin = localAdminMatch || dbAdmin;
    }

    if (admin) {
      const adminPwdOk =
        verifyPassword(password, admin.password) ||
        (dbAdmin?.password && dbAdmin.password !== admin.password && verifyPassword(password, dbAdmin.password));
      if (adminPwdOk) {
        clearFailedAuth(`auth_fail:${clientIp}:${cleanIdentifier}`);

        // Upgrade legacy plain text password to PBKDF2 hash
        if (!isPasswordHashed(admin.password)) {
          const newHash = hashPassword(password);
          (async () => {
            try {
              await supabaseAdmin.from('admin_users').update({ password: newHash }).eq('email', admin.email);
              const fp = getFallbackPath('admin_users.json');
              if (fs.existsSync(fp)) {
                const list = JSON.parse(fs.readFileSync(fp, 'utf-8'));
                const updated = list.map((a: any) => a.email === admin.email ? { ...a, password: newHash } : a);
                fs.writeFileSync(fp, JSON.stringify(updated, null, 2), 'utf-8');
              }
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
            role: "admin",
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
          action: 'Administrator authenticated via unified login',
          status: 'SUCCESS'
        });
        const response = NextResponse.json({
          success: true,
          role: "admin",
          user: {
            username: admin.username,
            email: admin.email,
            phone: admin.phone || "",
            role: "admin"
          }
        });

        return attachAuthCookies(response, adminToken, 'admin');
      } else {
        recordFailedAuth(`auth_fail:${clientIp}:${cleanIdentifier}`);
        return NextResponse.json({ success: false, error: "Invalid credentials provided." }, { status: 401 });
      }
    }

    // ==========================================
    // 2. Search in Volunteer Applications (merge Supabase + Resilient JSON)
    // ==========================================
    let volunteer: any = null;
    let dbVolunteer: any = null;

    try {
      const { data, error } = await supabaseAdmin
        .from('volunteer_applications')
        .select('*')
        .or(`email.eq.${cleanIdentifier},name.eq.${cleanIdentifier}`)
        .single();

      if (!error && data) {
        dbVolunteer = { ...data };
        try {
          if (data.motivation && data.motivation.trim().startsWith('{')) {
            const parsed = JSON.parse(data.motivation);
            dbVolunteer.motivation = parsed.text || "";
            dbVolunteer.profile_photo = parsed.profile_photo || data.profile_photo || "";
            dbVolunteer.gender = parsed.gender || data.gender || "";
          }
        } catch (e) {}
      }
    } catch (e) {}

    const localVolunteers = await readLocalJSON('volunteer_applications.json');
    const localVolMatch = localVolunteers.find((u: any) =>
      u.email?.trim().toLowerCase() === cleanIdentifier ||
      u.name?.trim().toLowerCase() === cleanIdentifier ||
      (dbVolunteer && String(u.id) === String(dbVolunteer.id))
    );

    if (dbVolunteer && localVolMatch) {
      volunteer = {
        ...dbVolunteer,
        ...localVolMatch,
        password: localVolMatch.password || dbVolunteer.password,
      };
    } else {
      volunteer = localVolMatch || dbVolunteer;
    }

    if (volunteer) {
      const volPwdOk =
        verifyPassword(password, volunteer.password) ||
        (dbVolunteer?.password &&
          dbVolunteer.password !== volunteer.password &&
          verifyPassword(password, dbVolunteer.password));
      if (!volPwdOk) {
        recordFailedAuth(`auth_fail:${clientIp}:${cleanIdentifier}`);
        return NextResponse.json({ success: false, error: "Invalid credentials provided." }, { status: 401 });
      }

      clearFailedAuth(`auth_fail:${clientIp}:${cleanIdentifier}`);

      // Upgrade legacy plain text password to PBKDF2 hash
      if (!isPasswordHashed(volunteer.password)) {
        const newHash = hashPassword(password);
        (async () => {
          try {
            await supabaseAdmin.from('volunteer_applications').update({ password: newHash }).eq('email', volunteer.email);
            const fp = getFallbackPath('volunteer_applications.json');
            if (fs.existsSync(fp)) {
              const list = JSON.parse(fs.readFileSync(fp, 'utf-8'));
              const updated = list.map((v: any) => v.email === volunteer.email ? { ...v, password: newHash } : v);
              fs.writeFileSync(fp, JSON.stringify(updated, null, 2), 'utf-8');
            }
          } catch (e) {}
        })();
      }

      if (volunteer.status !== "Approved") {
        logAuditEvent({
          eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
          severity: 'warning',
          actorEmail: volunteer.email,
          actorRole: 'volunteer',
          ipAddress: clientIp,
          action: `Unapproved volunteer login attempt (status: ${volunteer.status || 'Pending'})`,
          status: 'BLOCKED'
        });
        return NextResponse.json({
          success: false,
          error: `Your registration status is currently '${volunteer.status || 'Pending'}'. You can only access your profile once approved by an administrator.`
        }, { status: 403 });
      }

      const volToken = generateAuthToken({
        id: volunteer.id,
        email: volunteer.email,
        username: volunteer.name,
        role: "volunteer"
      });

      logAuditEvent({
        eventType: 'AUTH_LOGIN_SUCCESS',
        severity: 'info',
        actorEmail: volunteer.email,
        actorRole: 'volunteer',
        ipAddress: clientIp,
        action: 'Volunteer authenticated successfully via unified login',
        status: 'SUCCESS'
      });

      const response = NextResponse.json({
        success: true,
        role: "volunteer",
        user: {
          id: volunteer.id,
          name: volunteer.name,
          email: volunteer.email,
          phone: volunteer.phone,
          city: volunteer.city || "",
          skills: volunteer.skills || [],
          status: volunteer.status,
          role: "volunteer"
        }
      });

      return attachAuthCookies(response, volToken, 'volunteer');
    }

    // ==========================================
    // 3. Search in Regular Users (merge Supabase + Resilient JSON)
    // ==========================================
    let user: any = null;
    let dbUser: any = null;

    try {
      const { data, error } = await supabase
        .from('users')
        .select('*')
        .or(`email.eq.${cleanIdentifier},username.eq.${cleanIdentifier}`)
        .maybeSingle();

      if (!error && data) {
        dbUser = data;
      }
    } catch (e) {}

    const localUsers = await readLocalJSON('users.json');
    const localUserMatch = localUsers.find((u: any) =>
      u.email?.trim().toLowerCase() === cleanIdentifier ||
      u.username?.trim().toLowerCase() === cleanIdentifier ||
      (dbUser && String(u.id) === String(dbUser.id))
    );

    if (dbUser && localUserMatch) {
      user = {
        ...dbUser,
        ...localUserMatch,
        password: localUserMatch.password || dbUser.password,
      };
    } else {
      user = localUserMatch || dbUser;
    }

    if (user) {
      const userPwdOk =
        verifyPassword(password, user.password) ||
        (dbUser?.password &&
          dbUser.password !== user.password &&
          verifyPassword(password, dbUser.password));
      if (userPwdOk) {
        clearFailedAuth(`auth_fail:${clientIp}:${cleanIdentifier}`);

        // Upgrade legacy plain text password to PBKDF2 hash
        if (!isPasswordHashed(user.password)) {
          const newHash = hashPassword(password);
          (async () => {
            try {
              await supabaseAdmin.from('users').update({ password: newHash }).eq('email', user.email);
              const fp = getFallbackPath('users.json');
              if (fs.existsSync(fp)) {
                const list = JSON.parse(fs.readFileSync(fp, 'utf-8'));
                const updated = list.map((u: any) => u.email === user.email ? { ...u, password: newHash } : u);
                fs.writeFileSync(fp, JSON.stringify(updated, null, 2), 'utf-8');
              }
            } catch (e) {}
          })();
        }

        let displayPhone = user.phone || "";
        let gender = user.gender || "";
        if (displayPhone.includes("__GENDER:")) {
          const parts = displayPhone.split("__GENDER:");
          displayPhone = parts[0];
          gender = parts[1];
        }

        const userToken = generateAuthToken({
          id: user.id,
          email: user.email,
          username: user.username,
          role: "user"
        });

        logAuditEvent({
          eventType: 'AUTH_LOGIN_SUCCESS',
          severity: 'info',
          actorEmail: user.email,
          actorRole: 'user',
          ipAddress: clientIp,
          action: 'User authenticated successfully via unified login',
          status: 'SUCCESS'
        });

        const response = NextResponse.json({
          success: true,
          role: "user",
          user: {
            id: user.id,
            username: user.username,
            email: user.email,
            phone: displayPhone,
            gender: gender || user.gender || "",
            avatar: user.avatar || "",
            bio: user.bio || "",
            role: "user"
          }
        });

        return attachAuthCookies(response, userToken, 'user');
      } else {
        recordFailedAuth(`auth_fail:${clientIp}:${cleanIdentifier}`);
        return NextResponse.json({ success: false, error: "Invalid credentials provided." }, { status: 401 });
      }
    }

    recordFailedAuth(`auth_fail:${clientIp}:${cleanIdentifier}`);
    return NextResponse.json({ success: false, error: "Invalid credentials provided." }, { status: 401 });
  } catch (error: any) {
    console.error("Unified login error:", error);
    return NextResponse.json({ success: false, error: "Authentication system error. Please try again." }, { status: 500 });
  }
}
