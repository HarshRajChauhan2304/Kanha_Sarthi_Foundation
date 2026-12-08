import { NextResponse } from 'next/server';
import { getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { resolveMemberAccess } from '@/lib/ngo-roles-server';
import { sanitizeString } from '@/lib/sanitize';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import {
  AttendanceStatus,
  AttendanceVerificationStatus,
  EventAttendanceRecord,
  FoundationEvent,
  isDateWithinEventRange,
  resolveAttendanceVerification,
} from '@/lib/events-attendance';

export const dynamic = 'force-dynamic';
export const revalidate = 0;

const EVENTS_FILE = 'events.json';
const ATTENDANCE_FILE = 'event_attendance.json';

function normalizeAttendanceStatus(val?: string): AttendanceStatus {
  const s = String(val || '').trim();
  if (s === 'Present' || s === 'Absent' || s === 'Late' || s === 'Excused') return s;
  return 'Present';
}

function normalizeVerificationStatus(val?: string): AttendanceVerificationStatus | null {
  const s = String(val || '').trim().toLowerCase();
  if (s === 'verified' || s === 'approved') return 'Verified';
  if (s === 'rejected') return 'Rejected';
  if (s === 'pending') return 'Pending';
  return null;
}

// GET attendance records (Admin & Volunteer; filterable by event_id and date)
export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }

  try {
    const records = await getResilientData<EventAttendanceRecord[]>(ATTENDANCE_FILE, []);
    let list = Array.isArray(records) ? records : [];

    const { searchParams } = new URL(request.url);
    const eventId = searchParams.get('event_id');
    const date = searchParams.get('date');

    if (eventId) {
      list = list.filter((r) => String(r.event_id) === String(eventId));
    }
    if (date) {
      list = list.filter((r) => r.date === date);
    }

    list = list.map((r) => ({
      ...r,
      verification_status: resolveAttendanceVerification(r),
    }));

    list.sort((a, b) => {
      if (a.date !== b.date) return b.date.localeCompare(a.date);
      return (a.member_name || '').localeCompare(b.member_name || '');
    });

    return NextResponse.json(list, {
      headers: { 'Cache-Control': 'no-store, max-age=0' },
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch attendance' },
      { status: 500 }
    );
  }
}

