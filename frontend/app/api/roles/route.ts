import { NextResponse } from 'next/server';
import { requireAuth } from '@/lib/rbac';
import { sanitizeString } from '@/lib/sanitize';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import {
  ALL_NGO_PERMISSIONS,
  NgoPermission,
  NgoRoleDefinition,
  slugifyRoleName,
} from '@/lib/ngo-roles';
import { getNgoRoles, saveNgoRoles } from '@/lib/ngo-roles-server';
import { getResilientData, saveResilientFallback, syncMemberAcrossStores } from '@/lib/db-fallback';
import { supabaseAdmin } from '@/lib/supabase';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

function sanitizePermissions(raw: any): NgoPermission[] {
  if (!Array.isArray(raw)) return ['view_events', 'mark_self_attendance'];
  const valid = new Set<string>(ALL_NGO_PERMISSIONS);
  const clean: NgoPermission[] = [];
  for (const p of raw) {
    const key = String(p || '').trim();
    if (valid.has(key) && !clean.includes(key as NgoPermission)) {
      clean.push(key as NgoPermission);
    }
  }
  return clean;
}

// GET all NGO roles + member assignment counts
export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }

  try {
    const [roles, volunteers] = await Promise.all([
      getNgoRoles(),
      getResilientData<any[]>('volunteer_applications.json', []),
    ]);

    const approvedList = Array.isArray(volunteers)
      ? volunteers.filter((v) => v.status === 'Approved')
      : [];

    const enriched = roles.map((r) => {
      const count = approvedList.filter((v) => {
        const assigned = String(v.ngo_role || v.id_card?.role || 'Volunteer').trim().toLowerCase();
        return assigned === r.name.trim().toLowerCase() || slugifyRoleName(assigned) === r.slug;
      }).length;
      return { ...r, member_count: count };
    });

    return NextResponse.json(
      { success: true, roles: enriched },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to load NGO roles' },
      { status: 500 }
    );
  }
}

// POST create a new custom NGO Role (Admin Only)
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Admin privileges required' },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();
    const name = sanitizeString(body.name || '', 60);
    const description = sanitizeString(body.description || '', 260);
    const color = sanitizeString(body.color || 'emerald', 24) || 'emerald';
    const permissions = sanitizePermissions(body.permissions);

    if (!name) {
      return NextResponse.json({ success: false, error: 'Role name is required.' }, { status: 400 });
    }

    const slug = slugifyRoleName(name);
    if (!slug) {
      return NextResponse.json({ success: false, error: 'Invalid role name.' }, { status: 400 });
    }

    const roles = await getNgoRoles();
    if (roles.some((r) => r.slug === slug || r.name.trim().toLowerCase() === name.toLowerCase())) {
      return NextResponse.json(
        { success: false, error: `Role "${name}" already exists.` },
        { status: 409 }
      );
    }

    const newRole: NgoRoleDefinition = {
      id: `role-${slug}-${Date.now()}`,
      name,
      slug,
      description: description || `Custom NGO role: ${name}`,
      color,
      permissions,
      is_system: false,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    };

    const nextRoles = [...roles, newRole];
    await saveNgoRoles(nextRoles);

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Created NGO role "${name}" with ${permissions.length} permission(s)`,
      status: 'SUCCESS',
    });

    return NextResponse.json({ success: true, role: newRole, roles: nextRoles }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to create role' },
      { status: 500 }
    );
  }
}

// PUT update existing NGO Role & permissions (Admin Only)
export async function PUT(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Admin privileges required' },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();
    const id = String(body.id || '').trim();
    const name = sanitizeString(body.name || '', 60);
    const description = sanitizeString(body.description || '', 260);
    const color = sanitizeString(body.color || 'emerald', 24) || 'emerald';
    const permissions = sanitizePermissions(body.permissions);

    if (!id || !name) {
      return NextResponse.json(
        { success: false, error: 'Role ID and Role Name are required.' },
        { status: 400 }
      );
    }

    const roles = await getNgoRoles();
    const idx = roles.findIndex((r) => String(r.id) === id);
    if (idx === -1) {
      return NextResponse.json({ success: false, error: 'Role not found.' }, { status: 404 });
    }

    const prevRole = roles[idx];
    const nextSlug = prevRole.is_system ? prevRole.slug : slugifyRoleName(name);
    if (
      roles.some(
        (r, i) =>
          i !== idx && (r.slug === nextSlug || r.name.trim().toLowerCase() === name.toLowerCase())
      )
    ) {
      return NextResponse.json(
        { success: false, error: `Another role already uses the name "${name}".` },
        { status: 409 }
      );
    }

    const updatedRole: NgoRoleDefinition = {
      ...prevRole,
      name: prevRole.slug === 'volunteer' ? 'Volunteer' : name,
      slug: nextSlug,
      description: description || prevRole.description,
      color,
      permissions,
      updated_at: new Date().toISOString(),
    };

    const nextRoles = [...roles];
    nextRoles[idx] = updatedRole;
    await saveNgoRoles(nextRoles);

    // If custom role was renamed, update members carrying that old role name
    if (prevRole.name !== updatedRole.name) {
      const localVols = await getResilientData<any[]>('volunteer_applications.json', []);
      if (Array.isArray(localVols)) {
        let changed = false;
        const nextVols = localVols.map((v) => {
          const curRole = String(v.ngo_role || '').trim().toLowerCase();
          if (curRole === prevRole.name.trim().toLowerCase()) {
            changed = true;
            return {
              ...v,
              ngo_role: updatedRole.name,
              ...(v.id_card && typeof v.id_card === 'object'
                ? { id_card: { ...v.id_card, role: updatedRole.name } }
                : {}),
            };
          }
          return v;
        });
        if (changed) {
          await saveResilientFallback('volunteer_applications.json', nextVols);
        }
      }
    }

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Updated NGO role "${updatedRole.name}" (${permissions.length} permission(s))`,
      status: 'SUCCESS',
    });

    return NextResponse.json({ success: true, role: updatedRole, roles: nextRoles });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update role' },
      { status: 500 }
    );
  }
}

