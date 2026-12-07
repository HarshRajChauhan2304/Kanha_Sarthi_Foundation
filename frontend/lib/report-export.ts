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
  ngo_address: string;
  ngo_email: string;
  website: string;
}

async function loadImageAsDataUrl(url?: string): Promise<string | null> {
  if (!url) return null;
  try {
    const resolvedUrl =
      url.startsWith('/') && typeof window !== 'undefined'
        ? `${window.location.origin}${url}`
        : url;

    return await new Promise<string | null>((resolve) => {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const timeout = setTimeout(() => resolve(null), 6000);

      img.onload = () => {
        clearTimeout(timeout);
        try {
          const canvas = document.createElement('canvas');
          const maxDim = 512;
          const scale = Math.min(1, maxDim / Math.max(img.width || maxDim, img.height || maxDim));
          canvas.width = Math.max(1, Math.round((img.width || 256) * scale));
          canvas.height = Math.max(1, Math.round((img.height || 256) * scale));
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(null);
            return;
          }
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          resolve(canvas.toDataURL('image/png'));
        } catch {
          resolve(null);
        }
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

export async function exportVolunteerIdCardPDF(data: VolunteerIdCardExportData): Promise<void> {
  const cardWidth = 96;
  const cardHeight = 156;
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: [cardWidth, cardHeight],
  });

  const [logoDataUrl, photoDataUrl] = await Promise.all([
    loadImageAsDataUrl(data.logo || '/kanha_logo_round.png'),
    loadImageAsDataUrl(data.photo),
  ]);

  // Outer card background & border
  doc.setFillColor(255, 255, 255);
  doc.rect(0, 0, cardWidth, cardHeight, 'F');
  doc.setDrawColor(30, 77, 43);
  doc.setLineWidth(0.8);
  doc.rect(1, 1, cardWidth - 2, cardHeight - 2);

  // 1. TOP HEADER WITH LOGO
  doc.setFillColor(30, 77, 43);
  doc.rect(1, 1, cardWidth - 2, 31, 'F');
  doc.setFillColor(243, 166, 30);
  doc.rect(1, 31.5, cardWidth - 2, 1.4, 'F');

  // Logo circle frame
  const logoCenterX = cardWidth / 2;
  const logoCenterY = 10.5;
  doc.setFillColor(255, 255, 255);
  doc.setDrawColor(243, 166, 30);
  doc.setLineWidth(0.5);
  doc.circle(logoCenterX, logoCenterY, 7, 'FD');

  if (logoDataUrl) {
    doc.addImage(logoDataUrl, 'PNG', logoCenterX - 5.5, logoCenterY - 5.5, 11, 11);
  } else {
    doc.setTextColor(30, 77, 43);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(8);
    doc.text('KSF', logoCenterX, logoCenterY + 1.2, { align: 'center' });
  }

  doc.setTextColor(255, 255, 255);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10.5);
  doc.text('KANHA SARTHI FOUNDATION', cardWidth / 2, 23.2, { align: 'center' });
  doc.setTextColor(243, 166, 30);
  doc.setFontSize(6.5);
  doc.text('OFFICIAL VOLUNTEER IDENTITY CARD', cardWidth / 2, 27.8, { align: 'center' });

  // 2. VOLUNTEER PHOTO
  const photoBoxSize = 26;
  const photoX = (cardWidth - photoBoxSize) / 2;
  const photoY = 36;
  doc.setFillColor(243, 247, 244);
  doc.setDrawColor(30, 77, 43);
  doc.setLineWidth(0.8);
  doc.roundedRect(photoX, photoY, photoBoxSize, photoBoxSize, 3, 3, 'FD');

  if (photoDataUrl) {
    doc.addImage(photoDataUrl, 'PNG', photoX + 0.6, photoY + 0.6, photoBoxSize - 1.2, photoBoxSize - 1.2);
  } else {
    const initials = stripNonAsciiForPdf(data.name || 'V')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() || '')
      .join('') || 'KS';
    doc.setTextColor(30, 77, 43);
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(14);
    doc.text(initials, cardWidth / 2, photoY + 15, { align: 'center' });
  }

  // 3. ROLE BADGE + NAME
  const roleLabel = stripNonAsciiForPdf(data.role || 'VOLUNTEER').toUpperCase();
  const rolePillWidth = Math.min(72, Math.max(32, roleLabel.length * 2.3 + 12));
  doc.setFillColor(30, 77, 43);
  doc.roundedRect((cardWidth - rolePillWidth) / 2, 65, rolePillWidth, 6.2, 3, 3, 'F');
  doc.setTextColor(243, 166, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(roleLabel, cardWidth / 2, 69.2, { align: 'center' });

  doc.setTextColor(17, 24, 39);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(11.5);
  const nameTitle = stripNonAsciiForPdf(data.name || 'Volunteer');
  doc.text(nameTitle, cardWidth / 2, 77.2, { align: 'center', maxWidth: 84 });

  // 4. STRUCTURED VOLUNTEER DETAILS (ID, NAME, PHONE, ADDRESS)
  const boxX = 7;
  const boxY = 81.5;
  const boxW = cardWidth - 14;
  doc.setFillColor(248, 250, 252);
  doc.setDrawColor(209, 213, 219);
  doc.setLineWidth(0.3);
  doc.roundedRect(boxX, boxY, boxW, 43, 2.5, 2.5, 'FD');

  const drawRow = (
    y: number,
    label: string,
    value: string,
    isAccent = false,
    multiline = false
  ) => {
    doc.setFont('helvetica', 'bold');
    doc.setFontSize(6.8);
    doc.setTextColor(107, 114, 128);
    doc.text(label, boxX + 3, y);

    doc.setFont('helvetica', 'bold');
    doc.setFontSize(isAccent ? 8.5 : 7.8);
    if (isAccent) {
      doc.setTextColor(30, 77, 43);
    } else {
      doc.setTextColor(17, 24, 39);
    }

    const cleanVal = stripNonAsciiForPdf(value || '-');
    if (multiline) {
      const lines = doc.splitTextToSize(cleanVal, boxW - 26);
      doc.text(lines.slice(0, 3), boxX + boxW - 3, y, { align: 'right' });
    } else {
      doc.text(cleanVal, boxX + boxW - 3, y, { align: 'right', maxWidth: boxW - 26 });
    }
  };

  drawRow(88, 'VOLUNTEER ID', data.card_id || 'KSF-VOL-001', true);
  doc.setDrawColor(229, 231, 235);
  doc.line(boxX + 2, 91.5, boxX + boxW - 2, 91.5);

  drawRow(97, 'NAME', data.name || '-');
  doc.line(boxX + 2, 100.5, boxX + boxW - 2, 100.5);

  drawRow(106, 'PHONE NO.', data.phone || '-');
  doc.line(boxX + 2, 109.5, boxX + boxW - 2, 109.5);

  drawRow(115, 'ADDRESS', data.address || '-', false, true);

  // 5. BOTTOM NGO FOOTER: NGO ADDRESS, EMAIL & WEBSITE
  const footerY = 128;
  doc.setFillColor(21, 56, 30);
  doc.rect(1, footerY, cardWidth - 2, cardHeight - footerY - 1, 'F');
  doc.setFillColor(243, 166, 30);
  doc.rect(1, footerY, cardWidth - 2, 1.2, 'F');

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.2);
  doc.setTextColor(243, 166, 30);
  doc.text('NGO OFFICE ADDRESS:', cardWidth / 2, footerY + 5.5, { align: 'center' });

  doc.setFont('helvetica', 'normal');
  doc.setFontSize(6.2);
  doc.setTextColor(236, 253, 245);
  const ngoAddrLines = doc.splitTextToSize(
    stripNonAsciiForPdf(data.ngo_address || 'G 96, Block G, Gamma 2, Greater Noida, U.P., India'),
    cardWidth - 10
  );
  doc.text(ngoAddrLines.slice(0, 2), cardWidth / 2, footerY + 9.2, { align: 'center' });

  doc.setFont('helvetica', 'bold');
  doc.setFontSize(6.5);
  doc.setTextColor(255, 255, 255);
  doc.text(
    `Email: ${stripNonAsciiForPdf(data.ngo_email || 'kanhasarthifoundation223@gmail.com')}`,
    cardWidth / 2,
    footerY + 17.5,
    { align: 'center', maxWidth: cardWidth - 8 }
  );

  doc.setTextColor(243, 166, 30);
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(7.5);
  doc.text(
    stripNonAsciiForPdf(data.website || 'kanhafoundation.org'),
    cardWidth / 2,
    footerY + 23.2,
    { align: 'center' }
  );

  const safeName = stripNonAsciiForPdf(data.name).replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Volunteer';
  const safeId = stripNonAsciiForPdf(data.card_id).replace(/[^a-zA-Z0-9_-]+/g, '_') || 'ID';
  doc.save(`KSF_Identity_Card_${safeName}_${safeId}.pdf`);
}