// POST mark / upsert attendance for an event & particular date (Single or Bulk)
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();
    const eventId = Number(body.event_id);
    const date = String(body.date || '').trim();

    if (!eventId || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { success: false, error: 'Valid event_id and date (YYYY-MM-DD) are required.' },
        { status: 400 }
      );
    }

    // Verify event exists and date falls inside [start_date, end_date]
    const events = await getResilientData<FoundationEvent[]>(EVENTS_FILE, []);
    const event = Array.isArray(events)
      ? events.find((e) => Number(e.id) === eventId)
      : undefined;

    if (!event) {
      return NextResponse.json(
        { success: false, error: 'Event not found.' },
        { status: 404 }
      );
    }

    if (!isDateWithinEventRange(date, event.start_date, event.end_date)) {
      return NextResponse.json(
        {
          success: false,
          error: `Selected date (${date}) is outside this event's schedule (${event.start_date} to ${event.end_date}).`,
        },
        { status: 400 }
      );
    }

    const access = await resolveMemberAccess(auth.user);
    const canManageTeamAttendance = access.isAdmin || access.hasPermission('verify_attendance');
    const actorEmail = (auth.user?.email || '').toLowerCase();
    const actorRole = canManageTeamAttendance ? (access.isAdmin ? 'admin' : access.ngoRole) : 'volunteer';
    const rawEntries = Array.isArray(body.entries) ? body.entries : [body];

    // Security: Members without verify_attendance can ONLY mark their own attendance record
    if (!canManageTeamAttendance && rawEntries.length > 1) {
      return NextResponse.json(
        { success: false, error: 'Only Admin or authorized Leadership can bulk-mark attendance for multiple members.' },
        { status: 403 }
      );
    }

    const existingRecords = await getResilientData<EventAttendanceRecord[]>(ATTENDANCE_FILE, []);
    const list = Array.isArray(existingRecords) ? [...existingRecords] : [];
    let maxId = list.reduce((m, item) => Math.max(m, Number(item.id) || 0), 0);
    const nowIso = new Date().toISOString();
    const savedEntries: EventAttendanceRecord[] = [];

    for (const entry of rawEntries) {
      const memberName = canManageTeamAttendance
        ? sanitizeString(entry.member_name || '', 120)
        : sanitizeString(auth.user?.username || entry.member_name || 'Volunteer', 120);
      const memberEmail = canManageTeamAttendance
        ? sanitizeString(entry.member_email || '', 150)
        : actorEmail;
      const memberKey = canManageTeamAttendance
        ? sanitizeString(
            entry.member_key ||
              `${String(entry.member_role || 'member').toLowerCase()}-${memberName.toLowerCase()}`,
            120
          )
        : String(entry.member_key || `vol-${auth.user?.id}`);

      if (!memberName) continue;

      if (!canManageTeamAttendance) {
        const expectedSelfEmail = actorEmail;
        const entryEmail = String(entry.member_email || expectedSelfEmail).toLowerCase();
        const isSelfKey =
          memberKey === `vol-${auth.user?.id}` ||
          entryEmail === expectedSelfEmail;
        if (!isSelfKey) {
          logAuditEvent({
            eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
            severity: 'critical',
            actorEmail: actorEmail || 'volunteer',
            actorRole: 'volunteer',
            ipAddress: getClientIp(request),
            action: `Volunteer attempted to mark attendance for another member (${memberKey})`,
            status: 'BLOCKED',
          });
          return NextResponse.json(
            { success: false, error: 'Members can only mark their own attendance.' },
            { status: 403 }
          );
        }
      }

      const memberRole = sanitizeString(
        entry.member_role || (access.isAdmin ? 'Member' : access.ngoRole || 'Volunteer'),
        60
      );
      const status = normalizeAttendanceStatus(entry.status);
      const checkInTime = sanitizeString(entry.check_in_time || '', 30);
      const remarks = sanitizeString(entry.remarks || '', 300);

      // Admin or verify_attendance leader attendance marks are Verified; standard members start Pending.
      let verificationStatus: AttendanceVerificationStatus = 'Pending';
      let verifiedBy = '';
      let verifiedAt = '';
      let verificationNotes = '';

      if (canManageTeamAttendance && (access.isAdmin || entry.member_key !== `vol-${auth.user?.id}`)) {
        const reqVerify = normalizeVerificationStatus(entry.verification_status);
        verificationStatus = reqVerify || 'Verified';
        verifiedBy = verificationStatus !== 'Pending' ? actorEmail : '';
        verifiedAt = verificationStatus !== 'Pending' ? nowIso : '';
        verificationNotes = sanitizeString(entry.verification_notes || '', 300);
      }

      const existingIdx = list.findIndex(
        (r) =>
          Number(r.event_id) === eventId &&
          r.date === date &&
          r.member_key === memberKey
      );

      if (existingIdx !== -1) {
        list[existingIdx] = {
          ...list[existingIdx],
          member_name: memberName,
          member_role: memberRole,
          member_email: memberEmail || list[existingIdx].member_email,
          member_phone: sanitizeString(entry.member_phone || list[existingIdx].member_phone || '', 40),
          status,
          check_in_time: checkInTime || list[existingIdx].check_in_time || '',
          remarks,
          verification_status: verificationStatus,
          verified_by: verifiedBy,
          verified_at: verifiedAt,
          verification_notes: verificationNotes,
          marked_by_email: actorEmail,
          marked_by_role: actorRole,
          marked_at: nowIso,
        };
        savedEntries.push(list[existingIdx]);
      } else {
        maxId += 1;
        const created: EventAttendanceRecord = {
          id: maxId,
          event_id: eventId,
          date,
          member_key: memberKey,
          member_name: memberName,
          member_role: memberRole,
          member_email: memberEmail,
          member_phone: sanitizeString(entry.member_phone || '', 40),
          status,
          check_in_time: checkInTime,
          remarks,
          verification_status: verificationStatus,
          verified_by: verifiedBy,
          verified_at: verifiedAt,
          verification_notes: verificationNotes,
          marked_by_email: actorEmail,
          marked_by_role: actorRole,
          marked_at: nowIso,
        };
        list.unshift(created);
        savedEntries.push(created);
      }
    }

    await saveResilientFallback(ATTENDANCE_FILE, list);

    logAuditEvent({
      eventType: access.isAdmin ? 'ADMIN_OPERATION' : 'VOLUNTEER_UPDATE',
      severity: 'info',
      actorEmail: actorEmail || actorRole,
      actorRole,
      ipAddress: getClientIp(request),
      action: `Marked attendance for event #${eventId} (${event.title}) on ${date} — ${savedEntries.length} record(s)`,
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      records: savedEntries,
      record: savedEntries[0] || null,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to save attendance' },
      { status: 500 }
    );
  }
}

