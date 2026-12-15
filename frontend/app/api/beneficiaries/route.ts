import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';
import {
  resilientDelete,
  resilientPost,
  resilientPut,
  getFallbackPath,
  getResilientData,
} from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { resolveMemberAccess } from '@/lib/ngo-roles-server';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import { sanitizeString } from '@/lib/sanitize';
import { calculateAndSyncStatsCards } from '@/lib/stats-calculator';

export type BeneficiaryVerificationStatus = 'Pending' | 'Verified' | 'Rejected';

function normalizeVerificationStatus(item: any): BeneficiaryVerificationStatus {
  const raw = String(item?.verification_status || '').trim().toLowerCase();
  if (raw === 'verified' || raw === 'approved') return 'Verified';
  if (raw === 'rejected') return 'Rejected';
  if (raw === 'pending') return 'Pending';
  if (item?.is_verified === true) return 'Verified';
  if (item?.is_verified === false || String(item?.added_by_role || '').toLowerCase() === 'volunteer') {
    return 'Pending';
  }
  return 'Verified';
}

function mergeBeneficiaryRows(dbRows: any[], resilientRows: any[]): any[] {
  const resilientMap = new Map<string, any>();
  for (const r of resilientRows) {
    if (r && r.id !== undefined && r.id !== null) {
      resilientMap.set(String(r.id), r);
    }
  }

  const seenIds = new Set<string>();
  const merged = dbRows.map((dbRow) => {
    const idKey = String(dbRow?.id);
    seenIds.add(idKey);
    const resRow = resilientMap.get(idKey);
    if (!resRow) return dbRow;

    const mergedItem: any = { ...resRow, ...dbRow };
    // Preserve rich/verification fields from cloud-safe resilient storage when absent or older in Postgres
    const overlayKeys = [
      'cause_type',
      'cause_title',
      'beneficiary_name',
      'age',
      'parents_name',
      'phone',
      'email',
      'aadhar_number',
      'aadhar_upload_url',
      'donation_pics',
      'benefit_records',
      'verification_status',
      'is_verified',
      'verified_by',
      'verified_at',
      'verification_notes',
      'added_by_role',
      'added_by_email',
      'added_by_name',
      'updated_at',
    ];
    for (const k of overlayKeys) {
      if (
        (mergedItem[k] === undefined || mergedItem[k] === null || mergedItem[k] === '') &&
        resRow[k] !== undefined &&
        resRow[k] !== null &&
        resRow[k] !== ''
      ) {
        mergedItem[k] = resRow[k];
      }
    }

    if (resRow.verification_status !== undefined || typeof resRow.is_verified === 'boolean') {
      const dbTime = dbRow.updated_at ? Date.parse(String(dbRow.updated_at)) : 0;
      const resTime = resRow.updated_at ? Date.parse(String(resRow.updated_at)) : 0;
      if (dbRow.verification_status === undefined || resTime >= dbTime) {
        mergedItem.verification_status = resRow.verification_status;
        mergedItem.is_verified = resRow.is_verified;
        mergedItem.verified_by = resRow.verified_by;
        mergedItem.verified_at = resRow.verified_at;
        mergedItem.verification_notes = resRow.verification_notes;
      }
    }
    return mergedItem;
  });

  for (const resRow of resilientRows) {
    const idKey = String(resRow?.id);
    if (resRow && !seenIds.has(idKey)) {
      merged.push(resRow);
    }
  }

  return merged.sort((a, b) => {
    const tA = a?.created_at ? Date.parse(String(a.created_at)) : Number(a?.id || 0);
    const tB = b?.created_at ? Date.parse(String(b.created_at)) : Number(b?.id || 0);
    return tB - tA;
  });
}

