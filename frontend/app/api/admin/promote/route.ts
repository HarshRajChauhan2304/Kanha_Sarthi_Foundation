import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';
import { getFallbackPath, getResilientData, saveResilientFallback, syncVolunteerToHighlights } from '@/lib/db-fallback';
import crypto from 'crypto';
import { hashPassword } from '@/lib/security';
import { verifyAdminAuth } from '@/lib/admin-auth';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import { revokeSessionsForEmail } from '@/lib/session-revocation';

// Helper to read resilient JSON files
const readLocalJSON = async (filename: string): Promise<any[]> => {
  return await getResilientData<any[]>(filename, []);
};

// Helper to write resilient JSON files
const writeLocalJSON = async (filename: string, data: any[]) => {
  await saveResilientFallback(filename, data);
};

export async function POST(request: Request) {
  try {
    const auth = await verifyAdminAuth(request);
    if (!auth.authorized) {
      return NextResponse.json({ success: false, error: "Unauthorized: Administrator privileges required to change roles." }, { status: 401 });
    }

    const body = await request.json();
    const { email, newRole } = body;

    if (!email || !newRole) {
      return NextResponse.json({ success: false, error: "Please provide email and newRole." }, { status: 400 });
    }

    const cleanEmail = email.trim().toLowerCase();
    const validRoles = ["user", "volunteer", "admin"];
    if (!validRoles.includes(newRole)) {
      return NextResponse.json({ success: false, error: "Invalid role specified." }, { status: 400 });
    }

    // ==========================================
    // 1. Locate the existing user data anywhere
    // ==========================================
    let existingUser: any = null;

    // Generate a random cryptographically secure password hash when none exists
    const randomFallbackHash = () => hashPassword(crypto.randomBytes(24).toString('hex'));

    // A. Check admin_users
    try {
      const { data } = await supabaseAdmin.from('admin_users').select('*').eq('email', cleanEmail).single();
      if (data) existingUser = { name: data.username, phone: data.phone || "", password: data.password || randomFallbackHash(), currentRole: "admin" };
    } catch (e) {}

    // B. Check volunteer_applications
    if (!existingUser) {
      try {
        const { data } = await supabaseAdmin.from('volunteer_applications').select('*').eq('email', cleanEmail).single();
        if (data) {
          let deserialized = { ...data };
          try {
            if (data.motivation && data.motivation.trim().startsWith('{')) {
              const parsed = JSON.parse(data.motivation);
              deserialized.motivation = parsed.text || "";
              deserialized.profile_photo = parsed.profile_photo || "";
              deserialized.gender = parsed.gender || "";
            }
          } catch (e) {}
          existingUser = { name: deserialized.name, phone: deserialized.phone || "", password: deserialized.password || randomFallbackHash(), currentRole: "volunteer" };
        }
      } catch (e) {}
    }

    // C. Check users
    if (!existingUser) {
      try {
        const { data } = await supabase.from('users').select('*').eq('email', cleanEmail).single();
        if (data) existingUser = { name: data.username || data.name, phone: data.phone || "", password: data.password || randomFallbackHash(), currentRole: "user" };
      } catch (e) {}
    }

    // D. If not found in DB, check fallback JSON files
    if (!existingUser) {
      const admins = await readLocalJSON('admin_users.json');
      const foundAdmin = admins.find(a => a.email?.trim().toLowerCase() === cleanEmail);
      if (foundAdmin) {
        existingUser = { name: foundAdmin.username, phone: foundAdmin.phone || "", password: foundAdmin.password || randomFallbackHash(), currentRole: "admin" };
      }
    }

    if (!existingUser) {
      const volunteers = await readLocalJSON('volunteer_applications.json');
      const foundVol = volunteers.find(v => v.email?.trim().toLowerCase() === cleanEmail);
      if (foundVol) {
        existingUser = { name: foundVol.name, phone: foundVol.phone || "", password: foundVol.password || randomFallbackHash(), currentRole: "volunteer" };
      }
    }

    if (!existingUser) {
      const users = await readLocalJSON('users.json');
      const foundUser = users.find(u => u.email?.trim().toLowerCase() === cleanEmail);
      if (foundUser) {
        existingUser = { name: foundUser.username || foundUser.name, phone: foundUser.phone || "", password: foundUser.password || randomFallbackHash(), currentRole: "user" };
      }
    }

    // If still not found anywhere, create random cryptographic credentials
    if (!existingUser) {
      existingUser = {
        name: email.split('@')[0],
        phone: "",
        password: randomFallbackHash(),
        currentRole: "unknown"
      };
    }

    const { name, phone, password } = existingUser;

    // ==========================================
    // 2. Perform Migration to target role
    // ==========================================

    // A. Delete from all tables to clear duplicates
    try {
      await supabaseAdmin.from('admin_users').delete().eq('email', cleanEmail);
      await supabaseAdmin.from('volunteer_applications').delete().eq('email', cleanEmail);
      await supabase.from('users').delete().eq('email', cleanEmail);
    } catch (e) {
      console.warn("DB deletes failed/bypassed:", e);
    }

    // Delete from JSON files
    const localAdmins = (await readLocalJSON('admin_users.json')).filter(a => a.email?.trim().toLowerCase() !== cleanEmail);
    const localVols = (await readLocalJSON('volunteer_applications.json')).filter(v => v.email?.trim().toLowerCase() !== cleanEmail);
    const localUsers = (await readLocalJSON('users.json')).filter(u => u.email?.trim().toLowerCase() !== cleanEmail);

    // B. Insert into the target table
    if (newRole === "admin") {
      const payload = { username: name, email: cleanEmail, phone, password };
      try {
        await supabaseAdmin.from('admin_users').insert([payload]);
      } catch (e) {
        console.warn("DB Admin insert failed/bypassed:", e);
      }
      localAdmins.push({ id: Date.now(), ...payload });
    } else if (newRole === "volunteer") {
      const payload = {
        name,
        email: cleanEmail,
        phone,
        city: "Ranchi",
        motivation: "Role updated to Volunteer by Admin",
        skills: ["Food Distribution & Relief Work"],
        status: "Approved",
        password
      };
      try {
        await supabaseAdmin.from('volunteer_applications').insert([payload]);
      } catch (e) {
        console.warn("DB Volunteer insert failed/bypassed:", e);
      }
      localVols.push({ id: Date.now(), ...payload });

      // Sync promoted volunteer to about highlights page
      try {
        await syncVolunteerToHighlights({
          name: payload.name,
          motivation: payload.motivation,
          profile_photo: "",
          gender: ""
        });
      } catch (e) {
        console.warn("Sync to highlights failed in promote route:", e);
      }
    } else if (newRole === "user") {
      const payload = { username: name, email: cleanEmail, phone, password };
      try {
        await supabase.from('users').insert([payload]);
      } catch (e) {
        console.warn("DB User insert failed/bypassed:", e);
      }
      localUsers.push({ id: Date.now(), ...payload });
    }

    // Write back updated local JSON databases
    await writeLocalJSON('admin_users.json', localAdmins);
    await writeLocalJSON('volunteer_applications.json', localVols);
    await writeLocalJSON('users.json', localUsers);

    // Revoke existing sessions so role change takes effect immediately
    await revokeSessionsForEmail(cleanEmail);

    logAuditEvent({
      eventType: 'RBAC_ROLE_CHANGE',
      severity: 'critical',
      actorEmail: auth.admin?.e || 'admin',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `User ${cleanEmail} role changed to ${newRole}`,
      details: { targetEmail: cleanEmail, newRole },
      status: 'SUCCESS'
    });

    return NextResponse.json({ success: true, message: `Role for ${cleanEmail} updated to ${newRole} successfully!` });
  } catch (error: any) {
    console.error("Promote role update error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
