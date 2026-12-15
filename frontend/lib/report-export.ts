import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import {
  EventAttendanceRecord,
  FoundationEvent,
  LeaveRequestRecord,
  enumerateEventDates,
  formatEventDate,
  resolveAttendanceVerification,
} from './events-attendance';
import { StudyAttendanceRecord, StudyKitStudent } from './study-attendance';

function formatShortDate(dateStr?: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(dateStr);
  if (Number.isNaN(parsed.getTime())) return String(dateStr);
  return parsed.toLocaleDateString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function getCleanFilenameStamp(): string {
  return new Date().toISOString().slice(0, 10);
}

function stripNonAsciiForPdf(val: unknown): string {
  // Built-in jsPDF Helvetica font only reliably renders ASCII / Latin-1; strip emojis to avoid broken glyphs
  return String(val ?? '')
    .replace(/₹/g, 'Rs. ')
    .replace(/[^\x20-\x7E\n]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

// ======================= BENEFICIARIES PDF EXPORTS (ADMIN ONLY) =======================

export interface ExportableBeneficiary {
  id: number | string;
  beneficiary_name?: string;
  children?: { name?: string }[];
  father_name?: string;
  mother_name?: string;
  parents_name?: string;
  age?: string;
  cause_type?: string;
  cause_title?: string;
  causes_donated?: string[];
  phone?: string;
  email?: string;
  address?: string;
  aadhar_number?: string;
  father_aadhar_number?: string;
  verification_status?: string;
  is_verified?: boolean;
  verified_by?: string;
  verified_at?: string;
  verification_notes?: string;
  added_by_role?: string;
  added_by_name?: string;
  added_by_email?: string;
  benefit_records?: { url?: string; date?: string }[];
  donation_pics?: string[];
  donation_pic_url?: string;
  created_at?: string;
}

function resolveBeneficiaryFields(b: ExportableBeneficiary) {
  const name = b.beneficiary_name || b.children?.[0]?.name || b.father_name || 'Beneficiary';
  const guardian = b.parents_name || b.father_name || b.mother_name || '-';
  const cause = b.cause_title || b.causes_donated?.[0] || b.cause_type || 'General Relief';
  const aadhaar = b.aadhar_number || b.father_aadhar_number || 'Not provided';
  const rawStatus = String(b.verification_status || '').trim().toLowerCase();
  const status =
    rawStatus === 'verified' || rawStatus === 'approved'
      ? 'Verified'
      : rawStatus === 'rejected'
      ? 'Rejected'
      : rawStatus === 'pending'
      ? 'Pending'
      : b.is_verified === true
      ? 'Verified'
      : b.is_verified === false || String(b.added_by_role || '').toLowerCase() === 'volunteer'
      ? 'Pending'
      : 'Verified';
  const addedBy =
    b.added_by_role === 'volunteer'
      ? `Volunteer${b.added_by_name ? ` (${b.added_by_name})` : ''}`
      : 'Admin';
  const photosCount = Array.isArray(b.benefit_records) && b.benefit_records.length > 0
    ? b.benefit_records.length
    : Array.isArray(b.donation_pics) && b.donation_pics.length > 0
    ? b.donation_pics.length
    : b.donation_pic_url
    ? 1
    : 0;

  return {
    name,
    age: b.age || '-',
    guardian,
    cause,
    phone: b.phone || '-',
    email: b.email || '-',
    address: b.address || '-',
    aadhaar,
    status,
    addedBy,
    photosCount,
    createdAt: formatShortDate(b.created_at),
  };
}

export function exportBeneficiariesPDF(
  records: ExportableBeneficiary[],
  scopeLabel = 'All Records'
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const generatedAt = new Date().toLocaleString('en-IN');
  const verifiedCount = records.filter((r) => resolveBeneficiaryFields(r).status === 'Verified').length;
  const pendingCount = records.filter((r) => resolveBeneficiaryFields(r).status === 'Pending').length;

  doc.setFillColor(30, 77, 43);
  doc.rect(0, 0, 297, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('KANHA SARTHI FOUNDATION - BENEFICIARIES REGISTRY REPORT', 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Scope: ${stripNonAsciiForPdf(scopeLabel)}  |  Total: ${records.length}  |  Verified: ${verifiedCount}  |  Pending: ${pendingCount}  |  Generated: ${stripNonAsciiForPdf(generatedAt)}`,
    14,
    18
  );

  const rows = records.map((b, idx) => {
    const f = resolveBeneficiaryFields(b);
    return [
      String(idx + 1),
      stripNonAsciiForPdf(f.name),
      stripNonAsciiForPdf(f.age),
      stripNonAsciiForPdf(f.cause),
      stripNonAsciiForPdf(f.guardian),
      stripNonAsciiForPdf(`${f.phone}${f.email !== '-' ? `\n${f.email}` : ''}`),
      stripNonAsciiForPdf(f.address),
      stripNonAsciiForPdf(f.aadhaar),
      stripNonAsciiForPdf(`${f.status}\n(${f.addedBy})`),
      `${f.photosCount}`,
    ];
  });

  autoTable(doc, {
    startY: 29,
    head: [[
      'S.No.',
      'Beneficiary',
      'Age',
      'Cause / Program',
      'Parents / Guardian',
      'Contact',
      'Address',
      'Aadhaar',
      'Verification',
      'Pics',
    ]],
    body: rows,
    styles: { fontSize: 7.5, cellPadding: 2.2, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 250, 247] },
    columnStyles: {
      0: { cellWidth: 11 },
      1: { cellWidth: 30 },
      2: { cellWidth: 12 },
      3: { cellWidth: 28 },
      4: { cellWidth: 28 },
      5: { cellWidth: 34 },
      6: { cellWidth: 48 },
      7: { cellWidth: 26 },
      8: { cellWidth: 32 },
      9: { cellWidth: 11, halign: 'center' },
    },
    didDrawPage: (data) => {
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(7.5);
      doc.setTextColor(120, 120, 120);
      doc.text(
        `Confidential NGO Beneficiary Registry - Kanha Sarthi Foundation | Page ${data.pageNumber}`,
        14,
        pageHeight - 6
      );
    },
  });

  doc.save(`Kanha_Sarthi_Beneficiaries_${getCleanFilenameStamp()}.pdf`);
}

export function exportSingleBeneficiaryPDF(b: ExportableBeneficiary): void {
  const f = resolveBeneficiaryFields(b);
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });

  doc.setFillColor(30, 77, 43);
  doc.rect(0, 0, 210, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('KANHA SARTHI FOUNDATION', 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Beneficiary Profile Record #${b.id}  |  Generated: ${stripNonAsciiForPdf(new Date().toLocaleString('en-IN'))}`, 14, 18);

  const detailRows = [
    ['Beneficiary Name', stripNonAsciiForPdf(f.name)],
    ['Age', stripNonAsciiForPdf(f.age)],
    ['Cause / Program', stripNonAsciiForPdf(f.cause)],
    ['Parents / Guardian', stripNonAsciiForPdf(f.guardian)],
    ['Phone Number', stripNonAsciiForPdf(f.phone)],
    ['Email Address', stripNonAsciiForPdf(f.email)],
    ['Physical Address', stripNonAsciiForPdf(f.address)],
    ['Aadhaar Number', stripNonAsciiForPdf(f.aadhaar)],
    ['Verification Status', stripNonAsciiForPdf(f.status)],
    ['Added By', stripNonAsciiForPdf(f.addedBy)],
    ['Verified By', stripNonAsciiForPdf(b.verified_by || (f.status === 'Pending' ? 'Awaiting Admin' : '-'))],
    ['Verification Notes', stripNonAsciiForPdf(b.verification_notes || '-')],
    ['Proof Photos Uploaded', `${f.photosCount} photo(s)`],
  ];

  autoTable(doc, {
    startY: 32,
    head: [['Field', 'Details']],
    body: detailRows,
    styles: { fontSize: 9.5, cellPadding: 3.5, overflow: 'linebreak' },
    headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 55, fontStyle: 'bold' },
      1: { cellWidth: 127 },
    },
  });

  const safeName = stripNonAsciiForPdf(f.name).replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Record';
  doc.save(`Beneficiary_${safeName}_${b.id}.pdf`);
}

// ======================= DONORS / DONATIONS PDF EXPORTS (ADMIN ONLY) =======================

export interface ExportableDonation {
  id: number | string;
  name: string;
  amount: string;
  donation_for?: string;
  cause?: string;
  email?: string;
  phone?: string;
  address?: string;
  payment_method?: string;
  payment_status?: string;
  receipt_id?: string;
  utr?: string;
  transaction_id?: string;
  created_at?: string;
  transaction_date?: string;
}

function parseAmountNum(amountStr?: string): number {
  const clean = String(amountStr || '').replace(/[^0-9.]/g, '');
  return parseFloat(clean) || 0;
}

export function exportDonationsPDF(
  records: ExportableDonation[],
  scopeLabel = 'All Donations'
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const generatedAt = new Date().toLocaleString('en-IN');
  const totalAmount = records.reduce((sum, d) => sum + parseAmountNum(d.amount), 0);

  doc.setFillColor(30, 77, 43);
  doc.rect(0, 0, 297, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('KANHA SARTHI FOUNDATION - DONORS & DONATIONS REPORT', 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Scope: ${stripNonAsciiForPdf(scopeLabel)}  |  Records: ${records.length}  |  Total Raised: Rs. ${totalAmount.toLocaleString('en-IN')}  |  Generated: ${stripNonAsciiForPdf(generatedAt)}`,
    14,
    18
  );

  const rows = records.map((d, idx) => {
    const amt = parseAmountNum(d.amount);
    const contact = [d.phone, d.email].filter(Boolean).join('\n') || '-';
    const ref = [d.payment_method, d.utr || d.receipt_id || d.transaction_id, d.payment_status]
      .filter(Boolean)
      .join(' | ') || '-';
    return [
      String(idx + 1),
      stripNonAsciiForPdf(formatShortDate(d.created_at || d.transaction_date)),
      stripNonAsciiForPdf(d.name || 'Donor'),
      stripNonAsciiForPdf(contact),
      stripNonAsciiForPdf(d.donation_for || d.cause || 'General Cause'),
      stripNonAsciiForPdf(d.address || '-'),
      stripNonAsciiForPdf(ref),
      `Rs. ${amt.toLocaleString('en-IN')}`,
    ];
  });

  autoTable(doc, {
    startY: 29,
    head: [[
      'S.No.',
      'Date',
      'Donor Name',
      'Contact Details',
      'Cause',
      'Address / City',
      'Payment / Ref',
      'Amount',
    ]],
    body: rows,
    foot: [[
      '',
      '',
      'TOTAL',
      `${records.length} Contributions`,
      '',
      '',
      '',
      `Rs. ${totalAmount.toLocaleString('en-IN')}`,
    ]],
    styles: { fontSize: 7.8, cellPadding: 2.3, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [243, 166, 30], textColor: [0, 0, 0], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 250, 247] },
    columnStyles: {
      0: { cellWidth: 12 },
      1: { cellWidth: 24 },
      2: { cellWidth: 36 },
      3: { cellWidth: 44 },
      4: { cellWidth: 38 },
      5: { cellWidth: 44 },
      6: { cellWidth: 44 },
      7: { cellWidth: 26, halign: 'right', fontStyle: 'bold' },
    },
    didDrawPage: (data) => {
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(7.5);
      doc.setTextColor(120, 120, 120);
      doc.text(
        `Kanha Sarthi Foundation (80G Registered NGO) - Donor Statement | Page ${data.pageNumber}`,
        14,
        pageHeight - 6
      );
    },
  });

  doc.save(`Kanha_Sarthi_Donors_${getCleanFilenameStamp()}.pdf`);
}

export function exportSingleDonationReceiptPDF(d: {
  id?: number | string;
  receipt_id?: string;
  name?: string;
  email?: string;
  phone?: string;
  address?: string;
  amount?: string;
  donation_for?: string;
  transaction_date?: string;
  created_at?: string;
  payment_method?: string;
  payment_status?: string;
  is_anonymous?: boolean;
  printed_name?: string;
  is_dedicated?: boolean;
  dedicated_to?: string;
  dedication_msg?: string;
  time?: string;
}): void {
  const doc = new jsPDF({ orientation: 'portrait', unit: 'mm', format: 'a4' });
  const receiptId = stripNonAsciiForPdf(d.receipt_id || `KSF-80G-${d.id || Date.now()}`);
  const txDate = stripNonAsciiForPdf(
    d.transaction_date || formatShortDate(d.created_at) || formatShortDate(new Date().toISOString())
  );
  const amtNum = parseAmountNum(d.amount);
  const amtText = `Rs. ${amtNum.toLocaleString('en-IN')}`;
  const donorName = stripNonAsciiForPdf(d.is_anonymous ? 'Anonymous Supporter' : d.name || 'Valued Supporter');

  let utr = '';
  if (d.time && String(d.time).includes('|')) {
    try {
      const m = JSON.parse(String(d.time).split('|')[1]);
      utr = m?.qr_payment?.utr_number || '';
    } catch {}
  }

  // Header Banner
  doc.setFillColor(30, 77, 43);
  doc.rect(0, 0, 210, 34, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(17);
  doc.text('KANHA SARTHI FOUNDATION', 14, 13);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text('Section 8 Registered NGO  |  Official 80G Donation Tax Receipt', 14, 20);
  doc.text('Head Office: Greater Noida, U.P.  |  +91 82587765159  |  kanhasarthifoundation223@gmail.com', 14, 26.5);

  // Gold Badge Strip
  doc.setFillColor(243, 166, 30);
  doc.rect(14, 39, 182, 10, 'F');
  doc.setTextColor(0, 0, 0);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`80G DONATION RECEIPT  -  RECEIPT NO: ${receiptId}`, 18, 45.5);

  // Donor & Payment Metadata Table
  autoTable(doc, {
    startY: 54,
    theme: 'grid',
    head: [['DONOR DETAILS', 'TRANSACTION DETAILS']],
    body: [[
      [
        `Name: ${donorName}`,
        d.printed_name && !d.is_anonymous ? `Printed Name: ${stripNonAsciiForPdf(d.printed_name)}` : '',
        d.email ? `Email: ${stripNonAsciiForPdf(d.email)}` : '',
        d.phone ? `Phone: ${stripNonAsciiForPdf(d.phone)}` : '',
        d.address ? `Address: ${stripNonAsciiForPdf(d.address)}` : '',
      ].filter(Boolean).join('\n'),
      [
        `Receipt No: ${receiptId}`,
        `Date: ${txDate}`,
        `Payment Mode: ${stripNonAsciiForPdf(d.payment_method || 'Online / UPI')}`,
        utr ? `UTR / Ref: ${stripNonAsciiForPdf(utr)}` : '',
        `Status: ${stripNonAsciiForPdf(d.payment_status || 'SUCCESS')}`,
      ].filter(Boolean).join('\n'),
    ]],
    styles: { fontSize: 9, cellPadding: 4, textColor: [30, 30, 30], valign: 'top' },
    headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold', fontSize: 9.5 },
  });

  let nextY = ((doc as any).lastAutoTable?.finalY || 95) + 7;

  if (d.is_dedicated && d.dedicated_to) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(9.5);
    doc.setTextColor(30, 77, 43);
    doc.text(`Dedicated / Honoree: ${stripNonAsciiForPdf(d.dedicated_to)}`, 14, nextY);
    nextY += 5;
    if (d.dedication_msg) {
      doc.setFont('helvetica', 'italic');
      doc.setTextColor(80, 80, 80);
      doc.text(`"${stripNonAsciiForPdf(d.dedication_msg)}"`, 14, nextY);
      nextY += 6;
    }
  }

  // Causes Breakdown Table
  const causes = String(d.donation_for || 'General Support')
    .split(',')
    .map((c) => c.trim())
    .filter(Boolean);

  autoTable(doc, {
    startY: nextY,
    head: [['S.No.', 'Sponsored Cause / Initiative', 'Amount']],
    body: causes.map((cause, idx) => [
      String(idx + 1),
      stripNonAsciiForPdf(cause),
      idx === 0 ? amtText : '-',
    ]),
    foot: [['', 'TOTAL CONTRIBUTION RECEIVED', amtText]],
    styles: { fontSize: 9.5, cellPadding: 3.5, valign: 'middle' },
    headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold' },
    footStyles: { fillColor: [243, 166, 30], textColor: [0, 0, 0], fontStyle: 'bold', fontSize: 10 },
    columnStyles: {
      0: { cellWidth: 18 },
      2: { halign: 'right', cellWidth: 45 },
    },
  });

  const signY = ((doc as any).lastAutoTable?.finalY || nextY + 35) + 18;
  doc.setDrawColor(200, 200, 200);
  doc.line(14, signY, 196, signY);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.setTextColor(90, 90, 90);
  doc.text(
    '* Eligible for 50% tax deduction under Section 80G of the Income Tax Act (subject to applicable norms).',
    14,
    signY + 7
  );
  doc.text('This is an official computer-generated receipt issued by Kanha Sarthi Foundation.', 14, signY + 12.5);

  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 77, 43);
  doc.text('Authorized Signatory', 162, signY + 22);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  doc.text('Kanha Sarthi Foundation', 160, signY + 27);

  const safeReceipt = receiptId.replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Receipt';
  doc.save(`KSF_80G_Receipt_${safeReceipt}.pdf`);
}

// ======================= VOLUNTEER IDENTITY CARD PDF EXPORT (ADMIN / ISSUED) =======================

export interface VolunteerIdCardExportData {
  card_id: string;
  role: string;
  name: string;
  phone: string;
  address: string;
  photo?: string;
  logo?: string;
  org_title?: string;
  org_subtitle?: string;
  ribbon_text?: string;
  tagline_text?: string;
  ngo_address: string;
  ngo_email: string;
  website: string;
}

async function loadImageElement(url?: string): Promise<HTMLImageElement | null> {
  if (!url) return null;
  const resolvedUrl =
    url.startsWith('/') && typeof window !== 'undefined'
      ? `${window.location.origin}${url}`
      : url;

  const loadFromSrc = (src: string, useCors: boolean) =>
    new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      if (useCors) img.crossOrigin = 'anonymous';
      const timeout = setTimeout(() => resolve(null), 6000);
      img.onload = () => {
        clearTimeout(timeout);
        resolve(img);
      };
      img.onerror = () => {
        clearTimeout(timeout);
        resolve(null);
      };
      img.src = src;
    });

  // 1. Try fetch -> blob URL first (bypasses Chrome CORS cache mismatch with plain <img> tags)
  try {
    const res = await fetch(resolvedUrl, { cache: 'no-store' });
    if (res.ok) {
      const blob = await res.blob();
      const objUrl = URL.createObjectURL(blob);
      const blobImg = await loadFromSrc(objUrl, false);
      if (blobImg) return blobImg;
    }
  } catch {}

  // 2. Fallback to direct CORS image load (then plain no-cors only if needed)
  const corsImg = await loadFromSrc(resolvedUrl, true);
  if (corsImg) return corsImg;
  return null;
}

function renderLogoRectDataUrl(img: HTMLImageElement | null): { dataUrl: string; aspect: number } | null {
  if (!img || !img.width || !img.height) return null;
  try {
    const maxW = 900;
    const maxH = 300;
    const scale = Math.min(maxW / img.width, maxH / img.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(img.width * scale));
    canvas.height = Math.max(1, Math.round(img.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;
    // Slightly soften heavy dark strokes so logo appears cleaner / less bold
    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 0.85;
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    ctx.globalAlpha = 1;
    return {
      dataUrl: canvas.toDataURL('image/png'),
      aspect: img.width / img.height,
    };
  } catch {
    return null;
  }
}

function renderFramedVolunteerPhotoDataUrl(
  img: HTMLImageElement | null,
  name: string
): string | null {
  try {
    const size = 600;
    const cx = size / 2;
    const cy = size / 2;
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    // 1. Staggered outer thinner slate quarter-arcs (top-left & bottom-right)
    ctx.lineCap = 'butt';
    ctx.strokeStyle = '#4B5563';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.arc(cx, cy, 228, Math.PI, Math.PI * 1.5, false); // top-left
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 228, 0, Math.PI * 0.5, false); // bottom-right
    ctx.stroke();

    // 2. Staggered outer thick golden-amber quarter-arcs (top-right & bottom-left)
    ctx.strokeStyle = '#F59E0B';
    ctx.lineWidth = 46;
    ctx.beginPath();
    ctx.arc(cx, cy, 255, Math.PI * 1.5, Math.PI * 2, false); // top-right
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(cx, cy, 255, Math.PI * 0.5, Math.PI, false); // bottom-left
    ctx.stroke();

    // 3. Circular photo clip (strictly inside grey radius 228 so both slate & gold arcs show clearly)
    const photoR = 212;
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, photoR, 0, Math.PI * 2);
    ctx.closePath();
    ctx.clip();

    if (img && img.width > 0 && img.height > 0) {
      const targetSize = photoR * 2;
      const coverScale = Math.max(targetSize / img.width, targetSize / img.height);
      const drawW = img.width * coverScale;
      const drawH = img.height * coverScale;
      ctx.drawImage(img, cx - drawW / 2, cy - drawH / 2, drawW, drawH);
    } else {
      ctx.fillStyle = '#ECFDF5';
      ctx.fillRect(cx - photoR, cy - photoR, photoR * 2, photoR * 2);
      const initials = stripNonAsciiForPdf(name || 'V')
        .split(/\s+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() || '')
        .join('') || 'KS';
      ctx.fillStyle = '#1E4D2B';
      ctx.font = 'bold 120px Helvetica, Arial, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(initials, cx, cy);
    }
    ctx.restore();

    // Inner subtle white ring separating photo from arcs
    ctx.strokeStyle = '#FFFFFF';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(cx, cy, photoR, 0, Math.PI * 2);
    ctx.stroke();

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function renderCurvedSideDecorDataUrl(widthPx = 680, heightPx = 1100): string | null {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = widthPx;
    canvas.height = heightPx;
    const ctx = canvas.getContext('2d');
    if (!ctx) return null;

    ctx.fillStyle = '#FFFFFF';
    ctx.fillRect(0, 0, widthPx, heightPx);

    // Left curved golden edge strip (starts below top full-width logo)
    ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, heightPx * 0.27);
    ctx.quadraticCurveTo(30, heightPx * 0.6, 0, heightPx * 0.93);
    ctx.closePath();
    ctx.fill();

    // Right prominent curved golden edge strip (starts below top full-width logo)
    ctx.fillStyle = 'rgba(245, 158, 11, 0.95)';
    ctx.beginPath();
    ctx.moveTo(widthPx, heightPx * 0.23);
    ctx.quadraticCurveTo(widthPx - 38, heightPx * 0.6, widthPx, heightPx * 0.97);
    ctx.closePath();
    ctx.fill();

    // Subtle forest-green inner arc line on right curve
    ctx.strokeStyle = 'rgba(30, 77, 43, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(widthPx - 2, heightPx * 0.25);
    ctx.quadraticCurveTo(widthPx - 32, heightPx * 0.6, widthPx - 2, heightPx * 0.95);
    ctx.stroke();

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

export async function exportVolunteerIdCardPDF(data: VolunteerIdCardExportData): Promise<void> {
  // Standard CR80 / ISO 7810 ID-1 Portrait Size: 54mm x 85.6mm
  const cardWidth = 54;
  const cardHeight = 85.6;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [cardWidth, cardHeight],
  });

  const [logoImg, photoImg] = await Promise.all([
    loadImageElement(data.logo || '/kanha_id_logo.jpg'),
    loadImageElement(data.photo),
  ]);

  const bgDataUrl = renderCurvedSideDecorDataUrl(540, 856);
  const logoResult = renderLogoRectDataUrl(logoImg);
  const framedPhotoDataUrl = renderFramedVolunteerPhotoDataUrl(photoImg, data.name);

  // Base white card + curved side borders
  if (bgDataUrl) {
    doc.addImage(bgDataUrl, 'PNG', 0, 0, cardWidth, cardHeight);
  } else {
    doc.setFillColor(255, 255, 255);
    doc.rect(0, 0, cardWidth, cardHeight, 'F');
  }

  // Outer thin card outline
  doc.setDrawColor(209, 213, 219);
  doc.setLineWidth(0.25);
  doc.rect(0.3, 0.3, cardWidth - 0.6, cardHeight - 0.6);

  // 1. TOP FULL-WIDTH RECTANGLE LOGO -> SECTION 8 REGISTERED NGO -> AUTO-SIZED GREEN BELT
  const hasCustomHeaderText = Boolean(
    (data.org_title && data.org_title.trim()) ||
      (data.org_subtitle && data.org_subtitle.trim())
  );

  let logoBottomY = 15.2;

  if (hasCustomHeaderText) {
    if (logoResult) {
      const boxH = 7.8;
      const boxW = Math.min(20, boxH * logoResult.aspect);
      doc.addImage(logoResult.dataUrl, 'PNG', 4, 1.5, boxW, boxH);
    }
    const textX = logoResult ? Math.min(26, 5.5 + Math.min(20, 7.8 * logoResult.aspect)) : 8;
    if (data.org_title) {
      doc.setTextColor(30, 77, 43);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.4);
      doc.text(stripNonAsciiForPdf(data.org_title), textX, 5.0, { maxWidth: cardWidth - textX - 4 });
    }
    if (data.org_subtitle) {
      doc.setTextColor(55, 65, 81);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(4.8);
      doc.text(stripNonAsciiForPdf(data.org_subtitle), textX, 7.8, { maxWidth: cardWidth - textX - 4 });
    }
    logoBottomY = 10.5;
  } else if (logoResult) {
    const maxW = cardWidth - 1.6;
    const maxH = 14.2;
    let drawW = maxW;
    let drawH = maxW / logoResult.aspect;
    if (drawH > maxH) {
      drawH = maxH;
      drawW = maxH * logoResult.aspect;
    }
    const logoY = 0.7;
    doc.addImage(logoResult.dataUrl, 'PNG', (cardWidth - drawW) / 2, logoY, drawW, drawH);
    logoBottomY = logoY + drawH;
  } else {
    doc.setTextColor(30, 77, 43);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('KANHA SARTHI FOUNDATION', cardWidth / 2, 8.5, { align: 'center' });
    logoBottomY = 11.5;
  }

  // Step 2: Section 8 Registered NGO (directly below logo)
  const taglineY = logoBottomY + 1.7;
  const taglineText = stripNonAsciiForPdf(
    data.tagline_text !== undefined ? data.tagline_text : 'Section 8 Registered NGO'
  );
  if (taglineText) {
    doc.setTextColor(55, 65, 81);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.7);
    doc.text(taglineText, cardWidth / 2, taglineY, { align: 'center', maxWidth: cardWidth - 8 });
  }

  // Step 3: Dynamic Green Belt with Ribbon Notched Ends (matches Live Preview)
  const beltY = taglineText ? taglineY + 1.0 : logoBottomY + 0.9;
  const ribbonText = stripNonAsciiForPdf(
    data.ribbon_text !== undefined ? data.ribbon_text : 'IDENTITY CARD'
  ).toUpperCase();
  let beltH = 0;
  if (ribbonText) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.9);
    const maxTextW = cardWidth - 11;
    const ribbonLines: string[] = doc.splitTextToSize(ribbonText, maxTextW);
    const widestLineW = ribbonLines.reduce((m, line) => Math.max(m, doc.getTextWidth(line)), 0);
    const beltW = Math.min(cardWidth - 5, Math.max(32, widestLineW + 10));
    beltH = Math.max(3.4, ribbonLines.length * 2.4 + 1.0);
    const beltX = (cardWidth - beltW) / 2;
    const notch = 1.4;

    doc.setFillColor(30, 77, 43);
    doc.rect(beltX, beltY, beltW, beltH, 'F');
    // Left & right inward white ribbon notches
    doc.setFillColor(255, 255, 255);
    doc.triangle(beltX, beltY, beltX + notch, beltY + beltH / 2, beltX, beltY + beltH, 'F');
    doc.triangle(beltX + beltW, beltY, beltX + beltW - notch, beltY + beltH / 2, beltX + beltW, beltY + beltH, 'F');

    doc.setTextColor(253, 230, 138);
    ribbonLines.forEach((line, idx) => {
      doc.text(line, cardWidth / 2, beltY + 2.3 + idx * 2.4, { align: 'center' });
    });
  }

  // 2. ENLARGED CIRCULAR PHOTO WITH STAGGERED TWO-TONE RING ARCS (same 29mm proportion as preview)
  const ringSize = 29.5;
  const ringX = (cardWidth - ringSize) / 2;
  const ringY = beltY + (ribbonText ? beltH + 1.2 : 1.5);
  if (framedPhotoDataUrl) {
    doc.addImage(framedPhotoDataUrl, 'PNG', ringX, ringY, ringSize, ringSize);
  }

  // 3. ALL MEMBER DETAILS IN BOLD (NAME, ID, ROLE, PHONE, ADDRESS)
  const cardIdText = stripNonAsciiForPdf(data.card_id || 'KSF-001').toUpperCase();
  const cleanName = stripNonAsciiForPdf(data.name || 'MEMBER NAME').toUpperCase();
  const cleanRole = stripNonAsciiForPdf(data.role || 'VOLUNTEER').toUpperCase();
  const detailsStartY = ringY + ringSize + 3.2;

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.8);
  doc.text(cleanName, cardWidth / 2, detailsStartY, { align: 'center', maxWidth: 46 });

  if (cardIdText) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.text(cardIdText, cardWidth / 2, detailsStartY + 3.0, { align: 'center' });
  }

  if (cleanRole) {
    doc.setTextColor(30, 77, 43);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.3);
    doc.text(cleanRole, cardWidth / 2, detailsStartY + 6.0, { align: 'center' });
  }

  if (data.phone) {
    doc.setTextColor(17, 24, 39);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.4);
    doc.text(stripNonAsciiForPdf(data.phone), cardWidth / 2, detailsStartY + 9.0, {
      align: 'center',
      maxWidth: 46,
    });
  }

  if (data.address) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.0);
    doc.setTextColor(31, 41, 55);
    const volAddrLines = doc.splitTextToSize(stripNonAsciiForPdf(data.address), 45);
    doc.text(volAddrLines.slice(0, 2), cardWidth / 2, detailsStartY + 11.8, { align: 'center' });
  }

  // 4. BOTTOM NGO FOOTER: TIGHT DYNAMIC SPACING BETWEEN ADDRESS, EMAIL ID, WEBSITE LINK
  doc.setDrawColor(229, 231, 235);
  doc.setLineWidth(0.2);
  doc.line(5, 73.6, cardWidth - 5, 73.6);

  let footerCursorY = 76.0;

  if (data.ngo_address) {
    doc.setTextColor(31, 41, 55);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.4);
    const ngoAddrLines: string[] = doc.splitTextToSize(stripNonAsciiForPdf(data.ngo_address), 46).slice(0, 2);
    ngoAddrLines.forEach((line, idx) => {
      doc.text(line, cardWidth / 2, footerCursorY + idx * 2.0, { align: 'center' });
    });
    footerCursorY += ngoAddrLines.length * 2.0 + 0.4;
  }

  if (data.ngo_email) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.5);
    doc.setTextColor(55, 65, 81);
    doc.text(stripNonAsciiForPdf(data.ngo_email), cardWidth / 2, footerCursorY, {
      align: 'center',
      maxWidth: 48,
    });
    footerCursorY += 2.2;
  }

  if (data.website) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(4.7);
    doc.setTextColor(30, 77, 43);
    doc.text(stripNonAsciiForPdf(data.website), cardWidth / 2, footerCursorY, {
      align: 'center',
      maxWidth: 48,
    });
  }

  const safeName = stripNonAsciiForPdf(data.name).replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Member';
  const safeId = stripNonAsciiForPdf(data.card_id).replace(/[^a-zA-Z0-9_-]+/g, '_') || 'ID';
  doc.save(`KSF_Identity_Card_${safeName}_${safeId}.pdf`);
}

// ======================= EVENT MANAGEMENT & ATTENDANCE PDF REPORTS =======================

export function exportEventAttendanceReportPDF(
  event: FoundationEvent,
  attendanceRecords: EventAttendanceRecord[],
  options?: {
    allEvents?: FoundationEvent[];
    allBeneficiaries?: ExportableBeneficiary[];
    leaveRequests?: LeaveRequestRecord[];
    beneficiaryAttendance?: StudyAttendanceRecord[];
  }
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const eventDates = enumerateEventDates(event.start_date, event.end_date);
  const eventAttendance = attendanceRecords.filter((r) => Number(r.event_id) === Number(event.id));
  const generatedAt = new Date().toLocaleString('en-IN');

  const allEvents = options?.allEvents || [event];
  const allBeneficiaries = options?.allBeneficiaries || [];
  const eventLeaves = (options?.leaveRequests || []).filter(
    (l) => l.event_id && Number(l.event_id) === Number(event.id)
  );
  const eventBenAttendance = (options?.beneficiaryAttendance || []).filter(
    (r) => Number(r.event_id) === Number(event.id)
  );

  // Header Banner
  doc.setFillColor(30, 77, 43);
  doc.rect(0, 0, 297, 26, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('KANHA SARTHI FOUNDATION - EVENT & ATTENDANCE REPORT', 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  const dateRangeText =
    event.start_date === event.end_date
      ? formatEventDate(event.start_date)
      : `${formatEventDate(event.start_date)} to ${formatEventDate(event.end_date)} (${eventDates.length} Days)`;
  doc.text(
    `Event: ${stripNonAsciiForPdf(event.title)}  |  Period: ${stripNonAsciiForPdf(dateRangeText)}  |  Generated: ${stripNonAsciiForPdf(generatedAt)}`,
    14,
    18.5
  );

  let cursorY = 32;

  // Event Metadata & Outcome Summary Box
  const totalPresent = eventAttendance.filter((a) => a.status === 'Present').length;
  const totalLate = eventAttendance.filter((a) => a.status === 'Late').length;
  const totalAbsent = eventAttendance.filter((a) => a.status === 'Absent').length;
  const totalExcused = eventAttendance.filter((a) => a.status === 'Excused').length;
  const totalVerified = eventAttendance.filter(
    (a) => resolveAttendanceVerification(a) === 'Verified'
  ).length;
  const totalPending = eventAttendance.filter(
    (a) => resolveAttendanceVerification(a) === 'Pending'
  ).length;

  const linkedBenIds = Array.isArray(event.report?.beneficiary_ids)
    ? event.report!.beneficiary_ids!.map((id) => String(id))
    : [];
  const linkedBenDetails = Array.isArray(event.report?.beneficiaries_served_details)
    ? event.report!.beneficiaries_served_details!
    : [];
  const causesCovered = Array.isArray(event.report?.causes_covered)
    ? event.report!.causes_covered!
    : [];

  const metaRows: [string, string][] = [
    ['Event Title & Category', stripNonAsciiForPdf(`${event.title} (${event.category || 'General Drive'})`)],
    ['Status & Schedule', stripNonAsciiForPdf(`${event.status} | ${dateRangeText}${event.start_time ? ` (${event.start_time}${event.end_time ? ` - ${event.end_time}` : ''})` : ''}`)],
    ['Venue / Location', stripNonAsciiForPdf(event.location || '-')],
    [
      'Assigned & Attendance Verification',
      `${(event.assigned_members || []).length} Assigned | ${eventAttendance.length} Marks (Present: ${totalPresent}, Late: ${totalLate}, Absent: ${totalAbsent}, Excused: ${totalExcused}) | Verified: ${totalVerified}, Pending: ${totalPending}`,
    ],
  ];

  if (event.description) {
    metaRows.push(['Event Description', stripNonAsciiForPdf(event.description)]);
  }
  if (causesCovered.length > 0) {
    metaRows.push(['Causes Covered', stripNonAsciiForPdf(causesCovered.join(', '))]);
  }
  if (event.report?.beneficiaries_served || linkedBenIds.length > 0 || event.report?.budget_spent) {
    const benLabel = event.report?.beneficiaries_served || (linkedBenIds.length > 0 ? `${linkedBenIds.length} Registered Beneficiaries` : '-');
    metaRows.push([
      'Beneficiaries & Budget',
      stripNonAsciiForPdf(
        `Beneficiaries Served: ${benLabel} (Linked Records: ${Math.max(linkedBenIds.length, linkedBenDetails.length)})  |  Budget Spent: ${event.report?.budget_spent || '-'}`
      ),
    ]);
  }
  if (event.report?.summary) {
    metaRows.push(['Event Report Summary', stripNonAsciiForPdf(event.report.summary)]);
  }
  if (event.report?.highlights) {
    metaRows.push(['Key Highlights', stripNonAsciiForPdf(event.report.highlights)]);
  }
  if (event.report?.outcomes) {
    metaRows.push(['Outcomes / Remarks', stripNonAsciiForPdf(event.report.outcomes)]);
  }

  autoTable(doc, {
    startY: cursorY,
    head: [['Event Details', 'Information']],
    body: metaRows,
    styles: { fontSize: 8, cellPadding: 2.2, overflow: 'linebreak' },
    headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold' },
    columnStyles: {
      0: { cellWidth: 52, fontStyle: 'bold' },
      1: { cellWidth: 217 },
    },
  });

  cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 40) + 7;

  // Build unified Member Roster (assigned members + any extra ad-hoc attendees from records)
  const memberMap = new Map<
    string,
    { member_key: string; name: string; role: string; phone: string; email: string }
  >();

  for (const m of event.assigned_members || []) {
    memberMap.set(m.member_key, {
      member_key: m.member_key,
      name: m.name,
      role: m.role,
      phone: m.phone || '-',
      email: m.email || '-',
    });
  }
  for (const r of eventAttendance) {
    if (!memberMap.has(r.member_key)) {
      memberMap.set(r.member_key, {
        member_key: r.member_key,
        name: r.member_name,
        role: r.member_role,
        phone: r.member_phone || '-',
        email: r.member_email || '-',
      });
    }
  }

  const allMembers = Array.from(memberMap.values());
  const rosterRows = allMembers.map((m, idx) => {
    const memberMarks = eventAttendance.filter((r) => r.member_key === m.member_key);
    const pCount = memberMarks.filter((r) => r.status === 'Present').length;
    const lCount = memberMarks.filter((r) => r.status === 'Late').length;
    const aCount = memberMarks.filter((r) => r.status === 'Absent').length;
    const eCount = memberMarks.filter((r) => r.status === 'Excused').length;
    const totalDays = Math.max(1, eventDates.length);
    const rate = Math.round(((pCount + lCount) / totalDays) * 100);

    const dayBreakdown = eventDates
      .map((d) => {
        const rec = memberMarks.find((r) => r.date === d);
        const label = formatEventDate(d).split(' ').slice(0, 2).join(' ');
        const tag = rec ? rec.status[0] : '-';
        return `${label}:${tag}`;
      })
      .join(' | ');

    return [
      String(idx + 1),
      stripNonAsciiForPdf(m.name),
      stripNonAsciiForPdf(m.role),
      stripNonAsciiForPdf(m.phone),
      String(pCount),
      String(lCount),
      String(aCount),
      String(eCount),
      `${rate}%`,
      stripNonAsciiForPdf(dayBreakdown),
    ];
  });

  if (rosterRows.length > 0) {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 77, 43);
    doc.text('MEMBER ATTENDANCE SUMMARY (P=Present, L=Late, A=Absent, E=Excused)', 14, cursorY);

    autoTable(doc, {
      startY: cursorY + 2.5,
      head: [[
        'S.No.',
        'Member Name',
        'Role',
        'Phone',
        'Present',
        'Late',
        'Absent',
        'Excused',
        'Rate',
        'Date-Wise Marks',
      ]],
      body: rosterRows,
      styles: { fontSize: 7.4, cellPadding: 2.0, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [246, 250, 247] },
      columnStyles: {
        0: { cellWidth: 11 },
        1: { cellWidth: 36, fontStyle: 'bold' },
        2: { cellWidth: 30 },
        3: { cellWidth: 26 },
        4: { cellWidth: 14, halign: 'center' },
        5: { cellWidth: 12, halign: 'center' },
        6: { cellWidth: 14, halign: 'center' },
        7: { cellWidth: 15, halign: 'center' },
        8: { cellWidth: 13, halign: 'center', fontStyle: 'bold' },
        9: { cellWidth: 98 },
      },
      didDrawPage: (data) => {
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFontSize(7.5);
        doc.setTextColor(120, 120, 120);
        doc.text(
          `Kanha Sarthi Foundation - Event Management & Attendance Report | Page ${data.pageNumber}`,
          14,
          pageHeight - 6
        );
      },
    });

    cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 30) + 7;
  }

  // Detailed Daily Attendance Log
  if (eventAttendance.length > 0) {
    const sortedLog = [...eventAttendance].sort((a, b) =>
      a.date !== b.date ? a.date.localeCompare(b.date) : (a.member_name || '').localeCompare(b.member_name || '')
    );

    const logRows = sortedLog.map((r, idx) => {
      const vStatus = resolveAttendanceVerification(r);
      return [
        String(idx + 1),
        stripNonAsciiForPdf(formatEventDate(r.date)),
        stripNonAsciiForPdf(r.member_name),
        stripNonAsciiForPdf(r.member_role),
        stripNonAsciiForPdf(r.status),
        stripNonAsciiForPdf(`${vStatus}${r.verified_by ? ` (${r.verified_by})` : ''}`),
        stripNonAsciiForPdf(r.check_in_time || '-'),
        stripNonAsciiForPdf(r.remarks || '-'),
        stripNonAsciiForPdf(r.marked_by_email || r.marked_by_role || '-'),
      ];
    });

    if (cursorY > 165) {
      doc.addPage();
      cursorY = 16;
    }

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 77, 43);
    doc.text('PARTICULAR DATE-WISE ATTENDANCE LOG (WITH ADMIN VERIFICATION)', 14, cursorY);

    autoTable(doc, {
      startY: cursorY + 2.5,
      head: [[
        'S.No.',
        'Date',
        'Member Name',
        'Role',
        'Status',
        'Admin Verification',
        'Check-In',
        'Remarks',
        'Marked By',
      ]],
      body: logRows,
      styles: { fontSize: 7.2, cellPadding: 2.0, overflow: 'linebreak' },
      headStyles: { fillColor: [243, 166, 30], textColor: [0, 0, 0], fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [250, 250, 250] },
      didDrawPage: (data) => {
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFontSize(7.5);
        doc.setTextColor(120, 120, 120);
        doc.text(
          `Kanha Sarthi Foundation - Event Management & Attendance Report | Page ${data.pageNumber}`,
          14,
          pageHeight - 6
        );
      },
    });

    cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 30) + 7;
  }

  // Linked Beneficiaries & Causes Impact Table
  const mergedBeneficiariesMap = new Map<
    string,
    {
      id: string;
      name: string;
      phone: string;
      address: string;
      causes: string;
      eventsList: string;
      verification: string;
    }
  >();

  for (const d of linkedBenDetails) {
    const idStr = String(d.beneficiary_id);
    const live = allBeneficiaries.find((b) => String(b.id) === idStr);
    const resolved = live ? resolveBeneficiaryFields(live) : null;
    const benEvents = allEvents
      .filter((ev) =>
        (ev.report?.beneficiary_ids || []).some((bid) => String(bid) === idStr)
      )
      .map((ev) => ev.title);
    const causes = [
      d.cause_title,
      ...(Array.isArray(d.causes_donated) ? d.causes_donated : []),
      ...(resolved ? [resolved.cause] : []),
    ].filter((c, i, arr) => Boolean(c) && arr.indexOf(c) === i);

    mergedBeneficiariesMap.set(idStr, {
      id: idStr,
      name: resolved?.name || d.name || 'Beneficiary',
      phone: resolved?.phone || d.phone || '-',
      address: resolved?.address || d.address || '-',
      causes: causes.join(', ') || '-',
      eventsList: benEvents.length > 0 ? benEvents.join(' | ') : event.title,
      verification: resolved?.status || d.verification_status || 'Verified',
    });
  }

  for (const idStr of linkedBenIds) {
    if (mergedBeneficiariesMap.has(idStr)) continue;
    const live = allBeneficiaries.find((b) => String(b.id) === idStr);
    const resolved = live ? resolveBeneficiaryFields(live) : null;
    const benEvents = allEvents
      .filter((ev) =>
        (ev.report?.beneficiary_ids || []).some((bid) => String(bid) === idStr)
      )
      .map((ev) => ev.title);

    mergedBeneficiariesMap.set(idStr, {
      id: idStr,
      name: resolved?.name || `Beneficiary #${idStr}`,
      phone: resolved?.phone || '-',
      address: resolved?.address || '-',
      causes: resolved?.cause || '-',
      eventsList: benEvents.length > 0 ? benEvents.join(' | ') : event.title,
      verification: resolved?.status || 'Verified',
    });
  }

  const linkedRows = Array.from(mergedBeneficiariesMap.values());
  if (linkedRows.length > 0) {
    if (cursorY > 165) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 77, 43);
    doc.text(
      `BENEFICIARIES SERVED IN THIS EVENT (${linkedRows.length} LINKED RECORDS)`,
      14,
      cursorY
    );

    autoTable(doc, {
      startY: cursorY + 2.5,
      head: [[
        'S.No.',
        'Beneficiary Name',
        'Phone',
        'Address',
        'Causes Benefited',
        'Events Benefited In',
        'Verification',
      ]],
      body: linkedRows.map((b, idx) => [
        String(idx + 1),
        stripNonAsciiForPdf(b.name),
        stripNonAsciiForPdf(b.phone),
        stripNonAsciiForPdf(b.address),
        stripNonAsciiForPdf(b.causes),
        stripNonAsciiForPdf(b.eventsList),
        stripNonAsciiForPdf(b.verification),
      ]),
      styles: { fontSize: 7.3, cellPadding: 2.0, overflow: 'linebreak', valign: 'top' },
      headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [246, 250, 247] },
      didDrawPage: (data) => {
        const pageHeight = doc.internal.pageSize.getHeight();
        doc.setFontSize(7.5);
        doc.setTextColor(120, 120, 120);
        doc.text(
          `Kanha Sarthi Foundation - Event Management & Attendance Report | Page ${data.pageNumber}`,
          14,
          pageHeight - 6
        );
      },
    });

    cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 25) + 7;
  }

  // Event Leave Requests Table
  if (eventLeaves.length > 0) {
    if (cursorY > 165) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 77, 43);
    doc.text(`MEMBER LEAVE REQUESTS FOR THIS EVENT (${eventLeaves.length})`, 14, cursorY);

    autoTable(doc, {
      startY: cursorY + 2.5,
      head: [[
        'S.No.',
        'Member Name',
        'Role',
        'Leave Dates',
        'Type',
        'Reason',
        'Admin Status',
        'Admin Remarks',
      ]],
      body: eventLeaves.map((l, idx) => [
        String(idx + 1),
        stripNonAsciiForPdf(l.member_name),
        stripNonAsciiForPdf(l.member_role),
        stripNonAsciiForPdf(
          l.start_date === l.end_date
            ? formatEventDate(l.start_date)
            : `${formatEventDate(l.start_date)} - ${formatEventDate(l.end_date)}`
        ),
        stripNonAsciiForPdf(l.leave_type || 'Leave'),
        stripNonAsciiForPdf(l.reason),
        stripNonAsciiForPdf(l.status),
        stripNonAsciiForPdf(l.admin_remarks || '-'),
      ]),
      styles: { fontSize: 7.3, cellPadding: 2.0, overflow: 'linebreak' },
      headStyles: { fillColor: [243, 166, 30], textColor: [0, 0, 0], fontStyle: 'bold' },
    });

    cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 25) + 7;
  }

  // Event Beneficiaries Day-Wise Attendance Table
  if (eventBenAttendance.length > 0) {
    if (cursorY > 165) {
      doc.addPage();
      cursorY = 16;
    }
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(10);
    doc.setTextColor(30, 77, 43);
    doc.text(`BENEFICIARIES DAY-WISE ATTENDANCE FOR THIS EVENT (${eventBenAttendance.length} Marks)`, 14, cursorY);

    autoTable(doc, {
      startY: cursorY + 2.5,
      head: [[
        'S.No.',
        'Date',
        'Event Day',
        'Beneficiary / Student',
        'Class Mode',
        'Status',
        'Verify',
        'Topic / Remarks',
      ]],
      body: eventBenAttendance.map((r, idx) => [
        String(idx + 1),
        stripNonAsciiForPdf(formatEventDate(r.date)),
        stripNonAsciiForPdf(r.event_day_label || '-'),
        stripNonAsciiForPdf(r.student_name),
        stripNonAsciiForPdf(r.mode),
        stripNonAsciiForPdf(r.status),
        stripNonAsciiForPdf(r.verification_status || 'Verified'),
        stripNonAsciiForPdf([r.class_topic, r.remarks].filter(Boolean).join(' - ') || '-'),
      ]),
      styles: { fontSize: 7.3, cellPadding: 2.0, overflow: 'linebreak' },
      headStyles: { fillColor: [37, 99, 235], textColor: 255, fontStyle: 'bold' },
      alternateRowStyles: { fillColor: [244, 248, 255] },
    });
  }

  const safeTitle = stripNonAsciiForPdf(event.title).replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Event';
  doc.save(`KSF_Event_Report_${safeTitle}_${getCleanFilenameStamp()}.pdf`);
}

