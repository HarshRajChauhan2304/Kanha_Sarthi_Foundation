import nodemailer from 'nodemailer';

export interface EmailSendResult {
  sent: boolean;
  provider?: 'resend' | 'smtp' | 'none';
  error?: string;
}

export function isEmailServiceConfigured(): boolean {
  const smtpUser = process.env.SMTP_USER || process.env.EMAIL_USER;
  const smtpPass = process.env.SMTP_PASS || process.env.EMAIL_PASS;
  const resendKey = process.env.RESEND_API_KEY;
  return Boolean((smtpUser && smtpPass) || resendKey);
}

export function getConfiguredSenderEmail(): string {
  return (
    process.env.RESEND_FROM_EMAIL ||
    process.env.SMTP_USER ||
    process.env.EMAIL_USER ||
    'kanhasarthifoundation223@gmail.com'
  );
}

/**
 * Dispatches an email via Resend API or Nodemailer SMTP using server environment variables.
 */
export async function sendEmail({
  to,
  subject,
  html,
  text,
}: {
  to: string;
  subject: string;
  html: string;
  text?: string;
}): Promise<EmailSendResult> {
  const cleanTo = (to || '').trim();
  if (!cleanTo || !cleanTo.includes('@')) {
    return { sent: false, provider: 'none', error: 'Invalid recipient email address.' };
  }

  // 1. Try Resend API if configured
  const resendKey = process.env.RESEND_API_KEY;
  if (resendKey) {
    try {
      const fromEmail =
        process.env.RESEND_FROM_EMAIL ||
        'Kanha Sarthi Foundation <onboarding@resend.dev>';
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromEmail,
          to: [cleanTo],
          subject,
          html,
          ...(text ? { text } : {}),
        }),
      });
      if (res.ok) {
        return { sent: true, provider: 'resend' };
      }
      const errTxt = await res.text();
      console.warn('Resend email dispatch error:', errTxt);
    } catch (err: any) {
      console.warn('Resend email exception:', err?.message);
    }
  }

  // 2. Try Nodemailer SMTP if configured
  const smtpUser = process.env.SMTP_USER || process.env.EMAIL_USER;
  const smtpPass = process.env.SMTP_PASS || process.env.EMAIL_PASS;
  if (smtpUser && smtpPass) {
    try {
      const host = process.env.SMTP_HOST || 'smtp.gmail.com';
      const port = parseInt(process.env.SMTP_PORT || '587', 10);
      const transporter = nodemailer.createTransport({
        host,
        port,
        secure: port === 465,
        auth: {
          user: smtpUser,
          pass: smtpPass,
        },
      });

      await transporter.sendMail({
        from: `"Kanha Sarthi Foundation" <${smtpUser}>`,
        to: cleanTo,
        subject,
        html,
        ...(text ? { text } : {}),
      });

      return { sent: true, provider: 'smtp' };
    } catch (smtpErr: any) {
      console.error('SMTP email dispatch error:', smtpErr?.message || smtpErr);
      return {
        sent: false,
        provider: 'smtp',
        error: smtpErr?.message || 'SMTP send failed',
      };
    }
  }

  return {
    sent: false,
    provider: 'none',
    error: 'Email service credentials (SMTP_USER/SMTP_PASS or RESEND_API_KEY) are not configured on server.',
  };
}

/**
 * Sends donation confirmation email to donor + alert email to NGO admin.
 */
