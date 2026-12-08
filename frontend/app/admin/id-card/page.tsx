"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { verifyServerSession } from "@/lib/session";
import { memberHasPermission } from "@/lib/ngo-roles";
import { exportVolunteerIdCardPDF } from "@/lib/report-export";
import VolunteerIdCard, { VolunteerIdCardData } from "@/components/VolunteerIdCard";

interface VolunteerRecord {
  id: number;
  name: string;
  email: string;
  phone: string;
  city: string;
  status?: string;
  profile_photo?: string;
  id_card?: VolunteerIdCardData;
  [key: string]: any;
}

interface DirectorRecord {
  id: number;
  name: string;
  role?: string;
  image?: string;
  quote?: string;
}

const ROLE_PRESETS = [
  "FOUNDER",
  "CO-FOUNDER",
  "DIRECTOR",
  "PROGRAM COORDINATOR",
  "VOLUNTEER",
  "INTERN",
];

export default function AdminIdCardGeneratorPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [isFullAdmin, setIsFullAdmin] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toastMsg, setToastMsg] = useState<string | null>(null);

  // Member directories
  const [volunteers, setVolunteers] = useState<VolunteerRecord[]>([]);
  const [directors, setDirectors] = useState<DirectorRecord[]>([]);
  const [memberSourceTab, setMemberSourceTab] = useState<"custom" | "volunteers" | "directors">("custom");
  const [memberSearch, setMemberSearch] = useState("");
  const [selectedVolunteer, setSelectedVolunteer] = useState<VolunteerRecord | null>(null);

  // NGO defaults
  const [ngoDefaults, setNgoDefaults] = useState({
    ngo_address: "G 96, Block G, Gamma 2, Greater Noida, U.P., India",
    ngo_email: "kanhasarthifoundation223@gmail.com",
    website: "kanhafoundation.org",
  });

  // Live ID Card data
  const [cardData, setCardData] = useState<VolunteerIdCardData>({
    card_id: "KSF-001",
    role: "FOUNDER",
    name: "",
    phone: "",
    address: "Greater Noida, U.P., India",
    photo: "",
    logo: "/kanha_id_logo.jpg",
    org_title: "",
    org_subtitle: "",
    tagline_text: "Section 8 Registered NGO",
    ribbon_text: "IDENTITY CARD",
    ngo_address: "G 96, Block G, Gamma 2, Greater Noida, U.P., India",
    ngo_email: "kanhasarthifoundation223@gmail.com",
    website: "kanhafoundation.org",
  });

  const [uploadingTarget, setUploadingTarget] = useState<"photo" | "logo" | null>(null);
  const [isDownloadingPdf, setIsDownloadingPdf] = useState(false);
  const [isIssuing, setIsIssuing] = useState(false);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3500);
  };

  useEffect(() => {
    let active = true;
    verifyServerSession().then(async (session) => {
      if (!active) return;
      const fullAdmin = session.authenticated && session.role === "admin";
      const hasIdPerm = session.authenticated && memberHasPermission(session.user, "manage_id_cards");
      if (!fullAdmin && !hasIdPerm) {
        router.push("/signin");
        return;
      }
      setIsFullAdmin(fullAdmin);
      setAuthorized(true);

      const adminUser = session.user;
      let resolvedNgoAddress = "G 96, Block G, Gamma 2, Greater Noida, U.P., India";
      let resolvedNgoEmail = "kanhasarthifoundation223@gmail.com";

      try {
        const [volRes, hlRes, contactRes, footerRes] = await Promise.all([
          fetch("/api/volunteer", { cache: "no-store" }).catch(() => null),
          fetch("/api/about-highlights", { cache: "no-store" }).catch(() => null),
          fetch("/api/contact-info", { cache: "no-store" }).catch(() => null),
          fetch("/api/footer", { cache: "no-store" }).catch(() => null),
        ]);

        if (contactRes?.ok) {
          const contacts = await contactRes.json();
          if (Array.isArray(contacts)) {
            const addrEntry = contacts.find((c: any) => String(c.type || "").toLowerCase() === "address");
            if (addrEntry?.value) resolvedNgoAddress = String(addrEntry.value).replace(/\n+/g, ", ");
            const emailEntry = contacts.find((c: any) => String(c.type || "").toLowerCase() === "email");
            if (emailEntry?.value) resolvedNgoEmail = String(emailEntry.value);
          }
        }
        if (footerRes?.ok) {
          const footerJson = await footerRes.json();
          if (!resolvedNgoEmail && footerJson?.contact?.email) {
            resolvedNgoEmail = footerJson.contact.email;
          }
        }

        if (!active) return;
        setNgoDefaults({
          ngo_address: resolvedNgoAddress,
          ngo_email: resolvedNgoEmail,
          website: "kanhafoundation.org",
        });

        let loadedVolunteers: VolunteerRecord[] = [];
        if (volRes?.ok) {
          const volJson = await volRes.json();
          if (Array.isArray(volJson)) {
            loadedVolunteers = volJson;
            setVolunteers(volJson);
          }
        }

        if (hlRes?.ok) {
          const hlJson = await hlRes.json();
          if (Array.isArray(hlJson?.directors)) {
            setDirectors(hlJson.directors);
          }
        }

        // Check optional ?volunteerId= query param
        const params = new URLSearchParams(window.location.search);
        const volIdParam = params.get("volunteerId");
        const matchedVol = volIdParam
          ? loadedVolunteers.find((v) => String(v.id) === String(volIdParam))
          : null;

        if (matchedVol) {
          setMemberSourceTab("volunteers");
          applyVolunteerToCard(matchedVol, {
            ngo_address: resolvedNgoAddress,
            ngo_email: resolvedNgoEmail,
            website: "kanhafoundation.org",
          });
        } else {
          setCardData((prev) => ({
            ...prev,
            name: prev.name || adminUser?.username || "Founder / Admin",
            phone: prev.phone || adminUser?.phone || "",
            photo: prev.photo || adminUser?.avatar || "",
            ngo_address: resolvedNgoAddress,
            ngo_email: resolvedNgoEmail,
          }));
        }
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [router]);

  const applyVolunteerToCard = (
    vol: VolunteerRecord,
    defaultsOverride?: typeof ngoDefaults
  ) => {
    const defs = defaultsOverride || ngoDefaults;
    const existing = vol.id_card;
    setSelectedVolunteer(vol);
    setCardData({
      issued: existing?.issued ?? false,
      card_id: existing?.card_id || `KSF-VOL-${String(vol.id).padStart(3, "0")}`,
      role: existing?.role || "VOLUNTEER",
      name: existing?.name || vol.name || "",
      phone: existing?.phone || vol.phone || "",
      address: existing?.address || vol.city || "",
      photo: existing?.photo || vol.profile_photo || "",
      logo: existing?.logo || "/kanha_id_logo.jpg",
      org_title: existing?.org_title ?? "",
      org_subtitle: existing?.org_subtitle ?? "",
      tagline_text:
        existing?.tagline_text && existing.tagline_text !== "Registered Section 8 NGO • Serving Humanity"
          ? existing.tagline_text
          : "Section 8 Registered NGO",
      ribbon_text:
        existing?.ribbon_text && existing.ribbon_text !== "VOLUNTEER IDENTITY CARD"
          ? existing.ribbon_text
          : "IDENTITY CARD",
      ngo_address: existing?.ngo_address || defs.ngo_address,
      ngo_email: existing?.ngo_email || defs.ngo_email,
      website: existing?.website || defs.website,
      issued_at: existing?.issued_at,
    });
  };

  const applyDirectorToCard = (dir: DirectorRecord, idx: number) => {
    setSelectedVolunteer(null);
    setCardData((prev) => ({
      ...prev,
      issued: false,
      card_id: `KSF-DIR-${String(dir.id || idx + 1).padStart(3, "0")}`,
      role: (dir.role || "DIRECTOR").toUpperCase(),
      name: dir.name || "",
      photo: dir.image || "",
      ngo_address: prev.ngo_address || ngoDefaults.ngo_address,
      ngo_email: prev.ngo_email || ngoDefaults.ngo_email,
      website: prev.website || ngoDefaults.website,
    }));
  };

  const handleResetCustomMember = () => {
    setSelectedVolunteer(null);
    setCardData((prev) => ({
      ...prev,
      issued: false,
      card_id: "KSF-001",
      role: "FOUNDER",
      name: "",
      phone: "",
      address: "",
      photo: "",
      logo: prev.logo || "/kanha_id_logo.jpg",
      tagline_text: prev.tagline_text || "Section 8 Registered NGO",
      ribbon_text: prev.ribbon_text || "IDENTITY CARD",
      ngo_address: ngoDefaults.ngo_address,
      ngo_email: ngoDefaults.ngo_email,
      website: ngoDefaults.website,
    }));
  };

  const handleImageUpload = async (
    e: React.ChangeEvent<HTMLInputElement>,
    target: "photo" | "logo"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingTarget(target);
    const formData = new FormData();
    formData.append("file", file);
    try {
      const res = await fetch("/api/upload", { method: "POST", body: formData });
      const json = await res.json();
      if (json.success && json.url) {
        setCardData((prev) => ({ ...prev, [target]: json.url }));
        showToast(target === "logo" ? "Logo uploaded!" : "Member photo uploaded!");
      } else {
        showToast(json.error || "Upload failed.");
      }
    } catch {
      showToast("Error uploading image.");
    } finally {
      setUploadingTarget(null);
      e.target.value = "";
    }
  };

  const handleDownloadPdf = async () => {
    setIsDownloadingPdf(true);
    try {
      await exportVolunteerIdCardPDF(cardData);
    } catch (err) {
      console.error("Error exporting ID Card PDF:", err);
      showToast("Failed to download PDF.");
    } finally {
      setIsDownloadingPdf(false);
    }
  };

  const handleIssueToVolunteer = async () => {
    if (!selectedVolunteer) return;
    setIsIssuing(true);
    const issuedPayload: VolunteerIdCardData = {
      ...cardData,
      issued: true,
      issued_at: new Date().toISOString(),
    };
    try {
      const res = await fetch("/api/volunteer", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...selectedVolunteer,
          profile_photo: cardData.photo || selectedVolunteer.profile_photo || "",
          id_card: issuedPayload,
        }),
      });
      const json = await res.json();
      if (json.success) {
        setVolunteers((prev) =>
          prev.map((v) =>
            v.id === selectedVolunteer.id
              ? { ...v, profile_photo: cardData.photo || v.profile_photo, id_card: issuedPayload }
              : v
          )
        );
        setSelectedVolunteer((prev) =>
          prev ? { ...prev, id_card: issuedPayload } : prev
        );
        setCardData(issuedPayload);
        showToast(`Identity Card issued & saved for ${cardData.name}!`);
      } else {
        showToast(json.error || "Failed to save ID Card.");
      }
    } catch {
      showToast("Error saving Identity Card.");
    } finally {
      setIsIssuing(false);
    }
  };

  const filteredVolunteers = volunteers.filter((v) => {
    const q = memberSearch.toLowerCase();
    return (
      (v.name || "").toLowerCase().includes(q) ||
      (v.email || "").toLowerCase().includes(q) ||
      (v.phone || "").toLowerCase().includes(q) ||
      (v.city || "").toLowerCase().includes(q)
    );
  });

  const filteredDirectors = directors.filter((d) => {
    const q = memberSearch.toLowerCase();
    return (
      (d.name || "").toLowerCase().includes(q) ||
      (d.role || "").toLowerCase().includes(q)
    );
  });

  if (!authorized) {
    return (
      <div className="min-h-screen bg-[#070b09] flex items-center justify-center text-white">
        <p className="text-zinc-400 text-sm">Verifying Admin session...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070b09] text-white py-8 px-4 sm:px-6 lg:px-8 text-left">
      <style>{`
        @media print {
          @page {
            size: 54mm 85.6mm;
            margin: 0;
          }
          html, body {
            margin: 0 !important;
            padding: 0 !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          body * {
            visibility: hidden;
          }
          #standalone-id-card-print, #standalone-id-card-print * {
            visibility: visible;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          #standalone-id-card-print {
            position: fixed;
            left: 0;
            top: 0;
            width: 264px !important;
            height: 418px !important;
            transform: scale(0.7727);
            transform-origin: top left;
            margin: 0 !important;
            border-radius: 0 !important;
            box-shadow: none !important;
            z-index: 99999;
          }
          .no-print {
            display: none !important;
          }
        }
      `}</style>

      {toastMsg && (
        <div className="no-print fixed top-6 right-6 z-50 px-5 py-3 bg-[#1E4D2B] border border-[#52c47c]/50 text-white text-xs font-bold rounded-2xl shadow-2xl">
          {toastMsg}
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-6">
        {/* Top Page Header */}
        <div className="no-print flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <span className="px-3 py-1 bg-emerald-500/10 text-[#52c47c] border border-emerald-500/20 text-[10px] font-black uppercase tracking-wider rounded-full">
              Admin Identity Card Studio
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-white mt-2">
              Member Identity Card Generator
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              Generate standard CR80 (54mm × 85.6mm) Identity Cards for Founder, Directors, Volunteers, or any Foundation Member.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 self-start">
            <a
              href={isFullAdmin ? "/admin" : "/volunteer/profile"}
              className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl transition-colors"
            >
              {isFullAdmin ? "← Back to Admin Dashboard" : "← Back to My Profile"}
            </a>
          </div>
        </div>

        {/* Member Selector Strip */}
        <div className="no-print bg-zinc-900/60 border border-zinc-800 rounded-2xl p-4 sm:p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  setMemberSourceTab("custom");
                  handleResetCustomMember();
                }}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  memberSourceTab === "custom"
                    ? "bg-[#F3A61E] text-black shadow"
                    : "bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-white"
                }`}
              >
                ➕ Custom / Founder / Any Member
              </button>
              <button
                type="button"
                onClick={() => setMemberSourceTab("volunteers")}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  memberSourceTab === "volunteers"
                    ? "bg-[#1E4D2B] text-white border border-emerald-500/40 shadow"
                    : "bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-white"
                }`}
              >
                🤝 Select Volunteer ({volunteers.length})
              </button>
              <button
                type="button"
                onClick={() => setMemberSourceTab("directors")}
                className={`px-4 py-2 rounded-xl text-xs font-black transition-all cursor-pointer ${
                  memberSourceTab === "directors"
                    ? "bg-[#1E4D2B] text-white border border-emerald-500/40 shadow"
                    : "bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-white"
                }`}
              >
                👔 Directors / Leadership ({directors.length})
              </button>
            </div>

            {memberSourceTab !== "custom" && (
              <input
                type="text"
                value={memberSearch}
                onChange={(e) => setMemberSearch(e.target.value)}
                placeholder="Search member by name, phone, city..."
                className="w-full sm:w-72 px-3.5 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
              />
            )}
          </div>

          {memberSourceTab === "volunteers" && (
            <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pr-1">
              {loading ? (
                <p className="text-xs text-zinc-400">Loading volunteers...</p>
              ) : filteredVolunteers.length === 0 ? (
                <p className="text-xs text-zinc-400">No volunteers match your search.</p>
              ) : (
                filteredVolunteers.map((v) => {
                  const isSelected = selectedVolunteer?.id === v.id;
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => applyVolunteerToCard(v)}
                      className={`p-3 rounded-xl border text-left flex items-center gap-3 transition-all cursor-pointer ${
                        isSelected
                          ? "bg-emerald-950/60 border-[#52c47c]"
                          : "bg-zinc-950/80 border-zinc-800 hover:border-zinc-700"
                      }`}
                    >
                      <img
                        src={v.profile_photo || "/kanha_logo_round.png"}
                        alt={v.name}
                        className="h-10 w-10 rounded-full object-cover border border-zinc-700 shrink-0"
                      />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-1">
                          <p className="text-xs font-bold text-white truncate">{v.name}</p>
                          {v.id_card?.issued && (
                            <span className="px-1.5 py-0.5 bg-emerald-500/20 text-[#52c47c] text-[9px] font-black rounded shrink-0">
                              Issued
                            </span>
                          )}
                        </div>
                        <p className="text-[10px] text-zinc-400 truncate">
                          {v.phone} • {v.city || "N/A"}
                        </p>
                      </div>
                    </button>
                  );
                })
              )}
            </div>
          )}

          {memberSourceTab === "directors" && (
            <div className="max-h-48 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5 pr-1">
              {filteredDirectors.length === 0 ? (
                <p className="text-xs text-zinc-400">No directors found in Highlights.</p>
              ) : (
                filteredDirectors.map((d, idx) => (
                  <button
                    key={d.id || idx}
                    type="button"
                    onClick={() => applyDirectorToCard(d, idx)}
                    className="p-3 rounded-xl border bg-zinc-950/80 border-zinc-800 hover:border-[#F3A61E] text-left flex items-center gap-3 transition-all cursor-pointer"
                  >
                    <img
                      src={d.image || "/kanha_logo_round.png"}
                      alt={d.name}
                      className="h-10 w-10 rounded-full object-cover border border-zinc-700 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-xs font-bold text-white truncate">{d.name}</p>
                      <p className="text-[10px] text-[#F3A61E] font-bold truncate">{d.role || "Director"}</p>
                    </div>
                  </button>
                ))
              )}
            </div>
          )}
        </div>

        {/* Main Studio Grid: Left Full Editor + Right Live Standard CR80 Preview */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Editor Panel */}
          <div className="no-print lg:col-span-7 bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
              <h2 className="text-sm font-black uppercase tracking-wider text-[#52c47c]">
                Customize ID Card Text &amp; Images
              </h2>
              {selectedVolunteer ? (
                <span className="px-2.5 py-1 bg-emerald-500/15 text-[#52c47c] border border-emerald-500/30 rounded-lg text-[10px] font-black">
                  Linked Volunteer: {selectedVolunteer.name}
                </span>
              ) : (
                <span className="px-2.5 py-1 bg-amber-500/15 text-[#F3A61E] border border-amber-500/30 rounded-lg text-[10px] font-black">
                  Custom / Member Mode
                </span>
              )}
            </div>

            {/* Role Quick Presets */}
            <div>
              <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">
                Quick Role Presets
              </label>
              <div className="flex flex-wrap gap-1.5">
                {ROLE_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setCardData((p) => ({ ...p, role: preset }))}
                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black uppercase border cursor-pointer transition-colors ${
                      cardData.role.toUpperCase() === preset
                        ? "bg-[#F3A61E] text-black border-[#F3A61E]"
                        : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white"
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>

            {/* Member Info Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Member Name
                </label>
                <input
                  type="text"
                  value={cardData.name}
                  onChange={(e) => setCardData((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Full Name"
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Member ID Number
                </label>
                <input
                  type="text"
                  value={cardData.card_id}
                  onChange={(e) => setCardData((p) => ({ ...p, card_id: e.target.value }))}
                  placeholder="e.g. KSF-001 or KSF-VOL-001"
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl font-mono text-[#52c47c] focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Role / Designation
                </label>
                <input
                  type="text"
                  value={cardData.role}
                  onChange={(e) => setCardData((p) => ({ ...p, role: e.target.value }))}
                  placeholder="e.g. FOUNDER / VOLUNTEER"
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Phone Number
                </label>
                <input
                  type="text"
                  value={cardData.phone}
                  onChange={(e) => setCardData((p) => ({ ...p, phone: e.target.value }))}
                  placeholder="+91 ..."
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                Member Address
              </label>
              <input
                type="text"
                value={cardData.address}
                onChange={(e) => setCardData((p) => ({ ...p, address: e.target.value }))}
                placeholder="City / Full Address"
                className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
              />
            </div>

            {/* Member Photo Upload */}
            <div>
              <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                Member Photo (Upload or URL)
              </label>
              <div className="flex flex-wrap gap-2">
                <input
                  type="text"
                  value={cardData.photo || ""}
                  onChange={(e) => setCardData((p) => ({ ...p, photo: e.target.value }))}
                  placeholder="https://..."
                  className="flex-1 min-w-[180px] px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                />
                <input
                  type="file"
                  id="standalone-idcard-photo-input"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => handleImageUpload(e, "photo")}
                />
                <button
                  type="button"
                  disabled={uploadingTarget === "photo"}
                  onClick={() => document.getElementById("standalone-idcard-photo-input")?.click()}
                  className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white rounded-xl font-bold cursor-pointer shrink-0"
                >
                  {uploadingTarget === "photo" ? "Uploading..." : "Upload Photo"}
                </button>
              </div>
            </div>

            {/* Logo & Header Section */}
            <div className="pt-3 border-t border-zinc-800 space-y-3.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-[#F3A61E]">
                Top Logo, Registration &amp; Green Belt Texts
              </p>

              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Foundation Logo Pic (Upload or URL)
                </label>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={cardData.logo || ""}
                    onChange={(e) => setCardData((p) => ({ ...p, logo: e.target.value }))}
                    placeholder="/kanha_id_logo.jpg"
                    className="flex-1 min-w-[180px] px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                  <input
                    type="file"
                    id="standalone-idcard-logo-input"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => handleImageUpload(e, "logo")}
                  />
                  <button
                    type="button"
                    disabled={uploadingTarget === "logo"}
                    onClick={() => document.getElementById("standalone-idcard-logo-input")?.click()}
                    className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white rounded-xl font-bold cursor-pointer shrink-0"
                  >
                    {uploadingTarget === "logo" ? "Uploading..." : "Upload Logo Pic"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setCardData((p) => ({ ...p, logo: "/kanha_id_logo.jpg" }))}
                    className="px-3 py-2.5 bg-zinc-950 hover:bg-zinc-800 text-amber-400 border border-zinc-800 rounded-xl font-bold cursor-pointer shrink-0"
                  >
                    Default Logo
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    NGO Registration Text
                  </label>
                  <input
                    type="text"
                    value={cardData.tagline_text ?? ""}
                    onChange={(e) => setCardData((p) => ({ ...p, tagline_text: e.target.value }))}
                    placeholder="Section 8 Registered NGO"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Green Belt Text (Auto-Resizes)
                  </label>
                  <input
                    type="text"
                    value={cardData.ribbon_text ?? ""}
                    onChange={(e) => setCardData((p) => ({ ...p, ribbon_text: e.target.value }))}
                    placeholder="IDENTITY CARD"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Header Title <span className="text-zinc-500 font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={cardData.org_title ?? ""}
                    onChange={(e) => setCardData((p) => ({ ...p, org_title: e.target.value }))}
                    placeholder="Leave blank if logo has text"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Header Subtitle <span className="text-zinc-500 font-normal">(optional)</span>
                  </label>
                  <input
                    type="text"
                    value={cardData.org_subtitle ?? ""}
                    onChange={(e) => setCardData((p) => ({ ...p, org_subtitle: e.target.value }))}
                    placeholder="Leave blank if logo has text"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>
              </div>
            </div>

            {/* Bottom Footer Details */}
            <div className="pt-3 border-t border-zinc-800 space-y-3.5">
              <p className="text-[10px] font-black uppercase tracking-wider text-[#F3A61E]">
                Bottom NGO Footer (3 Separate Lines)
              </p>
              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Line 1: NGO Address
                </label>
                <input
                  type="text"
                  value={cardData.ngo_address}
                  onChange={(e) => setCardData((p) => ({ ...p, ngo_address: e.target.value }))}
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Line 2: Email ID
                  </label>
                  <input
                    type="email"
                    value={cardData.ngo_email}
                    onChange={(e) => setCardData((p) => ({ ...p, ngo_email: e.target.value }))}
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Line 3: Website Link
                  </label>
                  <input
                    type="text"
                    value={cardData.website}
                    onChange={(e) => setCardData((p) => ({ ...p, website: e.target.value }))}
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>
              </div>
            </div>
          </div>

          {/* Right Live Preview & Export Panel */}
          <div className="lg:col-span-5 lg:sticky lg:top-8 bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 flex flex-col items-center space-y-5">
            <div className="no-print text-center space-y-1">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/25 text-[#52c47c] text-[10px] font-black uppercase tracking-wider">
                📏 Standard CR80 Size (54mm × 85.6mm)
              </span>
              <p className="text-[11px] text-zinc-400">
                ISO 7810 Standard Vertical ID Card • Print &amp; PVC Pouch Ready
              </p>
            </div>

            <VolunteerIdCard data={cardData} printId="standalone-id-card-print" />

            <div className="no-print w-full space-y-2.5 pt-2">
              <button
                type="button"
                disabled={isDownloadingPdf}
                onClick={handleDownloadPdf}
                className="w-full py-3 bg-red-650 hover:bg-red-700 disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow-lg cursor-pointer transition-colors"
              >
                {isDownloadingPdf ? "Generating Standard PDF..." : "📄 Download Standard ID Card PDF (54×85.6mm)"}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl cursor-pointer transition-colors"
              >
                🖨️ Print Standard ID Card
              </button>
              {selectedVolunteer && (
                <button
                  type="button"
                  disabled={isIssuing}
                  onClick={handleIssueToVolunteer}
                  className="w-full py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-50 text-white text-xs font-black uppercase tracking-wider rounded-xl shadow cursor-pointer transition-colors"
                >
                  {isIssuing
                    ? "Issuing..."
                    : `✅ Issue & Save to ${selectedVolunteer.name}'s Profile`}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

