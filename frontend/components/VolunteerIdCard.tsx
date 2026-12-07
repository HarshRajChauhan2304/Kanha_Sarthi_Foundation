"use client";

import React from "react";

export interface VolunteerIdCardData {
  issued?: boolean;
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
  issued_at?: string;
}

interface VolunteerIdCardProps {
  data: VolunteerIdCardData;
  printId?: string;
}

function getInitials(name: string): string {
  const parts = String(name || "V")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (parts.length === 0) return "KS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Standard CR80 / ISO 7810 ID-1 Portrait Identity Card (54mm x 85.6mm ratio = 1 : 1.585).
 */
export default function VolunteerIdCard({
  data,
  printId = "volunteer-id-card-print",
}: VolunteerIdCardProps) {
  const logoSrc = data.logo || "/kanha_id_logo.jpg";
  const initials = getInitials(data.name);
  const cardIdText = (data.card_id || "KSF-001").toUpperCase();

  const hasCustomHeaderText = Boolean(
    (data.org_title && data.org_title.trim()) ||
      (data.org_subtitle && data.org_subtitle.trim())
  );
  const taglineText =
    data.tagline_text !== undefined ? data.tagline_text : "Section 8 Registered NGO";
  const ribbonText =
    data.ribbon_text !== undefined ? data.ribbon_text : "IDENTITY CARD";

  return (
    <div
      id={printId}
      className="w-[264px] h-[418px] max-w-full mx-auto rounded-[14px] overflow-hidden bg-white text-gray-900 shadow-2xl border border-gray-300 relative select-none flex flex-col justify-between"
      style={{
        fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif",
        WebkitPrintColorAdjust: "exact",
        printColorAdjust: "exact",
      }}
    >
      {/* Curved Golden-Amber Left & Right Edge Accents (below top logo) */}
      <svg
        viewBox="0 0 264 418"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none z-0"
        aria-hidden="true"
      >
        <path
          d="M 0,94 Q 11,246 0,400 L 0,94 Z"
          fill="#F59E0B"
          opacity="0.9"
        />
        <path
          d="M 264,84 Q 249,246 264,410 L 264,84 Z"
          fill="#F59E0B"
          opacity="0.95"
        />
        <path
          d="M 263,94 Q 251,246 263,398"
          fill="none"
          stroke="#1E4D2B"
          strokeWidth="1.2"
          opacity="0.65"
        />
      </svg>

      {/* Top Section: Full-width Rectangle Logo + NGO Text + Auto-sized Green Belt */}
      <div>
        <div className="relative z-10 w-full bg-white pt-1 px-1">
          {hasCustomHeaderText ? (
            <div className="flex items-center justify-center gap-2 w-full px-1.5 py-0.5">
              <div className="h-9 max-w-[100px] flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={logoSrc}
                  alt="Kanha Sarthi Foundation Logo"
                  className="h-full w-auto object-contain opacity-88 brightness-105 contrast-90"
                />
              </div>
              <div className="text-left leading-tight">
                {data.org_title && (
                  <h3 className="text-[11.5px] font-bold tracking-tight text-[#1E4D2B] uppercase leading-none">
                    {data.org_title}
                  </h3>
                )}
                {data.org_subtitle && (
                  <p className="text-[8.5px] font-semibold text-gray-700 tracking-wide mt-0.5">
                    {data.org_subtitle}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="w-full">
              <img
                src={logoSrc}
                alt="Kanha Sarthi Foundation Logo"
                className="w-full h-auto max-h-[68px] object-contain block opacity-88 brightness-105 contrast-90"
              />
            </div>
          )}
        </div>

        <div className="relative z-10 px-3 pt-0.5 flex flex-col items-center text-center">
          {taglineText && (
            <p className="text-[8.5px] font-bold text-gray-700 tracking-wide leading-tight">
              {taglineText}
            </p>
          )}

          {ribbonText && (
            <div
              className="mt-0.5 inline-flex items-center justify-center w-auto min-w-[60%] max-w-[96%] px-4 py-0.5 bg-[#1E4D2B] text-[#FDE68A] text-[8.5px] font-black uppercase tracking-[0.16em] leading-snug text-center whitespace-normal break-words shadow-xs"
              style={{
                clipPath: "polygon(0 0, 100% 0, calc(100% - 6px) 50%, 100% 100%, 0 100%, 6px 50%)",
                WebkitPrintColorAdjust: "exact",
                printColorAdjust: "exact",
              }}
            >
              {ribbonText}
            </div>
          )}
        </div>
      </div>

      {/* Middle Section: Larger Photo Circle (with visible slate & gold arcs) + Bold Member Details */}
      <div className="relative z-10 px-3 flex flex-col items-center text-center my-auto py-0.5">
        <div className="relative mb-1.5 h-[148px] w-[148px] flex items-center justify-center">
          <svg
            viewBox="0 0 200 200"
            className="absolute inset-0 w-full h-full pointer-events-none z-20"
            aria-hidden="true"
          >
            {/* Slate grey quarter-arcs (top-left & bottom-right) */}
            <path
              d="M 100 24 A 76 76 0 0 0 24 100"
              fill="none"
              stroke="#4B5563"
              strokeWidth="4.5"
              strokeLinecap="butt"
            />
            <path
              d="M 176 100 A 76 76 0 0 1 100 176"
              fill="none"
              stroke="#4B5563"
              strokeWidth="4.5"
              strokeLinecap="butt"
            />
            {/* Thick golden-amber staggered quarter-arcs (top-right & bottom-left) */}
            <path
              d="M 100 14 A 86 86 0 0 1 186 100"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="15"
              strokeLinecap="butt"
            />
            <path
              d="M 14 100 A 86 86 0 0 0 100 186"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="15"
              strokeLinecap="butt"
            />
          </svg>

          {/* Inner Photo Circle sized strictly inside radius 76 so both arcs remain 100% visible */}
          <div className="h-[108px] w-[108px] rounded-full overflow-hidden bg-gray-100 border-2 border-white shadow-inner flex items-center justify-center relative z-10">
            {data.photo ? (
              <img
                src={data.photo}
                alt={data.name || "Member Photo"}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-2xl font-black text-[#1E4D2B]">{initials}</span>
            )}
          </div>
        </div>

        {/* Bold Centered Credentials (All Member Data Bold) */}
        <div className="w-full space-y-0.5 px-1">
          <h4 className="text-[13.5px] font-black uppercase tracking-wide text-gray-900 leading-tight">
            {data.name || "MEMBER NAME"}
          </h4>
          {cardIdText && (
            <p className="text-[11px] font-black text-gray-900 tracking-wider font-mono leading-tight">
              {cardIdText}
            </p>
          )}
          {data.role && (
            <p className="text-[11px] font-black uppercase text-[#1E4D2B] tracking-wider leading-tight">
              {data.role}
            </p>
          )}
          {(data.phone || data.address) && (
            <div className="pt-0.5 space-y-0.5 text-[9.2px] text-gray-900 leading-tight">
              {data.phone && (
                <p className="font-extrabold">
                  {data.phone}
                </p>
              )}
              {data.address && (
                <p className="font-extrabold text-gray-800 line-clamp-2">
                  {data.address}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      {/* Bottom NGO Footer: Tight spacing between Address, Email ID, Website Link */}
      <div className="relative z-10 px-3 pb-2 pt-1 border-t border-gray-200 mx-2 text-center space-y-0 text-[7.6px] text-gray-800 leading-[1.22]">
        {data.ngo_address && (
          <div className="font-bold text-gray-800 block m-0">
            {data.ngo_address}
          </div>
        )}
        {data.ngo_email && (
          <div className="font-bold text-gray-700 break-all block m-0">
            {data.ngo_email}
          </div>
        )}
        {data.website && (
          <div className="font-extrabold text-[#1E4D2B] break-all block m-0">
            {data.website}
          </div>
        )}
      </div>
    </div>
  );
}
