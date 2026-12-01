import { NextResponse } from 'next/server';
import { getResilientData, saveResilientFallback } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import { sanitizeString } from '@/lib/sanitize';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';
import {
  isEmailServiceConfigured,
  getConfiguredSenderEmail,
  sendEmail,
} from '@/lib/email';

export const dynamic = 'force-dynamic';

export interface PaymentSettings {
  active_gateway: 'qr' | 'cashfree' | 'both';
  qr_code_url: string;
  upi_id: string;
  account_name: string;
  payment_instructions: string;
  notify_admin_email?: string;
}

const DEFAULT_SETTINGS: PaymentSettings = {
  active_gateway: 'qr',
  qr_code_url: '',
  upi_id: '',
  account_name: 'Kanha Sarthi Foundation',
  payment_instructions:
    'Scan the QR code with Google Pay, PhonePe, Paytm, or any UPI app. After completing payment, enter your 12-digit UTR / Transaction ID and click Confirm Payment.',
  notify_admin_email: 'kanhasarthifoundation223@gmail.com',
};

export async function GET(request: Request) {
  try {
    const stored = await getResilientData<PaymentSettings>(
      'payment_settings.json',
      DEFAULT_SETTINGS
    );
    const settings: PaymentSettings = {
      ...DEFAULT_SETTINGS,
      ...(stored || {}),
    };

    // Check if caller is admin to decide whether to include admin-only diagnostic metadata
    const auth = await requireAuth(request, ['admin']);
    if (auth.authorized) {
      return NextResponse.json({
        success: true,
        settings,
        emailConfigured: isEmailServiceConfigured(),
        smtpSenderEmail: getConfiguredSenderEmail(),
      });
    }

    // Public checkout view omits admin notification email
    return NextResponse.json({
      success: true,
      settings: {
        active_gateway: settings.active_gateway,
        qr_code_url: settings.qr_code_url,
        upi_id: settings.upi_id,
        account_name: settings.account_name,
        payment_instructions: settings.payment_instructions,
      },
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to load payment settings' },
      { status: 500 }
    );
  }
}

async function handleSaveOrTest(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    return NextResponse.json(
      { success: false, error: auth.error || 'Administrator privileges required.' },
      { status: auth.status }
    );
  }

  try {
    const body = await request.json();

    // Test email delivery action
    if (body?.action === 'test_email') {
      const targetEmail = sanitizeString(body.to || '', 150);
      if (!targetEmail || !targetEmail.includes('@')) {
        return NextResponse.json(
          { success: false, error: 'Please provide a valid email address to test.' },
          { status: 400 }
        );
      }

      const result = await sendEmail({
        to: targetEmail,
        subject: '✅ Test Email - Kanha Sarthi Foundation Payment Notifications',
        html: `
          <div style="font-family: Arial, sans-serif; padding: 20px; border-radius: 12px; background: #0c1510; color: #fff; border: 1px solid #1E4D2B;">
            <h2 style="color: #52c47c; margin-top: 0;">Email Delivery Active ✅</h2>
            <p>Your Kanha Sarthi Foundation email notification setup is working correctly. Donors and Admin will receive payment confirmations automatically.</p>
          </div>
        `,
      });

      return NextResponse.json({
        success: result.sent,
        provider: result.provider,
        error: result.error,
        message: result.sent
          ? `Test email delivered successfully to ${targetEmail}!`
          : result.error || 'Email service is not configured yet.',
      });
    }

    const existing = await getResilientData<PaymentSettings>(
      'payment_settings.json',
      DEFAULT_SETTINGS
    );

    const rawGateway = String(body.active_gateway || existing.active_gateway || 'qr');
    const active_gateway: 'qr' | 'cashfree' | 'both' =
      rawGateway === 'cashfree' || rawGateway === 'both' ? rawGateway : 'qr';

    const updated: PaymentSettings = {
      active_gateway,
      qr_code_url: sanitizeString(body.qr_code_url ?? existing.qr_code_url ?? '', 2000),
      upi_id: sanitizeString(body.upi_id ?? existing.upi_id ?? '', 120),
      account_name: sanitizeString(
        body.account_name ?? existing.account_name ?? 'Kanha Sarthi Foundation',
        120
      ),
      payment_instructions: sanitizeString(
        body.payment_instructions ??
          existing.payment_instructions ??
          DEFAULT_SETTINGS.payment_instructions,
        800
      ),
      notify_admin_email: sanitizeString(
        body.notify_admin_email ?? existing.notify_admin_email ?? '',
        150
      ),
    };

    await saveResilientFallback('payment_settings.json', updated);

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin@kanhafoundation.org',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Updated payment gateway & QR settings (mode: ${active_gateway})`,
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      settings: updated,
      emailConfigured: isEmailServiceConfigured(),
      smtpSenderEmail: getConfiguredSenderEmail(),
    });
  } catch (error: any) {
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to update payment settings' },
      { status: 500 }
    );
  }
}

export async function POST(request: Request) {
  return handleSaveOrTest(request);
}

export async function PUT(request: Request) {
  return handleSaveOrTest(request);
}
