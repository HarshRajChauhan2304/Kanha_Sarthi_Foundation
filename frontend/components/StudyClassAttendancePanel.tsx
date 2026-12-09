"use client";

import React, { useEffect, useMemo, useState } from "react";
import { memberHasPermission } from "@/lib/ngo-roles";
import { FoundationEvent, enumerateEventDates, formatEventDate } from "@/lib/events-attendance";
import {
  StudyAttendanceRecord,
  StudyAttendanceStatus,
  StudyClassMode,
  StudyKitStudent,
  isStudyKitBeneficiary,
  resolveStudyKitStudent,
} from "@/lib/study-attendance";
import { exportStudyAttendanceReportPDF } from "@/lib/report-export";

interface StudyClassAttendancePanelProps {
  userRole: "admin" | "volunteer" | "user" | null;
  sessionUser: any;
  events?: FoundationEvent[];
  initialEventId?: number | null;
  onNotify?: (msg: string) => void;
}

const STATUS_OPTIONS: StudyAttendanceStatus[] = ["Present", "Late", "Absent", "Excused"];

export default function StudyClassAttendancePanel({
  userRole,
  sessionUser,
  events: eventsProp,
  initialEventId = null,
  onNotify,
}: StudyClassAttendancePanelProps) {
  const todayStr = new Date().toISOString().slice(0, 10);

  const [selectedDate, setSelectedDate] = useState<string>(todayStr);
  const [selectedMode, setSelectedMode] = useState<StudyClassMode>("Offline");
  const [selectedEventId, setSelectedEventId] = useState<string>(
    initialEventId ? String(initialEventId) : ""
  );
  const [eventsList, setEventsList] = useState<FoundationEvent[]>(eventsProp || []);
  const [classTopic, setClassTopic] = useState<string>("Regular Study Kit Class");
  const [batchName, setBatchName] = useState<string>("");

  const [allBeneficiaries, setAllBeneficiaries] = useState<any[]>([]);
  const [records, setRecords] = useState<StudyAttendanceRecord[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [savingAll, setSavingAll] = useState<boolean>(false);
  const [savingRowKey, setSavingRowKey] = useState<string | null>(null);
  const [verifyingId, setVerifyingId] = useState<number | null>(null);

  const [rosterScope, setRosterScope] = useState<"studykit" | "event" | "all">("studykit");
  const [searchQuery, setSearchQuery] = useState<string>("");
  const [historyModeFilter, setHistoryModeFilter] = useState<"ALL" | StudyClassMode>("ALL");
  const [historyEventFilter, setHistoryEventFilter] = useState<string>("ALL");
  const [historyMonthFilter, setHistoryMonthFilter] = useState<string>(todayStr.slice(0, 7));

  // Local draft map keyed by String(beneficiary_id)
  const [draftStatuses, setDraftStatuses] = useState<Record<string, StudyAttendanceStatus>>({});
  const [draftRemarks, setDraftRemarks] = useState<Record<string, string>>({});

  const canVerify =
    userRole === "admin" ||
    memberHasPermission(sessionUser, "verify_attendance") ||
    memberHasPermission(sessionUser, "verify_beneficiaries");

  const notify = (msg: string) => {
    if (onNotify) onNotify(msg);
  };

  const loadStudyAttendanceData = async () => {
    setLoading(true);
    try {
      const requests: Promise<Response>[] = [
        fetch("/api/beneficiaries", { cache: "no-store", credentials: "include" }),
        fetch("/api/study-attendance", { cache: "no-store", credentials: "include" }),
      ];
      if (!eventsProp) {
        requests.push(fetch("/api/events", { cache: "no-store" }));
      }
      const [benRes, attRes, evRes] = await Promise.all(requests);
      const benData = benRes.ok ? await benRes.json() : [];
      const attData = attRes.ok ? await attRes.json() : [];

      setAllBeneficiaries(Array.isArray(benData) ? benData : []);
      setRecords(Array.isArray(attData) ? attData : []);
      if (evRes && evRes.ok) {
        const evData = await evRes.json();
        if (Array.isArray(evData)) setEventsList(evData);
      }
    } catch (err) {
      console.error("Error loading study kit class attendance:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (eventsProp) setEventsList(eventsProp);
  }, [eventsProp]);

  useEffect(() => {
    if (initialEventId) {
      setSelectedEventId(String(initialEventId));
    }
  }, [initialEventId]);

  useEffect(() => {
    loadStudyAttendanceData();
  }, []);

  const mappedEvent = useMemo(
    () => eventsList.find((e) => String(e.id) === String(selectedEventId)) || null,
    [eventsList, selectedEventId]
  );

  const mappedEventDates = useMemo(
    () => (mappedEvent ? enumerateEventDates(mappedEvent.start_date, mappedEvent.end_date) : []),
    [mappedEvent]
  );

  const mappedEventDayLabel = useMemo(() => {
    if (!mappedEvent) return "";
    const idx = mappedEventDates.indexOf(selectedDate);
    return idx !== -1 ? `Day ${idx + 1}` : formatEventDate(selectedDate);
  }, [mappedEvent, mappedEventDates, selectedDate]);

  useEffect(() => {
    if (!mappedEvent) return;
    const dates = enumerateEventDates(mappedEvent.start_date, mappedEvent.end_date);
    if (dates.length > 0 && !dates.includes(selectedDate)) {
      setSelectedDate(dates.includes(todayStr) ? todayStr : dates[0]);
    }
  }, [selectedEventId, mappedEvent]);

  const studyStudents: StudyKitStudent[] = useMemo(() => {
    let source = allBeneficiaries;
    if (rosterScope === "studykit") {
      source = allBeneficiaries.filter(isStudyKitBeneficiary);
    } else if (rosterScope === "event" && mappedEvent) {
      const linkedIds = new Set((mappedEvent.report?.beneficiary_ids || []).map((id) => String(id)));
      const markedForEventIds = new Set(
        records
          .filter((r) => String(r.event_id ?? "") === String(mappedEvent.id))
          .map((r) => String(r.beneficiary_id))
      );
      source = allBeneficiaries.filter(
        (b) => linkedIds.has(String(b.id)) || markedForEventIds.has(String(b.id))
      );
    }
    return source.map(resolveStudyKitStudent);
  }, [allBeneficiaries, rosterScope, mappedEvent, records]);

  const filteredStudents: StudyKitStudent[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return studyStudents;
    return studyStudents.filter(
      (s) =>
        s.student_name.toLowerCase().includes(q) ||
        s.guardian_name.toLowerCase().includes(q) ||
        s.children_summary.toLowerCase().includes(q) ||
        s.phone.toLowerCase().includes(q) ||
        s.cause_title.toLowerCase().includes(q)
    );
  }, [studyStudents, searchQuery]);

  // Existing records for selected date + mode (+ mapped event)
  const sessionRecordsByBeneficiary = useMemo(() => {
    const map = new Map<string, StudyAttendanceRecord>();
    for (const r of records) {
      if (
        r.date === selectedDate &&
        r.mode === selectedMode &&
        String(r.event_id ?? "") === String(selectedEventId || "")
      ) {
        map.set(String(r.beneficiary_id), r);
      }
    }
    return map;
  }, [records, selectedDate, selectedMode, selectedEventId]);

  // Pre-fill drafts & topic when date, mode, or records change
  useEffect(() => {
    const nextStatuses: Record<string, StudyAttendanceStatus> = {};
    const nextRemarks: Record<string, string> = {};
    let foundTopic = "";
    let foundBatch = "";

    for (const stu of studyStudents) {
      const key = String(stu.beneficiary_id);
      const existing = sessionRecordsByBeneficiary.get(key);
      if (existing) {
        nextStatuses[key] = existing.status;
        nextRemarks[key] = existing.remarks || "";
        if (!foundTopic && existing.class_topic) foundTopic = existing.class_topic;
        if (!foundBatch && existing.batch_name) foundBatch = existing.batch_name;
      } else {
        nextStatuses[key] = "Present";
        nextRemarks[key] = "";
      }
    }

    setDraftStatuses(nextStatuses);
    setDraftRemarks(nextRemarks);
    if (foundTopic) setClassTopic(foundTopic);
    if (foundBatch) setBatchName(foundBatch);
  }, [studyStudents, sessionRecordsByBeneficiary]);

  const handleBulkStatusSet = (status: StudyAttendanceStatus) => {
    const updated: Record<string, StudyAttendanceStatus> = { ...draftStatuses };
    filteredStudents.forEach((stu) => {
      updated[String(stu.beneficiary_id)] = status;
    });
    setDraftStatuses(updated);
  };

  const handleSaveSingleStudent = async (stu: StudyKitStudent, statusOverride?: StudyAttendanceStatus) => {
    const key = String(stu.beneficiary_id);
    const chosenStatus = statusOverride || draftStatuses[key] || "Present";
    setDraftStatuses((prev) => ({ ...prev, [key]: chosenStatus }));
    setSavingRowKey(key);
    try {
      const res = await fetch("/api/study-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          date: selectedDate,
          mode: selectedMode,
          event_id: mappedEvent ? mappedEvent.id : null,
          event_title: mappedEvent ? mappedEvent.title : "",
          event_day_label: mappedEvent ? mappedEventDayLabel : "",
          class_topic: classTopic.trim() || (mappedEvent ? mappedEvent.title : "Regular Study Kit Class"),
          batch_name: batchName.trim(),
          beneficiary_id: stu.beneficiary_id,
          student_name: stu.student_name,
          guardian_name: stu.guardian_name,
          phone: stu.phone,
          cause_title: stu.cause_title,
          status: chosenStatus,
          remarks: draftRemarks[key] || "",
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        notify(`Saved ${stu.student_name}: ${chosenStatus} (${selectedMode})`);
        await loadStudyAttendanceData();
      } else {
        notify(data.error || "Failed to save attendance.");
      }
    } catch {
      notify("Error saving student attendance.");
    } finally {
      setSavingRowKey(null);
    }
  };

  const handleSaveBulkSession = async () => {
    if (filteredStudents.length === 0) return;
    setSavingAll(true);
    try {
      const entries = filteredStudents.map((stu) => {
        const key = String(stu.beneficiary_id);
        return {
          beneficiary_id: stu.beneficiary_id,
          student_name: stu.student_name,
          guardian_name: stu.guardian_name,
          phone: stu.phone,
          cause_title: stu.cause_title,
          status: draftStatuses[key] || "Present",
          remarks: draftRemarks[key] || "",
        };
      });

      const res = await fetch("/api/study-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({
          date: selectedDate,
          mode: selectedMode,
          event_id: mappedEvent ? mappedEvent.id : null,
          event_title: mappedEvent ? mappedEvent.title : "",
          event_day_label: mappedEvent ? mappedEventDayLabel : "",
          class_topic: classTopic.trim() || (mappedEvent ? mappedEvent.title : "Regular Study Kit Class"),
          batch_name: batchName.trim(),
          entries,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        notify(`Saved ${selectedMode} class attendance for ${data.count} students!`);
        await loadStudyAttendanceData();
      } else {
        notify(data.error || "Failed to save bulk class attendance.");
      }
    } catch {
      notify("Network error saving class attendance.");
    } finally {
      setSavingAll(false);
    }
  };

  const handleVerifyRecord = async (recordId: number, status: "Verified" | "Rejected") => {
    setVerifyingId(recordId);
    try {
      const res = await fetch("/api/study-attendance", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ id: recordId, verification_status: status }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        notify(`Class attendance marked as ${status}.`);
        await loadStudyAttendanceData();
      } else {
        notify(data.error || "Verification failed.");
      }
    } catch {
      notify("Error verifying record.");
    } finally {
      setVerifyingId(null);
    }
  };

  const handleDeleteRecord = async (recordId: number) => {
    try {
      const res = await fetch(`/api/study-attendance?id=${recordId}`, {
        method: "DELETE",
        credentials: "include",
      });
      if (res.ok) {
        notify("Attendance entry removed.");
        await loadStudyAttendanceData();
      }
    } catch {
      notify("Error deleting attendance entry.");
    }
  };

  const filteredHistory = useMemo(() => {
    return records.filter((r) => {
      if (historyModeFilter !== "ALL" && r.mode !== historyModeFilter) return false;
      if (historyEventFilter === "NONE" && r.event_id) return false;
      if (historyEventFilter !== "ALL" && historyEventFilter !== "NONE" && String(r.event_id ?? "") !== historyEventFilter) {
        return false;
      }
      if (historyMonthFilter && !String(r.date || "").startsWith(historyMonthFilter)) return false;
      return true;
    });
  }, [records, historyModeFilter, historyEventFilter, historyMonthFilter]);

  const totalOnlineCount = records.filter((r) => r.mode === "Online").length;
  const totalOfflineCount = records.filter((r) => r.mode === "Offline").length;
  const sessionMarkedCount = sessionRecordsByBeneficiary.size;
  const sessionPresentCount = Array.from(sessionRecordsByBeneficiary.values()).filter(
    (r) => r.status === "Present" || r.status === "Late"
  ).length;

  return (
    <div className="space-y-6">
      {/* Header & Session Configurator */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-5">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-3 py-1 rounded-full bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[10px] font-black uppercase">
                📚 Study Kit Education Program
              </span>
              <span className="px-3 py-1 rounded-full bg-emerald-500/15 text-[#52c47c] border border-emerald-500/30 text-[10px] font-black uppercase">
                Online &amp; Offline Classes
              </span>
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white mt-2">
              Study Kit Beneficiaries Class Attendance
            </h2>
            <p className="text-xs text-zinc-400 mt-1">
              Beneficiaries receiving Study Kits are synced automatically for daily Online and Offline class tracking.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 self-start">
            <a
              href="/admin/beneficiaries"
              className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl border border-zinc-700"
            >
              + Add Study Kit Beneficiary
            </a>
            <button
              type="button"
              onClick={() =>
                exportStudyAttendanceReportPDF(
                  studyStudents,
                  filteredHistory,
                  `${historyMonthFilter || "All Dates"} | Mode: ${historyModeFilter} | Event: ${
                    historyEventFilter === "ALL"
                      ? "All Events"
                      : historyEventFilter === "NONE"
                      ? "General Classes"
                      : eventsList.find((ev) => String(ev.id) === historyEventFilter)?.title || historyEventFilter
                  }`
                )
              }
              className="px-4 py-2.5 bg-red-650 hover:bg-red-700 text-white text-xs font-black rounded-xl cursor-pointer shadow"
            >
              📄 Download Class Attendance PDF
            </button>
          </div>
        </div>

        {/* KPI Cards */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
          <div className="bg-zinc-950/70 border border-zinc-800 rounded-2xl p-4">
            <span className="text-[10px] font-black uppercase text-zinc-400 block">
              Study Kit Students
            </span>
            <span className="text-2xl font-black text-white mt-1 block">{studyStudents.length}</span>
          </div>
          <div className="bg-zinc-950/70 border border-zinc-800 rounded-2xl p-4">
            <span className="text-[10px] font-black uppercase text-emerald-400 block">
              {selectedMode} Session ({formatEventDate(selectedDate)})
            </span>
            <span className="text-2xl font-black text-[#52c47c] mt-1 block">
              {sessionPresentCount} / {sessionMarkedCount || studyStudents.length}
            </span>
          </div>
          <div className="bg-zinc-950/70 border border-zinc-800 rounded-2xl p-4">
            <span className="text-[10px] font-black uppercase text-blue-400 block">
              💻 Total Online Marks
            </span>
            <span className="text-2xl font-black text-blue-300 mt-1 block">{totalOnlineCount}</span>
          </div>
          <div className="bg-zinc-950/70 border border-zinc-800 rounded-2xl p-4">
            <span className="text-[10px] font-black uppercase text-amber-400 block">
              🏫 Total Offline Marks
            </span>
            <span className="text-2xl font-black text-[#F3A61E] mt-1 block">{totalOfflineCount}</span>
          </div>
        </div>

        {/* Date, Class Mode Toggle & Topic Bar */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-2 border-t border-zinc-800/80 items-end">
          <div className="md:col-span-3 space-y-1.5">
            <label className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
              Class Date
            </label>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => setSelectedDate(e.target.value)}
              onClick={(e) => {
                try {
                  (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                } catch {}
              }}
              style={{ colorScheme: "dark" }}
              className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white cursor-pointer [color-scheme:dark]"
            />
          </div>

          <div className="md:col-span-4 space-y-1.5">
            <label className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
              Class Mode
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                onClick={() => setSelectedMode("Offline")}
                className={`py-2.5 px-3 rounded-xl text-xs font-black border cursor-pointer transition-all ${
                  selectedMode === "Offline"
                    ? "bg-[#F3A61E] text-black border-[#F3A61E] shadow"
                    : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                }`}
              >
                🏫 Offline Class
              </button>
              <button
                type="button"
                onClick={() => setSelectedMode("Online")}
                className={`py-2.5 px-3 rounded-xl text-xs font-black border cursor-pointer transition-all ${
                  selectedMode === "Online"
                    ? "bg-blue-600 text-white border-blue-400 shadow"
                    : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                }`}
              >
                💻 Online Class
              </button>
            </div>
          </div>

          <div className="md:col-span-3 space-y-1.5">
            <label className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
              Subject / Class Topic
            </label>
            <input
              type="text"
              value={classTopic}
              onChange={(e) => setClassTopic(e.target.value)}
              placeholder="e.g. Maths, English Literacy..."
              className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
            />
          </div>

          <div className="md:col-span-2 space-y-1.5">
            <label className="block text-[10px] font-black uppercase tracking-wider text-zinc-400">
              Batch (Optional)
            </label>
            <input
              type="text"
              value={batchName}
              onChange={(e) => setBatchName(e.target.value)}
              placeholder="e.g. Evening A"
              className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
            />
          </div>
        </div>

        {/* Event Mapping Row (Connect Beneficiary Attendance to Event & Day) */}
        <div className="pt-3 border-t border-zinc-800/80 space-y-2.5">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-end">
            <div className="md:col-span-6 space-y-1.5">
              <label className="block text-[10px] font-black uppercase tracking-wider text-emerald-400">
                🔗 Map Attendance to Event (Optional — Track Which Event &amp; Day)
              </label>
              <select
                value={selectedEventId}
                onChange={(e) => {
                  const val = e.target.value;
                  setSelectedEventId(val);
                  if (!val && rosterScope === "event") {
                    setRosterScope("studykit");
                  }
                }}
                className="w-full px-3 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white cursor-pointer"
              >
                <option value="">General Daily Class (Not tied to a specific Event)</option>
                {eventsList.map((ev) => (
                  <option key={ev.id} value={String(ev.id)}>
                    📅 {ev.title} ({formatEventDate(ev.start_date)}
                    {ev.end_date && ev.end_date !== ev.start_date ? ` → ${formatEventDate(ev.end_date)}` : ""})
                  </option>
                ))}
              </select>
            </div>

            {mappedEvent && (
              <div className="md:col-span-6 flex flex-wrap items-center gap-2 text-[11px] bg-emerald-950/30 border border-emerald-500/30 px-3.5 py-2.5 rounded-xl">
                <span className="font-black text-[#52c47c]">
                  Mapped: {mappedEvent.title}
                </span>
                <span className="text-zinc-300">
                  • Active Day: <strong className="text-white">{mappedEventDayLabel}</strong> ({formatEventDate(selectedDate)})
                </span>
              </div>
            )}
          </div>

          {mappedEvent && mappedEventDates.length > 0 && (
            <div className="flex overflow-x-auto gap-2 pb-1">
              {mappedEventDates.map((d, idx) => {
                const isSelected = d === selectedDate;
                return (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setSelectedDate(d)}
                    className={`flex-shrink-0 px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-all ${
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
          )}
        </div>
      </div>

      {/* Attendance Marking Roster */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="🔍 Search student, parent, phone..."
              className="px-3.5 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white w-64"
            />
            <button
              type="button"
              onClick={() => setRosterScope("studykit")}
              className={`px-3 py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                rosterScope === "studykit"
                  ? "bg-blue-500/20 text-blue-300 border-blue-500/40"
                  : "bg-zinc-950 text-zinc-400 border-zinc-800"
              }`}
            >
              📚 Study Kit Only
            </button>
            {mappedEvent && (
              <button
                type="button"
                onClick={() => setRosterScope("event")}
                className={`px-3 py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                  rosterScope === "event"
                    ? "bg-emerald-500/20 text-[#52c47c] border-emerald-500/40"
                    : "bg-zinc-950 text-zinc-400 border-zinc-800"
                }`}
              >
                📅 Event Linked ({(mappedEvent.report?.beneficiary_ids || []).length})
              </button>
            )}
            <button
              type="button"
              onClick={() => setRosterScope("all")}
              className={`px-3 py-2 rounded-xl text-[11px] font-bold border cursor-pointer ${
                rosterScope === "all"
                  ? "bg-amber-500/15 text-amber-300 border-amber-500/40"
                  : "bg-zinc-950 text-zinc-400 border-zinc-800"
              }`}
            >
              👥 All Beneficiaries ({allBeneficiaries.length})
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => handleBulkStatusSet("Present")}
              className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-emerald-300 text-[11px] font-black cursor-pointer"
            >
              ✓ Mark All Present
            </button>
            <button
              type="button"
              onClick={() => handleBulkStatusSet("Absent")}
              className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-red-300 text-[11px] font-black cursor-pointer"
            >
              ✕ Mark All Absent
            </button>
            <button
              type="button"
              disabled={savingAll || filteredStudents.length === 0}
              onClick={handleSaveBulkSession}
              className="px-4 py-2 rounded-xl bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-50 text-white text-xs font-black cursor-pointer shadow border border-[#52c47c]/40"
            >
              {savingAll
                ? "Saving..."
                : `💾 Save ${selectedMode} Attendance (${filteredStudents.length})`}
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-10 text-center text-xs text-zinc-400">
            Loading Study Kit beneficiaries &amp; class records...
          </div>
        ) : filteredStudents.length === 0 ? (
          <div className="py-10 px-4 text-center bg-zinc-950/60 border border-dashed border-zinc-800 rounded-2xl space-y-3">
            <p className="text-sm font-bold text-white">No Study Kit Beneficiaries Found</p>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              Register students under the &quot;Study Kit / Education&quot; cause in Beneficiaries Registry to take their Online &amp; Offline class attendance here.
            </p>
            <a
              href="/admin/beneficiaries"
              className="inline-block px-4 py-2 rounded-xl bg-[#F3A61E] text-black text-xs font-black"
            >
              + Open Beneficiaries Registry
            </a>
          </div>
        ) : (
          <div className="space-y-3">
            {filteredStudents.map((stu) => {
              const key = String(stu.beneficiary_id);
              const existing = sessionRecordsByBeneficiary.get(key);
              const currentDraft = draftStatuses[key] || "Present";

              const allStuRecs = records.filter(
                (r) => String(r.beneficiary_id) === String(stu.beneficiary_id)
              );
              const onlinePres = allStuRecs.filter(
                (r) => r.mode === "Online" && (r.status === "Present" || r.status === "Late")
              ).length;
              const onlineTot = allStuRecs.filter((r) => r.mode === "Online").length;
              const offlinePres = allStuRecs.filter(
                (r) => r.mode === "Offline" && (r.status === "Present" || r.status === "Late")
              ).length;
              const offlineTot = allStuRecs.filter((r) => r.mode === "Offline").length;

              return (
                <div
                  key={key}
                  className="p-4 rounded-2xl bg-zinc-950/70 border border-zinc-800 flex flex-col lg:flex-row lg:items-center justify-between gap-4"
                >
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-black text-white">{stu.student_name}</span>
                      <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[10px] font-bold">
                        {stu.cause_title}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-black ${
                          stu.verification_status === "Verified"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-amber-500/15 text-amber-300"
                        }`}
                      >
                        {stu.verification_status === "Verified" ? "Verified Student" : "⏳ Pending Verify"}
                      </span>
                      {existing && (
                        <span className="px-2 py-0.5 rounded bg-zinc-800 text-[#52c47c] text-[10px] font-bold">
                          Saved: {existing.status}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Guardian: {stu.guardian_name}
                      {stu.children_summary ? ` • Children: ${stu.children_summary}` : ""}
                      {stu.phone ? ` • 📞 ${stu.phone}` : ""}
                    </p>
                    <div className="flex flex-wrap gap-3 text-[10px] font-bold pt-0.5">
                      <span className="text-blue-300">
                        💻 Online: {onlinePres}/{onlineTot}
                      </span>
                      <span className="text-[#F3A61E]">
                        🏫 Offline: {offlinePres}/{offlineTot}
                      </span>
                      {allStuRecs.some((r) => r.event_title) && (
                        <span className="text-emerald-300">
                          📅 Events Attended: {Array.from(new Set(allStuRecs.filter((r) => r.event_title && (r.status === "Present" || r.status === "Late")).map((r) => `${r.event_title}${r.event_day_label ? ` (${r.event_day_label})` : ""}`))).slice(0, 3).join(", ") || "0"}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="flex flex-wrap gap-1">
                      {STATUS_OPTIONS.map((st) => {
                        const active = currentDraft === st;
                        const activeCls =
                          st === "Present"
                            ? "bg-emerald-600 text-white border-emerald-400"
                            : st === "Late"
                            ? "bg-amber-500 text-black border-amber-400"
                            : st === "Absent"
                            ? "bg-red-600 text-white border-red-400"
                            : "bg-blue-600 text-white border-blue-400";
                        return (
                          <button
                            key={st}
                            type="button"
                            onClick={() =>
                              setDraftStatuses((prev) => ({ ...prev, [key]: st }))
                            }
                            className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black border cursor-pointer transition-all ${
                              active
                                ? activeCls
                                : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:border-zinc-700"
                            }`}
                          >
                            {st}
                          </button>
                        );
                      })}
                    </div>

                    <input
                      type="text"
                      value={draftRemarks[key] ?? ""}
                      onChange={(e) =>
                        setDraftRemarks((prev) => ({ ...prev, [key]: e.target.value }))
                      }
                      placeholder="Remark..."
                      className="px-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[11px] text-white w-36"
                    />

                    <button
                      type="button"
                      disabled={savingRowKey === key}
                      onClick={() => handleSaveSingleStudent(stu)}
                      className="px-3 py-1.5 rounded-lg bg-[#1E4D2B] hover:bg-[#15381E] text-white text-[10px] font-black cursor-pointer"
                    >
                      {savingRowKey === key ? "..." : "Save"}
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Attendance History & Verification Log */}
      <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-black uppercase tracking-wider text-[#F3A61E]">
              📅 Online &amp; Offline Class Attendance Register ({filteredHistory.length})
            </h3>
            <p className="text-[11px] text-zinc-400 mt-0.5">
              Review daily class logs, verify volunteer-submitted marks, and export PDF reports.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(["ALL", "Offline", "Online"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setHistoryModeFilter(m)}
                className={`px-3 py-1.5 rounded-xl text-[10px] font-black border cursor-pointer ${
                  historyModeFilter === m
                    ? "bg-[#1E4D2B] text-white border-[#52c47c]"
                    : "bg-zinc-950 text-zinc-400 border-zinc-800"
                }`}
              >
                {m === "ALL" ? "All Modes" : m === "Online" ? "💻 Online" : "🏫 Offline"}
              </button>
            ))}
            <input
              type="month"
              value={historyMonthFilter}
              onChange={(e) => setHistoryMonthFilter(e.target.value)}
              style={{ colorScheme: "dark" }}
              className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-[11px] text-white [color-scheme:dark]"
            />
            <select
              value={historyEventFilter}
              onChange={(e) => setHistoryEventFilter(e.target.value)}
              className="px-2.5 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-[11px] text-white cursor-pointer"
            >
              <option value="ALL">All Events &amp; Classes</option>
              <option value="NONE">General Classes Only</option>
              {eventsList.map((ev) => (
                <option key={ev.id} value={String(ev.id)}>
                  📅 {ev.title}
                </option>
              ))}
            </select>
            {historyMonthFilter && (
              <button
                type="button"
                onClick={() => setHistoryMonthFilter("")}
                className="px-2.5 py-1.5 rounded-xl bg-zinc-800 text-[10px] text-zinc-300 font-bold cursor-pointer"
              >
                All Months
              </button>
            )}
          </div>
        </div>

        {filteredHistory.length === 0 ? (
          <p className="text-xs text-zinc-500 italic py-4">
            No Study Kit class attendance records match the current filter.
          </p>
        ) : (
          <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
            {filteredHistory.map((rec) => (
              <div
                key={rec.id}
                className="p-3.5 rounded-2xl bg-zinc-950/70 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-black text-white">{rec.student_name}</span>
                    {rec.event_title && (
                      <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-[#52c47c] border border-emerald-500/30 text-[10px] font-black">
                        📅 {rec.event_title}{rec.event_day_label ? ` • ${rec.event_day_label}` : ""}
                      </span>
                    )}
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black ${
                        rec.mode === "Online"
                          ? "bg-blue-500/20 text-blue-300"
                          : "bg-amber-500/20 text-[#F3A61E]"
                      }`}
                    >
                      {rec.mode === "Online" ? "💻 Online" : "🏫 Offline"}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-black ${
                        rec.status === "Present"
                          ? "bg-emerald-500/20 text-emerald-300"
                          : rec.status === "Late"
                          ? "bg-amber-500/20 text-amber-300"
                          : rec.status === "Excused"
                          ? "bg-blue-500/20 text-blue-300"
                          : "bg-red-500/20 text-red-300"
                      }`}
                    >
                      {rec.status}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        rec.verification_status === "Verified"
                          ? "bg-emerald-950/60 text-[#52c47c]"
                          : rec.verification_status === "Rejected"
                          ? "bg-red-950/60 text-red-300"
                          : "bg-amber-950/60 text-amber-300"
                      }`}
                    >
                      {rec.verification_status === "Verified"
                        ? "✓ Verified"
                        : rec.verification_status === "Rejected"
                        ? "✕ Rejected"
                        : "⏳ Pending Verify"}
                    </span>
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    📅 {formatEventDate(rec.date)}
                    {rec.class_topic ? ` • 📚 ${rec.class_topic}` : ""}
                    {rec.batch_name ? ` (${rec.batch_name})` : ""}
                    {rec.remarks ? ` • "${rec.remarks}"` : ""}
                    {rec.marked_by_name ? ` • Marked by ${rec.marked_by_name}` : ""}
                  </p>
                </div>

                <div className="flex items-center gap-1.5 self-start sm:self-center shrink-0">
                  {canVerify && rec.verification_status !== "Verified" && (
                    <button
                      type="button"
                      disabled={verifyingId === rec.id}
                      onClick={() => handleVerifyRecord(rec.id, "Verified")}
                      className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-black cursor-pointer"
                    >
                      {verifyingId === rec.id ? "..." : "✓ Verify"}
                    </button>
                  )}
                  {(userRole === "admin" || canVerify) && (
                    <button
                      type="button"
                      onClick={() => handleDeleteRecord(rec.id)}
                      className="px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-red-950/60 text-red-300 border border-zinc-800 text-[10px] font-bold cursor-pointer"
                    >
                      Delete
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
