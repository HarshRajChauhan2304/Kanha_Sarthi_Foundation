import { NextResponse } from 'next/server';
import { getConfig, saveConfig } from '@/lib/config-storage';
import { requireAuth } from '@/lib/rbac';
import { sanitizeString } from '@/lib/sanitize';
import { logAuditEvent } from '@/lib/audit-logger';
import { getClientIp } from '@/lib/rate-limiter';

export const dynamic = 'force-dynamic';

export interface VolunteerApprovalWhatsAppSettings {
  recipient_mode: 'volunteer' | 'custom';
  custom_whatsapp_number: string;
  message_template: string;
}

const DEFAULT_SETTINGS: VolunteerApprovalWhatsAppSettings = {
  recipient_mode: 'volunteer',
  custom_whatsapp_number: '+91 8287765159',
  message_template:
    'Hello {name} ,\n\nThank you for joining as a volunteer with Kanha Sarthi Foundation! Your application has been approved. Welcome to the team! ❤️',
};

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(request, ['admin']);
    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized' },
        { status: auth.status }
      );
    }

    const stored = await getConfig<VolunteerApprovalWhatsAppSettings>(
      'volunteer_approval_whatsapp',
      DEFAULT_SETTINGS,
      'volunteer_approval_whatsapp.json'
    );

    return NextResponse.json(
      {
        success: true,
        settings: {
          ...DEFAULT_SETTINGS,
          ...(stored || {}),
        },
      },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (error: any) {
    console.error('Error loading volunteer approval WhatsApp settings:', error);
    return NextResponse.json({ success: true, settings: DEFAULT_SETTINGS });
  }
}

export async function POST(request: Request) {
  try {
    const auth = await requireAuth(request, ['admin']);
    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, error: auth.error || 'Unauthorized' },
        { status: auth.status }
      );
    }

    const body = await request.json();
    const recipient_mode = body.recipient_mode === 'custom' ? 'custom' : 'volunteer';
    const custom_whatsapp_number = sanitizeString(body.custom_whatsapp_number || '+91 8287765159', 30);
    const rawTemplate = typeof body.message_template === 'string' ? body.message_template : DEFAULT_SETTINGS.message_template;
    const message_template = rawTemplate.trim().slice(0, 2000) || DEFAULT_SETTINGS.message_template;

    const updated: VolunteerApprovalWhatsAppSettings = {
      recipient_mode,
      custom_whatsapp_number,
      message_template,
    };

    await saveConfig('volunteer_approval_whatsapp', updated, 'volunteer_approval_whatsapp.json');

    logAuditEvent({
      eventType: 'ADMIN_OPERATION',
      severity: 'info',
      actorEmail: auth.user?.email || 'admin',
      actorRole: 'admin',
      ipAddress: getClientIp(request),
      action: `Updated volunteer approval WhatsApp settings (mode: ${recipient_mode})`,
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      settings: updated,
      message: 'WhatsApp approval settings saved successfully!',
    });
  } catch (error: any) {
    console.error('Error saving volunteer approval WhatsApp settings:', error);
    return NextResponse.json(
      { success: false, error: error?.message || 'Failed to save WhatsApp settings' },
      { status: 500 }
    );
  }
}