async function findExistingBeneficiary(id: any): Promise<any | null> {
  if (id === undefined || id === null || id === '') return null;
  let dbMatch: any = null;
  try {
    const { data, error } = await supabaseAdmin
      .from('beneficiaries')
      .select('*')
      .eq('id', id)
      .maybeSingle();
    if (!error && data) dbMatch = data;
  } catch {}

  try {
    const resilientList = await getResilientData<any[]>('beneficiaries.json', []);
    const resMatch = Array.isArray(resilientList)
      ? resilientList.find((item: any) => String(item?.id) === String(id))
      : null;
    if (dbMatch && resMatch) {
      return mergeBeneficiaryRows([dbMatch], [resMatch])[0];
    }
    return resMatch || dbMatch || null;
  } catch {
    return dbMatch;
  }
}

export const dynamic = 'force-dynamic';

function normalizeBeneficiaryPics(body: any) {
  const rawRecords = Array.isArray(body.benefit_records) ? body.benefit_records : [];
  const rawPics = Array.isArray(body.donation_pics) ? body.donation_pics : [];

  const seen = new Set<string>();
  const benefit_records: Array<{
    url: string;
    date?: string;
    month?: string;
    cause?: string;
    note?: string;
    uploaded_at?: string;
  }> = [];

  for (const rec of rawRecords) {
    if (rec && typeof rec.url === 'string' && rec.url.trim() && !seen.has(rec.url.trim())) {
      const cleanUrl = rec.url.trim();
      seen.add(cleanUrl);
      const cleanDate = rec.date ? String(rec.date) : undefined;
      const derivedMonth = rec.month
        ? String(rec.month)
        : cleanDate && /^\d{4}-\d{2}/.test(cleanDate)
          ? cleanDate.slice(0, 7)
          : undefined;
      benefit_records.push({
        url: cleanUrl,
        ...(cleanDate ? { date: cleanDate } : {}),
        ...(derivedMonth ? { month: derivedMonth } : {}),
        ...(rec.cause ? { cause: String(rec.cause) } : {}),
        ...(rec.note ? { note: String(rec.note) } : {}),
        ...(rec.uploaded_at ? { uploaded_at: String(rec.uploaded_at) } : {}),
      });
    }
  }

  for (const url of rawPics) {
    if (typeof url === 'string' && url.trim() && !seen.has(url.trim())) {
      const cleanUrl = url.trim();
      seen.add(cleanUrl);
      benefit_records.push({ url: cleanUrl });
    }
  }

  if (typeof body.donation_pic_url === 'string' && body.donation_pic_url.trim() && !seen.has(body.donation_pic_url.trim())) {
    const cleanUrl = body.donation_pic_url.trim();
    seen.add(cleanUrl);
    benefit_records.unshift({ url: cleanUrl });
  }

  const donation_pics = benefit_records.map((r) => r.url);
  const donation_pic_url = donation_pics[0] || "";

  return { donation_pic_url, donation_pics, benefit_records };
}

// GET all beneficiaries (Protected: Admin & Approved Volunteers only)
export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }
  let beneficiaries: any[] = [];
  let useFallback = false;

  try {
    const { data, error } = await supabaseAdmin
      .from('beneficiaries')
      .select('*')
      .order('id', { ascending: true });

    if (error || !data) {
      useFallback = true;
    } else {
      // Sync DB state to fallback JSON file
      try {
        const fallbackPath = getFallbackPath('beneficiaries.json');
        fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
        fs.writeFileSync(fallbackPath, JSON.stringify(data, null, 2), 'utf-8');
        beneficiaries = data;
      } catch (syncErr) {
        console.error("Failed to sync database beneficiaries to fallback JSON:", syncErr);
        beneficiaries = data;
      }
    }
  } catch (err) {
    useFallback = true;
  }

  let resilientList: any[] = [];
  try {
    const fetchedResilient = await getResilientData<any[]>('beneficiaries.json', []);
    if (Array.isArray(fetchedResilient)) {
      resilientList = fetchedResilient;
    }
  } catch (e) {
    console.error("Failed to read beneficiaries resilient fallback:", e);
  }

  if (useFallback) {
    beneficiaries = resilientList;
  } else {
    beneficiaries = mergeBeneficiaryRows(
      Array.isArray(beneficiaries) ? beneficiaries : [],
      resilientList
    );
  }

  const normalized = (Array.isArray(beneficiaries) ? beneficiaries : []).map((b) => {
    const verificationStatus = normalizeVerificationStatus(b);
    return {
      ...b,
      ...normalizeBeneficiaryPics(b),
      verification_status: verificationStatus,
      is_verified: verificationStatus === 'Verified',
      added_by_role: b.added_by_role || 'admin',
      added_by_email: b.added_by_email || '',
      added_by_name: b.added_by_name || '',
      verified_by: b.verified_by || '',
      verified_at: b.verified_at || '',
      verification_notes: b.verification_notes || '',
    };
  });

  return NextResponse.json(normalized, {
    headers: {
      'Cache-Control': 'no-store, max-age=0, must-revalidate',
    },
  });
}

