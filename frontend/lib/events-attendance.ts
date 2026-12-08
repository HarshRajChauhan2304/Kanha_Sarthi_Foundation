export type EventStatus = 'Upcoming' | 'Ongoing' | 'Completed' | 'Cancelled';
export type AttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused';
export type AttendanceVerificationStatus = 'Pending' | 'Verified' | 'Rejected';
export type LeaveRequestStatus = 'Pending' | 'Approved' | 'Rejected';

export interface AssignedEventMember {
  member_key: string;
  name: string;
  role: string;
  email?: string;
  phone?: string;
  avatar?: string;
  volunteer_id?: number;
}

export interface LinkedEventBeneficiary {
  beneficiary_id: number | string;
  name: string;
  cause_title?: string;
  cause_type?: string;
  causes_donated?: string[];
  phone?: string;
  address?: string;
  verification_status?: string;
}

export interface EventReportDetails {
  summary?: string;
  highlights?: string;
  beneficiaries_served?: string;
  beneficiary_ids?: (number | string)[];
  beneficiaries_served_details?: LinkedEventBeneficiary[];
  causes_covered?: string[];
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
  verification_status?: AttendanceVerificationStatus;
  verified_by?: string;
  verified_at?: string;
  verification_notes?: string;
  marked_by_email?: string;
  marked_by_role?: string;
  marked_at: string;
}

export interface LeaveRequestRecord {
  id: number;
  event_id?: number | null;
  event_title?: string;
  member_key: string;
  member_name: string;
  member_role: string;
  member_email?: string;
  member_phone?: string;
  start_date: string; // YYYY-MM-DD
  end_date: string;   // YYYY-MM-DD
  leave_type?: string;
  reason: string;
  status: LeaveRequestStatus;
  reviewed_by?: string;
  reviewed_at?: string;
  admin_remarks?: string;
  created_at: string;
  updated_at?: string;
}

export function resolveAttendanceVerification(
  rec?: Partial<EventAttendanceRecord> | null
): AttendanceVerificationStatus {
  if (!rec) return 'Pending';
  const raw = String(rec.verification_status || '').trim().toLowerCase();
  if (raw === 'verified' || raw === 'approved') return 'Verified';
  if (raw === 'rejected') return 'Rejected';
  if (raw === 'pending') return 'Pending';
  return String(rec.marked_by_role || '').toLowerCase() === 'admin' ? 'Verified' : 'Pending';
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
