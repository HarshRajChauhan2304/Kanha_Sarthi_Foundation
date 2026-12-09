"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import fallbackCauses from "@/data/causes.json";
import { verifyServerSession } from "@/lib/session";
import { memberHasPermission } from "@/lib/ngo-roles";
import {
  exportBeneficiariesPDF,
  exportSingleBeneficiaryPDF,
} from "@/lib/report-export";
import { StudyAttendanceRecord } from "@/lib/study-attendance";

export type CauseType = "women_care" | "birthday" | "studykit" | "food" | "other";

interface Child {
  name: string;
  dob: string;
  aadhar_number: string;
  aadhar_upload_url: string;
  handover_pics?: string[];
}

interface BenefitPhotoRecord {
  url: string;
  date?: string;
  month?: string;
  cause?: string;
  note?: string;
  uploaded_at?: string;
}

interface Beneficiary {
  id: number;
  cause_type?: CauseType;
  cause_title?: string;
  beneficiary_name?: string;
  age?: string;
  parents_name?: string;
  father_name?: string;
  mother_name?: string;
  phone?: string;
  email?: string;
  address: string;
  aadhar_number?: string;
  aadhar_upload_url?: string;
  father_aadhar_number?: string;
  father_aadhar_upload_url?: string;
  mother_aadhar_number?: string;
  mother_aadhar_upload_url?: string;
  children?: Child[];
  causes_donated?: string[];
  donation_pic_url: string;
  donation_pics?: string[];
  benefit_records?: BenefitPhotoRecord[];
  created_at?: string;
}

const getCurrentDateStr = (): string => {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
};

