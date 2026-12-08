"use client";

import React, { useEffect, useState } from "react";
import { verifyServerSession } from "@/lib/session";
import {
  AssignedEventMember,
  AttendanceStatus,
  EventAttendanceRecord,
  FoundationEvent,
  enumerateEventDates,
  formatEventDate,
} from "@/lib/events-attendance";
import { exportEventAttendanceReportPDF } from "@/lib/report-export";

const STATUS_OPTIONS: AttendanceStatus[] = ["Present", "Late", "Absent", "Excused"];

export default function MemberAttendancePage() {
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authenticated, setAuthenticated] = useState(false);
  const [userRole, setUserRole] = useState<"admin" | "volunteer" | "user" | null>(null);
  const [sessionUser, setSessionUser] = useState<any>(null);

  const [events, setEvents] = useState<FoundationEvent[]>([]);
  const [attendance, setAttendance] = useState<EventAttendanceRecord[]>([]);
  const [loadingData, setLoadingData] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");

  // Volunteer self check-in fields
  const [selfRoleLabel, setSelfRoleLabel] = useState("Volunteer");
  const [selfStatus, setSelfStatus] = useState<AttendanceStatus>("Present");
  const [selfRemarks, setSelfRemarks] = useState("");
  const [savingSelf, setSavingSelf] = useState(false);

  // Admin quick attendance controls
  const [markingKey, setMarkingKey] = useState<string | null>(null);
  const [adhocName, setAdhocName] = useState("");
  const [adhocRole, setAdhocRole] = useState("Founder");
  const [adhocPhone, setAdhocPhone] = useState("");
  const [adhocStatus, setAdhocStatus] = useState<AttendanceStatus>("Present");

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const getTodayStr = () => new Date().toISOString().slice(0, 10);

  const fetchEventsAndAttendance = async (keepSelection = true) => {
    setLoadingData(true);
    try {
      const [evRes, attRes] = await Promise.all([
        fetch("/api/events", { cache: "no-store" }),
        fetch("/api/attendance", { cache: "no-store" }),
      ]);
      const evData = evRes.ok ? await evRes.json() : [];
      const attData = attRes.ok ? await attRes.json() : [];

      const loadedEvents: FoundationEvent[] = Array.isArray(evData) ? evData : [];
      setEvents(loadedEvents);
      setAttendance(Array.isArray(attData) ? attData : []);

      if (loadedEvents.length > 0) {
        const target =
          keepSelection && selectedEventId
            ? loadedEvents.find((e) => e.id === selectedEventId) || loadedEvents[0]
            : loadedEvents[0];
        setSelectedEventId(target.id);
        const dates = enumerateEventDates(target.start_date, target.end_date);
        const today = getTodayStr();
        if (!selectedDate || !dates.includes(selectedDate)) {
          setSelectedDate(dates.includes(today) ? today : dates[0] || target.start_date);
        }
      }
    } catch (err) {
      console.error("Failed loading attendance portal:", err);
    } finally {
      setLoadingData(false);
    }
  };

  useEffect(() => {
    let active = true;
    verifyServerSession().then((session) => {
      if (!active) return;
      if (session.authenticated && (session.role === "admin" || session.role === "volunteer")) {
        setAuthenticated(true);
        setUserRole(session.role);
        setSessionUser(session.user || null);
        setSelfRoleLabel(session.role === "admin" ? "Founder / Admin" : "Volunteer");
        fetchEventsAndAttendance(false);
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

  const selfKey = sessionUser ? `vol-${sessionUser.id}` : "";
  const selfRecordOnDate = dateAttendance.find(
    (r) =>
      r.member_key === selfKey ||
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
          member_key: selfKey,
          member_name: sessionUser.username || sessionUser.name || sessionUser.email || "Member",
          member_role: selfRoleLabel,
          member_email: sessionUser.email || "",
          member_phone: sessionUser.phone || "",
          status: selfStatus,
          check_in_time: nowTime,
          remarks: selfRemarks.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(`Attendance marked as ${selfStatus} for ${formatEventDate(selectedDate)}!`);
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

  const handleAdminMarkMember = async (
    member: AssignedEventMember,
    status: AttendanceStatus
  ) => {
    if (!selectedEvent || !selectedDate || userRole !== "admin") return;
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
                Role: {userRole === "admin" ? "Admin / Founder / Co-Founder" : "Volunteer"}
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
            {userRole === "admin" ? (
              <a
                href="/admin/events"
                className="px-4 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black rounded-xl shadow"
              >
                ⚙️ Manage Events &amp; Reports
              </a>
            ) : (
              <a
                href="/volunteer/profile"
                className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl"
              >
                ← Volunteer Dashboard
              </a>
            )}
          </div>
        </div>

        {loadingData ? (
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
              <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">
                Select Event ({events.length})
              </h2>
              <div className="space-y-2.5 max-h-[65vh] overflow-y-auto pr-1">
                {events.map((ev) => {
                  const isActive = ev.id === selectedEvent?.id;
                  const isAssignedToMe =
                    userRole === "volunteer" &&
                    (ev.assigned_members || []).some(
                      (m) =>
                        m.member_key === selfKey ||
                        (sessionUser?.email &&
                          m.email?.toLowerCase() === sessionUser.email.toLowerCase())
                    );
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
                            Assigned to You
                          </span>
                        )}
                      </div>
                      <h3 className="text-sm font-black text-white leading-snug">{ev.title}</h3>
                      <p className="text-[11px] text-zinc-400">
                        📅 {formatEventDate(ev.start_date)}
                        {ev.end_date !== ev.start_date ? ` → ${formatEventDate(ev.end_date)}` : ""}
                      </p>
                      {ev.location && (
                        <p className="text-[11px] text-zinc-500 truncate">📍 {ev.location}</p>
                      )}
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

                {/* Volunteer Self Check-in Box */}
                {userRole === "volunteer" && (
                  <form
                    onSubmit={handleMarkSelfAttendance}
                    className="bg-emerald-950/25 border border-emerald-500/35 rounded-3xl p-5 sm:p-6 space-y-4 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h3 className="text-sm font-black text-[#52c47c] uppercase tracking-wider">
                          Mark Your Attendance ({formatEventDate(selectedDate)})
                        </h3>
                        <p className="text-zinc-300 mt-0.5">
                          Logged in as{" "}
                          <span className="font-bold text-white">
                            {sessionUser?.username || sessionUser?.email}
                          </span>
                        </p>
                      </div>
                      {selfRecordOnDate && (
                        <span className="px-3 py-1 rounded-full bg-emerald-500/20 text-[#52c47c] border border-emerald-500/40 font-black">
                          ✓ Marked: {selfRecordOnDate.status}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase mb-1">
                          Role
                        </label>
                        <select
                          value={selfRoleLabel}
                          onChange={(e) => setSelfRoleLabel(e.target.value)}
                          className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white"
                        >
                          <option value="Volunteer">Volunteer</option>
                          <option value="Founder">Founder</option>
                          <option value="Co-Founder">Co-Founder</option>
                          <option value="Coordinator">Coordinator</option>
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
                  </form>
                )}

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
                                {rec ? (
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
                                ) : (
                                  <span className="text-[10px] text-zinc-500 italic">Not Marked</span>
                                )}
                              </div>
                            </div>

                            {userRole === "admin" && (
                              <div className="flex flex-wrap gap-1.5 shrink-0">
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
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {/* Admin Quick Add Founder / Co-Founder / Volunteer Attendance */}
                  {userRole === "admin" && (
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
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
