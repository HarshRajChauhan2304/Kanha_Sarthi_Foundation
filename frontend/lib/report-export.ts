import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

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
  try {
    const resolvedUrl =
      url.startsWith('/') && typeof window !== 'undefined'
        ? `${window.location.origin}${url}`
        : url;

    return await new Promise<HTMLImageElement | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timeout = setTimeout(() => resolve(null), 6000);

      img.onload = () => {
        clearTimeout(timeout);
        resolve(img);
      };

      img.onerror = () => {
        clearTimeout(timeout);
        resolve(null);
      };

      img.src = resolvedUrl;
    });
  } catch {
    return null;
  }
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
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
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

    // 3. Circular photo clip (cover-crop centered)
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

    // Left curved golden edge strip
    ctx.fillStyle = 'rgba(245, 158, 11, 0.9)';
    ctx.beginPath();
    ctx.moveTo(0, heightPx * 0.2);
    ctx.quadraticCurveTo(32, heightPx * 0.5, 0, heightPx * 0.8);
    ctx.closePath();
    ctx.fill();

    // Right prominent curved golden edge strip
    ctx.fillStyle = 'rgba(245, 158, 11, 0.95)';
    ctx.beginPath();
    ctx.moveTo(widthPx, heightPx * 0.06);
    ctx.quadraticCurveTo(widthPx - 40, heightPx * 0.5, widthPx, heightPx * 0.94);
    ctx.closePath();
    ctx.fill();

    // Subtle forest-green inner arc line on right curve
    ctx.strokeStyle = 'rgba(30, 77, 43, 0.65)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(widthPx - 2, heightPx * 0.1);
    ctx.quadraticCurveTo(widthPx - 34, heightPx * 0.5, widthPx - 2, heightPx * 0.9);
    ctx.stroke();

    return canvas.toDataURL('image/png');
  } catch {
    return null;
  }
}

function buildPdfBarcodeBars(value: string): { x: number; w: number }[] {
  const seedStr = (value || 'KSF-VOL-001').toUpperCase();
  const bars: { x: number; w: number }[] = [];
  let cursor = 0;

  bars.push({ x: cursor, w: 0.7 });
  cursor += 1.2;
  bars.push({ x: cursor, w: 0.5 });
  cursor += 1.3;

  for (let i = 0; i < seedStr.length; i++) {
    const code = seedStr.charCodeAt(i);
    for (let bit = 0; bit < 5; bit++) {
      const isThick = ((code >> bit) & 1) === 1;
      const barW = isThick ? 1.05 : 0.48;
      const gapW = ((code >> ((bit + 2) % 6)) & 1) === 1 ? 0.85 : 0.48;
      bars.push({ x: cursor, w: barW });
      cursor += barW + gapW;
    }
  }

  bars.push({ x: cursor, w: 0.5 });
  cursor += 1.2;
  bars.push({ x: cursor, w: 0.7 });
  return bars;
}

