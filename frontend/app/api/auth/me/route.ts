import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/rbac';
import { supabaseAdmin } from '@/lib/supabase';
import { getResilientData } from '@/lib/db-fallback';
import { sanitizeUser } from '@/lib/security';
import { resolveMemberAccess } from '@/lib/ngo-roles-server';
import { ALL_NGO_PERMISSIONS } from '@/lib/ngo-roles';

export const dynamic = 'force-dynamic';

/**
 * Returns ONLY the currently authenticated account's verified profile from server HttpOnly cookie.
 * Never reads role or identity from client storage or query parameters.
 */
export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'user', 'volunteer']);
  if (!auth.authorized || !auth.user) {
    return NextResponse.json({ authenticated: false, role: null, user: null }, { status: 200 });
  }

  const { role, email, id } = auth.user;
  const cleanEmail = (email || '').toLowerCase().trim();

  if (role === 'admin') {
    let adminRecord: any = null;
    try {
      const { data } = await supabaseAdmin
        .from('admin_users')
        .select('*')
        .eq('email', cleanEmail)
        .maybeSingle();
      if (data) adminRecord = data;
    } catch (_) {}

    if (!adminRecord) {
      const localAdmins = await getResilientData<any[]>('admin_users.json', []);
      adminRecord = localAdmins.find((a) => a.email?.trim().toLowerCase() === cleanEmail) || null;
    }

    return NextResponse.json({
      authenticated: true,
      role: 'admin',
      user: sanitizeUser({
        ...(adminRecord || {
          id,
          username: auth.user.username || 'Admin',
          email: cleanEmail,
          role: 'admin',
        }),
        ngo_role: 'Admin',
        ngo_role_color: 'amber',
        permissions: ALL_NGO_PERMISSIONS,
      }),
    });
  }

  if (role === 'volunteer') {
    let volRecord: any = null;
    try {
      const { data } = await supabaseAdmin
        .from('volunteer_applications')
        .select('*')
        .eq('email', cleanEmail)
        .maybeSingle();
      if (data) {
        volRecord = { ...data };
        try {
          if (data.motivation && String(data.motivation).trim().startsWith('{')) {
            const parsed = JSON.parse(data.motivation);
            volRecord.motivation = parsed.text || '';
            volRecord.profile_photo = parsed.profile_photo || data.profile_photo || '';
            volRecord.gender = parsed.gender || data.gender || '';
          }
        } catch (_) {}
      }
    } catch (_) {}

    const localVols = await getResilientData<any[]>('volunteer_applications.json', []);
    const localMatch = localVols.find(
      (v) => v.email?.trim().toLowerCase() === cleanEmail || String(v.id) === String(id)
    );
    if (localMatch) {
      volRecord = volRecord ? { ...volRecord, ...localMatch } : localMatch;
    }

    if (!volRecord || volRecord.status !== 'Approved') {
      return NextResponse.json({ authenticated: false, role: null, user: null }, { status: 200 });
    }

    const access = await resolveMemberAccess(auth.user);

    return NextResponse.json({
      authenticated: true,
      role: 'volunteer',
      user: sanitizeUser({
        ...volRecord,
        ngo_role: access.ngoRole,
        ngo_role_color: access.roleColor,
        permissions: access.permissions,
      }),
    });
  }

  // Standard User
  let userRecord: any = null;
  try {
    const { data } = await supabaseAdmin
      .from('users')
      .select('*')
      .eq('email', cleanEmail)
      .maybeSingle();
    if (data) userRecord = data;
  } catch (_) {}

  const localUsers = await getResilientData<any[]>('users.json', []);
  const localUser = localUsers.find(
    (u) => u.email?.trim().toLowerCase() === cleanEmail || String(u.id) === String(id)
  );
  if (localUser) {
    userRecord = userRecord ? { ...userRecord, ...localUser } : localUser;
  }

  if (userRecord?.phone && String(userRecord.phone).includes('__GENDER:')) {
    const parts = String(userRecord.phone).split('__GENDER:');
    userRecord = { ...userRecord, phone: parts[0], gender: parts[1] || userRecord.gender || '' };
  }

  return NextResponse.json({
    authenticated: true,
    role: 'user',
    user: sanitizeUser(
      userRecord || {
        id,
        username: auth.user.username || 'User',
        email: cleanEmail,
        role: 'user',
      }
    ),
  });
}
