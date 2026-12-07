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
      <div className="relative z-10 px-4 pt-3.5 pb-4 flex flex-col items-center text-center">
        {/* 1. TOP HEADER: RECTANGLE LOGO -> SECTION 8 REGISTERED NGO -> GREEN BELT IDENTITY CARD */}
        <div className="w-full flex flex-col items-center">
          {hasCustomHeaderText ? (
            <div className="flex items-center justify-center gap-2.5 w-full px-1">
              <div className="h-12 max-w-[125px] flex items-center justify-center overflow-hidden shrink-0">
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
                className="w-full max-h-[68px] object-contain mx-auto"
              />
            </div>
          )}

          {/* Section 8 Registered NGO */}
          {taglineText && (
            <p className="text-[10px] font-extrabold text-gray-700 tracking-wide mt-1">
              {taglineText}
            </p>
          )}

          {/* Green Belt Ribbon with IDENTITY CARD */}
          {ribbonText && (
            <div
              className="mt-1.5 w-[92%] py-1 px-3 bg-[#1E4D2B] text-[#FDE68A] text-[10.5px] font-black uppercase tracking-[0.24em] shadow-xs"
              style={{
                clipPath: "polygon(0 0, 100% 0, 97% 50%, 100% 100%, 0 100%, 3% 50%)",
              }}
            >
              {ribbonText}
            </div>
          )}
        </div>

        {/* 2. CIRCULAR MEMBER PHOTO WITH STAGGERED TWO-TONE RING ARCS */}
        <div className="relative my-3.5 h-[176px] w-[176px] flex items-center justify-center">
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

          <div className="h-[144px] w-[144px] rounded-full overflow-hidden bg-gray-100 border-2 border-white shadow-inner flex items-center justify-center relative z-10">
            {data.photo ? (
              <img
                src={data.photo}
                alt={data.name || "Member Photo"}
                className="h-full w-full object-cover"
              />
            ) : (
              <span className="text-3xl font-black text-[#1E4D2B]">{initials}</span>
            )}
          </div>
        </div>

        {/* 3. BOLD CENTERED MEMBER DETAILS (NAME, ID, ROLE, PHONE, ADDRESS) */}
        <div className="w-full space-y-1 px-2 pb-2">
          <h4 className="text-[17px] font-black uppercase tracking-wide text-gray-900 leading-tight">
            {data.name || "MEMBER NAME"}
          </h4>
          {cardIdText && (
            <p className="text-[13.5px] font-extrabold text-gray-900 tracking-wider font-mono">
              {cardIdText}
            </p>
          )}
          {data.role && (
            <p className="text-[13.5px] font-black uppercase text-[#1E4D2B] tracking-wider">
              {data.role}
            </p>
          )}
          <div className="pt-1.5 space-y-0.5 text-[11px] text-gray-800 leading-snug">
            {data.phone && (
              <p className="font-bold">
                {data.phone}
              </p>
            )}
            {data.address && (
              <p className="font-semibold text-gray-700 line-clamp-2">
                {data.address}
              </p>
            )}
          </div>
        </div>

        {/* 4. BOTTOM NGO FOOTER: ADDRESS, EMAIL ID, WEBSITE LINK ON SEPARATE LINES */}
        <div className="w-full mt-2 pt-2.5 border-t border-gray-200 px-1 space-y-1 text-[9.5px] text-gray-800 leading-snug">
          {data.ngo_address && (
            <p className="font-semibold text-gray-800">
              {data.ngo_address}
            </p>
          )}
          {data.ngo_email && (
            <p className="font-semibold text-gray-700 break-all">
              {data.ngo_email}
            </p>
          )}
          {data.website && (
            <p className="font-bold text-[#1E4D2B] break-all">
              {data.website}
            </p>
          )}
        </div>
      </div>
    </div>
  );
}
