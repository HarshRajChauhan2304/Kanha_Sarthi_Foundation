"use client";

import React, { useEffect, useState } from "react";
import { verifyServerSession } from "@/lib/session";
import { memberHasPermission } from "@/lib/ngo-roles";
import {
  AssignedEventMember,
  AttendanceStatus,
  AttendanceVerificationStatus,
  EventAttendanceRecord,
  FoundationEvent,
  LeaveRequestRecord,
  enumerateEventDates,
  formatEventDate,
  resolveAttendanceVerification,
} from "@/lib/events-attendance";
import { exportEventAttendanceReportPDF } from "@/lib/report-export";
import StudyClassAttendancePanel from "@/components/StudyClassAttendancePanel";

const STATUS_OPTIONS: AttendanceStatus[] = ["Present", "Late", "Absent", "Excused"];
const LEAVE_TYPES = [
  "Personal / Family",
  "Sick / Medical Leave",
  "Academic / Exam",
  "Emergency",
  "Other",
];

export default function MemberAttendancePage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState<"admin" | "volunteer" | "user" | null>(null);
  const [sessionUser, setSessionUser] = useState<any>(null);

  const [events, setEvents] = useState<FoundationEvent[]>([]);
  const [attendance, setAttendance] = useState<EventAttendanceRecord[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [eventFilterMode, setEventFilterMode] = useState<"all" | "assigned">("all");
  const [portalTab, setPortalTab] = useState<"events" | "study">("events");
  const [studyEventId, setStudyEventId] = useState<number | null>(null);
  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");

  // Volunteer self check-in fields (Event selector + known assigned role)
  const [selfStatus, setSelfStatus] = useState<AttendanceStatus>("Present");
  const [selfRemarks, setSelfRemarks] = useState("");
  const [savingSelf, setSavingSelf] = useState(false);

  // Leave request fields (for every member)
  const [leaveEventId, setLeaveEventId] = useState<string>("");
  const [leaveStartDate, setLeaveStartDate] = useState<string>("");
  const [leaveEndDate, setLeaveEndDate] = useState<string>("");
  const [leaveType, setLeaveType] = useState<string>("Personal / Family");
  const [leaveReason, setLeaveReason] = useState<string>("");
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const [cancellingLeaveId, setCancellingLeaveId] = useState<number | null>(null);

  // Admin quick attendance & verification controls
  const [markingKey, setMarkingKey] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<number | null>(null);
  const [adhocName, setAdhocName] = useState("");
  const [adhocRole, setAdhocRole] = useState("Founder");
  const [adhocPhone, setAdhocPhone] = useState("");
  const [adhocStatus, setAdhocStatus] = useState<AttendanceStatus>("Present");

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const getTodayStr = () => new Date().toISOString().slice(0, 10);

  const fetchEventsAndAttendance = async (
    keepSelection = true,
    sessionUserOverride?: any,
    roleOverride?: "admin" | "volunteer" | "user" | null
  ) => {
    setLoadingData(true);
    try {
      const [evRes, attRes, leaveRes] = await Promise.all([
        fetch("/api/events", { cache: "no-store" }),
        fetch("/api/attendance", { cache: "no-store" }),
        fetch("/api/leave", { cache: "no-store" }),
      ]);
      const evData = evRes.ok ? await evRes.json() : [];
      const attData = attRes.ok ? await attRes.json() : [];
      const leaveData = leaveRes.ok ? await leaveRes.json() : [];

      const loadedEvents: FoundationEvent[] = Array.isArray(evData) ? evData : [];
      setEvents(loadedEvents);
      setAttendance(Array.isArray(attData) ? attData : []);
      setLeaveRequests(Array.isArray(leaveData) ? leaveData : []);

      const activeUser = sessionUserOverride ?? sessionUser;
      const activeRole = roleOverride ?? userRole;
      const myKey = activeUser ? `vol-${activeUser.id}` : "";
      const myEmail = String(activeUser?.email || "").toLowerCase().trim();

      if (loadedEvents.length > 0) {
        const firstAssigned =
          activeRole === "volunteer"
            ? loadedEvents.find((ev) =>
                (ev.assigned_members || []).some(
                  (m) =>
                    m.member_key === myKey ||
                    (activeUser?.id !== undefined && Number(m.volunteer_id) === Number(activeUser.id)) ||
                    (myEmail && String(m.email || "").toLowerCase().trim() === myEmail)
                )
              )
            : undefined;

        const target =
          keepSelection && selectedEventId
            ? loadedEvents.find((e) => e.id === selectedEventId) || firstAssigned || loadedEvents[0]
            : firstAssigned || loadedEvents[0];

        setSelectedEventId(target.id);
        setLeaveEventId((prev) => prev || String(target.id));
        const dates = enumerateEventDates(target.start_date, target.end_date);
        const today = getTodayStr();
        if (!selectedDate || !dates.includes(selectedDate)) {
          const pickedDate = dates.includes(today) ? today : dates[0] || target.start_date;
          setSelectedDate(pickedDate);
          setLeaveStartDate((prev) => prev || pickedDate);
          setLeaveEndDate((prev) => prev || pickedDate);
        }
      }
    } catch (err) {
      console.error("Failed loading attendance portal:", err);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    try {
      const params = new URLSearchParams(window.location.search);
      if (params.get("tab") === "study") {
        setPortalTab("study");
      }
      const evIdParam = params.get("event_id");
      if (evIdParam && !isNaN(Number(evIdParam))) {
        setStudyEventId(Number(evIdParam));
      }
    } catch {}
    let active = true;
    verifyServerSession().then((session) => {
      if (!active) return;
      if (session.authenticated && (session.role === "admin" || session.role === "volunteer")) {
        setAuthenticated(true);
        setUserRole(session.role);
        setSessionUser(session.user || null);
        fetchEventsAndAttendance(false, session.user || null, session.role);
      } else {
        setAuthenticated(false);
        setUserRole(session.role || null);
      }
      setCheckingAuth(false);
    });
    return () => {
      active = false;
    };
  }, []);

  const selectedEvent = events.find((e) => e.id === selectedEventId) || null;
  const selectedEventDates = selectedEvent
    ? enumerateEventDates(selectedEvent.start_date, selectedEvent.end_date)
    : [];

  useEffect(() => {
    if (!selectedEvent) return;
    const dates = enumerateEventDates(selectedEvent.start_date, selectedEvent.end_date);
    const today = getTodayStr();
    if (!dates.includes(selectedDate)) {
      setSelectedDate(dates.includes(today) ? today : dates[0] || selectedEvent.start_date);
    }
  }, [selectedEventId]);

  const dateAttendance = selectedEvent
    ? attendance.filter(
        (r) => Number(r.event_id) === Number(selectedEvent.id) && r.date === selectedDate
      )
    : [];

  const canVerifyTeam = userRole === "admin" || memberHasPermission(sessionUser, "verify_attendance");
  const canManageEvs = userRole === "admin" || memberHasPermission(sessionUser, "manage_events");
  const selfKey = sessionUser ? `vol-${sessionUser.id}` : "";
  const isMemberAssignedToEvent = (ev: FoundationEvent): AssignedEventMember | undefined => {
    if (!sessionUser) return undefined;
    const myEmail = String(sessionUser?.email || "").toLowerCase().trim();
    return (ev.assigned_members || []).find(
      (m) =>
        m.member_key === selfKey ||
        (sessionUser?.id !== undefined && Number(m.volunteer_id) === Number(sessionUser.id)) ||
        (myEmail && String(m.email || "").toLowerCase().trim() === myEmail)
    );
  };

  const assignedEvents = events.filter((ev) => Boolean(isMemberAssignedToEvent(ev)));
  const unassignedEvents = events.filter((ev) => !isMemberAssignedToEvent(ev));
  const displayedEvents =
    eventFilterMode === "assigned" && assignedEvents.length > 0 ? assignedEvents : events;

  const matchedMemberInSelected = selectedEvent ? isMemberAssignedToEvent(selectedEvent) : undefined;
  const resolvedMemberRole =
    matchedMemberInSelected?.role ||
    sessionUser?.ngo_role ||
    sessionUser?.id_card?.role ||
    (sessionUser?.role && sessionUser.role !== "volunteer" && sessionUser.role !== "admin"
      ? sessionUser.role
      : userRole === "admin"
      ? "Founder / Admin"
      : "Volunteer");

  const selfRecordOnDate = dateAttendance.find(
    (r) =>
      r.member_key === selfKey ||
      (matchedMemberInSelected && r.member_key === matchedMemberInSelected.member_key) ||
      (sessionUser?.email &&
        r.member_email?.toLowerCase() === sessionUser.email.toLowerCase())
  );

  const handleMarkSelfAttendance = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || !selectedDate || !sessionUser) return;
    setSavingSelf(true);
    try {
      const nowTime = new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: selectedEvent.id,
          date: selectedDate,
          member_key: matchedMemberInSelected?.member_key || selfKey,
          member_name:
            matchedMemberInSelected?.name ||
            sessionUser.username ||
            sessionUser.name ||
            sessionUser.email ||
            "Member",
          member_role: resolvedMemberRole,
          member_email: sessionUser.email || "",
          member_phone: sessionUser.phone || matchedMemberInSelected?.phone || "",
          status: selfStatus,
          check_in_time: selfStatus === "Present" || selfStatus === "Late" ? nowTime : "",
          remarks: selfRemarks.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(
          userRole === "admin"
            ? `Attendance marked as ${selfStatus} for ${formatEventDate(selectedDate)}!`
            : `Attendance submitted (${selfStatus}) — Sent for Admin Verification!`
        );
        await fetchEventsAndAttendance(true);
      } else {
        notify(json.error || "Failed to mark attendance.");
      }
    } catch {
      notify("Error saving attendance.");
    } finally {
      setSavingSelf(false);
    }
  };

  const handleAdminVerifyRecord = async (
    recordId: number,
    verificationStatus: AttendanceVerificationStatus
  ) => {
    if (!canVerifyTeam) return;
    setVerifyingId(recordId);
    try {
      const res = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: recordId, verification_status: verificationStatus }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(`Attendance ${verificationStatus}!`);
        await fetchEventsAndAttendance(true);
      } else {
        notify(json.error || "Failed verifying attendance.");
      }
    } catch {
      notify("Error verifying attendance.");
    } finally {
      setVerifyingId(null);
    }
  };

  const handleSubmitLeaveRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!leaveStartDate || !leaveReason.trim()) {
      notify("Please select Leave Date and write Reason.");
      return;
    }
    const effEnd = leaveEndDate || leaveStartDate;
    if (effEnd < leaveStartDate) {
      notify("Leave End Date must be on or after Start Date.");
      return;
    }
    setSubmittingLeave(true);
    try {
      const evMatch = leaveEventId
        ? events.find((ev) => String(ev.id) === String(leaveEventId))
        : null;
      const res = await fetch("/api/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: evMatch ? evMatch.id : null,
          event_title: evMatch ? evMatch.title : "General Leave",
          member_role: resolvedMemberRole,
          member_name:
            sessionUser?.username || sessionUser?.name || sessionUser?.email || "Member",
          member_phone: sessionUser?.phone || "",
          start_date: leaveStartDate,
          end_date: effEnd,
          leave_type: leaveType,
          reason: leaveReason.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify("Leave request submitted! Admin will review & verify it.");
        setLeaveReason("");
        await fetchEventsAndAttendance(true);
      } else {
        notify(json.error || "Failed submitting leave request.");
      }
    } catch {
      notify("Error submitting leave request.");
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handleCancelLeaveRequest = async (id: number) => {
    setCancellingLeaveId(id);
    try {
      const res = await fetch(`/api/leave?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        notify("Leave request cancelled.");
        await fetchEventsAndAttendance(true);
      } else {
        notify("Unable to cancel leave request.");
      }
    } catch {
      notify("Error cancelling leave.");
    } finally {
      setCancellingLeaveId(null);
    }
  };

  const handleAdminMarkMember = async (
    member: AssignedEventMember,
    status: AttendanceStatus
  ) => {
    if (!selectedEvent || !selectedDate || !canVerifyTeam) return;
    setMarkingKey(member.member_key);
    try {
      const nowTime = new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: selectedEvent.id,
          date: selectedDate,
          member_key: member.member_key,
          member_name: member.name,
          member_role: member.role,
          member_email: member.email || "",
          member_phone: member.phone || "",
          status,
          check_in_time: status === "Present" || status === "Late" ? nowTime : "",
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(`${member.name} (${member.role}) marked ${status}.`);
        await fetchEventsAndAttendance(true);
      } else {
        notify(json.error || "Failed to update attendance.");
      }
    } catch {
      notify("Error marking attendance.");
    } finally {
      setMarkingKey(null);
    }
  };

  const handleAdminAddMemberMark = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!adhocName.trim() || !selectedEvent || !selectedDate) return;
    const key = `adhoc-${adhocRole.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${adhocName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    await handleAdminMarkMember(
      {
        member_key: key,
        name: adhocName.trim(),
        role: adhocRole,
        phone: adhocPhone.trim(),
      },
      adhocStatus
    );
    setAdhocName("");
    setAdhocPhone("");
  };

  const rosterForDate: AssignedEventMember[] = selectedEvent
    ? (() => {
        const list = [...(selectedEvent.assigned_members || [])];
        const keys = new Set(list.map((m) => m.member_key));
        for (const r of dateAttendance) {
          if (!keys.has(r.member_key)) {
            keys.add(r.member_key);
            list.push({
              member_key: r.member_key,
              name: r.member_name,
              role: r.member_role,
              email: r.member_email,
              phone: r.member_phone,
            });
          }
        }
        return list;
      })()
    : [];

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#070b09] pt-28 flex items-center justify-center text-white">
        <p className="text-zinc-400 text-sm">Loading Member Attendance Portal...</p>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="min-h-screen bg-[#070b09] pt-28 px-4 flex items-center justify-center text-white">
        <div className="max-w-md w-full bg-zinc-900/70 border border-zinc-800 rounded-3xl p-8 text-center space-y-4">
          <h1 className="text-xl font-black text-white">Team Attendance Portal</h1>
          <p className="text-xs text-zinc-400 leading-relaxed">
            This Member Attendance module is for Foundation Volunteers, Founders, Co-Founders, and Admins. Please sign in with your Volunteer or Admin account.
          </p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <a
              href="/volunteer/profile"
              className="px-5 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black rounded-xl"
            >
              Volunteer Login
            </a>
            <a
              href="/signin"
              className="px-5 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black rounded-xl"
            >
              Admin Sign In
            </a>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070b09] text-white pt-24 pb-16 px-4 sm:px-6 lg:px-8 text-left">
      {toast && (
        <div className="fixed top-20 right-6 z-50 px-5 py-3 bg-[#1E4D2B] border border-[#52c47c]/50 text-white text-xs font-bold rounded-2xl shadow-2xl">
          {toast}
        </div>
      )}

      <div className="max-w-6xl mx-auto space-y-6">
        {/* Top Portal Banner */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 bg-emerald-500/15 text-[#52c47c] border border-emerald-500/30 text-[10px] font-black uppercase rounded-full">
                Member Attendance Module
              </span>
              <span className="px-3 py-1 bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[10px] font-black uppercase rounded-full">
                Role: {userRole === "admin" ? "Admin / Founder / Co-Founder" : (sessionUser?.ngo_role || "Volunteer")}
              </span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-black text-white mt-2">
              Event &amp; Daily Attendance Portal
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              Select an Admin-scheduled Event and specific event date to view assigned team members and mark attendance.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start">
            {(userRole === "admin" || canManageEvs || canVerifyTeam) && (
              <a
                href="/admin/events"
                className="px-4 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black rounded-xl shadow"
              >
                ⚙️ Manage Events &amp; Reports
              </a>
            )}
            {userRole !== "admin" && (
              <a
                href="/volunteer/profile"
                className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl"
              >
                ← My Profile Dashboard
              </a>
            )}
          </div>
        </div>

        {/* Portal Switcher: Event Team Attendance vs Study Kit Classes */}
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setPortalTab("events")}
            className={`px-4 py-2.5 rounded-2xl text-xs font-black border cursor-pointer transition-all ${
              portalTab === "events"
                ? "bg-[#1E4D2B] text-white border-[#52c47c] shadow-lg"
                : "bg-zinc-900/70 text-zinc-300 border-zinc-800 hover:border-zinc-700"
            }`}
          >
            👥 Team &amp; Event Attendance ({events.length})
          </button>
          <button
            type="button"
            onClick={() => setPortalTab("study")}
            className={`px-4 py-2.5 rounded-2xl text-xs font-black border cursor-pointer transition-all ${
              portalTab === "study"
                ? "bg-blue-600 text-white border-blue-400 shadow-lg"
                : "bg-zinc-900/70 text-zinc-300 border-zinc-800 hover:border-zinc-700"
            }`}
          >
            📚 Study Kit Classes Attendance (Online &amp; Offline)
          </button>
        </div>

        {portalTab === "study" ? (
          <StudyClassAttendancePanel
            userRole={userRole}
            sessionUser={sessionUser}
            events={events}
            initialEventId={studyEventId}
            onNotify={notify}
          />
        ) : loadingData ? (
          <div className="py-16 text-center text-zinc-400 text-sm">Loading scheduled events...</div>
        ) : events.length === 0 ? (
          <div className="bg-zinc-900/50 border border-zinc-800 rounded-3xl p-10 text-center space-y-3">
            <h3 className="text-base font-bold text-white">No Events Scheduled Yet</h3>
            <p className="text-xs text-zinc-400">
              {userRole === "admin"
                ? "Create events and assign Volunteers / Founders / Co-Founders from Event Management."
                : "Admin has not added any events yet. Check back once an event is scheduled."}
            </p>
            {userRole === "admin" && (
              <a
                href="/admin/events"
                className="inline-block px-5 py-2.5 bg-[#1E4D2B] text-white text-xs font-black rounded-xl"
              >
                + Add Event Now
              </a>
            )}
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left: Event List */}
            <div className="lg:col-span-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">
                  Select Event ({displayedEvents.length})
                </h2>
                {assignedEvents.length > 0 && (
                  <div className="flex gap-1">
                    <button
                      type="button"
                      onClick={() => setEventFilterMode("all")}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer border ${
                        eventFilterMode === "all"
                          ? "bg-[#1E4D2B] text-white border-[#52c47c]"
                          : "bg-zinc-900 text-zinc-400 border-zinc-800"
                      }`}
                    >
                      All ({events.length})
                    </button>
                    <button
                      type="button"
                      onClick={() => setEventFilterMode("assigned")}
                      className={`px-2 py-1 rounded-lg text-[10px] font-black cursor-pointer border ${
                        eventFilterMode === "assigned"
                          ? "bg-[#F3A61E] text-black border-[#F3A61E]"
                          : "bg-zinc-900 text-zinc-400 border-zinc-800"
                      }`}
                    >
                      My Assigned ({assignedEvents.length})
                    </button>
                  </div>
                )}
              </div>
              <div className="space-y-2.5 max-h-[65vh] overflow-y-auto pr-1">
                {displayedEvents.map((ev) => {
                  const isActive = ev.id === selectedEvent?.id;
                  const assignedEntry = isMemberAssignedToEvent(ev);
                  const isAssignedToMe = Boolean(assignedEntry);
                  const days = enumerateEventDates(ev.start_date, ev.end_date).length;
                  return (
                    <button
                      key={ev.id}
                      type="button"
                      onClick={() => setSelectedEventId(ev.id)}
                      className={`w-full text-left p-4 rounded-2xl border transition-all cursor-pointer space-y-1.5 ${
                        isActive
                          ? "bg-emerald-950/45 border-[#52c47c] shadow-lg"
                          : "bg-zinc-900/50 border-zinc-800 hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] font-black uppercase text-[#F3A61E]">
                          {ev.category || "Event"} • {days} {days === 1 ? "Day" : "Days"}
                        </span>
                        {isAssignedToMe && (
                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-[#52c47c] text-[9px] font-black">
                            Assigned ({assignedEntry?.role})
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-black text-white leading-snug">{ev.title}</h3>
                      <p className="text-[11px] text-zinc-400">
                        📅 {formatEventDate(ev.start_date)}
                        {ev.end_date !== ev.start_date ? ` → ${formatEventDate(ev.end_date)}` : ""}
                      </p>
                      <div className="flex items-center justify-between text-[10px] text-zinc-500">
                        <span className="truncate">
                          {ev.location ? `📍 ${ev.location}` : ""}
                        </span>
                        <span className="font-bold text-zinc-400 shrink-0">
                          👥 {(ev.assigned_members || []).length} Members
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Right: Selected Event Dates & Attendance */}
            {selectedEvent && (
              <div className="lg:col-span-8 space-y-5">
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <h2 className="text-xl font-black text-white">{selectedEvent.title}</h2>
                      <p className="text-xs text-zinc-400 mt-1">
                        📅 {formatEventDate(selectedEvent.start_date)}
                        {selectedEvent.end_date !== selectedEvent.start_date
                          ? ` to ${formatEventDate(selectedEvent.end_date)}`
                          : ""}
                        {selectedEvent.location ? ` • 📍 ${selectedEvent.location}` : ""}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setStudyEventId(selectedEvent.id);
                          setPortalTab("study");
                        }}
                        className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black rounded-xl cursor-pointer shadow"
                      >
                        📚 Mark Beneficiaries Attendance (This Event)
                      </button>
                      {userRole === "admin" && (
                        <button
                          type="button"
                          onClick={() => exportEventAttendanceReportPDF(selectedEvent, attendance)}
                          className="px-4 py-2 bg-red-650 hover:bg-red-700 text-white text-xs font-black rounded-xl cursor-pointer"
                        >
                          📄 Download PDF Report
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Date Picker Pills across Start -> End */}
                  <div className="space-y-2 border-t border-zinc-800 pt-4">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#F3A61E]">
                        Pick Event Date
                      </span>
                      <input
                        type="date"
                        value={selectedDate}
                        min={selectedEvent.start_date}
                        max={selectedEvent.end_date || selectedEvent.start_date}
                        onChange={(e) => setSelectedDate(e.target.value)}
                        onClick={(e) => {
                          try {
                            (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                          } catch {}
                        }}
                        style={{ colorScheme: "dark" }}
                        className="px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white cursor-pointer [color-scheme:dark] focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                      />
                    </div>
                    <div className="flex overflow-x-auto gap-2 pb-1 scrollbar-none">
                      {selectedEventDates.map((d, idx) => {
                        const isSelected = d === selectedDate;
                        return (
                          <button
                            key={d}
                            type="button"
                            onClick={() => setSelectedDate(d)}
                            className={`flex-shrink-0 px-3.5 py-2 rounded-xl text-xs font-bold border cursor-pointer transition-all ${
                              isSelected
                                ? "bg-[#1E4D2B] text-white border-[#52c47c] shadow"
                                : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                            }`}
                          >
                            Day {idx + 1}: {formatEventDate(d)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* Member Event-Based Attendance Self Check-in Box (Event Scroll replaces Role Scroll!) */}
                <form
                  onSubmit={handleMarkSelfAttendance}
                  className="bg-emerald-950/25 border border-emerald-500/35 rounded-3xl p-5 sm:p-6 space-y-4 text-xs"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black text-[#52c47c] uppercase tracking-wider">
                        Mark My Attendance — {formatEventDate(selectedDate)}
                      </h3>
                      <div className="flex flex-wrap items-center gap-2 mt-1">
                        <span className="text-zinc-300">
                          Member:{" "}
                          <strong className="text-white">
                            {matchedMemberInSelected?.name || sessionUser?.username || sessionUser?.name || sessionUser?.email}
                          </strong>
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-blue-500/20 text-blue-300 border border-blue-500/35 text-[10px] font-black uppercase">
                          Assigned Role: {resolvedMemberRole}
                        </span>
                      </div>
                    </div>
                    {selfRecordOnDate && (() => {
                      const vSt = resolveAttendanceVerification(selfRecordOnDate);
                      return (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-[#52c47c] border border-emerald-500/40 font-black">
                            ✓ Marked: {selfRecordOnDate.status}
                          </span>
                          <span
                            className={`px-2.5 py-1 rounded-full text-[10px] font-black border ${
                              vSt === "Verified"
                                ? "bg-emerald-500/20 text-emerald-300 border-emerald-500/40"
                                : vSt === "Rejected"
                                ? "bg-red-500/20 text-red-300 border-red-500/40"
                                : "bg-amber-500/20 text-amber-300 border-amber-500/40"
                            }`}
                          >
                            {vSt === "Verified"
                              ? "✓ Admin Verified"
                              : vSt === "Rejected"
                              ? "✕ Rejected"
                              : "⏳ Pending Admin Verification"}
                          </span>
                        </div>
                      );
                    })()}
                  </div>

                  {/* Scrollable Assigned Events Quick Switcher */}
                  {assignedEvents.length > 1 && (
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-black uppercase tracking-wider text-zinc-400">
                        Your Assigned Events ({assignedEvents.length} — Scroll &amp; Tap to Switch):
                      </span>
                      <div className="flex overflow-x-auto gap-2 pb-1 scrollbar-none">
                        {assignedEvents.map((ev) => {
                          const active = ev.id === selectedEvent?.id;
                          return (
                            <button
                              key={ev.id}
                              type="button"
                              onClick={() => setSelectedEventId(ev.id)}
                              className={`flex-shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-black border cursor-pointer transition-all ${
                                active
                                  ? "bg-[#F3A61E] text-black border-[#F3A61E]"
                                  : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                              }`}
                            >
                              📅 {ev.title}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                        Event ({events.length} Scheduled)
                      </label>
                      <select
                        value={selectedEventId ?? ""}
                        onChange={(e) => setSelectedEventId(Number(e.target.value))}
                        className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white font-bold"
                      >
                        {assignedEvents.length > 0 && (
                          <optgroup label="My Assigned Events">
                            {assignedEvents.map((ev) => (
                              <option key={`a-${ev.id}`} value={ev.id}>
                                ★ {ev.title} ({formatEventDate(ev.start_date)})
                              </option>
                            ))}
                          </optgroup>
                        )}
                        {unassignedEvents.length > 0 && (
                          <optgroup label={assignedEvents.length > 0 ? "Other Scheduled Events" : "Scheduled Events"}>
                            {unassignedEvents.map((ev) => (
                              <option key={`o-${ev.id}`} value={ev.id}>
                                {ev.title} ({formatEventDate(ev.start_date)})
                              </option>
                            ))}
                          </optgroup>
                        )}
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                        Status
                      </label>
                      <select
                        value={selfStatus}
                        onChange={(e) => setSelfStatus(e.target.value as AttendanceStatus)}
                        className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white"
                      >
                        <option value="Present">Present</option>
                        <option value="Late">Late</option>
                        <option value="Excused">Excused / On Leave</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                        Remarks (optional)
                      </label>
                      <input
                        type="text"
                        value={selfRemarks}
                        onChange={(e) => setSelfRemarks(e.target.value)}
                        placeholder="e.g. Reached venue at 10 AM"
                        className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <button
                      type="submit"
                      disabled={savingSelf}
                      className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-50 text-white font-black uppercase rounded-xl shadow cursor-pointer"
                    >
                      {savingSelf
                        ? "Saving..."
                        : selfRecordOnDate
                        ? "Update My Attendance"
                        : "✅ Mark My Attendance"}
                    </button>
                    {userRole !== "admin" && (
                      <span className="text-[10px] text-amber-300 font-semibold">
                        ℹ️ Admin verifies all member attendance marks before final approval.
                      </span>
                    )}
                  </div>
                </form>

                {/* Team Roster & Daily Attendance Status */}
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-black uppercase tracking-wider text-white">
                      Team Attendance on {formatEventDate(selectedDate)} ({dateAttendance.length}/{rosterForDate.length})
                    </h3>
                  </div>

                  {rosterForDate.length === 0 ? (
                    <p className="text-xs text-zinc-400 italic py-4 text-center">
                      No assigned members or attendance entries recorded for this date yet.
                    </p>
                  ) : (
                    <div className="space-y-2.5">
                      {rosterForDate.map((m) => {
                        const rec = dateAttendance.find((r) => r.member_key === m.member_key);
                        const isBusy = markingKey === m.member_key;
                        return (
                          <div
                            key={m.member_key}
                            className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-white">{m.name}</span>
                                <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[10px] font-black uppercase">
                                  {m.role}
                                </span>
                                {rec ? (() => {
                                  const vSt = resolveAttendanceVerification(rec);
                                  return (
                                    <>
                                      <span
                                        className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                          rec.status === "Present"
                                            ? "bg-emerald-500/20 text-emerald-300"
                                            : rec.status === "Late"
                                            ? "bg-amber-500/20 text-amber-300"
                                            : rec.status === "Absent"
                                            ? "bg-red-500/20 text-red-300"
                                            : "bg-zinc-700 text-zinc-200"
                                        }`}
                                      >
                                        {rec.status}
                                        {rec.check_in_time ? ` (${rec.check_in_time})` : ""}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                                          vSt === "Verified"
                                            ? "bg-emerald-500/15 text-[#52c47c] border-emerald-500/30"
                                            : vSt === "Rejected"
                                            ? "bg-red-500/15 text-red-300 border-red-500/30"
                                            : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                        }`}
                                      >
                                        {vSt === "Verified"
                                          ? "✓ Verified"
                                          : vSt === "Rejected"
                                          ? "✕ Rejected"
                                          : "⏳ Pending Verify"}
                                      </span>
                                    </>
                                  );
                                })() : (
                                  <span className="text-[10px] text-zinc-500 italic">Not Marked</span>
                                )}
                              </div>
                            </div>

                            {canVerifyTeam && (
                              <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
                                <div className="flex flex-wrap gap-1.5">
                                  {STATUS_OPTIONS.map((st) => (
                                    <button
                                      key={st}
                                      type="button"
                                      disabled={isBusy}
                                      onClick={() => handleAdminMarkMember(m, st)}
                                      className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black cursor-pointer border ${
                                        rec?.status === st
                                          ? "bg-[#1E4D2B] text-white border-[#52c47c]"
                                          : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white"
                                      }`}
                                    >
                                      {st}
                                    </button>
                                  ))}
                                </div>
                                {rec && resolveAttendanceVerification(rec) !== "Verified" && (
                                  <div className="flex gap-1.5">
                                    <button
                                      type="button"
                                      disabled={verifyingId === rec.id}
                                      onClick={() => handleAdminVerifyRecord(rec.id, "Verified")}
                                      className="px-2.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-600 text-black text-[10px] font-black cursor-pointer"
                                    >
                                      {verifyingId === rec.id ? "..." : "✓ Verify"}
                                    </button>
                                    <button
                                      type="button"
                                      disabled={verifyingId === rec.id}
                                      onClick={() => handleAdminVerifyRecord(rec.id, "Rejected")}
                                      className="px-2 py-1 rounded-lg bg-red-950/60 text-red-300 border border-red-800/40 text-[10px] font-bold cursor-pointer"
                                    >
                                      ✕ Reject
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Admin / Authorized Leadership Quick Add Founder / Co-Founder / Volunteer Attendance */}
                  {canVerifyTeam && (
                    <form
                      onSubmit={handleAdminAddMemberMark}
                      className="pt-3 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs"
                    >
                      <input
                        type="text"
                        required
                        value={adhocName}
                        onChange={(e) => setAdhocName(e.target.value)}
                        placeholder="Add Founder / Co-Founder / Name *"
                        className="sm:col-span-2 px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white"
                      />
                      <select
                        value={adhocRole}
                        onChange={(e) => setAdhocRole(e.target.value)}
                        className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white"
                      >
                        <option value="Founder">Founder</option>
                        <option value="Co-Founder">Co-Founder</option>
                        <option value="Director">Director</option>
                        <option value="Volunteer">Volunteer</option>
                      </select>
                      <select
                        value={adhocStatus}
                        onChange={(e) => setAdhocStatus(e.target.value as AttendanceStatus)}
                        className="px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-white"
                      >
                        {STATUS_OPTIONS.map((s) => (
                          <option key={s} value={s}>{s}</option>
                        ))}
                      </select>
                      <button
                        type="submit"
                        className="px-4 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white font-black rounded-xl cursor-pointer"
                      >
                        + Mark Attendance
                      </button>
                    </form>
                  )}
                </div>

                {/* Member Leave Request & History Section (All Members: Volunteer / Founder / Co-Founder) */}
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-5 text-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-wider text-[#F3A61E]">
                        📝 Apply for Leave / Leave Request History
                      </h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Need leave on an event day or date range? Submit a leave request for Admin approval.
                      </p>
                    </div>
                    <span className="px-2.5 py-1 rounded-full bg-zinc-950 border border-zinc-800 text-[10px] font-black text-zinc-300">
                      Role: {resolvedMemberRole}
                    </span>
                  </div>

                  <form onSubmit={handleSubmitLeaveRequest} className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                          Event (or General Leave)
                        </label>
                        <select
                          value={leaveEventId}
                          onChange={(e) => setLeaveEventId(e.target.value)}
                          className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white"
                        >
                          <option value="">General Leave (All Events)</option>
                          {events.map((ev) => (
                            <option key={ev.id} value={String(ev.id)}>
                              {ev.title} ({formatEventDate(ev.start_date)})
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                          Leave Type
                        </label>
                        <select
                          value={leaveType}
                          onChange={(e) => setLeaveType(e.target.value)}
                          className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white"
                        >
                          {LEAVE_TYPES.map((lt) => (
                            <option key={lt} value={lt}>{lt}</option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                          From Date *
                        </label>
                        <input
                          type="date"
                          required
                          value={leaveStartDate}
                          onChange={(e) => {
                            const val = e.target.value;
                            setLeaveStartDate(val);
                            if (/^\d{4}-\d{2}-\d{2}$/.test(val) && (!leaveEndDate || leaveEndDate < val)) {
                              setLeaveEndDate(val);
                            }
                          }}
                          onClick={(e) => {
                            try {
                              (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                            } catch {}
                          }}
                          style={{ colorScheme: "dark" }}
                          className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white cursor-pointer [color-scheme:dark]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                          To Date *
                        </label>
                        <input
                          type="date"
                          required
                          value={leaveEndDate}
                          onChange={(e) => setLeaveEndDate(e.target.value)}
                          onClick={(e) => {
                            try {
                              (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                            } catch {}
                          }}
                          style={{ colorScheme: "dark" }}
                          className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white cursor-pointer [color-scheme:dark]"
                        />
                      </div>
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2.5">
                      <input
                        type="text"
                        required
                        value={leaveReason}
                        onChange={(e) => setLeaveReason(e.target.value)}
                        placeholder="Write reason for leave request * (e.g. Exam schedule / Family urgency)"
                        className="flex-1 px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                      />
                      <button
                        type="submit"
                        disabled={submittingLeave}
                        className="px-5 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] disabled:opacity-50 text-black font-black uppercase rounded-xl cursor-pointer shrink-0"
                      >
                        {submittingLeave ? "Submitting..." : "Submit Leave Request"}
                      </button>
                    </div>
                  </form>

                  {/* Submitted Leave Requests */}
                  {leaveRequests.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-zinc-800">
                      <h4 className="text-[11px] font-black uppercase tracking-wider text-zinc-400">
                        {userRole === "admin" ? `Recent Leave Requests (${leaveRequests.length})` : `My Leave Requests (${leaveRequests.length})`}
                      </h4>
                      <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                        {leaveRequests.map((l) => (
                          <div
                            key={l.id}
                            className="p-3 rounded-2xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
                          >
                            <div className="space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-bold text-white">{l.event_title || "General Leave"}</span>
                                {userRole === "admin" && (
                                  <span className="text-[10px] font-bold text-blue-300">
                                    ({l.member_name} • {l.member_role})
                                  </span>
                                )}
                                <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px] font-bold">
                                  {l.leave_type || "Leave"}
                                </span>
                                <span
                                  className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                    l.status === "Approved"
                                      ? "bg-emerald-500/20 text-emerald-300"
                                      : l.status === "Rejected"
                                      ? "bg-red-500/20 text-red-300"
                                      : "bg-amber-500/20 text-amber-300"
                                  }`}
                                >
                                  {l.status === "Approved"
                                    ? "✓ Approved"
                                    : l.status === "Rejected"
                                    ? "✕ Rejected"
                                    : "⏳ Pending Admin Approval"}
                                </span>
                              </div>
                              <p className="text-[11px] text-zinc-400">
                                📅 {formatEventDate(l.start_date)}
                                {l.end_date !== l.start_date ? ` → ${formatEventDate(l.end_date)}` : ""}
                                {" • "}
                                {l.reason}
                              </p>
                              {l.admin_remarks && (
                                <p className="text-[10px] text-[#52c47c]">
                                  Admin Note: {l.admin_remarks}
                                </p>
                              )}
                            </div>

                            {l.status === "Pending" && (
                              <button
                                type="button"
                                disabled={cancellingLeaveId === l.id}
                                onClick={() => handleCancelLeaveRequest(l.id)}
                                className="px-3 py-1.5 rounded-lg bg-zinc-900 hover:bg-red-950/60 text-red-300 border border-zinc-800 text-[10px] font-bold cursor-pointer self-start sm:self-center shrink-0"
                              >
                                {cancellingLeaveId === l.id ? "..." : "Cancel Request"}
                              </button>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
