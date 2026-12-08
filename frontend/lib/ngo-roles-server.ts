import { getResilientData, saveResilientFallback } from './db-fallback';
import {
  ALL_NGO_PERMISSIONS,
  DEFAULT_NGO_ROLES,
  NgoPermission,
  NgoRoleDefinition,
  slugifyRoleName,
} from './ngo-roles';
import { AuthUserPayload } from './rbac';

const ROLES_FILE = 'ngo_roles.json';

export async function getNgoRoles(): Promise<NgoRoleDefinition[]> {
  try {
    const stored = await getResilientData<NgoRoleDefinition[]>(ROLES_FILE, []);
    if (!Array.isArray(stored) || stored.length === 0) {
      return DEFAULT_NGO_ROLES;
    }

    // Ensure default roles always exist if absent, while honoring Admin customizations to them
    const bySlug = new Map<string, NgoRoleDefinition>();
    for (const r of stored) {
      if (r && r.name) {
        const slug = r.slug || slugifyRoleName(r.name);
        bySlug.set(slug, { ...r, slug });
      }
    }
    for (const def of DEFAULT_NGO_ROLES) {
      if (!bySlug.has(def.slug)) {
        bySlug.set(def.slug, def);
      }
    }
    return Array.from(bySlug.values());
  } catch {
    return DEFAULT_NGO_ROLES;
  }
}

export async function saveNgoRoles(roles: NgoRoleDefinition[]): Promise<void> {
  await saveResilientFallback(ROLES_FILE, roles);
}

export async function findRoleDefinition(roleNameOrSlug?: string): Promise<NgoRoleDefinition> {
  const roles = await getNgoRoles();
  const clean = String(roleNameOrSlug || '').trim().toLowerCase();
  const cleanSlug = slugifyRoleName(clean);
  if (clean) {
    const found = roles.find(
      (r) => r.name.trim().toLowerCase() === clean || r.slug === cleanSlug
    );
    if (found) return found;
  }
  return (
    roles.find((r) => r.slug === 'volunteer') ||
    DEFAULT_NGO_ROLES.find((r) => r.slug === 'volunteer')!
  );
}

export interface ResolvedMemberAccess {
  isAdmin: boolean;
  ngoRole: string;
  roleColor: string;
  permissions: NgoPermission[];
  hasPermission: (perm: NgoPermission) => boolean;
}

export async function resolveMemberAccess(
  authUser?: AuthUserPayload | null
): Promise<ResolvedMemberAccess> {
  if (!authUser) {
    return {
      isAdmin: false,
      ngoRole: 'Guest',
      roleColor: 'zinc',
      permissions: [],
      hasPermission: () => false,
    };
  }

  if (authUser.role === 'admin') {
    return {
      isAdmin: true,
      ngoRole: 'Admin',
      roleColor: 'amber',
      permissions: [...ALL_NGO_PERMISSIONS],
      hasPermission: () => true,
    };
  }

  if (authUser.role !== 'volunteer') {
    return {
      isAdmin: false,
      ngoRole: 'User',
      roleColor: 'zinc',
      permissions: [],
      hasPermission: () => false,
    };
  }

  try {
    const localVols = await getResilientData<any[]>('volunteer_applications.json', []);
    const cleanEmail = (authUser.email || '').toLowerCase().trim();
    const vol = Array.isArray(localVols)
      ? localVols.find(
          (v) =>
            String(v.id) === String(authUser.id) ||
            (cleanEmail && String(v.email || '').toLowerCase().trim() === cleanEmail)
        )
      : null;

    if (!vol || vol.status !== 'Approved') {
      return {
        isAdmin: false,
        ngoRole: 'Pending Member',
        roleColor: 'zinc',
        permissions: [],
        hasPermission: () => false,
      };
    }

    const assignedRoleName = String(vol.ngo_role || vol.id_card?.role || 'Volunteer').trim();
    const roleDef = await findRoleDefinition(assignedRoleName);
    const customPerms: NgoPermission[] = Array.isArray(vol.custom_permissions)
      ? vol.custom_permissions
      : [];
    const mergedPerms = Array.from(
      new Set<NgoPermission>([...(roleDef.permissions || []), ...customPerms])
    );

    return {
      isAdmin: false,
      ngoRole: roleDef.name,
      roleColor: roleDef.color || 'zinc',
      permissions: mergedPerms,
      hasPermission: (perm: NgoPermission) => mergedPerms.includes(perm),
    };
  } catch {
    const fallbackVolRole = DEFAULT_NGO_ROLES.find((r) => r.slug === 'volunteer')!;
    return {
      isAdmin: false,
      ngoRole: fallbackVolRole.name,
      roleColor: fallbackVolRole.color,
      permissions: [...fallbackVolRole.permissions],
      hasPermission: (perm: NgoPermission) => fallbackVolRole.permissions.includes(perm),
    };
  }
}
