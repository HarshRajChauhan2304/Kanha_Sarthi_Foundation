import { NextResponse } from 'next/server';
import { getResilientData, resilientPost } from '@/lib/db-fallback';
import { checkRateLimit, getClientIp } from '@/lib/rate-limiter';
import { sanitizeString, isValidEmail } from '@/lib/sanitize';
import { logAuditEvent } from '@/lib/audit-logger';
import { sendDonationNotificationEmails } from '@/lib/email';

export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rateCheck = checkRateLimit(`qr_submit:${clientIp}`, 25, 60 * 60 * 1000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many payment submissions. Please try again shortly.' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const {
      amount,
      name,
      email,
      phone,
      address,
      localCart,
      utrNumber,
      paymentScreenshotUrl,
    } = body;

    const numericAmount = parseFloat(String(amount));
    if (isNaN(numericAmount) || numericAmount < 1 || numericAmount > 5000000) {
      return NextResponse.json(
        { success: false, error: 'Donation amount must be between ₹1 and ₹50,00,000.' },
        { status: 400 }
      );
    }

    const cleanName = sanitizeString(name || 'Donor', 120);
    const cleanEmail = sanitizeString(email || '', 150).toLowerCase();
    const cleanPhone = sanitizeString(phone || '', 30);
    const cleanAddress = sanitizeString(address || '', 400);
    const cleanUtr = sanitizeString(utrNumber || '', 60).replace(/\s+/g, '');
    const cleanScreenshot = sanitizeString(paymentScreenshotUrl || '', 2000);

    if (!cleanEmail || !isValidEmail(cleanEmail)) {
      return NextResponse.json(
        { success: false, error: 'Please provide a valid email address for receipt delivery.' },
        { status: 400 }
      );
    }

    if (!cleanUtr || cleanUtr.length < 6) {
      return NextResponse.json(
        {
          success: false,
          error: 'Please enter a valid UTR / UPI Transaction Reference ID (minimum 6 characters).',
        },
        { status: 400 }
      );
    }

    // Duplicate UTR check to prevent duplicate submissions
    try {
      const existingDonations = await getResilientData<any[]>('donations.json', []);
      if (Array.isArray(existingDonations)) {
        const duplicate = existingDonations.find((d: any) => {
          if (!d?.time || !String(d.time).includes('|')) return false;
          try {
            const meta = JSON.parse(String(d.time).split('|')[1]);
            const prevUtr = meta?.qr_payment?.utr_number;
            return prevUtr && String(prevUtr).toLowerCase() === cleanUtr.toLowerCase();
          } catch {
            return false;
          }
        });
        if (duplicate) {
          return NextResponse.json(
            {
              success: false,
              error: `UTR / Transaction ID "${cleanUtr}" has already been submitted for receipt ${duplicate.receipt_id}.`,
            },
            { status: 409 }
          );
        }
      }
    } catch (_) {}

    const timestamp = Date.now();
    const randSuffix = Math.floor(1000 + Math.random() * 9000);
    const orderId = `QR_KF_${timestamp}_${randSuffix}`;

    const generatedDate = new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });

    const productTitles = Array.isArray(localCart)
      ? localCart
          .map((item: any) => {
            const qty = item.quantity && Number(item.quantity) > 1 ? ` (Qty: ${item.quantity})` : '';
            return `${item.title}${qty}`;
          })
          .join(', ')
      : 'General Support';

    // Impact metrics breakdown
    let birthdayCount = 0;
    let foodTotal = 0;
    let welfareTotal = 0;
    let studyKitTotal = 0;

    if (Array.isArray(localCart)) {
      localCart.forEach((item: any) => {
        const clean = item.amount ? String(item.amount).replace(/[a-zA-Z]+\.?/g, '').trim() : '0';
        const numericStr = clean.replace(/[^0-9.]/g, '');
        const amt = parseFloat(numericStr) || 0;
        const title = String(item.title || '').toLowerCase();
        const category = String(item.category || '').toLowerCase();

        const isBirthday =
          category.includes('birthday') ||
          category.includes('anniversary') ||
          category.includes('memorial') ||
          title.includes('birthday') ||
          title.includes('anniversary') ||
          title.includes('celebration');

        const isFood =
          category.includes('needy') ||
          category.includes('animal') ||
          category.includes('nature') ||
          category.includes('food') ||
          title.includes('thali') ||
          title.includes('meals') ||
          title.includes('feed') ||
          title.includes('cows') ||
          title.includes('dogs') ||
          title.includes('chara') ||
          title.includes('fodder');

        const isWelfare =
          category.includes('women') ||
          category.includes('education') ||
          category.includes('care') ||
          title.includes('study') ||
          title.includes('kit') ||
          title.includes('notebook') ||
          title.includes('education') ||
          title.includes('menstrual') ||
          title.includes('water') ||
          title.includes('girl') ||
          title.includes('child');

        const isStudyKit =
          category.includes('education') || (title.includes('study') && title.includes('kit'));

        if (isBirthday) birthdayCount += 1;
        if (isFood) foodTotal += amt;
        if (isWelfare) welfareTotal += amt;
        if (isStudyKit) studyKitTotal += amt;
      });
    }

    const mealsCount = Math.round(foodTotal / 30);
    const livesCount = Math.round(welfareTotal / 50);
    const studyKitsCount = Math.round(studyKitTotal / 150);

    const isMonthlyOrder =
      Boolean(body.monthlyStartDate) ||
      (Array.isArray(localCart) &&
        localCart.some((it: any) =>
          `${it?.frequency || ''} ${it?.title || ''} ${it?.category || ''}`.toLowerCase().includes('monthly')
        ));
    const cleanMonthlyStartDate = isMonthlyOrder
      ? (
          body.monthlyStartDate && /^\d{4}-\d{2}-\d{2}$/.test(String(body.monthlyStartDate).slice(0, 10))
            ? String(body.monthlyStartDate).slice(0, 10)
            : new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' })
        )
      : '';
    const monthlyRenewalDay = cleanMonthlyStartDate
      ? parseInt(cleanMonthlyStartDate.split('-')[2], 10) || 1
      : null;

    const metadata = {
      birthday: birthdayCount,
      meals: mealsCount,
      lives: livesCount,
      studykit: studyKitsCount,
      total: numericAmount,
      monthly_schedule: cleanMonthlyStartDate
        ? {
            startDate: cleanMonthlyStartDate,
            renewalDay: monthlyRenewalDay,
            status: 'Active',
          }
        : null,
      marketing: {
        receiveMarketing: !!body.receiveMarketing,
        marketingPhone: body.receiveMarketing ? sanitizeString(body.marketingPhone || '', 30) : '',
        marketingEmail: body.receiveMarketing
          ? sanitizeString(body.marketingEmail || cleanEmail, 150)
          : '',
      },
      customisation:
        numericAmount >= 700
          ? {
              isAnonymous: !!body.isAnonymous,
              printedName: body.isAnonymous ? '' : sanitizeString(body.printedName || '', 120),
              deliveryDate: body.isAnonymous ? '' : sanitizeString(body.deliveryDate || '', 40),
              photoUrl: body.isAnonymous ? '' : sanitizeString(body.customPhotoUrl || '', 2000),
              videoWish: body.isAnonymous ? '' : sanitizeString(body.videoWish || '', 120),
              instagramId: body.isAnonymous ? '' : sanitizeString(body.instagramId || '', 80),
              isGift: body.isAnonymous ? false : !!body.isGift,
              giftMessage: body.isAnonymous ? '' : body.isGift ? sanitizeString(body.giftMessage || '', 300) : '',
              isOtherRequest: body.isAnonymous ? false : !!body.isOtherRequest,
              otherRequestText: body.isAnonymous
                ? ''
                : body.isOtherRequest
                  ? sanitizeString(body.otherRequestText || '', 300)
                  : '',
            }
          : null,
      qr_payment: {
        utr_number: cleanUtr,
        payment_screenshot: cleanScreenshot,
        submitted_at: new Date().toISOString(),
      },
    };

    const timePayload = `${generatedDate}|${JSON.stringify(metadata)}`;
    const formattedAmount = `₹${numericAmount.toLocaleString('en-IN')}`;

    const dbPayload = {
      name: cleanName || 'Anonymous',
      address: cleanAddress,
      email: cleanEmail,
      phone: cleanPhone,
      amount: formattedAmount,
      time: timePayload,
      donation_for: productTitles || 'General Support',
      is_anonymous: !!body.isAnonymous,
      printed_name: body.isAnonymous ? '' : sanitizeString(body.printedName || '', 120),
      delivery_date: body.isAnonymous ? '' : sanitizeString(body.deliveryDate || cleanMonthlyStartDate || '', 40),
      photo_url: body.isAnonymous
        ? cleanScreenshot
        : sanitizeString(body.customPhotoUrl || cleanScreenshot || '', 2000),
      video_wish: body.isAnonymous ? '' : sanitizeString(body.videoWish || '', 120),
      instagram_id: body.isAnonymous ? '' : sanitizeString(body.instagramId || '', 80),
      is_gift: body.isAnonymous ? false : !!body.isGift,
      gift_message: body.isAnonymous ? '' : body.isGift ? sanitizeString(body.giftMessage || '', 300) : '',
      is_other_request: body.isAnonymous ? false : !!body.isOtherRequest,
      other_request_text: body.isAnonymous
        ? ''
        : body.isOtherRequest
          ? sanitizeString(body.otherRequestText || '', 300)
          : '',
      receive_marketing: !!body.receiveMarketing,
      marketing_phone: body.receiveMarketing ? sanitizeString(body.marketingPhone || '', 30) : '',
      marketing_email: body.receiveMarketing
        ? sanitizeString(body.marketingEmail || cleanEmail, 150)
        : '',
      is_dedicated: !!body.isDedicated,
      dedicated_to: body.isDedicated ? sanitizeString(body.dedicatedTo || '', 120) : '',
      dedication_msg: body.isDedicated ? sanitizeString(body.dedicationMsg || '', 300) : '',
      receipt_id: orderId,
      transaction_date: generatedDate,
      payment_method: 'UPI QR',
      payment_status: 'PENDING_VERIFICATION',
    };

    const saved = await resilientPost({
      table: 'donations',
      fallbackFile: 'donations.json',
      bodyData: dbPayload,
    });

    // Fetch payment settings for admin notify email
    const paymentSettings = await getResilientData<any>('payment_settings.json', {});
    const host = request.headers.get('host') || 'kanha-foundation-seven.vercel.app';
    const protocol = host.includes('localhost') ? 'http' : 'https';
    const originUrl = process.env.NEXT_PUBLIC_SITE_URL || `${protocol}://${host}`;

    // Send confirmation email to donor + notification email to admin
    const emailStatus = await sendDonationNotificationEmails({
      donorName: cleanName,
      donorEmail: cleanEmail,
      donorPhone: cleanPhone,
      donorAddress: cleanAddress,
      amount: formattedAmount,
      causes: productTitles || 'General Support',
      receiptId: orderId,
      paymentMethod: 'UPI QR',
      paymentStatus: 'PENDING_VERIFICATION',
      transactionDate: generatedDate,
      utrNumber: cleanUtr,
      paymentScreenshotUrl: cleanScreenshot,
      adminNotifyEmail: paymentSettings?.notify_admin_email,
      siteUrl: originUrl,
    });

    logAuditEvent({
      eventType: 'DONATION_MUTATION',
      severity: 'info',
      actorEmail: cleanEmail,
      actorRole: 'user',
      ipAddress: clientIp,
      action: `UPI QR Donation submitted (${formattedAmount}) | Order: ${orderId} | UTR: ${cleanUtr}`,
      details: {
        orderId,
        amount: formattedAmount,
        utrNumber: cleanUtr,
        donorEmailSent: emailStatus.donorEmailSent,
        adminEmailSent: emailStatus.adminEmailSent,
      },
      status: 'SUCCESS',
    });

    return NextResponse.json({
      success: true,
      order_id: orderId,
      donation: saved.item || dbPayload,
      emailStatus,
    });
  } catch (error: any) {
    console.error('QR payment submission error:', error);
    return NextResponse.json(
      { success: false, error: error.message || 'Failed to process QR payment.' },
      { status: 500 }
    );
  }
}