export async function exportVolunteerIdCardPDF(data: VolunteerIdCardExportData): Promise<void> {
  const cardWidth = 96;
  const cardHeight = 156;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [cardWidth, cardHeight],
  });

  const [logoImg, photoImg] = await Promise.all([
    loadImageElement(data.logo || '/kanha_id_logo.jpg'),
    loadImageElement(data.photo),
  ]);

  const bgDataUrl = renderCurvedSideDecorDataUrl(680, 1105);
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
  doc.setLineWidth(0.4);
  doc.rect(0.5, 0.5, cardWidth - 1, cardHeight - 1);

  // 1. TOP HEADER: FOUNDATION LOGO + OPTIONAL CUSTOM HEADER TEXT + RIBBON
  const hasCustomHeaderText = Boolean(
    (data.org_title && data.org_title.trim()) ||
      (data.org_subtitle && data.org_subtitle.trim())
  );

  if (hasCustomHeaderText) {
    if (logoResult) {
      const boxH = 12.5;
      const boxW = Math.min(28, boxH * logoResult.aspect);
      doc.addImage(logoResult.dataUrl, 'PNG', 10, 5.2, boxW, boxH);
    }
    const textX = logoResult ? Math.min(42, 12 + Math.min(28, 12.5 * logoResult.aspect)) : 14;
    if (data.org_title) {
      doc.setTextColor(30, 77, 43);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(12);
      doc.text(stripNonAsciiForPdf(data.org_title), textX, 10.2, { maxWidth: cardWidth - textX - 8 });
    }
    if (data.org_subtitle) {
      doc.setTextColor(55, 65, 81);
      doc.setFont('helvetica', 'bold');
      doc.setFontSize(7.5);
      doc.text(stripNonAsciiForPdf(data.org_subtitle), textX, 14.8, { maxWidth: cardWidth - textX - 8 });
    }
  } else if (logoResult) {
    const maxW = 78;
    const maxH = 16.5;
    let drawW = maxH * logoResult.aspect;
    let drawH = maxH;
    if (drawW > maxW) {
      drawW = maxW;
      drawH = maxW / logoResult.aspect;
    }
    doc.addImage(logoResult.dataUrl, 'PNG', (cardWidth - drawW) / 2, 3.2 + (maxH - drawH) / 2, drawW, drawH);
  } else {
    doc.setTextColor(30, 77, 43);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(12.5);
    doc.text('KANHA SARTHI FOUNDATION', cardWidth / 2, 12.5, { align: 'center' });
  }

  // Dark ribbon banner strip
  const ribbonText = stripNonAsciiForPdf(
    data.ribbon_text !== undefined ? data.ribbon_text : 'VOLUNTEER IDENTITY CARD'
  ).toUpperCase();
  if (ribbonText) {
    doc.setFillColor(30, 77, 43);
    doc.rect(8, 20.5, cardWidth - 16, 4.8, 'F');
    doc.setTextColor(253, 230, 138);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.6);
    doc.text(ribbonText, cardWidth / 2, 23.8, { align: 'center', maxWidth: cardWidth - 20 });
  }

  const taglineText = stripNonAsciiForPdf(
    data.tagline_text !== undefined
      ? data.tagline_text
      : 'Registered Section 8 NGO | Serving Humanity'
  );
  if (taglineText) {
    doc.setTextColor(75, 85, 99);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(5.8);
    doc.text(taglineText, cardWidth / 2, 28.4, { align: 'center', maxWidth: cardWidth - 16 });
  }

  // 2. CIRCULAR PHOTO WITH STAGGERED TWO-TONE RING ARCS
  const ringSize = 48;
  const ringX = (cardWidth - ringSize) / 2;
  const ringY = 30.5;
  if (framedPhotoDataUrl) {
    doc.addImage(framedPhotoDataUrl, 'PNG', ringX, ringY, ringSize, ringSize);
  }

  // 3. BOLD CENTERED DETAILS: NAME, ID, ROLE, PHONE, ADDRESS
  const cardIdText = stripNonAsciiForPdf(data.card_id || 'KSF-VOL-001').toUpperCase();
  const cleanName = stripNonAsciiForPdf(data.name || 'VOLUNTEER NAME').toUpperCase();
  const cleanRole = stripNonAsciiForPdf(data.role || 'VOLUNTEER').toUpperCase();

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  doc.text(cleanName, cardWidth / 2, 85, { align: 'center', maxWidth: 80 });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(cardIdText, cardWidth / 2, 90.8, { align: 'center' });

  doc.setTextColor(30, 77, 43);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(9.5);
  doc.text(cleanRole, cardWidth / 2, 96.5, { align: 'center' });

  doc.setTextColor(31, 41, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.6);
  doc.text(`Phone: ${stripNonAsciiForPdf(data.phone || '-')}`, cardWidth / 2, 102.5, {
    align: 'center',
    maxWidth: 80,
  });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(7.1);
  doc.setTextColor(55, 65, 81);
  const volAddrLines = doc.splitTextToSize(
    `Address: ${stripNonAsciiForPdf(data.address || '-')}`,
    76
  );
  doc.text(volAddrLines.slice(0, 2), cardWidth / 2, 107.2, { align: 'center' });

  // 4. BARCODE STRIP
  const bars = buildPdfBarcodeBars(cardIdText);
  const rawBarcodeWidth = bars.length > 0 ? bars[bars.length - 1].x + bars[bars.length - 1].w : 50;
  const targetBarcodeWidth = Math.min(66, Math.max(46, rawBarcodeWidth));
  const barcodeScale = targetBarcodeWidth / rawBarcodeWidth;
  const barcodeStartX = (cardWidth - targetBarcodeWidth) / 2;
  const barcodeY = 116.5;
  const barcodeH = 11.5;

  doc.setFillColor(17, 24, 39);
  for (const b of bars) {
    doc.rect(
      barcodeStartX + b.x * barcodeScale,
      barcodeY,
      Math.max(0.25, b.w * barcodeScale),
      barcodeH,
      'F'
    );
  }

  // 5. BOTTOM NGO FOOTER: NGO ADDRESS, EMAIL & WEBSITE NAME
  doc.setDrawColor(229, 231, 235);
  doc.setLineWidth(0.3);
  doc.line(9, 132.5, cardWidth - 9, 132.5);

  doc.setTextColor(31, 41, 55);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  const ngoAddrLines = doc.splitTextToSize(
    stripNonAsciiForPdf(data.ngo_address || 'G 96, Block G, Gamma 2, Greater Noida, U.P., India'),
    76
  );
  doc.text(ngoAddrLines.slice(0, 2), cardWidth / 2, 137.2, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.1);
  doc.setTextColor(55, 65, 81);
  doc.text(
    `Email : ${stripNonAsciiForPdf(data.ngo_email || 'kanhasarthifoundation223@gmail.com')}`,
    cardWidth / 2,
    145.5,
    { align: 'center', maxWidth: 80 }
  );

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.6);
  doc.setTextColor(30, 77, 43);
  doc.text(
    `Website : ${stripNonAsciiForPdf(data.website || 'kanhafoundation.org')}`,
    cardWidth / 2,
    150.2,
    { align: 'center', maxWidth: 80 }
  );

  const safeName = stripNonAsciiForPdf(data.name).replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Volunteer';
  const safeId = stripNonAsciiForPdf(data.card_id).replace(/[^a-zA-Z0-9_-]+/g, '_') || 'ID';
  doc.save(`KSF_Identity_Card_${safeName}_${safeId}.pdf`);
}

