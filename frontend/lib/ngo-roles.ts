export type NgoPermission =
  | 'view_events'
  | 'mark_self_attendance'
  | 'manage_events'
  | 'verify_attendance'
  | 'manage_beneficiaries'
  | 'verify_beneficiaries'
  | 'view_donations'
  | 'manage_id_cards'
  | 'manage_volunteers';

export interface NgoPermissionMeta {
  key: NgoPermission;
  label: string;
  description: string;
  routeHint?: string;
}

export const NGO_PERMISSION_OPTIONS: NgoPermissionMeta[] = [
  {
    key: 'view_events',
    label: 'View Scheduled Events',
    description: 'View NGO events, assigned team roster & event schedules.',
    routeHint: '/attendance',
  },
  {
    key: 'mark_self_attendance',
    label: 'Mark Attendance & Request Leave',
    description: 'Mark daily event attendance and submit leave requests.',
    routeHint: '/attendance',
  },
  {
    key: 'manage_events',
    label: 'Create & Manage Events',
    description: 'Create/edit multi-day events, assign members & build Event Reports / PDFs.',
    routeHint: '/admin/events',
  },
  {
    key: 'verify_attendance',
    label: 'Verify Attendance & Approve Leave',
    description: 'Verify or reject member attendance and approve/reject leave requests.',
    routeHint: '/admin/events',
  },
  {
    key: 'manage_beneficiaries',
    label: 'Manage Beneficiaries Registry',
    description: 'Register and view beneficiary profiles and handover photos.',
    routeHint: '/admin/beneficiaries',
  },
  {
    key: 'verify_beneficiaries',
    label: 'Verify / Approve Beneficiaries',
    description: 'Verify or reject beneficiary records submitted by team members.',
    routeHint: '/admin/beneficiaries',
  },
  {
    key: 'view_donations',
    label: 'View Donations & Assign Drives',
    description: 'Access Donations Registry and export donor statements.',
    routeHint: '/admin/donations',
  },
  {
    key: 'manage_id_cards',
    label: 'Generate & Issue ID Cards',
    description: 'Access CR80 ID Card Studio and issue official ID cards.',
    routeHint: '/admin/id-card',
  },
  {
    key: 'manage_volunteers',
    label: 'Coordinate Volunteer Drives',
    description: 'Coordinate field teams and oversee event execution.',
  },
];

export interface NgoRoleDefinition {
  id: number | string;
  name: string;
  slug: string;
  description: string;
  color: string;
  permissions: NgoPermission[];
  is_system?: boolean;
  created_at?: string;
  updated_at?: string;
}

export const ALL_NGO_PERMISSIONS: NgoPermission[] = NGO_PERMISSION_OPTIONS.map((p) => p.key);

export const DEFAULT_NGO_ROLES: NgoRoleDefinition[] = [
  {
    id: 'role-founder',
    name: 'Founder',
    slug: 'founder',
    description: 'Full leadership oversight across events, attendance verification, beneficiaries, donations, and ID cards.',
    color: 'amber',
    permissions: [...ALL_NGO_PERMISSIONS],
    is_system: true,
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'role-co-founder',
    name: 'Co-Founder',
    slug: 'co-founder',
    description: 'Executive NGO partner access across events, team attendance verification, beneficiaries, and reports.',
    color: 'emerald',
    permissions: [...ALL_NGO_PERMISSIONS],
    is_system: true,
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'role-coordinator',
    name: 'Coordinator',
    slug: 'coordinator',
    description: 'Event coordinator capable of creating events, linking beneficiaries, and tracking event reports.',
    color: 'blue',
    permissions: [
      'view_events',
      'mark_self_attendance',
      'manage_events',
      'verify_attendance',
      'manage_beneficiaries',
      'manage_volunteers',
    ],
    is_system: true,
    created_at: '2026-01-01T00:00:00.000Z',
  },
  {
    id: 'role-volunteer',
    name: 'Volunteer',
    slug: 'volunteer',
    description: 'Standard field member access for tasks, daily event attendance, leave requests, and beneficiaries.',
    color: 'zinc',
    permissions: ['view_events', 'mark_self_attendance', 'manage_beneficiaries'],
    is_system: true,
    created_at: '2026-01-01T00:00:00.000Z',
  },
];

export function slugifyRoleName(name: string): string {
  return String(name || '')
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function memberHasPermission(user: any, perm: NgoPermission): boolean {
  if (!user) return false;
  if (String(user.role || '').toLowerCase() === 'admin') return true;
  if (Array.isArray(user.permissions) && user.permissions.includes(perm)) {
    return true;
  }
  return false;
}
