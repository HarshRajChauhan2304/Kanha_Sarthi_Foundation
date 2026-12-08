import { NextResponse } from 'next/server';
import { getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { resolveMemberAccess } from '@/lib/ngo-roles-server';
import { sanitizeString } from '@/lib/sanitize';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import {
  EventAttendanceRecord,
  FoundationEvent,
  LeaveRequestRecord,
  LeaveRequestStatus,
  enumerateEventDates,
  isDateWithinEventRange,
} from '@/lib/events-attendance';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const LEAVE_FILE = 'leave_requests.json';
const EVENTS_FILE = 'events.json';
const ATTENDANCE_FILE = 'event_attendance.json';

function normalizeLeaveStatus(val?: string): LeaveRequestStatus | null {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'approved' || s === 'approve') return 'Approved';
  if (s === 'rejected' || s === 'reject') return 'Rejected';
  if (s === 'pending') return 'Pending';
  return null;
}

// GET leave requests (Admin sees all; Volunteer sees own requests)
export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }

  try {
    const records = await getResilientData<LeaveRequestRecord[]>(LEAVE_FILE, []);
    let list = Array.isArray(records) ? [...records] : [];

    const access = await resolveMemberAccess(auth.user);
    const canViewAll = access.isAdmin || access.hasPermission('verify_attendance');
    if (!canViewAll) {
      const selfKey = `vol-${auth.user?.id}`;
      const selfEmail = (auth.user?.email || '').toLowerCase().trim();
      list = list.filter(
        (r) =>
          r.member_key === selfKey ||
          (selfEmail && (r.member_email || '').toLowerCase().trim() === selfEmail)
      );
    }

    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get('event_id');
    const status = searchParams.get('status');

    if (eventId) {
      list = list.filter((r) => String(r.event_id || '') === String(eventId));
    }
    if (status) {
      list = list.filter((r) => r.status.toLowerCase() === status.toLowerCase());
    }

    list.sort((a, b) => (b.created_at || '').localeCompare(a.created_at || ''));

    return NextResponse.json(list, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch leave requests' },
      { status: 500 }
    );
  }
}

// POST submit a new leave request (Any member: Volunteer, Founder, Co-Founder, Admin)
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized || !auth.user) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();
    const startDate = String(body.start_date || '').trim();
    const endDate = String(body.end_date || startDate).trim();
    const reason = sanitizeString(body.reason || '', 600);

    if (!/^\d{4}-\d{2}-\d{2}$/.test(startDate) || !/^\d{4}-\d{2}-\d{2}$/.test(endDate)) {
      return NextResponse.json(
        { success: false, error: 'Valid Start Date and End Date (YYYY-MM-DD) are required.' },
        { status: 400 }
      );
    }
    if (endDate < startDate) {
      return NextResponse.json(
        { success: false, error: 'Leave End Date must be on or after Start Date.' },
        { status: 400 }
      );
    }
    if (!reason) {
      return NextResponse.json(
        { success: false, error: 'Please provide a reason for your leave request.' },
        { status: 400 }
      );
    }

    const isAdmin = auth.user.role === 'admin';
    const actorEmail = (auth.user.email || '').toLowerCase().trim();
    let eventId: number | null = body.event_id ? Number(body.event_id) : null;
    let eventTitle = sanitizeString(body.event_title || '', 160);

    if (eventId) {
      const events = await getResilientData<FoundationEvent[]>(EVENTS_FILE, []);
      const ev = Array.isArray(events) ? events.find((e) => Number(e.id) === eventId) : undefined;
      if (!ev) {
        return NextResponse.json({ success: false, error: 'Selected event not found.' }, { status: 404 });
      }
      eventTitle = ev.title;
    }

    const existing = await getResilientData<LeaveRequestRecord[]>(LEAVE_FILE, []);
    const list = Array.isArray(existing) ? [...existing] : [];
    const maxId = list.reduce((m, item) => Math.max(m, Number(item.id) || 0), 0);
    const nowIso = new Date().toISOString();

    const memberKey = isAdmin && body.member_key
      ? sanitizeString(body.member_key, 120)
      : isAdmin
      ? `admin-${auth.user.id || actorEmail}`
      : `vol-${auth.user.id}`;
    const memberName = isAdmin && body.member_name
      ? sanitizeString(body.member_name, 120)
      : sanitizeString(auth.user.username || body.member_name || actorEmail || 'Member', 120);
    const memberRole = sanitizeString(
      body.member_role || (isAdmin ? 'Founder / Admin' : 'Volunteer'),
      60
    );

    const created: LeaveRequestRecord = {
      id: maxId + 1,
      event_id: eventId,
      event_title: eventTitle || (eventId ? `Event #${eventId}` : 'General Leave'),
      member_key: memberKey,
      member_name: memberName,
      member_role: memberRole,
      member_email: actorEmail,
      member_phone: sanitizeString(body.member_phone || '', 40),
      start_date: startDate,
      end_date: endDate,
      leave_type: sanitizeString(body.leave_type || 'Personal / Family', 60),
      reason,
      status: 'Pending',
      created_at: nowIso,
      updated_at: nowIso,
    };

    list.unshift(created);
    await saveResilientFallback(LEAVE_FILE, list);

    logAuditEvent({
      eventType: isAdmin ? 'ADMIN_OPERATION' : 'VOLUNTEER_UPDATE',
      severity: 'info',
      actorEmail: actorEmail || auth.user.role,
      actorRole: auth.user.role,
      ipAddress: getClientIp(request),
      action: `Submitted leave request #${created.id} (${startDate} to ${endDate}) for ${created.event_title}`,
      status: 'SUCCESS',
    });

    return NextResponse.json({ success: true, leave: created }, { status: 201 });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to submit leave request' },
      { status: 500 }
    );
  }
}

