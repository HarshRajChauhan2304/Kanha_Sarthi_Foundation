export interface MonthlyScheduleRecord {
  id: string;
  donation_id?: number | string;
  donor_name: string;
  donor_email: string;
  donor_phone: string;
  amount: string;
  cause: string;
  start_date: string; // YYYY-MM-DD selected by user/admin
  renewal_day: number; // 1..31
  duration_months?: number;
  assigned_volunteer_id?: number | null;
  assigned_volunteer_name?: string;
  assigned_volunteer_email?: string;
  assigned_task_id?: number | string | null;
  assigned_at?: string;
  last_notified_date?: string; // YYYY-MM-DD (IST)
  last_notified_at?: string;
  last_notified_by?: string;
  status?: 'Active' | 'Paused' | 'Completed';
  created_at?: string;
  updated_at?: string;
}

export interface MonthlyCycleInfo {
  startDate: string;
  renewalDay: number;
  todayIst: string;
  nextDueDate: string;
  isDueToday: boolean;
  daysUntilDue: number;
}

export function getIstTodayStr(now: Date = new Date()): string {
  return now.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
}

export function parseTimeMetaSafe(timeStr?: string): any {
  if (!timeStr || typeof timeStr !== 'string' || !timeStr.includes('|')) return null;
  try {
    return JSON.parse(timeStr.split('|')[1]);
  } catch {
    return null;
  }
}

export function isMonthlyDonationRecord(d: any): boolean {
  if (!d) return false;
  const meta = parseTimeMetaSafe(d.time);
  if (meta?.monthly_schedule?.startDate || meta?.monthly_schedule?.renewalDay) {
    return true;
  }
  const title = `${d.donation_for || ''} ${d.title || ''}`.toLowerCase();
  return (
    title.includes('monthly') ||
    title.includes('recurring') ||
    title.includes('subscription')
  );
}

function daysInMonth(year: number, monthIndex0: number): number {
  return new Date(Date.UTC(year, monthIndex0 + 1, 0)).getUTCDate();
}

function makeClampedYmd(year: number, monthIndex0: number, desiredDay: number): string {
  const clampedDay = Math.min(desiredDay, daysInMonth(year, monthIndex0));
  return `${year}-${String(monthIndex0 + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

export function formatOrdinalDay(day: number): string {
  const mod100 = day % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`;
  switch (day % 10) {
    case 1:
      return `${day}st`;
    case 2:
      return `${day}nd`;
    case 3:
      return `${day}rd`;
    default:
      return `${day}th`;
  }
}

export function formatDisplayDate(ymd?: string): string {
  if (!ymd) return '-';
  const parsed = new Date(`${ymd.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return ymd;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function normalizeStartDateFromDonation(d: any): string {
  const meta = parseTimeMetaSafe(d?.time);
  const metaDate = String(meta?.monthly_schedule?.startDate || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(metaDate)) return metaDate;

  const delDate = String(d?.delivery_date || '').trim().slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(delDate)) return delDate;

  if (d?.created_at) {
    const dt = new Date(d.created_at);
    if (!Number.isNaN(dt.getTime())) {
      return dt.toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
    }
  }

  return getIstTodayStr();
}

export function getMonthlyCycleInfo(
  startDateInput?: string,
  renewalDayOverride?: number | null,
  now: Date = new Date()
): MonthlyCycleInfo {
  const todayIst = getIstTodayStr(now);
  const startDate =
    startDateInput && /^\d{4}-\d{2}-\d{2}$/.test(startDateInput.slice(0, 10))
      ? startDateInput.slice(0, 10)
      : todayIst;

  const startDayFromStr = parseInt(startDate.split('-')[2], 10) || 1;
  const renewalDay =
    renewalDayOverride && renewalDayOverride >= 1 && renewalDayOverride <= 31
      ? renewalDayOverride
      : startDayFromStr;

  // If the chosen startDate is in the future (or today), that exact date is the active upcoming date
  let nextDueDate: string;
  if (startDate >= todayIst) {
    nextDueDate = startDate;
  } else {
    const [tY, tM] = todayIst.split('-').map((n) => parseInt(n, 10));
    const currentMonthDue = makeClampedYmd(tY, tM - 1, renewalDay);
    if (currentMonthDue >= todayIst) {
      nextDueDate = currentMonthDue;
    } else {
      const nextMonthDate = new Date(Date.UTC(tY, tM, 1)); // tM is already 1-based so this is next month
      nextDueDate = makeClampedYmd(
        nextMonthDate.getUTCFullYear(),
        nextMonthDate.getUTCMonth(),
        renewalDay
      );
    }
  }

  const todayMs = Date.parse(`${todayIst}T00:00:00Z`);
  const nextMs = Date.parse(`${nextDueDate}T00:00:00Z`);
  const daysUntilDue = Math.max(0, Math.round((nextMs - todayMs) / (1000 * 60 * 60 * 24)));
  const isDueToday = nextDueDate === todayIst;

  return {
    startDate,
    renewalDay,
    todayIst,
    nextDueDate,
    isDueToday,
    daysUntilDue,
  };
}

export function normalizeWaPhone(rawPhone?: string): string {
  const digits = String(rawPhone || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  return digits;
}

export function buildMonthlyDonorWhatsAppUrl(params: {
  donorName: string;
  donorPhone?: string;
  amount: string;
  cause: string;
  renewalDay: number;
  nextDueDate?: string;
  siteUrl?: string;
}): string {
  const siteUrl = params.siteUrl || 'https://kanha-foundation.org';
  const waPhone = normalizeWaPhone(params.donorPhone) || '918287765159';
  const ordinal = formatOrdinalDay(params.renewalDay);
  const dueText = params.nextDueDate ? formatDisplayDate(params.nextDueDate) : `${ordinal} of this month`;
  const numericAmount = String(params.amount || '').replace(/[^0-9]/g, '') || '500';
  const renewUrl = `${siteUrl}/donate-monthly?amount=${numericAmount}`;

  const msg =
    `🌸 *Namaste ${params.donorName || 'Valued Supporter'} ji!* 🌸\n\n` +
    `A gentle reminder from *Kanha Sarthi Foundation*: your scheduled *Monthly Donation Date* (${ordinal} / ${dueText}) has arrived.\n\n` +
    `🙏 Your recurring contribution of *${params.amount || '₹500'}* for *${params.cause || 'Monthly Giving'}* directly supports education, food & care for underprivileged children.\n\n` +
    `👉 *Renew your monthly support here:*\n${renewUrl}\n\n` +
    `With gratitude,\nKanha Sarthi Foundation Team`;

  return `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(msg)}`;
}