// POST new beneficiary (Admin or Volunteer)
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }
  try {
    const body = await request.json();
    const picData = normalizeBeneficiaryPics(body);
    const actorRole = auth.user?.role === 'admin' ? 'admin' : 'volunteer';
    const actorEmail = auth.user?.email || '';
    const actorName = auth.user?.username || auth.user?.email || (actorRole === 'admin' ? 'Admin' : 'Volunteer');
    const nowIso = new Date().toISOString();

    // Volunteers ALWAYS create Pending (unverified) beneficiary records.
    // Only Admin can directly verify/approve beneficiaries from Admin's end.
    let verificationStatus: BeneficiaryVerificationStatus = 'Pending';
    let isVerified = false;
    let verifiedBy = '';
    let verifiedAt = '';
    let verificationNotes = '';

    if (actorRole === 'admin') {
      const reqStatus = String(body.verification_status || '').trim();
      if (reqStatus === 'Pending' || reqStatus === 'Rejected' || reqStatus === 'Verified') {
        verificationStatus = reqStatus;
      } else {
        verificationStatus = body.is_verified === false ? 'Pending' : 'Verified';
      }
      isVerified = verificationStatus === 'Verified';
      verifiedBy = verificationStatus !== 'Pending' ? actorEmail : '';
      verifiedAt = verificationStatus !== 'Pending' ? nowIso : '';
      verificationNotes = sanitizeString(body.verification_notes || '', 300);
    }

    const result = await resilientPost({
      table: 'beneficiaries',
      fallbackFile: 'beneficiaries.json',
      bodyData: {
        cause_type: body.cause_type || "",
        cause_title: body.cause_title || "",
        beneficiary_name: body.beneficiary_name || "",
        age: body.age || "",
        parents_name: body.parents_name || "",
        father_name: body.father_name || body.parents_name || "",
        mother_name: body.mother_name || "",
        phone: body.phone || "",
        email: body.email || "",
        address: body.address || "",
        aadhar_number: body.aadhar_number || "",
        aadhar_upload_url: body.aadhar_upload_url || "",
        father_aadhar_number: body.father_aadhar_number || "",
        father_aadhar_upload_url: body.father_aadhar_upload_url || "",
        mother_aadhar_number: body.mother_aadhar_number || "",
        mother_aadhar_upload_url: body.mother_aadhar_upload_url || "",
        children: body.children || [],
        causes_donated: body.causes_donated || [],
        ...picData,
        verification_status: verificationStatus,
        is_verified: isVerified,
        verified_by: verifiedBy,
        verified_at: verifiedAt,
        verification_notes: verificationNotes,
        added_by_role: actorRole,
        added_by_email: actorEmail,
        added_by_name: actorName,
        updated_at: nowIso,
      },
    });

    logAuditEvent({
      eventType: actorRole === 'admin' ? 'ADMIN_OPERATION' : 'VOLUNTEER_UPDATE',
      severity: 'info',
      actorEmail: actorEmail || actorRole,
      actorRole,
      ipAddress: getClientIp(request),
      action: `Created beneficiary "${body.beneficiary_name || body.father_name || 'Beneficiary'}" (${verificationStatus})`,
      status: 'SUCCESS',
    });

    await calculateAndSyncStatsCards().catch(() => {});

    return NextResponse.json({ success: result.success, item: result.item }, { status: 201 });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// PUT (Edit) beneficiary (Admin or Volunteer)
export async function PUT(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }
  try {
    const body = await request.json();
    const { id, ...rest } = body;
    if (id === undefined || id === null || id === '') {
      return NextResponse.json({ success: false, error: 'Beneficiary ID is required' }, { status: 400 });
    }

    const existing = await findExistingBeneficiary(id);
    const picData = normalizeBeneficiaryPics(rest);
    const actorRole = auth.user?.role === 'admin' ? 'admin' : 'volunteer';
    const actorEmail = auth.user?.email || '';
    const actorName = auth.user?.username || auth.user?.email || (actorRole === 'admin' ? 'Admin' : 'Volunteer');
    const nowIso = new Date().toISOString();

    let verificationStatus: BeneficiaryVerificationStatus = existing
      ? normalizeVerificationStatus(existing)
      : (actorRole === 'admin' ? 'Verified' : 'Pending');
    let isVerified = verificationStatus === 'Verified';
    let verifiedBy = existing?.verified_by || '';
    let verifiedAt = existing?.verified_at || '';
    let verificationNotes = existing?.verification_notes || '';

    // Strictly enforce Admin-only verification changes; ignore any verification fields from volunteers
    if (actorRole === 'admin') {
      const requestedStatus = String(rest.verification_status || '').trim();
      if (requestedStatus === 'Pending' || requestedStatus === 'Rejected' || requestedStatus === 'Verified') {
        verificationStatus = requestedStatus;
        isVerified = verificationStatus === 'Verified';
        verifiedBy = verificationStatus !== 'Pending' ? actorEmail : '';
        verifiedAt = verificationStatus !== 'Pending' ? nowIso : '';
      } else if (typeof rest.is_verified === 'boolean') {
        verificationStatus = rest.is_verified ? 'Verified' : 'Pending';
        isVerified = rest.is_verified;
        verifiedBy = isVerified ? actorEmail : '';
        verifiedAt = isVerified ? nowIso : '';
      }
      if (rest.verification_notes !== undefined) {
        verificationNotes = sanitizeString(rest.verification_notes || '', 300);
      }
    }

    const result = await resilientPut({
      table: 'beneficiaries',
      idOrKey: id,
      fallbackFile: 'beneficiaries.json',
      bodyData: {
        cause_type: rest.cause_type || "",
        cause_title: rest.cause_title || "",
        beneficiary_name: rest.beneficiary_name || "",
        age: rest.age || "",
        parents_name: rest.parents_name || "",
        father_name: rest.father_name || rest.parents_name || "",
        mother_name: rest.mother_name || "",
        phone: rest.phone || "",
        email: rest.email || "",
        address: rest.address || "",
        aadhar_number: rest.aadhar_number || "",
        aadhar_upload_url: rest.aadhar_upload_url || "",
        father_aadhar_number: rest.father_aadhar_number || "",
        father_aadhar_upload_url: rest.father_aadhar_upload_url || "",
        mother_aadhar_number: rest.mother_aadhar_number || "",
        mother_aadhar_upload_url: rest.mother_aadhar_upload_url || "",
        children: rest.children || [],
        causes_donated: rest.causes_donated || [],
        ...picData,
        verification_status: verificationStatus,
        is_verified: isVerified,
        verified_by: verifiedBy,
        verified_at: verifiedAt,
        verification_notes: verificationNotes,
        added_by_role: existing?.added_by_role || actorRole,
        added_by_email: existing?.added_by_email || actorEmail,
        added_by_name: existing?.added_by_name || actorName,
        updated_at: nowIso,
      },
    });

    logAuditEvent({
      eventType: actorRole === 'admin' ? 'ADMIN_OPERATION' : 'VOLUNTEER_UPDATE',
      severity: 'info',
      actorEmail: actorEmail || actorRole,
      actorRole,
      ipAddress: getClientIp(request),
      action: `Updated beneficiary #${id} (${verificationStatus})`,
      status: 'SUCCESS',
    });

    await calculateAndSyncStatsCards().catch(() => {});

    return NextResponse.json({ success: result.success, item: result.item });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// PATCH: Admin or Leadership ('verify_beneficiaries') Beneficiary Verification Endpoint
export async function PATCH(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required' },
      { status: auth.status }
    );
  }
  const access = await resolveMemberAccess(auth.user);
  if (!access.isAdmin && !access.hasPermission('verify_beneficiaries')) {
    return NextResponse.json(
      { success: false, error: 'Only Admin or authorized Leadership can verify beneficiaries' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const id = body?.id;
    const requestedStatus = String(body?.verification_status || '').trim();

    if (id === undefined || id === null || id === '') {
      return NextResponse.json({ success: false, error: 'Beneficiary ID is required' }, { status: 400 });
    }

    if (
      requestedStatus !== 'Verified' &&
      requestedStatus !== 'Pending' &&
      requestedStatus !== 'Rejected'
    ) {
      return NextResponse.json(
        { success: false, error: 'Invalid verification_status. Expected Verified, Pending, or Rejected.' },
        { status: 400 }
      );
    }

    const existing = await findExistingBeneficiary(id);
    if (!existing) {
      return NextResponse.json({ success: false, error: 'Beneficiary record not found' }, { status: 404 });
    }

    const adminEmail = auth.user?.email || 'admin@kanhafoundation.org';
    const nowIso = new Date().toISOString();
    const isVerified = requestedStatus === 'Verified';
    const verificationNotes =
      body.verification_notes !== undefined
        ? sanitizeString(body.verification_notes || '', 300)
        : existing.verification_notes || '';

    const picData = normalizeBeneficiaryPics(existing);

    const result = await resilientPut({
      table: 'beneficiaries',
      idOrKey: id,
      fallbackFile: 'beneficiaries.json',
      bodyData: {
        cause_type: existing.cause_type || "",
        cause_title: existing.cause_title || "",
        beneficiary_name: existing.beneficiary_name || "",
        age: existing.age || "",
        parents_name: existing.parents_name || "",
        father_name: existing.father_name || existing.parents_name || "",
        mother_name: existing.mother_name || "",
        phone: existing.phone || "",
        email: existing.email || "",
        address: existing.address || "",
        aadhar_number: existing.aadhar_number || "",
        aadhar_upload_url: existing.aadhar_upload_url || "",
        father_aadhar_number: existing.father_aadhar_number || "",
        father_aadhar_upload_url: existing.father_aadhar_upload_url || "",
        mother_aadhar_number: existing.mother_aadhar_number || "",
        mother_aadhar_upload_url: existing.mother_aadhar_upload_url || "",
        children: existing.children || [],
        causes_donated: existing.causes_donated || [],
        ...picData,
        verification_status: requestedStatus,
        is_verified: isVerified,
        verified_by: requestedStatus !== 'Pending' ? adminEmail : '',
        verified_at: requestedStatus !== 'Pending' ? nowIso : '',
        verification_notes: verificationNotes,
        added_by_role: existing.added_by_role || 'admin',
        added_by_email: existing.added_by_email || '',
        added_by_name: existing.added_by_name || '',
        updated_at: nowIso,
      },
    });

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: adminEmail,
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Admin set beneficiary #${id} ("${existing.beneficiary_name || existing.father_name || 'Beneficiary'}") verification to ${requestedStatus}`,
      status: 'SUCCESS',
    });

    await calculateAndSyncStatsCards().catch(() => {});

    return NextResponse.json({ success: result.success, item: result.item });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// DELETE beneficiary (Admin Only)
export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized: Administrator privileges required.' }, { status: auth.status });
  }
  try {
    let idStr = null;
    try {
      const body = await request.clone().json();
      idStr = body.id;
    } catch (e) {}

    if (!idStr) {
      const { searchParams } = new URL(request.url);
      idStr = searchParams.get('id');
    }

    if (!idStr) {
      return NextResponse.json({ success: false, error: "ID missing" }, { status: 400 });
    }

    const id = parseInt(String(idStr), 10);
    const result = await resilientDelete({
      table: 'beneficiaries',
      idOrKey: id,
      fallbackFile: 'beneficiaries.json',
    });

    await calculateAndSyncStatsCards().catch(() => {});

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
