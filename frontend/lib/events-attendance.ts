export type EventStatus = 'Upcoming' | 'Ongoing' | 'Completed' | 'Cancelled';
export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused';

export interface AssignedEventMember {
  member_key: string;
  name: string;
  role: string;
  email?: string;
  phone?: string;
  avatar?: string;
  volunteer_id?: number;
}

export interface EventReportDetails {
  summary?: string;
  highlights?: string;
  beneficiaries_served?: string;
  budget_spent?: string;
  outcomes?: string;
  updated_at?: string;
  updated_by?: string;
}

export interface FoundationEvent {
  id: number;
  title: string;
  description: string;
  location: string;
  category?: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;   // YYYY-MM-DD
  start_time?: string;
  end_time?: string;
  status: EventStatus;
  assigned_members: AssignedEventMember[];
  report?: EventReportDetails;
  created_by?: string;
  created_at: string;
  updated_at?: string;
}

export interface EventAttendanceRecord {
  id: number;
  event_id: number;
  date: string; // YYYY-MM-DD
  member_key: string;
  member_name: string;
  member_role: string;
  member_email?: string;
  member_phone?: string;
  status: AttendanceStatus;
  check_in_time?: string;
  remarks?: string;
  marked_by_email?: string;
  marked_by_role?: string;
  marked_at: string;
}

/**
 * Generates inclusive YYYY-MM-DD dates from startDate to endDate (capped safely at 120 days).
 */
export function enumerateEventDates(startDate: string, endDate: string): string[] {
  if (!startDate) return [];
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${(endDate || startDate)}T00:00:00Z`);
  if (Number.isNaN(start.getTime())) return [];
  if (Number.isNaN(end.getTime()) || end < start) return [startDate];

  const dates: string[] = [];
  const cur = new Date(start);
  let guard = 0;
  while (cur <= end && guard < 120) {
    dates.push(cur.toISOString().slice(0, 10));
    cur.setUTCDate(cur.getUTCDate() + 1);
    guard++;
  }
  return dates;
}

export function formatEventDate(dateStr?: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(`${dateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

export function isDateWithinEventRange(
  dateStr: string,
  startDate: string,
  endDate: string
): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const effectiveEnd = endDate || startDate;
  return dateStr >= startDate && dateStr <= effectiveEnd;
}
