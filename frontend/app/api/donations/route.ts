import { NextResponse } from 'next/server';
import { supabase, supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';
import { resilientDelete, resilientPost, resilientPut, getFallbackPath } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { calculateAndSyncStatsCards } from '@/lib/stats-calculator';


export const dynamic = 'force-dynamic';

// GET donations: Admin gets all records; signed-in user gets own records + anonymized summary; public gets anonymized non-PII summary
export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'user', 'volunteer']);
  const isAdmin = auth.authorized && auth.user?.role === 'admin';
  const callerEmail = auth.authorized ? auth.user?.email?.trim().toLowerCase() : '';
  let donations: any[] = [];
  let useFallback = false;

  try {
    const { data, error } = await supabaseAdmin
      .from('donations')
      .select('*')
      .order('id', { ascending: true });

    if (error || !data) {
      useFallback = true;
    } else {
      // Sync DB state to fallback JSON file while preserving local address updates
      try {
        const fallbackPath = getFallbackPath('donations.json');
        let localData: any[] = [];
        if (fs.existsSync(fallbackPath)) {
          try {
            localData = JSON.parse(fs.readFileSync(fallbackPath, 'utf-8'));
          } catch (e) {}
        }

        const mergedData = data.map((dbItem: any) => {
          const localItem = Array.isArray(localData) ? localData.find((l: any) => String(l.id) === String(dbItem.id)) : null;
          return {
            ...dbItem,
            address: dbItem.address !== undefined && dbItem.address !== null ? dbItem.address : (localItem?.address || "")
          };
        });

        fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
        fs.writeFileSync(fallbackPath, JSON.stringify(mergedData, null, 2), 'utf-8');
        donations = mergedData;
        await calculateAndSyncStatsCards({ donationsOverride: mergedData });
      } catch (syncErr) {
        console.error("Failed to sync database donations to fallback JSON:", syncErr);
        donations = data;
      }
    }
  } catch (err) {
    useFallback = true;
  }

  if (useFallback) {
    try {
      const fallbackPath = getFallbackPath('donations.json');
      if (fs.existsSync(fallbackPath)) {
        const fileContent = fs.readFileSync(fallbackPath, 'utf-8');
        donations = JSON.parse(fileContent);
      }
    } catch (e) {
      console.error("Failed to read donations fallback JSON:", e);
    }
  }

  const responseDonations = isAdmin
    ? donations
    : donations.map((d: any) => {
        const isOwn = Boolean(callerEmail && d.email && String(d.email).trim().toLowerCase() === callerEmail);
        const safePublic = {
          id: d.id,
          name: d.is_anonymous ? 'Anonymous Donor' : (d.printed_name || d.name || 'Kind Supporter'),
          amount: d.amount,
          time: d.time,
          donation_for: d.donation_for || 'General Support',
          is_anonymous: !!d.is_anonymous,
          is_dedicated: !!d.is_dedicated,
          dedicated_to: d.dedicated_to || '',
          dedication_msg: d.dedication_msg || '',
          transaction_date: d.transaction_date || '',
          created_at: d.created_at || ''
        };
        if (isOwn) {
          return {
            ...safePublic,
            email: d.email,
            receipt_id: d.receipt_id || '',
            payment_method: d.payment_method || '',
            payment_status: d.payment_status || '',
            qr_payment: d.qr_payment,
            photo_url: d.photo_url || '',
            video_wish: d.video_wish || ''
          };
        }
        return safePublic;
      });

  return NextResponse.json(responseDonations, {
    headers: {
      'Cache-Control': 'no-store, max-age=0, must-revalidate'
    }
  });
}

// POST new donation (Admin Only - public donations use /api/donate and /api/donate/qr)
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }
  try {
    const body = await request.json();
    
    const result = await resilientPost({
      table: 'donations',
      fallbackFile: 'donations.json',
      bodyData: {
        name: body.name,
        address: body.address || "",
        email: body.email || "",
        phone: body.phone || "",
        amount: body.amount,
        time: body.time || "Just now",
        donation_for: body.donation_for || "General Support",
        is_anonymous: !!body.is_anonymous,
        printed_name: body.printed_name || "",
        delivery_date: body.delivery_date || "",
        photo_url: body.photo_url || "",
        video_wish: body.video_wish || "",
        instagram_id: body.instagram_id || "",
        is_gift: !!body.is_gift,
        gift_message: body.gift_message || "",
        is_other_request: !!body.is_other_request,
        other_request_text: body.other_request_text || "",
        receive_marketing: !!body.receive_marketing,
        marketing_phone: body.marketing_phone || "",
        marketing_email: body.marketing_email || "",
        is_dedicated: !!body.is_dedicated,
        dedicated_to: body.dedicated_to || "",
        dedication_msg: body.dedication_msg || "",
        receipt_id: body.receipt_id || "",
        transaction_date: body.transaction_date || "",
        payment_method: body.payment_method || "UPI",
        payment_status: body.payment_status || "SUCCESS"
      }
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// PUT (Edit) donation (Admin Only)
export async function PUT(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }
  try {
    const body = await request.json();

    const result = await resilientPut({
      table: 'donations',
      idOrKey: body.id,
      fallbackFile: 'donations.json',
      bodyData: {
        name: body.name,
        address: body.address || "",
        email: body.email || "",
        phone: body.phone || "",
        amount: body.amount,
        time: body.time,
        donation_for: body.donation_for || "General Support",
        is_anonymous: !!body.is_anonymous,
        printed_name: body.printed_name || "",
        delivery_date: body.delivery_date || "",
        photo_url: body.photo_url || "",
        video_wish: body.video_wish || "",
        instagram_id: body.instagram_id || "",
        is_gift: !!body.is_gift,
        gift_message: body.gift_message || "",
        is_other_request: !!body.is_other_request,
        other_request_text: body.other_request_text || "",
        receive_marketing: !!body.receive_marketing,
        marketing_phone: body.marketing_phone || "",
        marketing_email: body.marketing_email || "",
        is_dedicated: !!body.is_dedicated,
        dedicated_to: body.dedicated_to || "",
        dedication_msg: body.dedication_msg || "",
        receipt_id: body.receipt_id || "",
        transaction_date: body.transaction_date || "",
        payment_method: body.payment_method || "UPI",
        payment_status: body.payment_status || "SUCCESS"
      }
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// DELETE donation (Admin Only)
export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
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
      table: 'donations',
      idOrKey: id,
      fallbackFile: 'donations.json'
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
