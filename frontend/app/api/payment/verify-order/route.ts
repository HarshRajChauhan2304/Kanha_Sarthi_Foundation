import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getFallbackPath, getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import fs from 'fs';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import { requireAuth } from '@/lib/rbac';
import { sendDonationNotificationEmails } from '@/lib/email';

export const dynamic = 'force-dynamic';

function maskEmailAddress(rawEmail: string): string {
  const clean = (rawEmail || '').trim();
  const atIdx = clean.indexOf('@');
  if (atIdx <= 1) return clean ? '***@***' : '';
  const local = clean.slice(0, atIdx);
  const domain = clean.slice(atIdx + 1);
  return `${local[0]}***${local.slice(-1)}@${domain}`;
}

function maskPhoneDigits(rawPhone: string): string {
  const digits = (rawPhone || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length <= 4) return '****';
  return `${'*'.repeat(Math.max(4, digits.length - 4))}${digits.slice(-4)}`;
}

function sanitizeReceiptDonation(d: any, isOwnerOrAdmin: boolean) {
  if (!d || isOwnerOrAdmin) return d;

  // For unauthenticated public receipt lookups, mask sensitive donor PII
  return {
    id: d.id,
    name: d.is_anonymous ? 'Anonymous Donor' : (d.printed_name || d.name || 'Supporter'),
    email: d.email ? maskEmailAddress(d.email) : '',
    phone: d.phone ? maskPhoneDigits(d.phone) : '',
    amount: d.amount,
    time: d.time,
    donation_for: d.donation_for || 'General Support',
    is_anonymous: !!d.is_anonymous,
    printed_name: d.printed_name || '',
    delivery_date: d.delivery_date || '',
    photo_url: d.photo_url || '',
    video_wish: d.video_wish || '',
    instagram_id: d.instagram_id || '',
    is_gift: !!d.is_gift,
    gift_message: d.gift_message || '',
    is_other_request: !!d.is_other_request,
    other_request_text: d.other_request_text || '',
    is_dedicated: !!d.is_dedicated,
    dedicated_to: d.dedicated_to || '',
    dedication_msg: d.dedication_msg || '',
    receipt_id: d.receipt_id || '',
    transaction_date: d.transaction_date || '',
    payment_method: d.payment_method || '',
    payment_status: d.payment_status || '',
  };
}

