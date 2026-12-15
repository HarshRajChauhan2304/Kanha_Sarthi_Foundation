import { NextResponse } from 'next/server';
import fs from 'fs';
import { supabaseAdmin } from '@/lib/supabase';
import { getFallbackPath, getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import { sanitizeString } from '@/lib/sanitize';
import {
  MonthlyScheduleRecord,
  buildMonthlyDonorWhatsAppUrl,
  formatOrdinalDay,
  getIstTodayStr,
  getMonthlyCycleInfo,
  isMonthlyDonationRecord,
  normalizeStartDateFromDonation,
  parseTimeMetaSafe,
} from '@/lib/monthly-subscriptions';

export const dynamic = 'force-dynamic';

const SCHEDULES_FILE = 'monthly_schedules.json';

function syncLocalSchedules(list: MonthlyScheduleRecord[]) {
  try {
    const p = getFallbackPath(SCHEDULES_FILE);
    fs.writeFileSync(p, JSON.stringify(list, null, 2), 'utf-8');
  } catch {}
}

async function loadAllDonationsMerged(): Promise<any[]> {
  let dbRows: any[] = [];
  try {
    const { data, error } = await supabaseAdmin
      .from('donations')
      .select('*')
      .order('id', { ascending: false });
    if (!error && Array.isArray(data)) dbRows = data;
  } catch {}

  const resRows = await getResilientData<any[]>('donations.json', []);
  const byId = new Map<string, any>();

  for (const row of Array.isArray(resRows) ? resRows : []) {
    if (row && row.id !== undefined) byId.set(String(row.id), row);
  }
  for (const row of dbRows) {
    if (row && row.id !== undefined) {
      const prev = byId.get(String(row.id)) || {};
      byId.set(String(row.id), { ...prev, ...row });
    }
  }

  return Array.from(byId.values());
}

async function buildEnrichedSchedules(siteUrl: string) {
  const [donations, storedRaw] = await Promise.all([
    loadAllDonationsMerged(),
    getResilientData<MonthlyScheduleRecord[]>(SCHEDULES_FILE, []),
  ]);

  const storedList: MonthlyScheduleRecord[] = Array.isArray(storedRaw) ? storedRaw : [];
  const storedByDonationId = new Map<string, MonthlyScheduleRecord>();
  const storedByScheduleId = new Map<string, MonthlyScheduleRecord>();

  for (const s of storedList) {
    if (!s) continue;
    storedByScheduleId.set(String(s.id), s);
    if (s.donation_id !== undefined && s.donation_id !== null && s.donation_id !== '') {
      storedByDonationId.set(String(s.donation_id), s);
    }
  }

  const todayIst = getIstTodayStr();
  const seenScheduleIds = new Set<string>();
  const enriched: any[] = [];

  for (const d of donations) {
    if (!isMonthlyDonationRecord(d)) continue;
    // Skip unpaid aborted Cashfree orders when explicitly marked PENDING with no UTR, unless it's QR pending or SUCCESS
    const payStatus = String(d.payment_status || '').toUpperCase();
    if (payStatus === 'FAILED' || payStatus === 'CANCELLED') continue;

    const existing = storedByDonationId.get(String(d.id)) || storedByScheduleId.get(`don-${d.id}`);
    const schedId = existing?.id || `don-${d.id}`;
    seenScheduleIds.add(String(schedId));

    const meta = parseTimeMetaSafe(d.time);
    const derivedStart = normalizeStartDateFromDonation(d);
    const startDate = existing?.start_date || derivedStart;
    const renewalDayMeta = existing?.renewal_day || Number(meta?.monthly_schedule?.renewalDay) || null;
    const cycle = getMonthlyCycleInfo(startDate, renewalDayMeta);

    const donorName = existing?.donor_name || d.name || 'Valued Supporter';
    const donorEmail = (existing?.donor_email || d.email || d.marketing_email || meta?.marketing?.marketingEmail || '')
      .trim()
      .toLowerCase();
    const donorPhone = existing?.donor_phone || d.phone || d.marketing_phone || meta?.marketing?.marketingPhone || '';
    const amount = existing?.amount || d.amount || '₹500';
    const cause = existing?.cause || d.donation_for || 'Monthly Giving Subscription';

    const waLink = buildMonthlyDonorWhatsAppUrl({
      donorName,
      donorPhone,
      amount,
      cause,
      renewalDay: cycle.renewalDay,
      nextDueDate: cycle.nextDueDate,
      siteUrl,
    });

    enriched.push({
      id: schedId,
      donation_id: d.id,
      receipt_id: d.receipt_id || '',
      payment_status: d.payment_status || 'SUCCESS',
      donor_name: donorName,
      donor_email: donorEmail,
      donor_phone: donorPhone,
      amount,
      cause,
      start_date: cycle.startDate,
      renewal_day: cycle.renewalDay,
      renewal_day_label: formatOrdinalDay(cycle.renewalDay),
      next_due_date: cycle.nextDueDate,
      is_due_today: cycle.isDueToday,
      days_until_due: cycle.daysUntilDue,
      assigned_volunteer_id: existing?.assigned_volunteer_id ?? null,
      assigned_volunteer_name: existing?.assigned_volunteer_name || '',
      assigned_volunteer_email: existing?.assigned_volunteer_email || '',
      assigned_task_id: existing?.assigned_task_id ?? null,
      assigned_at: existing?.assigned_at || '',
      last_notified_date: existing?.last_notified_date || '',
      last_notified_at: existing?.last_notified_at || '',
      last_notified_by: existing?.last_notified_by || '',
      notified_today: existing?.last_notified_date === todayIst,
      waLink,
      created_at: d.created_at || existing?.created_at || '',
    });
  }

  // Also include any manually stored schedule records without a matched donation row
  for (const s of storedList) {
    if (!s || seenScheduleIds.has(String(s.id))) continue;
    const cycle = getMonthlyCycleInfo(s.start_date, s.renewal_day);
    const waLink = buildMonthlyDonorWhatsAppUrl({
      donorName: s.donor_name,
      donorPhone: s.donor_phone,
      amount: s.amount,
      cause: s.cause,
      renewalDay: cycle.renewalDay,
      nextDueDate: cycle.nextDueDate,
      siteUrl,
    });

    enriched.push({
      ...s,
      start_date: cycle.startDate,
      renewal_day: cycle.renewalDay,
      renewal_day_label: formatOrdinalDay(cycle.renewalDay),
      next_due_date: cycle.nextDueDate,
      is_due_today: cycle.isDueToday,
      days_until_due: cycle.daysUntilDue,
      notified_today: s.last_notified_date === todayIst,
      waLink,
    });
  }

  // Sort: due today first, then closest next_due_date
  enriched.sort((a, b) => {
    if (a.is_due_today !== b.is_due_today) return a.is_due_today ? -1 : 1;
    if (a.days_until_due !== b.days_until_due) return a.days_until_due - b.days_until_due;
    return String(b.start_date || '').localeCompare(String(a.start_date || ''));
  });

  return enriched;
}

export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer', 'user']);
  if (!auth.authorized || !auth.user) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required.' },
      { status: auth.status }
    );
  }

  try {
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://kanha-foundation.org';
    const allSchedules = await buildEnrichedSchedules(siteUrl);
    const role = auth.user.role;
    const callerEmail = String(auth.user.email || '').trim().toLowerCase();
    const callerId = String(auth.user.id || '');

    if (role === 'admin') {
      return NextResponse.json(
        { success: true, schedules: allSchedules, todayIst: getIstTodayStr() },
        { headers: { 'Cache-Control': 'no-store, max-age=0, must-revalidate' } }
      );
    }

    if (role === 'volunteer') {
      const volunteerSchedules = allSchedules
        .filter((s) => {
          const isAssigned =
            (s.assigned_volunteer_id !== null &&
              s.assigned_volunteer_id !== undefined &&
              String(s.assigned_volunteer_id) === callerId) ||
            Boolean(
              callerEmail &&
                s.assigned_volunteer_email &&
                String(s.assigned_volunteer_email).trim().toLowerCase() === callerEmail
            );
          const isOwn = Boolean(callerEmail && s.donor_email === callerEmail);
          return isAssigned || isOwn;
        })
        .map((s) => ({
          ...s,
          is_assigned_task:
            String(s.assigned_volunteer_id ?? '') === callerId ||
            (Boolean(callerEmail) && String(s.assigned_volunteer_email || '').trim().toLowerCase() === callerEmail),
          is_own_subscription: Boolean(callerEmail && s.donor_email === callerEmail),
        }));

      return NextResponse.json(
        { success: true, schedules: volunteerSchedules, todayIst: getIstTodayStr() },
        { headers: { 'Cache-Control': 'no-store, max-age=0, must-revalidate' } }
      );
    }

    // Standard donor user: ONLY their own monthly donation schedules
    const userSchedules = allSchedules
      .filter((s) => Boolean(callerEmail && s.donor_email === callerEmail))
      .map((s) => ({
        ...s,
        is_own_subscription: true,
      }));

    return NextResponse.json(
      { success: true, schedules: userSchedules, todayIst: getIstTodayStr() },
      { headers: { 'Cache-Control': 'no-store, max-age=0, must-revalidate' } }
    );
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized || !auth.user) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }

  try {
    const body = await request.json();
    const action = sanitizeString(body.action || '', 40);
    const isAdmin = auth.user.role === 'admin';
    const callerEmail = String(auth.user.email || '').trim().toLowerCase();
    const callerId = String(auth.user.id || '');
    const todayIst = getIstTodayStr();
    const nowIso = new Date().toISOString();

    const storedRaw = await getResilientData<MonthlyScheduleRecord[]>(SCHEDULES_FILE, []);
    const list: MonthlyScheduleRecord[] = Array.isArray(storedRaw) ? [...storedRaw] : [];

    const scheduleId = sanitizeString(body.id || (body.donation_id ? `don-${body.donation_id}` : ''), 80);
    if (!scheduleId) {
      return NextResponse.json({ success: false, error: 'Monthly schedule ID is required.' }, { status: 400 });
    }

    const idx = list.findIndex(
      (s) =>
        String(s.id) === scheduleId ||
        (body.donation_id !== undefined && String(s.donation_id) === String(body.donation_id))
    );

    const baseRecord: MonthlyScheduleRecord =
      idx !== -1
        ? { ...list[idx] }
        : {
            id: scheduleId,
            donation_id: body.donation_id,
            donor_name: sanitizeString(body.donor_name || 'Supporter', 140),
            donor_email: sanitizeString(body.donor_email || '', 150).toLowerCase(),
            donor_phone: sanitizeString(body.donor_phone || '', 40),
            amount: sanitizeString(body.amount || '₹500', 40),
            cause: sanitizeString(body.cause || 'Monthly Giving Subscription', 160),
            start_date:
              body.start_date && /^\d{4}-\d{2}-\d{2}$/.test(String(body.start_date).slice(0, 10))
                ? String(body.start_date).slice(0, 10)
                : todayIst,
            renewal_day:
              Number(body.renewal_day) ||
              parseInt(String(body.start_date || todayIst).slice(8, 10), 10) ||
              1,
            created_at: nowIso,
          };

    if (action === 'assign_volunteer') {
      if (!isAdmin) {
        return NextResponse.json(
          { success: false, error: 'Only Admin can assign volunteers for monthly reminders.' },
          { status: 403 }
        );
      }

      const volId = body.volunteer_id ? Number(body.volunteer_id) : null;
      const volName = sanitizeString(body.volunteer_name || '', 140);
      const volEmail = sanitizeString(body.volunteer_email || '', 150).toLowerCase();

      if (!volId) {
        baseRecord.assigned_volunteer_id = null;
        baseRecord.assigned_volunteer_name = '';
        baseRecord.assigned_volunteer_email = '';
        baseRecord.assigned_at = '';
      } else {
        const cycle = getMonthlyCycleInfo(baseRecord.start_date, baseRecord.renewal_day);
        baseRecord.assigned_volunteer_id = volId;
        baseRecord.assigned_volunteer_name = volName;
        baseRecord.assigned_volunteer_email = volEmail;
        baseRecord.assigned_at = nowIso;

        // Also create/update a corresponding Volunteer Task so it shows in Tasks too
        const meta = {
          is_monthly_reminder: true,
          monthly_schedule_id: scheduleId,
          donor_name: baseRecord.donor_name,
          donor_email: baseRecord.donor_email,
          donor_phone: baseRecord.donor_phone,
          donation_id: baseRecord.donation_id,
          cause: baseRecord.cause,
          donation_amount: baseRecord.amount,
          renewal_day: cycle.renewalDay,
          start_date: cycle.startDate,
          next_due_date: cycle.nextDueDate,
        };
        const baseDesc = `Send WhatsApp Monthly Donation reminder to ${baseRecord.donor_name} (${baseRecord.donor_phone || baseRecord.donor_email}) on every ${formatOrdinalDay(cycle.renewalDay)} of the month for ${baseRecord.amount}.`;
        const fullDesc = `${baseDesc}\n__META__:${JSON.stringify(meta)}`;

        let taskId: any = baseRecord.assigned_task_id || null;
        if (taskId && !isNaN(Number(taskId)) && Number(taskId) <= 2147483647) {
          try {
            await supabaseAdmin
              .from('volunteer_tasks')
              .update({
                volunteer_id: volId,
                task_title: `WhatsApp Monthly Reminder: ${baseRecord.donor_name}`,
                task_description: fullDesc,
                task_date: cycle.nextDueDate,
                task_time: '09:00 AM',
              })
              .eq('id', Number(taskId));
          } catch {}
        } else {
          try {
            const { data: insertedTask } = await supabaseAdmin
              .from('volunteer_tasks')
              .insert([
                {
                  volunteer_id: volId,
                  task_title: `WhatsApp Monthly Reminder: ${baseRecord.donor_name}`,
                  task_description: fullDesc,
                  task_date: cycle.nextDueDate,
                  task_time: '09:00 AM',
                  status: 'Pending',
                  assigned_money: 0,
                  money_received: 0,
                  money_spent: 0,
                },
              ])
              .select()
              .single();
            if (insertedTask?.id) taskId = insertedTask.id;
          } catch {}
          if (!taskId) taskId = Date.now();
          try {
            const currentTasks = await getResilientData<any[]>('volunteer_tasks.json', []);
            const taskEntry = {
              id: taskId,
              volunteer_id: volId,
              task_title: `WhatsApp Monthly Reminder: ${baseRecord.donor_name}`,
              task_description: baseDesc,
              task_date: cycle.nextDueDate,
              task_time: '09:00 AM',
              status: 'Pending',
              assigned_money: 0,
              ...meta,
              created_at: nowIso,
            };
            const nextTasks = [
              taskEntry,
              ...(Array.isArray(currentTasks) ? currentTasks : []).filter(
                (t: any) => String(t.id) !== String(taskId)
              ),
            ];
            await saveResilientFallback('volunteer_tasks.json', nextTasks);
          } catch {}
        }
        baseRecord.assigned_task_id = taskId;
      }

      baseRecord.updated_at = nowIso;
      if (idx !== -1) list[idx] = baseRecord;
      else list.unshift(baseRecord);
      await saveResilientFallback(SCHEDULES_FILE, list);
      syncLocalSchedules(list);

      logAuditEvent({
        eventType: 'VOLUNTEER_UPDATE',
        severity: 'info',
        actorEmail: callerEmail || 'admin',
        actorRole: 'admin',
        ipAddress: getClientIp(request),
        action: volId
          ? `Assigned WhatsApp Monthly Donation reminder for ${baseRecord.donor_name} to volunteer #${volId}`
          : `Unassigned volunteer from monthly schedule ${scheduleId}`,
        status: 'SUCCESS',
      });

      return NextResponse.json({ success: true, schedule: baseRecord });
    }

    if (action === 'update_date') {
      if (!isAdmin) {
        return NextResponse.json({ success: false, error: 'Admin access required.' }, { status: 403 });
      }
      const nextStartDate = sanitizeString(body.start_date || '', 20).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(nextStartDate)) {
        return NextResponse.json({ success: false, error: 'Valid YYYY-MM-DD start date required.' }, { status: 400 });
      }
      baseRecord.start_date = nextStartDate;
      baseRecord.renewal_day = parseInt(nextStartDate.split('-')[2], 10) || baseRecord.renewal_day;
      baseRecord.updated_at = nowIso;

      if (idx !== -1) list[idx] = baseRecord;
      else list.unshift(baseRecord);
      await saveResilientFallback(SCHEDULES_FILE, list);
      syncLocalSchedules(list);

      return NextResponse.json({ success: true, schedule: baseRecord });
    }

    if (action === 'mark_notified') {
      const isAssignedVolunteer =
        String(baseRecord.assigned_volunteer_id ?? '') === callerId ||
        (Boolean(callerEmail) && String(baseRecord.assigned_volunteer_email || '').toLowerCase() === callerEmail);

      if (!isAdmin && !isAssignedVolunteer) {
        return NextResponse.json(
          { success: false, error: 'Only Admin or the assigned Volunteer may mark this reminder notified.' },
          { status: 403 }
        );
      }

      baseRecord.last_notified_date = todayIst;
      baseRecord.last_notified_at = nowIso;
      baseRecord.last_notified_by = auth.user.username || callerEmail || (isAdmin ? 'Admin' : 'Volunteer');
      baseRecord.updated_at = nowIso;

      if (idx !== -1) list[idx] = baseRecord;
      else list.unshift(baseRecord);
      await saveResilientFallback(SCHEDULES_FILE, list);
      syncLocalSchedules(list);

      return NextResponse.json({ success: true, schedule: baseRecord, notifiedDate: todayIst });
    }

    return NextResponse.json({ success: false, error: 'Unsupported action.' }, { status: 400 });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