const formatDateLabel = (dateStr?: string, monthStr?: string, uploadedAt?: string): string => {
  if (dateStr) {
    const match = String(dateStr).match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (match) {
      const dt = new Date(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
      return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    }
    return dateStr;
  }
  if (monthStr) {
    const match = String(monthStr).match(/^(\d{4})-(\d{2})$/);
    if (match) {
      const dt = new Date(Number(match[1]), Number(match[2]) - 1, 1);
      return dt.toLocaleDateString("en-IN", { month: "short", year: "numeric" });
    }
    return monthStr;
  }
  if (uploadedAt) {
    const dt = new Date(uploadedAt);
    if (!isNaN(dt.getTime())) {
      return dt.toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" });
    }
  }
  return "";
};

const getBeneficiaryPics = (b: Beneficiary): BenefitPhotoRecord[] => {
  const seen = new Set<string>();
  const records: BenefitPhotoRecord[] = [];

  if (Array.isArray(b.benefit_records)) {
    for (const rec of b.benefit_records) {
      if (rec?.url && !seen.has(rec.url)) {
        seen.add(rec.url);
        records.push(rec);
      }
    }
  }

  if (Array.isArray(b.donation_pics)) {
    for (const url of b.donation_pics) {
      if (url && !seen.has(url)) {
        seen.add(url);
        records.push({ url });
      }
    }
  }

  if (b.donation_pic_url && !seen.has(b.donation_pic_url)) {
    seen.add(b.donation_pic_url);
    records.unshift({ url: b.donation_pic_url });
  }

  return records.sort((a, bPic) => {
    const keyA = a.date || (a.month ? `${a.month}-01` : "") || (a.uploaded_at ? a.uploaded_at.slice(0, 10) : "");
    const keyB = bPic.date || (bPic.month ? `${bPic.month}-01` : "") || (bPic.uploaded_at ? bPic.uploaded_at.slice(0, 10) : "");
    return keyB.localeCompare(keyA);
  });
};

const CAUSE_CONFIG: Record<CauseType, {
  label: string;
  icon: string;
  primaryFieldLabel: string;
  primaryPlaceholder: string;
  ageRequired: boolean;
  parentsRequired: boolean;
  badgeBg: string;
  badgeBorder: string;
  badgeText: string;
}> = {
  women_care: {
    label: "Women Care",
    icon: "🌸",
    primaryFieldLabel: "Women / Girl Name",
    primaryPlaceholder: "e.g. Pooja Kumari",
    ageRequired: true,
    parentsRequired: true,
    badgeBg: "bg-pink-50 dark:bg-pink-950/30",
    badgeBorder: "border-pink-200 dark:border-pink-900/30",
    badgeText: "text-pink-600 dark:text-pink-400"
  },
  birthday: {
    label: "Birthday Giving",
    icon: "🎂",
    primaryFieldLabel: "Child Name",
    primaryPlaceholder: "e.g. Sonu Kumar",
    ageRequired: false,
    parentsRequired: false,
    badgeBg: "bg-amber-50 dark:bg-amber-950/30",
    badgeBorder: "border-amber-200 dark:border-amber-900/30",
    badgeText: "text-amber-600 dark:text-amber-400"
  },
  studykit: {
    label: "Study Kit / Education",
    icon: "📚",
    primaryFieldLabel: "Student Name",
    primaryPlaceholder: "e.g. Rahul Sharma",
    ageRequired: true,
    parentsRequired: true,
    badgeBg: "bg-blue-50 dark:bg-blue-950/30",
    badgeBorder: "border-blue-200 dark:border-blue-900/30",
    badgeText: "text-blue-600 dark:text-blue-400"
  },
  food: {
    label: "Food Packets / Needy",
    icon: "🍲",
    primaryFieldLabel: "Beneficiary Name",
    primaryPlaceholder: "e.g. Ramesh Singh",
    ageRequired: false,
    parentsRequired: false,
    badgeBg: "bg-emerald-50 dark:bg-emerald-950/30",
    badgeBorder: "border-emerald-200 dark:border-emerald-900/30",
    badgeText: "text-emerald-600 dark:text-emerald-400"
  },
  other: {
    label: "Other Causes",
    icon: "🌿",
    primaryFieldLabel: "Beneficiary Name",
    primaryPlaceholder: "e.g. Anil Kumar",
    ageRequired: false,
    parentsRequired: false,
    badgeBg: "bg-purple-50 dark:bg-purple-950/30",
    badgeBorder: "border-purple-200 dark:border-purple-900/30",
    badgeText: "text-purple-600 dark:text-purple-400"
  }
};

const detectCauseType = (causeStr: string): CauseType => {
  const s = (causeStr || "").toLowerCase();
  if (s.includes("women") || s.includes("girl") || s.includes("menstrual") || s.includes("pad") || s.includes("sanitary")) return "women_care";
  if (s.includes("birthday") || s.includes("cake")) return "birthday";
  if (s.includes("study") || s.includes("kit") || s.includes("education") || s.includes("student") || s.includes("school")) return "studykit";
  if (s.includes("food") || s.includes("thali") || s.includes("meal") || s.includes("ration") || s.includes("needy")) return "food";
  return "other";
};

type VerificationStatus = "Pending" | "Verified" | "Rejected";

interface Beneficiary {
  verification_status?: VerificationStatus;
  is_verified?: boolean;
  verified_by?: string;
  verified_at?: string;
  verification_notes?: string;
  added_by_role?: string;
  added_by_email?: string;
  added_by_name?: string;
}

const getVerificationStatus = (b: Beneficiary): VerificationStatus => {
  const raw = String(b?.verification_status || "").trim().toLowerCase();
  if (raw === "verified" || raw === "approved") return "Verified";
  if (raw === "rejected") return "Rejected";
  if (raw === "pending") return "Pending";
  if (b?.is_verified === true) return "Verified";
  if (b?.is_verified === false || String(b?.added_by_role || "").toLowerCase() === "volunteer") {
    return "Pending";
  }
  return "Verified";
};

export default function AdminBeneficiariesPage() {
  const router = useRouter();
  const [isAdmin, setIsAdmin] = useState(false);
  const [isVolunteer, setIsVolunteer] = useState(false);
  const [canVerifyBeneficiaries, setCanVerifyBeneficiaries] = useState(false);
  
  // Data lists
  const [beneficiaries, setBeneficiaries] = useState<Beneficiary[]>([]);
  const [causes, setCauses] = useState<any[]>(fallbackCauses);
  const [linkedEvents, setLinkedEvents] = useState<any[]>([]);
  const [studyAttendanceRecords, setStudyAttendanceRecords] = useState<StudyAttendanceRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");
  const [activeTabFilter, setActiveTabFilter] = useState<string>("ALL");
  const [verificationFilter, setVerificationFilter] = useState<"ALL" | VerificationStatus>("ALL");
  const [verifyingId, setVerifyingId] = useState<number | null>(null);
  
  // Modal toggles
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Beneficiary | null>(null);
  const [viewing, setViewing] = useState<Beneficiary | null>(null);
  const [modalVerifyNote, setModalVerifyNote] = useState("");
  const [formVerificationStatus, setFormVerificationStatus] = useState<VerificationStatus>("Verified");
  const [formVerificationNotes, setFormVerificationNotes] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // File uploading states
  const [uploadingField, setUploadingField] = useState<string | null>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const galleryInputRef = useRef<HTMLInputElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const cameraStreamRef = useRef<MediaStream | null>(null);
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [cameraFacingMode, setCameraFacingMode] = useState<"environment" | "user">("environment");
  const [cameraError, setCameraError] = useState("");

  // Form states
  const [formCauseType, setFormCauseType] = useState<CauseType>("women_care");
  const [formSelectedCauseTitle, setFormSelectedCauseTitle] = useState("");
  const [formBeneficiaryName, setFormBeneficiaryName] = useState("");
  const [formAge, setFormAge] = useState("");
  const [formParentsName, setFormParentsName] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formEmail, setFormEmail] = useState("");
  const [formAddress, setFormAddress] = useState("");
  const [formAadharNumber, setFormAadharNumber] = useState("");
  const [formAadharUploadUrl, setFormAadharUploadUrl] = useState("");
  const [formBenefitRecords, setFormBenefitRecords] = useState<BenefitPhotoRecord[]>([]);
  const [formBenefitDate, setFormBenefitDate] = useState<string>(getCurrentDateStr());
  const [formBenefitNote, setFormBenefitNote] = useState("");
  const [formCausesDonated, setFormCausesDonated] = useState<string[]>([]);
  const [formChildren, setFormChildren] = useState<Child[]>([]);

  // Authenticate session strictly via server HttpOnly cookie (admin or volunteer)
  useEffect(() => {
    let active = true;
    verifyServerSession().then((session) => {
      if (!active) return;
      if (session.authenticated && session.role === "admin") {
        setIsAdmin(true);
        setIsVolunteer(false);
        setCanVerifyBeneficiaries(true);
      } else if (session.authenticated && session.role === "volunteer") {
        setIsAdmin(true);
        setIsVolunteer(true);
        setCanVerifyBeneficiaries(memberHasPermission(session.user, "verify_beneficiaries"));
      } else {
        router.push("/admin");
      }
    });
    return () => { active = false; };
  }, [router]);

  // Fetch beneficiaries and causes
  const fetchData = async () => {
    if (!isAdmin) return;
    try {
      setLoading(true);
      const resB = await fetch("/api/beneficiaries", { cache: "no-store" });
      if (resB.ok) {
        const dataB = await resB.json();
        if (Array.isArray(dataB)) {
          setBeneficiaries(dataB);
        }
      }
      
      const resC = await fetch("/api/causes", { cache: "no-store" });
      if (resC.ok) {
        const dataC = await resC.json();
        if (Array.isArray(dataC) && dataC.length > 0) {
          setCauses(dataC);
        }
      }

      const resEv = await fetch("/api/events", { cache: "no-store" });
      if (resEv.ok) {
        const dataEv = await resEv.json();
        if (Array.isArray(dataEv)) {
          setLinkedEvents(dataEv);
        }
      }

      const resStudyAtt = await fetch("/api/study-attendance", { cache: "no-store", credentials: "include" });
      if (resStudyAtt.ok) {
        const dataStudyAtt = await resStudyAtt.json();
        if (Array.isArray(dataStudyAtt)) {
          setStudyAttendanceRecords(dataStudyAtt);
        }
      }
    } catch (err) {
      console.error("Error fetching admin beneficiaries data:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isAdmin) {
      fetchData();
    }
  }, [isAdmin]);

  // Handle uploading files using `/api/upload`
  const handleUpload = async (e: React.ChangeEvent<HTMLInputElement>, fieldKey: string, childIndex?: number) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploadingField(fieldKey);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/upload", {
        method: "POST",
        credentials: "include",
        body: formData,
      });
      const data = await res.json();
      if (data.success && data.url) {
        if (fieldKey === "aadhar_file") {
          setFormAadharUploadUrl(data.url);
        } else if (fieldKey === "donation_pic") {
          const activeDate = formBenefitDate || getCurrentDateStr();
          setFormBenefitRecords((prev) => [
            {
              url: data.url,
              date: activeDate,
              month: activeDate.slice(0, 7),
              cause: formSelectedCauseTitle || CAUSE_CONFIG[formCauseType].label,
              note: formBenefitNote.trim(),
              uploaded_at: new Date().toISOString(),
            },
            ...prev,
          ]);
        } else if (fieldKey === "child_aadhar" && childIndex !== undefined) {
          const updatedChildren = [...formChildren];
          updatedChildren[childIndex].aadhar_upload_url = data.url;
          setFormChildren(updatedChildren);
        }
      } else {
        alert("Upload failed: " + (data.error || "Unknown error"));
      }
    } catch (err) {
      console.error("Error uploading file:", err);
      alert("Error uploading file. Please try again.");
    } finally {
      setUploadingField(null);
    }
  };

  // Shared helper to upload one or more image files and tag with selected date
  const uploadBenefitFiles = async (filesList: File[]) => {
    if (!filesList || filesList.length === 0) return;

    setUploadingField("donation_pic");
    const activeCauseLabel = formSelectedCauseTitle || CAUSE_CONFIG[formCauseType].label;
    const activeDate = formBenefitDate || getCurrentDateStr();
    const activeMonth = activeDate.slice(0, 7);
    const activeNote = formBenefitNote.trim();

    try {
      const uploadPromises = filesList.map(async (file) => {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/upload", {
          method: "POST",
          credentials: "include",
          body: formData,
        });
        const data = await res.json();
        return data.success && data.url ? { url: data.url as string, error: null } : { url: null, error: data.error || "Upload failed" };
      });

      const results = await Promise.all(uploadPromises);
      const uploadedItems: BenefitPhotoRecord[] = results
        .filter((r) => r.url)
        .map((r) => ({
          url: r.url as string,
          date: activeDate,
          month: activeMonth,
          cause: activeCauseLabel,
          ...(activeNote ? { note: activeNote } : {}),
          uploaded_at: new Date().toISOString(),
        }));

      if (uploadedItems.length > 0) {
        setFormBenefitRecords((prev) => [...uploadedItems, ...prev]);
      }

      const failed = results.find((r) => r.error);
      if (failed && uploadedItems.length === 0) {
        alert("Upload failed: " + failed.error);
      } else if (failed) {
        alert(`Uploaded ${uploadedItems.length} photo(s), but some failed: ${failed.error}`);
      }
    } catch (err) {
      console.error("Error uploading beneficiary photos:", err);
      alert("Failed to upload one or more photos. Please try again.");
    } finally {
      setUploadingField(null);
    }
  };

  // Multiple handover / monthly benefit pictures upload from gallery or camera input
  const handleDonationPicsUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    e.target.value = "";
    await uploadBenefitFiles(files);
  };

  const stopCameraStream = () => {
    if (cameraStreamRef.current) {
      cameraStreamRef.current.getTracks().forEach((track) => track.stop());
      cameraStreamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
  };

  const startLiveCamera = async (facing: "environment" | "user") => {
    stopCameraStream();
    setCameraError("");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: facing } },
        audio: false,
      });
      cameraStreamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      console.warn("Camera access fallback:", err);
      setCameraError("Camera preview unavailable or permission denied. You can use 'Select Photo File' below.");
    }
  };

  const handleOpenCamera = async () => {
    const isMobile = typeof navigator !== "undefined" && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent);
    if (isMobile || !navigator.mediaDevices?.getUserMedia) {
      cameraInputRef.current?.click();
      return;
    }
    setShowCameraModal(true);
    await startLiveCamera(cameraFacingMode);
  };

  const handleSwitchCamera = async () => {
    const nextFacing = cameraFacingMode === "environment" ? "user" : "environment";
    setCameraFacingMode(nextFacing);
    await startLiveCamera(nextFacing);
  };

  const handleCaptureCameraPhoto = async () => {
    const video = videoRef.current;
    if (!video || video.videoWidth === 0) return;

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.9));
    if (!blob) return;

    const file = new File([blob], `camera_capture_${Date.now()}.jpg`, { type: "image/jpeg" });
    stopCameraStream();
    setShowCameraModal(false);
    await uploadBenefitFiles([file]);
  };

  const handleCloseCameraModal = () => {
    stopCameraStream();
    setShowCameraModal(false);
    setCameraError("");
  };

  useEffect(() => {
    return () => {
      stopCameraStream();
    };
  }, []);

  const handleRemoveBenefitPic = (index: number) => {
    setFormBenefitRecords((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleUpdateBenefitPicField = (index: number, field: "date" | "note", value: string) => {
    setFormBenefitRecords((prev) =>
      prev.map((item, idx) =>
        idx === index
          ? {
              ...item,
              [field]: value,
              ...(field === "date" && /^\d{4}-\d{2}/.test(value) ? { month: value.slice(0, 7) } : {}),
            }
          : item
      )
    );
  };

  // Multiple handover pictures for child (if Birthday/Family logging)
  const handleMultipleUpload = async (e: React.ChangeEvent<HTMLInputElement>, childIndex: number) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const fieldKey = `child_handover_${childIndex}`;
    setUploadingField(fieldKey);

    try {
      const uploadPromises = Array.from(files).map(async (file) => {
        const formData = new FormData();
        formData.append("file", file);
        const res = await fetch("/api/upload", {
          method: "POST",
          body: formData,
        });
        const data = await res.json();
        return data.success ? data.url : null;
      });

      const urls = await Promise.all(uploadPromises);
      const successfulUrls = urls.filter((url): url is string => url !== null);

      if (successfulUrls.length > 0) {
        const updatedChildren = [...formChildren];
        const currentPics = updatedChildren[childIndex].handover_pics || [];
        updatedChildren[childIndex].handover_pics = [...currentPics, ...successfulUrls];
        setFormChildren(updatedChildren);
      }
    } catch (err) {
      console.error("Error uploading multiple files:", err);
      alert("Failed to upload one or more files. Please try again.");
    } finally {
      setUploadingField(null);
    }
  };

  const addChild = () => {
    setFormChildren([...formChildren, { name: "", dob: "", aadhar_number: "", aadhar_upload_url: "", handover_pics: [] }]);
  };

  const removeChild = (index: number) => {
    setFormChildren(formChildren.filter((_, idx) => idx !== index));
  };

  const updateChildField = (index: number, key: keyof Child, value: string) => {
    const updatedChildren = [...formChildren];
    (updatedChildren[index] as any)[key] = value;
    setFormChildren(updatedChildren);
  };

  const handleToggleCause = (causeTitle: string) => {
    if (formCausesDonated.includes(causeTitle)) {
      setFormCausesDonated(formCausesDonated.filter((c) => c !== causeTitle));
    } else {
      setFormCausesDonated([...formCausesDonated, causeTitle]);
    }
  };

  // When cause is selected from dropdown, auto-detect type
  const handleSelectCauseDropdown = (causeTitle: string) => {
    setFormSelectedCauseTitle(causeTitle);
    if (causeTitle) {
      const type = detectCauseType(causeTitle);
      setFormCauseType(type);
      if (!formCausesDonated.includes(causeTitle)) {
        setFormCausesDonated([causeTitle]);
      }
    }
  };

  // Add/Edit trigger
  const handleStartEdit = (b: Beneficiary) => {
    setEditing(b);
    const resolvedType: CauseType = b.cause_type || (b.causes_donated?.[0] ? detectCauseType(b.causes_donated[0]) : "women_care");
    setFormCauseType(resolvedType);
    setFormSelectedCauseTitle(b.cause_title || b.causes_donated?.[0] || "");
    setFormBeneficiaryName(b.beneficiary_name || b.children?.[0]?.name || b.father_name || "");
    setFormAge(b.age || "");
    setFormParentsName(b.parents_name || b.father_name || b.mother_name || "");
    setFormPhone(b.phone || "");
    setFormEmail(b.email || "");
    setFormAddress(b.address || "");
    setFormAadharNumber(b.aadhar_number || b.father_aadhar_number || "");
    setFormAadharUploadUrl(b.aadhar_upload_url || b.father_aadhar_upload_url || "");
    setFormBenefitRecords(getBeneficiaryPics(b));
    setFormBenefitDate(getCurrentDateStr());
    setFormBenefitNote("");
    setFormCausesDonated(b.causes_donated || []);
    setFormChildren(b.children || []);
    setFormVerificationStatus(getVerificationStatus(b));
    setFormVerificationNotes(b.verification_notes || "");
    setShowForm(true);
  };

  const handleStartAdd = () => {
    setEditing(null);
    setFormCauseType("women_care");
    setFormSelectedCauseTitle("");
    setFormBeneficiaryName("");
    setFormAge("");
    setFormParentsName("");
    setFormPhone("");
    setFormEmail("");
    setFormAddress("");
    setFormAadharNumber("");
    setFormAadharUploadUrl("");
    setFormBenefitRecords([]);
    setFormBenefitDate(getCurrentDateStr());
    setFormBenefitNote("");
    setFormCausesDonated([]);
    setFormChildren([]);
    setFormVerificationStatus(isVolunteer ? "Pending" : "Verified");
    setFormVerificationNotes("");
    setShowForm(true);
  };

  const handleCancelForm = () => {
    setShowForm(false);
    setEditing(null);
  };

  // Submit Handler with dynamic validation according to user requirements
  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // 1. Universal Mandatory Fields Validation (Phone, Address, Pic Upload)
    if (!formPhone.trim()) {
      alert("Please fill Phone Number *");
      return;
    }
    if (!formAddress.trim()) {
      alert("Please fill Address *");
      return;
    }
    if (formBenefitRecords.length === 0) {
      alert("Please upload at least one Beneficiary / Handover Photo *");
      return;
    }

    // 2. Cause-Specific Validations
    const config = CAUSE_CONFIG[formCauseType];

    // Primary name field validation (Women Name / Child Name / Student Name / Beneficiary Name)
    if (!formBeneficiaryName.trim()) {
      alert(`Please fill ${config.primaryFieldLabel} *`);
      return;
    }

    // Age validation
    if (config.ageRequired && !formAge.trim()) {
      alert("Please fill Age *");
      return;
    }

    // Parents name validation
    if (config.parentsRequired && !formParentsName.trim()) {
      alert("Please fill Parents / Guardian Name *");
      return;
    }

    setSubmitting(true);

    const payload = {
      id: editing?.id,
      cause_type: formCauseType,
      cause_title: formSelectedCauseTitle || (formCausesDonated[0] || config.label),
      beneficiary_name: formBeneficiaryName.trim(),
      age: formAge.trim(),
      parents_name: formParentsName.trim(),
      father_name: formParentsName.trim(),
      mother_name: "",
      phone: formPhone.trim(),
      email: formEmail.trim(),
      address: formAddress.trim(),
      aadhar_number: formAadharNumber.trim(),
      aadhar_upload_url: formAadharUploadUrl,
      father_aadhar_number: formAadharNumber.trim(),
      father_aadhar_upload_url: formAadharUploadUrl,
      children: formChildren,
      causes_donated: formCausesDonated.length > 0 ? formCausesDonated : [formSelectedCauseTitle || config.label],
      donation_pic_url: formBenefitRecords[0]?.url || "",
      donation_pics: formBenefitRecords.map((r) => r.url),
      benefit_records: formBenefitRecords,
      ...(!isVolunteer
        ? {
            verification_status: formVerificationStatus,
            is_verified: formVerificationStatus === "Verified",
            verification_notes: formVerificationNotes.trim(),
          }
        : {}),
    };

    try {
      const method = editing ? "PUT" : "POST";
      const res = await fetch("/api/beneficiaries", {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      if (res.ok) {
        setShowForm(false);
        setEditing(null);
        fetchData();
      } else {
        const errData = await res.json();
        alert("Operation failed: " + (errData.error || "Unknown error"));
      }
    } catch (err) {
      console.error("Error submitting beneficiary:", err);
      alert("An error occurred. Please try again.");
    } finally {
      setSubmitting(false);
    }
  };

  // Admin-Only Beneficiary Verification Handler
  const handleVerifyAction = async (
    b: Beneficiary,
    status: VerificationStatus,
    notes?: string
  ) => {
    if (!canVerifyBeneficiaries) {
      alert("Only Admin or authorized NGO Leadership can verify beneficiary records.");
      return;
    }

    setVerifyingId(b.id);
    try {
      const res = await fetch("/api/beneficiaries", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          id: b.id,
          verification_status: status,
          verification_notes: notes !== undefined ? notes : b.verification_notes || "",
        }),
      });

      const data = await res.json();
      if (!res.ok || !data.success) {
        alert(data.error || "Failed to update verification status.");
        return;
      }

      const updatedItem = data.item;
      setBeneficiaries((prev) =>
        prev.map((item) => (item.id === b.id ? { ...item, ...updatedItem } : item))
      );
      if (viewing && viewing.id === b.id) {
        setViewing({ ...viewing, ...updatedItem });
      }
      fetchData();
    } catch (err) {
      console.error("Error updating verification status:", err);
      alert("Error updating verification status.");
    } finally {
      setVerifyingId(null);
    }
  };

  // Delete Handler
  const handleDelete = async (id: number) => {
    if (!window.confirm("Are you sure you want to delete this beneficiary record? This cannot be undone.")) return;

    try {
      const res = await fetch(`/api/beneficiaries?id=${id}`, {
        method: "DELETE",
      });

      if (res.ok) {
        setBeneficiaries(prev => prev.filter(b => b.id !== id));
        fetchData();
      } else {
        alert("Delete failed.");
      }
    } catch (err) {
      console.error("Error deleting beneficiary:", err);
    }
  };

  // Filtering
  const filteredBeneficiaries = beneficiaries.filter((b) => {
    const query = searchQuery.toLowerCase();
    const name = (b.beneficiary_name || b.father_name || b.children?.[0]?.name || "").toLowerCase();
    const parents = (b.parents_name || b.father_name || b.mother_name || "").toLowerCase();
    const address = (b.address || "").toLowerCase();
    const phone = (b.phone || "").toLowerCase();
    const email = (b.email || "").toLowerCase();
    const aadhar = (b.aadhar_number || b.father_aadhar_number || "").toLowerCase();
    const causeType = b.cause_type || (b.causes_donated?.[0] ? detectCauseType(b.causes_donated[0]) : "other");

    const matchesQuery = name.includes(query) || parents.includes(query) || address.includes(query) || phone.includes(query) || email.includes(query) || aadhar.includes(query);
    const matchesTab = activeTabFilter === "ALL" || causeType === activeTabFilter;
    const vStatus = getVerificationStatus(b);
    const matchesVerification = verificationFilter === "ALL" || vStatus === verificationFilter;

    return matchesQuery && matchesTab && matchesVerification;
  });

  // Calculate quick stats
  const totalCount = beneficiaries.length;
  const pendingVerifyCount = beneficiaries.filter(b => getVerificationStatus(b) === "Pending").length;
  const verifiedCount = beneficiaries.filter(b => getVerificationStatus(b) === "Verified").length;
  const rejectedCount = beneficiaries.filter(b => getVerificationStatus(b) === "Rejected").length;
  const womenCareCount = beneficiaries.filter(b => (b.cause_type === "women_care" || detectCauseType(b.causes_donated?.[0] || "") === "women_care")).length;
  const birthdayCount = beneficiaries.filter(b => (b.cause_type === "birthday" || detectCauseType(b.causes_donated?.[0] || "") === "birthday")).length;
  const studyKitCount = beneficiaries.filter(b => (b.cause_type === "studykit" || detectCauseType(b.causes_donated?.[0] || "") === "studykit")).length;
  const foodCount = beneficiaries.filter(b => (b.cause_type === "food" || detectCauseType(b.causes_donated?.[0] || "") === "food")).length;
  const aadharCount = beneficiaries.filter(b => !!(b.aadhar_number || b.aadhar_upload_url || b.father_aadhar_number || b.father_aadhar_upload_url)).length;

  if (!isAdmin) {
    return (
      <div className="min-h-screen bg-[#070b09] flex items-center justify-center text-white">
        <p className="text-zinc-400">Verifying session credentials...</p>
      </div>
    );
  }

  const currentConfig = CAUSE_CONFIG[formCauseType];

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#070b09] text-gray-900 dark:text-gray-100 py-10 px-4 sm:px-6 lg:px-8 text-left">
      <div className="max-w-7xl mx-auto space-y-8">
        
        {/* Header Section */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 border-b border-gray-200 dark:border-zinc-800/80 pb-6">
          <div>
            <div className="flex items-center gap-2.5">
              <span className="px-3 py-1 bg-emerald-500/10 text-[#1E4D2B] dark:text-[#52c47c] border border-emerald-500/20 text-xs font-black uppercase rounded-full">
                Beneficiaries Management
              </span>
            </div>
            <h1 className="text-3xl font-black text-[#1E4D2B] dark:text-[#52c47c] tracking-tight mt-2">
              Beneficiaries Registry Room
            </h1>
            <p className="mt-1 text-sm text-gray-500 dark:text-gray-400">
              Cause-specific registration forms for Women Care, Birthday Celebrations, Study Kits, Food Packets, and general relief.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3 self-start">
            <a
              href={isVolunteer ? "/volunteer/profile" : "/admin"}
              className="px-5 py-2.5 bg-gray-200 dark:bg-zinc-800 hover:bg-gray-300 dark:hover:bg-zinc-700 text-gray-800 dark:text-white font-bold text-xs rounded-xl shadow transition-all cursor-pointer flex items-center gap-1.5"
            >
              ← Back to Dashboard
            </a>
            <a
              href="/attendance?tab=study"
              className="px-4 py-2.5 bg-blue-600 hover:bg-blue-700 text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer flex items-center gap-1.5"
            >
              <span>📚 Study Kit Class Attendance (Online/Offline) ↗</span>
            </a>
            <button
              onClick={handleStartAdd}
              className="px-5 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white font-bold text-xs rounded-xl shadow-lg transition-all cursor-pointer flex items-center gap-1.5"
            >
              <svg className="h-4 w-4 stroke-[2.5]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
              </svg>
              <span>+ Add Beneficiary</span>
            </button>
            {!isVolunteer && (
              <button
                type="button"
                disabled={filteredBeneficiaries.length === 0}
                onClick={() =>
                  exportBeneficiariesPDF(
                    filteredBeneficiaries,
                    `Cause: ${activeTabFilter} | Status: ${verificationFilter}`
                  )
                }
                className="px-4 py-2.5 bg-red-650 hover:bg-red-700 disabled:opacity-40 text-white font-bold text-xs rounded-xl shadow transition-all cursor-pointer flex items-center gap-1.5"
                title="Admin-only: Download Beneficiaries Registry as PDF"
              >
                <span>📄 Download PDF</span>
              </button>
            )}
          </div>
        </div>

        {/* Stats Grid */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3.5">
          <div className="bg-white dark:bg-[#101412] p-4 rounded-2xl border border-gray-150/45 dark:border-zinc-850">
            <span className="text-[10px] font-black text-gray-400 dark:text-zinc-500 uppercase tracking-widest block">Total</span>
            <span className="text-2xl font-black text-[#1E4D2B] dark:text-[#52c47c] block mt-1">{totalCount}</span>
          </div>
          <div className="bg-white dark:bg-[#101412] p-4 rounded-2xl border border-gray-150/45 dark:border-zinc-850">
            <span className="text-[10px] font-black text-pink-500 uppercase tracking-widest block">🌸 Women Care</span>
            <span className="text-2xl font-black text-pink-600 dark:text-pink-400 block mt-1">{womenCareCount}</span>
          </div>
          <div className="bg-white dark:bg-[#101412] p-4 rounded-2xl border border-gray-150/45 dark:border-zinc-850">
            <span className="text-[10px] font-black text-blue-500 uppercase tracking-widest block">📚 Study Kits</span>
            <div className="flex items-baseline justify-between gap-2 mt-1">
              <span className="text-2xl font-black text-blue-600 dark:text-blue-400">{studyKitCount}</span>
              <a
                href="/attendance?tab=study"
                className="text-[10px] font-black text-blue-500 hover:underline"
              >
                Class Attendance ↗
              </a>
            </div>
          </div>
          <div className="bg-white dark:bg-[#101412] p-4 rounded-2xl border border-gray-150/45 dark:border-zinc-850">
            <span className="text-[10px] font-black text-amber-500 uppercase tracking-widest block">🎂 Birthday</span>
            <span className="text-2xl font-black text-amber-600 dark:text-amber-400 block mt-1">{birthdayCount}</span>
          </div>
          <div className="bg-white dark:bg-[#101412] p-4 rounded-2xl border border-gray-150/45 dark:border-zinc-850">
            <span className="text-[10px] font-black text-emerald-500 uppercase tracking-widest block">🍲 Food Packets</span>
            <span className="text-2xl font-black text-emerald-600 dark:text-emerald-400 block mt-1">{foodCount}</span>
          </div>
          <div className="bg-white dark:bg-[#101412] p-4 rounded-2xl border border-gray-150/45 dark:border-zinc-850">
            <span className="text-[10px] font-black text-gray-400 dark:text-zinc-500 uppercase tracking-widest block">Admin Verified</span>
            <span className="text-2xl font-black text-[#1E4D2B] dark:text-[#52c47c] block mt-1">{verifiedCount}</span>
            <span className="text-[10px] text-amber-500 font-bold block mt-0.5">
              {pendingVerifyCount > 0 ? `⏳ ${pendingVerifyCount} Pending` : `Aadhaar: ${aadharCount}`}
            </span>
          </div>
        </div>

        {/* Pending Verification Notice Banner */}
        {pendingVerifyCount > 0 && (
          <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="space-y-0.5">
              <p className="text-xs font-black text-amber-600 dark:text-amber-400 uppercase tracking-wider flex items-center gap-1.5">
                <span>⏳</span>
                <span>
                  {pendingVerifyCount} Beneficiary {pendingVerifyCount === 1 ? "Record" : "Records"} Pending Admin Verification
                </span>
              </p>
              <p className="text-xs text-gray-600 dark:text-zinc-300">
                {isVolunteer
                  ? "Beneficiaries added by volunteers stay in Pending status until verified from the Admin's end."
                  : "Review volunteer-submitted beneficiary details and proof photos, then click Verify from Admin's end."}
              </p>
            </div>
            {!isVolunteer && (
              <button
                type="button"
                onClick={() => setVerificationFilter(verificationFilter === "Pending" ? "ALL" : "Pending")}
                className="px-4 py-2 bg-amber-500 hover:bg-amber-600 text-black text-xs font-black rounded-xl shadow transition-all cursor-pointer shrink-0"
              >
                {verificationFilter === "Pending" ? "Show All Records" : `Review Pending (${pendingVerifyCount})`}
              </button>
            )}
          </div>
        )}

        {/* Tab Filter & Search Bar */}
        <div className="space-y-3">
          <div className="flex overflow-x-auto gap-2 pb-2 scrollbar-none snap-x border-b border-gray-200 dark:border-zinc-800">
            {[
              { id: "ALL", label: "All Beneficiaries" },
              { id: "women_care", label: "🌸 Women Care" },
              { id: "studykit", label: "📚 Study Kits" },
              { id: "birthday", label: "🎂 Birthday Celebration" },
              { id: "food", label: "🍲 Food & Nutrition" },
              { id: "other", label: "🌿 Other Causes" }
            ].map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTabFilter(tab.id)}
                className={`flex-shrink-0 px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${
                  activeTabFilter === tab.id
                    ? "bg-[#1E4D2B] dark:bg-[#52c47c] text-white dark:text-black shadow"
                    : "bg-white dark:bg-[#101412] text-gray-600 dark:text-zinc-400 border border-gray-200 dark:border-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-850"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {/* Admin Verification Status Filter */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-gray-400 dark:text-zinc-500 mr-1">
              Verification Filter:
            </span>
            {(
              [
                { id: "ALL", label: `All (${totalCount})` },
                { id: "Pending", label: `⏳ Pending Admin Approval (${pendingVerifyCount})` },
                { id: "Verified", label: `✅ Verified (${verifiedCount})` },
                { id: "Rejected", label: `❌ Rejected (${rejectedCount})` },
              ] as const
            ).map((vf) => (
              <button
                key={vf.id}
                type="button"
                onClick={() => setVerificationFilter(vf.id)}
                className={`px-3 py-1.5 rounded-lg text-[11px] font-bold transition-all cursor-pointer border ${
                  verificationFilter === vf.id
                    ? vf.id === "Pending"
                      ? "bg-amber-500 text-black border-amber-500 shadow"
                      : vf.id === "Rejected"
                      ? "bg-red-600 text-white border-red-600 shadow"
                      : "bg-[#1E4D2B] dark:bg-[#52c47c] text-white dark:text-black border-transparent shadow"
                    : "bg-white dark:bg-[#101412] text-gray-600 dark:text-zinc-400 border-gray-200 dark:border-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-850"
                }`}
              >
                {vf.label}
              </button>
            ))}
          </div>

          <div className="relative">
            <span className="absolute inset-y-0 left-0 pl-3.5 flex items-center pointer-events-none">
              <svg className="h-5 w-5 text-gray-400 dark:text-zinc-600" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </span>
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by name, parents, phone, email, address, or Aadhaar..."
              className="w-full pl-10 pr-4 py-3 bg-white dark:bg-[#101412] border border-gray-200 dark:border-zinc-800 text-sm text-gray-900 dark:text-white rounded-2xl focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
            />
          </div>
        </div>

        {/* Registry Table */}
        {loading ? (
          <div className="text-center py-20 text-gray-500 dark:text-zinc-500 flex flex-col items-center justify-center">
            <svg className="animate-spin h-8 w-8 text-[#52c47c] mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
              <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
              <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
            </svg>
            <p>Loading beneficiaries data registry...</p>
          </div>
        ) : filteredBeneficiaries.length === 0 ? (
          <div className="bg-white dark:bg-[#101412] text-center py-16 rounded-2xl border border-gray-150/40 dark:border-zinc-850">
            <svg className="mx-auto h-12 w-12 text-zinc-400 dark:text-zinc-650 mb-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.5">
              <path strokeLinecap="round" strokeLinejoin="round" d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z" />
            </svg>
            <h3 className="text-sm font-bold text-gray-700 dark:text-zinc-300">No records found</h3>
            <p className="mt-1 text-xs text-gray-500 dark:text-zinc-500">Click '+ Add Beneficiary' above to register a new beneficiary record.</p>
          </div>
        ) : (
          <div className="bg-white dark:bg-[#101412] rounded-2xl border border-gray-150/40 dark:border-zinc-850 overflow-hidden shadow">
            <div className="overflow-x-auto">
              <table className="min-w-full divide-y divide-gray-150 dark:divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-gray-100 dark:bg-zinc-900/40 text-gray-500 dark:text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Beneficiary & Cause</th>
                    <th className="px-6 py-4">Parents / Guardian</th>
                    <th className="px-6 py-4">Contact Details</th>
                    <th className="px-6 py-4">Location / Address</th>
                    <th className="px-6 py-4">Verification</th>
                    <th className="px-6 py-4">Proof Photo</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-150 dark:divide-zinc-800/80 text-sm">
                  {filteredBeneficiaries.map((b) => {
                    const causeType = b.cause_type || (b.causes_donated?.[0] ? detectCauseType(b.causes_donated[0]) : "other");
                    const cfg = CAUSE_CONFIG[causeType];
                    const displayName = b.beneficiary_name || b.children?.[0]?.name || b.father_name || "Beneficiary";
                    const displayParents = b.parents_name || b.father_name || b.mother_name || "N/A";
                    const aadharVal = b.aadhar_number || b.father_aadhar_number;
                    const aadharUrl = b.aadhar_upload_url || b.father_aadhar_upload_url;

                    return (
                      <tr key={b.id} className="hover:bg-gray-50 dark:hover:bg-zinc-900/10 transition-colors">
                        <td className="px-6 py-4">
                          <div>
                            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-black border ${cfg.badgeBg} ${cfg.badgeBorder} ${cfg.badgeText}`}>
                              {cfg.icon} {cfg.label}
                            </span>
                            <p className="font-bold text-gray-900 dark:text-white mt-1 text-sm">{displayName}</p>
                            {b.age && (
                              <p className="text-[11px] text-gray-500 dark:text-zinc-500">Age: <span className="font-semibold text-gray-700 dark:text-zinc-300">{b.age}</span></p>
                            )}
                            {(() => {
                              const evMatches = linkedEvents.filter((ev) =>
                                Array.isArray(ev?.report?.beneficiary_ids) &&
                                ev.report.beneficiary_ids.some((bid: any) => String(bid) === String(b.id))
                              );
                              if (evMatches.length === 0) return null;
                              return (
                                <div className="flex flex-wrap gap-1 mt-1.5">
                                  {evMatches.map((ev) => (
                                    <span
                                      key={ev.id}
                                      className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-[#1E4D2B] dark:text-[#52c47c] border border-emerald-500/30 text-[9px] font-black"
                                      title={`${ev.title} (${ev.start_date})`}
                                    >
                                      📅 {ev.title}
                                    </span>
                                  ))}
                                </div>
                              );
                            })()}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="font-semibold text-xs text-gray-800 dark:text-zinc-300">{displayParents}</p>
                          {b.mother_name && (
                            <p className="text-[10px] text-gray-400">Mother: {b.mother_name}</p>
                          )}
                        </td>
                        <td className="px-6 py-4">
                          <div className="space-y-0.5 text-xs">
                            {b.phone ? (
                              <a href={`tel:${b.phone}`} className="block text-emerald-600 dark:text-emerald-450 hover:underline font-bold">
                                📞 {b.phone}
                              </a>
                            ) : (
                              <span className="text-gray-400 text-[11px]">No phone</span>
                            )}
                            {b.email ? (
                              <a href={`mailto:${b.email}`} className="block text-gray-600 dark:text-zinc-400 text-[11px] hover:underline truncate max-w-[160px]">
                                ✉️ {b.email}
                              </a>
                            ) : (
                              <span className="text-gray-400 text-[11px] block">No email</span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <p className="max-w-[180px] text-gray-600 dark:text-zinc-400 text-xs line-clamp-2" title={b.address}>
                            📍 {b.address}
                          </p>
                        </td>
                        <td className="px-6 py-4">
                          {(() => {
                            const vStatus = getVerificationStatus(b);
                            const addedByVol = String(b.added_by_role || "").toLowerCase() === "volunteer";
                            const isBusy = verifyingId === b.id;

                            return (
                              <div className="space-y-2">
                                {/* Admin Verification Section */}
                                <div className="space-y-1">
                                  {vStatus === "Verified" ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-700/50 text-emerald-700 dark:text-emerald-300 text-[10px] font-black rounded-md w-fit">
                                      ✅ Verified by Admin
                                    </span>
                                  ) : vStatus === "Rejected" ? (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-700/50 text-red-700 dark:text-red-300 text-[10px] font-black rounded-md w-fit">
                                      ❌ Verification Rejected
                                    </span>
                                  ) : (
                                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-50 dark:bg-amber-950/50 border border-amber-300 dark:border-amber-700/60 text-amber-700 dark:text-amber-300 text-[10px] font-black rounded-md w-fit">
                                      ⏳ Pending Admin Verification
                                    </span>
                                  )}

                                  {addedByVol && (
                                    <span className="block text-[10px] text-blue-600 dark:text-blue-400 font-bold">
                                      Added by Volunteer{b.added_by_name ? `: ${b.added_by_name}` : ""}
                                    </span>
                                  )}

                                  {canVerifyBeneficiaries ? (
                                    <div className="flex flex-wrap items-center gap-1 pt-0.5">
                                      {vStatus !== "Verified" && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => handleVerifyAction(b, "Verified")}
                                          className="px-2.5 py-1 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-[10px] font-black rounded-lg shadow-xs cursor-pointer disabled:opacity-50 transition-colors"
                                        >
                                          {isBusy ? "..." : "✓ Verify"}
                                        </button>
                                      )}
                                      {vStatus === "Pending" && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => handleVerifyAction(b, "Rejected")}
                                          className="px-2 py-1 bg-red-50 dark:bg-red-950/40 hover:bg-red-100 dark:hover:bg-red-900/50 text-red-600 dark:text-red-300 border border-red-200 dark:border-red-800/40 text-[10px] font-bold rounded-lg cursor-pointer disabled:opacity-50 transition-colors"
                                        >
                                          Reject
                                        </button>
                                      )}
                                      {vStatus === "Verified" && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() => handleVerifyAction(b, "Pending")}
                                          className="px-2 py-0.5 text-[10px] font-bold text-gray-500 dark:text-zinc-400 hover:text-amber-500 border border-gray-200 dark:border-zinc-800 rounded-md cursor-pointer disabled:opacity-50 transition-colors"
                                          title="Revert to Pending verification"
                                        >
                                          Mark Pending
                                        </button>
                                      )}
                                    </div>
                                  ) : (
                                    vStatus === "Pending" && (
                                      <span className="block text-[9px] text-gray-400 dark:text-zinc-500 italic">
                                        Waiting for Admin to verify
                                      </span>
                                    )
                                  )}
                                </div>

                                {/* Aadhaar Document Indicator */}
                                <div className="pt-1 border-t border-gray-100 dark:border-zinc-800/70">
                                  {aadharVal || aadharUrl ? (
                                    <div className="space-y-0.5">
                                      <span className="text-[10px] font-bold text-emerald-600 dark:text-emerald-400 block">
                                        🪪 Aadhaar Provided
                                      </span>
                                      {aadharVal && <span className="text-[10px] text-gray-500 dark:text-zinc-400 block font-mono">{aadharVal}</span>}
                                      {aadharUrl && (
                                        <a href={aadharUrl} target="_blank" rel="noreferrer" className="text-[10px] text-blue-500 hover:underline block font-bold">
                                          View Doc ↗
                                        </a>
                                      )}
                                    </div>
                                  ) : (
                                    <span className="text-[10px] text-gray-400 italic">Aadhaar: Optional</span>
                                  )}
                                </div>
                              </div>
                            );
                          })()}
                        </td>
                        <td className="px-6 py-4">
                          {(() => {
                            const pics = getBeneficiaryPics(b);
                            if (pics.length === 0) {
                              return <span className="text-[10px] text-red-400 font-bold">Missing</span>;
                            }
                            const latestPic = pics[0];
                            const dateDisplay = formatDateLabel(latestPic.date, latestPic.month, latestPic.uploaded_at);
                            return (
                              <button
                                type="button"
                                onClick={() => {
                                  setViewing(b);
                                  setModalVerifyNote(b.verification_notes || "");
                                }}
                                className="group flex items-center gap-2 text-left cursor-pointer"
                                title="Click to view all uploaded photos"
                              >
                                <div className="relative h-12 w-16 rounded-lg overflow-hidden border border-gray-200 dark:border-zinc-800 shadow-xs group-hover:scale-105 transition-transform shrink-0">
                                  <img src={latestPic.url} alt="Proof" className="object-cover w-full h-full" />
                                  {pics.length > 1 && (
                                    <span className="absolute bottom-0.5 right-0.5 px-1.5 py-0.5 bg-black/80 text-[#52c47c] text-[9px] font-black rounded">
                                      +{pics.length - 1}
                                    </span>
                                  )}
                                </div>
                                <div className="text-[10px] leading-tight">
                                  <span className="font-black text-[#1E4D2B] dark:text-[#52c47c] block">
                                    {pics.length} {pics.length === 1 ? "Photo" : "Photos"}
                                  </span>
                                  {dateDisplay && (
                                    <span className="text-gray-500 dark:text-zinc-400 block">
                                      {dateDisplay}
                                    </span>
                                  )}
                                </div>
                              </button>
                            );
                          })()}
                        </td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              onClick={() => {
                                setViewing(b);
                                setModalVerifyNote(b.verification_notes || "");
                              }}
                              className="p-1.5 text-blue-500 hover:bg-blue-50 dark:hover:bg-blue-950/20 rounded-lg transition-colors cursor-pointer"
                              title="View full record"
                            >
                              <svg className="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 11-6 0 3 3 0 016 0z" />
                                <path strokeLinecap="round" strokeLinejoin="round" d="M2.458 12C3.732 7.943 7.523 5 12 5c4.478 0 8.268 2.943 9.542 7-1.274 4.057-5.064 7-9.542 7-4.477 0-8.268-2.943-9.542-7z" />
                              </svg>
                            </button>
                            <button
                              onClick={() => handleStartEdit(b)}
                              className="p-1.5 text-amber-500 hover:bg-amber-50 dark:hover:bg-amber-950/20 rounded-lg transition-colors cursor-pointer"
                              title="Edit record"
                            >
                              <svg className="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                              </svg>
                            </button>
                            {!isVolunteer && (
                              <button
                                onClick={() => handleDelete(b.id)}
                                className="p-1.5 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/20 rounded-lg transition-colors cursor-pointer"
                                title="Delete record"
                              >
                                <svg className="h-4.5 w-4.5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2">
                                  <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                </svg>
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* View Modal Overlay */}
        <AnimatePresence>
          {viewing && (
            <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white dark:bg-[#0c0f0d] text-gray-900 dark:text-gray-100 rounded-3xl p-6 sm:p-8 max-w-2xl w-full border border-gray-150 dark:border-zinc-800 shadow-2xl relative scrollbar-none max-h-[90vh] overflow-y-auto text-left"
              >
                <button
                  onClick={() => setViewing(null)}
                  className="absolute top-5 right-5 text-gray-400 dark:text-zinc-500 hover:text-gray-700 dark:hover:text-white p-1 rounded-full cursor-pointer"
                >
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>

                {(() => {
                  const causeType = viewing.cause_type || (viewing.causes_donated?.[0] ? detectCauseType(viewing.causes_donated[0]) : "other");
                  const cfg = CAUSE_CONFIG[causeType];
                  const displayName = viewing.beneficiary_name || viewing.children?.[0]?.name || viewing.father_name || "Beneficiary";
                  const aadharVal = viewing.aadhar_number || viewing.father_aadhar_number;
                  const aadharUrl = viewing.aadhar_upload_url || viewing.father_aadhar_upload_url;

                  return (
                    <div className="space-y-6">
                      <div className="border-b border-gray-200 dark:border-zinc-850 pb-4">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-black border ${cfg.badgeBg} ${cfg.badgeBorder} ${cfg.badgeText}`}>
                            {cfg.icon} {cfg.label} Program
                          </span>
                          {(() => {
                            const vStatus = getVerificationStatus(viewing);
                            if (vStatus === "Verified") {
                              return (
                                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30">
                                  ✅ Verified by Admin
                                </span>
                              );
                            }
                            if (vStatus === "Rejected") {
                              return (
                                <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black bg-red-500/15 text-red-600 dark:text-red-300 border border-red-500/30">
                                  ❌ Verification Rejected
                                </span>
                              );
                            }
                            return (
                              <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-black bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/30">
                                ⏳ Pending Admin Verification
                              </span>
                            );
                          })()}
                        </div>
                        <h2 className="text-2xl font-black text-gray-900 dark:text-white mt-2">
                          {displayName}
                        </h2>
                        {viewing.age && (
                          <p className="text-xs text-gray-500 dark:text-zinc-400 mt-0.5">
                            Age: <span className="font-bold text-gray-800 dark:text-zinc-200">{viewing.age}</span>
                          </p>
                        )}
                      </div>

                      {/* Admin Verification Control Panel */}
                      {(() => {
                        const vStatus = getVerificationStatus(viewing);
                        const isBusy = verifyingId === viewing.id;
                        return (
                          <div className="p-4 rounded-2xl bg-gray-50 dark:bg-[#101412] border border-gray-200/70 dark:border-zinc-850 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h4 className="text-[10px] font-black text-[#52c47c] uppercase tracking-wider">
                                Admin Verification Details
                              </h4>
                              {viewing.added_by_role && (
                                <span className="text-[10px] font-bold text-blue-600 dark:text-blue-400">
                                  Added by {viewing.added_by_role === "volunteer" ? "Volunteer" : "Admin"}
                                  {viewing.added_by_name ? ` (${viewing.added_by_name})` : ""}
                                </span>
                              )}
                            </div>

                            {viewing.verified_by && vStatus !== "Pending" && (
                              <p className="text-xs text-gray-600 dark:text-zinc-300">
                                Reviewed by <span className="font-bold">{viewing.verified_by}</span>
                                {viewing.verified_at ? ` on ${new Date(viewing.verified_at).toLocaleString()}` : ""}
                              </p>
                            )}

                            {viewing.verification_notes && (
                              <p className="text-xs text-gray-500 dark:text-zinc-400 italic">
                                Note: {viewing.verification_notes}
                              </p>
                            )}

                            {canVerifyBeneficiaries ? (
                              <div className="space-y-2 pt-1 border-t border-gray-200/60 dark:border-zinc-800">
                                <input
                                  type="text"
                                  value={modalVerifyNote}
                                  onChange={(e) => setModalVerifyNote(e.target.value)}
                                  placeholder="Optional admin verification note..."
                                  className="w-full px-3 py-2 bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-xs text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                                />
                                <div className="flex flex-wrap gap-2">
                                  <button
                                    type="button"
                                    disabled={isBusy || vStatus === "Verified"}
                                    onClick={() => handleVerifyAction(viewing, "Verified", modalVerifyNote || viewing.verification_notes || "")}
                                    className="px-4 py-2 bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-40 text-white text-xs font-black rounded-xl cursor-pointer transition-colors"
                                  >
                                    {isBusy ? "Updating..." : "✓ Verify Beneficiary"}
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy || vStatus === "Pending"}
                                    onClick={() => handleVerifyAction(viewing, "Pending", modalVerifyNote || viewing.verification_notes || "")}
                                    className="px-3.5 py-2 bg-amber-500/15 hover:bg-amber-500/25 disabled:opacity-40 text-amber-600 dark:text-amber-300 border border-amber-500/30 text-xs font-bold rounded-xl cursor-pointer transition-colors"
                                  >
                                    ⏳ Mark Pending
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy || vStatus === "Rejected"}
                                    onClick={() => handleVerifyAction(viewing, "Rejected", modalVerifyNote || viewing.verification_notes || "")}
                                    className="px-3.5 py-2 bg-red-500/15 hover:bg-red-500/25 disabled:opacity-40 text-red-600 dark:text-red-300 border border-red-500/30 text-xs font-bold rounded-xl cursor-pointer transition-colors"
                                  >
                                    ✕ Reject
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <p className="text-[11px] text-amber-600 dark:text-amber-400 font-bold">
                                🔒 Only Admin can verify or change verification status from the Admin panel.
                              </p>
                            )}
                          </div>
                        );
                      })()}

                      {/* Details Grid */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="p-4 bg-gray-50 dark:bg-[#101412] rounded-2xl border border-gray-200/50 dark:border-zinc-850 space-y-2">
                          <h4 className="text-[10px] font-black text-[#52c47c] uppercase tracking-wider">Family / Guardian</h4>
                          <p className="text-sm font-bold text-gray-900 dark:text-white">
                            {viewing.parents_name || viewing.father_name || "Not provided"}
                          </p>
                          {viewing.mother_name && (
                            <p className="text-xs text-gray-500">Mother: {viewing.mother_name}</p>
                          )}
                        </div>

                        <div className="p-4 bg-gray-50 dark:bg-[#101412] rounded-2xl border border-gray-200/50 dark:border-zinc-850 space-y-2">
                          <h4 className="text-[10px] font-black text-[#52c47c] uppercase tracking-wider">Aadhaar Credentials</h4>
                          <p className="text-sm font-mono font-bold text-gray-900 dark:text-white">
                            {aadharVal || "Not provided"}
                          </p>
                          {aadharUrl && (
                            <a
                              href={aadharUrl}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center text-xs font-bold text-blue-500 hover:underline"
                            >
                              Open Aadhaar Card Document ↗
                            </a>
                          )}
                        </div>
                      </div>

                      {/* Contact Info (Universal) */}
                      <div className="p-4 bg-gray-50 dark:bg-[#101412] rounded-2xl border border-gray-200/50 dark:border-zinc-850 space-y-3">
                        <h4 className="text-[10px] font-black text-gray-400 dark:text-zinc-500 uppercase tracking-widest">Contact Information</h4>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-sm">
                          <div>
                            <span className="text-[10px] text-gray-400 block font-bold">Phone Number</span>
                            <a href={`tel:${viewing.phone}`} className="font-bold text-emerald-600 dark:text-emerald-450 hover:underline">
                              📞 {viewing.phone || "N/A"}
                            </a>
                          </div>
                          <div>
                            <span className="text-[10px] text-gray-400 block font-bold">Email ID</span>
                            <a href={`mailto:${viewing.email}`} className="font-bold text-gray-800 dark:text-zinc-200 hover:underline">
                              ✉️ {viewing.email || "N/A"}
                            </a>
                          </div>
                        </div>
                        <div>
                          <span className="text-[10px] text-gray-400 block font-bold">Physical Address</span>
                          <p className="text-xs text-gray-700 dark:text-zinc-300 mt-0.5 whitespace-pre-line">
                            📍 {viewing.address}
                          </p>
                        </div>
                      </div>

                      {/* Handover Proof Pictures Gallery */}
                      {(() => {
                        const pics = getBeneficiaryPics(viewing);
                        return (
                          <div>
                            <div className="flex items-center justify-between gap-2 mb-2.5">
                              <h4 className="text-[10px] font-black text-gray-400 dark:text-zinc-500 uppercase tracking-widest">
                                Handover / Monthly Benefit Pictures ({pics.length})
                              </h4>
                              <button
                                type="button"
                                onClick={() => {
                                  const target = viewing;
                                  setViewing(null);
                                  handleStartEdit(target);
                                }}
                                className="px-2.5 py-1 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-[10px] font-bold rounded-lg transition-colors cursor-pointer"
                              >
                                + Add More Monthly Pics
                              </button>
                            </div>
                            {pics.length > 0 ? (
                              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                {pics.map((pic, idx) => (
                                  <div
                                    key={`${pic.url}-${idx}`}
                                    className="rounded-2xl overflow-hidden border border-gray-200 dark:border-zinc-850 bg-gray-50 dark:bg-[#101412] shadow-sm flex flex-col"
                                  >
                                    <a
                                      href={pic.url}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="relative aspect-video w-full overflow-hidden block group"
                                    >
                                      <img
                                        src={pic.url}
                                        alt={`Handover proof ${idx + 1}`}
                                        className="object-cover w-full h-full group-hover:scale-105 transition-transform"
                                      />
                                      <span className="absolute top-2 left-2 px-2 py-0.5 bg-black/75 text-white text-[10px] font-bold rounded-md">
                                        #{idx + 1}
                                      </span>
                                      {formatDateLabel(pic.date, pic.month, pic.uploaded_at) && (
                                        <span className="absolute bottom-2 left-2 px-2 py-0.5 bg-[#1E4D2B]/90 text-[#52c47c] text-[10px] font-black rounded-md">
                                          📅 {formatDateLabel(pic.date, pic.month, pic.uploaded_at)}
                                        </span>
                                      )}
                                    </a>
                                    {(pic.cause || pic.note) && (
                                      <div className="px-3 py-2 text-[11px] space-y-0.5 border-t border-gray-200/70 dark:border-zinc-850">
                                        {pic.cause && (
                                          <p className="font-bold text-gray-800 dark:text-zinc-200 truncate">{pic.cause}</p>
                                        )}
                                        {pic.note && (
                                          <p className="text-gray-500 dark:text-zinc-400 text-[10px]">{pic.note}</p>
                                        )}
                                      </div>
                                    )}
                                  </div>
                                ))}
                              </div>
                            ) : (
                              <p className="text-xs text-red-400 italic">No handover photo recorded.</p>
                            )}
                          </div>
                        );
                      })()}

                      {/* Causes */}
                      {viewing.causes_donated && viewing.causes_donated.length > 0 && (
                        <div>
                          <h4 className="text-[10px] font-black text-gray-400 dark:text-zinc-500 uppercase tracking-widest mb-2">Associated Causes</h4>
                          <div className="flex flex-wrap gap-1.5">
                            {viewing.causes_donated.map((c, i) => (
                              <span key={i} className="px-2.5 py-1 bg-gray-100 dark:bg-zinc-850 text-gray-800 dark:text-zinc-200 rounded-lg text-xs font-bold border border-gray-200 dark:border-zinc-800">
                                {c}
                              </span>
                            ))}
                          </div>
                        </div>
                      )}

                      {/* Events Benefited In */}
                      {(() => {
                        const evMatches = linkedEvents.filter((ev) =>
                          Array.isArray(ev?.report?.beneficiary_ids) &&
                          ev.report.beneficiary_ids.some((bid: any) => String(bid) === String(viewing.id))
                        );
                        const myAttendanceLogs = studyAttendanceRecords.filter(
                          (r) => String(r.beneficiary_id) === String(viewing.id)
                        );
                        if (evMatches.length === 0 && myAttendanceLogs.length === 0) return null;
                        return (
                          <div className="space-y-4">
                            {evMatches.length > 0 && (
                              <div>
                                <h4 className="text-[10px] font-black text-[#1E4D2B] dark:text-[#52c47c] uppercase tracking-widest mb-2">
                                  Events Benefited In ({evMatches.length})
                                </h4>
                                <div className="space-y-1.5">
                                  {evMatches.map((ev) => (
                                    <div
                                      key={ev.id}
                                      className="px-3 py-2 rounded-xl bg-emerald-500/10 border border-emerald-500/25 flex flex-wrap items-center justify-between gap-2 text-xs"
                                    >
                                      <div>
                                        <span className="font-black text-gray-900 dark:text-white">📅 {ev.title}</span>
                                        <span className="text-[10px] text-gray-500 dark:text-zinc-400 ml-2">
                                          ({ev.category || "Event"} • {ev.start_date}
                                          {ev.end_date && ev.end_date !== ev.start_date ? ` → ${ev.end_date}` : ""})
                                        </span>
                                      </div>
                                      {Array.isArray(ev?.report?.causes_covered) && ev.report.causes_covered.length > 0 && (
                                        <span className="text-[10px] font-bold text-[#1E4D2B] dark:text-[#52c47c]">
                                          Causes: {ev.report.causes_covered.join(", ")}
                                        </span>
                                      )}
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            {myAttendanceLogs.length > 0 && (
                              <div>
                                <div className="flex items-center justify-between mb-2">
                                  <h4 className="text-[10px] font-black text-blue-600 dark:text-blue-400 uppercase tracking-widest">
                                    Event &amp; Class Attendance Logs ({myAttendanceLogs.length})
                                  </h4>
                                  <a
                                    href="/attendance?tab=study"
                                    className="text-[10px] font-bold text-blue-500 hover:underline"
                                  >
                                    Manage Attendance ↗
                                  </a>
                                </div>
                                <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                                  {myAttendanceLogs.map((att) => (
                                    <div
                                      key={att.id}
                                      className="px-3 py-2 rounded-xl bg-blue-500/10 border border-blue-500/25 flex flex-wrap items-center justify-between gap-2 text-xs"
                                    >
                                      <div>
                                        <span className="font-black text-gray-900 dark:text-white">
                                          {att.event_title
                                            ? `📅 ${att.event_title}${att.event_day_label ? ` (${att.event_day_label})` : ""}`
                                            : `📚 ${att.class_topic || "Study Kit Class"}`}
                                        </span>
                                        <span className="text-[10px] text-gray-500 dark:text-zinc-400 ml-2">
                                          {att.date} • {att.mode === "Online" ? "💻 Online" : "🏫 Offline"}
                                        </span>
                                      </div>
                                      <span
                                        className={`px-2 py-0.5 rounded text-[10px] font-black ${
                                          att.status === "Present"
                                            ? "bg-emerald-500/20 text-emerald-700 dark:text-emerald-300"
                                            : att.status === "Late"
                                            ? "bg-amber-500/20 text-amber-700 dark:text-amber-300"
                                            : att.status === "Excused"
                                            ? "bg-blue-500/20 text-blue-700 dark:text-blue-300"
                                            : "bg-red-500/20 text-red-700 dark:text-red-300"
                                        }`}
                                      >
                                        {att.status}
                                      </span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </div>
                        );
                      })()}

                      {!isVolunteer && (
                        <div className="pt-4 border-t border-gray-200 dark:border-zinc-850 flex flex-wrap justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => exportSingleBeneficiaryPDF(viewing)}
                            className="px-4 py-2 bg-red-650 hover:bg-red-700 text-white text-xs font-bold rounded-xl cursor-pointer transition-colors flex items-center gap-1.5"
                          >
                            <span>📄 Download Profile PDF</span>
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Add/Edit Dynamic Modal Overlay */}
        <AnimatePresence>
          {showForm && (
            <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white dark:bg-[#0c0f0d] text-gray-900 dark:text-gray-100 rounded-3xl p-6 sm:p-8 max-w-3xl w-full border border-gray-150 dark:border-zinc-800 shadow-2xl relative scrollbar-none max-h-[90vh] overflow-y-auto text-left"
              >
                <button
                  onClick={handleCancelForm}
                  className="absolute top-5 right-5 text-gray-400 dark:text-zinc-500 hover:text-gray-700 dark:hover:text-white p-1 rounded-full cursor-pointer"
                >
                  <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>

                <div className="border-b border-gray-200 dark:border-zinc-850 pb-4 mb-6">
                  <h2 className="text-2xl font-black text-gray-900 dark:text-white">
                    {editing ? "Modify Beneficiary Record" : "Register Underprivileged Beneficiary"}
                  </h2>
                  <p className="text-xs text-gray-500 dark:text-zinc-400 mt-1">
                    Fill in the form according to the cause category selected below.
                  </p>
                </div>

                <form onSubmit={handleSubmit} className="space-y-6">
                  
                  {/* STEP 1: CAUSE SELECTION */}
                  <div className="space-y-3 p-4 bg-gray-50 dark:bg-[#101412] rounded-2xl border border-gray-200 dark:border-zinc-850">
                    <label className="block text-[11px] font-black uppercase tracking-wider text-[#1E4D2B] dark:text-[#52c47c]">
                      1. Select Cause / Program Type *
                    </label>

                    {/* Quick Cause Type Pills */}
                    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2">
                      {(Object.keys(CAUSE_CONFIG) as CauseType[]).map((typeKey) => {
                        const cfg = CAUSE_CONFIG[typeKey];
                        const isSelected = formCauseType === typeKey;
                        return (
                          <button
                            key={typeKey}
                            type="button"
                            onClick={() => {
                              setFormCauseType(typeKey);
                              const matchedCause = causes.find(c => detectCauseType(c.title || c.category) === typeKey);
                              if (matchedCause) {
                                setFormSelectedCauseTitle(matchedCause.title);
                                setFormCausesDonated([matchedCause.title]);
                              }
                            }}
                            className={`p-2.5 rounded-xl border text-xs font-bold text-center transition-all cursor-pointer flex flex-col items-center justify-center gap-1 ${
                              isSelected
                                ? "bg-[#1E4D2B] dark:bg-[#52c47c] text-white dark:text-black border-transparent shadow-md scale-[1.02]"
                                : "bg-white dark:bg-zinc-950 text-gray-700 dark:text-zinc-300 border-gray-200 dark:border-zinc-800 hover:bg-gray-100 dark:hover:bg-zinc-850"
                            }`}
                          >
                            <span className="text-lg">{cfg.icon}</span>
                            <span className="leading-tight">{cfg.label}</span>
                          </button>
                        );
                      })}
                    </div>

                    {/* Specific Cause Linker Dropdown */}
                    <div className="pt-2">
                      <label className="block text-[10px] font-bold text-gray-500 dark:text-zinc-400 mb-1">
                        Select Specific Cause Campaign (Optional linkage):
                      </label>
                      <select
                        value={formSelectedCauseTitle}
                        onChange={(e) => handleSelectCauseDropdown(e.target.value)}
                        className="w-full px-3.5 py-2.5 bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-xs text-gray-900 dark:text-white focus:outline-none"
                      >
                        <option value="">-- Choose Campaign (Auto sets form type) --</option>
                        {causes.map((c) => (
                          <option key={c.id} value={c.title}>
                            {c.title} ({c.category})
                          </option>
                        ))}
                      </select>
                    </div>

                    {/* Multi-Cause Selector for Monthly Recurring Benefits */}
                    {causes.length > 0 && (
                      <div className="pt-1">
                        <label className="block text-[10px] font-bold text-gray-500 dark:text-zinc-400 mb-1.5">
                          Associated Causes Given (Optional - tap to select multiple):
                        </label>
                        <div className="flex flex-wrap gap-1.5 max-h-24 overflow-y-auto pr-1">
                          {causes.map((c) => {
                            const active = formCausesDonated.includes(c.title);
                            return (
                              <button
                                key={c.id}
                                type="button"
                                onClick={() => handleToggleCause(c.title)}
                                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold border transition-all cursor-pointer ${
                                  active
                                    ? "bg-[#1E4D2B] dark:bg-[#52c47c] text-white dark:text-black border-transparent"
                                    : "bg-white dark:bg-zinc-950 text-gray-600 dark:text-zinc-400 border-gray-200 dark:border-zinc-800 hover:border-[#52c47c]/50"
                                }`}
                              >
                                {active ? "✓ " : "+ "}
                                {c.title}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* STEP 2: CAUSE-SPECIFIC BENEFICIARY DETAILS */}
                  <div className="space-y-4 p-4 bg-gray-50/50 dark:bg-[#101412] rounded-2xl border border-gray-200 dark:border-zinc-850">
                    <div className="flex items-center justify-between border-b border-gray-200/60 dark:border-zinc-800/60 pb-2">
                      <h3 className="text-xs font-black uppercase tracking-wider text-[#1E4D2B] dark:text-[#52c47c]">
                        2. {currentConfig.icon} {currentConfig.label} Beneficiary Information
                      </h3>
                      <span className="text-[10px] text-gray-400 font-bold">
                        Form dynamically adjusted
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Dynamic Primary Field */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase tracking-wider mb-1">
                          {currentConfig.primaryFieldLabel} <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="text"
                          required
                          value={formBeneficiaryName}
                          onChange={(e) => setFormBeneficiaryName(e.target.value)}
                          placeholder={currentConfig.primaryPlaceholder}
                          className="w-full px-4 py-2.5 bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                        />
                      </div>

                      {/* Age Field */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase tracking-wider mb-1">
                          Age {currentConfig.ageRequired ? <span className="text-red-500">*</span> : <span className="text-gray-400 font-normal text-[10px]">(Optional)</span>}
                        </label>
                        <input
                          type="text"
                          required={currentConfig.ageRequired}
                          value={formAge}
                          onChange={(e) => setFormAge(e.target.value)}
                          placeholder="e.g. 14 Years"
                          className="w-full px-4 py-2.5 bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                        />
                      </div>

                      {/* Parents / Guardian Name Field */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase tracking-wider mb-1">
                          Parents / Guardian Name {currentConfig.parentsRequired ? <span className="text-red-500">*</span> : <span className="text-gray-400 font-normal text-[10px]">(Optional)</span>}
                        </label>
                        <input
                          type="text"
                          required={currentConfig.parentsRequired}
                          value={formParentsName}
                          onChange={(e) => setFormParentsName(e.target.value)}
                          placeholder="e.g. Ramesh Kumar / Geeta Devi"
                          className="w-full px-4 py-2.5 bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                        />
                      </div>

                      {/* Aadhaar Number Field (Optional for all causes) */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase tracking-wider mb-1">
                          Aadhaar Number <span className="text-gray-400 font-normal text-[10px]">(Optional)</span>
                        </label>
                        <input
                          type="text"
                          value={formAadharNumber}
                          onChange={(e) => setFormAadharNumber(e.target.value)}
                          placeholder="12-digit Aadhaar number"
                          maxLength={12}
                          className="w-full px-4 py-2.5 bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                        />
                      </div>
                    </div>

                    {/* Aadhaar Document Upload (Optional for all causes) */}
                    <div className="pt-2">
                      <label className="block text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase tracking-wider mb-1">
                        Aadhaar Card Document <span className="text-gray-400 font-normal text-[10px]">(Optional)</span>
                      </label>
                      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center">
                        <input
                          type="file"
                          accept="image/*,application/pdf"
                          onChange={(e) => handleUpload(e, "aadhar_file")}
                          className="block w-full text-xs text-zinc-500 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-semibold file:bg-gray-150 dark:file:bg-zinc-900 file:text-gray-700 dark:file:text-zinc-300 hover:file:bg-gray-200 dark:hover:file:bg-zinc-800 cursor-pointer"
                        />
                        {uploadingField === "aadhar_file" && (
                          <span className="text-xs text-amber-500 font-bold animate-pulse shrink-0">Uploading...</span>
                        )}
                        {formAadharUploadUrl && (
                          <a
                            href={formAadharUploadUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-xs font-bold text-[#52c47c] shrink-0 hover:underline flex items-center gap-1"
                          >
                            ✓ Document uploaded (View)
                          </a>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* STEP 3: UNIVERSAL CONTACT & PICTURE DETAILS */}
                  <div className="space-y-4 p-4 bg-emerald-50/30 dark:bg-[#101412] rounded-2xl border border-emerald-200/50 dark:border-zinc-850">
                    <div className="border-b border-emerald-200/40 dark:border-zinc-800/60 pb-2">
                      <h3 className="text-xs font-black uppercase tracking-wider text-[#1E4D2B] dark:text-[#52c47c]">
                        3. Contact & Verification Details <span className="text-red-500">*</span>
                      </h3>
                    </div>

                    {/* Verification Status Notice / Admin Control */}
                    {isVolunteer ? (
                      <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-xs text-amber-700 dark:text-amber-300 space-y-1">
                        <p className="font-black uppercase tracking-wider text-[10px]">
                          ⏳ Verification: Admin Approval Required
                        </p>
                        <p className="text-[11px]">
                          Records added or updated by Volunteers remain <span className="font-bold">Pending Verification</span> until verified from the Admin&apos;s end.
                        </p>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 rounded-xl bg-white dark:bg-zinc-950 border border-emerald-500/25">
                        <div>
                          <label className="block text-[10px] font-black text-[#1E4D2B] dark:text-[#52c47c] uppercase tracking-wider mb-1">
                            Admin Verification Status
                          </label>
                          <select
                            value={formVerificationStatus}
                            onChange={(e) => setFormVerificationStatus(e.target.value as VerificationStatus)}
                            className="w-full px-3 py-2 bg-gray-50 dark:bg-[#101412] border border-gray-200 dark:border-zinc-800 rounded-lg text-xs font-bold text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                          >
                            <option value="Verified">✅ Verified by Admin</option>
                            <option value="Pending">⏳ Pending Verification</option>
                            <option value="Rejected">❌ Rejected</option>
                          </select>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-gray-500 dark:text-zinc-400 uppercase tracking-wider mb-1">
                            Verification Note <span className="font-normal lowercase">(optional)</span>
                          </label>
                          <input
                            type="text"
                            value={formVerificationNotes}
                            onChange={(e) => setFormVerificationNotes(e.target.value)}
                            placeholder="e.g. Field checked & approved"
                            className="w-full px-3 py-2 bg-gray-50 dark:bg-[#101412] border border-gray-200 dark:border-zinc-800 rounded-lg text-xs text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                          />
                        </div>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {/* Phone Number (Universal Mandatory) */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase tracking-wider mb-1">
                          Phone Number <span className="text-red-500">*</span>
                        </label>
                        <input
                          type="tel"
                          required
                          value={formPhone}
                          onChange={(e) => setFormPhone(e.target.value)}
                          placeholder="e.g. +91 9876543210"
                          className="w-full px-4 py-2.5 bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                        />
                      </div>

                      {/* Email ID (Optional) */}
                      <div>
                        <label className="block text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase tracking-wider mb-1">
                          Email Address <span className="text-zinc-400 font-normal lowercase">(optional)</span>
                        </label>
                        <input
                          type="email"
                          value={formEmail}
                          onChange={(e) => setFormEmail(e.target.value)}
                          placeholder="e.g. beneficiary@example.com (optional)"
                          className="w-full px-4 py-2.5 bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                        />
                      </div>
                    </div>

                    {/* Full Address (Universal Mandatory) */}
                    <div>
                      <label className="block text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase tracking-wider mb-1">
                        Physical Residing Address <span className="text-red-500">*</span>
                      </label>
                      <textarea
                        required
                        value={formAddress}
                        onChange={(e) => setFormAddress(e.target.value)}
                        placeholder="House no, Slum/Area, Village/Town, District, State, Pincode..."
                        className="w-full h-20 px-4 py-2.5 bg-white dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-sm text-gray-900 dark:text-white focus:outline-none resize-none focus:ring-1 focus:ring-[#52c47c]"
                      />
                    </div>

                    {/* Multiple Handover / Monthly Benefit Photos Upload (Universal Mandatory) */}
                    <div className="space-y-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <label className="block text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase tracking-wider">
                          Beneficiary Handover / Monthly Benefit Photos <span className="text-red-500">*</span>
                        </label>
                        <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-[#1E4D2B] dark:text-[#52c47c] border border-emerald-500/20 text-[10px] font-black">
                          {formBenefitRecords.length} {formBenefitRecords.length === 1 ? "Photo" : "Photos"} Added
                        </span>
                      </div>

                      <p className="text-[11px] text-gray-500 dark:text-zinc-400">
                        Select date and upload multiple photos from Gallery or click a live photo using Camera. Previous photos stay saved date-wise.
                      </p>

                      {/* Benefit Date & Note Tag for upcoming upload batch */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3 bg-white dark:bg-zinc-950 rounded-xl border border-gray-200 dark:border-zinc-800">
                        <div>
                          <label className="block text-[10px] font-bold text-gray-500 dark:text-zinc-400 uppercase tracking-wider mb-1">
                            Benefit / Upload Date <span className="text-red-500">*</span>
                          </label>
                          <input
                            type="date"
                            value={formBenefitDate}
                            onChange={(e) => setFormBenefitDate(e.target.value)}
                            className="w-full px-3 py-2 bg-gray-50 dark:bg-[#101412] border border-gray-200 dark:border-zinc-800 rounded-lg text-xs text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-gray-500 dark:text-zinc-400 uppercase tracking-wider mb-1">
                            Benefit / Cause Note <span className="font-normal lowercase">(optional)</span>
                          </label>
                          <input
                            type="text"
                            value={formBenefitNote}
                            onChange={(e) => setFormBenefitNote(e.target.value)}
                            placeholder="e.g. Dec Sanitary Pads / Ration Kit"
                            className="w-full px-3 py-2 bg-gray-50 dark:bg-[#101412] border border-gray-200 dark:border-zinc-800 rounded-lg text-xs text-gray-900 dark:text-white focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                          />
                        </div>
                      </div>

                      {/* Dual Upload Picker: Camera OR Gallery */}
                      <input
                        ref={cameraInputRef}
                        type="file"
                        accept="image/*"
                        capture="environment"
                        onChange={handleDonationPicsUpload}
                        className="hidden"
                      />
                      <input
                        ref={galleryInputRef}
                        type="file"
                        accept="image/*"
                        multiple
                        onChange={handleDonationPicsUpload}
                        className="hidden"
                      />

                      <div className="flex flex-wrap items-center gap-2.5">
                        <button
                          type="button"
                          onClick={handleOpenCamera}
                          disabled={uploadingField === "donation_pic"}
                          className="px-4 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-60 text-white text-xs font-bold rounded-xl shadow transition-all cursor-pointer flex items-center gap-2"
                        >
                          <span>📷</span>
                          <span>Click Photo (Camera)</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => galleryInputRef.current?.click()}
                          disabled={uploadingField === "donation_pic"}
                          className="px-4 py-2.5 bg-white dark:bg-zinc-900 hover:bg-gray-100 dark:hover:bg-zinc-800 disabled:opacity-60 text-gray-800 dark:text-white border border-gray-300 dark:border-zinc-700 text-xs font-bold rounded-xl shadow-xs transition-all cursor-pointer flex items-center gap-2"
                        >
                          <span>🖼️</span>
                          <span>Upload from Gallery (Multi)</span>
                        </button>
                        {uploadingField === "donation_pic" && (
                          <span className="text-xs text-amber-500 font-bold animate-pulse">
                            Uploading photo(s)...
                          </span>
                        )}
                      </div>

                      {/* Uploaded Photos Gallery Grid */}
                      {formBenefitRecords.length > 0 ? (
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 pt-1">
                          {formBenefitRecords.map((item, idx) => (
                            <div
                              key={`${item.url}-${idx}`}
                              className="relative rounded-xl overflow-hidden border border-gray-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 shadow-sm flex flex-col"
                            >
                              <div className="relative aspect-video w-full overflow-hidden bg-black/5">
                                <img
                                  src={item.url}
                                  alt={`Handover preview ${idx + 1}`}
                                  className="object-cover w-full h-full"
                                />
                                <span className="absolute top-1.5 left-1.5 px-2 py-0.5 bg-black/75 text-white text-[10px] font-bold rounded">
                                  #{idx + 1}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleRemoveBenefitPic(idx)}
                                  title="Remove this photo"
                                  className="absolute top-1.5 right-1.5 h-6 w-6 rounded-full bg-red-600/90 hover:bg-red-700 text-white text-xs font-black flex items-center justify-center shadow cursor-pointer"
                                >
                                  ×
                                </button>
                                <a
                                  href={item.url}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="absolute bottom-1.5 right-1.5 px-2 py-0.5 bg-black/75 text-[#52c47c] text-[10px] font-bold rounded hover:underline"
                                >
                                  View ↗
                                </a>
                              </div>
                              <div className="p-2 space-y-1.5 border-t border-gray-100 dark:border-zinc-800">
                                <input
                                  type="date"
                                  value={item.date || (item.month ? `${item.month}-01` : "")}
                                  onChange={(e) => handleUpdateBenefitPicField(idx, "date", e.target.value)}
                                  className="w-full px-2 py-1 bg-gray-50 dark:bg-[#101412] border border-gray-200 dark:border-zinc-800 rounded text-[10px] text-gray-800 dark:text-zinc-200 focus:outline-none"
                                />
                                <input
                                  type="text"
                                  value={item.note || ""}
                                  onChange={(e) => handleUpdateBenefitPicField(idx, "note", e.target.value)}
                                  placeholder="Note / Cause for this pic..."
                                  className="w-full px-2 py-1 bg-gray-50 dark:bg-[#101412] border border-gray-200 dark:border-zinc-800 rounded text-[10px] text-gray-800 dark:text-zinc-200 focus:outline-none"
                                />
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <div className="h-20 bg-white dark:bg-zinc-950 border border-dashed border-gray-300 dark:border-zinc-800 rounded-xl flex items-center justify-center text-xs text-gray-400">
                          Click photo with Camera or select from Gallery above *
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Buttons */}
                  <div className="flex justify-end gap-3 pt-4 border-t border-gray-200 dark:border-zinc-850">
                    <button
                      type="button"
                      onClick={handleCancelForm}
                      disabled={submitting}
                      className="px-5 py-2.5 bg-gray-100 dark:bg-zinc-850 hover:bg-gray-200 dark:hover:bg-zinc-800 text-gray-700 dark:text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    <button
                      type="submit"
                      disabled={submitting || uploadingField !== null}
                      className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] disabled:bg-zinc-800 text-white text-xs font-bold rounded-xl cursor-pointer flex items-center gap-1.5 shadow-md"
                    >
                      {submitting ? (
                        <>
                          <svg className="animate-spin h-3.5 w-3.5 text-white" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
                            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
                          </svg>
                          <span>Saving Record...</span>
                        </>
                      ) : (
                        <span>Save Beneficiary Record</span>
                      )}
                    </button>
                  </div>

                </form>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

        {/* Live Camera Capture Modal (Desktop & Supported Browsers) */}
        <AnimatePresence>
          {showCameraModal && (
            <div className="fixed inset-0 z-[60] bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
              <motion.div
                initial={{ opacity: 0, scale: 0.95 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0, scale: 0.95 }}
                className="bg-white dark:bg-[#0c0f0d] text-gray-900 dark:text-gray-100 rounded-3xl p-5 max-w-lg w-full border border-gray-200 dark:border-zinc-800 shadow-2xl space-y-4"
              >
                <div className="flex items-center justify-between border-b border-gray-200 dark:border-zinc-800 pb-3">
                  <div>
                    <h3 className="text-base font-black text-gray-900 dark:text-white flex items-center gap-2">
                      <span>📷</span> Take Beneficiary Photo
                    </h3>
                    <p className="text-[11px] text-gray-500 dark:text-zinc-400">
                      Date Tag: <span className="font-bold text-[#1E4D2B] dark:text-[#52c47c]">{formatDateLabel(formBenefitDate)}</span>
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={handleCloseCameraModal}
                    className="p-1.5 rounded-full text-gray-400 hover:text-gray-700 dark:hover:text-white cursor-pointer"
                  >
                    <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>

                {cameraError ? (
                  <div className="p-4 rounded-2xl bg-red-50 dark:bg-red-950/30 border border-red-200 dark:border-red-900/40 text-xs text-red-600 dark:text-red-300 space-y-3 text-center">
                    <p>{cameraError}</p>
                    <button
                      type="button"
                      onClick={() => {
                        handleCloseCameraModal();
                        cameraInputRef.current?.click();
                      }}
                      className="px-4 py-2 bg-[#1E4D2B] text-white font-bold rounded-xl text-xs cursor-pointer"
                    >
                      Select Photo File Instead
                    </button>
                  </div>
                ) : (
                  <div className="relative aspect-video w-full bg-black rounded-2xl overflow-hidden border border-zinc-800">
                    <video
                      ref={videoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover"
                    />
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                  <button
                    type="button"
                    onClick={handleSwitchCamera}
                    className="px-3.5 py-2 bg-gray-100 dark:bg-zinc-850 hover:bg-gray-200 dark:hover:bg-zinc-800 text-gray-700 dark:text-zinc-200 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    🔄 Switch Camera
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleCloseCameraModal}
                      className="px-4 py-2 bg-gray-100 dark:bg-zinc-850 hover:bg-gray-200 dark:hover:bg-zinc-800 text-gray-700 dark:text-white text-xs font-bold rounded-xl cursor-pointer"
                    >
                      Cancel
                    </button>
                    {!cameraError && (
                      <button
                        type="button"
                        onClick={handleCaptureCameraPhoto}
                        className="px-5 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-bold rounded-xl shadow cursor-pointer flex items-center gap-1.5"
                      >
                        <span>📸</span>
                        <span>Capture & Upload</span>
                      </button>
                    )}
                  </div>
                </div>
              </motion.div>
            </div>
          )}
        </AnimatePresence>

      </div>
    </div>
  );
}
