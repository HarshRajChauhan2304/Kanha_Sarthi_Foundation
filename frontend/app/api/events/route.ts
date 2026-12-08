import { NextResponse } from 'next/server';
import { getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { resolveMemberAccess } from '@/lib/ngo-roles-server';
import { sanitizeString } from '@/lib/sanitize';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import {
  AssignedEventMember,
  EventReportDetails,
  EventStatus,
  FoundationEvent,
  LinkedEventBeneficiary,
} from '@/lib/events-attendance';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const EVENTS_FILE = 'events.json';
const ATTENDANCE_FILE = 'event_attendance.json';

function normalizeAssignedMembers(raw: any): AssignedEventMember[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const clean: AssignedEventMember[] = [];
  for (const m of raw) {
    if (!m || !m.name) continue;
    const key = String(
      m.member_key || `${String(m.role || 'member').toLowerCase()}-${String(m.name).trim().toLowerCase()}`
    ).slice(0, 120);
    if (seen.has(key)) continue;
    seen.add(key);
    clean.push({
      member_key: key,
      name: sanitizeString(m.name, 120),
      role: sanitizeString(m.role || 'Volunteer', 60),
      email: m.email ? sanitizeString(m.email, 150) : '',
      phone: m.phone ? sanitizeString(m.phone, 40) : '',
      avatar: m.avatar ? String(m.avatar).slice(0, 500) : '',
      ...(m.volunteer_id !== undefined ? { volunteer_id: Number(m.volunteer_id) } : {}),
    });
  }
  return clean;
}

function normalizeStatus(status?: string): EventStatus {
  const s = String(status || '').trim();
  if (s === 'Upcoming' || s === 'Ongoing' || s === 'Completed' || s === 'Cancelled') {
    return s;
  }
  return 'Upcoming';
}

function normalizeEventReport(
  rawReport: any,
  nowIso: string,
  actorEmail: string
): EventReportDetails | undefined {
  if (!rawReport || typeof rawReport !== 'object') return undefined;

  const rawDetails = Array.isArray(rawReport.beneficiaries_served_details)
    ? rawReport.beneficiaries_served_details
    : [];
  const seenBen = new Set<string>();
  const cleanDetails: LinkedEventBeneficiary[] = [];
  for (const item of rawDetails) {
    if (!item || item.beneficiary_id === undefined || item.beneficiary_id === null) continue;
    const idKey = String(item.beneficiary_id);
    if (seenBen.has(idKey)) continue;
    seenBen.add(idKey);
    cleanDetails.push({
      beneficiary_id: item.beneficiary_id,
      name: sanitizeString(item.name || 'Beneficiary', 120),
      cause_title: sanitizeString(item.cause_title || '', 160),
      cause_type: sanitizeString(item.cause_type || '', 60),
      causes_donated: Array.isArray(item.causes_donated)
        ? item.causes_donated.slice(0, 20).map((c: any) => sanitizeString(String(c), 120))
        : [],
      phone: sanitizeString(item.phone || '', 40),
      address: sanitizeString(item.address || '', 240),
      verification_status: sanitizeString(item.verification_status || '', 40),
    });
  }

  const rawIds = Array.isArray(rawReport.beneficiary_ids) ? rawReport.beneficiary_ids : [];
  const idSet = new Set<string>(cleanDetails.map((d) => String(d.beneficiary_id)));
  const cleanIds: (number | string)[] = cleanDetails.map((d) => d.beneficiary_id);
  for (const bid of rawIds) {
    if (bid === undefined || bid === null || bid === '') continue;
    const key = String(bid);
    if (!idSet.has(key)) {
      idSet.add(key);
      cleanIds.push(bid);
    }
  }

  const rawCauses = Array.isArray(rawReport.causes_covered) ? rawReport.causes_covered : [];
  const cleanCauses: string[] = [];
  const seenCauses = new Set<string>();
  for (const c of rawCauses) {
    const clean = sanitizeString(String(c || ''), 160);
    if (clean && !seenCauses.has(clean)) {
      seenCauses.add(clean);
      cleanCauses.push(clean);
    }
  }

  return {
    summary: sanitizeString(rawReport.summary || '', 2000),
    highlights: sanitizeString(rawReport.highlights || '', 1500),
    beneficiaries_served: sanitizeString(rawReport.beneficiaries_served || '', 120),
    beneficiary_ids: cleanIds,
    beneficiaries_served_details: cleanDetails,
    causes_covered: cleanCauses,
    budget_spent: sanitizeString(rawReport.budget_spent || '', 80),
    outcomes: sanitizeString(rawReport.outcomes || '', 1500),
    updated_at: nowIso,
    updated_by: actorEmail || 'admin',
  };
}

// GET events (Admin & Volunteer)
export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }

  try {
    const events = await getResilientData<FoundationEvent[]>(EVENTS_FILE, []);
    const list = Array.isArray(events) ? events : [];
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id');

    if (idParam) {
      const found = list.find((e) => String(e.id) === String(idParam));
      if (!found) {
        return NextResponse.json({ success: false, error: 'Event not found' }, { status: 404 });
      }
      return NextResponse.json(found, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
    }

    const sorted = [...list].sort((a, b) => {
      const dA = a.start_date || a.created_at || '';
      const dB = b.start_date || b.created_at || '';
      return dB.localeCompare(dA);
    });

    return NextResponse.json(sorted, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to load events' }, { status: 500 });
  }
}

// POST create a new event (Admin OR member with 'manage_events' permission)
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }
  const access = await resolveMemberAccess(auth.user);
  if (!access.isAdmin && !access.hasPermission('manage_events')) {
    return NextResponse.json(
      { success: false, error: 'Forbidden: Event management access required.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const title = sanitizeString(body.title || '', 160);
    const startDate = String(body.start_date || '').trim();
    const endDate = String(body.end_date || startDate).trim();

    if (!title || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) {
      return NextResponse.json(
        { success: false, error: 'Event title and valid start date (YYYY-MM-DD) are required.' },
        { status: 400 }
      );
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) {
      return NextResponse.json(
        { success: false, error: 'End date must be on or after the Start date.' },
        { status: 400 }
      );
    }

    const existingEvents = await getResilientData<FoundationEvent[]>(EVENTS_FILE, []);
    const list = Array.isArray(existingEvents) ? [...existingEvents] : [];
    const maxId = list.reduce((m, item) => Math.max(m, Number(item.id) || 0), 0);
    const nowIso = new Date().toISOString();

    const newEvent: FoundationEvent = {
      id: maxId + 1,
      title,
      description: sanitizeString(body.description || '', 1500),
      location: sanitizeString(body.location || '', 240),
      category: sanitizeString(body.category || 'General Drive', 80),
      start_date: startDate,
      end_date: endDate,
      start_time: sanitizeString(body.start_time || '', 30),
      end_time: sanitizeString(body.end_time || '', 30),
      status: normalizeStatus(body.status),
      assigned_members: normalizeAssignedMembers(body.assigned_members),
      report: normalizeEventReport(body.report, nowIso, auth.user?.email || 'admin'),
      created_by: auth.user?.email || 'admin',
      created_at: nowIso,
      updated_at: nowIso,
    };

    list.unshift(newEvent);
    await saveResilientFallback(EVENTS_FILE, list);

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Created event #${newEvent.id}: "${newEvent.title}" (${newEvent.start_date} to ${newEvent.end_date})`,
      status: 'SUCCESS',
    });

    return NextResponse.json({ success: true, event: newEvent }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to create event' }, { status: 500 });
  }
}

