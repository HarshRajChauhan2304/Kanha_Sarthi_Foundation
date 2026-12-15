import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getResilientData, resilientPut } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { resolveMemberAccess } from '@/lib/ngo-roles-server';
import { sendDonationNotificationEmails } from '@/lib/email';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';

export const dynamic = 'force-dynamic';

/**
 * POST /api/admin/donations/receipt
 * Allows Admin (or member with 'view_donations') to generate/ensure an official 80G receipt ID
 * for any donation record and optionally email the receipt to the donor.
 */
export async function POST(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized || !auth.user) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Authentication required.' },
      { status: auth.status }
    );
  }

  const access = await resolveMemberAccess(auth.user);
  if (!access.isAdmin && !access.hasPermission('view_donations')) {
    return NextResponse.json(
      { success: false, error: 'Forbidden: Donations receipt access required.' },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const { id, send_email, donor_email } = body;

    if (id === undefined || id === null || id === '') {
      return NextResponse.json(
        { success: false, error: 'Donation ID is required.' },
        { status: 400 }
      );
    }

    let donation: any = null;
    const numericId = Number(id);
    if (!isNaN(numericId) && numericId <= 2147483647) {
      try {
        const { data } = await supabaseAdmin
          .from('donations')
          .select('*')
          .eq('id', numericId)
          .maybeSingle();
        if (data) donation = data;
      } catch {}
    }

    const resList = await getResilientData<any[]>('donations.json', []);
    const resMatch = Array.isArray(resList)
      ? resList.find((d: any) => String(d?.id) === String(id))
      : null;

    if (donation && resMatch) {
      donation = { ...resMatch, ...donation };
    } else if (!donation && resMatch) {
      donation = resMatch;
    }

    if (!donation) {
      return NextResponse.json(
        { success: false, error: 'Donation record not found.' },
        { status: 404 }
      );
    }

    const existingReceiptId = String(donation.receipt_id || '').trim();
    const receiptId =
      existingReceiptId ||
      `KSF-80G-${String(donation.id).replace(/[^a-zA-Z0-9]/g, '')}-${Date.now().toString().slice(-4)}`;

    const txDate =
      String(donation.transaction_date || '').trim() ||
      (donation.created_at
        ? new Date(donation.created_at).toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          })
        : new Date().toLocaleDateString('en-IN', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          }));

    const resolvedEmail = String(donor_email || donation.email || donation.marketing_email || '').trim();

    if (!existingReceiptId || !donation.transaction_date || (donor_email && !donation.email)) {
      const updatePayload: Record<string, any> = {
        receipt_id: receiptId,
        transaction_date: txDate,
        payment_method: donation.payment_method || 'UPI / Direct',
        payment_status: donation.payment_status || 'SUCCESS',
      };
      if (resolvedEmail && !donation.email) {
        updatePayload.email = resolvedEmail;
      }

      const putRes = await resilientPut({
        table: 'donations',
        idOrKey: id,
        fallbackFile: 'donations.json',
        bodyData: updatePayload,
      });

      donation = {
        ...donation,
        ...updatePayload,
        ...(putRes.item || {}),
        receipt_id: receiptId,
        transaction_date: txDate,
      };
    }

    let emailSent = false;
    if (send_email) {
      if (!resolvedEmail) {
        return NextResponse.json(
          { success: false, error: 'Donor email address is missing on this donation record.' },
          { status: 400 }
        );
      }

      const paymentSettings = await getResilientData<any>('payment_settings.json', {});
      const mailRes = await sendDonationNotificationEmails({
        donorName: donation.name || 'Valued Supporter',
        donorEmail: resolvedEmail,
        donorPhone: donation.phone || donation.marketing_phone,
        donorAddress: donation.address,
        amount: donation.amount || '₹0',
        causes: donation.donation_for || 'General Support',
        receiptId,
        paymentMethod: donation.payment_method || 'UPI / Direct',
        paymentStatus: donation.payment_status || 'SUCCESS',
        transactionDate: txDate,
        adminNotifyEmail: paymentSettings?.notify_admin_email,
      });
      emailSent = Boolean(mailRes?.donorEmailSent);
    }

    logAuditEvent({
      eventType: 'DONATION_MUTATION',
      severity: 'info',
      actorEmail: auth.user.email || 'admin',
      actorRole: access.isAdmin ? 'admin' : access.ngoRole || 'volunteer',
      ipAddress: getClientIp(request),
      action: `${send_email ? 'Generated & emailed' : 'Generated'} 80G receipt (${receiptId}) for donor ${donation.name || '#' + id}`,
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      donation,
      receiptId,
      receiptUrl: `/donate/receipt?order_id=${encodeURIComponent(receiptId)}`,
      emailSent,
    });
  } catch (err: any) {
    return NextResponse.json({ success: false, error: err.message }, { status: 500 });
  }
}
