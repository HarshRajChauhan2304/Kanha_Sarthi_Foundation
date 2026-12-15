import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import { getResilientData } from '@/lib/db-fallback';
import { requireAuth } from '@/lib/rbac';
import {
  MonthlyScheduleRecord,
  buildMonthlyDonorWhatsAppUrl,
  getIstTodayStr,
  getMonthlyCycleInfo,
  isMonthlyDonationRecord,
  normalizeStartDateFromDonation,
  parseTimeMetaSafe,
} from '@/lib/monthly-subscriptions';

// Safely load nodemailer if available
let nodemailer: any = null;
try {
  nodemailer = require('nodemailer');
} catch (e) {}

function createTransporter() {
  if (!nodemailer) return null;
  const host = process.env.SMTP_HOST || 'smtp.gmail.com';
  const port = parseInt(process.env.SMTP_PORT || '587', 10);
  const user = process.env.SMTP_USER || process.env.EMAIL_USER;
  const pass = process.env.SMTP_PASS || process.env.EMAIL_PASS;

  if (user && pass) {
    return nodemailer.createTransport({
      host,
      port,
      secure: port === 465,
      auth: { user, pass }
    });
  }
  return null;
}

export const dynamic = 'force-dynamic';

async function isAuthorizedCronOrAdmin(request: Request) {
  const cronSecret = process.env.CRON_SECRET;
  const authHeader = request.headers.get('authorization');
  if (cronSecret && authHeader === `Bearer ${cronSecret}`) {
    return true;
  }
  const auth = await requireAuth(request, ['admin']);
  return auth.authorized;
}

export async function GET(request: Request) {
  if (!(await isAuthorizedCronOrAdmin(request))) {
    return NextResponse.json({ success: false, error: 'Unauthorized: Administrator or Cron secret required.' }, { status: 401 });
  }
  return handleMonthlyReminders();
}

export async function POST(request: Request) {
  if (!(await isAuthorizedCronOrAdmin(request))) {
    return NextResponse.json({ success: false, error: 'Unauthorized: Administrator or Cron secret required.' }, { status: 401 });
  }
  return handleMonthlyReminders();
}

async function handleMonthlyReminders() {
  try {
    const istDateStr = getIstTodayStr();
    const todayDay = parseInt(istDateStr.split('-')[2], 10);
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://kanha-foundation.org';

    // 1. Fetch donations from Supabase + resilient fallback
    let allDonations: any[] = [];
    try {
      const { data } = await supabaseAdmin.from('donations').select('*');
      if (data && data.length > 0) allDonations = data;
    } catch (_) {}

    try {
      const local = await getResilientData<any[]>('donations.json', []);
      if (Array.isArray(local)) {
        local.forEach((ld: any) => {
          if (!allDonations.some(d => String(d.id) === String(ld.id))) {
            allDonations.push(ld);
          }
        });
      }
    } catch (_) {}

    const storedSchedules = await getResilientData<MonthlyScheduleRecord[]>('monthly_schedules.json', []);
    const storedByDonationId = new Map<string, MonthlyScheduleRecord>();
    if (Array.isArray(storedSchedules)) {
      storedSchedules.forEach((s) => {
        if (s?.donation_id !== undefined && s.donation_id !== null) {
          storedByDonationId.set(String(s.donation_id), s);
        }
      });
    }

    // 2. Filter monthly donations due today (using user-selected start_date / renewalDay)
    const monthlyDonorsDue: any[] = [];
    const processedKeys = new Set<string>();

    allDonations.forEach((d) => {
      if (!isMonthlyDonationRecord(d)) return;

      const stored = storedByDonationId.get(String(d.id));
      const meta = parseTimeMetaSafe(d.time);
      const startDate = stored?.start_date || normalizeStartDateFromDonation(d);
      const renewalDayMeta = stored?.renewal_day || Number(meta?.monthly_schedule?.renewalDay) || null;
      const cycle = getMonthlyCycleInfo(startDate, renewalDayMeta);

      if (cycle.isDueToday) {
        const donorKey = `${(d.email || '').toLowerCase()}_${(d.phone || '').replace(/[^0-9]/g, '')}_${cycle.renewalDay}`;
        if (!processedKeys.has(donorKey)) {
          processedKeys.add(donorKey);

          const donorName = stored?.donor_name || d.name || 'Valued Supporter';
          const donorPhone = stored?.donor_phone || (d.phone || d.marketing_phone || '').replace(/[^0-9]/g, '');
          const donorEmail = (stored?.donor_email || d.email || d.marketing_email || '').trim().toLowerCase();
          const amount = stored?.amount || d.amount || '₹500';
          const cause = stored?.cause || d.donation_for || 'Monthly Giving Subscription';

          const waLink = buildMonthlyDonorWhatsAppUrl({
            donorName,
            donorPhone,
            amount,
            cause,
            renewalDay: cycle.renewalDay,
            nextDueDate: cycle.nextDueDate,
            siteUrl,
          });

          monthlyDonorsDue.push({
            id: d.id,
            name: donorName,
            email: donorEmail,
            phone: donorPhone,
            amount,
            cause,
            startDate: cycle.startDate,
            renewalDay: cycle.renewalDay,
            nextDueDate: cycle.nextDueDate,
            assignedVolunteerName: stored?.assigned_volunteer_name || '',
            waLink,
          });
        }
      }
    });

    // 3. Optional SMTP email dispatch
    const transporter = createTransporter();
    if (transporter) {
      for (const donor of monthlyDonorsDue) {
        if (donor.email) {
          try {
            await transporter.sendMail({
              from: `"Kanha Sarthi Foundation" <${process.env.SMTP_USER || process.env.EMAIL_USER}>`,
              to: donor.email,
              subject: `🌸 Monthly Support Renewal Reminder - Kanha Sarthi Foundation`,
              html: `
                <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 25px; border-radius: 12px; background: #0c1510; color: #ffffff; border: 1px solid #1E4D2B;">
                  <h2 style="color: #52c47c;">Namaste ${donor.name} ji,</h2>
                  <p>Today is your recurring monthly support day for <strong>Kanha Sarthi Foundation</strong>.</p>
                  <div style="background: #14281b; padding: 16px; border-radius: 8px; margin: 20px 0;">
                    <p style="margin: 0; font-size: 15px;">Monthly Contribution: <strong>${donor.amount}</strong></p>
                    <p style="margin: 5px 0 0; font-size: 13px; color: #a1a1aa;">Cause: ${donor.cause}</p>
                  </div>
                  <div style="text-align: center; margin: 25px 0;">
                    <a href="${siteUrl}/donate-monthly" style="background: #1E4D2B; color: #ffffff; padding: 12px 28px; border-radius: 25px; text-decoration: none; font-weight: bold; display: inline-block;">
                      Renew Monthly Support Now 🔁
                    </a>
                  </div>
                  <p style="font-size: 12px; color: #71717a;">Thank you for standing with underprivileged children every single month.</p>
                </div>
              `
            });
          } catch (err) {
            console.error("Failed to send renewal email to", donor.email, err);
          }
        }
      }
    }

    return NextResponse.json({
      success: true,
      todayDay: todayDay,
      totalDueToday: monthlyDonorsDue.length,
      donorsDue: monthlyDonorsDue
    });
  } catch (error: any) {
    console.error("Monthly reminder cron error:", error);
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
