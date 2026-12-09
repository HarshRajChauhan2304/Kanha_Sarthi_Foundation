export type StudyClassMode = 'Offline' | 'Online';
export type StudyAttendanceStatus = 'Present' | 'Absent' | 'Late' | 'Excused';
export type StudyAttendanceVerificationStatus = 'Pending' | 'Verified' | 'Rejected';

export interface StudyAttendanceRecord {
  id: number;
  date: string; // YYYY-MM-DD
  mode: StudyClassMode;
  event_id?: number | null;
  event_title?: string;
  event_day_label?: string;
  class_topic?: string;
  batch_name?: string;
  beneficiary_id: number | string;
  student_name: string;
  guardian_name?: string;
  phone?: string;
  cause_title?: string;
  status: StudyAttendanceStatus;
  remarks?: string;
  verification_status?: StudyAttendanceVerificationStatus;
  verified_by?: string;
  verified_at?: string;
  marked_by_email?: string;
  marked_by_name?: string;
  marked_by_role?: string;
  marked_at: string;
}

export interface StudyKitStudent {
  beneficiary_id: number | string;
  student_name: string;
  guardian_name: string;
  children_summary: string;
  phone: string;
  address: string;
  cause_title: string;
  verification_status: string;
  benefit_count: number;
}

const STUDY_KEYWORDS = [
  'study',
  'kit',
  'education',
  'student',
  'school',
  'class',
  'tuition',
  'book',
  'learning',
];

export function isStudyKitBeneficiary(b: any): boolean {
  if (!b) return false;
  if (String(b.cause_type || '').toLowerCase() === 'studykit') return true;

  const haystack: string[] = [];
  if (b.cause_title) haystack.push(String(b.cause_title));
  if (Array.isArray(b.causes_donated)) {
    b.causes_donated.forEach((c: any) => haystack.push(String(c || '')));
  }
  if (Array.isArray(b.benefit_records)) {
    b.benefit_records.forEach((r: any) => {
      if (r?.cause) haystack.push(String(r.cause));
      if (r?.note) haystack.push(String(r.note));
    });
  }

  const combined = haystack.join(' ').toLowerCase();
  return STUDY_KEYWORDS.some((kw) => combined.includes(kw));
}

export function resolveStudyKitStudent(b: any): StudyKitStudent {
  const childrenArr = Array.isArray(b?.children) ? b.children : [];
  const childNames = childrenArr
    .map((c: any) => (c?.name ? `${c.name}${c.age ? ` (${c.age})` : ''}` : ''))
    .filter(Boolean);

  const primaryName =
    String(b?.beneficiary_name || '').trim() ||
    String(childrenArr[0]?.name || '').trim() ||
    String(b?.father_name || '').trim() ||
    String(b?.mother_name || '').trim() ||
    `Student #${b?.id ?? ''}`;

  const guardian =
    String(b?.parents_name || '').trim() ||
    [b?.father_name, b?.mother_name].filter(Boolean).join(' / ') ||
    '-';

  const verRaw = String(b?.verification_status || '').trim().toLowerCase();
  const verificationStatus =
    verRaw === 'verified' || verRaw === 'approved'
      ? 'Verified'
      : verRaw === 'rejected'
      ? 'Rejected'
      : verRaw === 'pending'
      ? 'Pending'
      : b?.is_verified === true
      ? 'Verified'
      : b?.is_verified === false || String(b?.added_by_role || '').toLowerCase() === 'volunteer'
      ? 'Pending'
      : 'Verified';

  const benefitCount = Array.isArray(b?.benefit_records)
    ? b.benefit_records.length
    : Array.isArray(b?.donation_pics)
    ? b.donation_pics.length
    : 0;

  return {
    beneficiary_id: b?.id,
    student_name: primaryName,
    guardian_name: guardian,
    children_summary: childNames.join(', '),
    phone: String(b?.phone || ''),
    address: String(b?.address || ''),
    cause_title:
      String(b?.cause_title || '').trim() ||
      (Array.isArray(b?.causes_donated) && b.causes_donated[0]) ||
      'Study Kit / Education',
    verification_status: verificationStatus,
    benefit_count: benefitCount,
  };
}

export function normalizeClassMode(val: unknown): StudyClassMode {
  return String(val || '').trim().toLowerCase() === 'online' ? 'Online' : 'Offline';
}

export function normalizeStudyStatus(val: unknown): StudyAttendanceStatus {
  const raw = String(val || '').trim().toLowerCase();
  if (raw === 'absent') return 'Absent';
  if (raw === 'late') return 'Late';
  if (raw === 'excused') return 'Excused';
  return 'Present';
}
