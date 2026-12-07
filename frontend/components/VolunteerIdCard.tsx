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
  const logoSrc = data.logo || "/kanha_logo_round.png";
  const initials = getInitials(data.name);

  return (
    <div
      id={printId}
      className="w-[340px] max-w-full mx-auto rounded-[22px] overflow-hidden bg-white text-gray-900 shadow-2xl border-2 border-[#1E4D2B] select-none"
      style={{ fontFamily: "system-ui, -apple-system, sans-serif" }}
    >
      {/* 1. TOP SECTION: NGO LOGO + FOUNDATION TITLE */}
      <div className="bg-[#1E4D2B] text-white px-4 pt-4 pb-3.5 text-center relative">
        <div className="flex flex-col items-center gap-1.5">
          <div className="h-14 w-14 rounded-full bg-white p-1 shadow-md border-2 border-[#F3A61E] flex items-center justify-center overflow-hidden">
            <img
              src={logoSrc}
              alt="Kanha Sarthi Foundation Logo"
              className="h-full w-full object-contain rounded-full"
            />
          </div>
          <div>
            <h3 className="text-[14px] font-black tracking-wide uppercase leading-tight text-white">
              KANHA SARTHI FOUNDATION
            </h3>
            <p className="text-[9px] font-bold uppercase tracking-[0.2em] text-[#F3A61E] mt-0.5">
              Official Volunteer Identity Card
            </p>
          </div>
        </div>
        <div className="absolute bottom-0 left-0 right-0 h-1 bg-[#F3A61E]" />
      </div>

      {/* 2. VOLUNTEER PHOTO & ROLE */}
      <div className="px-5 pt-4 pb-3 bg-gradient-to-b from-emerald-50/60 to-white flex flex-col items-center text-center">
        <div className="h-24 w-24 rounded-2xl overflow-hidden border-[3px] border-[#1E4D2B] shadow-md bg-emerald-50 flex items-center justify-center">
          {data.photo ? (
            <img
              src={data.photo}
              alt={data.name || "Volunteer Photo"}
              className="h-full w-full object-cover"
            />
          ) : (
            <span className="text-2xl font-black text-[#1E4D2B]">{initials}</span>
          )}
        </div>

        {/* Role Pill */}
        <span className="mt-2.5 inline-flex items-center px-3.5 py-1 rounded-full bg-[#1E4D2B] text-[#F3A61E] text-[10px] font-black uppercase tracking-[0.16em] shadow-xs">
          {data.role || "VOLUNTEER"}
        </span>

        {/* Volunteer Name prominently displayed */}
        <h4 className="mt-2 text-base font-black text-gray-900 tracking-tight leading-snug">
          {data.name || "Volunteer Name"}
        </h4>
      </div>

      {/* 3. VOLUNTEER DETAILS: ID, NAME, PHONE NUMBER & ADDRESS */}
      <div className="px-5 pb-4">
        <div className="rounded-xl bg-gray-50 border border-gray-200 divide-y divide-gray-200 text-left text-[11px]">
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[9px] font-black uppercase tracking-wider text-gray-500 shrink-0">
              Volunteer ID
            </span>
            <span className="font-mono font-black text-[#1E4D2B] text-xs">
              {data.card_id || "KSF-VOL-001"}
            </span>
          </div>
          <div className="px-3 py-2 flex items-start justify-between gap-2">
            <span className="text-[9px] font-black uppercase tracking-wider text-gray-500 shrink-0 mt-0.5">
              Name
            </span>
            <span className="font-bold text-gray-900 text-right leading-tight">
              {data.name || "-"}
            </span>
          </div>
          <div className="px-3 py-2 flex items-center justify-between gap-2">
            <span className="text-[9px] font-black uppercase tracking-wider text-gray-500 shrink-0">
              Phone No.
            </span>
            <span className="font-bold text-gray-900">
              {data.phone || "-"}
            </span>
          </div>
          <div className="px-3 py-2 flex items-start justify-between gap-2">
            <span className="text-[9px] font-black uppercase tracking-wider text-gray-500 shrink-0 mt-0.5">
              Address
            </span>
            <span className="font-semibold text-gray-700 text-right leading-snug">
              {data.address || "-"}
            </span>
          </div>
        </div>
      </div>

      {/* 4. BOTTOM NGO FOOTER: NGO ADDRESS, EMAIL & WEBSITE NAME */}
      <div className="bg-[#15381E] text-white px-4 py-3 text-center space-y-1 border-t-2 border-[#F3A61E]">
        <p className="text-[9px] text-emerald-100 leading-snug">
          <span className="font-black text-[#F3A61E] uppercase">NGO Address: </span>
          {data.ngo_address || "G 96, Block G, Gamma 2, Greater Noida, U.P., India"}
        </p>
        <p className="text-[9px] text-emerald-100 break-all">
          <span className="font-black text-[#F3A61E] uppercase">Email: </span>
          {data.ngo_email || "kanhasarthifoundation223@gmail.com"}
        </p>
        <p className="text-[9.5px] font-black tracking-wide text-[#F3A61E]">
          🌐 {data.website || "kanhafoundation.org"}
        </p>
      </div>
    </div>
  );
}