async function recalculateStatsCards(allDonations: any[]) {
  try {
    let totalAmount = 0;
    let totalBirthday = 0;
    let totalMeals = 0;
    let totalLives = 0;
    let totalStudykit = 0;
    const donorSet = new Set<string>();

    allDonations.forEach((d) => {
      if (d.payment_status && d.payment_status !== 'SUCCESS') return;

      const clean = d.amount ? String(d.amount).replace(/[^\d.]/g, '') : '0';
      const amt = parseFloat(clean) || 0;
      totalAmount += amt;

      if (d.name) {
        donorSet.add(String(d.name).trim().toLowerCase());
      }

      let parsedBirthday = 0;
      let parsedMeals = 0;
      let parsedLives = 0;
      let parsedStudykit = 0;
      let hasMetaMetrics = false;

      if (d.time && String(d.time).includes('|')) {
        try {
          const meta = JSON.parse(String(d.time).split('|')[1]);
          if (meta) {
            if (
              meta.meals !== undefined ||
              meta.lives !== undefined ||
              meta.studykit !== undefined ||
              meta.birthday !== undefined
            ) {
              parsedBirthday = meta.birthday || 0;
              parsedMeals = meta.meals || 0;
              parsedLives = meta.lives || 0;
              parsedStudykit = meta.studykit || 0;
              hasMetaMetrics = true;
            }
          }
        } catch (_) {}
      }

      if (!hasMetaMetrics) {
        const donationFor = (d.donation_for || '').toLowerCase();
        if (donationFor.includes('birthday') || donationFor.includes('celebration') || donationFor.includes('anniversary')) {
          parsedBirthday = amt;
        }
        if (
          donationFor.includes('thali') ||
          donationFor.includes('meals') ||
          donationFor.includes('feed') ||
          donationFor.includes('cows') ||
          donationFor.includes('dogs') ||
          donationFor.includes('chara') ||
          donationFor.includes('fodder') ||
          donationFor.includes('food')
        ) {
          parsedMeals = Math.round(amt / 30);
        }
        if (
          donationFor.includes('study') ||
          donationFor.includes('notebook') ||
          (donationFor.includes('kit') && (donationFor.includes('study') || donationFor.includes('school') || donationFor.includes('education')))
        ) {
          parsedStudykit = Math.round(amt / 150);
        }
        if (
          donationFor.includes('women') ||
          donationFor.includes('hygiene') ||
          donationFor.includes('menstrual') ||
          donationFor.includes('pad') ||
          donationFor.includes('girl') ||
          donationFor.includes('child') ||
          donationFor.includes('care') ||
          donationFor.includes('water')
        ) {
          parsedLives = Math.round(amt / 50);
        }
      }

      totalBirthday += parsedBirthday;
      totalMeals += parsedMeals;
      totalLives += parsedLives;
      totalStudykit += parsedStudykit;
    });

    const totalImpacted = totalLives + totalBirthday + totalMeals + totalStudykit;

    const statsFilePath = getFallbackPath('stats_cards.json');
    let existingCards: any[] = [];
    try {
      if (fs.existsSync(statsFilePath)) {
        existingCards = JSON.parse(fs.readFileSync(statsFilePath, 'utf-8'));
      }
    } catch (e) {}

    if (Array.isArray(existingCards) && existingCards.length > 0) {
      const updatedCards = existingCards.map((card) => {
        switch (card.category) {
          case 'raised':
            return { ...card, base_value: totalAmount };
          case 'donors':
            return { ...card, base_value: donorSet.size };
          case 'birthday':
            return { ...card, base_value: totalBirthday };
          case 'lives':
            return { ...card, base_value: totalImpacted };
          case 'meals':
            return { ...card, base_value: totalMeals };
          case 'studykit':
            return { ...card, base_value: totalStudykit };
          default:
            return card;
        }
      });

      fs.writeFileSync(statsFilePath, JSON.stringify(updatedCards, null, 2), 'utf-8');
    }
  } catch (statsErr) {
    console.error('Failed to update stats cards in verify endpoint:', statsErr);
  }
}

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request, ['admin', 'user', 'volunteer']);
    const isAdmin = auth.authorized && auth.user?.role === 'admin';
    const callerEmail = auth.authorized ? (auth.user?.email || '').trim().toLowerCase() : '';

    const { searchParams } = new URL(request.url);
    const orderId = searchParams.get('order_id');

    if (!orderId) {
      return NextResponse.json({ success: false, error: 'Order ID is required' }, { status: 400 });
    }

    // =========================================================================
    // PATH A: UPI QR / Admin-Issued Manual Receipt Lookup (QR_KF_... or KSF-...)
    // =========================================================================
    if (orderId.startsWith('QR_KF_') || !orderId.startsWith('CF_KF_')) {
      let qrDonation: any = null;

      try {
        const { data, error } = await supabaseAdmin
          .from('donations')
          .select('*')
          .eq('receipt_id', orderId)
          .single();
        if (!error && data) {
          qrDonation = data;
        }
      } catch (_) {}

      if (!qrDonation) {
        try {
          const allLocal = await getResilientData<any[]>('donations.json', []);
          if (Array.isArray(allLocal)) {
            qrDonation = allLocal.find((d: any) => d?.receipt_id === orderId) || null;
          }
        } catch (_) {}
      }

      if (!qrDonation) {
        return NextResponse.json(
          { success: false, error: 'QR Donation record not found for the given order ID.' },
          { status: 404 }
        );
      }

      const isOwnerOrAdmin = Boolean(
        isAdmin ||
        (callerEmail && qrDonation.email && String(qrDonation.email).trim().toLowerCase() === callerEmail)
      );

      return NextResponse.json({
        success: true,
        isQrOrder: true,
        donation: sanitizeReceiptDonation(qrDonation, isOwnerOrAdmin),
      });
    }

    // =========================================================================
    // PATH B: Cashfree Gateway Order Verification (CF_KF_...)
    // =========================================================================
    const appId = process.env.CASHFREE_APP_ID || process.env.APP_ID;
    const secretKey = process.env.CASHFREE_SECRET_KEY || process.env.Secret_Key || process.env.SECRET_KEY;
    const isProd = process.env.CASHFREE_ENV === 'production';

    if (!appId || !secretKey) {
      console.error('Cashfree credentials missing in verify-order route.');
      return NextResponse.json({
        success: false,
        error: 'Payment gateway configuration is missing.'
      }, { status: 500 });
    }

    const cashfreeUrl = isProd
      ? `https://api.cashfree.com/pg/orders/${orderId}`
      : `https://sandbox.cashfree.com/pg/orders/${orderId}`;

    const cfResponse = await fetch(cashfreeUrl, {
      method: 'GET',
      headers: {
        'x-client-id': appId,
        'x-client-secret': secretKey,
        'x-api-version': '2023-08-01'
      }
    });

    if (!cfResponse.ok) {
      const errorText = await cfResponse.text();
      console.error(`Cashfree verification request failed for order ${orderId}:`, errorText);
      return NextResponse.json({
        success: false,
        error: `Cashfree Error: ${errorText}`
      }, { status: cfResponse.status });
    }

    const cfData = await cfResponse.json();
    const orderStatus = cfData.order_status;

    if (orderStatus !== 'PAID') {
      logAuditEvent({
        eventType: 'DONATION_MUTATION',
        severity: 'warning',
        actorEmail: 'donor',
        actorRole: 'user',
        ipAddress: getClientIp(request),
        action: `Payment verification check returned status: ${orderStatus} for order ${orderId}`,
        details: { orderId, orderStatus },
        status: 'FAILURE'
      });
      return NextResponse.json({
        success: false,
        payment_status: orderStatus,
        error: `Payment is not successful. Current status: ${orderStatus}`
      });
    }

    let updatedDonation: any = null;

    try {
      const { data, error } = await supabaseAdmin
        .from('donations')
        .update({ payment_status: 'SUCCESS' })
        .eq('receipt_id', orderId)
        .select()
        .single();

      if (!error && data) {
        updatedDonation = data;
      }
    } catch (dbErr) {
      console.warn('Failed to update donation in Supabase, falling back to local file update:', dbErr);
    }

    try {
      const donations = await getResilientData<any[]>('donations.json', []);
      if (Array.isArray(donations)) {
        const idx = donations.findIndex((d: any) => d.receipt_id === orderId);
        if (idx !== -1) {
          donations[idx].payment_status = 'SUCCESS';
          if (!updatedDonation) {
            updatedDonation = donations[idx];
          }
          await saveResilientFallback('donations.json', donations);
        }
        await recalculateStatsCards(donations);
      }
    } catch (fsErr) {
      console.error('Failed to update donations resilient fallback file:', fsErr);
    }

    if (!updatedDonation) {
      return NextResponse.json({
        success: false,
        error: 'Donation record not found for the given order ID.'
      }, { status: 404 });
    }

    logAuditEvent({
      eventType: 'DONATION_MUTATION',
      severity: 'info',
      actorEmail: updatedDonation.email || 'donor',
      actorRole: 'user',
      ipAddress: getClientIp(request),
      action: `Payment successfully verified via gateway for order: ${orderId}`,
      details: {
        orderId,
        amount: updatedDonation.amount,
        donorName: updatedDonation.name,
        paymentMethod: updatedDonation.payment_method || 'Cashfree'
      },
      status: 'SUCCESS'
    });

    // Send confirmation email upon Cashfree verification
    const paymentSettings = await getResilientData<any>('payment_settings.json', {});
    await sendDonationNotificationEmails({
      donorName: updatedDonation.name || 'Supporter',
      donorEmail: updatedDonation.email || updatedDonation.marketing_email,
      donorPhone: updatedDonation.phone,
      donorAddress: updatedDonation.address,
      amount: updatedDonation.amount,
      causes: updatedDonation.donation_for || 'General Support',
      receiptId: orderId,
      paymentMethod: updatedDonation.payment_method || 'Cashfree',
      paymentStatus: 'SUCCESS',
      transactionDate: updatedDonation.transaction_date || 'Today',
      adminNotifyEmail: paymentSettings?.notify_admin_email,
    }).catch(() => {});

    const isOwnerOrAdmin = Boolean(
      isAdmin ||
      (callerEmail && updatedDonation.email && String(updatedDonation.email).trim().toLowerCase() === callerEmail)
    );

    return NextResponse.json({
      success: true,
      donation: sanitizeReceiptDonation(updatedDonation, isOwnerOrAdmin)
    });

  } catch (error: any) {
    console.error('Error verifying order:', error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// =========================================================================
// ADMIN ENDPOINT: Verify a Pending UPI QR Donation & Email Final 80G Receipt
// =========================================================================
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Administrator privileges required.' },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();
    const { id, receipt_id } = body;

    if (!id && !receipt_id) {
      return NextResponse.json(
        { success: false, error: 'Donation id or receipt_id is required.' },
        { status: 400 }
      );
    }

    let updatedDonation: any = null;

    // 1. Update in Supabase
    try {
      let query = supabaseAdmin.from('donations').update({ payment_status: 'SUCCESS' });
      query = id ? query.eq('id', id) : query.eq('receipt_id', receipt_id);
      const { data, error } = await query.select().single();
      if (!error && data) {
        updatedDonation = data;
      }
    } catch (_) {}

    // 2. Update in resilient donations.json
    try {
      const donations = await getResilientData<any[]>('donations.json', []);
      if (Array.isArray(donations)) {
        const idx = donations.findIndex(
          (d: any) =>
            (id && String(d.id) === String(id)) ||
            (receipt_id && String(d.receipt_id) === String(receipt_id))
        );
        if (idx !== -1) {
          donations[idx].payment_status = 'SUCCESS';
          if (!updatedDonation) updatedDonation = donations[idx];
          await saveResilientFallback('donations.json', donations);
        }
        await recalculateStatsCards(donations);
      }
    } catch (_) {}

    if (!updatedDonation) {
      return NextResponse.json(
        { success: false, error: 'Donation record not found.' },
        { status: 404 }
      );
    }

    // Extract UTR if stored in time metadata
    let utrNumber = '';
    if (updatedDonation.time && String(updatedDonation.time).includes('|')) {
      try {
        const meta = JSON.parse(String(updatedDonation.time).split('|')[1]);
        utrNumber = meta?.qr_payment?.utr_number || '';
      } catch (_) {}
    }

    const paymentSettings = await getResilientData<any>('payment_settings.json', {});
    const emailStatus = await sendDonationNotificationEmails({
      donorName: updatedDonation.name || 'Supporter',
      donorEmail: updatedDonation.email || updatedDonation.marketing_email,
      donorPhone: updatedDonation.phone,
      donorAddress: updatedDonation.address,
      amount: updatedDonation.amount,
      causes: updatedDonation.donation_for || 'General Support',
      receiptId: updatedDonation.receipt_id || String(updatedDonation.id),
      paymentMethod: updatedDonation.payment_method || 'UPI QR',
      paymentStatus: 'SUCCESS',
      transactionDate: updatedDonation.transaction_date || 'Today',
      utrNumber,
      adminNotifyEmail: paymentSettings?.notify_admin_email,
    });

    logAuditEvent({
      eventType: 'DONATION_MUTATION',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin@kanhafoundation.org',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Verified QR Donation #${updatedDonation.id} (${updatedDonation.receipt_id})`,
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      donation: updatedDonation,
      emailStatus,
    });
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
