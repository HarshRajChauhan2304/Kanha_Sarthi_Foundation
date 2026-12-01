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

  if (useFallback) {
    try {
      const resilientList = await getResilientData<any[]>('beneficiaries.json', []);
      if (Array.isArray(resilientList)) {
        beneficiaries = resilientList;
      }
    } catch (e) {
      console.error("Failed to read beneficiaries resilient fallback:", e);
    }
  }

  const normalized = (Array.isArray(beneficiaries) ? beneficiaries : []).map((b) => ({
    ...b,
    ...normalizeBeneficiaryPics(b),
  }));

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
      },
    });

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
    const picData = normalizeBeneficiaryPics(rest);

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
      },
    });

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

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