// PATCH approve / reject leave request (Admin OR Leadership with 'verify_attendance')
export async function PATCH(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }
  const access = await resolveMemberAccess(auth.user);
  if (!access.isAdmin && !access.hasPermission('verify_attendance')) {
    return NextResponse.json(
      { success: false, error: 'Only Admin or authorized Leadership can review leave requests' },
      { status: auth.status || 403 }
    );
  }

  try {
    const body = await request.json();
    const id = body?.id;
    const targetStatus = normalizeLeaveStatus(body?.status);

    if (!id || !targetStatus) {
      return NextResponse.json(
        { success: false, error: 'Leave request ID and valid status (Approved, Rejected, Pending) are required.' },
        { status: 400 }
      );
    }

    const existing = await getResilientData<LeaveRequestRecord[]>(LEAVE_FILE, []);
    const list = Array.isArray(existing) ? [...existing] : [];
    const idx = list.findIndex((r) => String(r.id) === String(id));
    if (idx === -1) {
      return NextResponse.json({ success: false, error: 'Leave request not found.' }, { status: 404 });
    }

    const adminEmail = auth.user?.email || 'admin';
    const nowIso = new Date().toISOString();
    const updated: LeaveRequestRecord = {
      ...list[idx],
      status: targetStatus,
      reviewed_by: targetStatus !== 'Pending' ? adminEmail : '',
      reviewed_at: targetStatus !== 'Pending' ? nowIso : '',
      admin_remarks:
        body.admin_remarks !== undefined
          ? sanitizeString(body.admin_remarks || '', 300)
          : list[idx].admin_remarks || '',
      updated_at: nowIso,
    };

    list[idx] = updated;
    await saveResilientFallback(LEAVE_FILE, list);

    // If Approved and tied to an Event, automatically mark Excused & Verified attendance on overlapping event dates
    if (targetStatus === 'Approved' && updated.event_id) {
      try {
        const events = await getResilientData<FoundationEvent[]>(EVENTS_FILE, []);
        const ev = Array.isArray(events)
          ? events.find((e) => Number(e.id) === Number(updated.event_id))
          : undefined;
        if (ev) {
          const leaveDates = enumerateEventDates(updated.start_date, updated.end_date).filter((d) =>
            isDateWithinEventRange(d, ev.start_date, ev.end_date)
          );
          if (leaveDates.length > 0) {
            const attList = await getResilientData<EventAttendanceRecord[]>(ATTENDANCE_FILE, []);
            const records = Array.isArray(attList) ? [...attList] : [];
            let maxAttId = records.reduce((m, r) => Math.max(m, Number(r.id) || 0), 0);

            for (const d of leaveDates) {
              const attIdx = records.findIndex(
                (r) =>
                  Number(r.event_id) === Number(updated.event_id) &&
                  r.date === d &&
                  r.member_key === updated.member_key
              );
              const leaveRemark = `Approved Leave (${updated.leave_type || 'Leave'}): ${updated.reason}`.slice(0, 300);
              if (attIdx !== -1) {
                records[attIdx] = {
                  ...records[attIdx],
                  status: 'Excused',
                  remarks: leaveRemark,
                  verification_status: 'Verified',
                  verified_by: adminEmail,
                  verified_at: nowIso,
                  marked_by_email: adminEmail,
                  marked_by_role: 'admin',
                  marked_at: nowIso,
                };
              } else {
                maxAttId += 1;
                records.unshift({
                  id: maxAttId,
                  event_id: Number(updated.event_id),
                  date: d,
                  member_key: updated.member_key,
                  member_name: updated.member_name,
                  member_role: updated.member_role,
                  member_email: updated.member_email || '',
                  member_phone: updated.member_phone || '',
                  status: 'Excused',
                  check_in_time: '',
                  remarks: leaveRemark,
                  verification_status: 'Verified',
                  verified_by: adminEmail,
                  verified_at: nowIso,
                  marked_by_email: adminEmail,
                  marked_by_role: 'admin',
                  marked_at: nowIso,
                });
              }
            }
            await saveResilientFallback(ATTENDANCE_FILE, records);
          }
        }
      } catch {}
    }

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: adminEmail,
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Admin set leave request #${id} (${updated.member_name}) to ${targetStatus}`,
      status: 'SUCCESS',
    });

    return NextResponse.json({ success: true, leave: updated });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to update leave request' },
      { status: 500 }
    );
  }
}

// DELETE leave request (Admin can delete any; Volunteer can cancel own Pending request)
export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized || !auth.user) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Leave request ID is required.' }, { status: 400 });
    }

    const existing = await getResilientData<LeaveRequestRecord[]>(LEAVE_FILE, []);
    const list = Array.isArray(existing) ? existing : [];
    const target = list.find((r) => String(r.id) === String(id));
    if (!target) {
      return NextResponse.json({ success: false, error: 'Leave request not found.' }, { status: 404 });
    }

    const isAdmin = auth.user.role === 'admin';
    if (!isAdmin) {
      const selfKey = `vol-${auth.user.id}`;
      const selfEmail = (auth.user.email || '').toLowerCase().trim();
      const owns =
        target.member_key === selfKey ||
        (selfEmail && (target.member_email || '').toLowerCase().trim() === selfEmail);
      if (!owns || target.status !== 'Pending') {
        return NextResponse.json(
          { success: false, error: 'You can only cancel your own pending leave requests.' },
          { status: 403 }
        );
      }
    }

    const filtered = list.filter((r) => String(r.id) !== String(id));
    await saveResilientFallback(LEAVE_FILE, filtered);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete leave request' },
      { status: 500 }
    );
  }
}
