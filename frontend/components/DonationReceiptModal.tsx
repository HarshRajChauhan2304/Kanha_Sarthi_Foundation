"use client";

import React, { useEffect, useState } from "react";
import { exportSingleDonationReceiptPDF } from "@/lib/report-export";

interface DonationReceiptModalProps {
  donation: any | null;
  onClose: () => void;
  onReceiptUpdated?: (updatedDonation: any) => void;
  onNotify?: (msg: string) => void;
}

export default function DonationReceiptModal({
  donation,
  onClose,
  onReceiptUpdated,
  onNotify,
}: DonationReceiptModalProps) {
  const [sendingEmail, setSendingEmail] = useState(false);
  const [customEmail, setCustomEmail] = useState<string>(
    donation?.email || donation?.marketing_email || ""
  );

  useEffect(() => {
    setCustomEmail(donation?.email || donation?.marketing_email || "");
  }, [donation?.id, donation?.email, donation?.marketing_email]);

  if (!donation) return null;

  const receiptId = donation.receipt_id || `KSF-80G-${donation.id}`;
  const txDate =
    donation.transaction_date ||
    (donation.created_at
      ? new Date(donation.created_at).toLocaleDateString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
        })
      : new Date().toLocaleDateString("en-IN", {
          day: "numeric",
          month: "long",
          year: "numeric",
        }));

  let utrRef = "";
  if (donation.time && String(donation.time).includes("|")) {
    try {
      const m = JSON.parse(String(donation.time).split("|")[1]);
      utrRef = m?.qr_payment?.utr_number || "";
    } catch {}
  }

  const causes = String(donation.donation_for || "General Support")
    .split(",")
    .map((c) => c.trim())
    .filter(Boolean);

  const rawPhone = String(donation.phone || donation.marketing_phone || "").replace(/[^0-9]/g, "");
  const waPhone = rawPhone.length === 10 ? `91${rawPhone}` : rawPhone;
  const siteOrigin =
    typeof window !== "undefined" ? window.location.origin : "https://kanha-foundation.org";
  const receiptPageUrl = `${siteOrigin}/donate/receipt?order_id=${encodeURIComponent(receiptId)}`;

  const waMessage =
    `🌸 *Namaste ${donation.name || "Valued Supporter"} ji!* 🌸\n\n` +
    `Thank you for your generous donation of *${donation.amount || "₹0"}* to *Kanha Sarthi Foundation*.\n\n` +
    `🧾 *80G Receipt No:* ${receiptId}\n` +
    `📅 *Date:* ${txDate}\n` +
    `❤️ *Cause:* ${donation.donation_for || "General Support"}\n\n` +
    `👉 *View / Download your Official 80G Receipt:*\n${receiptPageUrl}\n\n` +
    `With deep gratitude,\nKanha Sarthi Foundation`;

  const waUrl = waPhone
    ? `https://api.whatsapp.com/send?phone=${waPhone}&text=${encodeURIComponent(waMessage)}`
    : "";

  const handleSendEmailReceipt = async () => {
    const targetEmail = String(customEmail || donation.email || donation.marketing_email || "").trim();
    if (!targetEmail) {
      if (onNotify) onNotify("Please enter the donor's email address first.");
      return;
    }
    setSendingEmail(true);
    try {
      const res = await fetch("/api/admin/donations/receipt", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          id: donation.id,
          send_email: true,
          donor_email: targetEmail,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (onReceiptUpdated && data.donation) onReceiptUpdated(data.donation);
        if (onNotify) {
          onNotify(
            data.emailSent
              ? `✅ Official 80G Receipt (${data.receiptId}) emailed to ${targetEmail}!`
              : `Receipt ${data.receiptId} generated (configure SMTP/Resend if email was not delivered).`
          );
        }
      } else {
        if (onNotify) onNotify(data.error || "Failed to send receipt email.");
      }
    } catch {
      if (onNotify) onNotify("Error emailing donation receipt.");
    } finally {
      setSendingEmail(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
      <div className="fixed inset-0" onClick={onClose} />
      <div className="relative z-10 w-full max-w-2xl bg-zinc-950 border border-zinc-800 rounded-3xl p-6 sm:p-8 shadow-2xl text-left space-y-5 my-8">
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-zinc-800 pb-4">
          <div>
            <span className="px-2.5 py-1 rounded-full bg-emerald-500/15 text-[#52c47c] border border-emerald-500/30 text-[10px] font-black uppercase tracking-wider">
              🧾 Admin 80G Receipt Generator
            </span>
            <h3 className="text-xl font-black text-white mt-2">
              Official Donation Receipt — {donation.name || "Donor"}
            </h3>
            <p className="text-xs text-zinc-400 font-mono mt-0.5">
              Receipt No: {receiptId}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="h-9 w-9 rounded-full bg-zinc-900 hover:bg-zinc-800 text-zinc-300 flex items-center justify-center cursor-pointer border border-zinc-800"
          >
            ✕
          </button>
        </div>

        {/* Printable Styled Receipt Card */}
        <div className="bg-white text-zinc-900 rounded-2xl p-6 border border-zinc-200 shadow-inner space-y-4">
          <div className="border-b border-zinc-200 pb-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h4 className="text-base font-black text-[#1E4D2B] uppercase tracking-tight">
                Kanha Sarthi Foundation
              </h4>
              <p className="text-[10px] text-zinc-500 font-bold">
                Section 8 Registered NGO • Official 80G Donation Tax Receipt
              </p>
              <p className="text-[10px] text-zinc-500">
                Greater Noida, U.P. • kanhasarthifoundation223@gmail.com
              </p>
            </div>
            <div className="sm:text-right">
              <span className="inline-block px-2.5 py-0.5 rounded bg-emerald-100 text-[#1E4D2B] text-[10px] font-black uppercase">
                80G Receipt
              </span>
              <p className="text-[11px] font-mono font-bold text-zinc-800 mt-1">{receiptId}</p>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-xs border-b border-zinc-200 pb-3">
            <div className="space-y-0.5">
              <span className="text-[9px] font-black uppercase text-zinc-400 block">
                Donor Details
              </span>
              <p className="font-black text-zinc-900 text-sm">
                {donation.is_anonymous ? "Anonymous Supporter" : donation.name}
              </p>
              {(donation.email || donation.marketing_email) && (
                <p className="text-zinc-600">{donation.email || donation.marketing_email}</p>
              )}
              {(donation.phone || donation.marketing_phone) && (
                <p className="text-zinc-600">{donation.phone || donation.marketing_phone}</p>
              )}
              {donation.address && <p className="text-zinc-600">{donation.address}</p>}
            </div>

            <div className="sm:text-right space-y-0.5">
              <span className="text-[9px] font-black uppercase text-zinc-400 block">
                Transaction Details
              </span>
              <p className="font-bold text-zinc-800">Date: {txDate}</p>
              <p className="text-zinc-600">
                Payment Mode: {donation.payment_method || "Online / UPI"}
              </p>
              {utrRef && <p className="text-zinc-600 font-mono text-[11px]">UTR: {utrRef}</p>}
              <p className="font-black text-[#1E4D2B]">
                Status: {donation.payment_status || "SUCCESS"}
              </p>
            </div>
          </div>

          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-zinc-200 text-[10px] uppercase text-zinc-500">
                <th className="pb-1.5">Sponsored Cause</th>
                <th className="pb-1.5 text-right">Amount</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-100">
              {causes.map((c, idx) => (
                <tr key={idx}>
                  <td className="py-2 font-bold text-zinc-800">{c}</td>
                  <td className="py-2 text-right font-black text-zinc-900">
                    {idx === 0 ? donation.amount : "-"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          <div className="border-t border-zinc-200 pt-3 flex items-center justify-between">
            <p className="text-[10px] text-zinc-500 max-w-xs">
              * Official computer-generated 80G tax receipt issued by Kanha Sarthi Foundation.
            </p>
            <div className="text-right">
              <span className="text-[9px] font-black uppercase text-zinc-400 block">
                Total Contribution
              </span>
              <span className="text-lg font-black text-[#1E4D2B]">{donation.amount}</span>
            </div>
          </div>
        </div>

        {/* Email Dispatch Bar */}
        <div className="flex flex-col sm:flex-row gap-2 items-stretch sm:items-center bg-zinc-900/70 p-3.5 rounded-2xl border border-zinc-800">
          <input
            type="email"
            value={customEmail}
            onChange={(e) => setCustomEmail(e.target.value)}
            placeholder="Donor email for sending 80G receipt..."
            className="flex-1 px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
          />
          <button
            type="button"
            disabled={sendingEmail}
            onClick={handleSendEmailReceipt}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-xs font-black rounded-xl cursor-pointer whitespace-nowrap"
          >
            {sendingEmail ? "Sending..." : "📧 Email Receipt to Donor"}
          </button>
        </div>

        {/* Action Buttons */}
        <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
          <a
            href={receiptPageUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl"
          >
            🖨️ Open Full Receipt Page ↗
          </a>
          {waUrl && (
            <a
              href={waUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl"
            >
              📲 Send on WhatsApp
            </a>
          )}
          <button
            type="button"
            onClick={() => exportSingleDonationReceiptPDF(donation)}
            className="px-5 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase rounded-xl cursor-pointer shadow-lg"
          >
            📄 Download 80G Receipt PDF
          </button>
        </div>
      </div>
    </div>
  );
}