export async function sendDonationNotificationEmails({
  donorName,
  donorEmail,
  donorPhone,
  donorAddress,
  amount,
  causes,
  receiptId,
  paymentMethod,
  paymentStatus,
  transactionDate,
  utrNumber,
  paymentScreenshotUrl,
  adminNotifyEmail,
  siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://kanha-foundation-seven.vercel.app',
}: {
  donorName: string;
  donorEmail?: string;
  donorPhone?: string;
  donorAddress?: string;
  amount: string;
  causes: string;
  receiptId: string;
  paymentMethod: string;
  paymentStatus: string;
  transactionDate: string;
  utrNumber?: string;
  paymentScreenshotUrl?: string;
  adminNotifyEmail?: string;
  siteUrl?: string;
}): Promise<{
  donorEmailSent: boolean;
  adminEmailSent: boolean;
  configured: boolean;
  errors: string[];
}> {
  const configured = isEmailServiceConfigured();
  const errors: string[] = [];
  let donorEmailSent = false;
  let adminEmailSent = false;

  const isVerified = paymentStatus === 'SUCCESS';
  const receiptLink = `${siteUrl}/donate/receipt?order_id=${encodeURIComponent(receiptId)}`;
  const statusBadge = isVerified
    ? 'VERIFIED ✅'
    : 'PAYMENT DETAILS RECEIVED (Verification in Progress) ⏳';

  // 1. Send Donor Confirmation Email
  if (donorEmail && donorEmail.includes('@')) {
    const donorHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border-radius: 16px; background: #0c1510; color: #ffffff; border: 1px solid #1E4D2B;">
        <div style="text-align: center; border-bottom: 1px solid #1E4D2B; padding-bottom: 16px; margin-bottom: 20px;">
          <h2 style="color: #52c47c; margin: 0; font-size: 22px;">Kanha Sarthi Foundation</h2>
          <p style="color: #a1a1aa; font-size: 12px; margin: 4px 0 0;">Donation Confirmation & 80G Receipt Details</p>
        </div>

        <p style="font-size: 15px; margin: 0 0 12px;">Namaste <strong>${donorName || 'Valued Supporter'}</strong> ji,</p>
        <p style="font-size: 13px; color: #d4d4d8; line-height: 1.6;">
          Thank you for your generous contribution towards Kanha Sarthi Foundation. ${
            isVerified
              ? 'Your donation has been verified and recorded successfully.'
              : 'We have received your UPI QR payment details and our team is verifying the transaction with our bank.'
          }
        </p>

        <div style="background: #14281b; padding: 16px; border-radius: 12px; margin: 20px 0; border: 1px solid #1E4D2B;">
          <table style="width: 100%; border-collapse: collapse; font-size: 13px; color: #e4e4e7;">
            <tr><td style="padding: 6px 0; color: #a1a1aa;">Amount:</td><td style="padding: 6px 0; text-align: right; font-weight: bold; color: #F3A61E;">${amount}</td></tr>
            <tr><td style="padding: 6px 0; color: #a1a1aa;">Receipt / Order ID:</td><td style="padding: 6px 0; text-align: right; font-family: monospace;">${receiptId}</td></tr>
            <tr><td style="padding: 6px 0; color: #a1a1aa;">Payment Method:</td><td style="padding: 6px 0; text-align: right;">${paymentMethod}</td></tr>
            ${utrNumber ? `<tr><td style="padding: 6px 0; color: #a1a1aa;">UTR / Reference ID:</td><td style="padding: 6px 0; text-align: right; font-family: monospace;">${utrNumber}</td></tr>` : ''}
            <tr><td style="padding: 6px 0; color: #a1a1aa;">Status:</td><td style="padding: 6px 0; text-align: right; color: #52c47c; font-weight: bold;">${statusBadge}</td></tr>
            <tr><td style="padding: 6px 0; color: #a1a1aa;">Date:</td><td style="padding: 6px 0; text-align: right;">${transactionDate}</td></tr>
            <tr><td style="padding: 6px 0; color: #a1a1aa; vertical-align: top;">Cause(s):</td><td style="padding: 6px 0; text-align: right;">${causes}</td></tr>
          </table>
        </div>

        <div style="text-align: center; margin: 24px 0;">
          <a href="${receiptLink}" style="background: #1E4D2B; color: #ffffff; padding: 12px 28px; border-radius: 25px; text-decoration: none; font-weight: bold; font-size: 13px; display: inline-block; border: 1px solid #52c47c;">
            View & Download Digital Receipt ↗
          </a>
        </div>

        <p style="font-size: 11px; color: #71717a; text-align: center; margin-top: 20px;">
          Kanha Sarthi Foundation • Greater Noida, U.P. • Contact: +91 82587765159
        </p>
      </div>
    `;

    const resDonor = await sendEmail({
      to: donorEmail,
      subject: isVerified
        ? `✅ 80G Donation Receipt (${amount}) - Kanha Sarthi Foundation`
        : `🙏 Donation Payment Received (${amount}) - Kanha Sarthi Foundation`,
      html: donorHtml,
    });
    donorEmailSent = resDonor.sent;
    if (!resDonor.sent && resDonor.error) errors.push(`Donor Email: ${resDonor.error}`);
  }

  // 2. Send Admin Alert Email
  const targetAdminEmail =
    (adminNotifyEmail && adminNotifyEmail.includes('@') ? adminNotifyEmail.trim() : '') ||
    process.env.ADMIN_NOTIFY_EMAIL ||
    process.env.SMTP_USER ||
    process.env.EMAIL_USER ||
    'kanhasarthifoundation223@gmail.com';

  if (targetAdminEmail) {
    const adminHtml = `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: 0 auto; padding: 24px; border-radius: 14px; background: #111827; color: #f9fafb; border: 1px solid #374151;">
        <h2 style="color: #F3A61E; margin-top: 0;">🔔 New Donation Alert (${paymentMethod})</h2>
        <p style="font-size: 13px; color: #d1d5db;">A donor has completed a donation payment on Kanha Sarthi Foundation.</p>

        <div style="background: #1f2937; padding: 16px; border-radius: 10px; margin: 16px 0;">
          <p style="margin: 4px 0;"><strong>Donor Name:</strong> ${donorName || 'Anonymous'}</p>
          <p style="margin: 4px 0;"><strong>Email:</strong> ${donorEmail || 'N/A'}</p>
          <p style="margin: 4px 0;"><strong>Phone:</strong> ${donorPhone || 'N/A'}</p>
          <p style="margin: 4px 0;"><strong>Address:</strong> ${donorAddress || 'N/A'}</p>
          <p style="margin: 4px 0;"><strong>Amount:</strong> <span style="color: #52c47c; font-weight: bold;">${amount}</span></p>
          <p style="margin: 4px 0;"><strong>Causes:</strong> ${causes}</p>
          <p style="margin: 4px 0;"><strong>Receipt ID:</strong> <code>${receiptId}</code></p>
          ${utrNumber ? `<p style="margin: 4px 0;"><strong>UTR / Transaction ID:</strong> <code style="color: #F3A61E;">${utrNumber}</code></p>` : ''}
          <p style="margin: 4px 0;"><strong>Status:</strong> ${statusBadge}</p>
          <p style="margin: 4px 0;"><strong>Date:</strong> ${transactionDate}</p>
          ${paymentScreenshotUrl ? `<p style="margin: 8px 0 0;"><a href="${paymentScreenshotUrl}" style="color: #60a5fa;">View Payment Screenshot ↗</a></p>` : ''}
        </div>

        <div style="text-align: center; margin-top: 20px;">
          <a href="${siteUrl}/admin/donations" style="background: #F3A61E; color: #000000; padding: 10px 22px; border-radius: 8px; text-decoration: none; font-weight: bold; font-size: 12px; display: inline-block;">
            Open Admin Donations Dashboard ↗
          </a>
        </div>
      </div>
    `;

    const resAdmin = await sendEmail({
      to: targetAdminEmail,
      subject: `💰 New ${paymentMethod} Donation: ${amount} by ${donorName || 'Donor'} (${receiptId})`,
      html: adminHtml,
    });
    adminEmailSent = resAdmin.sent;
    if (!resAdmin.sent && resAdmin.error) errors.push(`Admin Email: ${resAdmin.error}`);
  }

  return {
    donorEmailSent,
    adminEmailSent,
    configured,
    errors,
  };
}
