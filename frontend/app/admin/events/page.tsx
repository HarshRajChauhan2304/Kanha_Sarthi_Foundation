"use client";

import React, { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { verifyServerSession } from "@/lib/session";
import { memberHasPermission } from "@/lib/ngo-roles";
import {
  AssignedEventMember,
  AttendanceStatus,
  AttendanceVerificationStatus,
  EventAttendanceRecord,
  EventStatus,
  FoundationEvent,
  LeaveRequestRecord,
  LeaveRequestStatus,
  LinkedEventBeneficiary,
  enumerateEventDates,
  formatEventDate,
  resolveAttendanceVerification,
} from "@/lib/events-attendance";
import {
  ExportableBeneficiary,
  exportAllEventsSummaryPDF,
  exportEventAttendanceReportPDF,
} from "@/lib/report-export";
import {
  StudyAttendanceRecord,
  StudyAttendanceStatus,
  StudyClassMode,
  resolveStudyKitStudent,
} from "@/lib/study-attendance";

interface VolunteerOption {
  id: number;
  name: string;
  email: string;
  phone: string;
  city?: string;
  status?: string;
  profile_photo?: string;
}

interface DirectorOption {
  id: number;
  name: string;
  role?: string;
  image?: string;
}

const EVENT_CATEGORIES = [
  "Food Distribution",
  "Study Kit Drive",
  "Women Care Camp",
  "Birthday Celebration",
  "Health & Awareness",
  "Tree Plantation",
  "General Relief Drive",
];

const ATTENDANCE_STATUSES: AttendanceStatus[] = [
  "Present",
  "Late",
  "Absent",
  "Excused",
];

export default function AdminEventsManagementPage() {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);
  const [isFullAdmin, setIsFullAdmin] = useState(false);
  const [canManageEvents, setCanManageEvents] = useState(false);
  const [canVerifyAttendance, setCanVerifyAttendance] = useState(false);
  const [loading, setLoading] = useState(true);
  const [toast, setToast] = useState<string | null>(null);

  const [events, setEvents] = useState<FoundationEvent[]>([]);
  const [attendance, setAttendance] = useState<EventAttendanceRecord[]>([]);
  const [volunteers, setVolunteers] = useState<VolunteerOption[]>([]);
  const [directors, setDirectors] = useState<DirectorOption[]>([]);
  const [beneficiaries, setBeneficiaries] = useState<ExportableBeneficiary[]>([]);
  const [causes, setCauses] = useState<any[]>([]);
  const [leaveRequests, setLeaveRequests] = useState<LeaveRequestRecord[]>([]);
  const [studyAttendance, setStudyAttendance] = useState<StudyAttendanceRecord[]>([]);
  const [benAttMode, setBenAttMode] = useState<StudyClassMode>("Offline");
  const [markingBenKey, setMarkingBenKey] = useState<string | null>(null);
  const [quickAddBenId, setQuickAddBenId] = useState<string>("");

  const [selectedEventId, setSelectedEventId] = useState<number | null>(null);
  const [selectedDate, setSelectedDate] = useState<string>("");
  const [activePanel, setActivePanel] = useState<"attendance" | "report" | "leaves">("attendance");

  // Create / Edit Event Modal
  const [showEventModal, setShowEventModal] = useState(false);
  const [editingEvent, setEditingEvent] = useState<FoundationEvent | null>(null);
  const [savingEvent, setSavingEvent] = useState(false);

  const [formTitle, setFormTitle] = useState("");
  const [formCategory, setFormCategory] = useState("General Relief Drive");
  const [formLocation, setFormLocation] = useState("");
  const [formStartDate, setFormStartDate] = useState("");
  const [formEndDate, setFormEndDate] = useState("");
  const [formStartTime, setFormStartTime] = useState("10:00 AM");
  const [formEndTime, setFormEndTime] = useState("04:00 PM");
  const [formStatus, setFormStatus] = useState<EventStatus>("Upcoming");
  const [formDescription, setFormDescription] = useState("");
  const [formMembers, setFormMembers] = useState<AssignedEventMember[]>([]);
  const [memberPickerSearch, setMemberPickerSearch] = useState("");

  // Custom Member inside Event Modal
  const [customMemberName, setCustomMemberName] = useState("");
  const [customMemberRole, setCustomMemberRole] = useState("Co-Founder");
  const [customMemberPhone, setCustomMemberPhone] = useState("");

  // Attendance & verification controls
  const [markingKey, setMarkingKey] = useState<string | null>(null);
  const [bulkMarking, setBulkMarking] = useState(false);
  const [verifyingAttKey, setVerifyingAttKey] = useState<string | null>(null);
  const [adhocName, setAdhocName] = useState("");
  const [adhocRole, setAdhocRole] = useState("Founder");
  const [adhocPhone, setAdhocPhone] = useState("");
  const [adhocStatus, setAdhocStatus] = useState<AttendanceStatus>("Present");
  const [adhocRemarks, setAdhocRemarks] = useState("");

  // Leave management controls
  const [leaveScope, setLeaveScope] = useState<"event" | "all">("event");
  const [leaveStatusFilter, setLeaveStatusFilter] = useState<"ALL" | LeaveRequestStatus>("ALL");
  const [leaveRemarkMap, setLeaveRemarkMap] = useState<Record<number, string>>({});
  const [reviewingLeaveId, setReviewingLeaveId] = useState<number | null>(null);

  // Event Report Editor + Connected Beneficiaries & Causes
  const [reportSummary, setReportSummary] = useState("");
  const [reportHighlights, setReportHighlights] = useState("");
  const [reportBeneficiaries, setReportBeneficiaries] = useState("");
  const [reportBeneficiaryIds, setReportBeneficiaryIds] = useState<string[]>([]);
  const [reportCausesCovered, setReportCausesCovered] = useState<string[]>([]);
  const [beneficiarySearch, setBeneficiarySearch] = useState("");
  const [beneficiaryCauseFilter, setBeneficiaryCauseFilter] = useState("ALL");
  const [reportBudget, setReportBudget] = useState("");
  const [reportOutcomes, setReportOutcomes] = useState("");
  const [savingReport, setSavingReport] = useState(false);

  const notify = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3500);
  };

  const getTodayStr = () => new Date().toISOString().slice(0, 10);

  const loadAll = async (keepSelection = true) => {
    try {
      const [evRes, attRes, volRes, hlRes, benRes, causeRes, leaveRes, studyAttRes] = await Promise.all([
        fetch("/api/events", { cache: "no-store" }),
        fetch("/api/attendance", { cache: "no-store" }),
        fetch("/api/volunteer", { cache: "no-store" }),
        fetch("/api/about-highlights", { cache: "no-store" }),
        fetch("/api/beneficiaries", { cache: "no-store" }),
        fetch("/api/causes", { cache: "no-store" }),
        fetch("/api/leave", { cache: "no-store" }),
        fetch("/api/study-attendance", { cache: "no-store" }),
      ]);

      const evData = evRes.ok ? await evRes.json() : [];
      const attData = attRes.ok ? await attRes.json() : [];
      const volData = volRes.ok ? await volRes.json() : [];
      const hlData = hlRes.ok ? await hlRes.json() : {};
      const benData = benRes.ok ? await benRes.json() : [];
      const causeData = causeRes.ok ? await causeRes.json() : [];
      const leaveData = leaveRes.ok ? await leaveRes.json() : [];
      const studyAttData = studyAttRes.ok ? await studyAttRes.json() : [];

      const loadedEvents: FoundationEvent[] = Array.isArray(evData) ? evData : [];
      setEvents(loadedEvents);
      setAttendance(Array.isArray(attData) ? attData : []);
      setVolunteers(Array.isArray(volData) ? volData : []);
      setDirectors(Array.isArray(hlData?.directors) ? hlData.directors : []);
      setBeneficiaries(Array.isArray(benData) ? benData : []);
      setCauses(Array.isArray(causeData) ? causeData : []);
      setLeaveRequests(Array.isArray(leaveData) ? leaveData : []);
      setStudyAttendance(Array.isArray(studyAttData) ? studyAttData : []);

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
      } else {
        setSelectedEventId(null);
      }
    } catch (err) {
      console.error("Failed loading events dashboard:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    verifyServerSession().then((session) => {
      if (!active) return;
      const fullAdmin = session.authenticated && session.role === "admin";
      const hasEvPerm = session.authenticated && memberHasPermission(session.user, "manage_events");
      const hasVerifyPerm = session.authenticated && memberHasPermission(session.user, "verify_attendance");
      if (!fullAdmin && !hasEvPerm && !hasVerifyPerm) {
        router.push("/signin");
        return;
      }
      setIsFullAdmin(fullAdmin);
      setCanManageEvents(fullAdmin || hasEvPerm);
      setCanVerifyAttendance(fullAdmin || hasVerifyPerm);
      setAuthorized(true);
      loadAll(false);
    });
    return () => {
      active = false;
    };
  }, [router]);

  const selectedEvent = events.find((e) => e.id === selectedEventId) || null;
  const selectedEventDates = selectedEvent
    ? enumerateEventDates(selectedEvent.start_date, selectedEvent.end_date)
    : [];

  useEffect(() => {
    if (!selectedEvent) return;
    setReportSummary(selectedEvent.report?.summary || "");
    setReportHighlights(selectedEvent.report?.highlights || "");
    setReportBeneficiaries(selectedEvent.report?.beneficiaries_served || "");
    setReportBeneficiaryIds(
      Array.isArray(selectedEvent.report?.beneficiary_ids)
        ? selectedEvent.report!.beneficiary_ids!.map((id) => String(id))
        : []
    );
    setReportCausesCovered(
      Array.isArray(selectedEvent.report?.causes_covered)
        ? selectedEvent.report!.causes_covered!
        : []
    );
    setReportBudget(selectedEvent.report?.budget_spent || "");
    setReportOutcomes(selectedEvent.report?.outcomes || "");

    const dates = enumerateEventDates(selectedEvent.start_date, selectedEvent.end_date);
    const today = getTodayStr();
    if (!dates.includes(selectedDate)) {
      setSelectedDate(dates.includes(today) ? today : dates[0] || selectedEvent.start_date);
    }
  }, [selectedEventId, selectedEvent?.start_date, selectedEvent?.end_date]);

  const handleOpenCreateModal = () => {
    const today = getTodayStr();
    setEditingEvent(null);
    setFormTitle("");
    setFormCategory("General Relief Drive");
    setFormLocation("");
    setFormStartDate(today);
    setFormEndDate(today);
    setFormStartTime("10:00 AM");
    setFormEndTime("04:00 PM");
    setFormStatus("Upcoming");
    setFormDescription("");
    setFormMembers([]);
    setMemberPickerSearch("");
    setShowEventModal(true);
  };

  const handleOpenEditModal = (ev: FoundationEvent) => {
    setEditingEvent(ev);
    setFormTitle(ev.title);
    setFormCategory(ev.category || "General Relief Drive");
    setFormLocation(ev.location || "");
    setFormStartDate(ev.start_date);
    setFormEndDate(ev.end_date || ev.start_date);
    setFormStartTime(ev.start_time || "");
    setFormEndTime(ev.end_time || "");
    setFormStatus(ev.status || "Upcoming");
    setFormDescription(ev.description || "");
    setFormMembers(Array.isArray(ev.assigned_members) ? ev.assigned_members : []);
    setMemberPickerSearch("");
    setShowEventModal(true);
  };

  const toggleMemberInForm = (member: AssignedEventMember) => {
    setFormMembers((prev) => {
      const exists = prev.some((m) => m.member_key === member.member_key);
      if (exists) return prev.filter((m) => m.member_key !== member.member_key);
      return [...prev, member];
    });
  };

  const handleAddCustomMemberToForm = () => {
    if (!customMemberName.trim()) return;
    const key = `custom-${customMemberRole.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${customMemberName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    const next: AssignedEventMember = {
      member_key: key,
      name: customMemberName.trim(),
      role: customMemberRole.trim() || "Member",
      phone: customMemberPhone.trim(),
    };
    setFormMembers((prev) =>
      prev.some((m) => m.member_key === key) ? prev : [...prev, next]
    );
    setCustomMemberName("");
    setCustomMemberPhone("");
  };

  const handleSaveEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formTitle.trim() || !formStartDate) {
      notify("Please fill Event Title and Start Date.");
      return;
    }
    const effectiveEnd = formEndDate || formStartDate;
    if (effectiveEnd < formStartDate) {
      notify("End Date cannot be earlier than Start Date.");
      return;
    }

    setSavingEvent(true);
    try {
      const method = editingEvent ? "PUT" : "POST";
      const res = await fetch("/api/events", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...(editingEvent ? { id: editingEvent.id } : {}),
          title: formTitle.trim(),
          category: formCategory,
          location: formLocation.trim(),
          start_date: formStartDate,
          end_date: effectiveEnd,
          start_time: formStartTime.trim(),
          end_time: formEndTime.trim(),
          status: formStatus,
          description: formDescription.trim(),
          assigned_members: formMembers,
        }),
      });
      const json = await res.json();
      if (!res.ok || !json.success) {
        notify(json.error || "Failed to save event.");
        return;
      }
      setShowEventModal(false);
      notify(editingEvent ? "Event updated successfully!" : "Event created successfully!");
      const savedEv: FoundationEvent | undefined = json.event;
      await loadAll(true);
      if (savedEv?.id) {
        setSelectedEventId(savedEv.id);
        setSelectedDate(savedEv.start_date);
      }
    } catch {
      notify("Error saving event.");
    } finally {
      setSavingEvent(false);
    }
  };

  const handleDeleteEvent = async (ev: FoundationEvent) => {
    if (!window.confirm(`Delete event "${ev.title}" and all its attendance logs?`)) return;
    try {
      const res = await fetch(`/api/events?id=${ev.id}`, { method: "DELETE" });
      if (res.ok) {
        notify(`Deleted event "${ev.title}".`);
        await loadAll(false);
      } else {
        notify("Failed to delete event.");
      }
    } catch {
      notify("Error deleting event.");
    }
  };

  const handleMarkSingleMember = async (
    member: AssignedEventMember,
    status: AttendanceStatus,
    remarks = ""
  ) => {
    if (!selectedEvent || !selectedDate) return;
    setMarkingKey(member.member_key);
    try {
      const checkInTime = new Date().toLocaleTimeString("en-IN", {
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
          check_in_time: status === "Present" || status === "Late" ? checkInTime : "",
          remarks,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.record) {
        const rec: EventAttendanceRecord = json.record;
        setAttendance((prev) => {
          const idx = prev.findIndex((r) => r.id === rec.id);
          if (idx !== -1) {
            const copy = [...prev];
            copy[idx] = rec;
            return copy;
          }
          return [rec, ...prev];
        });
        notify(`${member.name} marked ${status} (${formatEventDate(selectedDate)})`);
      } else {
        notify(json.error || "Failed to mark attendance.");
      }
    } catch {
      notify("Error updating attendance.");
    } finally {
      setMarkingKey(null);
    }
  };

  const handleMarkAllPresent = async () => {
    if (!selectedEvent || !selectedDate) return;
    const assigned = selectedEvent.assigned_members || [];
    if (assigned.length === 0) {
      notify("No assigned members on this event yet.");
      return;
    }

    setBulkMarking(true);
    try {
      const checkInTime = new Date().toLocaleTimeString("en-IN", {
        hour: "2-digit",
        minute: "2-digit",
      });
      const res = await fetch("/api/attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: selectedEvent.id,
          date: selectedDate,
          entries: assigned.map((m) => ({
            member_key: m.member_key,
            member_name: m.name,
            member_role: m.role,
            member_email: m.email || "",
            member_phone: m.phone || "",
            status: "Present",
            check_in_time: checkInTime,
          })),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(`Marked all ${assigned.length} member(s) Present for ${formatEventDate(selectedDate)}!`);
        await loadAll(true);
      } else {
        notify(json.error || "Bulk update failed.");
      }
    } catch {
      notify("Error during bulk attendance.");
    } finally {
      setBulkMarking(false);
    }
  };

  const handleMarkAdhocMember = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent || !selectedDate || !adhocName.trim()) return;
    const key = `adhoc-${adhocRole.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${adhocName.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
    await handleMarkSingleMember(
      {
        member_key: key,
        name: adhocName.trim(),
        role: adhocRole,
        phone: adhocPhone.trim(),
      },
      adhocStatus,
      adhocRemarks.trim()
    );
    setAdhocName("");
    setAdhocPhone("");
    setAdhocRemarks("");
  };

  const resolveBeneficiaryDisplay = (b: ExportableBeneficiary) => {
    const name =
      b.beneficiary_name || b.children?.[0]?.name || b.father_name || `Beneficiary #${b.id}`;
    const cause =
      b.cause_title ||
      (Array.isArray(b.causes_donated) && b.causes_donated[0]) ||
      b.cause_type ||
      "General Relief";
    const causesList = Array.from(
      new Set(
        [
          b.cause_title,
          ...(Array.isArray(b.causes_donated) ? b.causes_donated : []),
          b.cause_type,
        ].filter((x): x is string => Boolean(x && String(x).trim()))
      )
    );
    return { name, cause, causesList };
  };

  const toggleReportBeneficiary = (b: ExportableBeneficiary) => {
    const idStr = String(b.id);
    setReportBeneficiaryIds((prev) => {
      const exists = prev.includes(idStr);
      const nextIds = exists ? prev.filter((id) => id !== idStr) : [...prev, idStr];
      const prevAutoText = prev.length > 0 ? `${prev.length} Registered Beneficiaries` : "";
      if (!reportBeneficiaries.trim() || reportBeneficiaries.trim() === prevAutoText) {
        setReportBeneficiaries(
          nextIds.length > 0 ? `${nextIds.length} Registered Beneficiaries` : ""
        );
      }
      return nextIds;
    });
  };

  const toggleReportCause = (causeTitle: string) => {
    setReportCausesCovered((prev) =>
      prev.includes(causeTitle) ? prev.filter((c) => c !== causeTitle) : [...prev, causeTitle]
    );
  };

  const handleVerifyAttendance = async (
    recordId: number,
    status: AttendanceVerificationStatus
  ) => {
    setVerifyingAttKey(`rec-${recordId}`);
    try {
      const res = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: recordId, verification_status: status }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(`Attendance verification set to ${status}!`);
        await loadAll(true);
      } else {
        notify(json.error || "Failed to verify attendance.");
      }
    } catch {
      notify("Error verifying attendance.");
    } finally {
      setVerifyingAttKey(null);
    }
  };

  const handleBulkVerifyEventAttendance = async (forDateOnly: boolean) => {
    if (!selectedEvent) return;
    setVerifyingAttKey(forDateOnly ? "bulk-date" : "bulk-event");
    try {
      const res = await fetch("/api/attendance", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: selectedEvent.id,
          ...(forDateOnly && selectedDate ? { date: selectedDate } : {}),
          verification_status: "Verified",
          only_pending: true,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(
          `Verified ${json.updatedCount || 0} pending attendance record(s)${
            forDateOnly ? ` for ${formatEventDate(selectedDate)}` : ` across "${selectedEvent.title}"`
          }!`
        );
        await loadAll(true);
      } else {
        notify(json.error || "Failed bulk verification.");
      }
    } catch {
      notify("Error verifying attendance.");
    } finally {
      setVerifyingAttKey(null);
    }
  };

  const handleReviewLeave = async (
    leave: LeaveRequestRecord,
    targetStatus: LeaveRequestStatus
  ) => {
    setReviewingLeaveId(leave.id);
    try {
      const res = await fetch("/api/leave", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: leave.id,
          status: targetStatus,
          admin_remarks: leaveRemarkMap[leave.id] ?? leave.admin_remarks ?? "",
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(
          targetStatus === "Approved"
            ? `Leave approved for ${leave.member_name} & synced with attendance!`
            : `Leave request marked ${targetStatus}.`
        );
        await loadAll(true);
      } else {
        notify(json.error || "Failed updating leave request.");
      }
    } catch {
      notify("Error updating leave request.");
    } finally {
      setReviewingLeaveId(null);
    }
  };

  const handleMarkEventBeneficiary = async (
    rawBen: ExportableBeneficiary,
    status: StudyAttendanceStatus
  ) => {
    if (!selectedEvent || !selectedDate) return;
    const stu = resolveStudyKitStudent(rawBen);
    const key = `${stu.beneficiary_id}-${benAttMode}`;
    setMarkingBenKey(key);
    const dates = enumerateEventDates(selectedEvent.start_date, selectedEvent.end_date);
    const dayIdx = dates.indexOf(selectedDate);
    const dayLabel = dayIdx !== -1 ? `Day ${dayIdx + 1}` : formatEventDate(selectedDate);
    try {
      const res = await fetch("/api/study-attendance", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          date: selectedDate,
          mode: benAttMode,
          event_id: selectedEvent.id,
          event_title: selectedEvent.title,
          event_day_label: dayLabel,
          class_topic: selectedEvent.title,
          beneficiary_id: stu.beneficiary_id,
          student_name: stu.student_name,
          guardian_name: stu.guardian_name,
          phone: stu.phone,
          cause_title: stu.cause_title,
          status,
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        notify(`${stu.student_name}: ${status} (${benAttMode} • ${dayLabel}) saved!`);
        await loadAll(true);
      } else {
        notify(json.error || "Failed saving beneficiary attendance.");
      }
    } catch {
      notify("Error saving beneficiary attendance.");
    } finally {
      setMarkingBenKey(null);
    }
  };

  const handleSaveEventReport = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedEvent) return;
    setSavingReport(true);
    try {
      const linkedDetails: LinkedEventBeneficiary[] = reportBeneficiaryIds.map((idStr) => {
        const ben = beneficiaries.find((b) => String(b.id) === idStr);
        if (!ben) {
          const prevDetail = (selectedEvent.report?.beneficiaries_served_details || []).find(
            (d) => String(d.beneficiary_id) === idStr
          );
          return (
            prevDetail || {
              beneficiary_id: idStr,
              name: `Beneficiary #${idStr}`,
            }
          );
        }
        const resolved = resolveBeneficiaryDisplay(ben);
        return {
          beneficiary_id: ben.id,
          name: resolved.name,
          cause_title: resolved.cause,
          cause_type: ben.cause_type || "",
          causes_donated: resolved.causesList,
          phone: ben.phone || "",
          address: ben.address || "",
          verification_status: ben.verification_status || (ben.is_verified ? "Verified" : "Pending"),
        };
      });

      const res = await fetch("/api/events", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: selectedEvent.id,
          report: {
            summary: reportSummary.trim(),
            highlights: reportHighlights.trim(),
            beneficiaries_served:
              reportBeneficiaries.trim() ||
              (linkedDetails.length > 0 ? `${linkedDetails.length} Registered Beneficiaries` : ""),
            beneficiary_ids: linkedDetails.map((d) => d.beneficiary_id),
            beneficiaries_served_details: linkedDetails,
            causes_covered: reportCausesCovered,
            budget_spent: reportBudget.trim(),
            outcomes: reportOutcomes.trim(),
          },
        }),
      });
      const json = await res.json();
      if (res.ok && json.success && json.event) {
        setEvents((prev) =>
          prev.map((ev) => (ev.id === selectedEvent.id ? json.event : ev))
        );
        notify("Event report & linked beneficiaries saved!");
      } else {
        notify(json.error || "Failed to save event report.");
      }
    } catch {
      notify("Error saving event report.");
    } finally {
      setSavingReport(false);
    }
  };

  // Combine assigned members + any adhoc records on selectedEvent/selectedDate
  const dateAttendance = selectedEvent
    ? attendance.filter(
        (r) => Number(r.event_id) === Number(selectedEvent.id) && r.date === selectedDate
      )
    : [];

  const rosterForSelectedDate: AssignedEventMember[] = selectedEvent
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

  if (!authorized) {
    return (
      <div className="min-h-screen bg-[#070b09] flex items-center justify-center text-white">
        <p className="text-zinc-400 text-sm">Verifying Admin session...</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#070b09] text-white py-8 px-4 sm:px-6 lg:px-8 text-left">
      {toast && (
        <div className="fixed top-6 right-6 z-50 px-5 py-3 bg-[#1E4D2B] border border-[#52c47c]/50 text-white text-xs font-bold rounded-2xl shadow-2xl">
          {toast}
        </div>
      )}

      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-zinc-800 pb-5">
          <div>
            <span className="px-3 py-1 bg-emerald-500/10 text-[#52c47c] border border-emerald-500/20 text-[10px] font-black uppercase tracking-wider rounded-full">
              Event Management &amp; Attendance
            </span>
            <h1 className="text-2xl sm:text-3xl font-black text-white mt-2">
              Events, Member Attendance &amp; PDF Reports
            </h1>
            <p className="text-xs sm:text-sm text-zinc-400 mt-1">
              Create multiple multi-day events, assign Volunteers / Founders / Co-Founders, mark date-wise attendance, and download Event PDF Reports.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5 self-start">
            <a
              href={isFullAdmin ? "/admin" : "/volunteer/profile"}
              className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl transition-colors"
            >
              {isFullAdmin ? "← Admin Dashboard" : "← My Profile Dashboard"}
            </a>
            <a
              href="/attendance"
              className="px-4 py-2.5 bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-emerald-300 text-xs font-bold rounded-xl transition-colors"
            >
              📋 Member Attendance View ↗
            </a>
            {events.length > 0 && (
              <button
                type="button"
                onClick={() => exportAllEventsSummaryPDF(events, attendance)}
                className="px-4 py-2.5 bg-red-650 hover:bg-red-700 text-white text-xs font-black rounded-xl shadow cursor-pointer"
              >
                📄 All Events PDF
              </button>
            )}
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="px-4 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black rounded-xl shadow-lg cursor-pointer"
            >
              + Add Event
            </button>
          </div>
        </div>

        {loading ? (
          <div className="py-20 text-center text-zinc-400 text-sm">Loading events and attendance...</div>
        ) : events.length === 0 ? (
          <div className="bg-zinc-900/50 border border-zinc-800 rounded-3xl p-12 text-center space-y-4">
            <h3 className="text-lg font-bold text-white">No Events Created Yet</h3>
            <p className="text-xs text-zinc-400 max-w-md mx-auto">
              Create your first NGO event with start &amp; end dates and assign Volunteers, Founder, and Co-Founders to begin tracking daily attendance and generating PDF reports.
            </p>
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="px-6 py-3 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase rounded-xl shadow cursor-pointer"
            >
              + Create First Event
            </button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            {/* Left Sidebar: Multiple Events Selector */}
            <div className="lg:col-span-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-black uppercase tracking-wider text-zinc-400">
                  All Events ({events.length})
                </h2>
                <button
                  type="button"
                  onClick={handleOpenCreateModal}
                  className="text-[11px] font-bold text-[#52c47c] hover:underline cursor-pointer"
                >
                  + Add Event
                </button>
              </div>

              <div className="space-y-2.5 max-h-[72vh] overflow-y-auto pr-1">
                {events.map((ev) => {
                  const isActive = ev.id === selectedEvent?.id;
                  const days = enumerateEventDates(ev.start_date, ev.end_date).length;
                  const evMarks = attendance.filter((a) => Number(a.event_id) === Number(ev.id));
                  return (
                    <div
                      key={ev.id}
                      onClick={() => setSelectedEventId(ev.id)}
                      className={`p-4 rounded-2xl border transition-all cursor-pointer space-y-2 ${
                        isActive
                          ? "bg-emerald-950/40 border-[#52c47c] shadow-lg"
                          : "bg-zinc-900/50 border-zinc-800 hover:border-zinc-700"
                      }`}
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <span className="text-[10px] font-black uppercase tracking-wider text-[#F3A61E]">
                            {ev.category || "Event"} • {days} {days === 1 ? "Day" : "Days"}
                          </span>
                          <h3 className="text-sm font-black text-white mt-0.5 leading-snug">
                            {ev.title}
                          </h3>
                        </div>
                        <span
                          className={`px-2 py-0.5 rounded-md text-[9px] font-black uppercase shrink-0 ${
                            ev.status === "Completed"
                              ? "bg-emerald-500/20 text-emerald-300"
                              : ev.status === "Ongoing"
                              ? "bg-amber-500/20 text-amber-300"
                              : ev.status === "Cancelled"
                              ? "bg-red-500/20 text-red-300"
                              : "bg-blue-500/20 text-blue-300"
                          }`}
                        >
                          {ev.status}
                        </span>
                      </div>

                      <p className="text-[11px] text-zinc-400">
                        📅 {formatEventDate(ev.start_date)}
                        {ev.end_date && ev.end_date !== ev.start_date
                          ? ` → ${formatEventDate(ev.end_date)}`
                          : ""}
                      </p>
                      {ev.location && (
                        <p className="text-[11px] text-zinc-400 truncate">📍 {ev.location}</p>
                      )}

                      <div className="flex items-center justify-between pt-1 border-t border-zinc-800/80 text-[10px]">
                        <span className="text-zinc-300 font-bold">
                          👥 {(ev.assigned_members || []).length} Assigned • 📋 {evMarks.length} Marks
                        </span>
                        <div className="flex items-center gap-2" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(ev)}
                            className="text-amber-400 hover:underline font-bold cursor-pointer"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteEvent(ev)}
                            className="text-red-400 hover:underline font-bold cursor-pointer"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Right Main Panel: Selected Event Attendance & Report */}
            {selectedEvent && (
              <div className="lg:col-span-8 space-y-5">
                {/* Event Banner Card */}
                <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-4">
                  <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-[#52c47c] border border-emerald-500/30 text-[10px] font-black uppercase">
                          {selectedEvent.category || "Event"}
                        </span>
                        <span className="px-2.5 py-0.5 rounded-full bg-zinc-800 text-zinc-200 text-[10px] font-bold">
                          {selectedEventDates.length} {selectedEventDates.length === 1 ? "Day" : "Days"}
                        </span>
                      </div>
                      <h2 className="text-xl font-black text-white">{selectedEvent.title}</h2>
                      <p className="text-xs text-zinc-400">
                        📅 {formatEventDate(selectedEvent.start_date)}
                        {selectedEvent.end_date !== selectedEvent.start_date
                          ? ` to ${formatEventDate(selectedEvent.end_date)}`
                          : ""}
                        {selectedEvent.start_time ? ` • ⏰ ${selectedEvent.start_time}${selectedEvent.end_time ? ` - ${selectedEvent.end_time}` : ""}` : ""}
                        {selectedEvent.location ? ` • 📍 ${selectedEvent.location}` : ""}
                      </p>
                      {selectedEvent.description && (
                        <p className="text-xs text-zinc-300 pt-1">{selectedEvent.description}</p>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => handleOpenEditModal(selectedEvent)}
                        className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-amber-300 text-xs font-bold rounded-xl cursor-pointer"
                      >
                        ✏️ Edit / Assign Members
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          exportEventAttendanceReportPDF(selectedEvent, attendance, {
                            allEvents: events,
                            allBeneficiaries: beneficiaries,
                            leaveRequests,
                            beneficiaryAttendance: studyAttendance,
                          })
                        }
                        className="px-4 py-2 bg-red-650 hover:bg-red-700 text-white text-xs font-black rounded-xl shadow cursor-pointer"
                      >
                        📄 Download Event PDF Report
                      </button>
                    </div>
                  </div>

                  {/* Inner Panel Tabs */}
                  {(() => {
                    const eventPendingAtt = attendance.filter(
                      (r) =>
                        Number(r.event_id) === Number(selectedEvent.id) &&
                        resolveAttendanceVerification(r) === "Pending"
                    ).length;
                    const eventPendingLeaves = leaveRequests.filter(
                      (l) =>
                        l.event_id &&
                        Number(l.event_id) === Number(selectedEvent.id) &&
                        l.status === "Pending"
                    ).length;
                    const allPendingLeaves = leaveRequests.filter((l) => l.status === "Pending").length;
                    return (
                      <div className="flex flex-wrap gap-2 border-t border-zinc-800 pt-4">
                        <button
                          type="button"
                          onClick={() => setActivePanel("attendance")}
                          className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer transition-colors flex items-center gap-1.5 ${
                            activePanel === "attendance"
                              ? "bg-[#1E4D2B] text-white"
                              : "bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-white"
                          }`}
                        >
                          <span>📋 Date-Wise Attendance ({dateAttendance.length}/{rosterForSelectedDate.length})</span>
                          {eventPendingAtt > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-500 text-black text-[9px] font-black">
                              {eventPendingAtt} Pending
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          onClick={() => setActivePanel("report")}
                          className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer transition-colors ${
                            activePanel === "report"
                              ? "bg-[#F3A61E] text-black"
                              : "bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-white"
                          }`}
                        >
                          📝 Event Report &amp; Beneficiaries
                        </button>
                        <button
                          type="button"
                          onClick={() => setActivePanel("leaves")}
                          className={`px-4 py-2 rounded-xl text-xs font-black cursor-pointer transition-colors flex items-center gap-1.5 ${
                            activePanel === "leaves"
                              ? "bg-blue-600 text-white"
                              : "bg-zinc-950 text-zinc-400 border border-zinc-800 hover:text-white"
                          }`}
                        >
                          <span>📩 Leave Requests ({eventPendingLeaves > 0 ? eventPendingLeaves : allPendingLeaves})</span>
                          {allPendingLeaves > 0 && (
                            <span className="px-1.5 py-0.5 rounded bg-amber-400 text-black text-[9px] font-black">
                              {allPendingLeaves} New
                            </span>
                          )}
                        </button>
                      </div>
                    );
                  })()}
                </div>

                {activePanel === "attendance" ? (
                  <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-5">
                    {/* Particular Date Selector */}
                    <div className="space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-xs font-black uppercase tracking-wider text-[#F3A61E]">
                          Select Event Date (Start → End)
                        </label>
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
                          const countOnDay = attendance.filter(
                            (r) => Number(r.event_id) === Number(selectedEvent.id) && r.date === d
                          ).length;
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
                              <span>Day {idx + 1}: {formatEventDate(d)}</span>
                              {countOnDay > 0 && (
                                <span className="ml-1.5 px-1.5 py-0.5 rounded bg-emerald-500/20 text-[#52c47c] text-[9px] font-black">
                                  {countOnDay}
                                </span>
                              )}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Bulk Present & Admin Verification Actions */}
                    {(() => {
                      const pendingOnDate = dateAttendance.filter(
                        (r) => resolveAttendanceVerification(r) === "Pending"
                      ).length;
                      const pendingOnEvent = attendance.filter(
                        (r) =>
                          Number(r.event_id) === Number(selectedEvent.id) &&
                          resolveAttendanceVerification(r) === "Pending"
                      ).length;
                      return (
                        <div className="space-y-3 border-y border-zinc-800 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-xs text-zinc-300">
                              Attendance Sheet for{" "}
                              <span className="font-black text-white">{formatEventDate(selectedDate)}</span>
                            </p>
                            <div className="flex flex-wrap items-center gap-2">
                              {pendingOnDate > 0 && (
                                <button
                                  type="button"
                                  disabled={verifyingAttKey !== null}
                                  onClick={() => handleBulkVerifyEventAttendance(true)}
                                  className="px-3.5 py-2 bg-amber-500 hover:bg-amber-600 disabled:opacity-40 text-black text-xs font-black rounded-xl cursor-pointer shadow"
                                >
                                  {verifyingAttKey === "bulk-date"
                                    ? "Verifying..."
                                    : `✓ Verify ${pendingOnDate} Pending (Today)`}
                                </button>
                              )}
                              {pendingOnEvent > pendingOnDate && (
                                <button
                                  type="button"
                                  disabled={verifyingAttKey !== null}
                                  onClick={() => handleBulkVerifyEventAttendance(false)}
                                  className="px-3.5 py-2 bg-blue-600 hover:bg-blue-700 disabled:opacity-40 text-white text-xs font-black rounded-xl cursor-pointer shadow"
                                >
                                  {verifyingAttKey === "bulk-event"
                                    ? "Verifying..."
                                    : `✓ Verify All ${pendingOnEvent} Pending (All Days)`}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={bulkMarking || (selectedEvent.assigned_members || []).length === 0}
                                onClick={handleMarkAllPresent}
                                className="px-4 py-2 bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-40 text-white text-xs font-black rounded-xl cursor-pointer shadow"
                              >
                                {bulkMarking ? "Marking..." : "✅ Mark All Assigned Present"}
                              </button>
                            </div>
                          </div>

                          {pendingOnEvent > 0 && (
                            <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-wrap items-center justify-between gap-2 text-xs text-amber-300">
                              <span>
                                ⏳ <strong className="font-black">{pendingOnEvent}</strong> member-submitted attendance mark(s) on this event await Admin verification.
                              </span>
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Assigned Members Roster Table */}
                    {rosterForSelectedDate.length === 0 ? (
                      <div className="p-6 rounded-2xl bg-zinc-950/60 border border-dashed border-zinc-800 text-center space-y-2">
                        <p className="text-xs text-zinc-400">
                          No Volunteers / Founders / Members assigned to this event yet.
                        </p>
                        <button
                          type="button"
                          onClick={() => handleOpenEditModal(selectedEvent)}
                          className="px-4 py-2 bg-[#F3A61E] text-black text-xs font-black rounded-xl cursor-pointer"
                        >
                          Assign Volunteers &amp; Members
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-2.5">
                        {rosterForSelectedDate.map((member) => {
                          const existingRec = dateAttendance.find(
                            (r) => r.member_key === member.member_key
                          );
                          const isBusy = markingKey === member.member_key;
                          return (
                            <div
                              key={member.member_key}
                              className="p-3.5 rounded-2xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div>
                                <div className="flex flex-wrap items-center gap-2">
                                  <span className="text-sm font-bold text-white">{member.name}</span>
                                  <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[10px] font-black uppercase">
                                    {member.role}
                                  </span>
                                  {existingRec && (() => {
                                    const vStatus = resolveAttendanceVerification(existingRec);
                                    return (
                                      <>
                                        <span
                                          className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                            existingRec.status === "Present"
                                              ? "bg-emerald-500/20 text-emerald-300"
                                              : existingRec.status === "Late"
                                              ? "bg-amber-500/20 text-amber-300"
                                              : existingRec.status === "Absent"
                                              ? "bg-red-500/20 text-red-300"
                                              : "bg-zinc-700 text-zinc-200"
                                          }`}
                                        >
                                          {existingRec.status}
                                          {existingRec.check_in_time ? ` (${existingRec.check_in_time})` : ""}
                                        </span>
                                        <span
                                          className={`px-2 py-0.5 rounded text-[10px] font-black border ${
                                            vStatus === "Verified"
                                              ? "bg-emerald-500/15 text-[#52c47c] border-emerald-500/30"
                                              : vStatus === "Rejected"
                                              ? "bg-red-500/15 text-red-300 border-red-500/30"
                                              : "bg-amber-500/15 text-amber-300 border-amber-500/30"
                                          }`}
                                        >
                                          {vStatus === "Verified"
                                            ? "✓ Admin Verified"
                                            : vStatus === "Rejected"
                                            ? "✕ Verification Rejected"
                                            : "⏳ Pending Verification"}
                                        </span>
                                      </>
                                    );
                                  })()}
                                </div>
                                <p className="text-[11px] text-zinc-400 mt-0.5">
                                  {member.phone || "No phone"}
                                  {member.email ? ` • ${member.email}` : ""}
                                  {existingRec?.remarks ? ` • Note: ${existingRec.remarks}` : ""}
                                  {existingRec?.marked_by_email ? ` • Marked by: ${existingRec.marked_by_email}` : ""}
                                </p>
                              </div>

                              <div className="flex flex-col items-start sm:items-end gap-1.5 shrink-0">
                                <div className="flex flex-wrap items-center gap-1.5">
                                  {ATTENDANCE_STATUSES.map((st) => {
                                    const active = existingRec?.status === st;
                                    return (
                                      <button
                                        key={st}
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleMarkSingleMember(member, st)}
                                        className={`px-2.5 py-1.5 rounded-lg text-[10px] font-black cursor-pointer transition-all border ${
                                          active
                                            ? st === "Present"
                                              ? "bg-emerald-600 text-white border-emerald-500"
                                              : st === "Late"
                                              ? "bg-amber-500 text-black border-amber-400"
                                              : st === "Absent"
                                              ? "bg-red-600 text-white border-red-500"
                                              : "bg-zinc-600 text-white border-zinc-500"
                                            : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white"
                                        }`}
                                      >
                                        {st}
                                      </button>
                                    );
                                  })}
                                </div>

                                {existingRec && (
                                  <div className="flex flex-wrap items-center gap-1.5">
                                    {resolveAttendanceVerification(existingRec) !== "Verified" && (
                                      <button
                                        type="button"
                                        disabled={verifyingAttKey === `rec-${existingRec.id}`}
                                        onClick={() => handleVerifyAttendance(existingRec.id, "Verified")}
                                        className="px-2.5 py-1 rounded-lg bg-[#1E4D2B] hover:bg-[#15381E] text-white text-[10px] font-black cursor-pointer border border-[#52c47c]/40"
                                      >
                                        {verifyingAttKey === `rec-${existingRec.id}` ? "..." : "✓ Verify Attendance"}
                                      </button>
                                    )}
                                    {resolveAttendanceVerification(existingRec) !== "Rejected" && (
                                      <button
                                        type="button"
                                        disabled={verifyingAttKey === `rec-${existingRec.id}`}
                                        onClick={() => handleVerifyAttendance(existingRec.id, "Rejected")}
                                        className="px-2 py-1 rounded-lg bg-red-950/60 hover:bg-red-900/60 text-red-300 border border-red-800/50 text-[10px] font-bold cursor-pointer"
                                      >
                                        ✕ Reject
                                      </button>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Quick Ad-Hoc Member / Founder / Co-Founder Attendance Form */}
                    <form
                      onSubmit={handleMarkAdhocMember}
                      className="p-4 rounded-2xl bg-zinc-950/70 border border-zinc-800 space-y-3"
                    >
                      <p className="text-[10px] font-black uppercase tracking-wider text-[#F3A61E]">
                        + Mark Attendance for Additional Member (Founder / Co-Founder / Volunteer)
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                        <input
                          type="text"
                          required
                          value={adhocName}
                          onChange={(e) => setAdhocName(e.target.value)}
                          placeholder="Member Name *"
                          className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white focus:outline-none"
                        />
                        <select
                          value={adhocRole}
                          onChange={(e) => setAdhocRole(e.target.value)}
                          className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white focus:outline-none"
                        >
                          <option value="Founder">Founder</option>
                          <option value="Co-Founder">Co-Founder</option>
                          <option value="Director">Director</option>
                          <option value="Volunteer">Volunteer</option>
                          <option value="Coordinator">Coordinator</option>
                        </select>
                        <input
                          type="text"
                          value={adhocPhone}
                          onChange={(e) => setAdhocPhone(e.target.value)}
                          placeholder="Phone (optional)"
                          className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white focus:outline-none"
                        />
                        <select
                          value={adhocStatus}
                          onChange={(e) => setAdhocStatus(e.target.value as AttendanceStatus)}
                          className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white focus:outline-none"
                        >
                          {ATTENDANCE_STATUSES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                        <button
                          type="submit"
                          className="px-4 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white font-black rounded-xl cursor-pointer"
                        >
                          Save Mark
                        </button>
                      </div>
                      <input
                        type="text"
                        value={adhocRemarks}
                        onChange={(e) => setAdhocRemarks(e.target.value)}
                        placeholder="Optional remark for this member..."
                        className="w-full px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                      />
                    </form>

                    {/* Beneficiaries Day-Wise Attendance Mapped to This Event */}
                    {(() => {
                      const eventBenRecs = studyAttendance.filter(
                        (r) => Number(r.event_id) === Number(selectedEvent.id)
                      );
                      const linkedSet = new Set(
                        (selectedEvent.report?.beneficiary_ids || []).map((id) => String(id))
                      );
                      const markedSet = new Set(eventBenRecs.map((r) => String(r.beneficiary_id)));
                      const eventBeneficiaryRows = beneficiaries.filter(
                        (b) => linkedSet.has(String(b.id)) || markedSet.has(String(b.id))
                      );
                      const unlinkedBeneficiaries = beneficiaries.filter(
                        (b) => !linkedSet.has(String(b.id)) && !markedSet.has(String(b.id))
                      );
                      const dayIdx = selectedEventDates.indexOf(selectedDate);
                      const dayLabel = dayIdx !== -1 ? `Day ${dayIdx + 1}` : formatEventDate(selectedDate);

                      return (
                        <div className="p-4 sm:p-5 rounded-2xl bg-blue-950/20 border border-blue-500/30 space-y-3.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div>
                              <h4 className="text-xs font-black uppercase tracking-wider text-blue-300">
                                🎓 Beneficiaries Day-Wise Attendance — {dayLabel} ({formatEventDate(selectedDate)})
                              </h4>
                              <p className="text-[11px] text-zinc-400 mt-0.5">
                                Track which beneficiaries attended on each Day of &quot;{selectedEvent.title}&quot; (Offline or Online).
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-2">
                              <div className="flex rounded-xl overflow-hidden border border-zinc-700">
                                {(["Offline", "Online"] as StudyClassMode[]).map((m) => (
                                  <button
                                    key={m}
                                    type="button"
                                    onClick={() => setBenAttMode(m)}
                                    className={`px-2.5 py-1 text-[10px] font-black cursor-pointer ${
                                      benAttMode === m
                                        ? m === "Online"
                                          ? "bg-blue-600 text-white"
                                          : "bg-[#F3A61E] text-black"
                                        : "bg-zinc-900 text-zinc-400"
                                    }`}
                                  >
                                    {m === "Online" ? "💻 Online" : "🏫 Offline"}
                                  </button>
                                ))}
                              </div>
                              <a
                                href={`/attendance?tab=study&event_id=${selectedEvent.id}`}
                                className="px-3 py-1.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-[10px] font-black"
                              >
                                Full Study/Beneficiary Attendance ↗
                              </a>
                            </div>
                          </div>

                          {unlinkedBeneficiaries.length > 0 && (
                            <div className="flex flex-wrap items-center gap-2 text-xs">
                              <select
                                value={quickAddBenId}
                                onChange={(e) => setQuickAddBenId(e.target.value)}
                                className="px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white max-w-xs"
                              >
                                <option value="">+ Quick mark any other beneficiary on {dayLabel}...</option>
                                {unlinkedBeneficiaries.map((b) => {
                                  const stu = resolveStudyKitStudent(b);
                                  return (
                                    <option key={String(b.id)} value={String(b.id)}>
                                      {stu.student_name} ({stu.cause_title})
                                    </option>
                                  );
                                })}
                              </select>
                              <button
                                type="button"
                                disabled={!quickAddBenId}
                                onClick={() => {
                                  const found = beneficiaries.find((b) => String(b.id) === quickAddBenId);
                                  if (found) {
                                    handleMarkEventBeneficiary(found, "Present");
                                    setQuickAddBenId("");
                                  }
                                }}
                                className="px-3 py-1.5 rounded-xl bg-[#1E4D2B] disabled:opacity-40 text-white text-[10px] font-black cursor-pointer"
                              >
                                Mark Present on {dayLabel}
                              </button>
                            </div>
                          )}

                          {eventBeneficiaryRows.length === 0 ? (
                            <p className="text-xs text-zinc-400 italic">
                              No beneficiaries linked or marked for this event yet. Link beneficiaries in the &quot;Event Report &amp; Causes&quot; tab or pick one from the dropdown above!
                            </p>
                          ) : (
                            <div className="space-y-2">
                              {eventBeneficiaryRows.map((b) => {
                                const stu = resolveStudyKitStudent(b);
                                const dayRec = eventBenRecs.find(
                                  (r) =>
                                    String(r.beneficiary_id) === String(b.id) &&
                                    r.date === selectedDate &&
                                    r.mode === benAttMode
                                );
                                const allDaysForBen = eventBenRecs.filter(
                                  (r) => String(r.beneficiary_id) === String(b.id)
                                );
                                return (
                                  <div
                                    key={String(b.id)}
                                    className="p-3 rounded-xl bg-zinc-950 border border-zinc-800 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
                                  >
                                    <div className="space-y-1">
                                      <div className="flex flex-wrap items-center gap-2">
                                        <span className="font-bold text-white">{stu.student_name}</span>
                                        <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[10px] font-bold">
                                          {stu.cause_title}
                                        </span>
                                        {dayRec && (
                                          <span className="px-2 py-0.5 rounded bg-emerald-500/20 text-emerald-300 text-[10px] font-black">
                                            {dayLabel}: {dayRec.status} ({dayRec.mode})
                                          </span>
                                        )}
                                      </div>
                                      <p className="text-[10px] text-zinc-400">
                                        {allDaysForBen.length > 0
                                          ? `Attended Logs: ${allDaysForBen
                                              .map(
                                                (d) =>
                                                  `${d.event_day_label || formatEventDate(d.date)} [${d.mode}: ${d.status}]`
                                              )
                                              .join(" • ")}`
                                          : "No days marked yet for this event."}
                                      </p>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1 shrink-0">
                                      {ATTENDANCE_STATUSES.map((st) => {
                                        const active = dayRec?.status === st;
                                        return (
                                          <button
                                            key={st}
                                            type="button"
                                            disabled={markingBenKey === `${stu.beneficiary_id}-${benAttMode}`}
                                            onClick={() => handleMarkEventBeneficiary(b, st)}
                                            className={`px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer ${
                                              active
                                                ? st === "Present"
                                                  ? "bg-emerald-600 text-white border-emerald-400"
                                                  : st === "Late"
                                                  ? "bg-amber-500 text-black border-amber-400"
                                                  : st === "Absent"
                                                  ? "bg-red-600 text-white border-red-400"
                                                  : "bg-blue-600 text-white border-blue-400"
                                                : "bg-zinc-900 text-zinc-400 border-zinc-800 hover:text-white"
                                            }`}
                                          >
                                            {st}
                                          </button>
                                        );
                                      })}
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      );
                    })()}
                  </div>
                ) : activePanel === "report" ? (
                  /* Event Report Builder + Connected Beneficiaries Registry */
                  <form
                    onSubmit={handleSaveEventReport}
                    className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-5 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                      <h3 className="text-sm font-black uppercase tracking-wider text-[#F3A61E]">
                        Event Report, Beneficiaries Served &amp; Causes
                      </h3>
                      <button
                        type="button"
                        onClick={() =>
                          exportEventAttendanceReportPDF(selectedEvent, attendance, {
                            allEvents: events,
                            allBeneficiaries: beneficiaries,
                            leaveRequests,
                            beneficiaryAttendance: studyAttendance,
                          })
                        }
                        className="px-4 py-2 bg-red-650 hover:bg-red-700 text-white text-xs font-black rounded-xl cursor-pointer"
                      >
                        📄 Download Complete Event PDF
                      </button>
                    </div>

                    {/* Causes Covered Selector */}
                    <div className="p-4 rounded-2xl bg-zinc-950/70 border border-zinc-800 space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="text-[11px] font-black uppercase tracking-wider text-[#52c47c]">
                          Causes Covered in This Event ({reportCausesCovered.length} Selected)
                        </label>
                        <span className="text-[10px] text-zinc-400">
                          Maps Event Report to NGO Causes
                        </span>
                      </div>
                      <div className="flex flex-wrap gap-1.5">
                        {Array.from(
                          new Set([
                            ...causes.map((c) => c.title).filter(Boolean),
                            ...EVENT_CATEGORIES,
                          ])
                        ).map((causeTitle) => {
                          const active = reportCausesCovered.includes(causeTitle);
                          return (
                            <button
                              key={causeTitle}
                              type="button"
                              onClick={() => toggleReportCause(causeTitle)}
                              className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border cursor-pointer transition-all ${
                                active
                                  ? "bg-[#1E4D2B] text-white border-[#52c47c]"
                                  : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                              }`}
                            >
                              {active ? "✓ " : "+ "}
                              {causeTitle}
                            </button>
                          );
                        })}
                      </div>
                    </div>

                    {/* Beneficiaries Connected Picker */}
                    <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <span className="text-[11px] font-black uppercase tracking-wider text-[#F3A61E] block">
                            Connect Beneficiaries Served ({reportBeneficiaryIds.length} Selected for This Event)
                          </span>
                          <span className="text-[10px] text-zinc-400">
                            Select registered beneficiaries who received benefits in this event. One beneficiary can be added to multiple events &amp; causes.
                          </span>
                        </div>
                        <a
                          href="/admin/beneficiaries"
                          className="text-[11px] font-bold text-[#52c47c] hover:underline"
                        >
                          Open Beneficiaries Registry ↗
                        </a>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <input
                          type="text"
                          value={beneficiarySearch}
                          onChange={(e) => setBeneficiarySearch(e.target.value)}
                          placeholder="Search beneficiary by name, phone, address, or cause..."
                          className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                        />
                        <select
                          value={beneficiaryCauseFilter}
                          onChange={(e) => setBeneficiaryCauseFilter(e.target.value)}
                          className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                        >
                          <option value="ALL">All Beneficiary Causes</option>
                          {Array.from(
                            new Set(
                              beneficiaries.flatMap((b) => resolveBeneficiaryDisplay(b).causesList)
                            )
                          ).map((c) => (
                            <option key={c} value={c}>
                              {c}
                            </option>
                          ))}
                        </select>
                      </div>

                      {beneficiaries.length === 0 ? (
                        <p className="text-xs text-zinc-500 italic py-3 text-center">
                          No beneficiaries registered yet in Beneficiaries Registry.
                        </p>
                      ) : (
                        <div className="max-h-64 overflow-y-auto space-y-2 pr-1">
                          {beneficiaries
                            .filter((b) => {
                              const resolved = resolveBeneficiaryDisplay(b);
                              const q = beneficiarySearch.trim().toLowerCase();
                              const matchesQuery =
                                !q ||
                                resolved.name.toLowerCase().includes(q) ||
                                (b.phone || "").toLowerCase().includes(q) ||
                                (b.address || "").toLowerCase().includes(q) ||
                                resolved.causesList.join(" ").toLowerCase().includes(q);
                              const matchesCause =
                                beneficiaryCauseFilter === "ALL" ||
                                resolved.causesList.includes(beneficiaryCauseFilter);
                              return matchesQuery && matchesCause;
                            })
                            .map((b) => {
                              const idStr = String(b.id);
                              const selected = reportBeneficiaryIds.includes(idStr);
                              const resolved = resolveBeneficiaryDisplay(b);
                              const otherEvents = events.filter(
                                (ev) =>
                                  ev.id !== selectedEvent.id &&
                                  Array.isArray(ev.report?.beneficiary_ids) &&
                                  ev.report!.beneficiary_ids!.some((bid) => String(bid) === idStr)
                              );
                              const isVer =
                                String(b.verification_status || "").toLowerCase() === "verified" ||
                                b.is_verified === true;
                              return (
                                <button
                                  key={idStr}
                                  type="button"
                                  onClick={() => toggleReportBeneficiary(b)}
                                  className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
                                    selected
                                      ? "bg-emerald-950/50 border-[#52c47c] shadow"
                                      : "bg-zinc-900/60 border-zinc-800 hover:border-zinc-700"
                                  }`}
                                >
                                  <div className="space-y-1">
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span className="font-black text-white text-xs">
                                        {selected ? "✓ " : "+ "}
                                        {resolved.name}
                                      </span>
                                      <span
                                        className={`px-1.5 py-0.5 rounded text-[9px] font-black ${
                                          isVer
                                            ? "bg-emerald-500/20 text-[#52c47c]"
                                            : "bg-amber-500/20 text-amber-300"
                                        }`}
                                      >
                                        {b.verification_status || (isVer ? "Verified" : "Pending")}
                                      </span>
                                      {resolved.causesList.map((c, idx) => (
                                        <span
                                          key={idx}
                                          className="px-1.5 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/25 text-[9px] font-bold"
                                        >
                                          {c}
                                        </span>
                                      ))}
                                    </div>
                                    <p className="text-[10px] text-zinc-400">
                                      {b.phone ? `📞 ${b.phone}` : "No phone"}
                                      {b.address ? ` • 📍 ${b.address}` : ""}
                                    </p>
                                    {otherEvents.length > 0 && (
                                      <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                        <span className="text-[9px] font-bold text-[#F3A61E]">
                                          Already Benefited In:
                                        </span>
                                        {otherEvents.map((oe) => (
                                          <span
                                            key={oe.id}
                                            className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/25 text-[9px] font-bold"
                                          >
                                            {oe.title}
                                          </span>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                  <span
                                    className={`px-2.5 py-1 rounded-lg text-[10px] font-black shrink-0 ${
                                      selected
                                        ? "bg-[#1E4D2B] text-white"
                                        : "bg-zinc-950 text-zinc-400 border border-zinc-800"
                                    }`}
                                  >
                                    {selected ? "Linked ✓" : "Select"}
                                  </span>
                                </button>
                              );
                            })}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                          Beneficiaries Served Summary / Count
                        </label>
                        <input
                          type="text"
                          value={reportBeneficiaries}
                          onChange={(e) => setReportBeneficiaries(e.target.value)}
                          placeholder="e.g. 250 Children & Families (or auto from selected)"
                          className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                        />
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                          Budget Spent
                        </label>
                        <input
                          type="text"
                          value={reportBudget}
                          onChange={(e) => setReportBudget(e.target.value)}
                          placeholder="e.g. Rs. 15,000"
                          className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                        Executive Summary
                      </label>
                      <textarea
                        rows={3}
                        value={reportSummary}
                        onChange={(e) => setReportSummary(e.target.value)}
                        placeholder="Summarize what happened during the event..."
                        className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                        Key Highlights
                      </label>
                      <textarea
                        rows={3}
                        value={reportHighlights}
                        onChange={(e) => setReportHighlights(e.target.value)}
                        placeholder="Key activities, volunteers contribution, community response..."
                        className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                      />
                    </div>

                    <div>
                      <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                        Outcomes &amp; Follow-up Notes
                      </label>
                      <textarea
                        rows={2}
                        value={reportOutcomes}
                        onChange={(e) => setReportOutcomes(e.target.value)}
                        placeholder="Impact metrics, follow-up tasks..."
                        className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                      />
                    </div>

                    <div className="flex flex-wrap justify-end gap-2.5 pt-2">
                      <button
                        type="submit"
                        disabled={savingReport}
                        className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-50 text-white text-xs font-black rounded-xl cursor-pointer shadow"
                      >
                        {savingReport ? "Saving Report..." : "💾 Save Event Report & Beneficiaries"}
                      </button>
                    </div>
                  </form>
                ) : (
                  /* Admin Leave Requests Review Panel */
                  <div className="bg-zinc-900/60 border border-zinc-800 rounded-3xl p-5 sm:p-6 space-y-4 text-xs">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
                      <div>
                        <h3 className="text-sm font-black uppercase tracking-wider text-blue-300">
                          Member Leave Requests &amp; Approvals
                        </h3>
                        <p className="text-[11px] text-zinc-400 mt-0.5">
                          Approving a leave request for an event automatically marks the member as Excused (Verified) on those event dates.
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => setLeaveScope("event")}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black cursor-pointer border ${
                            leaveScope === "event"
                              ? "bg-[#1E4D2B] text-white border-[#52c47c]"
                              : "bg-zinc-950 text-zinc-400 border-zinc-800"
                          }`}
                        >
                          This Event Only
                        </button>
                        <button
                          type="button"
                          onClick={() => setLeaveScope("all")}
                          className={`px-3 py-1.5 rounded-lg text-[10px] font-black cursor-pointer border ${
                            leaveScope === "all"
                              ? "bg-[#1E4D2B] text-white border-[#52c47c]"
                              : "bg-zinc-950 text-zinc-400 border-zinc-800"
                          }`}
                        >
                          All Events / General ({leaveRequests.length})
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-1.5">
                      {(["ALL", "Pending", "Approved", "Rejected"] as const).map((st) => (
                        <button
                          key={st}
                          type="button"
                          onClick={() => setLeaveStatusFilter(st)}
                          className={`px-3 py-1 rounded-lg text-[10px] font-black cursor-pointer border ${
                            leaveStatusFilter === st
                              ? "bg-[#F3A61E] text-black border-[#F3A61E]"
                              : "bg-zinc-950 text-zinc-400 border-zinc-800"
                          }`}
                        >
                          {st}
                        </button>
                      ))}
                    </div>

                    {(() => {
                      const visibleLeaves = leaveRequests.filter((l) => {
                        const matchScope =
                          leaveScope === "all" ||
                          (l.event_id && Number(l.event_id) === Number(selectedEvent.id));
                        const matchStatus =
                          leaveStatusFilter === "ALL" || l.status === leaveStatusFilter;
                        return matchScope && matchStatus;
                      });

                      if (visibleLeaves.length === 0) {
                        return (
                          <div className="p-8 rounded-2xl bg-zinc-950/60 border border-zinc-800 text-center text-zinc-400 italic">
                            No leave requests match this filter.
                          </div>
                        );
                      }

                      return (
                        <div className="space-y-3">
                          {visibleLeaves.map((leave) => {
                            const isBusy = reviewingLeaveId === leave.id;
                            return (
                              <div
                                key={leave.id}
                                className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3"
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div>
                                    <div className="flex flex-wrap items-center gap-2">
                                      <span className="text-sm font-black text-white">
                                        {leave.member_name}
                                      </span>
                                      <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[10px] font-black uppercase">
                                        {leave.member_role}
                                      </span>
                                      <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px] font-bold">
                                        {leave.leave_type || "Leave"}
                                      </span>
                                      <span
                                        className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                          leave.status === "Approved"
                                            ? "bg-emerald-500/20 text-emerald-300"
                                            : leave.status === "Rejected"
                                            ? "bg-red-500/20 text-red-300"
                                            : "bg-amber-500/20 text-amber-300"
                                        }`}
                                      >
                                        {leave.status === "Approved"
                                          ? "✓ Approved"
                                          : leave.status === "Rejected"
                                          ? "✕ Rejected"
                                          : "⏳ Pending Review"}
                                      </span>
                                    </div>
                                    <p className="text-[11px] text-[#F3A61E] font-bold mt-1">
                                      📅 {formatEventDate(leave.start_date)}
                                      {leave.end_date !== leave.start_date
                                        ? ` → ${formatEventDate(leave.end_date)}`
                                        : ""}
                                      {leave.event_title ? ` • Event: ${leave.event_title}` : ""}
                                    </p>
                                    <p className="text-xs text-zinc-300 mt-1">
                                      Reason: <span className="text-white">{leave.reason}</span>
                                    </p>
                                    {leave.member_email && (
                                      <p className="text-[10px] text-zinc-500 mt-0.5">
                                        {leave.member_email}
                                        {leave.member_phone ? ` • ${leave.member_phone}` : ""}
                                      </p>
                                    )}
                                  </div>
                                </div>

                                <div className="flex flex-col sm:flex-row gap-2 pt-2 border-t border-zinc-800/80">
                                  <input
                                    type="text"
                                    value={leaveRemarkMap[leave.id] ?? leave.admin_remarks ?? ""}
                                    onChange={(e) =>
                                      setLeaveRemarkMap((prev) => ({
                                        ...prev,
                                        [leave.id]: e.target.value,
                                      }))
                                    }
                                    placeholder="Optional Admin remarks..."
                                    className="flex-1 px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                                  />
                                  <div className="flex flex-wrap gap-1.5 shrink-0">
                                    {leave.status !== "Approved" && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleReviewLeave(leave, "Approved")}
                                        className="px-3.5 py-1.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-[10px] font-black rounded-xl cursor-pointer"
                                      >
                                        {isBusy ? "..." : "✓ Approve Leave"}
                                      </button>
                                    )}
                                    {leave.status !== "Rejected" && (
                                      <button
                                        type="button"
                                        disabled={isBusy}
                                        onClick={() => handleReviewLeave(leave, "Rejected")}
                                        className="px-3 py-1.5 bg-red-950/60 hover:bg-red-900/60 text-red-300 border border-red-800/40 text-[10px] font-bold rounded-xl cursor-pointer"
                                      >
                                        ✕ Reject
                                      </button>
                                    )}
                                  </div>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    })()}
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Add / Edit Event Modal with Volunteer & Leadership Assignment */}
      {showEventModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141916] border border-zinc-800 text-white rounded-3xl p-6 sm:p-8 max-w-3xl w-full shadow-2xl relative max-h-[92vh] overflow-y-auto text-left">
            <button
              type="button"
              onClick={() => setShowEventModal(false)}
              className="absolute top-5 right-5 text-zinc-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>

            <h3 className="text-lg font-black text-white border-b border-zinc-800 pb-3 mb-5">
              {editingEvent ? `Edit Event: ${editingEvent.title}` : "Create New Event & Assign Members"}
            </h3>

            <form onSubmit={handleSaveEvent} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Event Title *
                  </label>
                  <input
                    type="text"
                    required
                    value={formTitle}
                    onChange={(e) => setFormTitle(e.target.value)}
                    placeholder="e.g. Winter Blanket Distribution Drive"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Category
                  </label>
                  <select
                    value={formCategory}
                    onChange={(e) => setFormCategory(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none"
                  >
                    {EVENT_CATEGORIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Start Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={formStartDate}
                    onChange={(e) => {
                      const val = e.target.value;
                      setFormStartDate(val);
                      if (/^\d{4}-\d{2}-\d{2}$/.test(val) && (!formEndDate || formEndDate < val)) {
                        setFormEndDate(val);
                      }
                    }}
                    onClick={(e) => {
                      try {
                        (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                      } catch {}
                    }}
                    style={{ colorScheme: "dark" }}
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white cursor-pointer [color-scheme:dark] focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    End Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={formEndDate}
                    onChange={(e) => setFormEndDate(e.target.value)}
                    onClick={(e) => {
                      try {
                        (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                      } catch {}
                    }}
                    style={{ colorScheme: "dark" }}
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white cursor-pointer [color-scheme:dark] focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                  {formStartDate && formEndDate && (
                    <p className="text-[10px] text-[#52c47c] font-semibold mt-1">
                      {enumerateEventDates(formStartDate, formEndDate).length > 0
                        ? `${enumerateEventDates(formStartDate, formEndDate).length} Day(s) Event`
                        : "End Date must be on or after Start Date"}
                    </p>
                  )}
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Status
                  </label>
                  <select
                    value={formStatus}
                    onChange={(e) => setFormStatus(e.target.value as EventStatus)}
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none"
                  >
                    <option value="Upcoming">Upcoming</option>
                    <option value="Ongoing">Ongoing</option>
                    <option value="Completed">Completed</option>
                    <option value="Cancelled">Cancelled</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
                <div className="sm:col-span-1">
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Location / Venue
                  </label>
                  <input
                    type="text"
                    value={formLocation}
                    onChange={(e) => setFormLocation(e.target.value)}
                    placeholder="e.g. Gamma 2, Greater Noida"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Start Time
                  </label>
                  <input
                    type="text"
                    value={formStartTime}
                    onChange={(e) => setFormStartTime(e.target.value)}
                    placeholder="10:00 AM"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    End Time
                  </label>
                  <input
                    type="text"
                    value={formEndTime}
                    onChange={(e) => setFormEndTime(e.target.value)}
                    placeholder="04:00 PM"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Description
                </label>
                <textarea
                  rows={2}
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                  placeholder="Event objective and plan..."
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none"
                />
              </div>

              {/* Assign Members: Founders/Co-Founders + Volunteers + Custom */}
              <div className="p-4 rounded-2xl bg-zinc-950 border border-zinc-800 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[11px] font-black uppercase tracking-wider text-[#F3A61E]">
                    Assign Volunteers, Founder &amp; Co-Founders ({formMembers.length} Selected)
                  </span>
                  <input
                    type="text"
                    value={memberPickerSearch}
                    onChange={(e) => setMemberPickerSearch(e.target.value)}
                    placeholder="Filter volunteers / directors..."
                    className="px-3 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-[11px] text-white focus:outline-none"
                  />
                </div>

                {/* Leadership / Directors */}
                {directors.length > 0 && (
                  <div>
                    <p className="text-[10px] font-bold text-zinc-400 uppercase mb-1.5">
                      Founder / Co-Founder / Leadership
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {directors
                        .filter((d) =>
                          (d.name || "").toLowerCase().includes(memberPickerSearch.toLowerCase())
                        )
                        .map((d) => {
                          const key = `dir-${d.id}`;
                          const checked = formMembers.some((m) => m.member_key === key);
                          return (
                            <button
                              key={key}
                              type="button"
                              onClick={() =>
                                toggleMemberInForm({
                                  member_key: key,
                                  name: d.name,
                                  role: d.role || "Founder / Director",
                                  avatar: d.image || "",
                                })
                              }
                              className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-all ${
                                checked
                                  ? "bg-[#F3A61E] text-black border-[#F3A61E]"
                                  : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                              }`}
                            >
                              {checked ? "✓ " : "+ "}
                              {d.name} ({d.role || "Director"})
                            </button>
                          );
                        })}
                    </div>
                  </div>
                )}

                {/* Registered Volunteers */}
                <div>
                  <p className="text-[10px] font-bold text-zinc-400 uppercase mb-1.5">
                    Registered Volunteers
                  </p>
                  <div className="max-h-36 overflow-y-auto flex flex-wrap gap-1.5">
                    {volunteers
                      .filter((v) =>
                        (v.name || "").toLowerCase().includes(memberPickerSearch.toLowerCase()) ||
                        (v.city || "").toLowerCase().includes(memberPickerSearch.toLowerCase())
                      )
                      .map((v) => {
                        const key = `vol-${v.id}`;
                        const checked = formMembers.some((m) => m.member_key === key);
                        return (
                          <button
                            key={key}
                            type="button"
                            onClick={() =>
                              toggleMemberInForm({
                                member_key: key,
                                name: v.name,
                                role: "Volunteer",
                                email: v.email,
                                phone: v.phone,
                                avatar: v.profile_photo || "",
                                volunteer_id: v.id,
                              })
                            }
                            className={`px-3 py-1.5 rounded-xl text-[11px] font-bold border cursor-pointer transition-all ${
                              checked
                                ? "bg-[#1E4D2B] text-white border-[#52c47c]"
                                : "bg-zinc-900 text-zinc-300 border-zinc-800 hover:border-zinc-700"
                            }`}
                          >
                            {checked ? "✓ " : "+ "}
                            {v.name}
                          </button>
                        );
                      })}
                  </div>
                </div>

                {/* Add Custom Member directly */}
                <div className="pt-2 border-t border-zinc-800 grid grid-cols-1 sm:grid-cols-4 gap-2">
                  <input
                    type="text"
                    value={customMemberName}
                    onChange={(e) => setCustomMemberName(e.target.value)}
                    placeholder="Other Member Name..."
                    className="px-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none"
                  />
                  <select
                    value={customMemberRole}
                    onChange={(e) => setCustomMemberRole(e.target.value)}
                    className="px-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none"
                  >
                    <option value="Founder">Founder</option>
                    <option value="Co-Founder">Co-Founder</option>
                    <option value="Director">Director</option>
                    <option value="Coordinator">Coordinator</option>
                    <option value="Volunteer">Volunteer</option>
                  </select>
                  <input
                    type="text"
                    value={customMemberPhone}
                    onChange={(e) => setCustomMemberPhone(e.target.value)}
                    placeholder="Phone (optional)"
                    className="px-2.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-lg text-white focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={handleAddCustomMemberToForm}
                    className="px-3 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-white font-bold rounded-lg cursor-pointer"
                  >
                    + Add Member
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowEventModal(false)}
                  className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingEvent}
                  className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-50 text-white font-black rounded-xl cursor-pointer shadow"
                >
                  {savingEvent ? "Saving..." : editingEvent ? "Save Changes" : "Create Event"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
