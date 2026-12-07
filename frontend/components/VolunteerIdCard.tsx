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
 * Generates deterministic crisp barcode bar widths/positions from a Volunteer ID string.
 */
export function buildBarcodeBars(value: string): { x: number; w: number }[] {
  const seedStr = (value || "KSF-VOL-001").toUpperCase();
  const bars: { x: number; w: number }[] = [];
  let cursor = 2;

  // Guard bars start
  bars.push({ x: cursor, w: 2 });
  cursor += 3.5;
  bars.push({ x: cursor, w: 1.5 });
  cursor += 4;

  for (let i = 0; i < seedStr.length; i++) {
    const code = seedStr.charCodeAt(i);
    for (let bit = 0; bit < 5; bit++) {
      const isThick = ((code >> bit) & 1) === 1;
      const barWidth = isThick ? 3.2 : 1.5;
      const gapWidth = ((code >> ((bit + 2) % 6)) & 1) === 1 ? 2.6 : 1.5;
      bars.push({ x: cursor, w: barWidth });
      cursor += barWidth + gapWidth;
    }
  }

  // Guard bars end
  bars.push({ x: cursor, w: 1.5 });
  cursor += 3.5;
  bars.push({ x: cursor, w: 2 });

  return bars;
}

export default function VolunteerIdCard({
  data,
  printId = "volunteer-id-card-print",
}: VolunteerIdCardProps) {
  const logoSrc = data.logo || "/kanha_id_logo.jpg";
  const initials = getInitials(data.name);
  const cardIdText = (data.card_id || "KSF-VOL-001").toUpperCase();
  const bars = buildBarcodeBars(cardIdText);
  const totalBarWidth =
    bars.length > 0 ? bars[bars.length - 1].x + bars[bars.length - 1].w + 2 : 180;

  const hasCustomHeaderText = Boolean(
    (data.org_title && data.org_title.trim()) ||
      (data.org_subtitle && data.org_subtitle.trim())
  );
  const ribbonText =
    data.ribbon_text !== undefined ? data.ribbon_text : "VOLUNTEER IDENTITY CARD";
  const taglineText =
    data.tagline_text !== undefined
      ? data.tagline_text
      : "Registered Section 8 NGO • Serving Humanity";

  return (
    <div
      id={printId}
      className="w-[340px] max-w-full mx-auto rounded-[18px] overflow-hidden bg-white text-gray-900 shadow-2xl border border-gray-300 relative select-none"
      style={{ fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif" }}
    >
      {/* Curved Golden-Amber Left & Right Edge Accents */}
      <svg
        viewBox="0 0 340 540"
        preserveAspectRatio="none"
        className="absolute inset-0 w-full h-full pointer-events-none z-0"
        aria-hidden="true"
      >
        <path
          d="M 0,105 Q 16,270 0,435 L 0,105 Z"
          fill="#F59E0B"
          opacity="0.9"
        />
        <path
          d="M 340,35 Q 320,275 340,515 L 340,35 Z"
          fill="#F59E0B"
          opacity="0.95"
        />
        <path
          d="M 339,55 Q 323,275 339,495"
          fill="none"
          stroke="#1E4D2B"
          strokeWidth="1.5"
          opacity="0.65"
        />
      </svg>

      {/* Card Inner Foreground */}
      <div className="relative z-10 px-4 pt-3 pb-3.5 flex flex-col items-center text-center">
        {/* 1. TOP HEADER: FOUNDATION LOGO + OPTIONAL HEADER TEXT + RIBBON BANNER */}
        <div className="w-full flex flex-col items-center">
          {hasCustomHeaderText ? (
            <div className="flex items-center justify-center gap-2.5 w-full px-1">
              <div className="h-12 max-w-[115px] flex items-center justify-center overflow-hidden shrink-0">
                <img
                  src={logoSrc}
                  alt="Kanha Sarthi Foundation Logo"
                  className="h-full w-auto object-contain"
                />
              </div>
              <div className="text-left leading-tight">
                {data.org_title && (
                  <h3 className="text-[15px] font-black tracking-tight text-[#1E4D2B] uppercase leading-none">
                    {data.org_title}
                  </h3>
                )}
                {data.org_subtitle && (
                  <p className="text-[10px] font-bold text-gray-700 tracking-wide mt-0.5">
                    {data.org_subtitle}
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="w-full px-1 flex items-center justify-center">
              <img
                src={logoSrc}
                alt="Kanha Sarthi Foundation Logo"
                className="max-h-[62px] w-auto max-w-full object-contain mx-auto"
              />
            </div>
          )}

          {/* Dark Ribbon Strip */}
          {ribbonText && (
            <div
              className="mt-1.5 w-[92%] py-0.5 px-3 bg-[#1E4D2B] text-[#FDE68A] text-[9.5px] font-black uppercase tracking-[0.2em] shadow-xs"
              style={{
                clipPath: "polygon(0 0, 100% 0, 97% 50%, 100% 100%, 0 100%, 3% 50%)",
              }}
            >
              {ribbonText}
            </div>
          )}
          {taglineText && (
            <p className="text-[8.5px] font-bold text-gray-600 mt-0.5">
              {taglineText}
            </p>
          )}
        </div>

        {/* 2. CIRCULAR VOLUNTEER PHOTO WITH STAGGERED TWO-TONE RING ARCS */}
        <div className="relative my-2.5 h-[172px] w-[172px] flex items-center justify-center">
          <svg
            viewBox="0 0 200 200"
            className="absolute inset-0 w-full h-full pointer-events-none"
            aria-hidden="true"
          >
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
            <path
              d="M 100 15 A 85 85 0 0 1 185 100"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="16"
              strokeLinecap="butt"
            />
            <path
              d="M 15 100 A 85 85 0 0 0 100 185"
              fill="none"
              stroke="#F59E0B"
              strokeWidth="16"
              strokeLinecap="butt"
            />
          </svg>

          <div className="h-[140px] w-[140px] rounded-full overflow-hidden bg-gray-100 border-2 border-white shadow-inner flex items-center justify-center relative z-10">
            {data.photo ? (
              <img
                src={data.photo}
                alt={data.name || "Volunteer Photo"}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-3xl font-black text-[#1E4D2B]">{initials}</span>
            )}
          </div>
        </div>

        {/* 3. BOLD CENTERED VOLUNTEER CREDENTIALS (NAME, ID, ROLE, PHONE, ADDRESS) */}
        <div className="w-full space-y-0.5 px-2">
          <h4 className="text-[16px] font-black uppercase tracking-wide text-gray-900 leading-tight">
            {data.name || "VOLUNTEER NAME"}
          </h4>
          {cardIdText && (
            <p className="text-[13px] font-extrabold text-gray-900 tracking-wider font-mono">
              {cardIdText}
            </p>
          )}
          {data.role && (
            <p className="text-[13px] font-black uppercase text-[#1E4D2B] tracking-wider">
              {data.role}
            </p>
          )}
          <div className="pt-1 space-y-0.5 text-[10.5px] text-gray-800 leading-snug">
            {data.phone && (
              <p className="font-bold">
                Phone: <span className="font-extrabold">{data.phone}</span>
              </p>
            )}
            {data.address && (
              <p className="font-semibold text-gray-700 line-clamp-2">
                Address: {data.address}
              </p>
            )}
          </div>
        </div>

        {/* 4. BARCODE STRIP */}
        <div className="w-full flex justify-center my-2 px-4">
          <svg
            viewBox={`0 0 ${totalBarWidth} 36`}
            className="h-[36px] w-[78%] max-w-[235px]"
            aria-label={`Barcode ${cardIdText}`}
          >
            {bars.map((bar, idx) => (
              <rect
                key={idx}
                x={bar.x}
                y={0}
                width={bar.w}
                height={36}
                fill="#111827"
              />
            ))}
          </svg>
        </div>

        {/* 5. BOTTOM NGO FOOTER: NGO ADDRESS, EMAIL & WEBSITE */}
        <div className="w-full pt-1.5 border-t border-gray-200 px-1 space-y-0.5 text-[9px] text-gray-800 leading-tight font-medium">
          {data.ngo_address && (
            <p className="font-semibold text-gray-800">
              {data.ngo_address}
            </p>
          )}
          {(data.ngo_email || data.website) && (
            <p className="text-gray-700 break-all">
              {data.ngo_email && (
                <>
                  Email : <span className="font-semibold">{data.ngo_email}</span>
                </>
              )}
              {data.ngo_email && data.website ? " | " : ""}
              {data.website && (
                <>
                  Website : <span className="font-bold text-[#1E4D2B]">{data.website}</span>
                </>
              )}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