// PATCH: Admin or Leadership ('verify_attendance') Attendance Verification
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
      { success: false, error: 'Only Admin or authorized Leadership can verify attendance records' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const targetStatus = normalizeVerificationStatus(body?.verification_status);
    if (!targetStatus) {
      return NextResponse.json(
        { success: false, error: 'Valid verification_status (Verified, Pending, or Rejected) is required.' },
        { status: 400 }
      );
    }

    const adminEmail = auth.user?.email || 'admin';
    const nowIso = new Date().toISOString();
    const notes =
      body?.verification_notes !== undefined
        ? sanitizeString(body.verification_notes || '', 300)
        : undefined;

    const existingRecords = await getResilientData<EventAttendanceRecord[]>(ATTENDANCE_FILE, []);
    const list = Array.isArray(existingRecords) ? [...existingRecords] : [];

    const idSet = new Set<string>(
      Array.isArray(body?.ids)
        ? body.ids.map((x: any) => String(x))
        : body?.id !== undefined && body?.id !== null && body?.id !== ''
        ? [String(body.id)]
        : []
    );
    const bulkEventId = body?.event_id ? Number(body.event_id) : null;
    const bulkDate = body?.date ? String(body.date).trim() : null;
    const onlyPending = body?.only_pending !== false;

    if (idSet.size === 0 && !bulkEventId) {
      return NextResponse.json(
        { success: false, error: 'Provide attendance id(s) or event_id to verify.' },
        { status: 400 }
      );
    }

    let updatedCount = 0;
    const updatedRecords: EventAttendanceRecord[] = [];

    const nextList = list.map((rec) => {
      let matches = false;
      if (idSet.size > 0) {
        matches = idSet.has(String(rec.id));
      } else if (bulkEventId) {
        const sameEvent = Number(rec.event_id) === bulkEventId;
        const sameDate = !bulkDate || rec.date === bulkDate;
        const currentVer = resolveAttendanceVerification(rec);
        matches = sameEvent && sameDate && (!onlyPending || currentVer === 'Pending');
      }

      if (!matches) return rec;

      updatedCount += 1;
      const updated: EventAttendanceRecord = {
        ...rec,
        verification_status: targetStatus,
        verified_by: targetStatus !== 'Pending' ? adminEmail : '',
        verified_at: targetStatus !== 'Pending' ? nowIso : '',
        verification_notes: notes !== undefined ? notes : rec.verification_notes || '',
      };
      updatedRecords.push(updated);
      return updated;
    });

    await saveResilientFallback(ATTENDANCE_FILE, nextList);

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: adminEmail,
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Admin set verification_status=${targetStatus} on ${updatedCount} attendance record(s)`,
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      updatedCount,
      record: updatedRecords[0] || null,
      records: updatedRecords,
    });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to verify attendance' },
      { status: 500 }
    );
  }
}

// DELETE single attendance record (Admin Only)
export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Admin access required' },
      { status: auth.status }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = searchParams.get('id');
    if (!id) {
      return NextResponse.json({ success: false, error: 'Attendance record ID missing' }, { status: 400 });
    }

    const existingRecords = await getResilientData<EventAttendanceRecord[]>(ATTENDANCE_FILE, []);
    const list = Array.isArray(existingRecords) ? existingRecords : [];
    const filtered = list.filter((r) => String(r.id) !== String(id));
    await saveResilientFallback(ATTENDANCE_FILE, filtered);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to delete attendance record' },
      { status: 500 }
    );
  }
}