export function exportAllEventsSummaryPDF(
  events: FoundationEvent[],
  allAttendance: EventAttendanceRecord[]
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const generatedAt = new Date().toLocaleString('en-IN');

  doc.setFillColor(30, 77, 43);
  doc.rect(0, 0, 297, 24, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(15);
  doc.text('KANHA SARTHI FOUNDATION - ALL EVENTS & ATTENDANCE SUMMARY REPORT', 14, 11);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(
    `Total Events: ${events.length}  |  Total Attendance Entries: ${allAttendance.length}  |  Generated: ${stripNonAsciiForPdf(generatedAt)}`,
    14,
    18
  );

  const rows = events.map((ev, idx) => {
    const days = enumerateEventDates(ev.start_date, ev.end_date).length;
    const evAtt = allAttendance.filter((a) => Number(a.event_id) === Number(ev.id));
    const presentCount = evAtt.filter((a) => a.status === 'Present' || a.status === 'Late').length;
    return [
      String(idx + 1),
      stripNonAsciiForPdf(ev.title),
      stripNonAsciiForPdf(ev.category || 'Drive'),
      stripNonAsciiForPdf(`${formatEventDate(ev.start_date)} - ${formatEventDate(ev.end_date)} (${days}d)`),
      stripNonAsciiForPdf(ev.location || '-'),
      stripNonAsciiForPdf(ev.status),
      String((ev.assigned_members || []).length),
      `${presentCount} / ${evAtt.length}`,
      stripNonAsciiForPdf(ev.report?.beneficiaries_served || '-'),
      stripNonAsciiForPdf(ev.report?.summary || ev.description || '-'),
    ];
  });

  autoTable(doc, {
    startY: 29,
    head: [[
      'S.No.',
      'Event Title',
      'Category',
      'Dates',
      'Location',
      'Status',
      'Assigned',
      'Present / Marks',
      'Beneficiaries',
      'Report Summary',
    ]],
    body: rows,
    styles: { fontSize: 7.5, cellPadding: 2.2, overflow: 'linebreak', valign: 'top' },
    headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 250, 247] },
    didDrawPage: (data) => {
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(7.5);
      doc.setTextColor(120, 120, 120);
      doc.text(
        `Kanha Sarthi Foundation - Consolidated Events Report | Page ${data.pageNumber}`,
        14,
        pageHeight - 6
      );
    },
  });

  doc.save(`Kanha_Sarthi_All_Events_Report_${getCleanFilenameStamp()}.pdf`);
}