// PUT update event / assigned members / event report (Admin OR 'manage_events')
export async function PUT(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }
  const access = await resolveMemberAccess(auth.user);
  if (!access.isAdmin && !access.hasPermission('manage_events')) {
    return NextResponse.json(
      { success: false, error: 'Forbidden: Event management access required.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const id = body?.id;
    if (id === undefined || id === null || id === '') {
      return NextResponse.json({ success: false, error: 'Event ID is required' }, { status: 400 });
    }

    const events = await getResilientData<FoundationEvent[]>(EVENTS_FILE, []);
    const list = Array.isArray(events) ? [...events] : [];
    const idx = list.findIndex((e) => String(e.id) === String(id));
    if (idx === -1) {
      return NextResponse.json({ success: false, error: 'Event not found' }, { status: 404 });
    }

    const existing = list[idx];
    const startDate = String(body.start_date || existing.start_date).trim();
    const endDate = String(body.end_date || existing.end_date || startDate).trim();
    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate) || endDate < startDate) {
      return NextResponse.json(
        { success: false, error: 'Invalid start/end date range.' },
        { status: 400 }
      );
    }

    const nowIso = new Date().toISOString();
    const updated: FoundationEvent = {
      ...existing,
      title: body.title !== undefined ? sanitizeString(body.title, 160) : existing.title,
      description: body.description !== undefined ? sanitizeString(body.description, 1500) : existing.description,
      location: body.location !== undefined ? sanitizeString(body.location, 240) : existing.location,
      category: body.category !== undefined ? sanitizeString(body.category, 80) : existing.category,
      start_date: startDate,
      end_date: endDate,
      start_time: body.start_time !== undefined ? sanitizeString(body.start_time, 30) : existing.start_time,
      end_time: body.end_time !== undefined ? sanitizeString(body.end_time, 30) : existing.end_time,
      status: body.status !== undefined ? normalizeStatus(body.status) : existing.status,
      assigned_members:
        body.assigned_members !== undefined
          ? normalizeAssignedMembers(body.assigned_members)
          : existing.assigned_members,
      report:
        body.report !== undefined
          ? normalizeEventReport(body.report, nowIso, auth.user?.email || 'admin')
          : existing.report,
      updated_at: nowIso,
    };

    list[idx] = updated;
    await saveResilientFallback(EVENTS_FILE, list);

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Updated event #${id}: "${updated.title}"`,
      status: 'SUCCESS',
    });

    return NextResponse.json({ success: true, event: updated });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to update event' }, { status: 500 });
  }
}

// DELETE event (Admin OR 'manage_events')
export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }
  const access = await resolveMemberAccess(auth.user);
  if (!access.isAdmin && !access.hasPermission('manage_events')) {
    return NextResponse.json(
      { success: false, error: 'Forbidden: Event management access required.' },
      { status: 403 }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Event ID missing' }, { status: 400 });
    }

    const events = await getResilientData<FoundationEvent[]>(EVENTS_FILE, []);
    const list = Array.isArray(events) ? events : [];
    const filtered = list.filter((e) => String(e.id) !== String(id));
    await saveResilientFallback(EVENTS_FILE, filtered);

    // Clean up attendance records tied to this deleted event
    try {
      const attendance = await getResilientData<any[]>(ATTENDANCE_FILE, []);
      if (Array.isArray(attendance)) {
        const cleaned = attendance.filter((a) => String(a.event_id) !== String(id));
        await saveResilientFallback(ATTENDANCE_FILE, cleaned);
      }
    } catch {}

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Deleted event #${id}`,
      status: 'SUCCESS',
    });

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err?.message || 'Failed to delete event' }, { status: 500 });
  }
}