// PATCH assign an NGO role (Founder, Co-Founder, Volunteer, or Custom Role) to a registered member (Admin Only)
export async function PATCH(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Admin privileges required' },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();
    const memberId = body.volunteer_id ?? body.id;
    const memberEmail = String(body.email || '').trim().toLowerCase();
    const targetRoleName = sanitizeString(body.ngo_role || '', 60);

    if ((!memberId && !memberEmail) || !targetRoleName) {
      return NextResponse.json(
        { success: false, error: 'Member identifier and target ngo_role are required.' },
        { status: 400 }
      );
    }

    const roles = await getNgoRoles();
    const matchedRole = roles.find(
      (r) =>
        r.name.trim().toLowerCase() === targetRoleName.toLowerCase() ||
        r.slug === slugifyRoleName(targetRoleName)
    );
    const finalRoleName = matchedRole ? matchedRole.name : targetRoleName;

    const cleanVolId = String(memberId || '').replace(/^volunteer-/, '');
    const localVols = await getResilientData<any[]>('volunteer_applications.json', []);
    const idx = Array.isArray(localVols)
      ? localVols.findIndex(
          (v) =>
            (cleanVolId && String(v.id) === cleanVolId) ||
            (memberEmail && String(v.email || '').trim().toLowerCase() === memberEmail)
        )
      : -1;

    if (idx === -1) {
      return NextResponse.json(
        { success: false, error: 'Member record not found in Volunteer registry.' },
        { status: 404 }
      );
    }

    const prev = localVols[idx];
    const updatedVol = {
      ...prev,
      ngo_role: finalRoleName,
      ...(body.custom_permissions !== undefined
        ? { custom_permissions: sanitizePermissions(body.custom_permissions) }
        : {}),
      ...(prev.id_card && typeof prev.id_card === 'object'
        ? { id_card: { ...prev.id_card, role: finalRoleName } }
        : {}),
    };

    localVols[idx] = updatedVol;
    await saveResilientFallback('volunteer_applications.json', localVols);

    // Best-effort sync to Supabase & other stores
    try {
      const packedMotivation = JSON.stringify({
        text: updatedVol.motivation || '',
        profile_photo: updatedVol.profile_photo || '',
        gender: updatedVol.gender || '',
        ngo_role: finalRoleName,
        ...(updatedVol.id_card ? { id_card: updatedVol.id_card } : {}),
      });
      await supabaseAdmin
        .from('volunteer_applications')
        .update({ motivation: packedMotivation })
        .eq('id', updatedVol.id);
    } catch {}

    await syncMemberAcrossStores({
      name: updatedVol.name,
      email: updatedVol.email,
      phone: updatedVol.phone,
      role: finalRoleName,
      volunteerAppId: updatedVol.id,
      highlightType: 'volunteers',
      upsertVolunteerHighlight: updatedVol.status === 'Approved',
    });

    logAuditEvent({
      eventType: 'RBAC_ROLE_CHANGE',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Assigned NGO role "${finalRoleName}" to ${updatedVol.name} (${updatedVol.email})`,
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      ngo_role: finalRoleName,
      permissions: matchedRole?.permissions || [],
      member: updatedVol,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to assign NGO role' },
      { status: 500 }
    );
  }
}

// DELETE custom NGO Role (Admin Only; falls back assigned members to 'Volunteer')
export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Admin privileges required' },
      { status: auth.status }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Role ID is required.' }, { status: 400 });
    }

    const roles = await getNgoRoles();
    const target = roles.find((r) => String(r.id) === String(id));
    if (!target) {
      return NextResponse.json({ success: false, error: 'Role not found.' }, { status: 404 });
    }

    if (target.slug === 'volunteer') {
      return NextResponse.json(
        { success: false, error: 'Default "Volunteer" base role cannot be deleted (you can edit its permissions).' },
        { status: 400 }
      );
    }

    const nextRoles = roles.filter((r) => String(r.id) !== String(id));
    await saveNgoRoles(nextRoles);

    // Reassign members holding the deleted role back to "Volunteer"
    const localVols = await getResilientData<any[]>('volunteer_applications.json', []);
    if (Array.isArray(localVols)) {
      let changed = false;
      const nextVols = localVols.map((v) => {
        const cur = String(v.ngo_role || '').trim().toLowerCase();
        if (cur === target.name.trim().toLowerCase() || slugifyRoleName(cur) === target.slug) {
          changed = true;
          return { ...v, ngo_role: 'Volunteer' };
        }
        return v;
      });
      if (changed) {
        await saveResilientFallback('volunteer_applications.json', nextVols);
      }
    }

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Deleted NGO role "${target.name}"`,
      status: 'SUCCESS',
    });

    return NextResponse.json({ success: true, roles: nextRoles });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete role' },
      { status: 500 }
    );
  }
}
