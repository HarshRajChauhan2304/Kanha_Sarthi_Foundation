import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';

function escapeHtml(val: unknown): string {
  return String(val ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function triggerBlobDownload(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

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

function buildWordHtmlDocument(options: {
  title: string;
  subtitle: string;
  summaryHtml: string;
  bodyHtml: string;
  footerNote: string;
}): string {
  const generatedAt = new Date().toLocaleString('en-IN');
  return `<!DOCTYPE html>
<html xmlns:o="urn:schemas-microsoft-com:office:office"
      xmlns:w="urn:schemas-microsoft-com:office:word"
      xmlns="http://www.w3.org/TR/REC-html40">
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(options.title)}</title>
  <style>
    @page { size: A4 landscape; margin: 14mm; }
    body { font-family: Arial, Helvetica, sans-serif; color: #111827; font-size: 11px; line-height: 1.45; }
    .header { border-bottom: 2px solid #1E4D2B; padding-bottom: 10px; margin-bottom: 14px; }
    .org-name { font-size: 20px; font-weight: bold; color: #1E4D2B; margin: 0; }
    .org-meta { font-size: 10px; color: #4b5563; margin-top: 2px; }
    .report-title { font-size: 15px; font-weight: bold; color: #111827; margin: 10px 0 2px; }
    .report-sub { font-size: 10px; color: #4b5563; margin: 0; }
    .summary-box { background: #f3f7f4; border: 1px solid #d1e3d6; padding: 8px 12px; margin: 12px 0; font-size: 11px; }
    table { width: 100%; border-collapse: collapse; margin-top: 10px; }
    th { background: #1E4D2B; color: #ffffff; text-align: left; font-size: 10px; font-weight: bold; padding: 7px 6px; border: 1px solid #15381E; }
    td { padding: 6px; border: 1px solid #d1d5db; font-size: 10px; vertical-align: top; word-break: break-word; }
    tr:nth-child(even) td { background: #f9fafb; }
    .footer { margin-top: 16px; border-top: 1px solid #d1d5db; padding-top: 8px; font-size: 9px; color: #6b7280; }
  </style>
</head>
<body>
  <div class="header">
    <p class="org-name">KANHA SARTHI FOUNDATION</p>
    <p class="org-meta">Ranchi, Jharkhand, India | Email: contact@kanhafoundation.org | Web: kanhafoundation.org</p>
    <p class="report-title">${escapeHtml(options.title)}</p>
    <p class="report-sub">${escapeHtml(options.subtitle)} &nbsp;|&nbsp; Generated: ${escapeHtml(generatedAt)}</p>
  </div>
  ${options.summaryHtml}
  ${options.bodyHtml}
  <div class="footer">${escapeHtml(options.footerNote)}</div>
</body>
</html>`;
}

// ======================= BENEFICIARIES EXPORTS (ADMIN ONLY) =======================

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

export function exportBeneficiariesDOC(
  records: ExportableBeneficiary[],
  scopeLabel = 'All Records'
): void {
  const verifiedCount = records.filter((r) => resolveBeneficiaryFields(r).status === 'Verified').length;
  const pendingCount = records.filter((r) => resolveBeneficiaryFields(r).status === 'Pending').length;

  const rowsHtml = records
    .map((b, idx) => {
      const f = resolveBeneficiaryFields(b);
      return `<tr>
        <td>${idx + 1}</td>
        <td><strong>${escapeHtml(f.name)}</strong><br/>Age: ${escapeHtml(f.age)}</td>
        <td>${escapeHtml(f.cause)}</td>
        <td>${escapeHtml(f.guardian)}</td>
        <td>${escapeHtml(f.phone)}${f.email !== '-' ? `<br/>${escapeHtml(f.email)}` : ''}</td>
        <td>${escapeHtml(f.address)}</td>
        <td>${escapeHtml(f.aadhaar)}</td>
        <td><strong>${escapeHtml(f.status)}</strong><br/>Added by: ${escapeHtml(f.addedBy)}</td>
        <td style="text-align:center;">${f.photosCount}</td>
      </tr>`;
    })
    .join('');

  const html = buildWordHtmlDocument({
    title: 'Beneficiaries Registry Report',
    subtitle: `Filter Scope: ${scopeLabel}`,
    summaryHtml: `<div class="summary-box">
      <strong>Total Records:</strong> ${records.length} &nbsp;&nbsp;|&nbsp;&nbsp;
      <strong>Verified by Admin:</strong> ${verifiedCount} &nbsp;&nbsp;|&nbsp;&nbsp;
      <strong>Pending Verification:</strong> ${pendingCount}
    </div>`,
    bodyHtml: `<table>
      <thead>
        <tr>
          <th>S.No.</th>
          <th>Beneficiary &amp; Age</th>
          <th>Cause / Program</th>
          <th>Parents / Guardian</th>
          <th>Contact</th>
          <th>Address</th>
          <th>Aadhaar Number</th>
          <th>Admin Verification</th>
          <th>Photos</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>`,
    footerNote:
      'Confidential Admin Report — Kanha Sarthi Foundation, Ranchi, Jharkhand. Intended strictly for authorized foundation verification & audit use.',
  });

  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  triggerBlobDownload(blob, `Kanha_Sarthi_Beneficiaries_${getCleanFilenameStamp()}.doc`);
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

export function exportSingleBeneficiaryDOC(b: ExportableBeneficiary): void {
  const f = resolveBeneficiaryFields(b);
  const fields: [string, string][] = [
    ['Beneficiary Name', f.name],
    ['Age', f.age],
    ['Cause / Program', f.cause],
    ['Parents / Guardian', f.guardian],
    ['Phone Number', f.phone],
    ['Email Address', f.email],
    ['Physical Address', f.address],
    ['Aadhaar Number', f.aadhaar],
    ['Verification Status', f.status],
    ['Added By', f.addedBy],
    ['Verified By', b.verified_by || (f.status === 'Pending' ? 'Awaiting Admin' : '-')],
    ['Verification Notes', b.verification_notes || '-'],
    ['Proof Photos Uploaded', `${f.photosCount} photo(s)`],
  ];

  const rowsHtml = fields
    .map(
      ([label, val]) =>
        `<tr><th style="width:220px;">${escapeHtml(label)}</th><td>${escapeHtml(val)}</td></tr>`
    )
    .join('');

  const html = buildWordHtmlDocument({
    title: `Beneficiary Profile — ${f.name}`,
    subtitle: `Record ID: #${b.id}`,
    summaryHtml: '',
    bodyHtml: `<table><tbody>${rowsHtml}</tbody></table>`,
    footerNote:
      'Confidential Admin Record — Kanha Sarthi Foundation, Ranchi, Jharkhand.',
  });

  const safeName = stripNonAsciiForPdf(f.name).replace(/[^a-zA-Z0-9_-]+/g, '_') || 'Record';
  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  triggerBlobDownload(blob, `Beneficiary_${safeName}_${b.id}.doc`);
}

// ======================= DONORS / DONATIONS EXPORTS (ADMIN ONLY) =======================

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

export function exportDonationsDOC(
  records: ExportableDonation[],
  scopeLabel = 'All Donations'
): void {
  const totalAmount = records.reduce((sum, d) => sum + parseAmountNum(d.amount), 0);

  const rowsHtml = records
    .map((d, idx) => {
      const amt = parseAmountNum(d.amount);
      const contact = [d.phone, d.email].filter(Boolean).map(escapeHtml).join('<br/>') || '-';
      const ref = [d.payment_method, d.utr || d.receipt_id || d.transaction_id, d.payment_status]
        .filter(Boolean)
        .map(escapeHtml)
        .join(' | ') || '-';
      return `<tr>
        <td>${idx + 1}</td>
        <td>${escapeHtml(formatShortDate(d.created_at || d.transaction_date))}</td>
        <td><strong>${escapeHtml(d.name || 'Donor')}</strong></td>
        <td>${contact}</td>
        <td>${escapeHtml(d.donation_for || d.cause || 'General Cause')}</td>
        <td>${escapeHtml(d.address || '-')}</td>
        <td>${ref}</td>
        <td style="text-align:right;font-weight:bold;">₹${amt.toLocaleString('en-IN')}</td>
      </tr>`;
    })
    .join('');

  const html = buildWordHtmlDocument({
    title: 'Donors & Donations Statement',
    subtitle: `Report Scope: ${scopeLabel}`,
    summaryHtml: `<div class="summary-box">
      <strong>Total Contributions:</strong> ${records.length} records &nbsp;&nbsp;|&nbsp;&nbsp;
      <strong>Total Collections:</strong> ₹${totalAmount.toLocaleString('en-IN')}
    </div>`,
    bodyHtml: `<table>
      <thead>
        <tr>
          <th>S.No.</th>
          <th>Donation Date</th>
          <th>Donor Name</th>
          <th>Contact Details</th>
          <th>Cause</th>
          <th>Address / City</th>
          <th>Payment / Reference</th>
          <th style="text-align:right;">Amount</th>
        </tr>
      </thead>
      <tbody>
        ${rowsHtml}
        <tr>
          <td colspan="7" style="text-align:right;font-weight:bold;background:#fef3c7;">TOTAL COLLECTIONS</td>
          <td style="text-align:right;font-weight:bold;background:#fef3c7;">₹${totalAmount.toLocaleString('en-IN')}</td>
        </tr>
      </tbody>
    </table>`,
    footerNote:
      'Kanha Sarthi Foundation is registered under Section 80G of the Income Tax Act. Confidential Admin Donor Statement.',
  });

  const blob = new Blob(['\ufeff', html], { type: 'application/msword' });
  triggerBlobDownload(blob, `Kanha_Sarthi_Donors_${getCleanFilenameStamp()}.doc`);
}
