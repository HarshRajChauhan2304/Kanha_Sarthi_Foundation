"use client";
import React, { useState, useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';
import { motion, AnimatePresence } from 'framer-motion';
import { isSessionExpired, clearAllSessions, createSession, verifyServerSession } from "@/lib/session";
import { compressImage } from '@/lib/compress-image';
import BirthdayWishModal from "@/components/BirthdayWishModal";
import VolunteerIdCard, { VolunteerIdCardData } from "@/components/VolunteerIdCard";
import { exportVolunteerIdCardPDF } from "@/lib/report-export";
import {
  NGO_PERMISSION_OPTIONS,
  NgoPermission,
  memberHasPermission,
} from "@/lib/ngo-roles";
import {
  FoundationEvent,
  LeaveRequestRecord,
  formatEventDate,
} from "@/lib/events-attendance";

interface Volunteer {
  id: number;
  name: string;
  email: string;
  phone: string;
  city: string;
  motivation: string;
  skills: string[];
  status: string;
  created_at: string;
  role?: string;
  ngo_role?: string;
  ngo_role_color?: string;
  permissions?: NgoPermission[];
  profile_photo?: string;
  gender?: string;
  dob?: string;
  terms_accepted?: boolean;
  aadhar_number?: string;
  aadhar_upload_url?: string;
  internship_duration?: string;
  certificate_url?: string;
  certificate_issue_date?: string;
  internship_start_date?: string;
  internship_end_date?: string;
  certificate_text?: string;
  certificate_signature_name?: string;
  certificate_signature_title?: string;
  certificate_seal_text?: string;
  certificate_signature_image_url?: string;
  certificate_seal_image_url?: string;
  id_card?: VolunteerIdCardData;
}

const AVAILABLE_SKILLS = [
  "Food Distribution & Relief Work",
  "Children Education & Mentoring",
  "Animal Welfare & Rescue support",
  "Tree Plantation & Nature Drives",
  "Social Media & Graphic Design"
];

export default function VolunteerProfilePage() {
  const router = useRouter();
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [volunteer, setVolunteer] = useState<Volunteer | null>(null);
  const [dismissedApprovedBanner, setDismissedApprovedBanner] = useState(false);
  const [showBirthdayModal, setShowBirthdayModal] = useState(false);
  const [isBirthdayToday, setIsBirthdayToday] = useState(false);

  const computeEndDate = (startDateStr: string, durationStr: string) => {
    if (!startDateStr) return "";
    let start = new Date(startDateStr);
    if (isNaN(start.getTime())) return "";

    const durationLower = (durationStr || '1 Month').toLowerCase();
    const matchNum = durationLower.match(/\d+/);
    const num = matchNum ? parseInt(matchNum[0], 10) : 1;

    const end = new Date(start);
    if (durationLower.includes('day')) {
      end.setDate(end.getDate() + num);
    } else if (durationLower.includes('year')) {
      end.setFullYear(end.getFullYear() + num);
    } else if (durationLower.includes('week')) {
      end.setDate(end.getDate() + num * 7);
    } else {
      end.setMonth(end.getMonth() + num);
    }

    const yyyy = end.getFullYear();
    const mm = String(end.getMonth() + 1).padStart(2, '0');
    const dd = String(end.getDate()).padStart(2, '0');
    return `${yyyy}-${mm}-${dd}`;
  };

  // Login inputs
  const [emailInput, setEmailInput] = useState("");
  const [phoneInput, setPhoneInput] = useState("");
  const [passwordInput, setPasswordInput] = useState("");
  const [loginError, setLoginError] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Edit Mode state
  const [isEditing, setIsEditing] = useState(false);
  const [formName, setFormName] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formCity, setFormCity] = useState("");
  const [formMotivation, setFormMotivation] = useState("");
  const [formSkills, setFormSkills] = useState<string[]>([]);
  const [formGender, setFormGender] = useState("");
  const [formDob, setFormDob] = useState("");
  const [formProfilePhoto, setFormProfilePhoto] = useState("");
  const [isFormPhotoUploading, setIsFormPhotoUploading] = useState(false);
  const [formAadharNumber, setFormAadharNumber] = useState("");
  const [formAadharUploadUrl, setFormAadharUploadUrl] = useState("");
  const [isFormAadharUploading, setIsFormAadharUploading] = useState(false);
  const [isCertModalOpen, setIsCertModalOpen] = useState(false);
  const [isIdCardModalOpen, setIsIdCardModalOpen] = useState(false);
  const [isDownloadingIdCard, setIsDownloadingIdCard] = useState(false);
  const [certScale, setCertScale] = useState(1);
  const certContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isCertModalOpen) return;
    const handleResize = () => {
      if (certContainerRef.current) {
        const parentWidth = certContainerRef.current.parentElement?.clientWidth || 360;
        const availableWidth = parentWidth - 32;
        const newScale = Math.min(1, availableWidth / 800);
        setCertScale(newScale);
      }
    };
    const timeoutId = setTimeout(handleResize, 100);
    window.addEventListener('resize', handleResize);
    return () => {
      clearTimeout(timeoutId);
      window.removeEventListener('resize', handleResize);
    };
  }, [isCertModalOpen, volunteer]);

  const [showCertCelebration, setShowCertCelebration] = useState(false);
  const [starRecord, setStarRecord] = useState<any | null>(null);
  const [isStarCertModalOpen, setIsStarCertModalOpen] = useState(false);
  const [showStarCelebration, setShowStarCelebration] = useState(false);
  const [editSuccessMsg, setEditSuccessMsg] = useState("");
  const [editErrorMsg, setEditErrorMsg] = useState("");
  const [isSaving, setIsSaving] = useState(false);

  // Task schedules state
  const [tasks, setTasks] = useState<any[]>([]);
  const [tasksLoading, setTasksLoading] = useState(false);

  // Volunteer donation history state
  const [volunteerDonations, setVolunteerDonations] = useState<any[]>([]);
  const [donationsLoading, setDonationsLoading] = useState(false);

  // Task Completion Modal states
  const [isCompletionModalOpen, setIsCompletionModalOpen] = useState(false);
  const [completingTask, setCompletingTask] = useState<any | null>(null);
  const [moneyReceived, setMoneyReceived] = useState("");
  const [moneySpent, setMoneySpent] = useState("");
  const [proofMediaList, setProofMediaList] = useState<string[]>([]);
  const [isProofUploading, setIsProofUploading] = useState(false);
  const [volunteerFeedback, setVolunteerFeedback] = useState("");
  const [completionError, setCompletionError] = useState("");
  const [isSubmittingCompletion, setIsSubmittingCompletion] = useState(false);

  // View Submission Modal states
  const [isViewProofModalOpen, setIsViewProofModalOpen] = useState(false);
  const [viewingTaskProof, setViewingTaskProof] = useState<any | null>(null);

  // Events & Leave Requests for Member End
  const [assignedEvents, setAssignedEvents] = useState<FoundationEvent[]>([]);
  const [allEventsList, setAllEventsList] = useState<FoundationEvent[]>([]);
  const [myLeaveRequests, setMyLeaveRequests] = useState<LeaveRequestRecord[]>([]);
  const [leaveEventId, setLeaveEventId] = useState("");
  const [leaveStartDate, setLeaveStartDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveEndDate, setLeaveEndDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [leaveType, setLeaveType] = useState("Personal / Family");
  const [leaveReason, setLeaveReason] = useState("");
  const [submittingLeave, setSubmittingLeave] = useState(false);
  const [leaveFeedbackMsg, setLeaveFeedbackMsg] = useState("");
  const [monthlySchedules, setMonthlySchedules] = useState<any[]>([]);
  const [markingMonthlyNotifiedId, setMarkingMonthlyNotifiedId] = useState<string | null>(null);

  const fetchMonthlySchedules = async () => {
    try {
      const res = await fetch('/api/monthly-schedules', { cache: 'no-store', credentials: 'include' });
      if (res.ok) {
        const data = await res.json();
        if (data.success && Array.isArray(data.schedules)) {
          setMonthlySchedules(data.schedules);
        }
      }
    } catch (e) {
      console.error("Error loading assigned monthly schedules:", e);
    }
  };

  const handleMarkMonthlyReminderNotified = async (sched: any) => {
    setMarkingMonthlyNotifiedId(sched.id);
    try {
      const res = await fetch('/api/monthly-schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          action: 'mark_notified',
          id: sched.id,
          donation_id: sched.donation_id,
          donor_name: sched.donor_name,
          donor_email: sched.donor_email,
          donor_phone: sched.donor_phone,
          amount: sched.amount,
          cause: sched.cause,
          start_date: sched.start_date,
          renewal_day: sched.renewal_day,
        }),
      });
      if (res.ok) {
        await fetchMonthlySchedules();
      }
    } catch {}
    finally {
      setMarkingMonthlyNotifiedId(null);
    }
  };

  const fetchTasks = async (volId: number, email?: string) => {
    try {
      setTasksLoading(true);
      const res = await fetch(
        `/api/volunteer/tasks?volunteer_id=${volId}&email=${encodeURIComponent(email || '')}`,
        { cache: 'no-store', credentials: 'include' }
      );
      const data = await res.json();
      if (data.success && Array.isArray(data.tasks)) {
        setTasks(data.tasks);
      }
    } catch (e) {
      console.error("Error loading volunteer tasks:", e);
    } finally {
      setTasksLoading(false);
    }
  };

  const fetchVolunteerDonations = async (email: string, phone: string, name: string) => {
    try {
      setDonationsLoading(true);
      const res = await fetch(`/api/donations/by-user?email=${encodeURIComponent(email || '')}&phone=${encodeURIComponent(phone || '')}&name=${encodeURIComponent(name || '')}`, { cache: 'no-store' });
      if (res.ok && res.headers.get("content-type")?.includes("application/json")) {
        const data = await res.json();
        if (data.success && Array.isArray(data.donations)) {
          setVolunteerDonations(data.donations);
        }
      }
    } catch (e) {
      console.error("Error loading volunteer donation history:", e);
    } finally {
      setDonationsLoading(false);
    }
  };

  const handleUpdateTaskStatus = async (taskId: number, newStatus: string) => {
    try {
      const res = await fetch('/api/volunteer/tasks', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({ id: taskId, status: newStatus })
      });
      const data = await res.json();
      if (data.success && volunteer) {
        if (data.task) {
          setTasks((prev) => prev.map((t) => (String(t.id) === String(taskId) ? { ...t, ...data.task } : t)));
        }
        fetchTasks(volunteer.id, volunteer.email);
      }
    } catch (e) {
      console.error("Error updating task status:", e);
    }
  };

  const openCompletionModal = (task: any) => {
    setCompletingTask(task);
    setMoneyReceived(task.assigned_money?.toString() || "0");
    setMoneySpent("");
    setProofMediaList([]);
    setVolunteerFeedback("");
    setCompletionError("");
    setIsCompletionModalOpen(true);
  };

  const handleCompletionSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setCompletionError("");

    if (!moneyReceived || !moneySpent || proofMediaList.length === 0 || !volunteerFeedback.trim()) {
      setCompletionError("Please fill in all required fields and upload at least one media proof.");
      return;
    }

    setIsSubmittingCompletion(true);
    try {
      const res = await fetch('/api/volunteer/tasks', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        cache: 'no-store',
        body: JSON.stringify({
          id: completingTask.id,
          status: "Completed",
          money_received: parseFloat(moneyReceived) || 0,
          money_spent: parseFloat(moneySpent) || 0,
          proof_media: proofMediaList.join(","),
          feedback: volunteerFeedback
        })
      });
      const data = await res.json();
      if (data.success) {
        setIsCompletionModalOpen(false);
        if (volunteer) fetchTasks(volunteer.id, volunteer.email);
      } else {
        setCompletionError(data.error || "Failed to save completion proof.");
      }
    } catch (err) {
      setCompletionError("Error submitting task completion proof.");
    } finally {
      setIsSubmittingCompletion(false);
    }
  };

  const fetchEventsAndLeaves = async (vol: Volunteer) => {
    try {
      const [evRes, leaveRes] = await Promise.all([
        fetch("/api/events", { cache: "no-store" }),
        fetch("/api/leave", { cache: "no-store" }),
      ]);
      if (evRes.ok) {
        const evData: FoundationEvent[] = await evRes.json();
        if (Array.isArray(evData)) {
          setAllEventsList(evData);
          const volEmail = String(vol.email || "").toLowerCase().trim();
          const mine = evData.filter((ev) =>
            (ev.assigned_members || []).some(
              (m) =>
                m.member_key === `vol-${vol.id}` ||
                Number(m.volunteer_id) === Number(vol.id) ||
                (volEmail && String(m.email || "").toLowerCase().trim() === volEmail)
            )
          );
          setAssignedEvents(mine);
        }
      }
      if (leaveRes.ok) {
        const lData = await leaveRes.json();
        if (Array.isArray(lData)) {
          setMyLeaveRequests(lData);
        }
      }
    } catch (e) {
      console.error("Error loading events/leaves:", e);
    }
  };

  const handleSubmitProfileLeave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!volunteer || !leaveStartDate || !leaveReason.trim()) return;
    setSubmittingLeave(true);
    setLeaveFeedbackMsg("");
    try {
      const evMatch = leaveEventId
        ? allEventsList.find((ev) => String(ev.id) === String(leaveEventId))
        : null;
      const res = await fetch("/api/leave", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          event_id: evMatch ? evMatch.id : null,
          event_title: evMatch ? evMatch.title : "General Leave",
          member_role: volunteer.role || volunteer.id_card?.role || "Volunteer",
          member_name: volunteer.name,
          member_phone: volunteer.phone,
          start_date: leaveStartDate,
          end_date: leaveEndDate || leaveStartDate,
          leave_type: leaveType,
          reason: leaveReason.trim(),
        }),
      });
      const json = await res.json();
      if (res.ok && json.success) {
        setLeaveReason("");
        setLeaveFeedbackMsg("✅ Leave request sent to Admin for approval!");
        await fetchEventsAndLeaves(volunteer);
      } else {
        setLeaveFeedbackMsg(json.error || "Failed submitting leave request.");
      }
    } catch {
      setLeaveFeedbackMsg("Error submitting leave request.");
    } finally {
      setSubmittingLeave(false);
    }
  };

  const handleCancelProfileLeave = async (id: number) => {
    if (!volunteer) return;
    try {
      const res = await fetch(`/api/leave?id=${id}`, { method: "DELETE" });
      if (res.ok) {
        await fetchEventsAndLeaves(volunteer);
      }
    } catch {}
  };

  // Verify login session strictly via server HttpOnly cookie on mount
  useEffect(() => {
    if (isSessionExpired()) {
      clearAllSessions();
      window.location.href = "/signin?expired=1";
      return;
    }
    let active = true;
    verifyServerSession()
      .then((session) => {
        if (!active) return;
        if (session.authenticated && session.role === "volunteer" && session.user) {
          const vol = session.user;
          setVolunteer(vol);
          setIsLoggedIn(true);
          try {
            if (localStorage.getItem(`dismissed_approved_wa_${vol.id}`) === "true") {
              setDismissedApprovedBanner(true);
            }
          } catch {}
          fetchTasks(vol.id, vol.email);
          fetchVolunteerDonations(vol.email, vol.phone, vol.name);
          fetchEventsAndLeaves(vol);
          fetchMonthlySchedules();
        } else {
          setIsLoggedIn(false);
          setVolunteer(null);
        }
      })
      .finally(() => {
        if (active) setCheckingAuth(false);
      });
    return () => {
      active = false;
    };
  }, []);

  // Check DOB for Birthday Popup Modal
  useEffect(() => {
    if (volunteer && volunteer.dob) {
      const today = new Date();
      const todayMMDD = `${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;

      let dobMMDD = "";
      if (volunteer.dob.includes("-")) {
        const parts = volunteer.dob.split("-");
        if (parts.length === 3) {
          if (parts[0].length === 4) dobMMDD = `${parts[1].padStart(2, '0')}-${parts[2].padStart(2, '0')}`;
          else if (parts[2].length === 4) dobMMDD = `${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
        }
      }

      if (dobMMDD === todayMMDD) {
        setIsBirthdayToday(true);
        setShowBirthdayModal(true);
        // Call cron API with volunteer details to sync and notify
        fetch('/api/cron/birthday', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: volunteer.name,
            email: volunteer.email,
            phone: volunteer.phone,
            dob: volunteer.dob,
            type: 'Volunteer'
          })
        }).catch(() => { });
      }
    }
  }, [volunteer]);

  // Check if a certificate is available and show the celebration popup
  useEffect(() => {
    if (volunteer && volunteer.certificate_url) {
      const hasDismissed = localStorage.getItem(`dismissed_cert_${volunteer.id}`);
      if (!hasDismissed) {
        setShowCertCelebration(true);
      }
    } else {
      setShowCertCelebration(false);
    }
  }, [volunteer]);

  // Query weekly star API and set star status/records
  useEffect(() => {
    if (volunteer) {
      fetch('/api/volunteer/star')
        .then(res => res.json())
        .then(data => {
          if (data.success && Array.isArray(data.stars)) {
            const matchedStar = data.stars.find((s: any) => s && String(s.volunteer_id) === String(volunteer.id));
            if (matchedStar) {
              setStarRecord(matchedStar);
              const weekKey = `dismissed_star_${volunteer.id}_${matchedStar.week_label.replace(/\s+/g, '_')}`;
              const hasDismissed = localStorage.getItem(weekKey);
              if (!hasDismissed) {
                setShowStarCelebration(true);
              }
            }
          }
        })
        .catch(err => console.error("Error checking weekly star volunteer status:", err));
    } else {
      setStarRecord(null);
      setShowStarCelebration(false);
    }
  }, [volunteer]);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError("");
    setIsSubmitting(true);

    try {
      const res = await fetch('/api/volunteer/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ email: emailInput, phone: phoneInput, password: passwordInput })
      });
      const data = await res.json();
      if (data.success) {
        createSession("volunteer", data.volunteer);
        window.dispatchEvent(new Event("user_avatar_update"));
        setVolunteer(data.volunteer);
        setIsLoggedIn(true);
        fetchTasks(data.volunteer.id, data.volunteer.email);
        fetchMonthlySchedules();
      } else {
        setLoginError(data.error || "Failed to access profile.");
      }
    } catch (err: any) {
      console.error("Login portal error:", err);
      setLoginError("An error occurred. Please try again.");
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleLogout = () => {
    clearAllSessions();
    window.location.href = "/signin";
  };

  const startEditing = () => {
    if (!volunteer) return;
    setFormName(volunteer.name);
    setFormEmail(volunteer.email);
    setFormPhone(volunteer.phone || "");
    setFormPassword("");
    setFormCity(volunteer.city);
    setFormMotivation(volunteer.motivation || "");
    setFormSkills(volunteer.skills || []);
    setFormGender(volunteer.gender || "");
    setFormDob(volunteer.dob || "");
    setFormProfilePhoto(volunteer.profile_photo || "");
    setFormAadharNumber(volunteer.aadhar_number || "");
    setFormAadharUploadUrl(volunteer.aadhar_upload_url || "");
    setIsEditing(true);
    setEditSuccessMsg("");
    setEditErrorMsg("");
  };

  const handleEditSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setEditErrorMsg("");
    setEditSuccessMsg("");
    setIsSaving(true);

    if (!volunteer) return;

    try {
      const res = await fetch('/api/volunteer', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: volunteer.id,
          name: formName,
          email: formEmail,
          phone: formPhone || volunteer.phone,
          city: formCity,
          motivation: formMotivation,
          skills: formSkills,
          status: volunteer.status,
          profile_photo: formProfilePhoto,
          gender: formGender,
          dob: formDob,
          ...(formPassword && formPassword.trim() ? { password: formPassword.trim() } : {}),
          aadhar_number: formAadharNumber,
          aadhar_upload_url: formAadharUploadUrl
        })
      });
      const data = await res.json();
      if (data.success) {
        const updatedVol = data.application;
        createSession("volunteer", updatedVol);
        window.dispatchEvent(new Event("user_avatar_update"));
        setVolunteer(updatedVol);
        setEditSuccessMsg("Profile updated successfully!");
        setTimeout(() => {
          setIsEditing(false);
          setEditSuccessMsg("");
        }, 1500);
      } else {
        setEditErrorMsg(data.error || "Failed to update profile.");
      }
    } catch (err) {
      console.error("Update error:", err);
      setEditErrorMsg("Error updating profile. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <div className={`bg-zinc-950 text-white min-h-screen px-4 flex flex-col items-center justify-center font-sans relative overflow-hidden ${isLoggedIn ? "pt-28 pb-12" : "py-24"}`}>

      {/* Birthday Celebration Wish Modal */}
      <BirthdayWishModal
        isOpen={showBirthdayModal}
        onClose={() => setShowBirthdayModal(false)}
        userName={volunteer?.name || 'Volunteer'}
        phone={volunteer?.phone}
        userType="volunteer"
      />

      {/* Decorative Floating Glassmorphic Blobs */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none z-0">
        <div className="absolute top-[15%] left-[5%] w-[380px] h-[380px] rounded-full bg-[#1E4D2B]/15 blur-[90px] animate-pulse duration-[8000ms]" />
        <div className="absolute bottom-[15%] right-[5%] w-[420px] h-[420px] rounded-full bg-[#F3A61E]/5 blur-[120px] animate-pulse duration-[10000ms]" />
      </div>

      {/* Session Check Gate (prevents Volunteer Login form from flashing for logged-in volunteers) */}
      {checkingAuth ? (
        <div className="w-full max-w-md py-24 flex flex-col items-center justify-center text-center gap-3 relative z-10">
          <div className="h-10 w-10 rounded-full border-4 border-[#1E4D2B] border-t-[#52c47c] animate-spin" />
          <p className="text-xs font-bold uppercase tracking-widest text-zinc-400">
            Loading Volunteer Dashboard...
          </p>
        </div>
      ) : !isLoggedIn ? (
        <motion.div
          initial={{ opacity: 0, y: 15, scale: 0.98 }}
          animate={{ opacity: 1, y: 0, scale: 1 }}
          className="w-full max-w-md bg-zinc-900/60 backdrop-blur-xl border border-zinc-800/80 p-8 sm:p-10 rounded-[2.5rem] shadow-[0_0_50px_-12px_rgba(30,77,43,0.25)] relative z-10"
        >
          <div className="text-center mb-8">
            <div className="relative inline-block mb-4 px-6 py-2 bg-zinc-950/40 rounded-2xl border border-zinc-800/40">
              <img
                src="/kanha_logo_round.png"
                alt="Kanha Sarthi Foundation Logo"
                className="h-20 w-auto mx-auto object-contain relative z-10"
              />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black bg-gradient-to-r from-white via-zinc-200 to-zinc-400 bg-clip-text text-transparent">
              Volunteer Login
            </h1>
            <p className="text-xs text-zinc-400 mt-2 leading-relaxed max-w-xs mx-auto">
              Welcome back! Provide your registered details to access your verified volunteer profile dashboard.
            </p>
          </div>

          <form onSubmit={handleLoginSubmit} className="space-y-5 text-left">
            <div>
              <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-2 ml-1">Registered Email</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z" />
                  </svg>
                </span>
                <input
                  type="email"
                  name="email"
                  autoComplete="email"
                  required
                  value={emailInput}
                  onChange={(e) => setEmailInput(e.target.value)}
                  placeholder="name@domain.com"
                  className="w-full pl-12 pr-4 py-3.5 bg-zinc-950/80 border border-zinc-800 rounded-2xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-all placeholder-zinc-600 shadow-inner"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest mb-2 ml-1">Registered Phone</label>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M3 5a2 2 0 012-2h3.28a1 1 0 01.94.725l.548 2.2a1 1 0 01-.321.988l-1.305.98a10.582 10.582 0 004.872 4.872l.98-1.305a1 1 0 01.988-.321l2.2.548a1 1 0 01.725.94V19a2 2 0 01-2 2h-1C9.716 21 3 14.284 3 6V5z" />
                  </svg>
                </span>
                <input
                  type="tel"
                  name="phone"
                  autoComplete="tel"
                  required
                  value={phoneInput}
                  onChange={(e) => setPhoneInput(e.target.value)}
                  placeholder="e.g. +91 9876543210"
                  className="w-full pl-12 pr-4 py-3.5 bg-zinc-950/80 border border-zinc-800 rounded-2xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-all placeholder-zinc-600 shadow-inner"
                />
              </div>
            </div>

            <div>
              <div className="flex items-center justify-between mb-2 ml-1">
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-widest">Password</label>
                <a
                  href="/signin?mode=forgot"
                  className="text-[10px] font-bold text-[#52c47c] hover:underline"
                >
                  Forgot Password?
                </a>
              </div>
              <div className="relative">
                <span className="absolute left-4 top-1/2 -translate-y-1/2 text-zinc-500">
                  <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                  </svg>
                </span>
                <input
                  type="password"
                  name="password"
                  autoComplete="current-password"
                  required
                  value={passwordInput}
                  onChange={(e) => setPasswordInput(e.target.value)}
                  placeholder="••••••••"
                  className="w-full pl-12 pr-4 py-3.5 bg-zinc-950/80 border border-zinc-800 rounded-2xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 focus:border-emerald-500 transition-all placeholder-zinc-600 shadow-inner"
                />
              </div>
            </div>

            {loginError && (
              <p className="text-xs text-red-400 font-semibold bg-red-950/20 p-3.5 rounded-2xl border border-red-900/35 leading-relaxed flex items-start gap-2">
                <span className="text-sm mt-0.5">⚠️</span>
                <span>{loginError}</span>
              </p>
            )}

            <button
              type="submit"
              disabled={isSubmitting}
              className="w-full py-4 mt-6 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-widest rounded-2xl transition-all duration-300 disabled:opacity-50 cursor-pointer shadow-lg shadow-emerald-950/40 border border-emerald-800/40 hover:scale-[1.01] active:scale-[0.99] flex justify-center items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <div className="h-4 w-4 border-2 border-t-transparent border-white rounded-full animate-spin" />
                  Accessing Dashboard...
                </>
              ) : (
                "Secure Access Portal"
              )}
            </button>
          </form>

        </motion.div>
      ) : (

        /* Dashboard Interface */
        <motion.div
          initial={{ opacity: 0, scale: 0.98 }}
          animate={{ opacity: 1, scale: 1 }}
          className="w-full max-w-2xl bg-zinc-900/60 backdrop-blur-md border border-zinc-800 p-8 sm:p-10 rounded-[2.5rem] shadow-2xl text-left"
        >
          {/* 🎂 Birthday Celebration In-Page Banner */}
          {isBirthdayToday && (
            <div className="mb-6 p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-orange-500/15 to-rose-500/20 border-2 border-amber-500/50 text-white relative overflow-hidden shadow-lg">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 rounded-xl bg-gradient-to-br from-amber-400 to-rose-500 flex items-center justify-center text-2xl shrink-0 shadow-md">
                    🎂
                  </div>
                  <div>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 block">
                      🎉 Special Birthday Greetings!
                    </span>
                    <h3 className="text-sm sm:text-base font-black text-white">
                      Happy Birthday, {volunteer?.name || 'Volunteer'}! 🎈
                    </h3>
                    <p className="text-xs text-zinc-300 mt-0.5 leading-snug">
                      Thank you for your tireless dedication as a volunteer. Celebrate today with extra joy and purpose!
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 shrink-0 w-full sm:w-auto">
                  <a
                    href="/donate?cause=birthday"
                    className="flex-1 sm:flex-none px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 text-white font-black text-xs uppercase tracking-wider shadow-md hover:scale-105 active:scale-95 transition-all text-center"
                  >
                    🎁 Donate Today
                  </a>
                  <a
                    href={`https://api.whatsapp.com/send?phone=${volunteer?.phone ? volunteer.phone.replace(/[^0-9]/g, '') : '9182587765159'}&text=${encodeURIComponent(`🎉 Happy Birthday ${volunteer?.name || 'Volunteer'}! 🎂 Thank you for serving communities with Kanha Sarthi Foundation. Have a blessed birthday!`)}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-3 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs shadow-md transition-all flex items-center gap-1 shrink-0"
                    title="WhatsApp Wish"
                  >
                    <span>📲 WhatsApp</span>
                  </a>
                </div>
              </div>
            </div>
          )}
          {/* Header row */}
          <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 border-b border-zinc-800/80 pb-6 mb-8">
            <div className="flex items-center gap-4">
              <img
                src={volunteer?.profile_photo || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80"}
                alt="Volunteer Profile Photo"
                className="h-16 w-16 rounded-full object-cover border-2 border-zinc-800 shadow-md"
              />
              <div>
                <h1 className="text-xl sm:text-2xl font-black text-white">{volunteer?.name || "Volunteer Dashboard"}</h1>
                <div className="flex flex-wrap items-center gap-2 mt-1.5">
                  <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider bg-blue-950/70 border border-blue-500/40 text-blue-300">
                    <span className="h-1.5 w-1.5 rounded-full bg-blue-400 animate-pulse" />
                    ROLE: VOLUNTEER
                  </span>
                  <p className="text-xs text-zinc-400">Verified Member ❤️</p>
                </div>
              </div>
            </div>
            <button
              onClick={handleLogout}
              className="px-4 py-2 border border-zinc-800 text-zinc-400 hover:text-white text-xs font-black uppercase tracking-wider rounded-full cursor-pointer transition-colors"
            >
              Logout
            </button>
          </div>

          {volunteer?.status === "Approved" && !dismissedApprovedBanner && (
            <div className="mb-6 p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <p className="text-xs font-black text-[#52c47c] uppercase tracking-wider">
                  ✅ Volunteer Application Approved
                </p>
                <p className="text-xs text-zinc-300 mt-0.5">
                  Onboarding &amp; task coordination ke liye Official WhatsApp (+91 8287765159) par message karein.
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <a
                  href={`https://wa.me/918287765159?text=${encodeURIComponent(`Namaste Kanha Sarthi Foundation! 🙏\n\nMera Volunteer Application approve ho gaya hai.\nName: ${volunteer?.name || ''}\nPhone: ${volunteer?.phone || ''}\nCity: ${volunteer?.city || ''}\n\nPlease share further onboarding details.`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-4 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black rounded-xl shadow transition-all text-center"
                >
                  💬 Message on WhatsApp
                </a>
                <button
                  type="button"
                  onClick={() => {
                    setDismissedApprovedBanner(true);
                    try {
                      if (volunteer?.id) localStorage.setItem(`dismissed_approved_wa_${volunteer.id}`, "true");
                    } catch {}
                  }}
                  className="px-2.5 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-400 hover:text-white text-xs font-bold cursor-pointer border border-zinc-800"
                  title="Dismiss"
                >
                  ✕
                </button>
              </div>
            </div>
          )}

          {/* 🔔 Same-Date Monthly Donation WhatsApp Reminder Notifications (Assigned by Admin + Own Due) */}
          {(() => {
            const assignedDueToday = monthlySchedules.filter(
              (s) => s.is_assigned_task && s.is_due_today && !s.notified_today
            );
            const ownDueToday = monthlySchedules.filter(
              (s) => s.is_own_subscription && s.is_due_today
            );
            if (assignedDueToday.length === 0 && ownDueToday.length === 0) return null;
            return (
              <div className="mb-6 space-y-3">
                {assignedDueToday.map((s) => (
                  <div
                    key={`due-${s.id}`}
                    className="p-4 sm:p-5 rounded-2xl bg-gradient-to-r from-amber-500/20 via-emerald-950/40 to-zinc-900 border-2 border-[#F3A61E]/70 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-lg"
                  >
                    <div>
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#F3A61E] text-black text-[10px] font-black uppercase tracking-wider mb-1">
                        🔔 Monthly Donation WhatsApp Task Due Today ({s.renewal_day_label})
                      </span>
                      <h3 className="text-sm font-black text-white">
                        Notify {s.donor_name} on WhatsApp for {s.amount} Monthly Donation
                      </h3>
                      <p className="text-xs text-zinc-300 mt-0.5">
                        Admin assigned you to message <strong>{s.donor_name}</strong> ({s.donor_phone || s.donor_email}) today ({s.next_due_date}) for <strong>{s.cause}</strong>.
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <a
                        href={s.waLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        onClick={() => handleMarkMonthlyReminderNotified(s)}
                        className="px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black rounded-xl shadow flex items-center gap-1.5"
                      >
                        <span>📲 Notify User on WhatsApp</span>
                      </a>
                      <button
                        type="button"
                        disabled={markingMonthlyNotifiedId === s.id}
                        onClick={() => handleMarkMonthlyReminderNotified(s)}
                        className="px-3 py-2.5 rounded-xl bg-zinc-900 hover:bg-zinc-800 text-zinc-200 text-xs font-bold border border-zinc-700 cursor-pointer"
                      >
                        {markingMonthlyNotifiedId === s.id ? "..." : "✓ Mark Notified"}
                      </button>
                    </div>
                  </div>
                ))}

                {ownDueToday.map((s) => (
                  <div
                    key={`own-${s.id}`}
                    className="p-4 rounded-2xl bg-emerald-950/40 border border-emerald-500/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div>
                      <span className="text-[10px] font-black uppercase tracking-wider text-[#52c47c]">
                        🌸 Your Monthly Donation Date Today ({s.renewal_day_label})
                      </span>
                      <p className="text-xs font-bold text-white mt-0.5">
                        Your monthly contribution of {s.amount} ({s.cause}) is scheduled for renewal today ({s.next_due_date}).
                      </p>
                    </div>
                    <a
                      href={`/donate-monthly?amount=${String(s.amount || "200").replace(/[^0-9]/g, "")}`}
                      className="px-4 py-2 rounded-xl bg-[#1E4D2B] text-white text-xs font-black shrink-0 text-center"
                    >
                      Renew Monthly Gift ↗
                    </a>
                  </div>
                ))}
              </div>
            );
          })()}

          <AnimatePresence mode="wait">
            {!isEditing ? (

              /* View Mode card */
              <motion.div
                key="view"
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                className="space-y-6"
              >
                {/* Status card block */}
                <div className="bg-[#1E4D2B]/10 border border-emerald-900/30 p-5 rounded-2xl flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-bold text-white">Verification Status</h2>
                    <p className="text-xs text-zinc-400 mt-0.5">Your profile is active and verified by admin.</p>
                  </div>
                  <span className="px-3.5 py-1.5 bg-emerald-950/40 text-emerald-450 border border-emerald-900/40 rounded-xl text-xs font-black uppercase tracking-wide">
                    Approved ✅
                  </span>
                </div>

                {/* Certificate banner card */}
                {volunteer?.certificate_url && (
                  <div className="bg-amber-500/10 border border-amber-500/30 p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                        🎓 Internship Completion Certificate
                      </h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Congratulations! Your certificate has been issued on {volunteer.certificate_issue_date || "N/A"}.
                      </p>
                    </div>
                    <button
                      onClick={() => setIsCertModalOpen(true)}
                      className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-black font-black uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-md text-center transition-all"
                    >
                      View & Download
                    </button>
                  </div>
                )}

                {/* Star Volunteer Certificate banner card */}
                {starRecord && (
                  <div className="bg-amber-550/10 border border-[#F3A61E]/30 p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                        🌟 Star Volunteer Certificate
                      </h2>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        Congratulations! You have been selected as the Star Volunteer for the {starRecord.week_label}.
                      </p>
                    </div>
                    <button
                      onClick={() => setIsStarCertModalOpen(true)}
                      className="px-4 py-2 bg-[#F3A61E] hover:bg-[#d68f12] text-black font-black uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-md text-center transition-all"
                    >
                      View & Print Star Cert
                    </button>
                  </div>
                )}

                {/* Admin-Issued Volunteer Identity Card Banner */}
                {volunteer?.id_card?.issued && (
                  <div className="bg-emerald-950/30 border border-[#52c47c]/35 p-5 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <h2 className="text-sm font-bold text-white flex items-center gap-1.5">
                        🆔 Official Volunteer Identity Card
                      </h2>
                      <p className="text-xs text-zinc-300 mt-0.5">
                        ID: <span className="font-mono font-bold text-[#52c47c]">{volunteer.id_card.card_id}</span> • Role: {volunteer.id_card.role}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsIdCardModalOpen(true)}
                      className="px-4 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white font-black uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-md text-center transition-all border border-[#52c47c]/30"
                    >
                      View & Download ID Card
                    </button>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Assigned NGO Role / Designation</label>
                    <p className="text-sm font-extrabold text-[#F3A61E] mt-1 flex items-center gap-1.5">
                      <span>🛡️</span> {volunteer?.ngo_role || volunteer?.id_card?.role || volunteer?.role || "Volunteer"}
                    </p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Full Name</label>
                    <p className="text-sm font-extrabold text-white mt-1">{volunteer?.name}</p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Gender</label>
                    <p className="text-sm font-extrabold text-white mt-1">{volunteer?.gender || "Not Specified"}</p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Date of Birth (DOB)</label>
                    <p className="text-sm font-extrabold text-white mt-1">{volunteer?.dob || "Not Specified"}</p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Email Address</label>
                    <p className="text-sm font-extrabold text-white mt-1">{volunteer?.email}</p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Phone (WhatsApp)</label>
                    <p className="text-sm font-extrabold text-white mt-1">{volunteer?.phone}</p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Aadhaar Card Number</label>
                    <p className="text-sm font-extrabold text-white mt-1">{volunteer?.aadhar_number || "Not Logged"}</p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Aadhaar Card File</label>
                    {volunteer?.aadhar_upload_url ? (
                      <a
                        href={volunteer.aadhar_upload_url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-xs text-emerald-450 hover:underline font-bold block mt-1"
                      >
                        View Document ↗
                      </a>
                    ) : (
                      <p className="text-sm font-extrabold text-zinc-500 mt-1">No Document</p>
                    )}
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">City / Location</label>
                    <p className="text-sm font-extrabold text-white mt-1">{volunteer?.city}</p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Internship Duration</label>
                    <p className="text-sm font-extrabold text-[#F3A61E] mt-1">{volunteer?.internship_duration || "1 Month"}</p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Internship Start Date</label>
                    <p className="text-sm font-extrabold text-white mt-1">
                      {volunteer?.internship_start_date || (volunteer?.created_at ? volunteer.created_at.split('T')[0] : (volunteer?.status === 'Approved' ? new Date().toISOString().split('T')[0] : "Approval Pending"))}
                    </p>
                  </div>
                  <div>
                    <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Internship Completion Date</label>
                    <p className="text-sm font-extrabold text-emerald-400 mt-1">
                      {volunteer?.internship_end_date || computeEndDate(volunteer?.internship_start_date || (volunteer?.created_at ? volunteer.created_at.split('T')[0] : (volunteer?.status === 'Approved' ? new Date().toISOString().split('T')[0] : "")), volunteer?.internship_duration || "1 Month") || (volunteer?.status === 'Approved' ? "Active" : "Approval Pending")}
                    </p>
                  </div>
                </div>

                {/* Role-Based Portal Access & Functionality Modules */}
                <div className="bg-zinc-950/60 border border-zinc-800 rounded-2xl p-5 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-xs font-black uppercase tracking-wider text-[#F3A61E]">
                        🔓 Your Role Access &amp; Modules ({volunteer?.ngo_role || volunteer?.id_card?.role || "Volunteer"})
                      </h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Features unlocked by your Admin-assigned NGO role.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                    <a
                      href="/attendance"
                      className="p-3 rounded-xl bg-emerald-950/35 border border-emerald-500/30 hover:border-[#52c47c] transition-all flex items-center justify-between"
                    >
                      <div>
                        <span className="text-xs font-black text-white block">📋 Event Attendance &amp; Leave</span>
                        <span className="text-[10px] text-zinc-400">Mark daily attendance &amp; request leave</span>
                      </div>
                      <span className="text-[#52c47c] text-xs font-black">↗</span>
                    </a>

                    {memberHasPermission(volunteer, "manage_beneficiaries") && (
                      <>
                        <a
                          href="/admin/beneficiaries"
                          className="p-3 rounded-xl bg-zinc-900/70 border border-zinc-800 hover:border-[#52c47c] transition-all flex items-center justify-between"
                        >
                          <div>
                            <span className="text-xs font-black text-white block">
                              🤝 Beneficiaries {memberHasPermission(volunteer, "verify_beneficiaries") ? "& Verify" : "Registry"}
                            </span>
                            <span className="text-[10px] text-zinc-400">
                              {memberHasPermission(volunteer, "verify_beneficiaries")
                                ? "Add, view & verify beneficiaries"
                                : "Register & view beneficiaries"}
                            </span>
                          </div>
                          <span className="text-[#52c47c] text-xs font-black">↗</span>
                        </a>

                        <a
                          href="/attendance?tab=study"
                          className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/35 hover:border-blue-400 transition-all flex items-center justify-between"
                        >
                          <div>
                            <span className="text-xs font-black text-blue-300 block">
                              📚 Study Kit Class Attendance
                            </span>
                            <span className="text-[10px] text-zinc-300">
                              Mark Online &amp; Offline student attendance
                            </span>
                          </div>
                          <span className="text-blue-300 text-xs font-black">↗</span>
                        </a>
                      </>
                    )}

                    {(memberHasPermission(volunteer, "manage_events") ||
                      memberHasPermission(volunteer, "verify_attendance")) && (
                      <a
                        href="/admin/events"
                        className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/35 hover:border-[#F3A61E] transition-all flex items-center justify-between"
                      >
                        <div>
                          <span className="text-xs font-black text-[#F3A61E] block">
                            📅 Manage Events &amp; Verify Attendance
                          </span>
                          <span className="text-[10px] text-zinc-300">Create events, approve leave &amp; PDF reports</span>
                        </div>
                        <span className="text-[#F3A61E] text-xs font-black">↗</span>
                      </a>
                    )}

                    {memberHasPermission(volunteer, "manage_id_cards") && (
                      <a
                        href="/admin/id-card"
                        className="p-3 rounded-xl bg-blue-500/10 border border-blue-500/35 hover:border-blue-400 transition-all flex items-center justify-between"
                      >
                        <div>
                          <span className="text-xs font-black text-blue-300 block">🆔 ID Card Studio</span>
                          <span className="text-[10px] text-zinc-300">Generate &amp; issue CR80 ID cards</span>
                        </div>
                        <span className="text-blue-300 text-xs font-black">↗</span>
                      </a>
                    )}

                    {memberHasPermission(volunteer, "view_donations") && (
                      <a
                        href="/admin/donations"
                        className="p-3 rounded-xl bg-purple-500/10 border border-purple-500/35 hover:border-purple-400 transition-all flex items-center justify-between"
                      >
                        <div>
                          <span className="text-xs font-black text-purple-300 block">💰 Donations Ledger</span>
                          <span className="text-[10px] text-zinc-300">View donations &amp; donor reports</span>
                        </div>
                        <span className="text-purple-300 text-xs font-black">↗</span>
                      </a>
                    )}
                  </div>

                  {Array.isArray(volunteer?.permissions) && volunteer.permissions.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-2 border-t border-zinc-800/70">
                      {volunteer.permissions.map((p) => {
                        const meta = NGO_PERMISSION_OPTIONS.find((o) => o.key === p);
                        return (
                          <span
                            key={p}
                            className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[10px] font-bold text-zinc-300"
                          >
                            ✓ {meta?.label || p}
                          </span>
                        );
                      })}
                    </div>
                  )}
                </div>

                {/* Areas of Interest */}
                <div>
                  <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Areas of Interest / Skills</label>
                  <div className="flex flex-wrap gap-2 mt-2">
                    {volunteer?.skills && volunteer.skills.length > 0 ? (
                      volunteer.skills.map((skill, idx) => (
                        <span key={idx} className="px-3 py-1 bg-emerald-950/20 text-[#52c47c] border border-emerald-900/35 rounded-lg text-xs font-bold">
                          {skill}
                        </span>
                      ))
                    ) : (
                      <p className="text-xs text-zinc-500">No skills selected.</p>
                    )}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-bold text-zinc-400 uppercase tracking-widest block">Motivation Statement</label>
                  <p className="text-sm text-zinc-300 mt-2 bg-zinc-950/40 p-4 rounded-xl border border-zinc-800 leading-relaxed italic">
                    "{volunteer?.motivation || 'N/A'}"
                  </p>
                </div>

                {/* Assigned Monthly Donor WhatsApp Reminders */}
                {monthlySchedules.some((s) => s.is_assigned_task) && (
                  <div className="border-t border-zinc-800/80 pt-6 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-sm font-black uppercase tracking-wider text-[#F3A61E] flex items-center gap-2">
                        <span>🔁</span> Assigned Monthly Donor WhatsApp Reminders
                      </h3>
                      <span className="text-[11px] text-zinc-400">
                        You are notified on each donor&apos;s monthly date
                      </span>
                    </div>
                    <div className="space-y-2.5">
                      {monthlySchedules
                        .filter((s) => s.is_assigned_task)
                        .map((s) => (
                          <div
                            key={s.id}
                            className={`p-4 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                              s.is_due_today
                                ? "bg-emerald-950/30 border-emerald-500/45"
                                : "bg-zinc-950/60 border-zinc-800"
                            }`}
                          >
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-bold text-white">{s.donor_name}</span>
                                <span className="px-2 py-0.5 rounded bg-[#F3A61E]/20 text-[#F3A61E] text-[10px] font-black">
                                  {s.amount}/mo
                                </span>
                                <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[10px] font-black">
                                  Every {s.renewal_day_label}
                                </span>
                                {s.is_due_today ? (
                                  <span className="px-2 py-0.5 rounded bg-emerald-500 text-black text-[10px] font-black">
                                    🔔 DUE TODAY
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px] font-bold">
                                    Next: {s.next_due_date} ({s.days_until_due}d)
                                  </span>
                                )}
                                {s.notified_today && (
                                  <span className="px-2 py-0.5 rounded bg-emerald-950/60 text-[#52c47c] text-[10px] font-black">
                                    ✓ Notified Today
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-zinc-400 mt-1">
                                {s.cause} • 📞 {s.donor_phone || s.donor_email || "No contact"} • Start: {s.start_date}
                              </p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                              <a
                                href={s.waLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                onClick={() => handleMarkMonthlyReminderNotified(s)}
                                className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black"
                              >
                                📲 WhatsApp Donor
                              </a>
                              {!s.notified_today && (
                                <button
                                  type="button"
                                  disabled={markingMonthlyNotifiedId === s.id}
                                  onClick={() => handleMarkMonthlyReminderNotified(s)}
                                  className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-[11px] font-bold cursor-pointer"
                                >
                                  {markingMonthlyNotifiedId === s.id ? "..." : "✓ Mark Done"}
                                </button>
                              )}
                            </div>
                          </div>
                        ))}
                    </div>
                  </div>
                )}

                {/* Tasks List */}
                <div className="border-t border-zinc-800/80 pt-6 space-y-4">
                  <h3 className="text-sm font-black uppercase tracking-wider text-emerald-400 flex items-center gap-2">
                    <svg className="h-4 w-4 text-[#F3A61E]" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M9 5H7a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2V7a2 2 0 00-2-2h-2M9 5a2 2 0 002 2h2a2 2 0 002-2M9 5a2 2 0 012-2h2a2 2 0 012 2m-6 9l2 2 4-4" />
                    </svg>
                    My Assigned Tasks & Schedules
                  </h3>

                  {tasksLoading ? (
                    <div className="flex items-center gap-2 py-4 text-xs text-zinc-500">
                      <div className="animate-spin rounded-full h-4 w-4 border-2 border-t-transparent border-emerald-500" />
                      Loading assigned tasks...
                    </div>
                  ) : tasks.length === 0 ? (
                    <p className="text-xs text-zinc-500 bg-zinc-950/40 p-4 rounded-xl border border-zinc-800 italic">
                      No tasks assigned yet. You will be notified here once admin delegates an assignment to you!
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {tasks.map(task => (
                        <div key={task.id} className="bg-zinc-950/50 border border-zinc-800/80 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <h4 className="text-sm font-bold text-white">{task.task_title}</h4>
                              <span className={`px-2 py-0.5 rounded text-[8px] font-black uppercase border ${task.status === "Completed"
                                ? 'bg-emerald-950/30 text-emerald-400 border-emerald-900/35'
                                : task.status === "Processing"
                                  ? 'bg-blue-950/30 text-blue-400 border-blue-900/35'
                                  : task.status === "Started"
                                    ? 'bg-indigo-950/30 text-indigo-400 border-indigo-900/35'
                                    : 'bg-amber-950/30 text-amber-400 border-amber-900/35'
                                }`}>
                                {task.status}
                              </span>
                              {task.status === "Completed" && (
                                <span
                                  className={`px-2 py-0.5 rounded text-[8px] font-black uppercase border ${
                                    task.admin_verified
                                      ? 'bg-emerald-950/50 text-[#52c47c] border-emerald-500/40'
                                      : 'bg-amber-950/40 text-amber-300 border-amber-500/40'
                                  }`}
                                >
                                  {task.admin_verified ? 'Admin Verified ✅' : '⏳ Verification Pending'}
                                </span>
                              )}
                            </div>
                            {task.task_description && (
                              <p className="text-xs text-zinc-400 mt-1.5 max-w-md leading-relaxed">{task.task_description}</p>
                            )}
                            <div className="flex flex-wrap gap-4 mt-2.5 text-[10px] text-zinc-500 font-bold">
                              <span>📅 Date: {task.task_date}</span>
                              <span>⏰ Time: {task.task_time}</span>
                              <span className="text-[#F3A61E]">💰 Budget: ₹{task.assigned_money || 0}</span>
                            </div>
                          </div>
                          <div className="flex items-center gap-2 self-start sm:self-center">
                            {task.status === "Pending" && (
                              <button
                                onClick={() => handleUpdateTaskStatus(task.id, "Started")}
                                className="px-3.5 py-1.5 bg-indigo-650 hover:bg-indigo-750 text-white text-[10px] font-black uppercase tracking-wider rounded-xl cursor-pointer transition-all border border-indigo-800/40 whitespace-nowrap"
                              >
                                Start Task
                              </button>
                            )}
                            {task.status === "Started" && (
                              <button
                                onClick={() => handleUpdateTaskStatus(task.id, "Processing")}
                                className="px-3.5 py-1.5 bg-blue-650 hover:bg-blue-750 text-white text-[10px] font-black uppercase tracking-wider rounded-xl cursor-pointer transition-all border border-blue-800/40 whitespace-nowrap"
                              >
                                Move to Processing
                              </button>
                            )}
                            {task.status === "Processing" && (
                              <button
                                onClick={() => openCompletionModal(task)}
                                className="px-3.5 py-1.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-[10px] font-black uppercase tracking-wider rounded-xl cursor-pointer transition-all border border-emerald-800/40 whitespace-nowrap"
                              >
                                Complete Task
                              </button>
                            )}
                            {task.status === "Completed" && (
                              <button
                                onClick={() => {
                                  setViewingTaskProof(task);
                                  setIsViewProofModalOpen(true);
                                }}
                                className="px-3.5 py-1.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-[10px] font-black uppercase tracking-wider rounded-xl cursor-pointer transition-all border border-zinc-700 whitespace-nowrap"
                              >
                                View Submission Proof
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* My Assigned Events & Leave Request Section */}
                <div className="border-t border-zinc-800/80 pt-6 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-black uppercase tracking-wider text-[#52c47c] flex items-center gap-2">
                        📅 My Event Attendance &amp; Leave Request
                      </h3>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        View assigned events, mark event-wise daily attendance, or request leave from Admin.
                      </p>
                    </div>
                    <a
                      href="/attendance"
                      className="px-4 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-[11px] font-black uppercase rounded-xl shadow border border-[#52c47c]/30"
                    >
                      📋 Open Event Attendance Portal ↗
                    </a>
                  </div>

                  {assignedEvents.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {assignedEvents.map((ev) => (
                        <a
                          key={ev.id}
                          href="/attendance"
                          className="px-3 py-2 rounded-xl bg-emerald-950/35 border border-emerald-500/30 text-xs hover:border-[#52c47c] transition-colors"
                        >
                          <span className="font-black text-white block">{ev.title}</span>
                          <span className="text-[10px] text-zinc-400">
                            {formatEventDate(ev.start_date)}
                            {ev.end_date && ev.end_date !== ev.start_date
                              ? ` → ${formatEventDate(ev.end_date)}`
                              : ""}
                          </span>
                        </a>
                      ))}
                    </div>
                  )}

                  {/* Quick Leave Request Form */}
                  <form
                    onSubmit={handleSubmitProfileLeave}
                    className="p-4 rounded-2xl bg-zinc-950/60 border border-zinc-800 space-y-3 text-xs"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="text-[11px] font-black uppercase tracking-wider text-[#F3A61E]">
                        📝 Apply for Leave
                      </span>
                      {leaveFeedbackMsg && (
                        <span className="text-[11px] font-bold text-[#52c47c]">
                          {leaveFeedbackMsg}
                        </span>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                      <select
                        value={leaveEventId}
                        onChange={(e) => setLeaveEventId(e.target.value)}
                        className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white"
                      >
                        <option value="">General Leave (All Events)</option>
                        {allEventsList.map((ev) => (
                          <option key={ev.id} value={String(ev.id)}>
                            {ev.title}
                          </option>
                        ))}
                      </select>
                      <select
                        value={leaveType}
                        onChange={(e) => setLeaveType(e.target.value)}
                        className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white"
                      >
                        <option value="Personal / Family">Personal / Family</option>
                        <option value="Sick / Medical Leave">Sick / Medical Leave</option>
                        <option value="Academic / Exam">Academic / Exam</option>
                        <option value="Emergency">Emergency</option>
                        <option value="Other">Other</option>
                      </select>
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
                        className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white cursor-pointer [color-scheme:dark]"
                      />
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
                        className="px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white cursor-pointer [color-scheme:dark]"
                      />
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <input
                        type="text"
                        required
                        value={leaveReason}
                        onChange={(e) => setLeaveReason(e.target.value)}
                        placeholder="Write leave reason *..."
                        className="flex-1 px-3 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-white"
                      />
                      <button
                        type="submit"
                        disabled={submittingLeave}
                        className="px-4 py-2 bg-[#F3A61E] hover:bg-[#d68f12] disabled:opacity-50 text-black font-black uppercase rounded-xl cursor-pointer shrink-0"
                      >
                        {submittingLeave ? "Sending..." : "Request Leave"}
                      </button>
                    </div>
                  </form>

                  {myLeaveRequests.length > 0 && (
                    <div className="space-y-2 max-h-48 overflow-y-auto">
                      {myLeaveRequests.map((lr) => (
                        <div
                          key={lr.id}
                          className="p-3 rounded-xl bg-zinc-950/60 border border-zinc-800 flex flex-wrap items-center justify-between gap-2 text-xs"
                        >
                          <div>
                            <div className="flex flex-wrap items-center gap-2">
                              <span className="font-bold text-white">{lr.event_title || "General Leave"}</span>
                              <span
                                className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                  lr.status === "Approved"
                                    ? "bg-emerald-500/20 text-emerald-300"
                                    : lr.status === "Rejected"
                                    ? "bg-red-500/20 text-red-300"
                                    : "bg-amber-500/20 text-amber-300"
                                }`}
                              >
                                {lr.status}
                              </span>
                            </div>
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              {formatEventDate(lr.start_date)}
                              {lr.end_date !== lr.start_date ? ` → ${formatEventDate(lr.end_date)}` : ""}
                              {" • "}
                              {lr.reason}
                            </p>
                          </div>
                          {lr.status === "Pending" && (
                            <button
                              type="button"
                              onClick={() => handleCancelProfileLeave(lr.id)}
                              className="px-2.5 py-1 rounded-lg bg-zinc-900 text-red-300 border border-zinc-800 text-[10px] font-bold cursor-pointer"
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Volunteer Personal Donation History */}
                <div className="border-t border-zinc-800/80 pt-6 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-black uppercase tracking-wider text-[#F3A61E] flex items-center gap-2">
                      <svg className="h-4 w-4 text-emerald-400" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M12 8c-1.657 0-3 .895-3 2s1.343 2 3 2 3 .895 3 2-1.343 2-3 2m0-8c1.11 0 2.08.402 2.599 1M12 8V7m0 1v8m0 0v1m0-1c-1.11 0-2.08-.402-2.599-1M21 12a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      My Personal Donation History
                    </h3>
                    <span className="px-2.5 py-0.5 bg-amber-950/30 text-amber-400 border border-amber-900/40 rounded-full text-[10px] font-black">
                      {volunteerDonations.length} Contributions
                    </span>
                  </div>

                  {donationsLoading ? (
                    <div className="flex items-center gap-2 py-4 text-xs text-zinc-500">
                      <div className="animate-spin rounded-full h-4 w-4 border-2 border-t-transparent border-amber-500" />
                      Loading donation history...
                    </div>
                  ) : volunteerDonations.length === 0 ? (
                    <p className="text-xs text-zinc-500 bg-zinc-950/40 p-4 rounded-xl border border-zinc-800 italic">
                      No personal contributions logged under {volunteer?.email}. Whenever you make a donation, your transaction history will automatically show here!
                    </p>
                  ) : (
                    <div className="space-y-3 max-h-[350px] overflow-y-auto pr-1">
                      {volunteerDonations.map((d: any, idx: number) => (
                        <div key={d.id || idx} className="bg-zinc-950/50 border border-zinc-800/80 p-4 rounded-2xl flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                          <div>
                            <h4 className="text-xs font-extrabold text-white">{d.donation_for || "General Cause Support"}</h4>
                            <p className="text-[10px] text-zinc-400 mt-1 flex items-center gap-2">
                              <span>📅 {d.transaction_date || (d.created_at ? new Date(d.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' }) : "Recent")}</span>
                              {d.receipt_id && <span>• Ref: {d.receipt_id}</span>}
                            </p>
                          </div>
                          <div className="text-left sm:text-right flex sm:flex-col justify-between items-center sm:items-end">
                            <span className="text-sm font-black text-[#F3A61E]">{d.amount || "₹0"}</span>
                            <span
                              className={`px-2 py-0.5 rounded text-[8px] font-black uppercase border ${
                                d.payment_status === 'PENDING_VERIFICATION'
                                  ? 'bg-amber-950/40 text-amber-300 border-amber-500/40'
                                  : 'bg-emerald-950/40 text-emerald-400 border-emerald-900/40'
                              }`}
                            >
                              {d.payment_status === 'PENDING_VERIFICATION'
                                ? '⏳ Verification Pending'
                                : d.payment_status === 'SUCCESS'
                                ? 'Verified ✅'
                                : d.payment_status || 'Completed'}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-6 border-t border-zinc-800/80 mt-6 flex justify-end">
                  <button
                    onClick={startEditing}
                    className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-full transition-all cursor-pointer shadow-lg border border-emerald-800/40"
                  >
                    Edit Profile Info
                  </button>
                </div>
              </motion.div>
            ) : (

              /* Edit Mode form */
              <motion.form
                key="edit"
                onSubmit={handleEditSubmit}
                initial={{ opacity: 0, y: 5 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -5 }}
                className="space-y-4"
              >
                {/* Profile Photo edit */}
                <div className="flex flex-col items-center justify-center mb-4">
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Change Profile Photo</label>
                  <div className="relative group h-24 w-24 rounded-full overflow-hidden border border-zinc-800 bg-zinc-950 flex flex-col items-center justify-center cursor-pointer">
                    {formProfilePhoto ? (
                      <img src={formProfilePhoto} alt="Form Profile" className="h-full w-full object-cover" />
                    ) : (
                      <span className="text-[10px] text-zinc-500 font-bold uppercase">No Image</span>
                    )}
                    <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-[10px] text-white font-black uppercase">
                      {isFormPhotoUploading ? "Uploading..." : "Upload"}
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setIsFormPhotoUploading(true);
                        try {
                          const fileToUpload = await compressImage(file);
                          const formData = new FormData();
                          formData.append("file", fileToUpload);
                          const res = await fetch('/api/upload', { method: 'POST', body: formData });
                          const data = await res.json();
                          if (data.success) setFormProfilePhoto(data.url);
                        } catch (err) {
                          console.error("Form photo upload failed:", err);
                        } finally {
                          setIsFormPhotoUploading(false);
                        }
                      }}
                      className="absolute inset-0 opacity-0 cursor-pointer"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Full Name</label>
                    <input
                      type="text"
                      required
                      value={formName}
                      onChange={(e) => setFormName(e.target.value)}
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Email Address</label>
                    <input
                      type="email"
                      required
                      value={formEmail}
                      onChange={(e) => setFormEmail(e.target.value)}
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Phone Number (WhatsApp) *</label>
                    <input
                      type="tel"
                      required
                      value={formPhone}
                      onChange={(e) => setFormPhone(e.target.value)}
                      placeholder="+91 9876543210"
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">City / Location</label>
                    <input
                      type="text"
                      required
                      value={formCity}
                      onChange={(e) => setFormCity(e.target.value)}
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>

                {/* DOB & Gender */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Date of Birth (DOB) *</label>
                    <input
                      type="date"
                      required
                      value={formDob}
                      onChange={(e) => setFormDob(e.target.value)}
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none [color-scheme:dark]"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Gender *</label>
                    <select
                      required
                      value={formGender}
                      onChange={(e) => setFormGender(e.target.value)}
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none text-zinc-300"
                    >
                      <option value="" disabled>Select Gender</option>
                      <option value="Male">Male</option>
                      <option value="Female">Female</option>
                      <option value="Other">Other</option>
                    </select>
                  </div>
                </div>

                {/* Change Password */}
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">New Password (Optional)</label>
                  <input
                    type="password"
                    value={formPassword}
                    onChange={(e) => setFormPassword(e.target.value)}
                    placeholder="Leave blank to keep existing password"
                    className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                  />
                </div>

                {/* Aadhaar Card Number and Upload */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Aadhaar Card Number *</label>
                    <input
                      type="text"
                      required
                      value={formAadharNumber}
                      onChange={(e) => setFormAadharNumber(e.target.value)}
                      placeholder="12-digit number"
                      maxLength={12}
                      className="w-full px-4 py-2.5 bg-zinc-955 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Upload Aadhaar Card *</label>
                    <div className="relative border border-zinc-800 rounded-xl p-2.5 bg-zinc-950 flex items-center justify-between cursor-pointer hover:border-emerald-500 transition-colors">
                      <div className="text-xs text-zinc-500 truncate max-w-[180px]">
                        {isFormAadharUploading ? "Uploading..." : formAadharUploadUrl ? "✓ Aadhaar ready" : "Choose file..."}
                      </div>
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setIsFormAadharUploading(true);
                          try {
                            const fileToUpload = await compressImage(file);
                            const formData = new FormData();
                            formData.append("file", fileToUpload);
                            const res = await fetch('/api/upload', { method: 'POST', body: formData });
                            const data = await res.json();
                            if (data.success) setFormAadharUploadUrl(data.url);
                          } catch (err) {
                            console.error("Aadhaar photo upload failed:", err);
                          } finally {
                            setIsFormAadharUploading(false);
                          }
                        }}
                        className="absolute inset-0 opacity-0 cursor-pointer w-full h-full"
                      />
                    </div>
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Areas of Interest / Skills</label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-zinc-950/40 p-4 rounded-xl border border-zinc-800/80">
                    {AVAILABLE_SKILLS.map((skill) => {
                      const isChecked = formSkills.includes(skill);
                      return (
                        <label key={skill} className="flex items-center gap-2.5 text-xs text-zinc-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              if (isChecked) {
                                setFormSkills(formSkills.filter(s => s !== skill));
                              } else {
                                setFormSkills([...formSkills, skill]);
                              }
                            }}
                            className="rounded border-zinc-800 text-emerald-500 focus:ring-0 focus:ring-offset-0 cursor-pointer h-4 w-4 bg-zinc-900"
                          />
                          {skill}
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Motivation Statement</label>
                  <textarea
                    value={formMotivation}
                    onChange={(e) => setFormMotivation(e.target.value)}
                    className="w-full h-24 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                  />
                </div>

                {/* Alerts inside profile form */}
                {editSuccessMsg && (
                  <p className="text-xs text-emerald-450 font-medium bg-emerald-950/20 p-2.5 rounded-lg border border-emerald-900/35">
                    {editSuccessMsg}
                  </p>
                )}
                {editErrorMsg && (
                  <p className="text-xs text-red-400 font-medium bg-red-950/20 p-2.5 rounded-lg border border-red-900/35">
                    {editErrorMsg}
                  </p>
                )}

                {/* Submit action buttons */}
                <div className="flex justify-end gap-3 pt-6 border-t border-zinc-800/80 mt-6">
                  <button
                    type="button"
                    onClick={() => setIsEditing(false)}
                    className="px-5 py-2 rounded-full border border-zinc-800 text-xs font-bold text-zinc-450 hover:text-white transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSaving}
                    className="px-7 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-full transition-all cursor-pointer disabled:opacity-50"
                  >
                    {isSaving ? "Saving..." : "Save Changes"}
                  </button>
                </div>

              </motion.form>
            )}
          </AnimatePresence>

        </motion.div>
      )}

      {/* Task Completion Form Modal */}
      <AnimatePresence>
        {isCompletionModalOpen && completingTask && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-zinc-900 border border-zinc-850 p-8 rounded-[2.5rem] shadow-2xl relative text-left z-50"
            >
              <h2 className="text-xl font-black text-white mb-2">Complete Task Submission</h2>
              <p className="text-xs text-zinc-400 mb-6 font-medium">Provide the execution financial records, proof media, and your feedback for: <strong className="text-[#F3A61E]">{completingTask.task_title}</strong></p>

              <form onSubmit={handleCompletionSubmit} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2 ml-1">Money Received (₹)</label>
                    <input
                      type="number"
                      required
                      value={moneyReceived}
                      onChange={(e) => setMoneyReceived(e.target.value)}
                      className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-bold"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2 ml-1">Money Spent (₹)</label>
                    <input
                      type="number"
                      required
                      value={moneySpent}
                      onChange={(e) => setMoneySpent(e.target.value)}
                      placeholder="e.g. 450"
                      className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-bold"
                    />
                  </div>
                </div>

                {/* Proof Media File Upload (Multiple Support) */}
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2 ml-1">Upload Proof Media (Photos, Receipts, or Videos)</label>
                  <div className="flex flex-col gap-3">
                    <div className="relative border-2 border-dashed border-zinc-800 rounded-2xl h-24 flex flex-col items-center justify-center bg-zinc-950/50 hover:border-emerald-500 transition-colors cursor-pointer overflow-hidden">
                      <div className="text-center p-3 text-zinc-550">
                        {isProofUploading ? (
                          <div className="animate-spin rounded-full h-5 w-5 border-2 border-t-transparent border-emerald-500 mx-auto" />
                        ) : (
                          <>
                            <svg className="h-6 w-6 mx-auto mb-1 text-zinc-700" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                              <path strokeLinecap="round" strokeLinejoin="round" d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z" />
                            </svg>
                            <span className="text-[10px] font-black uppercase tracking-wider block">Select Media (Multiple Files)</span>
                          </>
                        )}
                      </div>
                      <input
                        type="file"
                        multiple
                        accept="image/*,video/*"
                        disabled={isProofUploading}
                        onChange={async (e) => {
                          const files = e.target.files;
                          if (!files || files.length === 0) return;
                          setIsProofUploading(true);
                          setCompletionError("");
                          try {
                            const uploadPromises = Array.from(files).map(async (file) => {
                              const formData = new FormData();
                              formData.append("file", file);
                              const res = await fetch('/api/upload', { method: 'POST', body: formData });
                              const data = await res.json();
                              return data.success ? data.url : null;
                            });
                            const urls = await Promise.all(uploadPromises);
                            const successfulUrls = urls.filter((url): url is string => url !== null);
                            if (successfulUrls.length > 0) {
                              setProofMediaList(prev => [...prev, ...successfulUrls]);
                            }
                          } catch (err) {
                            setCompletionError("Error uploading one or more files.");
                          } finally {
                            setIsProofUploading(false);
                          }
                        }}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                    </div>

                    {/* Previews with Delete button */}
                    {proofMediaList.length > 0 && (
                      <div className="space-y-2">
                        <div className="flex items-center justify-between text-[10px] text-zinc-400 font-bold px-1">
                          <span>Uploaded Files ({proofMediaList.length})</span>
                          <span className="text-emerald-400 font-extrabold">Ready for submission</span>
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-4 gap-2 bg-zinc-950 p-2.5 rounded-xl border border-zinc-800">
                          {proofMediaList.map((url, pIdx) => {
                            const isVid = url.endsWith(".mp4") || url.endsWith(".mov") || url.endsWith(".webm") || url.includes("video");
                            return (
                              <div key={pIdx} className="relative aspect-video rounded-lg overflow-hidden border border-zinc-800 group shadow-inner">
                                {isVid ? (
                                  <div className="w-full h-full bg-zinc-900 relative">
                                    <video src={url} className="object-cover w-full h-full" />
                                    <span className="absolute bottom-1 right-1 bg-black/80 text-[7px] text-emerald-400 px-1 py-0.2 rounded font-extrabold uppercase">
                                      VIDEO
                                    </span>
                                  </div>
                                ) : (
                                  <div className="w-full h-full relative">
                                    <img src={url} alt="proof thumbnail preview" className="object-cover w-full h-full" />
                                    <span className="absolute bottom-1 right-1 bg-black/80 text-[7px] text-zinc-300 px-1 py-0.2 rounded font-extrabold uppercase">
                                      PIC
                                    </span>
                                  </div>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    setProofMediaList(prev => prev.filter((_, idx) => idx !== pIdx));
                                  }}
                                  className="absolute inset-0 bg-red-600/90 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-[10px] font-black uppercase cursor-pointer"
                                >
                                  Remove 🗑️
                                </button>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2 ml-1">Volunteer Feedback / Comments</label>
                  <textarea
                    required
                    value={volunteerFeedback}
                    onChange={(e) => setVolunteerFeedback(e.target.value)}
                    placeholder="Share how the execution went on the ground..."
                    className="w-full h-24 px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                  />
                </div>

                {completionError && (
                  <p className="text-xs font-semibold text-red-400 bg-red-950/20 p-3 rounded-xl border border-red-900/35">
                    {completionError}
                  </p>
                )}

                <div className="flex justify-end gap-3 pt-4 border-t border-zinc-850 mt-6">
                  <button
                    type="button"
                    onClick={() => setIsCompletionModalOpen(false)}
                    className="px-5 py-2.5 bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 rounded-full text-xs font-black uppercase tracking-wider text-zinc-400 hover:text-white transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingCompletion}
                    className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-full transition-all cursor-pointer border border-emerald-800/40"
                  >
                    {isSubmittingCompletion ? "Submitting..." : "Submit Task Proof"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* View Submission Proof Modal */}
      <AnimatePresence>
        {isViewProofModalOpen && viewingTaskProof && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="w-full max-w-lg bg-zinc-900 border border-zinc-850 p-8 rounded-[2.5rem] shadow-2xl relative text-left z-50"
            >
              <h2 className="text-xl font-black text-white mb-2">Submission Details</h2>
              <p className="text-xs text-zinc-400 mb-6 font-medium">Completed task records and proof details for: <strong className="text-[#F3A61E]">{viewingTaskProof.task_title}</strong></p>

              <div className="space-y-4">
                <div
                  className={`px-4 py-2.5 rounded-xl border text-xs font-black uppercase tracking-wider flex items-center justify-between ${
                    viewingTaskProof.admin_verified
                      ? 'bg-emerald-950/40 border-emerald-500/40 text-[#52c47c]'
                      : 'bg-amber-950/40 border-amber-500/40 text-amber-300'
                  }`}
                >
                  <span>Admin Verification</span>
                  <span>
                    {viewingTaskProof.admin_verified ? '✅ Approved & Verified' : '⏳ Verification Pending'}
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4 bg-zinc-955/60 p-4 rounded-2xl border border-zinc-800/80">
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Money Received</label>
                    <p className="text-base font-extrabold text-[#F3A61E] mt-1">₹{viewingTaskProof.money_received || 0}</p>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Money Spent</label>
                    <p className="text-base font-extrabold text-[#F3A61E] mt-1">₹{viewingTaskProof.money_spent || 0}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">Proof Media</label>
                  {viewingTaskProof.proof_media ? (
                    <div className="grid grid-cols-2 gap-2 max-h-48 overflow-y-auto pr-1">
                      {viewingTaskProof.proof_media.split(",").filter(Boolean).map((url: string, idx: number) => {
                        const isVideo = url.endsWith(".mp4") || url.endsWith(".mov") || url.includes("video");
                        return (
                          <div key={idx} className="border border-zinc-800 rounded-xl overflow-hidden bg-black/40 aspect-video flex items-center justify-center">
                            {isVideo ? (
                              <video src={url} className="h-full w-full object-cover" controls />
                            ) : (
                              <a href={url} target="_blank" rel="noreferrer" className="w-full h-full block">
                                <img src={url} alt={`Proof Media ${idx + 1}`} className="h-full w-full object-cover hover:scale-[1.02] transition-transform" />
                              </a>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="border border-zinc-800 rounded-2xl overflow-hidden bg-black/40 h-32 flex items-center justify-center">
                      <span className="text-xs text-zinc-550 italic">No media uploaded</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">My Feedback</label>
                  <p className="text-xs text-zinc-300 mt-2 bg-zinc-950/40 p-4 rounded-xl border border-zinc-800 leading-relaxed italic">
                    "{viewingTaskProof.feedback || 'No feedback provided'}"
                  </p>
                </div>
              </div>

              <div className="flex justify-end pt-4 border-t border-zinc-850 mt-6">
                <button
                  onClick={() => setIsViewProofModalOpen(false)}
                  className="px-6 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-full transition-all cursor-pointer"
                >
                  Close Window
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Official Volunteer Identity Card Modal */}
      <AnimatePresence>
        {isIdCardModalOpen && volunteer?.id_card?.issued && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4">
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
                #volunteer-own-id-card-print, #volunteer-own-id-card-print * {
                  visibility: visible;
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                #volunteer-own-id-card-print {
                  position: fixed;
                  left: 0;
                  top: 0;
                  width: 264px !important;
                  height: 418px !important;
                  transform: scale(0.7727);
                  transform-origin: top left;
                  margin: 0 !important;
                  border-radius: 0 !important;
                  z-index: 99999;
                  box-shadow: none !important;
                }
                .no-print {
                  display: none !important;
                }
              }
            `}</style>
            <div className="no-print flex flex-wrap justify-center gap-2.5 mb-4">
              <button
                type="button"
                disabled={isDownloadingIdCard}
                onClick={async () => {
                  if (!volunteer?.id_card) return;
                  setIsDownloadingIdCard(true);
                  try {
                    await exportVolunteerIdCardPDF(volunteer.id_card);
                  } finally {
                    setIsDownloadingIdCard(false);
                  }
                }}
                className="px-4 py-2.5 bg-red-650 hover:bg-red-700 disabled:opacity-50 text-white font-black uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-lg"
              >
                {isDownloadingIdCard ? "Downloading..." : "📄 Download ID Card PDF"}
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="px-4 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-black uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-lg"
              >
                🖨️ Print ID Card
              </button>
              <button
                type="button"
                onClick={() => setIsIdCardModalOpen(false)}
                className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 font-bold uppercase tracking-wider rounded-xl text-xs cursor-pointer"
              >
                Close
              </button>
            </div>
            <VolunteerIdCard data={volunteer.id_card} printId="volunteer-own-id-card-print" />
          </div>
        )}
      </AnimatePresence>

      {/* Dynamic premium certificate print modal */}
      <AnimatePresence>
        {isCertModalOpen && volunteer && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4">
            {volunteer.certificate_url === "auto" ? (
              <>
                <style>{`
                  @media print {
                    body * {
                      visibility: hidden;
                    }
                    #premium-certificate-print-area, #premium-certificate-print-area * {
                      visibility: visible;
                    }
                    #premium-certificate-print-area {
                      position: fixed;
                      left: 0;
                      top: 0;
                      width: 297mm !important;
                      height: 210mm !important;
                      transform: none !important;
                      margin: 0 !important;
                      padding: 2.5rem !important;
                      box-sizing: border-box;
                      background-color: white !important;
                      background-image: none !important;
                      color: #121212 !important;
                      border: 15px double #1E4D2B !important;
                      box-shadow: none !important;
                      z-index: 99999;
                      display: flex !important;
                      flex-direction: column !important;
                      justify-content: space-between !important;
                    }
                    .no-print {
                      display: none !important;
                    }
                  }
                  @page {
                    size: A4 landscape;
                    margin: 0;
                  }
                `}</style>

                <div className="no-print flex justify-end w-full max-w-4xl mb-4 gap-3">
                  <button
                    onClick={() => window.print()}
                    className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-extrabold uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-lg transition-all"
                  >
                    Print / Save PDF
                  </button>
                  <button
                    onClick={() => setIsCertModalOpen(false)}
                    className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-extrabold uppercase tracking-wider rounded-xl text-xs cursor-pointer transition-all"
                  >
                    Close Certificate
                  </button>
                </div>

                <div
                  ref={certContainerRef}
                  className="w-full flex items-center justify-center overflow-hidden"
                  style={{ height: `${565 * certScale}px` }}
                >
                  <div
                    id="premium-certificate-print-area"
                    className="relative bg-white border-[16px] border-double border-[#1E4D2B] p-6 sm:p-8 text-center text-[#0e1711] shadow-2xl flex flex-col justify-between rounded-xl select-none"
                    style={{
                      fontFamily: "'Outfit', 'Inter', sans-serif",
                      backgroundImage: "radial-gradient(circle at center, #fcfdfc 0%, #f4faf6 100%)",
                      width: '800px',
                      height: '565px',
                      transform: `scale(${certScale})`,
                      transformOrigin: 'top center',
                      flexShrink: 0
                    }}
                  >
                    {/* Background watermark round logo */}
                    <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
                      <img
                        src="/kanha_logo_round.png"
                        alt="Watermark Logo"
                        className="w-[280px] h-[280px] object-contain opacity-[0.04]"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1593113598332-cd288d649433?w=300&auto=format&fit=crop&q=80";
                        }}
                      />
                    </div>

                    {/* Top Branding Section */}
                    <div className="relative z-10 flex flex-col items-center">
                      <img
                        src="/kanha_logo_round.png"
                        alt="Kanha Sarthi Foundation Logo"
                        className="h-16 w-16 object-contain mb-3"
                        onError={(e) => {
                          (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1593113598332-cd288d649433?w=120&auto=format&fit=crop&q=80";
                        }}
                      />
                      <h4 className="text-sm font-black tracking-[0.25em] text-[#1E4D2B] uppercase mb-1">KANHA SARTHI FOUNDATION</h4>
                      <p className="text-[10px] text-zinc-550 uppercase tracking-widest font-bold">Registered Charity & Volunteer Network</p>
                      <div className="w-24 h-0.5 bg-[#F3A61E] mt-3 mb-1"></div>
                    </div>

                    {/* Middle Certificate Core */}
                    <div className="relative z-10 my-auto space-y-3">
                      <h2 className="text-3xl font-black tracking-tight text-[#1E4D2B] font-serif uppercase">
                        Certificate of Internship
                      </h2>

                      <div className="space-y-1.5 mt-2">
                        <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">This is proudly presented to</p>
                        <h3 className="text-2xl font-black text-[#1E4D2B] underline decoration-[#F3A61E] decoration-2 underline-offset-8">
                          {volunteer.name.toUpperCase()}
                        </h3>
                      </div>

                      <p className="text-sm text-zinc-650 max-w-2xl mx-auto leading-relaxed mt-4">
                        {volunteer.certificate_text ? (
                          volunteer.certificate_text
                        ) : (
                          <>
                            has successfully completed their volunteering internship under Kanha Sarthi Foundation from <strong className="text-[#1E4D2B]">{volunteer.internship_start_date || "N/A"}</strong> to <strong className="text-[#1E4D2B]">{volunteer.certificate_issue_date || "N/A"}</strong>. Their contributions have significantly impacted local relief drives and education initiatives.
                          </>
                        )}
                      </p>

                      <div className="grid grid-cols-3 gap-4 max-w-lg mx-auto pt-4 text-xs font-bold text-zinc-600">
                        <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-150/40">
                          <span className="block text-[8px] text-zinc-400 uppercase tracking-wider mb-0.5">Start Date</span>
                          <span className="text-xs text-[#1E4D2B] font-black">{volunteer.internship_start_date || "N/A"}</span>
                        </div>
                        <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-150/40">
                          <span className="block text-[8px] text-zinc-400 uppercase tracking-wider mb-0.5">Duration</span>
                          <span className="text-xs text-[#1E4D2B] font-black">{volunteer.internship_duration || "1 Month"}</span>
                        </div>
                        <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-150/40">
                          <span className="block text-[8px] text-zinc-400 uppercase tracking-wider mb-0.5">Completion Date</span>
                          <span className="text-xs text-[#1E4D2B] font-black">{volunteer.certificate_issue_date || "N/A"}</span>
                        </div>
                      </div>
                    </div>

                    {/* Bottom Stamp and Signature block */}
                    <div className="relative z-10 flex justify-between items-end border-t border-zinc-200/60 pt-3 mt-3 text-left">
                      <div>
                        <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Verification ID</p>
                        <p className="text-xs font-extrabold text-[#F3A61E]">KH-VOL-CERT-{volunteer.id}</p>
                      </div>

                      {/* Stamp Seal */}
                      <div className="h-16 w-16 flex items-center justify-center relative select-none">
                        {volunteer.certificate_seal_image_url ? (
                          <img
                            src={volunteer.certificate_seal_image_url}
                            className="h-16 w-16 object-contain"
                            alt="Seal"
                          />
                        ) : (
                          <div className="h-16 w-16 border-2 border-dashed border-[#1E4D2B]/40 rounded-full flex items-center justify-center text-[#1E4D2B] opacity-60">
                            <div className="text-[8px] font-black uppercase text-center tracking-wider leading-tight">
                              {volunteer.certificate_seal_text ? (
                                volunteer.certificate_seal_text.split(" ").map((w, idx) => (
                                  <span key={idx} className="block">{w}</span>
                                ))
                              ) : (
                                <>KANHA<br />FOUNDATION<br />SEAL</>
                              )}
                            </div>
                          </div>
                        )}
                      </div>

                      <div className="text-right w-44">
                        {volunteer.certificate_signature_image_url ? (
                          <img
                            src={volunteer.certificate_signature_image_url}
                            className="h-10 max-w-full object-contain mx-auto mb-1"
                            alt="Signature"
                          />
                        ) : volunteer.certificate_signature_name ? (
                          <p className="text-[10px] font-bold text-gray-800 text-center select-none font-serif italic mb-0.5 border-b border-zinc-200/60 pb-1">
                            {volunteer.certificate_signature_name}
                          </p>
                        ) : null}
                        <div className={`${(volunteer.certificate_signature_image_url || volunteer.certificate_signature_name) ? "h-2" : "h-8 border-b border-zinc-300"} w-full mb-1`}></div>
                        <p className="text-[10px] font-black text-[#1E4D2B] uppercase tracking-wider">
                          {volunteer.certificate_signature_title || "Authorized Officer"}
                        </p>
                        <p className="text-[8px] text-zinc-400 font-bold uppercase tracking-widest mt-0.5">Kanha Sarthi Foundation</p>
                      </div>
                    </div>
                  </div>
                </div>
              </>
            ) : (
              /* Custom uploaded certificate file view */
              <div className="w-full max-w-3xl flex flex-col items-center justify-center">
                <div className="flex justify-end w-full mb-4 gap-3 no-print">
                  <a
                    href={volunteer.certificate_url}
                    download={`Certificate_${volunteer.name}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-extrabold uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-lg transition-all text-center"
                  >
                    Download Certificate 📥
                  </a>
                  <button
                    onClick={() => setIsCertModalOpen(false)}
                    className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-extrabold uppercase tracking-wider rounded-xl text-xs cursor-pointer transition-all"
                  >
                    Close Certificate
                  </button>
                </div>

                <div
                  className="w-full bg-zinc-900 border border-zinc-800 rounded-3xl p-6 sm:p-8 flex flex-col items-center gap-6 shadow-2xl relative"
                  style={{ backgroundColor: "#141916" }}
                >
                  <h3 className="text-lg font-black text-white border-b border-zinc-800 pb-3 w-full text-center">
                    Your Internship Certificate
                  </h3>

                  {volunteer.certificate_url?.toLowerCase().match(/\.(jpeg|jpg|gif|png|webp|svg)/) ? (
                    <div className="w-full flex items-center justify-center bg-zinc-950 p-4 rounded-2xl border border-zinc-850 max-h-[60vh] overflow-auto">
                      <img
                        src={volunteer.certificate_url}
                        alt="Certificate Preview"
                        className="max-h-[50vh] object-contain rounded-lg shadow-md"
                      />
                    </div>
                  ) : volunteer.certificate_url?.toLowerCase().endsWith('.pdf') ? (
                    <div className="w-full h-[50vh] bg-zinc-950 rounded-2xl border border-zinc-850 overflow-hidden">
                      <iframe
                        src={volunteer.certificate_url}
                        className="w-full h-full border-none"
                        title="Certificate PDF Preview"
                      />
                    </div>
                  ) : (
                    <div className="w-full flex flex-col items-center justify-center bg-zinc-950/50 border border-dashed border-zinc-800 py-12 px-6 rounded-2xl text-center">
                      <div className="text-5xl mb-4">📄</div>
                      <p className="text-sm font-bold text-white mb-2">Certificate Document</p>
                      <p className="text-xs text-zinc-400 max-w-sm mb-6">
                        Your certificate has been issued and is available for viewing/download.
                      </p>
                      <a
                        href={volunteer.certificate_url}
                        target="_blank"
                        rel="noreferrer"
                        className="px-6 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-extrabold uppercase tracking-wider rounded-xl text-xs transition-all shadow-md"
                      >
                        Open Document ↗
                      </a>
                    </div>
                  )}

                  <p className="text-xs text-zinc-400 text-center">
                    Issued officially by the Kanha Sarthi Foundation on {volunteer.certificate_issue_date || "N/A"}.
                  </p>
                </div>
              </div>
            )}
          </div>
        )}
      </AnimatePresence>

      {/* Celebration Modal for issued certificate */}
      <AnimatePresence>
        {showCertCelebration && volunteer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-zinc-900 border border-zinc-800 text-white w-full max-w-md rounded-3xl p-6 sm:p-8 text-center relative z-50 shadow-2xl"
              style={{ backgroundColor: "#141916" }}
            >
              {/* Confetti decoration */}
              <div className="text-4xl mb-4 animate-bounce">🎉 🥳 🎓</div>

              <h2 className="text-xl sm:text-2xl font-black text-white mb-3">
                Congratulations, {volunteer.name}!
              </h2>

              <p className="text-sm text-zinc-350 leading-relaxed mb-6">
                Your volunteering internship certificate has been officially issued by the Kanha Sarthi Foundation! Thank you for your incredible support and dedication.
              </p>

              <div className="flex flex-col gap-3">
                <button
                  onClick={() => {
                    localStorage.setItem(`dismissed_cert_${volunteer.id}`, "true");
                    setShowCertCelebration(false);
                    setIsCertModalOpen(true);
                  }}
                  className="w-full py-3 bg-[#1E4D2B] hover:bg-[#15381E] text-white font-extrabold uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-lg transition-all"
                >
                  View & Download Certificate
                </button>
                <button
                  onClick={() => {
                    localStorage.setItem(`dismissed_cert_${volunteer.id}`, "true");
                    setShowCertCelebration(false);
                  }}
                  className="w-full py-2.5 bg-zinc-800 hover:bg-zinc-700 border border-zinc-800 text-zinc-400 hover:text-white font-bold rounded-xl text-xs cursor-pointer transition-all"
                >
                  Maybe Later
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Star Volunteer Celebration Modal */}
      <AnimatePresence>
        {showStarCelebration && starRecord && volunteer && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
            <motion.div
              initial={{ scale: 0.9, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.9, opacity: 0 }}
              className="bg-zinc-900 border border-zinc-800 text-white w-full max-w-md rounded-3xl p-6 sm:p-8 text-center relative z-50 shadow-2xl"
              style={{ backgroundColor: "#141916" }}
            >
              {/* Confetti decoration */}
              <div className="text-4xl mb-4 animate-bounce">🏆 🌟 🥳</div>

              <h2 className="text-xl sm:text-2xl font-black text-amber-400 mb-3">
                Star Volunteer of the Week!
              </h2>

              <p className="text-sm text-zinc-350 leading-relaxed mb-6">
                Congratulations, {volunteer.name}! You have been dynamically selected as the **Star Volunteer** for the <strong className="text-white">{starRecord.week_label}</strong> in recognition of your outstanding dedication!
              </p>

              <div className="flex flex-col gap-3">
                <button
                  onClick={() => {
                    const weekKey = `dismissed_star_${volunteer.id}_${starRecord.week_label.replace(/\s+/g, '_')}`;
                    localStorage.setItem(weekKey, "true");
                    setShowStarCelebration(false);
                    setIsStarCertModalOpen(true);
                  }}
                  className="w-full py-3 bg-[#F3A61E] hover:bg-[#d68f12] text-black font-extrabold uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-lg transition-all"
                >
                  View & Download Star Certificate
                </button>
                <button
                  onClick={() => {
                    const weekKey = `dismissed_star_${volunteer.id}_${starRecord.week_label.replace(/\s+/g, '_')}`;
                    localStorage.setItem(weekKey, "true");
                    setShowStarCelebration(false);
                  }}
                  className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-850 hover:border-zinc-800 text-zinc-400 hover:text-white font-bold rounded-xl text-xs cursor-pointer transition-all"
                >
                  Maybe Later
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Dynamic premium Star Volunteer Certificate print modal */}
      <AnimatePresence>
        {isStarCertModalOpen && starRecord && volunteer && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4">
            <style>{`
              @media print {
                body * {
                  visibility: hidden;
                }
                #star-certificate-print-area, #star-certificate-print-area * {
                  visibility: visible;
                }
                #star-certificate-print-area {
                  position: fixed;
                  left: 0;
                  top: 0;
                  width: 297mm;
                  height: 210mm;
                  margin: 0 !important;
                  padding: 2.5rem !important;
                  box-sizing: border-box;
                  background-color: white !important;
                  background-image: none !important;
                  color: #121212 !important;
                  border: 15px double #F3A61E !important;
                  box-shadow: none !important;
                  z-index: 99999;
                  display: flex !important;
                  flex-direction: column !important;
                  justify-content: space-between !important;
                }
                .no-print {
                  display: none !important;
                }
              }
              @page {
                size: A4 landscape;
                margin: 0;
              }
            `}</style>

            <div className="no-print flex justify-end w-full max-w-4xl mb-4 gap-3">
              <button
                onClick={() => window.print()}
                className="px-5 py-2.5 bg-amber-500 hover:bg-amber-600 text-black font-extrabold uppercase tracking-wider rounded-xl text-xs cursor-pointer shadow-lg transition-all"
              >
                Print / Save PDF
              </button>
              <button
                onClick={() => setIsStarCertModalOpen(false)}
                className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-extrabold uppercase tracking-wider rounded-xl text-xs cursor-pointer transition-all"
              >
                Close Certificate
              </button>
            </div>

            <div
              id="star-certificate-print-area"
              className="relative w-full max-w-4xl aspect-[1.414/1] bg-white border-[16px] border-double border-[#F3A61E] p-8 sm:p-12 text-center text-[#0e1711] shadow-2xl flex flex-col justify-between rounded-xl select-none"
              style={{
                fontFamily: "'Outfit', 'Inter', sans-serif",
                backgroundImage: "radial-gradient(circle at center, #fdfdfd 0%, #fefcf7 100%)"
              }}
            >
              {/* Background watermark gold star */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-0">
                <svg className="w-[300px] h-[300px] text-[#F3A61E]/5 fill-current" viewBox="0 0 24 24">
                  <path d="M12 .587l3.668 7.431 8.2 1.192-5.934 5.787 1.4 8.168L12 18.896l-7.334 3.858 1.4-8.168L.132 9.21l8.2-1.192z" />
                </svg>
              </div>

              {/* Top Branding Section */}
              <div className="relative z-10 flex flex-col items-center">
                <img
                  src="/kanha_logo_round.png"
                  alt="Kanha Sarthi Foundation Logo"
                  className="h-16 w-16 object-contain mb-3"
                  onError={(e) => {
                    (e.target as HTMLImageElement).src = "https://images.unsplash.com/photo-1593113598332-cd288d649433?w=120&auto=format&fit=crop&q=80";
                  }}
                />
                <h4 className="text-sm font-black tracking-[0.25em] text-[#1E4D2B] uppercase mb-1">KANHA SARTHI FOUNDATION</h4>
                <p className="text-[10px] text-zinc-550 uppercase tracking-widest font-bold">Registered Charity & Volunteer Network</p>
                <div className="w-24 h-0.5 bg-[#F3A61E] mt-3 mb-1"></div>
              </div>

              {/* Middle Certificate Core */}
              <div className="relative z-10 my-auto space-y-4">
                <h2 className="text-3xl font-black tracking-tight text-[#F3A61E] font-serif uppercase">
                  Star Volunteer Certificate
                </h2>

                <div className="space-y-1.5 mt-2">
                  <p className="text-xs text-zinc-500 uppercase tracking-widest font-semibold">This Weekly Award is proudly presented to</p>
                  <h3 className="text-2xl font-black text-[#1E4D2B] underline decoration-[#F3A61E] decoration-2 underline-offset-8">
                    {volunteer.name.toUpperCase()}
                  </h3>
                </div>

                <p className="text-sm text-zinc-655 max-w-2xl mx-auto leading-relaxed mt-4">
                  in recognition of their outstanding performance and dedication as the <strong className="text-[#F3A61E]">Star Volunteer of the Week ({starRecord.week_label})</strong> at Kanha Sarthi Foundation. They achieved <strong className="text-[#1E4D2B]">Grade {starRecord.grade}</strong> by successfully completing volunteer tasks.
                </p>

                <div className="grid grid-cols-3 gap-4 max-w-lg mx-auto pt-4 text-xs font-bold text-zinc-600">
                  <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-150/40">
                    <span className="block text-[8px] text-zinc-400 uppercase tracking-wider mb-0.5">Award Category</span>
                    <span className="text-xs text-[#1E4D2B] font-black">Star Volunteer</span>
                  </div>
                  <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-150/40">
                    <span className="block text-[8px] text-zinc-400 uppercase tracking-wider mb-0.5">Tasks Completed</span>
                    <span className="text-xs text-[#1E4D2B] font-black">{starRecord.tasks_completed || 0} Drives</span>
                  </div>
                  <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-150/40">
                    <span className="block text-[8px] text-zinc-400 uppercase tracking-wider mb-0.5">Weekly Grade</span>
                    <span className="text-xs text-[#1E4D2B] font-black">Grade {starRecord.grade}</span>
                  </div>
                </div>
              </div>

              {/* Bottom Stamp and Signature block */}
              <div className="relative z-10 flex justify-between items-end border-t border-zinc-200/60 pt-6 mt-6 text-left">
                <div>
                  <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Verification ID</p>
                  <p className="text-xs font-extrabold text-[#F3A61E]">{starRecord.id}</p>
                </div>

                {/* Stamp Seal */}
                <div className="h-16 w-16 border-2 border-dashed border-[#F3A61E]/40 rounded-full flex items-center justify-center text-[#F3A61E] opacity-60 relative select-none">
                  <div className="text-[8px] font-black uppercase text-center tracking-wider">
                    STAR<br />VOLUNTEER<br />SEAL
                  </div>
                </div>

                <div className="text-right w-44">
                  <div className="h-8 border-b border-zinc-300 w-full mb-1"></div>
                  <p className="text-[10px] font-black text-[#1E4D2B] uppercase tracking-wider">Authorized Officer</p>
                  <p className="text-[8px] text-zinc-400 font-bold uppercase tracking-widest mt-0.5">Kanha Sarthi Foundation</p>
                </div>
              </div>
            </div>

          </div>
        )}
      </AnimatePresence>

    </div>
  );
}
