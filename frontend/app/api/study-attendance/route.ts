import { NextResponse } from 'next/server';
import fs from 'fs';
import { getFallbackPath, getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { resolveMemberAccess } from '@/lib/ngo-roles-server';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import { sanitizeString } from '@/lib/sanitize';
import {
  StudyAttendanceRecord,
  StudyAttendanceVerificationStatus,
  normalizeClassMode,
  normalizeStudyStatus,
} from '@/lib/study-attendance';

export const dynamic = 'force-dynamic';

const STUDY_ATTENDANCE_FILE = 'study_class_attendance.json';

function syncLocalStudyAttendance(records: StudyAttendanceRecord[]) {
  try {
    const filePath = getFallbackPath(STUDY_ATTENDANCE_FILE);
    fs.writeFileSync(filePath, JSON.stringify(records, null, 2), 'utf-8');
  } catch {}
}

function resolveStudyVerification(rec?: Partial<StudyAttendanceRecord> | null): StudyAttendanceVerificationStatus {
  if (!rec) return 'Pending';
  const raw = String(rec.verification_status || '').trim().toLowerCase();
  if (raw === 'verified' || raw === 'approved') return 'Verified';
  if (raw === 'rejected') return 'Rejected';
  if (raw === 'pending') return 'Pending';
  return String(rec.marked_by_role || '').toLowerCase() === 'admin' ? 'Verified' : 'Pending';
}

// GET study kit class attendance records (Authenticated NGO members & Admins)
export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required to view class attendance.' },
      { status: auth.status }
    );
  }

  try {
    const { searchParams } = new URL(request.url);
    const dateFilter = searchParams.get('date');
    const monthFilter = searchParams.get('month');
    const modeFilter = searchParams.get('mode');
    const beneficiaryIdFilter = searchParams.get('beneficiary_id');
    const eventIdFilter = searchParams.get('event_id');

    const raw = await getResilientData<StudyAttendanceRecord[]>(STUDY_ATTENDANCE_FILE, []);
    let list = Array.isArray(raw) ? [...raw] : [];

    if (dateFilter) {
      list = list.filter((r) => r.date === dateFilter);
    }
    if (monthFilter) {
      list = list.filter((r) => String(r.date || '').startsWith(monthFilter));
    }
    if (modeFilter && modeFilter !== 'ALL') {
      const normalizedMode = normalizeClassMode(modeFilter);
      list = list.filter((r) => normalizeClassMode(r.mode) === normalizedMode);
    }
    if (beneficiaryIdFilter) {
      list = list.filter((r) => String(r.beneficiary_id) === String(beneficiaryIdFilter));
    }
    if (eventIdFilter) {
      list = list.filter((r) => String(r.event_id ?? '') === String(eventIdFilter));
    }

    list.sort((a, b) => {
      const dateCmp = String(b.date || '').localeCompare(String(a.date || ''));
      if (dateCmp !== 0) return dateCmp;
      return (Number(b.id) || 0) - (Number(a.id) || 0);
    });

    return NextResponse.json(list, {
      headers: {
        'Cache-Control': 'no-store, max-age=0, must-revalidate',
      },
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// POST mark / update Study Kit class attendance (Online or Offline; single or bulk entries)
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required.' },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();
    const date = sanitizeString(body.date || '', 20);
    if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return NextResponse.json(
        { success: false, error: 'Valid attendance date (YYYY-MM-DD) is required.' },
        { status: 400 }
      );
    }

    const access = await resolveMemberAccess(auth.user);
    const canMarkClass =
      access.isAdmin ||
      access.hasPermission('manage_beneficiaries') ||
      access.hasPermission('verify_beneficiaries') ||
      access.hasPermission('verify_attendance') ||
      access.hasPermission('manage_events');

    if (!canMarkClass) {
      return NextResponse.json(
        { success: false, error: 'You do not have permission to mark Study Kit class attendance.' },
        { status: 403 }
      );
    }

    const canAutoVerify =
      access.isAdmin ||
      access.hasPermission('verify_attendance') ||
      access.hasPermission('verify_beneficiaries');

    const defaultMode = normalizeClassMode(body.mode);
    const defaultTopic = sanitizeString(body.class_topic || '', 160);
    const defaultBatch = sanitizeString(body.batch_name || '', 100);
    const defaultEventId =
      body.event_id !== undefined && body.event_id !== null && body.event_id !== ''
        ? Number(body.event_id)
        : null;
    const defaultEventTitle = sanitizeString(body.event_title || '', 160);
    const defaultEventDayLabel = sanitizeString(body.event_day_label || '', 40);
    const rawEntries = Array.isArray(body.entries) ? body.entries : [body];

    if (rawEntries.length === 0) {
      return NextResponse.json({ success: false, error: 'No attendance entries provided.' }, { status: 400 });
    }

    const existingRecords = await getResilientData<StudyAttendanceRecord[]>(STUDY_ATTENDANCE_FILE, []);
    const list = Array.isArray(existingRecords) ? [...existingRecords] : [];
    let maxId = list.reduce((m, item) => Math.max(m, Number(item.id) || 0), 0);
    const nowIso = new Date().toISOString();
    const actorEmail = (auth.user?.email || '').toLowerCase();
    const actorName = sanitizeString(auth.user?.username || auth.user?.email || (access.isAdmin ? 'Admin' : 'Volunteer'), 120);
    const actorRole = access.isAdmin ? 'admin' : access.ngoRole || 'Volunteer';

    const savedEntries: StudyAttendanceRecord[] = [];

    for (const entry of rawEntries) {
      const beneficiaryId = entry?.beneficiary_id;
      const studentName = sanitizeString(entry?.student_name || '', 150);
      if (beneficiaryId === undefined || beneficiaryId === null || beneficiaryId === '' || !studentName) {
        continue;
      }

      const mode = entry?.mode ? normalizeClassMode(entry.mode) : defaultMode;
      const entryEventIdRaw = entry?.event_id !== undefined ? entry.event_id : defaultEventId;
      const entryEventId =
        entryEventIdRaw !== undefined && entryEventIdRaw !== null && entryEventIdRaw !== '' && !isNaN(Number(entryEventIdRaw))
          ? Number(entryEventIdRaw)
          : null;
      const entryEventTitle = sanitizeString(entry?.event_title ?? defaultEventTitle, 160);
      const entryEventDayLabel = sanitizeString(entry?.event_day_label ?? defaultEventDayLabel, 40);
      const classTopic = sanitizeString(entry?.class_topic ?? defaultTopic, 160);
      const batchName = sanitizeString(entry?.batch_name ?? defaultBatch, 100);
      const status = normalizeStudyStatus(entry?.status);
      const remarks = sanitizeString(entry?.remarks || '', 300);

      let verificationStatus: StudyAttendanceVerificationStatus = canAutoVerify ? 'Verified' : 'Pending';
      if (canAutoVerify && entry?.verification_status) {
        const reqVer = String(entry.verification_status).trim().toLowerCase();
        if (reqVer === 'rejected') verificationStatus = 'Rejected';
        else if (reqVer === 'pending') verificationStatus = 'Pending';
        else verificationStatus = 'Verified';
      }

      const verifiedBy = verificationStatus !== 'Pending' ? actorEmail : '';
      const verifiedAt = verificationStatus !== 'Pending' ? nowIso : '';

      const existingIdx = list.findIndex(
        (r) =>
          r.date === date &&
          normalizeClassMode(r.mode) === mode &&
          String(r.beneficiary_id) === String(beneficiaryId) &&
          String(r.event_id ?? '') === String(entryEventId ?? '')
      );

      if (existingIdx !== -1) {
        list[existingIdx] = {
          ...list[existingIdx],
          mode,
          event_id: entryEventId,
          event_title: entryEventTitle || list[existingIdx].event_title || '',
          event_day_label: entryEventDayLabel || list[existingIdx].event_day_label || '',
          class_topic: classTopic || list[existingIdx].class_topic || '',
          batch_name: batchName || list[existingIdx].batch_name || '',
          student_name: studentName,
          guardian_name: sanitizeString(entry?.guardian_name ?? list[existingIdx].guardian_name ?? '', 150),
          phone: sanitizeString(entry?.phone ?? list[existingIdx].phone ?? '', 40),
          cause_title: sanitizeString(entry?.cause_title ?? list[existingIdx].cause_title ?? '', 160),
          status,
          remarks,
          verification_status: verificationStatus,
          verified_by: verifiedBy,
          verified_at: verifiedAt,
          marked_by_email: actorEmail,
          marked_by_name: actorName,
          marked_by_role: actorRole,
          marked_at: nowIso,
        };
        savedEntries.push(list[existingIdx]);
      } else {
        maxId += 1;
        const created: StudyAttendanceRecord = {
          id: maxId,
          date,
          mode,
          event_id: entryEventId,
          event_title: entryEventTitle,
          event_day_label: entryEventDayLabel,
          class_topic: classTopic,
          batch_name: batchName,
          beneficiary_id: beneficiaryId,
          student_name: studentName,
          guardian_name: sanitizeString(entry?.guardian_name || '', 150),
          phone: sanitizeString(entry?.phone || '', 40),
          cause_title: sanitizeString(entry?.cause_title || 'Study Kit / Education', 160),
          status,
          remarks,
          verification_status: verificationStatus,
          verified_by: verifiedBy,
          verified_at: verifiedAt,
          marked_by_email: actorEmail,
          marked_by_name: actorName,
          marked_by_role: actorRole,
          marked_at: nowIso,
        };
        list.unshift(created);
        savedEntries.push(created);
      }
    }

    await saveResilientFallback(STUDY_ATTENDANCE_FILE, list);
    syncLocalStudyAttendance(list);

    logAuditEvent({
      eventType: 'VOLUNTEER_UPDATE',
      severity: 'info',
      actorEmail: actorEmail || 'member',
      actorRole,
      ipAddress: getClientIp(request),
      action: `Marked ${defaultMode} Study Kit class attendance on ${date} (${savedEntries.length} students)`,
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      count: savedEntries.length,
      entries: savedEntries,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// PUT verify or update an individual Study Kit class attendance record (Admin or verify_attendance leadership)
export async function PUT(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }

  try {
    const access = await resolveMemberAccess(auth.user);
    if (!access.isAdmin && !access.hasPermission('verify_attendance') && !access.hasPermission('verify_beneficiaries')) {
      return NextResponse.json(
        { success: false, error: 'Verification privileges required.' },
        { status: 403 }
      );
    }

    const body = await request.json();
    const id = Number(body.id);
    if (!id) {
      return NextResponse.json({ success: false, error: 'Attendance record ID is required.' }, { status: 400 });
    }

    const list = await getResilientData<StudyAttendanceRecord[]>(STUDY_ATTENDANCE_FILE, []);
    const records = Array.isArray(list) ? [...list] : [];
    const idx = records.findIndex((r) => Number(r.id) === id);
    if (idx === -1) {
      return NextResponse.json({ success: false, error: 'Attendance record not found.' }, { status: 404 });
    }

    const current = records[idx];
    const reqVer = String(body.verification_status || '').trim().toLowerCase();
    const verificationStatus: StudyAttendanceVerificationStatus =
      reqVer === 'rejected'
        ? 'Rejected'
        : reqVer === 'pending'
        ? 'Pending'
        : reqVer === 'verified'
        ? 'Verified'
        : resolveStudyVerification(current);

    const nowIso = new Date().toISOString();
    records[idx] = {
      ...current,
      status: body.status !== undefined ? normalizeStudyStatus(body.status) : current.status,
      mode: body.mode !== undefined ? normalizeClassMode(body.mode) : current.mode,
      remarks: body.remarks !== undefined ? sanitizeString(body.remarks, 300) : current.remarks,
      verification_status: verificationStatus,
      verified_by: verificationStatus !== 'Pending' ? (auth.user?.email || 'admin') : '',
      verified_at: verificationStatus !== 'Pending' ? nowIso : '',
    };

    await saveResilientFallback(STUDY_ATTENDANCE_FILE, records);
    syncLocalStudyAttendance(records);

    return NextResponse.json({ success: true, record: records[idx] });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

// DELETE attendance record (Admin or verify_attendance/manage_beneficiaries)
export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }

  try {
    const access = await resolveMemberAccess(auth.user);
    if (!access.isAdmin && !access.hasPermission('verify_attendance') && !access.hasPermission('manage_beneficiaries')) {
      return NextResponse.json({ success: false, error: 'Forbidden' }, { status: 403 });
    }

    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get('id'));
    if (!id) {
      return NextResponse.json({ success: false, error: 'Record ID missing' }, { status: 400 });
    }

    const list = await getResilientData<StudyAttendanceRecord[]>(STUDY_ATTENDANCE_FILE, []);
    const updated = (Array.isArray(list) ? list : []).filter((r) => Number(r.id) !== id);

    await saveResilientFallback(STUDY_ATTENDANCE_FILE, updated);
    syncLocalStudyAttendance(updated);

    return NextResponse.json({ success: true });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