export function exportStudyAttendanceReportPDF(
  students: StudyKitStudent[],
  records: StudyAttendanceRecord[],
  scopeLabel: string
): void {
  const doc = new jsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4' });
  const generatedAt = new Date().toLocaleString('en-IN');

  const onlineRecords = records.filter((r) => r.mode === 'Online');
  const offlineRecords = records.filter((r) => r.mode === 'Offline');
  const presentCount = records.filter((r) => r.status === 'Present' || r.status === 'Late').length;

  doc.setFillColor(30, 77, 43);
  doc.rect(0, 0, 297, 25, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text('KANHA SARTHI FOUNDATION - STUDY KIT CLASS ATTENDANCE REPORT', 14, 10.5);
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.8);
  doc.text(
    `Scope: ${stripNonAsciiForPdf(scopeLabel)}  |  Students: ${students.length}  |  Online Marks: ${onlineRecords.length}  |  Offline Marks: ${offlineRecords.length}  |  Present/Late: ${presentCount}  |  Generated: ${stripNonAsciiForPdf(generatedAt)}`,
    14,
    18.5
  );

  let cursorY = 30;
  doc.setTextColor(30, 77, 43);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('1. Student-Wise Study Kit Class Attendance Summary (Online & Offline)', 14, cursorY);
  cursorY += 3;

  const summaryRows = students.map((stu, idx) => {
    const stuRecs = records.filter((r) => String(r.beneficiary_id) === String(stu.beneficiary_id));
    const onTotal = stuRecs.filter((r) => r.mode === 'Online').length;
    const onPres = stuRecs.filter((r) => r.mode === 'Online' && (r.status === 'Present' || r.status === 'Late')).length;
    const offTotal = stuRecs.filter((r) => r.mode === 'Offline').length;
    const offPres = stuRecs.filter((r) => r.mode === 'Offline' && (r.status === 'Present' || r.status === 'Late')).length;
    const total = stuRecs.length;
    const pres = onPres + offPres;
    const pct = total > 0 ? `${Math.round((pres / total) * 100)}%` : '0%';
    return [
      String(idx + 1),
      stripNonAsciiForPdf(stu.student_name),
      stripNonAsciiForPdf(stu.guardian_name || '-'),
      stripNonAsciiForPdf(stu.phone || '-'),
      `${onPres} / ${onTotal}`,
      `${offPres} / ${offTotal}`,
      `${pres} / ${total}`,
      pct,
    ];
  });

  autoTable(doc, {
    startY: cursorY,
    head: [[
      'S.No.',
      'Student / Beneficiary',
      'Guardian',
      'Phone',
      'Online (Pres/Tot)',
      'Offline (Pres/Tot)',
      'Overall (Pres/Tot)',
      'Attendance %',
    ]],
    body: summaryRows.length > 0 ? summaryRows : [['-', 'No Study Kit beneficiaries found.', '-', '-', '0 / 0', '0 / 0', '0 / 0', '0%']],
    styles: { fontSize: 7.6, cellPadding: 2.1, overflow: 'linebreak' },
    headStyles: { fillColor: [30, 77, 43], textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [246, 250, 247] },
  });

  cursorY = ((doc as any).lastAutoTable?.finalY || cursorY + 24) + 8;
  doc.setTextColor(30, 77, 43);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text(`2. Detailed Class Attendance Log (${records.length} Entries)`, 14, cursorY);
  cursorY += 3;

  const logRows = records.map((r, idx) => [
    String(idx + 1),
    stripNonAsciiForPdf(formatEventDate(r.date)),
    stripNonAsciiForPdf(r.event_title ? `${r.event_title}${r.event_day_label ? ` (${r.event_day_label})` : ''}` : 'General Class'),
    stripNonAsciiForPdf(r.mode),
    stripNonAsciiForPdf([r.batch_name, r.class_topic].filter(Boolean).join(' - ') || 'Regular Class'),
    stripNonAsciiForPdf(r.student_name),
    stripNonAsciiForPdf(r.status),
    stripNonAsciiForPdf(r.verification_status || 'Verified'),
    stripNonAsciiForPdf(r.marked_by_name || r.marked_by_email || r.marked_by_role || '-'),
    stripNonAsciiForPdf(r.remarks || '-'),
  ]);

  autoTable(doc, {
    startY: cursorY,
    head: [['S.No.', 'Date', 'Event / Day', 'Mode', 'Topic / Batch', 'Student', 'Status', 'Verify', 'Marked By', 'Remarks']],
    body: logRows.length > 0 ? logRows : [['-', '-', '-', '-', '-', 'No class attendance records in selected scope.', '-', '-', '-', '-']],
    styles: { fontSize: 7.3, cellPadding: 2.0, overflow: 'linebreak' },
    headStyles: { fillColor: [243, 166, 30], textColor: [0, 0, 0], fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [252, 249, 242] },
    didDrawPage: (data) => {
      const pageHeight = doc.internal.pageSize.getHeight();
      doc.setFontSize(7.5);
      doc.setTextColor(120, 120, 120);
      doc.text(
        `Kanha Sarthi Foundation - Study Kit Class Attendance | Page ${data.pageNumber}`,
        14,
        pageHeight - 6
      );
    },
  });

  doc.save(`KSF_Study_Kit_Class_Attendance_${getCleanFilenameStamp()}.pdf`);
}



