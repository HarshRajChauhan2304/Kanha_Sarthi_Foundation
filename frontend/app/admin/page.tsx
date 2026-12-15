"use client";
import React, { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { createSession, clearAllSessions, isSessionExpired, verifyServerSession } from '@/lib/session';
import causesDataFallback from '@/data/causes.json';
import { exportDonationsPDF } from '@/lib/report-export';
import DonationReceiptModal from '@/components/DonationReceiptModal';
import {
  NGO_PERMISSION_OPTIONS,
  NgoPermission,
  NgoRoleDefinition,
} from '@/lib/ngo-roles';

// Models
interface Cause {
  id: number;
  title: string;
  price: string;
  image: string;
  video?: string;
  category: string;
}

interface Review {
  id: number;
  title: string;
  desc: string;
  author: string;
  video: string;
}

interface Blog {
  id: number;
  image: string;
  title: string;
  date: string;
  excerpt: string;
}

interface Story {
  id: number;
  url: string;
  alt: string;
}

interface Donation {
  id: number;
  name: string;
  amount: string;
  time: string;
  email?: string;
  created_at?: string;
  donation_for?: string;
  honoree?: string;
  wish?: string;
  transaction_date?: string;
  address?: string;
}

interface HighlightItem {
  id: number;
  name: string;
  role: string;
  image: string;
  quote: string;
}

interface VolunteerApplication {
  id: number;
  name: string;
  email: string;
  phone: string;
  city: string;
  motivation: string;
  skills: string[];
  created_at: string;
  status?: string;
  profile_photo?: string;
  gender?: string;
  dob?: string;
  password?: string;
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
  id_card?: Record<string, any>;
}

interface PageMediaConfig {
  key: string;
  url: string;
  title: string;
  type: string;
}

interface PageTextConfig {
  key: string;
  value: string;
  title: string;
}

interface VolunteerTask {
  id: number;
  volunteer_id: number;
  task_title: string;
  task_description: string;
  task_date: string;
  task_time: string;
  status: string;
  created_at?: string;
  assigned_money?: number;
  money_received?: number;
  money_spent?: number;
  proof_media?: string;
  feedback?: string;
  admin_verified?: boolean;
}

type TabType = "Causes" | "SpotlightCampaign" | "FestivalPopup" | "Reviews" | "Blogs" | "Stories" | "DetailedStories" | "SuccessStories" | "Donations" | "PaymentSettings" | "Beneficiaries" | "Highlights" | "Users" | "Applications" | "Tasks" | "AssignTask" | "PageMedia" | "PageTexts" | "StatsCards" | "Categories" | "RoleManagement" | "AuditLogs" | "Navbar" | "Footer" | "AdminProfile" | "StarVolunteers" | "ContactInfo" | "ContactSubmissions" | "WhatsAppCommunity" | "DonateMonthly" | "MonthlySubscriptions" | "Reminders";
type AuthMode = "signin" | "signup" | "forgot";

const KEY_MAP: Record<string, { title: string; type: string }> = {
  "home_hero": { title: "Home Page - Main Hero Background (Video/Image)", type: "video" },
  "home_hero_video": { title: "Home Page - Hero Background Video", type: "video" },
  "about_header": { title: "About Page - Top Banner Header Image", type: "image" },
  "about_vision": { title: "About Page - Our Vision Section Image", type: "image" },
  "about_mission": { title: "About Page - Our Mission Section Image", type: "image" },
  "about_team": { title: "About Page - Our Team Section Image", type: "image" },
  "about_tutorial_video": { title: "About Page - How to Donate Tutorial Video", type: "video" },
  "about_footer_banner": { title: "About Page - Footer Banner (Smiling Kids)", type: "image" },
  "home_volunteer_banner": { title: "Home Page - Volunteer Onboarding Banner", type: "image" },
  "home_education_campaign": { title: "Home Page - Education Campaign Banner", type: "image" },
  "home_birthday_campaign": { title: "Home Page - Birthday Campaign Banner", type: "image" },
  "home_trust_top_left": { title: "Home Page - Trust Section (Top-Left Image)", type: "image" },
  "home_trust_bottom_right": { title: "Home Page - Trust Section (Bottom-Right Image)", type: "image" },
  "impacts_header": { title: "Our Impact Page - Top Banner Header Image", type: "image" },
  "causes_header": { title: "Causes Page - Top Banner Header Image", type: "image" }
};

const TEXT_KEY_MAP: Record<string, { title: string }> = {
  "about_banner_title_prefix": { title: "About Page - Top Banner Title Prefix Text" },
  "about_banner_title_highlight": { title: "About Page - Top Banner Title Highlighted Text" },
  "impacts_banner_title_prefix": { title: "Our Impact Page - Top Banner Title Prefix Text" },
  "impacts_banner_title_highlight": { title: "Our Impact Page - Top Banner Title Highlighted Text" },
  "impacts_banner_subtitle": { title: "Our Impact Page - Top Banner Subtitle Text" },
  "causes_banner_title_prefix": { title: "Causes Page - Top Banner Title Prefix Text" },
  "causes_banner_title_highlight": { title: "Causes Page - Top Banner Title Highlighted Text" },
  "about_summary_text": { title: "About Page - Organization Summary Text" },
  "about_vision_title": { title: "About Page - Vision Section Title" },
  "about_vision_desc": { title: "About Page - Vision Section Description" },
  "about_mission_title": { title: "About Page - Mission Section Title" },
  "about_mission_desc": { title: "About Page - Mission Section Description" },
  "about_team_title": { title: "About Page - Team Section Title" },
  "about_team_desc": { title: "About Page - Team Section Description" },
  "about_leadership_title": { title: "About Page - Leadership Section Title" },
  "about_leadership_sub": { title: "About Page - Leadership Section Subtitle" },
  "about_volunteers_title": { title: "About Page - Volunteers Section Title" },
  "about_volunteers_sub": { title: "About Page - Volunteers Section Subtitle" },
  "about_footer_cta_title": { title: "About Page - Footer CTA Section Title" },
  "about_footer_cta_desc": { title: "About Page - Footer CTA Section Description" },
  "impacts_intro_title": { title: "Our Impact Page - Intro Title" },
  "impacts_intro_desc_1": { title: "Our Impact Page - Intro Paragraph 1" },
  "impacts_intro_desc_2": { title: "Our Impact Page - Intro Paragraph 2" },
  "impacts_intro_proof": { title: "Our Impact Page - Proof Guarantee Text" },
  "impacts_timeline_title": { title: "Our Impact Page - Timeline Heading Title" },
  "impacts_timeline_subtitle": { title: "Our Impact Page - Timeline Subtitle Text" },
  "whatsapp_community_link": { title: "Global Settings - WhatsApp Community Invitation Link" }
};

const CATEGORIES = [
  "Birthday Giving",
  "Anniversary Giving",
  "Animal",
  "Giving To The Needy",
  "Nature",
  "Memorial Giving",
  "Women Care",
  "Education"
];

export default function AdminPanelPage() {
  // Authentication states
  const [isLoggedIn, setIsLoggedIn] = useState(false);
  const [isMounted, setIsMounted] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>("signin");

  // Auth Form Inputs
  const [authUsername, setAuthUsername] = useState("");
  const [authEmail, setAuthEmail] = useState("");
  const [authPassword, setAuthPassword] = useState("");
  const [authConfirmPassword, setAuthConfirmPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authSuccess, setAuthSuccess] = useState("");

  // Tab State
  const [activeTab, setActiveTab] = useState<TabType>("Causes");

  // Highlights sub-tab state
  const [highlightSubTab, setHighlightSubTab] = useState<"directors" | "volunteers">("directors");

  // Database lists
  const [causes, setCauses] = useState<Cause[]>([]);
  const [categoriesList, setCategoriesList] = useState<any[]>([]);
  const [reviews, setReviews] = useState<Review[]>([]);
  const [blogs, setBlogs] = useState<Blog[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [detailedStories, setDetailedStories] = useState<any[]>([]);
  const [successStories, setSuccessStories] = useState<any[]>([]);
  const [donations, setDonations] = useState<Donation[]>([]);
  const [contactInfoList, setContactInfoList] = useState<any[]>([]);
  const [contactSubmissionsList, setContactSubmissionsList] = useState<any[]>([]);
  const [volApps, setVolApps] = useState<VolunteerApplication[]>([]);
  const [tasks, setTasks] = useState<VolunteerTask[]>([]);
  const [pageMedia, setPageMedia] = useState<PageMediaConfig[]>([]);
  const [pageTexts, setPageTexts] = useState<PageTextConfig[]>([]);
  const [statsCards, setStatsCards] = useState<any[]>([]);
  const [statsBreakdown, setStatsBreakdown] = useState<any | null>(null);
  const [usersList, setUsersList] = useState<any[]>([]);
  const [userSearchQuery, setUserSearchQuery] = useState("");
  const [auditLogsList, setAuditLogsList] = useState<any[]>([]);
  const [navbarConfig, setNavbarConfig] = useState<any>({
    logo: "",
    name: "",
    fontFamily: "Inter",
    fontSize: 20,
    logoSize: 104
  });
  const [footerConfig, setFooterConfig] = useState<any>({
    logo: "",
    copyrightText: "Kanha Sarthi Foundation",
    companyOverview: [],
    quickLinks: [],
    contact: { email: "", ctaText: "" },
    social: []
  });

  // Spotlight & Festival Campaign states
  const [spotlightCampaigns, setSpotlightCampaigns] = useState<any[]>([]);
  const [isSpotlightSaving, setIsSpotlightSaving] = useState(false);
  const [editingCampaign, setEditingCampaign] = useState<any | null>(null);
  const [isCampaignModalOpen, setIsCampaignModalOpen] = useState(false);
  const [isCampaignModalSaving, setIsCampaignModalSaving] = useState(false);

  const [festivalPopup, setFestivalPopup] = useState<any>({
    enabled: true,
    badge: "🎉 Special Festival Appeal",
    title: "Spread Festive Smiles With Kanha Sarthi Foundation! 🪔",
    subtitle: "Join our festive drive to distribute dry ration kits, sweets, and warm clothes to hundreds of vulnerable families and slum children.",
    image: "https://images.unsplash.com/photo-1514525253161-7a46d19cd819?w=800&auto=format&fit=crop&q=80",
    donate_text: "Donate Now & Share Joy",
    donate_url: "/donate"
  });
  const [isFestivalSaving, setIsFestivalSaving] = useState(false);

  // Donate Monthly configuration states
  const [monthlyConfigs, setMonthlyConfigs] = useState<any[]>([]);
  const [activeMonthlyId, setActiveMonthlyId] = useState<string>("education");
  const [isMonthlySaving, setIsMonthlySaving] = useState(false);

  // Reminders states (Birthdays & Monthly Renewals)
  const [birthdaysList, setBirthdaysList] = useState<any[]>([]);
  const [monthlyDonorsDueList, setMonthlyDonorsDueList] = useState<any[]>([]);
  const [remindersLoading, setRemindersLoading] = useState(false);

  // Dedicated Monthly Subscriptions & Volunteer WhatsApp Assignment states
  const [monthlySchedules, setMonthlySchedules] = useState<any[]>([]);
  const [monthlySchedulesLoading, setMonthlySchedulesLoading] = useState(false);
  const [monthlyFilterMode, setMonthlyFilterMode] = useState<"ALL" | "DUE_TODAY" | "NEXT_7">("ALL");
  const [monthlyFilterDay, setMonthlyFilterDay] = useState<string>("ALL");
  const [monthlySearch, setMonthlySearch] = useState<string>("");
  const [assigningVolMap, setAssigningVolMap] = useState<Record<string, string>>({});
  const [editingScheduleDateMap, setEditingScheduleDateMap] = useState<Record<string, string>>({});
  const [savingMonthlyActionId, setSavingMonthlyActionId] = useState<string | null>(null);

  // Task form fields states
  const [taskFormVolunteerId, setTaskFormVolunteerId] = useState<string>("");
  const [taskFormTitle, setTaskFormTitle] = useState("");
  const [taskFormDesc, setTaskFormDesc] = useState("");
  const [taskFormDate, setTaskFormDate] = useState("");
  const [taskFormTime, setTaskFormTime] = useState("");
  const [taskFormStatus, setTaskFormStatus] = useState("Pending");
  const [taskFormAssignedMoney, setTaskFormAssignedMoney] = useState("");
  const [taskSelectedDonationId, setTaskSelectedDonationId] = useState<string>("");
  const [taskDonorName, setTaskDonorName] = useState("");
  const [taskDonorEmail, setTaskDonorEmail] = useState("");
  const [taskDonorCause, setTaskDonorCause] = useState("");
  const [taskDonorQty, setTaskDonorQty] = useState("");
  const [taskDonorAmount, setTaskDonorAmount] = useState("");
  const [taskIsPremium, setTaskIsPremium] = useState(false);
  const [taskPremiumFile, setTaskPremiumFile] = useState("");
  const [whatsappCommunityLinkInput, setWhatsappCommunityLinkInput] = useState("");
  const [isSavingWhatsappLink, setIsSavingWhatsappLink] = useState(false);

  const getFormattedDate = () => {
    return new Date().toLocaleDateString('en-IN', {
      day: 'numeric',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  };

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

  // Task Completion Proof View States for Admin
  const [isViewProofModalOpen, setIsViewProofModalOpen] = useState(false);
  const [viewingTaskProof, setViewingTaskProof] = useState<any | null>(null);

  const openViewProofModal = (task: any) => {
    setViewingTaskProof(task);
    setIsViewProofModalOpen(true);
  };

  // Report generation states
  const [reportFilterType, setReportFilterType] = useState<"date" | "month">("date");
  const [reportStartDate, setReportStartDate] = useState("");
  const [reportEndDate, setReportEndDate] = useState("");
  const [reportMonth, setReportMonth] = useState((new Date().getMonth() + 1).toString());
  const [reportYear, setReportYear] = useState(new Date().getFullYear().toString());
  const [donationStatusFilter, setDonationStatusFilter] = useState<"CONFIRMED" | "PENDING" | "ALL">("CONFIRMED");
  const [isReportOpen, setIsReportOpen] = useState(false);

  // Admin Donation Receipt Generator Modal states
  const [receiptDonation, setReceiptDonation] = useState<any | null>(null);
  const [generatingReceiptId, setGeneratingReceiptId] = useState<number | string | null>(null);

  const handleOpenDonationReceipt = async (donationItem: any) => {
    setGeneratingReceiptId(donationItem.id);
    try {
      const res = await fetch('/api/admin/donations/receipt', {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({ id: donationItem.id }),
      });
      const data = await res.json();
      if (res.ok && data.success && data.donation) {
        setDonations((prev) =>
          prev.map((row: any) => (String(row.id) === String(donationItem.id) ? { ...row, ...data.donation } : row))
        );
        setReceiptDonation(data.donation);
      } else {
        setReceiptDonation(donationItem);
      }
    } catch {
      setReceiptDonation(donationItem);
    } finally {
      setGeneratingReceiptId(null);
    }
  };

  // Highlights database lists
  const [directors, setDirectors] = useState<HighlightItem[]>([]);
  const [volunteers, setVolunteers] = useState<HighlightItem[]>([]);

  const [isLoading, setIsLoading] = useState(true);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingItem, setEditingItem] = useState<any | null>(null);

  // Form states (unified fields)
  const [formTitle, setFormTitle] = useState("");
  const [formPrice, setFormPrice] = useState("");
  const [formCategory, setFormCategory] = useState("Birthday Giving");
  const [formImage, setFormImage] = useState("");
  const [formVideo, setFormVideo] = useState("");

  // Reviews/Donations/Highlights/Applications/Texts fields
  const [formDesc, setFormDesc] = useState("");
  const [formAuthor, setFormAuthor] = useState("");
  const [formAddress, setFormAddress] = useState("");

  // Star Volunteers fields
  const [formEmail, setFormEmail] = useState("");
  const [formPhone, setFormPhone] = useState("");
  const [formGrade, setFormGrade] = useState("A+");
  const [formWeekLabel, setFormWeekLabel] = useState("");
  const [formTasksCompleted, setFormTasksCompleted] = useState("0");
  const [formVolunteerId, setFormVolunteerId] = useState("");
  const [starVolunteers, setStarVolunteers] = useState<any[]>([]);

  // Blog fields
  const [formDate, setFormDate] = useState("");
  const [formExcerpt, setFormExcerpt] = useState("");

  // Stories fields
  const [formAlt, setFormAlt] = useState("");
  const [formHonoree, setFormHonoree] = useState("");
  const [formWish, setFormWish] = useState("");

  // Applications Skills & Status
  const [formSkills, setFormSkills] = useState<string[]>([]);
  const [formStatus, setFormStatus] = useState("Pending");
  const [formGender, setFormGender] = useState("");
  const [formDob, setFormDob] = useState("");
  const [formProfilePhoto, setFormProfilePhoto] = useState("");
  const [formTransactionDate, setFormTransactionDate] = useState("");
  const [formPassword, setFormPassword] = useState("");
  const [formRole, setFormRole] = useState("user");
  const [formNgoRole, setFormNgoRole] = useState("Volunteer");
  const [ngoRolesList, setNgoRolesList] = useState<NgoRoleDefinition[]>([]);
  const [showRoleBuilderModal, setShowRoleBuilderModal] = useState(false);
  const [editingNgoRole, setEditingNgoRole] = useState<NgoRoleDefinition | null>(null);
  const [roleFormName, setRoleFormName] = useState("");
  const [roleFormDesc, setRoleFormDesc] = useState("");
  const [roleFormColor, setRoleFormColor] = useState("emerald");
  const [roleFormPermissions, setRoleFormPermissions] = useState<NgoPermission[]>([
    "view_events",
    "mark_self_attendance",
  ]);
  const [savingNgoRole, setSavingNgoRole] = useState(false);
  const [assigningNgoRoleKey, setAssigningNgoRoleKey] = useState<string | null>(null);
  const [formAadharNumber, setFormAadharNumber] = useState("");
  const [formAadharUploadUrl, setFormAadharUploadUrl] = useState("");
  const [formInternshipDuration, setFormInternshipDuration] = useState("1 Month");
  const [formCertificateUrl, setFormCertificateUrl] = useState("");
  const [formCertificateIssueDate, setFormCertificateIssueDate] = useState("");
  const [formStartDate, setFormStartDate] = useState("");
  const [formEndDate, setFormEndDate] = useState("");
  const [causesList, setCausesList] = useState<any[]>(causesDataFallback);

  const [alertMsg, setAlertMsg] = useState("");
  const [isUploading, setIsUploading] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [isSeeding, setIsSeeding] = useState(false);

  // Payment Gateway & UPI QR Code Settings states
  const [paymentSettingsGateway, setPaymentSettingsGateway] = useState<'qr' | 'cashfree' | 'both'>('qr');
  const [paymentQrCodeUrl, setPaymentQrCodeUrl] = useState("");
  const [paymentUpiId, setPaymentUpiId] = useState("");
  const [paymentAccountName, setPaymentAccountName] = useState("Kanha Sarthi Foundation");
  const [paymentInstructions, setPaymentInstructions] = useState("Scan the QR code with Google Pay, PhonePe, Paytm, or any UPI app. After payment, enter your 12-digit UTR / Transaction ID below and click Confirm Payment.");
  const [paymentNotifyEmail, setPaymentNotifyEmail] = useState("kanhasarthifoundation223@gmail.com");
  const [isSavingPaymentSettings, setIsSavingPaymentSettings] = useState(false);
  const [isUploadingQrCode, setIsUploadingQrCode] = useState(false);
  const [emailServiceConfigured, setEmailServiceConfigured] = useState(false);
  const [smtpSenderEmailDisplay, setSmtpSenderEmailDisplay] = useState("");
  const [testEmailTarget, setTestEmailTarget] = useState("");
  const [isSendingTestEmail, setIsSendingTestEmail] = useState(false);
  const [verifyingDonationId, setVerifyingDonationId] = useState<number | string | null>(null);

  // Certificate Modal states
  const [isCertModalOpen, setIsCertModalOpen] = useState(false);
  const [certVol, setCertVol] = useState<VolunteerApplication | null>(null);
  const [certDate, setCertDate] = useState("");
  const [certStartDate, setCertStartDate] = useState("");
  const [certUrl, setCertUrl] = useState("");
  const [isCertSaving, setIsCertSaving] = useState(false);
  const [certText, setCertText] = useState("");
  const [certSigName, setCertSigName] = useState("");
  const [certSigTitle, setCertSigTitle] = useState("");
  const [certSealText, setCertSealText] = useState("");
  const [certSigImg, setCertSigImg] = useState("");
  const [certSealImg, setCertSealImg] = useState("");
  const [isViewCertModalOpen, setIsViewCertModalOpen] = useState(false);
  const [viewingCertVol, setViewingCertVol] = useState<VolunteerApplication | null>(null);
  const [certScale, setCertScale] = useState(1);
  const certContainerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isViewCertModalOpen) return;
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
  }, [isViewCertModalOpen, viewingCertVol]);

  const getAdminAuthHeaders = (extra: Record<string, string> = {}) => {
    return {
      'Content-Type': 'application/json',
      ...extra
    };
  };

  const handleSeedDB = async () => {
    if (!window.confirm("WARNING: This will clear existing Supabase tables and sync them fresh with your local JSON data files. Continue?")) return;

    setIsSeeding(true);
    try {
      const res = await fetch('/api/admin/seed', { method: 'POST' });
      const data = await res.json();
      if (data.success) {
        triggerAlert("Database synced successfully with local JSON files!");
        fetchData();
      } else {
        triggerAlert(data.error || "Failed to sync database.");
      }
    } catch (error) {
      console.error("Seeding error:", error);
      triggerAlert("Error syncing database.");
    } finally {
      setIsSeeding(false);
    }
  };

  // Refs for file inputs
  const imageInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);

  // Media Settings Upload Ref
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedMediaKey, setSelectedMediaKey] = useState<string | null>(null);
  const [selectedMediaType, setSelectedMediaType] = useState<string>("image");

  const triggerMediaUpload = (key: string, type: string) => {
    setSelectedMediaKey(key);
    setSelectedMediaType(type);
    setTimeout(() => {
      fileInputRef.current?.click();
    }, 100);
  };

  const handleMediaFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !selectedMediaKey) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      // 1. Upload file
      const uploadRes = await fetch('/api/upload', { method: 'POST', body: formData });
      const uploadData = await uploadRes.json();
      if (!uploadData.success) {
        triggerAlert(uploadData.error || "Upload failed.");
        return;
      }

      // 2. Save configuration in database
      const updateRes = await fetch('/api/page-media', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: selectedMediaKey, url: uploadData.url, title: pageMedia.find(m => m.key === selectedMediaKey)?.title || selectedMediaKey, type: selectedMediaType })
      });
      const updateData = await updateRes.json();
      if (updateData.success) {
        triggerAlert("Media asset updated successfully!");
        fetchData();
      } else {
        triggerAlert(updateData.error || "Failed to update asset.");
      }
    } catch (error) {
      console.error("Media upload error:", error);
      triggerAlert("Error updating media asset.");
    } finally {
      setIsUploading(false);
      setSelectedMediaKey(null);
    }
  };

  // Admin Profile states
  const [adminUsername, setAdminUsername] = useState("Admin");
  const [adminEmail, setAdminEmail] = useState("admin@kanhafoundation.org");
  const [adminAvatar, setAdminAvatar] = useState("https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=150&auto=format&fit=crop&q=80");
  const [adminPhone, setAdminPhone] = useState("");
  const [isAdminPhotoUploading, setIsAdminPhotoUploading] = useState(false);

  // Volunteer Approval WhatsApp Settings & Modal states
  const DEFAULT_VOL_WA_TEMPLATE =
    "Hello {name} ,\n\nThank you for joining as a volunteer with Kanha Sarthi Foundation! Your application has been approved. Welcome to the team! ❤️";
  const [volWaRecipientMode, setVolWaRecipientMode] = useState<"volunteer" | "custom">("volunteer");
  const [volWaCustomNumber, setVolWaCustomNumber] = useState("+91 8287765159");
  const [volWaMessageTemplate, setVolWaMessageTemplate] = useState(DEFAULT_VOL_WA_TEMPLATE);
  const [showVolWaSettings, setShowVolWaSettings] = useState(false);
  const [isSavingVolWaSettings, setIsSavingVolWaSettings] = useState(false);
  const [waApprovalModalApp, setWaApprovalModalApp] = useState<VolunteerApplication | null>(null);
  const [waApprovalTargetPhone, setWaApprovalTargetPhone] = useState("");
  const [waApprovalMessageText, setWaApprovalMessageText] = useState("");
  const [isApprovingWithWa, setIsApprovingWithWa] = useState(false);

  // Admin 2FA / MFA & Security states
  const [adminMfaToken, setAdminMfaToken] = useState("");
  const [adminMfaMethod, setAdminMfaMethod] = useState<"totp" | "email">("totp");
  const [adminMfaMessage, setAdminMfaMessage] = useState("");
  const [adminMfaOtp, setAdminMfaOtp] = useState("");
  const [adminTotpEnabled, setAdminTotpEnabled] = useState(false);
  const [adminEmailMfaActive, setAdminEmailMfaActive] = useState(false);
  const [totpSetupSecret, setTotpSetupSecret] = useState("");
  const [totpSetupUri, setTotpSetupUri] = useState("");
  const [totpVerifyCode, setTotpVerifyCode] = useState("");
  const [isUpdatingMfa, setIsUpdatingMfa] = useState(false);
  const [adminNewPassword, setAdminNewPassword] = useState("");
  const [adminConfirmNewPassword, setAdminConfirmNewPassword] = useState("");
  const [showPendingDeleteModal, setShowPendingDeleteModal] = useState(false);
  const [deletingPendingId, setDeletingPendingId] = useState<string | number | null>(null);
  const [beneficiariesList, setBeneficiariesList] = useState<any[]>([]);
  const [verifyingBenId, setVerifyingBenId] = useState<number | null>(null);

  // Verify Admin session strictly via server HttpOnly cookie on mount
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
        if (session.authenticated && session.role === "admin" && session.user) {
          setIsLoggedIn(true);
          setAdminUsername(session.user.username || "Admin");
          setAdminEmail(session.user.email || "");
          setAdminAvatar(session.user.avatar || "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=150&auto=format&fit=crop&q=80");
          setAdminPhone(session.user.phone || "");
        } else {
          setIsLoggedIn(false);
        }
      })
      .finally(() => {
        if (active) setIsMounted(true);
      });
    return () => { active = false; };
  }, []);

  const isDonationConfirmed = (d: any) => {
    const st = String(d?.payment_status || "").trim().toUpperCase();
    if (!st) return true;
    return st === "SUCCESS" || st === "PAID" || st === "COMPLETED" || st === "VERIFIED" || st === "APPROVED";
  };

  const getFilteredReportDonations = (statusMode: "CONFIRMED" | "PENDING" | "ALL" = donationStatusFilter) => {
    return donations.filter((d) => {
      const confirmed = isDonationConfirmed(d);
      if (statusMode === "CONFIRMED" && !confirmed) return false;
      if (statusMode === "PENDING" && confirmed) return false;

      const dDate = d.created_at ? new Date(d.created_at) : new Date();
      if (reportFilterType === "date") {
        if (reportStartDate) {
          const start = new Date(reportStartDate);
          start.setHours(0, 0, 0, 0);
          if (dDate < start) return false;
        }
        if (reportEndDate) {
          const end = new Date(reportEndDate);
          end.setHours(23, 59, 59, 999);
          if (dDate > end) return false;
        }
        return true;
      }
      const dMonth = dDate.getMonth() + 1;
      const dYear = dDate.getFullYear();
      if (reportMonth && dMonth !== parseInt(reportMonth, 10)) return false;
      if (reportYear && dYear !== parseInt(reportYear, 10)) return false;
      return true;
    });
  };

  const handleExportDonationsReport = () => {
    const list = getFilteredReportDonations(donationStatusFilter);
    const scopeDate =
      reportFilterType === "date"
        ? `Period: ${reportStartDate || "All"} to ${reportEndDate || "Today"}`
        : `Month: ${new Date(2020, parseInt(reportMonth, 10) - 1).toLocaleString("default", { month: "long" })} ${reportYear}`;
    const scopeStatus =
      donationStatusFilter === "CONFIRMED"
        ? "Confirmed Paid Only"
        : donationStatusFilter === "PENDING"
        ? "Pending / Verify QR Only"
        : "All Transactions";

    exportDonationsPDF(list, `${scopeDate} | ${scopeStatus}`);
  };

  // Fetch Helper
  const fetchData = async () => {
    try {
      setIsLoading(true);

      // Fetch dynamic categories
      try {
        const catRes = await fetch('/api/categories');
        const catData = await catRes.json();
        if (Array.isArray(catData) && catData.length > 0) {
          setCategoriesList(catData);
        }
      } catch (catErr) {
        console.error("Error loading categories:", catErr);
      }

      // Fetch volunteer applications always for notifications!
      try {
        const volRes = await fetch('/api/volunteer', { cache: 'no-store' });
        const volData = await volRes.json();
        setVolApps(Array.isArray(volData) ? volData : []);
      } catch (volErr) {
        console.error("Error loading volunteer applications for notification check:", volErr);
      }

      // Fetch users always for badge count & fast tab access
      try {
        const userRes = await fetch('/api/admin/users', { headers: getAdminAuthHeaders(), cache: 'no-store' });
        const userData = await userRes.json();
        if (userData.success && Array.isArray(userData.users)) {
          setUsersList(userData.users);
        }
      } catch (userErr) {
        console.error("Error pre-loading users list:", userErr);
      }

      // Fetch beneficiaries always to track volunteer-added records pending Admin verification
      try {
        const benRes = await fetch('/api/beneficiaries', { cache: 'no-store' });
        const benData = await benRes.json();
        setBeneficiariesList(Array.isArray(benData) ? benData : []);
      } catch (benErr) {
        console.error("Error loading beneficiaries for verification queue:", benErr);
      }

      // Fetch volunteer tasks always so pending task proof notifications stay in sync across tabs
      try {
        const taskNotifyRes = await fetch('/api/volunteer/tasks', { cache: 'no-store', credentials: 'include' });
        const taskNotifyData = await taskNotifyRes.json();
        if (taskNotifyData.success && Array.isArray(taskNotifyData.tasks)) {
          setTasks(taskNotifyData.tasks);
        }
      } catch (taskNotifyErr) {
        console.error("Error loading tasks for notification check:", taskNotifyErr);
      }

      // Fetch monthly donor schedules always so Due Today badge & Monthly Donors tab stay current
      try {
        const msRes = await fetch('/api/monthly-schedules', { cache: 'no-store', credentials: 'include' });
        const msData = await msRes.json();
        if (msData.success && Array.isArray(msData.schedules)) {
          setMonthlySchedules(msData.schedules);
        }
      } catch (msErr) {
        console.error("Error loading monthly donor schedules:", msErr);
      }

      if (activeTab === "Causes") {
        const res = await fetch('/api/causes', { cache: 'no-store' });
        const data = await res.json();
        setCauses(Array.isArray(data) ? data : []);
      } else if (activeTab === "Categories") {
        // categoriesList already loaded
      } else if (activeTab === "Reviews") {
        const res = await fetch('/api/reviews', { cache: 'no-store' });
        const data = await res.json();
        setReviews(Array.isArray(data) ? data : []);
      } else if (activeTab === "Blogs") {
        const res = await fetch('/api/blogs', { cache: 'no-store' });
        const data = await res.json();
        setBlogs(Array.isArray(data) ? data : []);
      } else if (activeTab === "Stories") {
        const res = await fetch('/api/stories', { cache: 'no-store' });
        const data = await res.json();
        setStories(Array.isArray(data) ? data : []);
      } else if (activeTab === "DetailedStories") {
        const res = await fetch('/api/stories/detailed', { cache: 'no-store' });
        const data = await res.json();
        setDetailedStories(Array.isArray(data) ? data : []);
      } else if (activeTab === "SuccessStories") {
        const res = await fetch('/api/success-stories', { cache: 'no-store' });
        const data = await res.json();
        setSuccessStories(Array.isArray(data) ? data : []);
      } else if (activeTab === "Donations") {
        const res = await fetch('/api/donations', { cache: 'no-store' });
        const data = await res.json();
        setDonations(Array.isArray(data) ? data : []);
        try {
          const causesRes = await fetch('/api/causes', { cache: 'no-store' });
          const causesData = await causesRes.json();
          if (Array.isArray(causesData) && causesData.length > 0) {
            setCausesList(causesData);
          }
        } catch (e) {
          console.error("Failed to load causes for donations:", e);
        }
      } else if (activeTab === "Highlights") {
        const res = await fetch('/api/about-highlights', { cache: 'no-store' });
        const data = await res.json();
        if (data && !data.error) {
          setDirectors(Array.isArray(data.directors) ? data.directors : []);
          setVolunteers(Array.isArray(data.volunteers) ? data.volunteers : []);
        } else {
          setDirectors([]);
          setVolunteers([]);
        }
      } else if (activeTab === "Applications") {
        const res = await fetch('/api/volunteer', { cache: 'no-store' });
        const data = await res.json();
        setVolApps(Array.isArray(data) ? data : []);
        try {
          const rolesRes = await fetch('/api/roles', { cache: 'no-store' });
          if (rolesRes.ok) {
            const rJson = await rolesRes.json();
            if (rJson?.success && Array.isArray(rJson.roles)) setNgoRolesList(rJson.roles);
          }
        } catch {}
        try {
          const waRes = await fetch('/api/volunteer/approval-settings', { cache: 'no-store' });
          if (waRes.ok) {
            const waData = await waRes.json();
            if (waData?.success && waData.settings) {
              setVolWaRecipientMode(waData.settings.recipient_mode === "custom" ? "custom" : "volunteer");
              setVolWaCustomNumber(waData.settings.custom_whatsapp_number || "+91 8287765159");
              setVolWaMessageTemplate(waData.settings.message_template || DEFAULT_VOL_WA_TEMPLATE);
            }
          }
        } catch (waErr) {
          console.warn("Could not load WhatsApp approval settings:", waErr);
        }
      } else if (activeTab === "Tasks") {
        const res = await fetch('/api/volunteer/tasks', { cache: 'no-store' });
        const data = await res.json();
        setTasks(data.success && Array.isArray(data.tasks) ? data.tasks : []);

        // Populate volApps list for selection dropdown
        const volRes = await fetch('/api/volunteer', { cache: 'no-store' });
        const volData = await volRes.json();
        setVolApps(Array.isArray(volData) ? volData.filter((a: any) => a.status === "Approved") : []);

        // Also fetch recent donations so Add Task modal always has donor list available
        try {
          const donRes = await fetch('/api/donations', { cache: 'no-store' });
          const donData = await donRes.json();
          setDonations(Array.isArray(donData) ? donData : []);
        } catch (e) {
          console.error("Failed to load donations for Tasks tab:", e);
        }
      } else if (activeTab === "StarVolunteers") {
        const res = await fetch('/api/volunteer/star', { cache: 'no-store' });
        const data = await res.json();
        setStarVolunteers(data.success && Array.isArray(data.stars) ? data.stars : []);

        const volRes = await fetch('/api/volunteer', { cache: 'no-store' });
        const volData = await volRes.json();
        setVolApps(Array.isArray(volData) ? volData.filter((a: any) => a.status === "Approved") : []);
      } else if (activeTab === "ContactInfo") {
        const res = await fetch('/api/contact-info', { cache: 'no-store' });
        const data = await res.json();
        setContactInfoList(Array.isArray(data) ? data : []);
      } else if (activeTab === "ContactSubmissions") {
        const res = await fetch('/api/contact', { headers: getAdminAuthHeaders(), cache: 'no-store' });
        const data = await res.json();
        setContactSubmissionsList(Array.isArray(data) ? data : []);
      } else if (activeTab === "PageMedia") {
        const res = await fetch('/api/page-media', { cache: 'no-store' });
        const data = await res.json();
        setPageMedia(Array.isArray(data) ? data : []);
      } else if (activeTab === "PageTexts") {
        const res = await fetch('/api/page-texts', { cache: 'no-store' });
        const data = await res.json();
        setPageTexts(Array.isArray(data) ? data : []);
      } else if (activeTab === "WhatsAppCommunity") {
        const res = await fetch('/api/page-texts', { cache: 'no-store' });
        const data = await res.json();
        setPageTexts(Array.isArray(data) ? data : []);
        if (Array.isArray(data)) {
          const matched = data.find((t: any) => t.key === "whatsapp_community_link");
          setWhatsappCommunityLinkInput(matched ? matched.value : "");
        } else {
          setWhatsappCommunityLinkInput("");
        }
      } else if (activeTab === "StatsCards") {
        const res = await fetch('/api/stats-cards?details=1', { cache: 'no-store' });
        const data = await res.json();
        if (data && Array.isArray(data.cards)) {
          setStatsCards(data.cards);
          setStatsBreakdown(data.breakdown || null);
        } else {
          setStatsCards(Array.isArray(data) ? data : []);
          setStatsBreakdown(null);
        }
      } else if (activeTab === "RoleManagement" || activeTab === "Users") {
        try {
          const [userRes, rolesRes, volRes] = await Promise.all([
            fetch('/api/admin/users', { headers: getAdminAuthHeaders(), cache: 'no-store' }),
            fetch('/api/roles', { cache: 'no-store' }),
            fetch('/api/volunteer', { cache: 'no-store' }),
          ]);
          const userData = await userRes.json();
          setUsersList(userData.success && Array.isArray(userData.users) ? userData.users : []);
          if (rolesRes.ok) {
            const rolesData = await rolesRes.json();
            if (rolesData?.success && Array.isArray(rolesData.roles)) {
              setNgoRolesList(rolesData.roles);
            }
          }
          const volData = await volRes.json();
          setVolApps(Array.isArray(volData) ? volData.filter((a: any) => a.status === "Approved") : []);
        } catch (roleErr) {
          console.error("Error loading role data:", roleErr);
        }
      } else if (activeTab === "Navbar") {
        try {
          const res = await fetch('/api/navbar', { cache: 'no-store' });
          const data = await res.json();
          if (data && !data.error) {
            setNavbarConfig(data);
          }
        } catch (err) {
          console.error("Error loading navbar config:", err);
        }
      } else if (activeTab === "Footer") {
        try {
          const res = await fetch('/api/footer', { cache: 'no-store' });
          const data = await res.json();
          if (data && !data.error) {
            setFooterConfig(data);
          }
        } catch (err) {
          console.error("Error loading footer config:", err);
        }
      } else if (activeTab === "SpotlightCampaign") {
        try {
          const res = await fetch('/api/spotlight-campaign', { cache: 'no-store' });
          const data = await res.json();
          if (data && !data.error) {
            setSpotlightCampaigns(Array.isArray(data) ? data : (data ? [data] : []));
          }
        } catch (err) {
          console.error("Error loading spotlight campaign:", err);
        }
      } else if (activeTab === "FestivalPopup") {
        try {
          const res = await fetch('/api/festival-popup', { cache: 'no-store' });
          const data = await res.json();
          if (data && !data.error) {
            setFestivalPopup(data);
          }
        } catch (err) {
          console.error("Error loading festival popup:", err);
        }
      } else if (activeTab === "DonateMonthly") {
        try {
          const res = await fetch('/api/monthly-donation', { cache: 'no-store' });
          const data = await res.json();
          if (Array.isArray(data)) {
            setMonthlyConfigs(data);
          }
        } catch (err) {
          console.error("Error loading monthly donation configs:", err);
        }
      } else if (activeTab === "Reminders") {
        try {
          setRemindersLoading(true);
          const bRes = await fetch('/api/cron/birthday', { cache: 'no-store' });
          const bData = await bRes.json();
          if (bData.success && Array.isArray(bData.birthdaysProcessed)) {
            setBirthdaysList(bData.birthdaysProcessed);
          }
          const mRes = await fetch('/api/cron/monthly-reminder', { cache: 'no-store' });
          const mData = await mRes.json();
          if (mData.success && Array.isArray(mData.donorsDue)) {
            setMonthlyDonorsDueList(mData.donorsDue);
          }
        } catch (err) {
          console.error("Error loading reminders:", err);
        } finally {
          setRemindersLoading(false);
        }
      } else if (activeTab === "MonthlySubscriptions") {
        try {
          setMonthlySchedulesLoading(true);
          const msRes = await fetch('/api/monthly-schedules', { cache: 'no-store', credentials: 'include' });
          const msData = await msRes.json();
          if (msData.success && Array.isArray(msData.schedules)) {
            setMonthlySchedules(msData.schedules);
          }
        } catch (err) {
          console.error("Error loading monthly donor schedules:", err);
        } finally {
          setMonthlySchedulesLoading(false);
        }
      } else if (activeTab === "AuditLogs") {
        try {
          const res = await fetch('/api/admin/audit-logs', { headers: getAdminAuthHeaders(), cache: 'no-store' });
          const data = await res.json();
          setAuditLogsList(data.success && Array.isArray(data.logs) ? data.logs : []);
        } catch (err) {
          console.error("Error loading audit logs:", err);
        }
      } else if (activeTab === "PaymentSettings") {
        try {
          const res = await fetch('/api/payment-settings', { headers: getAdminAuthHeaders(), cache: 'no-store' });
          const data = await res.json();
          if (data?.success && data.settings) {
            setPaymentSettingsGateway(data.settings.active_gateway || 'qr');
            setPaymentQrCodeUrl(data.settings.qr_code_url || '');
            setPaymentUpiId(data.settings.upi_id || '');
            setPaymentAccountName(data.settings.account_name || 'Kanha Sarthi Foundation');
            setPaymentInstructions(data.settings.payment_instructions || '');
            setPaymentNotifyEmail(data.settings.notify_admin_email || '');
            setTestEmailTarget(data.settings.notify_admin_email || '');
            setEmailServiceConfigured(Boolean(data.emailConfigured));
            setSmtpSenderEmailDisplay(data.smtpSenderEmail || '');
          }
        } catch (err) {
          console.error("Error loading payment settings:", err);
        }
      } else if (activeTab === "AdminProfile") {
        try {
          const mfaRes = await fetch('/api/admin/auth', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            credentials: 'include',
            body: JSON.stringify({ action: 'mfa_status' }),
          });
          const mfaData = await mfaRes.json();
          if (mfaData?.success) {
            setAdminTotpEnabled(Boolean(mfaData.totpEnabled));
            setAdminEmailMfaActive(Boolean(mfaData.emailMfaActive));
          }
        } catch {}
      }
    } catch (error) {
      console.error(`Error loading ${activeTab}:`, error);
    } finally {
      setIsLoading(false);
    }
  };

  useEffect(() => {
    if (isLoggedIn) {
      fetchData();
    }
  }, [isLoggedIn, activeTab]);

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthError("");
    setAuthSuccess("");

    try {
      if (authMode === "signin") {
        const payload = adminMfaToken
          ? { action: "verify_mfa", mfaToken: adminMfaToken, otp: adminMfaOtp.trim() }
          : { action: "signin", username: authUsername, password: authPassword };

        const res = await fetch('/api/admin/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          credentials: 'include',
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.success && data.mfaRequired && data.mfaToken) {
          setAdminMfaToken(data.mfaToken);
          setAdminMfaMethod(data.mfaMethod === "email" ? "email" : "totp");
          setAdminMfaMessage(data.message || "Enter your 6-digit verification code.");
          setAdminMfaOtp("");
          return;
        }
        if (data.success) {
          setAdminMfaToken("");
          setAdminMfaOtp("");
          const finalUsername = data.username || authUsername;
          const finalEmail = data.email || "";
          const finalAvatar = data.avatar || "";

          createSession("admin", {
            username: finalUsername,
            avatar: finalAvatar,
          });

          setAdminUsername(finalUsername);
          setAdminEmail(finalEmail);
          setAdminPhone(data.phone || "");
          setAdminAvatar(finalAvatar || "https://images.unsplash.com/photo-1519085360753-af0119f7cbe7?w=150&auto=format&fit=crop&q=80");

          window.dispatchEvent(new Event("user_avatar_update"));
          setIsLoggedIn(true);
        } else {
          setAuthError(data.error || "Authentication failed.");
        }
      }

      else if (authMode === "signup") {
        if (authPassword !== authConfirmPassword) {
          setAuthError("Passwords do not match.");
          return;
        }
        const res = await fetch('/api/admin/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: "signup", username: authUsername, email: authEmail, password: authPassword })
        });
        const data = await res.json();
        if (data.success) {
          setAuthSuccess("Registration successful! Toggling to Sign In...");
          setTimeout(() => {
            setAuthMode("signin");
            setAuthSuccess("");
            setAuthPassword("");
            setAuthConfirmPassword("");
          }, 2000);
        } else {
          setAuthError(data.error || "Signup failed.");
        }
      }

      else if (authMode === "forgot") {
        const res = await fetch('/api/admin/auth', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ action: "reset", email: authEmail })
        });
        const data = await res.json();
        if (data.success) {
          setAuthSuccess("Admin password reset link sent to your email!");
          setTimeout(() => {
            setAuthMode("signin");
            setAuthSuccess("");
            setAuthEmail("");
          }, 3000);
        } else {
          setAuthError(data.error || "Forgot Password reset failed.");
        }
      }
    } catch (error) {
      console.error("Auth action error:", error);
      setAuthError("An error occurred during authentication.");
    }
  };

  const handleLogout = () => {
    clearAllSessions();
    window.location.href = "/signin";
  };

  const handleSaveNavbar = async (e?: React.FormEvent, customPayload?: any, successMsg: string = "Navbar configuration updated successfully!") => {
    if (e) e.preventDefault();
    const dataToSend = customPayload || navbarConfig;
    try {
      const res = await fetch('/api/navbar', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataToSend),
        cache: 'no-store'
      });
      const data = await res.json();
      if (data && !data.error) {
        triggerAlert(successMsg);
        setNavbarConfig(data);
        window.dispatchEvent(new Event("navbar_update"));
        fetchData();
      } else {
        triggerAlert(data.error || "Failed to update Navbar.");
      }
    } catch (err) {
      console.error(err);
      triggerAlert("Error saving Navbar configuration.");
    }
  };

  const handleSaveFooter = async (e?: React.FormEvent, customPayload?: any, successMsg: string = "Footer configuration updated successfully!") => {
    if (e) e.preventDefault();
    const dataToSend = customPayload || footerConfig;
    try {
      const res = await fetch('/api/footer', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataToSend),
        cache: 'no-store'
      });
      const data = await res.json();
      if (data && !data.error) {
        triggerAlert(successMsg);
        setFooterConfig(data);
        window.dispatchEvent(new Event("footer_update"));
        fetchData();
      } else {
        triggerAlert(data.error || "Failed to update Footer.");
      }
    } catch (err) {
      console.error(err);
      triggerAlert("Error saving Footer configuration.");
    }
  };

  const openAddCampaignModal = () => {
    setEditingCampaign({
      id: Date.now(),
      enabled: true,
      badge: "🌟 Spotlight Fundraising Campaign",
      title: "",
      tagline: "",
      image: "https://images.unsplash.com/photo-1503676260728-1c00da094a0b?w=800&auto=format&fit=crop&q=80",
      target_amount: 500000,
      raised_amount: 0,
      donors_count: 0,
      donate_url: "/donate",
      days_left: 30
    });
    setIsCampaignModalOpen(true);
  };

  const openEditCampaignModal = (campaign: any) => {
    setEditingCampaign({ ...campaign });
    setIsCampaignModalOpen(true);
  };

  const handleSaveCampaignModal = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingCampaign) return;
    setIsCampaignModalSaving(true);
    try {
      const isExisting = spotlightCampaigns.some((c: any) => String(c.id) === String(editingCampaign.id));
      const method = isExisting ? 'PUT' : 'POST';
      const res = await fetch('/api/spotlight-campaign', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(editingCampaign)
      });
      const data = await res.json();
      if (data && data.success) {
        setSpotlightCampaigns(data.campaigns || []);
        setIsCampaignModalOpen(false);
        setEditingCampaign(null);
        triggerAlert(isExisting ? "Campaign updated successfully!" : "New campaign added successfully!");
      } else {
        triggerAlert(data.error || "Failed to save campaign.");
      }
    } catch (err) {
      console.error(err);
      triggerAlert("Error saving campaign.");
    } finally {
      setIsCampaignModalSaving(false);
    }
  };

  const handleToggleCampaignActive = async (campaign: any) => {
    try {
      const updated = { ...campaign, enabled: !campaign.enabled };
      const res = await fetch('/api/spotlight-campaign', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated)
      });
      const data = await res.json();
      if (data && data.success) {
        setSpotlightCampaigns(data.campaigns || []);
        triggerAlert(`Campaign "${campaign.title}" is now ${updated.enabled ? 'ACTIVE' : 'DISABLED'} on live website.`);
      }
    } catch (err) {
      console.error(err);
      triggerAlert("Failed to update status.");
    }
  };

  const handleDeleteCampaign = async (id: any) => {
    if (!window.confirm("Are you sure you want to delete this spotlight campaign?")) return;
    try {
      const res = await fetch(`/api/spotlight-campaign?id=${id}`, {
        method: 'DELETE'
      });
      const data = await res.json();
      if (data && data.success) {
        setSpotlightCampaigns(data.campaigns || []);
        triggerAlert("Campaign deleted successfully!");
      } else {
        triggerAlert(data.error || "Failed to delete campaign.");
      }
    } catch (err) {
      console.error(err);
      triggerAlert("Error deleting campaign.");
    }
  };

  const handleReorderCampaign = async (direction: 'up' | 'down', index: number) => {
    const list = [...spotlightCampaigns];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;

    setSpotlightCampaigns(list);

    try {
      const res = await fetch('/api/spotlight-campaign', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: "reorder", items: list })
      });
      const data = await res.json();
      if (data && data.success) {
        triggerAlert("Campaign order rearranged successfully!");
      }
    } catch (err) {
      console.error(err);
      triggerAlert("Failed to reorder campaigns.");
    }
  };

  const handleSaveFestivalPopup = async (e?: React.FormEvent, customPayload?: any, successMsg: string = "Festival Popup settings updated successfully!") => {
    if (e) e.preventDefault();
    setIsFestivalSaving(true);
    const dataToSend = customPayload || festivalPopup;
    try {
      const res = await fetch('/api/festival-popup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(dataToSend)
      });
      const data = await res.json();
      if (data && data.success) {
        triggerAlert(successMsg);
        setFestivalPopup(data.popup);
      } else {
        triggerAlert(data.error || "Failed to update Festival Popup.");
      }
    } catch (err) {
      console.error(err);
      triggerAlert("Error saving Festival Popup.");
    } finally {
      setIsFestivalSaving(false);
    }
  };

  const triggerAlert = (msg: string) => {
    setAlertMsg(msg);
    setTimeout(() => setAlertMsg(""), 4000);
  };

  // File Upload Processor
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>, fieldSetter: (val: string) => void) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploading(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch('/api/upload', {
        method: 'POST',
        body: formData
      });
      const data = await res.json();
      if (data.success) {
        fieldSetter(data.url);
        triggerAlert("File uploaded successfully!");
      } else {
        triggerAlert(data.error || "Upload failed.");
      }
    } catch (error) {
      console.error("Upload error:", error);
      triggerAlert("Error uploading file.");
    } finally {
      setIsUploading(false);
    }
  };

  // Modals Actions
  const openAddModal = () => {
    setEditingItem(null);
    setFormTitle(
      activeTab === "PageMedia"
        ? "Home Page - Main Hero Background (Video/Image)"
        : activeTab === "PageTexts"
          ? "About Page - Top Banner Title Prefix Text"
          : ""
    );
    setFormPrice("");
    setFormCategory(categoriesList[0]?.name || "Birthday Giving");
    setFormImage("");
    setFormVideo("");
    setFormDesc("");
    setFormAuthor(
      activeTab === "PageMedia"
        ? "home_hero"
        : activeTab === "PageTexts"
          ? "about_banner_title_prefix"
          : ""
    );
    setFormDate("");
    setFormExcerpt("");
    setFormAlt("");
    setFormHonoree("");
    setFormWish("");
    setFormSkills([]);
    setFormStatus("Pending");
    setFormGender("");
    setFormProfilePhoto("");
    setSelectedMediaType("image");
    setFormEmail("");
    setFormPhone("");
    setFormGrade("A+");
    setFormWeekLabel("");
    setFormTasksCompleted("0");
    setFormVolunteerId("");
    setFormPassword("");
    setFormRole("user");
    setFormNgoRole("Volunteer");

    if (activeTab === "StatsCards") {
      setFormImage("rupee");
      setFormStatus("none");
    }

    if (activeTab === "ContactInfo") {
      setFormStatus("address");
      setFormImage("map-pin");
    }

    if (activeTab === "Donations") {
      setFormExcerpt("General Support");
      setFormTransactionDate(getFormattedDate());
      setFormAddress("");
    }

    if (activeTab === "DetailedStories") {
      setFormCategory("Food Relief");
    }

    // Clear Tasks states
    setTaskFormVolunteerId("");
    setTaskFormTitle("");
    setTaskFormDesc("");
    setTaskFormDate("");
    setTaskFormTime("");
    setTaskFormStatus("Pending");
    setTaskFormAssignedMoney("");
    setTaskSelectedDonationId("");
    setTaskDonorName("");
    setTaskDonorEmail("");
    setTaskDonorCause("");
    setTaskDonorQty("");
    setTaskDonorAmount("");
    setTaskIsPremium(false);
    setTaskPremiumFile("");

    setIsModalOpen(true);
  };

  const openEditModal = (item: any) => {
    setEditingItem(item);

    // Fill states based on active tab
    if (activeTab === "Categories") {
      setFormTitle(item.name);
    } else if (activeTab === "Causes") {
      setFormTitle(item.title);
      setFormPrice(item.price);
      setFormCategory(item.category);
      setFormImage(item.image);
      setFormVideo(item.video || "");
    } else if (activeTab === "Reviews") {
      setFormTitle(item.title);
      setFormDesc(item.desc);
      setFormAuthor(item.author);
      setFormVideo(item.video);
    } else if (activeTab === "Blogs") {
      setFormTitle(item.title);
      setFormImage(item.image);
      setFormDate(item.date);
      setFormExcerpt(item.excerpt);
    } else if (activeTab === "Stories") {
      setFormImage(item.url);
      setFormAlt(item.alt);
    } else if (activeTab === "DetailedStories") {
      setFormTitle(item.title);
      setFormCategory(item.category);
      setFormDesc(item.desc);
      setFormImage(item.image);
      setFormExcerpt(item.stats);
      setFormDate(item.date);
    } else if (activeTab === "SuccessStories") {
      setFormTitle(item.title);
      setFormDesc(item.desc);
      setFormImage(item.image);
    } else if (activeTab === "Donations") {
      setFormTitle(item.name);
      setFormPrice(item.amount);
      setFormDesc(item.time || "");
      setFormExcerpt(item.donation_for || "General Support");
      setFormHonoree(item.honoree || "");
      setFormWish(item.wish || "");
      setFormTransactionDate(item.transaction_date || (item.time ? item.time.split('|')[0] : "") || getFormattedDate());
      setFormAddress(item.address || "");
    } else if (activeTab === "StatsCards") {
      setFormTitle(item.title);
      setFormPrice(item.base_value?.toString() || "0");
      setFormAuthor(item.prefix || "");
      setFormCategory(item.suffix || "");
      setFormImage(item.icon || "rupee");
      setFormStatus(item.category || "none");
    } else if (activeTab === "Highlights") {
      setFormTitle(item.name);
      setFormPrice(item.role);
      setFormImage(item.image);
      setFormDesc(item.quote);
    } else if (activeTab === "Applications") {
      setFormTitle(item.name);
      setFormAuthor(item.email);
      setFormPrice(item.phone);
      setFormCategory(item.city);
      setFormDesc(item.motivation || "");
      setFormSkills(item.skills || []);
      setFormStatus(item.status || "Pending");
      setFormNgoRole(item.ngo_role || item.id_card?.role || "Volunteer");
      setFormGender(item.gender || "");
      setFormDob(item.dob || "");
      setFormPassword("");
      setFormProfilePhoto(item.profile_photo || "");
      setFormAadharNumber(item.aadhar_number || "");
      setFormAadharUploadUrl(item.aadhar_upload_url || "");
      setFormInternshipDuration(item.internship_duration || "1 Month");
      setFormCertificateUrl(item.certificate_url || "");
      setFormCertificateIssueDate(item.certificate_issue_date || "");
      setFormStartDate(item.internship_start_date || "");
      setFormEndDate(item.internship_end_date || "");
    } else if (activeTab === "RoleManagement" || activeTab === "Users") {
      setFormTitle(item.name || "");
      setFormEmail(item.email || "");
      setFormPhone(item.phone || "");
      setFormDob(item.dob || "");
      setFormGender(item.gender || "Male");
      setFormPassword("");
      setFormRole(item.role || "user");
      setFormNgoRole(item.ngo_role || "Volunteer");
      setFormProfilePhoto(item.avatar || "");
    } else if (activeTab === "Tasks") {
      setTaskFormVolunteerId(item.volunteer_id?.toString() || "");
      setTaskFormTitle(item.task_title);
      setTaskFormDesc(item.task_description || "");
      setTaskFormDate(item.task_date);
      setTaskFormTime(item.task_time);
      setTaskFormStatus(item.status || "Pending");
      setTaskFormAssignedMoney(item.assigned_money?.toString() || "0");
    } else if (activeTab === "PageMedia") {
      setFormTitle(item.title);
      setFormAuthor(item.key);
      setFormImage(item.url);
      setSelectedMediaType(item.type);
    } else if (activeTab === "PageTexts") {
      setFormTitle(item.title);
      setFormAuthor(item.key);
      setFormDesc(item.value);
    } else if (activeTab === "StarVolunteers") {
      setFormTitle(item.name);
      setFormEmail(item.email || "");
      setFormPhone(item.phone || "");
      setFormGender(item.gender || "Male");
      setFormProfilePhoto(item.profile_photo || "");
      setFormGrade(item.grade || "A+");
      setFormDesc(item.reason || "");
      setFormWeekLabel(item.week_label || "");
      setFormTasksCompleted(item.tasks_completed?.toString() || "0");
      setFormVolunteerId(item.volunteer_id?.toString() || "");
    } else if (activeTab === "ContactInfo") {
      setFormTitle(item.title);
      setFormDesc(item.value);
      setFormStatus(item.type);
      setFormImage(item.icon);
    }
    setIsModalOpen(true);
  };

  const openOverrideModal = (item: any) => {
    setEditingItem(null); // Save as new manual configuration
    setFormTitle(item.name);
    setFormEmail(item.email || "");
    setFormPhone(item.phone || "");
    setFormGender(item.gender || "Male");
    setFormProfilePhoto(item.profile_photo || "");
    setFormGrade(item.grade || "A+");
    setFormDesc(item.reason || "");
    setFormWeekLabel(item.week_label || "");
    setFormTasksCompleted(item.tasks_completed?.toString() || "0");
    setFormVolunteerId(item.volunteer_id?.toString() || "");
    setIsModalOpen(true);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isSaving) return;
    const endpoint = activeTab === "Highlights"
      ? "/api/about-highlights"
      : activeTab === "Applications"
        ? "/api/volunteer"
        : activeTab === "Tasks"
          ? "/api/volunteer/tasks"
          : activeTab === "PageMedia"
            ? "/api/page-media"
            : activeTab === "PageTexts"
              ? "/api/page-texts"
              : activeTab === "StatsCards"
                ? "/api/stats-cards"
                : activeTab === "StarVolunteers"
                  ? "/api/volunteer/star"
                  : activeTab === "DetailedStories"
                    ? "/api/stories/detailed"
                    : activeTab === "SuccessStories"
                      ? "/api/success-stories"
                      : (activeTab === "RoleManagement" || activeTab === "Users")
                        ? "/api/admin/users"
                        : activeTab === "ContactInfo"
                          ? "/api/contact-info"
                          : activeTab === "ContactSubmissions"
                            ? "/api/contact"
                            : `/api/${activeTab.toLowerCase()}`;

    // Build payload based on Tab
    let bodyPayload: any = {};
    if (editingItem) {
      bodyPayload.id = editingItem.id;
    }

    if (activeTab === "Categories") {
      if (!formTitle.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = { ...bodyPayload, name: formTitle };
    } else if (activeTab === "Causes") {
      if (!formTitle.trim() || !formPrice.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = { ...bodyPayload, title: formTitle, price: formPrice, category: formCategory, image: formImage, video: formVideo };
    } else if (activeTab === "Reviews") {
      if (!formTitle.trim() || !formDesc.trim() || !formAuthor.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = { ...bodyPayload, title: formTitle, desc: formDesc, author: formAuthor, video: formVideo };
    } else if (activeTab === "Blogs") {
      if (!formTitle.trim() || !formExcerpt.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = { ...bodyPayload, title: formTitle, image: formImage, date: formDate, excerpt: formExcerpt };
    } else if (activeTab === "Stories") {
      if (!formImage.trim() || !formAlt.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = { ...bodyPayload, url: formImage, alt: formAlt };
    } else if (activeTab === "DetailedStories") {
      if (!formTitle.trim() || !formCategory.trim() || !formDesc.trim()) {
        triggerAlert("Please fill all required fields (Title, Category, and Description).");
        return;
      }
      bodyPayload = {
        ...bodyPayload,
        title: formTitle,
        category: formCategory,
        desc: formDesc,
        image: formImage || "https://images.unsplash.com/photo-1488521787991-ed7bbaae773c?w=600&auto=format&fit=crop&q=80",
        stats: formExcerpt,
        date: formDate || "July 2026"
      };
    } else if (activeTab === "SuccessStories") {
      if (!formTitle.trim() || !formDesc.trim() || !formImage.trim()) {
        triggerAlert("Please fill all required fields (Title, Description, and Image).");
        return;
      }
      bodyPayload = {
        ...bodyPayload,
        title: formTitle,
        desc: formDesc,
        image: formImage
      };
    } else if (activeTab === "Donations") {
      if (!formTitle.trim() || !formPrice.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = {
        ...bodyPayload,
        name: formTitle,
        amount: formPrice,
        time: formDesc || "Just now",
        donation_for: formExcerpt || "General Support",
        honoree: formHonoree,
        wish: formWish,
        transaction_date: formTransactionDate || getFormattedDate(),
        address: formAddress || ""
      };
    } else if (activeTab === "StatsCards") {
      if (!formTitle.trim() || !formPrice.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = {
        ...bodyPayload,
        title: formTitle,
        base_value: parseFloat(formPrice) || 0,
        prefix: formAuthor,
        suffix: formCategory,
        icon: formImage || "rupee",
        category: formStatus || "none"
      };
    } else if (activeTab === "Highlights") {
      if (!formTitle.trim() || !formPrice.trim() || !formDesc.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = { ...bodyPayload, type: highlightSubTab, name: formTitle, role: formPrice, quote: formDesc, image: formImage };
    } else if (activeTab === "Applications") {
      if (!formTitle.trim() || !formAuthor.trim() || !formPrice.trim() || !formCategory.trim() || formSkills.length === 0) {
        triggerAlert("Please fill all required fields & select at least one skill.");
        return;
      }
      bodyPayload = {
        ...bodyPayload,
        name: formTitle,
        email: formAuthor,
        phone: formPrice,
        city: formCategory,
        motivation: formDesc,
        skills: formSkills,
        status: formStatus,
        ngo_role: formNgoRole || "Volunteer",
        gender: formGender,
        dob: formDob,
        ...(formPassword && formPassword.trim() ? { password: formPassword.trim() } : {}),
        profile_photo: formProfilePhoto,
        aadhar_number: formAadharNumber,
        aadhar_upload_url: formAadharUploadUrl,
        internship_duration: formInternshipDuration,
        certificate_url: formCertificateUrl,
        certificate_issue_date: formCertificateIssueDate,
        internship_start_date: formStartDate,
        internship_end_date: formEndDate
      };
    } else if (activeTab === "Tasks") {
      if (!taskFormVolunteerId || !taskFormTitle.trim() || !taskFormDate.trim() || !taskFormTime.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = {
        ...bodyPayload,
        volunteer_id: parseInt(taskFormVolunteerId, 10),
        task_title: taskFormTitle,
        task_description: taskFormDesc,
        task_date: taskFormDate,
        task_time: taskFormTime,
        status: taskFormStatus,
        assigned_money: parseFloat(taskFormAssignedMoney) || 0,
        donor_name: taskDonorName,
        donor_email: taskDonorEmail,
        donation_id: taskSelectedDonationId ? parseInt(taskSelectedDonationId, 10) : null,
        cause: taskDonorCause,
        quantity: taskDonorQty,
        donation_amount: taskDonorAmount,
        is_premium: taskIsPremium,
        premium_file: taskPremiumFile
      };
    } else if (activeTab === "PageMedia") {
      if (!formTitle.trim() || !formAuthor.trim() || !formImage.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = {
        key: formAuthor,
        title: formTitle,
        url: formImage,
        type: selectedMediaType
      };
    } else if (activeTab === "PageTexts") {
      if (!formTitle.trim() || !formAuthor.trim() || !formDesc.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = {
        key: formAuthor,
        title: formTitle,
        value: formDesc,
      };
    } else if (activeTab === "ContactInfo") {
      if (!formTitle.trim() || !formDesc.trim() || !formStatus.trim() || !formImage.trim()) {
        triggerAlert("Please fill all required fields.");
        return;
      }
      bodyPayload = {
        ...bodyPayload,
        title: formTitle,
        value: formDesc,
        type: formStatus,
        icon: formImage
      };
    } else if (activeTab === "StarVolunteers") {
      if (!formTitle.trim() || !formGender || !formGrade || !formDesc.trim()) {
        triggerAlert("Please fill all required fields (Name, Gender, Grade, and Reason).");
        return;
      }
      bodyPayload = {
        ...bodyPayload,
        name: formTitle,
        email: formEmail,
        phone: formPhone,
        gender: formGender,
        profile_photo: formProfilePhoto || formImage,
        grade: formGrade,
        reason: formDesc,
        week_label: formWeekLabel,
        tasks_completed: parseInt(formTasksCompleted, 10) || 0,
        volunteer_id: formVolunteerId ? parseInt(formVolunteerId, 10) : null
      };
    } else if (activeTab === "RoleManagement" || activeTab === "Users") {
      if (!formTitle.trim() || !formEmail.trim() || (!editingItem && !formPassword.trim())) {
        triggerAlert("Full Name and email are required.");
        return;
      }
      bodyPayload = {
        ...bodyPayload,
        username: formTitle,
        email: formEmail,
        phone: formPhone,
        dob: formDob,
        gender: formGender || "Male",
        ...(formPassword && formPassword.trim() ? { password: formPassword.trim() } : (!editingItem ? { password: "User@123" } : {})),
        avatar: formProfilePhoto,
        role: activeTab === "Users" ? "user" : formRole,
        ngo_role: (activeTab === "RoleManagement" && formRole === "volunteer") ? formNgoRole : "Volunteer",
      };
    }

    setIsSaving(true);
    try {
      const res = await fetch(endpoint, {
        method: editingItem ? 'PUT' : 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify(bodyPayload)
      });
      let result: any = null;
      try {
        result = await res.json();
      } catch (_) {
        const raw = await res.text().catch(() => '');
        console.error("Non-JSON API response:", raw);
      }
      if (result && result.success) {
        triggerAlert(`${activeTab} record saved successfully!`);
        fetchData();
        setIsModalOpen(false);
      } else {
        triggerAlert(result?.error || `Failed to save record (${res.status}: ${res.statusText || 'Server Error'})`);
      }
    } catch (error: any) {
      console.error("Save error:", error);
      triggerAlert(error?.message || "Failed to save changes.");
    } finally {
      setIsSaving(false);
    }
  };

  const formatWhatsAppNumberDigits = (rawPhone: string) => {
    const digits = String(rawPhone || "").replace(/\D/g, "");
    if (!digits) return "";
    if (digits.length === 10) return `91${digits}`;
    if (digits.length === 11 && digits.startsWith("0")) return `91${digits.slice(1)}`;
    return digits;
  };

  const renderVolWaTemplate = (template: string, app: VolunteerApplication) => {
    return (template || DEFAULT_VOL_WA_TEMPLATE)
      .replace(/\{name\}/gi, app.name || "Volunteer")
      .replace(/\{phone\}/gi, app.phone || "N/A")
      .replace(/\{email\}/gi, app.email || "N/A")
      .replace(/\{city\}/gi, app.city || "N/A")
      .replace(/\{skills\}/gi, (app.skills || []).join(", ") || "General");
  };

  const handleOpenWhatsAppApprovalModal = (app: VolunteerApplication) => {
    const defaultPhone =
      volWaRecipientMode === "custom"
        ? (volWaCustomNumber || app.phone || "")
        : (app.phone || volWaCustomNumber || "");
    setWaApprovalTargetPhone(defaultPhone);
    setWaApprovalMessageText(renderVolWaTemplate(volWaMessageTemplate, app));
    setWaApprovalModalApp(app);
  };

  const handleSaveVolWaSettings = async () => {
    setIsSavingVolWaSettings(true);
    try {
      const res = await fetch('/api/volunteer/approval-settings', {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        credentials: 'include',
        body: JSON.stringify({
          recipient_mode: volWaRecipientMode,
          custom_whatsapp_number: volWaCustomNumber,
          message_template: volWaMessageTemplate,
        }),
      });
      const data = await res.json();
      if (data.success) {
        triggerAlert("WhatsApp approval number & message template saved!");
        setShowVolWaSettings(false);
      } else {
        triggerAlert(data.error || "Failed to save WhatsApp settings.");
      }
    } catch {
      triggerAlert("Error saving WhatsApp approval settings.");
    } finally {
      setIsSavingVolWaSettings(false);
    }
  };

  const handleApproveApp = async (app: VolunteerApplication, openWhatsApp = true, overridePhone?: string, overrideMessage?: string) => {
    setIsApprovingWithWa(true);
    try {
      let approvalSucceeded = app.status === "Approved";
      if (!approvalSucceeded) {
        const res = await fetch('/api/volunteer/approve', {
          method: 'POST',
          headers: getAdminAuthHeaders(),
          credentials: 'include',
          body: JSON.stringify({ id: app.id })
        });
        const data = await res.json();
        if (!data.success) {
          triggerAlert(data.error || "Approval failed.");
          return;
        }
        approvalSucceeded = true;
      }

      if (approvalSucceeded) {
        setWaApprovalModalApp(null);
        fetchData();

        if (openWhatsApp) {
          const targetRaw = overridePhone !== undefined
            ? overridePhone
            : (volWaRecipientMode === "custom" ? (volWaCustomNumber || app.phone || "") : (app.phone || volWaCustomNumber || ""));
          const digits = formatWhatsAppNumberDigits(targetRaw);
          const finalText = overrideMessage !== undefined ? overrideMessage : renderVolWaTemplate(volWaMessageTemplate, app);

          if (!digits) {
            triggerAlert(`Approved ${app.name}, but no valid WhatsApp phone number was provided.`);
            return;
          }

          triggerAlert(
            app.status === "Approved"
              ? `Opening WhatsApp for ${app.name} (+${digits})...`
              : `Application for ${app.name} approved! Opening WhatsApp (+${digits})...`
          );

          const waUrl = `https://wa.me/${digits}?text=${encodeURIComponent(finalText)}`;
          const popup = window.open(waUrl, '_blank', 'noopener,noreferrer');
          if (!popup) {
            window.location.href = waUrl;
          }
        } else {
          triggerAlert(`Application for ${app.name} approved!`);
        }
      }
    } catch (error) {
      console.error("Approve error:", error);
      triggerAlert("Error approving application.");
    } finally {
      setIsApprovingWithWa(false);
    }
  };

  const handlePromote = async (newRole: "user" | "volunteer" | "admin", email: string) => {
    if (!window.confirm(`Are you sure you want to change the role of ${email} to ${newRole}?`)) return;

    try {
      const res = await fetch('/api/admin/promote', {
        method: 'POST',
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({ newRole, email })
      });
      const data = await res.json();
      if (data.success) {
        triggerAlert(data.message || "Role updated successfully!");
        fetchData();
      } else {
        triggerAlert(data.error || "Failed to update role.");
      }
    } catch (e) {
      console.error("Role update error:", e);
      triggerAlert("Error performing role update.");
    }
  };

  const handleOpenCreateNgoRole = () => {
    setEditingNgoRole(null);
    setRoleFormName("");
    setRoleFormDesc("");
    setRoleFormColor("emerald");
    setRoleFormPermissions(["view_events", "mark_self_attendance", "manage_beneficiaries"]);
    setShowRoleBuilderModal(true);
  };

  const handleOpenEditNgoRole = (role: NgoRoleDefinition) => {
    setEditingNgoRole(role);
    setRoleFormName(role.name);
    setRoleFormDesc(role.description || "");
    setRoleFormColor(role.color || "emerald");
    setRoleFormPermissions(Array.isArray(role.permissions) ? role.permissions : []);
    setShowRoleBuilderModal(true);
  };

  const toggleRolePermission = (perm: NgoPermission) => {
    setRoleFormPermissions((prev) =>
      prev.includes(perm) ? prev.filter((p) => p !== perm) : [...prev, perm]
    );
  };

  const handleSaveNgoRole = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!roleFormName.trim()) {
      triggerAlert("Please enter Role Name.");
      return;
    }
    setSavingNgoRole(true);
    try {
      const method = editingNgoRole ? "PUT" : "POST";
      const res = await fetch("/api/roles", {
        method,
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          ...(editingNgoRole ? { id: editingNgoRole.id } : {}),
          name: roleFormName.trim(),
          description: roleFormDesc.trim(),
          color: roleFormColor,
          permissions: roleFormPermissions,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setShowRoleBuilderModal(false);
        if (Array.isArray(data.roles)) setNgoRolesList(data.roles);
        triggerAlert(
          editingNgoRole
            ? `NGO Role "${roleFormName}" updated!`
            : `NGO Role "${roleFormName}" created!`
        );
        fetchData();
      } else {
        triggerAlert(data.error || "Failed to save NGO role.");
      }
    } catch {
      triggerAlert("Error saving NGO role.");
    } finally {
      setSavingNgoRole(false);
    }
  };

  const handleDeleteNgoRole = async (role: NgoRoleDefinition) => {
    if (!window.confirm(`Delete custom NGO role "${role.name}"? Assigned members will revert to "Volunteer".`)) {
      return;
    }
    try {
      const res = await fetch(`/api/roles?id=${encodeURIComponent(String(role.id))}`, {
        method: "DELETE",
        headers: getAdminAuthHeaders(),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        if (Array.isArray(data.roles)) setNgoRolesList(data.roles);
        triggerAlert(`Deleted NGO Role "${role.name}".`);
        fetchData();
      } else {
        triggerAlert(data.error || "Failed to delete NGO role.");
      }
    } catch {
      triggerAlert("Error deleting NGO role.");
    }
  };

  const handleAssignMemberNgoRole = async (
    member: { volunteer_id?: number | string; id?: number | string; email?: string; name?: string },
    ngoRoleName: string
  ) => {
    const busyKey = String(member.email || member.id || member.volunteer_id || "");
    setAssigningNgoRoleKey(busyKey);
    try {
      const res = await fetch("/api/roles", {
        method: "PATCH",
        headers: getAdminAuthHeaders(),
        body: JSON.stringify({
          volunteer_id: member.volunteer_id ?? member.id,
          email: member.email,
          ngo_role: ngoRoleName,
        }),
      });
      const data = await res.json();
      if (res.ok && data.success) {
        triggerAlert(
          `Assigned "${ngoRoleName}" role & portal permissions to ${member.name || member.email}!`
        );
        fetchData();
      } else {
        triggerAlert(data.error || "Failed to assign NGO role.");
      }
    } catch {
      triggerAlert("Error assigning NGO role.");
    } finally {
      setAssigningNgoRoleKey(null);
    }
  };

  const handleOpenAssignTaskModal = (app: VolunteerApplication) => {
    setEditingItem(null);
    setTaskFormVolunteerId(app.id.toString());
    setTaskFormTitle("");
    setTaskFormDesc("");
    setTaskFormDate("");
    setTaskFormTime("");
    setTaskFormStatus("Pending");
    setActiveTab("Tasks");
    setIsModalOpen(true);
  };

  const handleOpenCertificateModal = (app: VolunteerApplication) => {
    setCertVol(app);
    // Pre-fill completion date with app.internship_end_date if available
    setCertDate(app.certificate_issue_date || app.internship_end_date || getFormattedDate());
    setCertStartDate(app.internship_start_date || getFormattedDate());
    // Pre-fill certificate url to "auto" if it is not set (1-click generation)
    setCertUrl(app.certificate_url || "auto");
    setCertText(app.certificate_text || "");
    setCertSigName(app.certificate_signature_name || "");
    setCertSigTitle(app.certificate_signature_title || "Authorized Officer");
    setCertSealText(app.certificate_seal_text || "KANHA SARTHI FOUNDATION SEAL");
    setCertSigImg(app.certificate_signature_image_url || "");
    setCertSealImg(app.certificate_seal_image_url || "");
    setIsCertModalOpen(true);
  };

  const handleSaveCertificate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!certVol) return;

    setIsCertSaving(true);
    try {
      const res = await fetch('/api/volunteer', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...certVol,
          certificate_url: certUrl,
          certificate_issue_date: certDate,
          internship_start_date: certStartDate,
          certificate_text: certText,
          certificate_signature_name: certSigName,
          certificate_signature_title: certSigTitle,
          certificate_seal_text: certSealText,
          certificate_signature_image_url: certSigImg,
          certificate_seal_image_url: certSealImg
        })
      });
      const data = await res.json();
      if (data.success) {
        triggerAlert("Certificate updated successfully!");
        setVolApps(prev => prev.map(app => app.id === certVol.id ? {
          ...app,
          certificate_url: certUrl,
          certificate_issue_date: certDate,
          internship_start_date: certStartDate,
          certificate_text: certText,
          certificate_signature_name: certSigName,
          certificate_signature_title: certSigTitle,
          certificate_seal_text: certSealText,
          certificate_signature_image_url: certSigImg,
          certificate_seal_image_url: certSealImg
        } : app));
        fetchData();
        setIsCertModalOpen(false);
      } else {
        triggerAlert(data.error || "Failed to update certificate.");
      }
    } catch (err) {
      console.error("Error saving certificate:", err);
      triggerAlert("Error saving certificate.");
    } finally {
      setIsCertSaving(false);
    }
  };

  const handleDeletePendingAppDirect = async (app: VolunteerApplication) => {
    if (!window.confirm(`Delete unwanted pending application from "${app.name}" (${app.email || app.phone || 'N/A'})?`)) {
      return;
    }
    setDeletingPendingId(app.id);
    try {
      const endpoint = `/api/volunteer?id=${app.id}${app.email ? `&email=${encodeURIComponent(app.email)}` : ''}`;
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: getAdminAuthHeaders(),
        credentials: 'include',
      });
      const result = await res.json();
      if (result.success) {
        setVolApps((prev) =>
          prev.filter(
            (a) =>
              String(a.id) !== String(app.id) &&
              (!app.email || a.email?.trim().toLowerCase() !== app.email.trim().toLowerCase())
          )
        );
        triggerAlert(`Deleted pending application for ${app.name}.`);
      } else {
        triggerAlert(result.error || 'Failed to delete volunteer application.');
      }
    } catch (error) {
      console.error('Delete pending volunteer error:', error);
      triggerAlert('Failed to delete volunteer application.');
    } finally {
      setDeletingPendingId(null);
    }
  };

  const handleDelete = async (idOrKey: any, extraParam?: string) => {
    const isApp = activeTab === "Applications";
    const isMedia = activeTab === "PageMedia";
    const isTexts = activeTab === "PageTexts";
    const isTasks = activeTab === "Tasks";
    const isStar = activeTab === "StarVolunteers";
    const isDetStories = activeTab === "DetailedStories";
    const isSuccessStories = activeTab === "SuccessStories";
    const isContactInfo = activeTab === "ContactInfo";
    const isContactSub = activeTab === "ContactSubmissions";
    const confirmName = activeTab === "Highlights"
      ? highlightSubTab.substring(0, highlightSubTab.length - 1)
      : activeTab === "Categories"
        ? "Category"
        : (activeTab === "RoleManagement" || activeTab === "Users")
          ? "User Account"
          : isApp ? "Volunteer Application" : isMedia ? "Media Section Banner" : isTexts ? "Text Setting" : isTasks ? "Volunteer Task" : isStar ? "Star Volunteer" : isDetStories ? "Detailed Story" : isSuccessStories ? "Success Story" : isContactInfo ? "Contact Info Card" : isContactSub ? "Contact Message" : activeTab.substring(0, activeTab.length - 1);

    if (!window.confirm(`Are you sure you want to delete this ${confirmName}?`)) return;

    const endpoint = activeTab === "Highlights"
      ? `/api/about-highlights?type=${highlightSubTab}&id=${idOrKey}`
      : activeTab === "Applications"
        ? `/api/volunteer?id=${idOrKey}${extraParam ? `&email=${encodeURIComponent(extraParam)}` : ''}`
        : activeTab === "StarVolunteers"
          ? `/api/volunteer/star?id=${idOrKey}`
          : activeTab === "ContactInfo"
            ? `/api/contact-info?id=${idOrKey}`
            : activeTab === "ContactSubmissions"
              ? `/api/contact?id=${idOrKey}`
              : isMedia
                ? `/api/page-media?key=${idOrKey}`
                : isTexts
                  ? `/api/page-texts?key=${idOrKey}`
                  : isTasks
                    ? `/api/volunteer/tasks?id=${idOrKey}`
                    : activeTab === "StatsCards"
                      ? `/api/stats-cards?id=${idOrKey}`
                      : activeTab === "DetailedStories"
                        ? `/api/stories/detailed?id=${idOrKey}`
                        : activeTab === "SuccessStories"
                          ? `/api/success-stories?id=${idOrKey}`
                          : (activeTab === "RoleManagement" || activeTab === "Users")
                            ? `/api/admin/users?id=${idOrKey}${extraParam ? `&email=${encodeURIComponent(extraParam)}` : ''}`
                            : `/api/${activeTab.toLowerCase()}?id=${idOrKey}`;

    try {
      const res = await fetch(endpoint, {
        method: 'DELETE',
        headers: getAdminAuthHeaders()
      });
      const result = await res.json();
      if (result.success) {
        triggerAlert("Record deleted successfully!");
        if (isTasks) {
          setTasks(prev => prev.filter(t => String(t.id) !== String(idOrKey)));
        }
        if (activeTab === "RoleManagement" || activeTab === "Users") {
          setUsersList(prev => prev.filter(u => String(u.id) !== String(idOrKey) && (!extraParam || u.email?.trim().toLowerCase() !== extraParam.trim().toLowerCase())));
        }
        if (activeTab === "Applications") {
          setVolApps(prev => prev.filter(a => String(a.id) !== String(idOrKey) && (!extraParam || a.email?.trim().toLowerCase() !== extraParam.trim().toLowerCase())));
        }
        fetchData();
      } else {
        triggerAlert(result.error || "Failed to delete record.");
      }
    } catch (error) {
      console.error("Delete error:", error);
      triggerAlert("Failed to delete record.");
    }
  };

  const handleReorderHighlight = async (direction: 'up' | 'down', index: number) => {
    const list = highlightSubTab === "directors" ? [...directors] : [...volunteers];
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= list.length) return;

    // Swap elements
    const temp = list[index];
    list[index] = list[targetIndex];
    list[targetIndex] = temp;

    // Update state immediately for instant feedback
    if (highlightSubTab === "directors") {
      setDirectors(list);
    } else {
      setVolunteers(list);
    }

    try {
      const res = await fetch('/api/about-highlights', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          type: highlightSubTab,
          action: "reorder",
          items: list
        })
      });
      const data = await res.json();
      if (data.success) {
        triggerAlert("Team member order rearranged successfully!");
      } else {
        triggerAlert(data.error || "Failed to update order.");
        fetchData();
      }
    } catch (err) {
      console.error("Reorder highlight error:", err);
      triggerAlert("Error rearranging team members.");
      fetchData();
    }
  };

  // Rearrange Causes
  const handleMoveCause = async (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === causes.length - 1) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const newCauses = [...causes];
    const temp = newCauses[index];
    newCauses[index] = newCauses[targetIndex];
    newCauses[targetIndex] = temp;
    setCauses(newCauses);

    try {
      const orderedIds = newCauses.map(c => c.id);
      const res = await fetch('/api/causes/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedIds })
      });
      const data = await res.json();
      if (data.success) {
        triggerAlert("Causes order rearranged successfully!");
      } else {
        triggerAlert(data.error || "Failed to update causes order.");
        fetchData();
      }
    } catch (err) {
      console.error("Reorder causes error:", err);
      triggerAlert("Error rearranging causes.");
      fetchData();
    }
  };

  // Rearrange Reviews
  const handleMoveReview = async (index: number, direction: 'up' | 'down') => {
    if (direction === 'up' && index === 0) return;
    if (direction === 'down' && index === reviews.length - 1) return;
    const targetIndex = direction === 'up' ? index - 1 : index + 1;
    const newReviews = [...reviews];
    const temp = newReviews[index];
    newReviews[index] = newReviews[targetIndex];
    newReviews[targetIndex] = temp;
    setReviews(newReviews);

    try {
      const orderedIds = newReviews.map(r => r.id);
      const res = await fetch('/api/reviews/reorder', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ orderedIds })
      });
      const data = await res.json();
      if (data.success) {
        triggerAlert("Reviews order rearranged successfully!");
      } else {
        triggerAlert(data.error || "Failed to update reviews order.");
        fetchData();
      }
    } catch (err) {
      console.error("Reorder reviews error:", err);
      triggerAlert("Error rearranging reviews.");
      fetchData();
    }
  };

  // Save Monthly Category Settings
  const handleSaveMonthlyCategory = async (categoryData: any) => {
    try {
      setIsMonthlySaving(true);
      const res = await fetch('/api/monthly-donation', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(categoryData)
      });
      const data = await res.json();
      if (data.success) {
        triggerAlert(`${categoryData.name || 'Category'} monthly settings saved!`);
        if (data.categories) setMonthlyConfigs(data.categories);
      } else {
        triggerAlert(data.error || "Failed to save monthly settings.");
      }
    } catch (err) {
      console.error("Error saving monthly config:", err);
      triggerAlert("Error saving monthly settings.");
    } finally {
      setIsMonthlySaving(false);
    }
  };

  // Pre-hydration loading state to prevent flash of login page or hydration mismatches
  if (!isMounted) {
    return (
      <div className="bg-zinc-950 text-white min-h-screen flex items-center justify-center font-sans px-4">
        <div className="text-center">
          <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-[#F3A61E] mx-auto mb-4"></div>
          <p className="text-xs text-zinc-400">Loading Admin Portal...</p>
        </div>
      </div>
    );
  }

  // Auth Portal Render Flow
  if (!isLoggedIn) {
    return (
      <div className="bg-zinc-950 text-white min-h-screen flex items-center justify-center font-sans px-4">
        <div className="w-full max-w-md bg-zinc-900 border border-zinc-800/80 p-8 rounded-3xl shadow-2xl">
          <div className="text-center mb-8">
            <div className="relative inline-block mb-4 px-6 py-2 bg-zinc-950/40 rounded-2xl border border-zinc-800/40">
              <img
                src="/kanha_logo_round.png"
                alt="Kanha Sarthi Foundation Logo"
                className="h-12 w-auto mx-auto object-contain relative z-10"
              />
            </div>
            <h1 className="text-2xl font-black">
              {authMode === "signin" && "Admin Sign In"}
              {authMode === "signup" && "Admin Registration"}
              {authMode === "forgot" && "Admin Recovery"}
            </h1>
            <p className="text-xs text-zinc-400 mt-1">
              {authMode === "signin" && "Sign in to access custom site settings & records."}
              {authMode === "signup" && "Create a new admin portal profile credential."}
              {authMode === "forgot" && "Reset your portal access password."}
            </p>
          </div>

          <form onSubmit={handleAuthSubmit} className="space-y-4 text-left">
            {authMode === "signin" && adminMfaToken ? (
              <div className="space-y-4">
                <div className="p-3 rounded-xl bg-emerald-950/30 border border-emerald-700/40 text-xs text-emerald-300">
                  <p className="font-black uppercase tracking-wider text-[10px] mb-1">
                    {adminMfaMethod === "totp" ? "🔐 Authenticator App 2FA Required" : "📧 Email Verification Code Sent"}
                  </p>
                  <p>{adminMfaMessage}</p>
                </div>
                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">
                    6-Digit Verification Code
                  </label>
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    autoFocus
                    value={adminMfaOtp}
                    onChange={(e) => setAdminMfaOtp(e.target.value.replace(/\D/g, ""))}
                    placeholder="000000"
                    className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-base text-center tracking-[0.4em] font-black text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-all"
                  />
                </div>
                {authError && <p className="text-xs text-red-400 font-medium bg-red-950/20 p-2.5 rounded-lg border border-red-900/35">{authError}</p>}
                <button
                  type="submit"
                  disabled={adminMfaOtp.length < 6}
                  className="w-full py-3 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-sm font-black uppercase tracking-wider rounded-xl transition-all shadow-lg cursor-pointer disabled:opacity-50"
                >
                  Verify & Sign In
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setAdminMfaToken("");
                    setAdminMfaOtp("");
                    setAuthError("");
                  }}
                  className="w-full py-2 text-xs font-bold text-zinc-400 hover:text-white cursor-pointer"
                >
                  ← Back to Password
                </button>
              </div>
            ) : (
              <>
            {/* Username for signin & signup */}
            {authMode !== "forgot" && (
              <div>
                <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Username / Login ID</label>
                <input
                  type="text"
                  required
                  value={authUsername}
                  onChange={(e) => setAuthUsername(e.target.value)}
                  placeholder="e.g. admin"
                  className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-all"
                />
              </div>
            )}

            {/* Email for signup & forgot */}
            {authMode !== "signin" && (
              <div>
                <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Email Address</label>
                <input
                  type="email"
                  required
                  value={authEmail}
                  onChange={(e) => setAuthEmail(e.target.value)}
                  placeholder="name@kanha.org"
                  className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-all"
                />
              </div>
            )}

            {/* Password for signin & signup */}
            {authMode !== "forgot" && (
              <div>
                <div className="flex justify-between items-center mb-2">
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider">Password</label>
                  {authMode === "signin" && (
                    <button
                      type="button"
                      onClick={() => {
                        setAuthMode("forgot");
                        setAuthError("");
                      }}
                      className="text-xs font-bold text-emerald-450 hover:underline cursor-pointer"
                    >
                      Forgot Password?
                    </button>
                  )}
                </div>
                <input
                  type="password"
                  required
                  value={authPassword}
                  onChange={(e) => setAuthPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-all"
                />
              </div>
            )}

            {/* Confirm Password for signup only */}
            {authMode === "signup" && (
              <div>
                <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Confirm Password</label>
                <input
                  type="password"
                  required
                  value={authConfirmPassword}
                  onChange={(e) => setAuthConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 transition-all"
                />
              </div>
            )}

            {/* Alerts state */}
            {authError && <p className="text-xs text-red-400 font-medium bg-red-950/20 p-2.5 rounded-lg border border-red-900/35">{authError}</p>}
            {authSuccess && <p className="text-xs text-emerald-450 font-medium bg-emerald-950/20 p-2.5 rounded-lg border border-emerald-900/35">{authSuccess}</p>}

            <button
              type="submit"
              className="w-full py-3 mt-4 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-sm font-black uppercase tracking-wider rounded-xl transition-all duration-300 active:scale-98 shadow-lg cursor-pointer"
            >
              {authMode === "signin" && "Sign In"}
              {authMode === "signup" && "Sign Up Admin"}
              {authMode === "forgot" && "Send Recovery Link"}
            </button>
              </>
            )}
          </form>

          {/* Form Actions Footer */}
          <div className="mt-8 text-center text-xs font-medium text-zinc-400 border-t border-zinc-800/80 pt-6">
            {authMode === "signin" && (
              <p>
                Need access?{" "}
                <button onClick={() => { setAuthMode("signup"); setAuthError(""); }} className="font-extrabold text-emerald-450 hover:underline cursor-pointer">
                  Register Admin Profile
                </button>
              </p>
            )}
            {authMode !== "signin" && (
              <p>
                Already have credentials?{" "}
                <button onClick={() => { setAuthMode("signin"); setAuthError(""); }} className="font-extrabold text-emerald-450 hover:underline cursor-pointer">
                  Back to Sign In
                </button>
              </p>
            )}
          </div>

        </div>
      </div>
    );
  }

  return (
    <div className="bg-zinc-950 text-white min-h-screen py-16 px-4 md:px-8 font-sans">

      {/* Hidden File Input for PageMedia manager */}
      <input
        type="file"
        ref={fileInputRef}
        accept={selectedMediaType === "video" ? "video/*" : "image/*"}
        onChange={handleMediaFileChange}
        className="hidden"
      />

      {/* Toast Alert Indicator */}
      <AnimatePresence>
        {alertMsg && (() => {
          const isError = /fail|error|denied|required|missing|invalid/i.test(alertMsg);
          return (
            <motion.div
              initial={{ opacity: 0, y: -20 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -20 }}
              className={`fixed top-6 right-6 z-[9999] border px-6 py-3 rounded-xl shadow-2xl font-bold flex items-center gap-2 pointer-events-auto ${
                isError 
                  ? 'bg-[#4A1515] border-red-500/40 text-red-200' 
                  : 'bg-[#1E4D2B] border-emerald-500/30 text-white'
              }`}
            >
              {isError ? (
                <svg className="h-5 w-5 text-red-400 fill-current" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
              ) : (
                <svg className="h-5 w-5 text-emerald-400 fill-current" viewBox="0 0 20 20">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zm3.707-9.293a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" />
                </svg>
              )}
              {alertMsg}
            </motion.div>
          );
        })()}
      </AnimatePresence>

      {/* Real-time Admin Notification Banner for Volunteer Task Completion Proofs */}
      {(() => {
        const pendingProofs = Array.isArray(tasks)
          ? tasks.filter(t => t.status === "Completed" && t.proof_media && !t.admin_verified)
          : [];
        if (pendingProofs.length === 0) return null;
        const latestPending = pendingProofs[0];
        const vol = volApps.find(a => String(a.id) === String(latestPending.volunteer_id));

        return (
          <div className="fixed top-6 left-1/2 -translate-x-1/2 z-50 w-full max-w-xl px-4 animate-bounce">
            <div className="bg-zinc-950 border-2 border-emerald-500 text-white p-4 rounded-2xl shadow-2xl backdrop-blur-md flex items-center justify-between gap-4">
              <div className="flex items-center gap-3 text-left">
                <div className="h-10 w-10 rounded-xl bg-emerald-950 border border-emerald-500/50 flex items-center justify-center text-xl shrink-0">
                  🔔
                </div>
                <div>
                  <h4 className="text-xs font-black text-emerald-400 uppercase tracking-wider">
                    New Task Proof Submitted ({pendingProofs.length})
                  </h4>
                  <p className="text-xs font-extrabold text-white mt-0.5">
                    {vol ? vol.name : `Volunteer ID: ${latestPending.volunteer_id}`} • {latestPending.task_title}
                  </p>
                  <p className="text-[10px] text-zinc-400">
                    Budget: ₹{latestPending.assigned_money || 0} • Spent: ₹{latestPending.money_spent || 0}
                  </p>
                </div>
              </div>
              <button
                onClick={() => {
                  setViewingTaskProof(latestPending);
                  setIsViewProofModalOpen(true);
                }}
                className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider rounded-xl cursor-pointer shadow-md transition-all border border-emerald-500/40 shrink-0"
              >
                Review & Approve 🚀
              </button>
            </div>
          </div>
        );
      })()}

      <div className="mx-auto max-w-7xl">

        {/* Header Dashboard section */}
        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 mb-10 border-b border-zinc-800 pb-8">
          <div>
            <h1 className="text-3xl font-extrabold tracking-tight">Admin Dashboard</h1>
            <p className="mt-1 text-sm text-zinc-400">Manage campaign causes, reviews, blog posts, photo gallery, live donations, and team highlights dynamically.</p>
          </div>

          <div className="flex items-center gap-3">
            {/* Admin Avatar Circle Header Info */}
            <div
              onClick={() => setActiveTab("AdminProfile")}
              className="flex items-center gap-2.5 cursor-pointer group bg-zinc-900 border border-zinc-800 rounded-full px-3.5 py-1.5 hover:border-[#F3A61E] transition-all"
              title="Edit Profile"
            >
              <img
                src={adminAvatar}
                alt="Admin Profile"
                className="h-7 w-7 rounded-full object-cover border border-zinc-800 shadow-inner group-hover:scale-105 transition-transform"
              />
              <div className="flex flex-col text-left">
                <span className="text-xs font-bold text-zinc-300 group-hover:text-white transition-colors leading-tight">
                  {adminUsername}
                </span>
                <span className="text-[9px] font-black uppercase tracking-wider text-emerald-400 leading-none mt-0.5">
                  Role: Admin
                </span>
              </div>
            </div>
            {activeTab !== "Applications" && activeTab !== "ContactSubmissions" && activeTab !== "Navbar" && activeTab !== "Footer" && activeTab !== "AdminProfile" && activeTab !== "SpotlightCampaign" && activeTab !== "FestivalPopup" && activeTab !== "DonateMonthly" && activeTab !== "MonthlySubscriptions" && activeTab !== "Reminders" && (
              <button
                onClick={openAddModal}
                className="px-5 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-full transition-all cursor-pointer flex items-center gap-2 border border-emerald-800/40"
              >
                <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 4v16m8-8H4" />
                </svg>
                Add {activeTab === "Users" ? "User" : activeTab === "Blogs" ? "Blog" : activeTab === "Highlights" ? (highlightSubTab === "directors" ? "Director" : "Volunteer") : activeTab === "Tasks" ? "Volunteer Task" : activeTab === "StarVolunteers" ? "Star Volunteer" : activeTab === "PageMedia" ? "Banner/Media Setting" : activeTab === "PageTexts" ? "Text Setting" : activeTab === "Categories" ? "Category" : activeTab === "ContactInfo" ? "Contact Card" : activeTab === "RoleManagement" ? "User Account" : activeTab.substring(0, activeTab.length - 1)}
              </button>
            )}
            <a
              href="/admin/events"
              className="px-4 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-full transition-all flex items-center gap-1.5 shadow border border-emerald-500/30"
            >
              📅 Events &amp; Attendance
            </a>
            <a
              href="/admin/id-card"
              className="px-4 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase tracking-wider rounded-full transition-all flex items-center gap-1.5 shadow"
            >
              🆔 ID Card Studio
            </a>
            <button
              onClick={handleSeedDB}
              disabled={isSeeding}
              className="px-5 py-2.5 bg-amber-650 hover:bg-amber-700 text-white text-xs font-black uppercase tracking-wider rounded-full transition-all cursor-pointer disabled:opacity-50 border border-amber-600/30"
            >
              {isSeeding ? "Syncing..." : "Sync JSON to DB"}
            </button>
            <button
              onClick={handleLogout}
              className="px-5 py-2.5 bg-zinc-900 border border-zinc-800 text-zinc-400 hover:text-white text-xs font-black uppercase tracking-wider rounded-full transition-all cursor-pointer"
            >
              Logout
            </button>
          </div>
        </div>

        {/* Pending Volunteer Applications Notification Banner */}
        {(() => {
          const pendingApps = volApps.filter(app => app.status === "Pending" || !app.status);
          if (pendingApps.length === 0) return null;
          return (
            <div className="mb-8 p-4 bg-amber-500/10 border border-amber-500/20 rounded-2xl flex flex-wrap items-center justify-between gap-3 text-amber-200 text-xs font-bold shadow-md">
              <div className="flex items-center gap-2">
                <span className="text-sm">🔔</span>
                <span>You have {pendingApps.length} pending volunteer {pendingApps.length === 1 ? "application" : "applications"} awaiting review and approval.</span>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setActiveTab("Applications")}
                  className="px-4 py-1.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black rounded-lg transition-colors cursor-pointer text-[10px] font-black uppercase tracking-wider shadow-sm"
                >
                  Review Apps
                </button>
                <button
                  type="button"
                  disabled={deletingPendingId !== null}
                  onClick={() => {
                    if (pendingApps.length === 1) {
                      handleDeletePendingAppDirect(pendingApps[0]);
                    } else {
                      setShowPendingDeleteModal(true);
                    }
                  }}
                  className="px-3.5 py-1.5 bg-red-600/20 hover:bg-red-600 border border-red-500/40 text-red-200 hover:text-white rounded-lg transition-colors cursor-pointer text-[10px] font-black uppercase tracking-wider shadow-sm disabled:opacity-50"
                  title="Delete unwanted pending volunteer applications"
                >
                  🗑️ Delete
                </button>
              </div>
            </div>
          );
        })()}

        {/* Tab Selection Row */}
        <div className="flex border-b border-zinc-900 gap-1.5 mb-10 overflow-x-auto pb-2 scrollbar-none">
          {(["Causes", "SpotlightCampaign", "FestivalPopup", "DonateMonthly", "MonthlySubscriptions", "Reminders", "Users", "Applications", "Tasks", "StarVolunteers", "Reviews", "Blogs", "Stories", "DetailedStories", "SuccessStories", "Donations", "PaymentSettings", "Beneficiaries", "Highlights", "ContactInfo", "ContactSubmissions", "PageMedia", "PageTexts", "StatsCards", "Categories", "RoleManagement", "AuditLogs", "Navbar", "Footer", "WhatsAppCommunity", "AdminProfile"] as TabType[]).map((tab) => {
            const isTabActive = activeTab === tab;
            const pendingCount = tab === "Applications" ? volApps.filter(a => a.status === "Pending" || !a.status).length : 0;
            const pendingBenCount = tab === "Beneficiaries"
              ? beneficiariesList.filter((b: any) => (b.verification_status || (b.is_verified ? "Verified" : "Pending")) === "Pending").length
              : 0;
            const monthlyDueCount = tab === "MonthlySubscriptions"
              ? monthlySchedules.filter((s: any) => s.is_due_today && !s.notified_today).length
              : 0;
            const usersCount = tab === "Users" ? usersList.filter(u => u.role === "user" || !u.role).length : 0;
            return (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`px-6 py-2.5 rounded-xl text-xs font-black uppercase tracking-wider transition-all cursor-pointer whitespace-nowrap flex items-center gap-1.5 ${isTabActive
                  ? "bg-[#F3A61E] text-black shadow-lg"
                  : "bg-zinc-900/50 text-zinc-400 hover:text-white border border-zinc-800/20"
                  }`}
              >
                <span>
                  {tab === "Users" ? "👤 Registered Users" : tab === "SpotlightCampaign" ? "⭐ Spotlight Campaign" : tab === "FestivalPopup" ? "🎉 Festival Popup" : tab === "DonateMonthly" ? "💳 Donate Monthly" : tab === "MonthlySubscriptions" ? "🔁 Monthly Donors & Dates" : tab === "Reminders" ? "🎂 Birthdays & Renewals" : tab === "StarVolunteers" ? "Star Volunteers" : tab === "Applications" ? "Volunteer Apps" : tab === "PageMedia" ? "Page Banners & Media" : tab === "PageTexts" ? "Page Layout Texts" : tab === "StatsCards" ? "Stats Ribbon" : tab === "RoleManagement" ? "Role Manager" : tab === "AuditLogs" ? "🛡️ Security & Audit Logs" : tab === "PaymentSettings" ? "📱 Payment & QR" : tab === "Navbar" ? "Navbar Config" : tab === "Footer" ? "Footer Config" : tab === "AdminProfile" ? "My Profile" : tab === "DetailedStories" ? "Detailed Stories" : tab === "SuccessStories" ? "Success Stories" : tab === "ContactInfo" ? "Contact Info Cards" : tab === "ContactSubmissions" ? "Contact Messages" : tab === "WhatsAppCommunity" ? "WhatsApp Community" : tab === "Beneficiaries" ? "Beneficiaries (Underprivileged)" : tab}
                </span>
                {pendingCount > 0 && (
                  <span className="px-2 py-0.5 bg-red-650 text-white text-[9px] font-black rounded-full shadow-sm animate-bounce">
                    {pendingCount}
                  </span>
                )}
                {pendingBenCount > 0 && (
                  <span className="px-2 py-0.5 bg-amber-500 text-black text-[9px] font-black rounded-full shadow-sm">
                    {pendingBenCount} Verify
                  </span>
                )}
                {monthlyDueCount > 0 && (
                  <span className="px-2 py-0.5 bg-emerald-500 text-black text-[9px] font-black rounded-full shadow-sm animate-pulse">
                    {monthlyDueCount} Due
                  </span>
                )}
                {tab === "Users" && usersCount > 0 && (
                  <span className="px-2 py-0.5 bg-emerald-500/20 text-emerald-300 border border-emerald-500/30 text-[9px] font-black rounded-full">
                    {usersCount}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Highlights Inner Sub-Tabs */}
        {activeTab === "Highlights" && (
          <div className="flex gap-2 mb-8 text-left">
            <button
              onClick={() => setHighlightSubTab("directors")}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${highlightSubTab === "directors" ? 'bg-zinc-800 text-[#F3A61E] border border-[#F3A61E]/30' : 'bg-zinc-900/40 text-zinc-450 hover:text-white'
                }`}
            >
              Directors List
            </button>
            <button
              onClick={() => setHighlightSubTab("volunteers")}
              className={`px-5 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer ${highlightSubTab === "volunteers" ? 'bg-zinc-800 text-[#F3A61E] border border-[#F3A61E]/30' : 'bg-zinc-900/40 text-zinc-450 hover:text-white'
                }`}
            >
              Volunteers List
            </button>
          </div>
        )}

        {/* Records Listing table grids */}
        {isLoading ? (
          <div className="text-center py-20">
            <div className="animate-spin rounded-full h-10 w-10 border-t-2 border-b-2 border-emerald-500 mx-auto" />
            <p className="mt-4 text-sm text-zinc-400">Loading {activeTab === "Applications" ? "Volunteer Apps" : activeTab === "PageMedia" ? "Page Banners" : activeTab === "PageTexts" ? "Page Texts" : activeTab}...</p>
          </div>
        ) : (
          <div className="overflow-x-auto bg-zinc-900/30 border border-zinc-800/50 rounded-2xl">
            {activeTab === "Causes" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-4 py-4 text-center w-24">Order</th>
                    <th className="px-6 py-4">Preview</th>
                    <th className="px-6 py-4">Title</th>
                    <th className="px-6 py-4">Category</th>
                    <th className="px-6 py-4">Price</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {causes.map((c, index) => (
                    <tr key={c.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-4 py-4 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleMoveCause(index, 'up')}
                            disabled={index === 0}
                            title="Move Up"
                            className="h-7 w-7 rounded-lg bg-zinc-850 hover:bg-zinc-750 disabled:opacity-20 text-zinc-300 hover:text-white flex items-center justify-center text-xs font-black cursor-pointer disabled:cursor-not-allowed transition-all border border-zinc-800"
                          >
                            ▲
                          </button>
                          <span className="text-xs font-mono text-zinc-400 font-bold min-w-5 text-center">
                            #{index + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleMoveCause(index, 'down')}
                            disabled={index === causes.length - 1}
                            title="Move Down"
                            className="h-7 w-7 rounded-lg bg-zinc-850 hover:bg-zinc-750 disabled:opacity-20 text-zinc-300 hover:text-white flex items-center justify-center text-xs font-black cursor-pointer disabled:cursor-not-allowed transition-all border border-zinc-800"
                          >
                            ▼
                          </button>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {c.video ? (
                          <div className="relative h-10 w-14 rounded-lg overflow-hidden border border-zinc-800"><video src={c.video} className="h-full w-full object-cover" muted /></div>
                        ) : (
                          <img src={c.image} alt={c.title} className="h-10 w-14 object-cover rounded-lg border border-zinc-800" />
                        )}
                      </td>
                      <td className="px-6 py-4"><p className="text-sm font-bold text-white line-clamp-1 max-w-xs">{c.title}</p></td>
                      <td className="px-6 py-4"><span className="px-2.5 py-0.5 rounded bg-zinc-800 text-[#F3A61E] text-[10px] font-black">{c.category}</span></td>
                      <td className="px-6 py-4"><p className="text-sm font-extrabold text-[#F3A61E]">{c.price}</p></td>
                      <td className="px-6 py-4 text-right"><div className="flex justify-end gap-2"><button onClick={() => openEditModal(c)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button><button onClick={() => handleDelete(c.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "Reviews" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-4 py-4 text-center w-24">Order</th>
                    <th className="px-6 py-4">Video Preview</th>
                    <th className="px-6 py-4">Title</th>
                    <th className="px-6 py-4">Author</th>
                    <th className="px-6 py-4">Description snippet</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {reviews.map((r, index) => (
                    <tr key={r.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-4 py-4 whitespace-nowrap text-center">
                        <div className="flex items-center justify-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleMoveReview(index, 'up')}
                            disabled={index === 0}
                            title="Move Up"
                            className="h-7 w-7 rounded-lg bg-zinc-850 hover:bg-zinc-750 disabled:opacity-20 text-zinc-300 hover:text-white flex items-center justify-center text-xs font-black cursor-pointer disabled:cursor-not-allowed transition-all border border-zinc-800"
                          >
                            ▲
                          </button>
                          <span className="text-xs font-mono text-zinc-400 font-bold min-w-5 text-center">
                            #{index + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => handleMoveReview(index, 'down')}
                            disabled={index === reviews.length - 1}
                            title="Move Down"
                            className="h-7 w-7 rounded-lg bg-zinc-850 hover:bg-zinc-750 disabled:opacity-20 text-zinc-300 hover:text-white flex items-center justify-center text-xs font-black cursor-pointer disabled:cursor-not-allowed transition-all border border-zinc-800"
                          >
                            ▼
                          </button>
                        </div>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap"><div className="relative h-10 w-14 rounded-lg overflow-hidden border border-zinc-800"><video src={r.video} className="h-full w-full object-cover" muted /></div></td>
                      <td className="px-6 py-4"><p className="text-sm font-bold text-white line-clamp-1 max-w-xs">{r.title}</p></td>
                      <td className="px-6 py-4"><p className="text-xs text-gray-300 font-bold">{r.author}</p></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-400 line-clamp-1 max-w-xs">{r.desc}</p></td>
                      <td className="px-6 py-4 text-right"><div className="flex justify-end gap-2"><button onClick={() => openEditModal(r)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button><button onClick={() => handleDelete(r.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "Blogs" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider"><th className="px-6 py-4">Thumbnail</th><th className="px-6 py-4">Title</th><th className="px-6 py-4">Publish Date</th><th className="px-6 py-4">Excerpt</th><th className="px-6 py-4 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {blogs.map((b) => (
                    <tr key={b.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap"><img src={b.image} alt={b.title} className="h-10 w-14 object-cover rounded-lg border border-zinc-800" /></td>
                      <td className="px-6 py-4"><p className="text-sm font-bold text-white line-clamp-1 max-w-xs">{b.title}</p></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-300 font-bold">{b.date}</p></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-400 line-clamp-1 max-w-xs">{b.excerpt}</p></td>
                      <td className="px-6 py-4 text-right"><div className="flex justify-end gap-2"><button onClick={() => openEditModal(b)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button><button onClick={() => handleDelete(b.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "Stories" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider"><th className="px-6 py-4">Image preview</th><th className="px-6 py-4">Alternative Alt Text</th><th className="px-6 py-4 text-right">Actions</th></tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {stories.map((s) => (
                    <tr key={s.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap"><img src={s.url} alt={s.alt} className="h-10 w-14 object-cover rounded-lg border border-zinc-800" /></td>
                      <td className="px-6 py-4"><p className="text-sm font-bold text-white">{s.alt}</p></td>
                      <td className="px-6 py-4 text-right"><div className="flex justify-end gap-2"><button onClick={() => openEditModal(s)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button><button onClick={() => handleDelete(s.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button></div></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "ContactInfo" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Icon</th>
                    <th className="px-6 py-4">Title</th>
                    <th className="px-6 py-4">Type</th>
                    <th className="px-6 py-4">Value</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {contactInfoList.map((c) => (
                    <tr key={c.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4"><span className="px-3 py-1 bg-zinc-800 rounded font-mono text-xs text-white">{c.icon}</span></td>
                      <td className="px-6 py-4"><p className="text-sm font-bold text-white">{c.title}</p></td>
                      <td className="px-6 py-4"><span className="px-2.5 py-0.5 rounded bg-zinc-800 text-[#52c47c] text-[10px] font-black">{c.type}</span></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-400 whitespace-pre-line max-w-xs">{c.value}</p></td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={() => openEditModal(c)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button>
                          <button onClick={() => handleDelete(c.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "ContactSubmissions" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Date</th>
                    <th className="px-6 py-4">Name</th>
                    <th className="px-6 py-4">Email</th>
                    <th className="px-6 py-4">Phone</th>
                    <th className="px-6 py-4">Message</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {contactSubmissionsList.map((s) => (
                    <tr key={s.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4"><p className="text-xs text-zinc-400">{new Date(s.created_at || s.id).toLocaleString()}</p></td>
                      <td className="px-6 py-4"><p className="text-sm font-bold text-white">{s.name}</p></td>
                      <td className="px-6 py-4"><a href={`mailto:${s.email}`} className="text-xs text-[#F3A61E] hover:underline">{s.email}</a></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-300">{s.phone || "-"}</p></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-400 max-w-sm whitespace-pre-line">{s.message}</p></td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={() => handleDelete(s.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "DetailedStories" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Image preview</th>
                    <th className="px-6 py-4">Title</th>
                    <th className="px-6 py-4">Category</th>
                    <th className="px-6 py-4">Stats Highlight</th>
                    <th className="px-6 py-4">Date</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {detailedStories.map((ds) => (
                    <tr key={ds.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <img src={ds.image} alt={ds.title} className="h-10 w-14 object-cover rounded-lg border border-zinc-800" />
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm font-bold text-white">{ds.title}</p>
                        <p className="text-xs text-zinc-500 line-clamp-1 max-w-xs">{ds.desc}</p>
                      </td>
                      <td className="px-6 py-4"><span className="px-2.5 py-1 bg-zinc-800 text-emerald-400 text-[10px] font-bold rounded-full uppercase tracking-wider">{ds.category}</span></td>
                      <td className="px-6 py-4"><p className="text-sm text-amber-500 font-bold">{ds.stats}</p></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-400">{ds.date}</p></td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={() => openEditModal(ds)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button>
                          <button onClick={() => handleDelete(ds.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "SuccessStories" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Image preview</th>
                    <th className="px-6 py-4">Title</th>
                    <th className="px-6 py-4">Description</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {successStories.map((ss) => (
                    <tr key={ss.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap">
                        <img src={ss.image} alt={ss.title} className="h-10 w-14 object-cover rounded-lg border border-zinc-800" />
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm font-bold text-white">{ss.title}</p>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-xs text-zinc-400 line-clamp-2 max-w-lg">{ss.desc}</p>
                      </td>
                      <td className="px-6 py-4 text-right">
                        <div className="flex justify-end gap-2">
                          <button onClick={() => openEditModal(ss)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button>
                          <button onClick={() => handleDelete(ss.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "Donations" && (() => {
              const filteredReportDonations = getFilteredReportDonations(donationStatusFilter);
              const confirmedDonationsAll = donations.filter(isDonationConfirmed);
              const pendingDonationsAll = donations.filter((d) => !isDonationConfirmed(d));
              const parseAmt = (d: any) => parseFloat(String(d?.amount || "0").replace(/[^0-9.]/g, "")) || 0;
              const confirmedTotalAmt = confirmedDonationsAll.reduce((s, d) => s + parseAmt(d), 0);
              const pendingTotalAmt = pendingDonationsAll.reduce((s, d) => s + parseAmt(d), 0);
              const filteredTotalAmt = filteredReportDonations.reduce((s, d) => s + parseAmt(d), 0);

              return (
                <div className="space-y-6">
                  {/* Live Donations vs Stats Ribbon Reconciliation Banner */}
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-left">
                    <div className="p-4 rounded-2xl bg-emerald-950/30 border border-emerald-500/35">
                      <span className="text-[10px] font-black uppercase text-emerald-300 block">
                        ✅ Confirmed Paid (Matches Stats Ribbon)
                      </span>
                      <span className="text-2xl font-black text-[#52c47c] mt-1 block">
                        ₹{confirmedTotalAmt.toLocaleString("en-IN")}
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {confirmedDonationsAll.length} verified / paid donations
                      </span>
                    </div>
                    <div className="p-4 rounded-2xl bg-amber-950/30 border border-amber-500/35">
                      <span className="text-[10px] font-black uppercase text-amber-300 block">
                        ⏳ Pending / Verify QR (Excluded from Ribbon)
                      </span>
                      <span className="text-2xl font-black text-[#F3A61E] mt-1 block">
                        ₹{pendingTotalAmt.toLocaleString("en-IN")}
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {pendingDonationsAll.length} unpaid or unverified QR orders
                      </span>
                    </div>
                    <div className="p-4 rounded-2xl bg-zinc-900/60 border border-zinc-800">
                      <span className="text-[10px] font-black uppercase text-zinc-400 block">
                        📊 Current Report Total
                      </span>
                      <span className="text-2xl font-black text-white mt-1 block">
                        ₹{filteredTotalAmt.toLocaleString("en-IN")}
                      </span>
                      <span className="text-[11px] text-zinc-400">
                        {filteredReportDonations.length} records in active filter
                      </span>
                    </div>
                  </div>
                  {/* Premium Callout to full Dashboard */}
                  <div className="bg-gradient-to-r from-emerald-950/30 to-zinc-900/50 border border-emerald-500/20 p-6 rounded-3xl flex flex-col md:flex-row md:items-center justify-between gap-6 shadow-xl">
                    <div className="space-y-2 text-left">
                      <div className="flex items-center gap-2">
                        <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                        <h4 className="text-sm font-black uppercase tracking-wider text-emerald-400">Live Donations Control Room</h4>
                      </div>
                      <h3 className="text-xl font-bold text-white">Looking for the detailed Donations Dashboard?</h3>
                      <p className="text-xs text-zinc-400 max-w-2xl">
                        Open the full dashboard to view premium checkout metadata (anonymous donor names, birthday/meal/studykit quantities, dedication messages, photo wishes, video wishes, and transaction history) and manage records.
                      </p>
                    </div>
                    <a
                      href="/admin/donations"
                      className="px-6 py-3.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase tracking-widest rounded-2xl transition-all cursor-pointer text-center flex items-center justify-center gap-2 shadow-lg hover:shadow-amber-500/10 hover:scale-[1.02]"
                    >
                      <svg className="h-4 w-4 shrink-0 stroke-[2.5]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                      </svg>
                      <span>Open Donations Dashboard</span>
                    </a>
                  </div>

                  {/* PDF/Print Report Control Panel */}
                  <div className="bg-zinc-900/50 border border-zinc-800/60 p-6 rounded-2xl space-y-5">
                    <h3 className="text-sm font-black uppercase tracking-wider text-[#F3A61E] mb-2 flex items-center gap-2">
                      <svg className="h-5 w-5 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                        <path strokeLinecap="round" strokeLinejoin="round" d="M9 17v-2a4 4 0 00-4-4H5m14 0h-3a4 4 0 00-4 4v2m21 2h-1a2 2 0 01-2-2V5a2 2 0 00-2-2H9a2 2 0 00-2 2v12a2 2 0 01-2 2H3" />
                      </svg>
                      Donation Report Generator (Print / PDF)
                    </h3>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">Filter Type</label>
                        <select
                          value={reportFilterType}
                          onChange={(e) => setReportFilterType(e.target.value as "date" | "month")}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        >
                          <option value="date">Date Range</option>
                          <option value="month">Month-wise</option>
                        </select>
                      </div>

                      {reportFilterType === "date" ? (
                        <>
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">From Date</label>
                            <input
                              type="date"
                              value={reportStartDate}
                              onChange={(e) => setReportStartDate(e.target.value)}
                              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none text-zinc-300"
                            />
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">To Date</label>
                            <input
                              type="date"
                              value={reportEndDate}
                              onChange={(e) => setReportEndDate(e.target.value)}
                              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none text-zinc-300"
                            />
                          </div>
                        </>
                      ) : (
                        <>
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">Select Month</label>
                            <select
                              value={reportMonth}
                              onChange={(e) => setReportMonth(e.target.value)}
                              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                            >
                              {Array.from({ length: 12 }, (_, i) => i + 1).map(m => (
                                <option key={m} value={m}>
                                  {new Date(2020, m - 1).toLocaleString('default', { month: 'long' })}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">Select Year</label>
                            <select
                              value={reportYear}
                              onChange={(e) => setReportYear(e.target.value)}
                              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                            >
                              {["2025", "2026", "2027"].map(y => (
                                <option key={y} value={y}>{y}</option>
                              ))}
                            </select>
                          </div>
                        </>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span className="text-[10px] font-black uppercase text-zinc-400 mr-1">
                        Payment Status Filter:
                      </span>
                      {([
                        { id: "CONFIRMED", label: `✅ Confirmed Paid (${confirmedDonationsAll.length})` },
                        { id: "PENDING", label: `⏳ Pending / Verify QR (${pendingDonationsAll.length})` },
                        { id: "ALL", label: `All Rows (${donations.length})` },
                      ] as const).map((opt) => (
                        <button
                          key={opt.id}
                          type="button"
                          onClick={() => setDonationStatusFilter(opt.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                            donationStatusFilter === opt.id
                              ? "bg-[#1E4D2B] text-white border-[#52c47c]"
                              : "bg-zinc-950 text-zinc-400 border-zinc-800 hover:text-white"
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>

                    <div className="flex flex-col sm:flex-row flex-wrap gap-3 pt-2">
                      <button
                        onClick={() => setIsReportOpen(true)}
                        className="flex-1 min-w-[160px] py-3 px-4 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer border border-emerald-800/40 text-center flex justify-center items-center gap-2 shadow-sm"
                      >
                        <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M17 17h2a2 2 0 002-2v-4a2 2 0 00-2-2H5a2 2 0 00-2 2v4a2 2 0 002 2h2m2 4h6a2 2 0 002-2v-4a2 2 0 00-2-2H9a2 2 0 00-2 2v4a2 2 0 002 2zm8-12V5a2 2 0 00-2-2H9a2 2 0 00-2 2v4h10z" />
                        </svg>
                        <span>Preview / Print PDF</span>
                      </button>
                      <button
                        type="button"
                        onClick={handleExportDonationsReport}
                        className="flex-1 min-w-[150px] py-3 px-4 bg-red-650 hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer text-center flex justify-center items-center gap-2 shadow-sm"
                      >
                        <span>📄 Download PDF</span>
                      </button>
                      <a
                        href="/admin/donations"
                        className="flex-1 min-w-[160px] py-3 px-4 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer text-center flex justify-center items-center gap-2 shadow-sm"
                      >
                        <svg className="h-4 w-4 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z" />
                        </svg>
                        <span>Manage Donations Dashboard ↗</span>
                      </a>
                    </div>
                  </div>

                  <table className="min-w-full divide-y divide-zinc-800 text-left">
                    <thead>
                      <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                        <th className="px-6 py-4">Donor Name</th>
                        <th className="px-6 py-4">Address</th>
                        <th className="px-6 py-4">Amount</th>
                        <th className="px-6 py-4">Time Label</th>
                        <th className="px-6 py-4">Donated For</th>
                        <th className="px-6 py-4">Date Recieved</th>
                        <th className="px-6 py-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-900">
                      {filteredReportDonations.map((d) => (
                        <tr key={d.id} className="hover:bg-zinc-900/30 transition-colors">
                          <td className="px-6 py-4 whitespace-nowrap"><p className="text-sm font-bold text-white">{d.name}</p></td>
                          <td className="px-6 py-4 whitespace-nowrap"><p className="text-xs text-zinc-400">{d.address || "Ranchi, Jharkhand, India"}</p></td>
                          <td className="px-6 py-4 whitespace-nowrap"><p className="text-sm font-extrabold text-[#F3A61E]">{d.amount}</p></td>
                          <td className="px-6 py-4 whitespace-nowrap"><p className="text-xs text-zinc-400">{d.time ? d.time.split('|')[0] : ""}</p></td>
                          <td className="px-6 py-4">
                            <p className="text-xs text-zinc-300 max-w-xs font-semibold truncate" title={d.donation_for || "General Support"}>
                              {d.donation_for || "General Support"}
                            </p>
                          </td>
                          <td className="px-6 py-4 whitespace-nowrap">
                            <p className="text-xs text-zinc-400">
                              {d.created_at
                                ? new Date(d.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                                : 'Prior Record'}
                            </p>
                            {(() => {
                              const anyD = d as any;
                              let utr = '';
                              if (d.time && String(d.time).includes('|')) {
                                try {
                                  const m = JSON.parse(String(d.time).split('|')[1]);
                                  utr = m?.qr_payment?.utr_number || '';
                                } catch (_) {}
                              }
                              const isPendingQr = anyD.payment_status === 'PENDING_VERIFICATION';
                              return (
                                <div className="mt-1 flex flex-wrap items-center gap-1">
                                  {anyD.payment_method && (
                                    <span className="px-1.5 py-0.5 rounded bg-zinc-800 text-[9px] font-bold text-zinc-300">
                                      {anyD.payment_method}
                                    </span>
                                  )}
                                  {isPendingQr ? (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[9px] font-black">
                                      ⏳ Verify QR
                                    </span>
                                  ) : anyD.payment_status === 'SUCCESS' ? (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 text-[9px] font-black">
                                      ✓ Paid
                                    </span>
                                  ) : null}
                                  {utr && (
                                    <span className="text-[9px] font-mono text-zinc-400 block w-full">
                                      UTR: {utr}
                                    </span>
                                  )}
                                </div>
                              );
                            })()}
                          </td>
                          <td className="px-6 py-4 text-right">
                            <div className="flex justify-end gap-2">
                              {(d as any).payment_status === 'PENDING_VERIFICATION' && (
                                <button
                                  type="button"
                                  disabled={verifyingDonationId === d.id}
                                  onClick={async () => {
                                    setVerifyingDonationId(d.id);
                                    try {
                                      const res = await fetch('/api/payment/verify-order', {
                                        method: 'POST',
                                        headers: getAdminAuthHeaders(),
                                        body: JSON.stringify({ id: d.id, receipt_id: (d as any).receipt_id }),
                                      });
                                      const result = await res.json();
                                      if (result.success) {
                                        triggerAlert(`QR Donation #${d.id} verified & receipt email sent!`);
                                        fetchData();
                                      } else {
                                        triggerAlert(result.error || 'Failed to verify QR donation.');
                                      }
                                    } catch {
                                      triggerAlert('Error verifying QR donation.');
                                    } finally {
                                      setVerifyingDonationId(null);
                                    }
                                  }}
                                  className="px-3 py-1 bg-[#1E4D2B] hover:bg-[#15381E] text-white rounded text-xs font-bold cursor-pointer disabled:opacity-50"
                                >
                                  {verifyingDonationId === d.id ? '...' : '✓ Verify QR'}
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={generatingReceiptId === d.id}
                                onClick={() => handleOpenDonationReceipt(d)}
                                className="px-3 py-1 bg-[#F3A61E] hover:bg-[#d68f12] text-black rounded text-xs font-black cursor-pointer disabled:opacity-50 whitespace-nowrap"
                                title="Generate / Download Donor 80G Receipt"
                              >
                                {generatingReceiptId === d.id ? '...' : '🧾 Receipt'}
                              </button>
                              <button onClick={() => openEditModal(d)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button>
                              <button onClick={() => handleDelete(d.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button>
                            </div>
                          </td>
                        </tr>
                      ))}
                      {filteredReportDonations.length === 0 && (
                        <tr>
                          <td colSpan={5} className="py-8 text-center text-xs text-zinc-500 italic">No donations match selected criteria.</td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              );
            })()}

            {activeTab === "Beneficiaries" && (() => {
              const pendingBeneficiaries = beneficiariesList.filter(
                (b: any) => (b.verification_status || (b.is_verified ? "Verified" : "Pending")) === "Pending"
              );

              const handleQuickVerifyBeneficiary = async (b: any, status: "Verified" | "Rejected") => {
                setVerifyingBenId(b.id);
                try {
                  const res = await fetch('/api/beneficiaries', {
                    method: 'PATCH',
                    headers: getAdminAuthHeaders(),
                    body: JSON.stringify({ id: b.id, verification_status: status }),
                  });
                  const data = await res.json();
                  if (res.ok && data.success) {
                    setBeneficiariesList(prev =>
                      prev.map(item => (item.id === b.id ? { ...item, ...data.item } : item))
                    );
                    triggerAlert(
                      status === "Verified"
                        ? `Beneficiary "${b.beneficiary_name || b.father_name || `#${b.id}`}" verified!`
                        : `Beneficiary verification rejected.`
                    );
                  } else {
                    triggerAlert(data.error || "Failed to update beneficiary verification.");
                  }
                } catch {
                  triggerAlert("Error updating beneficiary verification.");
                } finally {
                  setVerifyingBenId(null);
                }
              };

              return (
                <div className="space-y-6">
                  <div className="bg-zinc-900/50 border border-zinc-800/60 p-8 rounded-3xl text-left space-y-6">
                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-6">
                      <div className="space-y-2 max-w-2xl">
                        <div className="flex items-center gap-2">
                          <span className="flex h-2.5 w-2.5 rounded-full bg-emerald-400 animate-pulse" />
                          <h4 className="text-sm font-black uppercase tracking-wider text-emerald-400">Underprivileged Beneficiaries Control Room</h4>
                        </div>
                        <h3 className="text-xl font-bold text-white">Looking for the Underprivileged Beneficiaries Registry?</h3>
                        <p className="text-xs text-zinc-400 leading-relaxed">
                          Open the full registry to record new beneficiary profiles, verify volunteer submissions from the Admin&apos;s end, track Aadhaar cards, assign causes, and document distribution photos.
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 shrink-0">
                        <a
                          href="/attendance?tab=study"
                          className="px-5 py-3.5 bg-blue-600 hover:bg-blue-700 text-white text-xs font-black uppercase tracking-wider rounded-2xl transition-all cursor-pointer text-center flex items-center justify-center gap-2 shadow-lg shrink-0"
                        >
                          <span>📚 Study Kit Class Attendance</span>
                        </a>
                        <a
                          href="/admin/beneficiaries"
                          className="px-6 py-3.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase tracking-widest rounded-2xl transition-all cursor-pointer text-center flex items-center justify-center gap-2 shadow-lg hover:shadow-amber-500/10 hover:scale-[1.02] shrink-0"
                        >
                          <svg className="h-4 w-4 shrink-0 stroke-[2.5]" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M13 7l5 5m0 0l-5 5m5-5H6" />
                          </svg>
                          <span>Open Beneficiaries Room</span>
                        </a>
                      </div>
                    </div>
                  </div>

                  {/* Admin-Only Beneficiary Verification Queue */}
                  <div className="bg-zinc-900/50 border border-zinc-800/60 p-6 rounded-3xl text-left space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
                      <div>
                        <h4 className="text-sm font-black uppercase tracking-wider text-amber-400 flex items-center gap-2">
                          <span>⏳ Pending Admin Verification ({pendingBeneficiaries.length})</span>
                        </h4>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Volunteer-added beneficiaries stay pending until verified here or inside the Beneficiaries Room.
                        </p>
                      </div>
                      <a
                        href="/admin/beneficiaries"
                        className="px-3.5 py-2 bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold rounded-xl transition-colors"
                      >
                        Inspect All in Room ↗
                      </a>
                    </div>

                    {pendingBeneficiaries.length === 0 ? (
                      <p className="text-xs text-emerald-400 font-bold py-4 text-center">
                        ✅ All beneficiary records are verified! Zero pending approvals.
                      </p>
                    ) : (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                        {pendingBeneficiaries.map((b: any) => {
                          const displayName = b.beneficiary_name || b.children?.[0]?.name || b.father_name || "Beneficiary";
                          const isBusy = verifyingBenId === b.id;
                          return (
                            <div
                              key={b.id}
                              className="p-4 rounded-2xl bg-zinc-950 border border-amber-500/30 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                            >
                              <div className="space-y-1">
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-bold text-white text-sm">{displayName}</span>
                                  <span className="px-2 py-0.5 rounded bg-amber-500/15 text-amber-400 border border-amber-500/30 text-[10px] font-black">
                                    ⏳ Pending
                                  </span>
                                </div>
                                <p className="text-[11px] text-zinc-400">
                                  {b.cause_title || b.cause_type || "Cause"} • 📞 {b.phone || "N/A"}
                                </p>
                                <p className="text-[10px] text-blue-400 font-bold">
                                  Added by {b.added_by_role === "volunteer" ? "Volunteer" : "Admin"}
                                  {b.added_by_name ? `: ${b.added_by_name}` : b.added_by_email ? `: ${b.added_by_email}` : ""}
                                </p>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleQuickVerifyBeneficiary(b, "Verified")}
                                  className="px-3.5 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black rounded-xl cursor-pointer disabled:opacity-50"
                                >
                                  {isBusy ? "..." : "✓ Verify"}
                                </button>
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => handleQuickVerifyBeneficiary(b, "Rejected")}
                                  className="px-3 py-2 bg-red-650/20 hover:bg-red-650/35 text-red-400 border border-red-900/40 text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                                >
                                  Reject
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {activeTab === "Highlights" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-4 py-4 w-28">Rearrange</th>
                    <th className="px-6 py-4">Photo</th>
                    <th className="px-6 py-4">Name</th>
                    <th className="px-6 py-4">Role/Designation</th>
                    <th className="px-6 py-4">Quote Statement</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {(() => {
                    const currentList = highlightSubTab === "directors" ? directors : volunteers;
                    return currentList.map((item, index) => (
                      <tr key={item.id || index} className="hover:bg-zinc-900/30 transition-colors">
                        <td className="px-4 py-4 whitespace-nowrap">
                          <div className="flex items-center gap-1.5 bg-zinc-950/60 border border-zinc-800/80 px-2 py-1 rounded-xl w-fit">
                            <button
                              type="button"
                              disabled={index === 0}
                              onClick={() => handleReorderHighlight('up', index)}
                              title="Move Up"
                              className="p-1 rounded-md bg-zinc-850 hover:bg-zinc-700 disabled:opacity-20 disabled:hover:bg-transparent text-zinc-300 hover:text-white transition-all text-[11px] font-black cursor-pointer disabled:cursor-not-allowed"
                            >
                              ▲
                            </button>
                            <span className="text-xs font-black text-[#F3A61E] min-w-[1.2rem] text-center">
                              {index + 1}
                            </span>
                            <button
                              type="button"
                              disabled={index === currentList.length - 1}
                              onClick={() => handleReorderHighlight('down', index)}
                              title="Move Down"
                              className="p-1 rounded-md bg-zinc-850 hover:bg-zinc-700 disabled:opacity-20 disabled:hover:bg-transparent text-zinc-300 hover:text-white transition-all text-[11px] font-black cursor-pointer disabled:cursor-not-allowed"
                            >
                              ▼
                            </button>
                          </div>
                        </td>
                        <td className="px-6 py-4 whitespace-nowrap">
                          <img src={item.image} alt={item.name} className="h-10 w-10 object-cover rounded-full border border-zinc-800" />
                        </td>
                        <td className="px-6 py-4"><p className="text-sm font-bold text-white">{item.name}</p></td>
                        <td className="px-6 py-4"><p className="text-xs text-zinc-300 font-bold">{item.role}</p></td>
                        <td className="px-6 py-4"><p className="text-xs text-zinc-400 line-clamp-1 max-w-xs">{item.quote}</p></td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex justify-end gap-2">
                            <button onClick={() => openEditModal(item)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button>
                            <button onClick={() => handleDelete(item.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Delete</button>
                          </div>
                        </td>
                      </tr>
                    ));
                  })()}
                </tbody>
              </table>
            )}

            {activeTab === "Users" && (
              <div className="p-6 space-y-6">
                {/* Search & Action Toolbar */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-zinc-950/60 p-4 rounded-2xl border border-zinc-850">
                  <div className="flex-1 max-w-md relative">
                    <input
                      type="text"
                      value={userSearchQuery}
                      onChange={(e) => setUserSearchQuery(e.target.value)}
                      placeholder="Search users by name, email, phone..."
                      className="w-full pl-10 pr-4 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white placeholder-zinc-500 focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                    <svg className="h-4 w-4 text-zinc-500 absolute left-3.5 top-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
                    </svg>
                    {userSearchQuery && (
                      <button
                        onClick={() => setUserSearchQuery("")}
                        className="absolute right-3 top-2.5 text-zinc-500 hover:text-white text-xs cursor-pointer"
                      >
                        ✕
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-3">
                    <span className="px-3.5 py-1.5 bg-zinc-900 border border-zinc-800 rounded-xl text-xs font-bold text-zinc-300">
                      Total: <span className="text-[#F3A61E] font-black">{usersList.filter(u => u.role === "user" || !u.role).length}</span> Users
                    </span>
                    <button
                      onClick={openAddModal}
                      className="px-4 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer flex items-center gap-1.5 border border-emerald-700/50"
                    >
                      <span>+</span> Add User
                    </button>
                  </div>
                </div>

                {/* Users Table */}
                <div className="overflow-x-auto border border-zinc-850 rounded-2xl">
                  <table className="min-w-full divide-y divide-zinc-800 text-left">
                    <thead>
                      <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                        <th className="px-6 py-4">User</th>
                        <th className="px-6 py-4">Contact</th>
                        <th className="px-6 py-4">DOB & Gender</th>
                        <th className="px-6 py-4">Security</th>
                        <th className="px-6 py-4">Role</th>
                        <th className="px-6 py-4 text-right">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-900 text-left">
                      {(() => {
                        const filtered = usersList.filter((u) => {
                          const isGeneral = !u.role || u.role === "user";
                          if (!isGeneral) return false;
                          if (!userSearchQuery.trim()) return true;
                          const q = userSearchQuery.toLowerCase();
                          return (
                            (u.name && u.name.toLowerCase().includes(q)) ||
                            (u.email && u.email.toLowerCase().includes(q)) ||
                            (u.phone && u.phone.toLowerCase().includes(q))
                          );
                        });

                        if (filtered.length === 0) {
                          return (
                            <tr>
                              <td colSpan={6} className="px-6 py-12 text-center text-zinc-500 text-sm">
                                {userSearchQuery ? `No users matching "${userSearchQuery}"` : "No registered users found. Click '+ Add User' to register one."}
                              </td>
                            </tr>
                          );
                        }

                        return filtered.map((u) => {
                          let isBday = false;
                          if (u.dob) {
                            try {
                              const bDate = new Date(u.dob);
                              const today = new Date();
                              if (bDate.getDate() === today.getDate() && bDate.getMonth() === today.getMonth()) {
                                isBday = true;
                              }
                            } catch { }
                          }

                          return (
                            <tr key={u.id} className="hover:bg-zinc-900/30 transition-colors">
                              <td className="px-6 py-4">
                                <div className="flex items-center gap-3">
                                  <img
                                    src={u.avatar || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80"}
                                    alt={u.name}
                                    className="h-10 w-10 object-cover rounded-full border border-zinc-800 shadow-sm shrink-0"
                                  />
                                  <div>
                                    <p className="text-sm font-bold text-white flex items-center gap-1.5">
                                      {u.name || "Unnamed User"}
                                      {isBday && (
                                        <span className="px-2 py-0.5 bg-amber-500/20 border border-amber-500/30 text-amber-300 rounded-full text-[9px] font-black animate-pulse">
                                          🎂 Birthday Today!
                                        </span>
                                      )}
                                    </p>
                                    <p className="text-[10px] text-zinc-500 font-mono mt-0.5">
                                      ID: {u.id?.toString().slice(0, 10) || "user"}
                                    </p>
                                  </div>
                                </div>
                              </td>

                              <td className="px-6 py-4">
                                <p className="text-xs text-zinc-300 font-medium">{u.email}</p>
                                {u.phone ? (
                                  <button
                                    onClick={() => window.open(`https://wa.me/${u.phone.replace(/[^0-9]/g, "")}`, "_blank")}
                                    className="text-[11px] text-emerald-450 hover:underline font-bold mt-1 inline-flex items-center gap-1 cursor-pointer"
                                  >
                                    📞 {u.phone}
                                  </button>
                                ) : (
                                  <p className="text-[10px] text-zinc-600 italic mt-0.5">No phone added</p>
                                )}
                              </td>

                              <td className="px-6 py-4">
                                <div className="space-y-1">
                                  <p className="text-xs font-semibold text-zinc-300 flex items-center gap-1">
                                    🎂 {u.dob || "Not Provided"}
                                  </p>
                                  <span className="inline-block px-2 py-0.5 rounded bg-zinc-950 border border-zinc-850 text-zinc-400 text-[10px] font-bold">
                                    {u.gender || "Not specified"}
                                  </span>
                                </div>
                              </td>

                              <td className="px-6 py-4">
                                <span className="inline-flex items-center gap-1.5 font-bold text-[11px] bg-emerald-950/40 border border-emerald-800/40 text-emerald-400 px-2.5 py-1 rounded-lg">
                                  <svg className="w-3.5 h-3.5 text-emerald-400" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                                  </svg>
                                  Encrypted (Hashed)
                                </span>
                              </td>

                              <td className="px-6 py-4">
                                <span className="px-2.5 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-[10px] font-black uppercase tracking-wider">
                                  👤 User
                                </span>
                              </td>

                              <td className="px-6 py-4 text-right">
                                <div className="flex justify-end gap-2">
                                  <button
                                    onClick={() => openEditModal(u)}
                                    className="px-3.5 py-1.5 border border-zinc-700 hover:border-zinc-500 rounded-xl text-xs font-bold text-zinc-300 hover:text-white transition-all cursor-pointer flex items-center gap-1"
                                    title="Edit User Info"
                                  >
                                    ✏️ Edit
                                  </button>
                                  <button
                                    onClick={() => handleDelete(u.id, u.email)}
                                    className="px-3.5 py-1.5 bg-red-650/15 hover:bg-red-650/30 border border-red-900/40 rounded-xl text-xs font-bold text-red-400 transition-all cursor-pointer flex items-center gap-1"
                                    title="Delete User"
                                  >
                                    🗑️ Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        });
                      })()}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === "Applications" && (
              <div>
                {/* Admin Configurable WhatsApp Approval Message & Number Settings */}
                <div className="mb-4 bg-zinc-900/70 border border-emerald-900/40 rounded-2xl p-4">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <p className="text-xs font-black uppercase tracking-wider text-emerald-400">
                        💬 Volunteer Approval WhatsApp Settings
                      </p>
                      <p className="text-[11px] text-zinc-400 mt-0.5">
                        Target:{" "}
                        <span className="text-white font-bold">
                          {volWaRecipientMode === "volunteer"
                            ? "Volunteer's Registered Phone"
                            : `Custom Number (${volWaCustomNumber || "Not set"})`}
                        </span>
                        {" · "}You can also edit the number & message right before sending.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowVolWaSettings((v) => !v)}
                      className="px-3.5 py-1.5 rounded-xl bg-emerald-950/60 hover:bg-emerald-900/60 border border-emerald-700/40 text-emerald-300 text-xs font-bold cursor-pointer transition-colors"
                    >
                      {showVolWaSettings ? "Hide Settings ▲" : "⚙️ Edit WhatsApp No. & Message"}
                    </button>
                  </div>

                  {showVolWaSettings && (
                    <div className="mt-4 pt-4 border-t border-zinc-800 grid grid-cols-1 md:grid-cols-2 gap-4">
                      <div className="space-y-3">
                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                            Send WhatsApp Redirect To
                          </label>
                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setVolWaRecipientMode("volunteer")}
                              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                volWaRecipientMode === "volunteer"
                                  ? "bg-[#1E4D2B] border-emerald-500 text-white"
                                  : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white"
                              }`}
                            >
                              Volunteer&apos;s Phone
                            </button>
                            <button
                              type="button"
                              onClick={() => setVolWaRecipientMode("custom")}
                              className={`px-3 py-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                                volWaRecipientMode === "custom"
                                  ? "bg-[#1E4D2B] border-emerald-500 text-white"
                                  : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white"
                              }`}
                            >
                              Custom WhatsApp No.
                            </button>
                          </div>
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                            {volWaRecipientMode === "custom"
                              ? "Custom WhatsApp Number (with country code)"
                              : "Fallback WhatsApp Number (if volunteer phone missing)"}
                          </label>
                          <input
                            type="text"
                            value={volWaCustomNumber}
                            onChange={(e) => setVolWaCustomNumber(e.target.value)}
                            placeholder="+91 8287765159"
                            className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:border-emerald-500 outline-none"
                          />
                        </div>
                      </div>

                      <div className="space-y-2">
                        <label className="block text-[11px] font-bold uppercase tracking-wider text-zinc-400">
                          Approval Message Template
                        </label>
                        <textarea
                          rows={4}
                          value={volWaMessageTemplate}
                          onChange={(e) => setVolWaMessageTemplate(e.target.value)}
                          placeholder={DEFAULT_VOL_WA_TEMPLATE}
                          className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-white focus:border-emerald-500 outline-none leading-relaxed"
                        />
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <p className="text-[10px] text-zinc-500">
                            Placeholders: <code className="text-emerald-400">{"{name}"}</code>,{" "}
                            <code className="text-emerald-400">{"{phone}"}</code>,{" "}
                            <code className="text-emerald-400">{"{city}"}</code>,{" "}
                            <code className="text-emerald-400">{"{email}"}</code>
                          </p>
                          <button
                            type="button"
                            disabled={isSavingVolWaSettings}
                            onClick={handleSaveVolWaSettings}
                            className="px-4 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            {isSavingVolWaSettings ? "Saving..." : "Save WhatsApp Settings"}
                          </button>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Applicant</th>
                    <th className="px-6 py-4">Gender</th>
                    <th className="px-6 py-4">Location</th>
                    <th className="px-6 py-4">Internship Dates</th>
                    <th className="px-6 py-4">Areas of Interest</th>
                    <th className="px-6 py-4">Motivation statement</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900 text-left">
                  {volApps.map((app) => (
                    <tr key={app.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4 flex items-center gap-3">
                        <img
                          src={app.profile_photo || "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80"}
                          alt={app.name}
                          className="h-9 w-9 object-cover rounded-full border border-zinc-850 shadow-sm"
                        />
                        <div>
                          <p className="text-sm font-bold text-white flex flex-wrap items-center gap-1.5">
                            <span>{app.name}</span>
                            {app.status === "Approved" && (
                              <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 border border-blue-500/30 text-[9px] font-black uppercase">
                                {(app as any).ngo_role || (app.id_card as any)?.role || "Volunteer"}
                              </span>
                            )}
                          </p>
                          {app.status === "Approved" && ngoRolesList.length > 0 && (
                            <div className="mt-1">
                              <select
                                value={(app as any).ngo_role || (app.id_card as any)?.role || "Volunteer"}
                                disabled={assigningNgoRoleKey === String(app.email || app.id)}
                                onChange={(e) =>
                                  handleAssignMemberNgoRole(
                                    { volunteer_id: app.id, email: app.email, name: app.name },
                                    e.target.value
                                  )
                                }
                                className="px-2 py-0.5 bg-zinc-950 border border-zinc-800 rounded-lg text-[10px] font-bold text-[#F3A61E] cursor-pointer"
                                title="Assign NGO Role & Profile Permissions"
                              >
                                {ngoRolesList.map((r) => (
                                  <option key={String(r.id)} value={r.name}>
                                    Role: {r.name}
                                  </option>
                                ))}
                              </select>
                            </div>
                          )}
                          <p className="text-[10px] text-zinc-400 font-bold mt-0.5">{app.email}</p>
                          <div className="flex flex-col gap-0.5 mt-0.5">
                            <p className="text-[10px] text-emerald-450 font-black cursor-pointer inline-flex items-center gap-1" onClick={() => window.open(`https://wa.me/${app.phone.replace(/[^0-9]/g, "")}`, "_blank")}>
                              📞 {app.phone}
                            </p>
                            {app.dob && (
                              <p className="text-[9px] text-zinc-400 font-medium">
                                🎂 DOB: {app.dob}
                              </p>
                            )}
                            {app.aadhar_number && (
                              <p className="text-[9px] text-zinc-500 font-bold">
                                🪪 Aadhaar: {app.aadhar_number}
                              </p>
                            )}
                            {app.aadhar_upload_url && (
                              <a
                                href={app.aadhar_upload_url}
                                target="_blank"
                                rel="noreferrer"
                                className="text-[9px] text-amber-500 hover:underline font-bold block"
                              >
                                View Aadhaar Doc ↗
                              </a>
                            )}
                          </div>
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2.5 py-0.5 rounded bg-zinc-800 text-gray-300 text-[10px] font-bold">
                          {app.gender || "N/A"}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2.5 py-0.5 rounded bg-zinc-800 text-gray-300 text-[10px] font-bold">{app.city}</span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <div className="flex flex-col gap-0.5">
                          <span className="px-2 py-0.5 rounded bg-amber-950/40 text-amber-400 border border-amber-900/40 text-[9px] font-black w-fit">
                            {app.internship_duration || "1 Month"}
                          </span>
                          {app.internship_start_date ? (
                            <p className="text-[10px] text-zinc-300 font-bold mt-1">
                              Start: <span className="text-white">{app.internship_start_date}</span>
                            </p>
                          ) : (
                            <p className="text-[10px] text-zinc-500 italic mt-1">Not Approved Yet</p>
                          )}
                          {app.internship_end_date && (
                            <p className="text-[10px] text-emerald-400 font-bold">
                              End: <span>{app.internship_end_date}</span>
                            </p>
                          )}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex flex-wrap gap-1 max-w-xs">
                          {(app.skills || []).map((skill, idx) => (
                            <span key={idx} className="px-2 py-0.5 bg-emerald-950/20 text-[#52c47c] border border-emerald-900/30 rounded text-[9px] font-black">
                              {skill}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-xs text-zinc-400 line-clamp-2 max-w-xs italic font-normal">
                          "{app.motivation || 'N/A'}"
                        </p>
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="flex justify-end items-center gap-2">
                          {app.status === "Approved" ? (
                            <div className="flex items-center gap-2">
                              <span className="px-3 py-1 bg-emerald-950/30 text-emerald-450 border border-emerald-900/40 rounded-lg text-xs font-bold">
                                Approved ✅
                              </span>
                              <button
                                type="button"
                                onClick={() => handleOpenWhatsAppApprovalModal(app)}
                                className="px-2.5 py-1 bg-[#1E4D2B] hover:bg-[#15381E] text-white font-black uppercase rounded text-[10px] cursor-pointer shadow-md"
                                title="Edit WhatsApp number/message and send on WhatsApp"
                              >
                                💬 WhatsApp
                              </button>
                              <button
                                onClick={() => handleOpenAssignTaskModal(app)}
                                className="px-2.5 py-1 bg-amber-500 hover:bg-amber-600 text-black font-black uppercase rounded text-[10px] cursor-pointer shadow-md"
                              >
                                Assign Task
                              </button>
                              {app.certificate_url ? (
                                <div className="flex gap-1.5">
                                  <button
                                    onClick={() => {
                                      setViewingCertVol(app);
                                      setIsViewCertModalOpen(true);
                                    }}
                                    className="px-2.5 py-1 bg-emerald-650 hover:bg-emerald-700 text-white font-black uppercase rounded text-[10px] cursor-pointer shadow-md"
                                  >
                                    View Certificate
                                  </button>
                                  <button
                                    onClick={() => handleOpenCertificateModal(app)}
                                    className="px-2.5 py-1 bg-blue-550 hover:bg-blue-650 text-white font-black uppercase rounded text-[10px] cursor-pointer shadow-md"
                                  >
                                    Edit Certificate
                                  </button>
                                </div>
                              ) : (
                                <button
                                  onClick={() => handleOpenCertificateModal(app)}
                                  className="px-2.5 py-1 bg-zinc-700 hover:bg-zinc-650 text-white font-black uppercase rounded text-[10px] cursor-pointer shadow-md"
                                >
                                  Create Certificate
                                </button>
                              )}
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => handleOpenWhatsAppApprovalModal(app)}
                              className="px-3 py-1 bg-emerald-650 hover:bg-emerald-700 text-white font-bold rounded text-xs cursor-pointer"
                            >
                              Approve
                            </button>
                          )}
                          <button onClick={() => openEditModal(app)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer">Edit</button>
                          <button onClick={() => handleDelete(app.id, app.email)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer">Archive</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}

            {activeTab === "Tasks" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Assigned Volunteer</th>
                    <th className="px-6 py-4">Task Details</th>
                    <th className="px-6 py-4">Budget / Assigned</th>
                    <th className="px-6 py-4">Date & Time</th>
                    <th className="px-6 py-4">Status</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900 text-left">
                  {Array.isArray(tasks) && tasks.map((task) => {
                    const volunteer = volApps.find(a => String(a.id) === String(task.volunteer_id));
                    return (
                      <tr key={task.id} className="hover:bg-zinc-900/30 transition-colors">
                        <td className="px-6 py-4">
                          <p className="text-sm font-bold text-white">{volunteer ? volunteer.name : `ID: ${task.volunteer_id}`}</p>
                          <p className="text-[10px] text-zinc-400 mt-0.5">{volunteer ? volunteer.email : ""}</p>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-sm font-bold text-white">{task.task_title}</p>
                          <p className="text-xs text-zinc-400 mt-0.5 line-clamp-1 max-w-xs">{task.task_description}</p>
                        </td>
                        <td className="px-6 py-4">
                          <p className="text-sm font-extrabold text-[#F3A61E]">₹{task.assigned_money || 0}</p>
                        </td>
                        <td className="px-6 py-4">
                          <span className="px-2 py-0.5 bg-zinc-850 rounded text-xs text-zinc-300 font-bold">{task.task_date}</span>
                          <span className="ml-1.5 px-2 py-0.5 bg-zinc-850 rounded text-xs text-zinc-400">{task.task_time}</span>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex flex-col items-start gap-1">
                            <span className={`px-2 py-0.5 rounded text-[10px] font-black uppercase border ${task.status === "Completed"
                              ? 'bg-emerald-950/30 text-emerald-450 border-emerald-900/40'
                              : task.status === "Processing"
                                ? 'bg-blue-950/30 text-blue-450 border-blue-900/40'
                                : task.status === "Started"
                                  ? 'bg-indigo-950/30 text-indigo-400 border-indigo-900/40'
                                  : 'bg-amber-950/30 text-amber-450 border-amber-900/40'
                              }`}>
                              {task.status}
                            </span>
                            {task.status === "Completed" && task.proof_media && (
                              <span className={`px-2 py-0.5 rounded text-[9px] font-bold border ${task.admin_verified
                                ? 'bg-emerald-950/40 text-emerald-300 border-emerald-500/30'
                                : 'bg-amber-950/40 text-amber-300 border-amber-500/30'
                                }`}>
                                {task.admin_verified ? 'Approved & Verified ✅' : '⏳ Proof Pending Verify'}
                              </span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right whitespace-nowrap">
                          <div className="flex justify-end items-center gap-2">
                            {task.status === "Completed" && (
                              <button
                                onClick={() => openViewProofModal(task)}
                                className="px-2.5 py-1 bg-emerald-950/20 text-emerald-450 hover:bg-emerald-950/40 border border-emerald-900/40 rounded text-xs font-bold cursor-pointer whitespace-nowrap"
                              >
                                View Proof
                              </button>
                            )}
                            <button onClick={() => openEditModal(task)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer whitespace-nowrap">Edit</button>
                            <button onClick={() => handleDelete(task.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer whitespace-nowrap">Delete</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            )}

            {activeTab === "PageMedia" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Setting Section Banner</th>
                    <th className="px-6 py-4">Identifier Key</th>
                    <th className="px-6 py-4">Format</th>
                    <th className="px-6 py-4">Active Live Media Preview</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900 text-left">
                  {Array.isArray(pageMedia) && pageMedia.map((m) => (
                    <tr key={m.key} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4"><p className="text-sm font-bold text-white">{m.title}</p></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-400 font-mono">{m.key}</p></td>
                      <td className="px-6 py-4">
                        <span className="px-2.5 py-0.5 rounded bg-zinc-800 text-gray-300 text-[10px] font-black uppercase">{m.type}</span>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        {m.type === "video" ? (
                          <div className="relative h-10 w-16 bg-black rounded-lg overflow-hidden border border-zinc-800">
                            <video src={m.url} className="h-full w-full object-cover" muted />
                          </div>
                        ) : (
                          <img src={m.url} alt={m.title} className="h-10 w-16 object-cover rounded-lg border border-zinc-800" />
                        )}
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="flex justify-end items-center gap-2">
                          <button
                            onClick={() => triggerMediaUpload(m.key, m.type)}
                            disabled={isUploading}
                            className="px-3 py-1 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 rounded text-xs font-bold border border-zinc-700 cursor-pointer whitespace-nowrap transition-all disabled:opacity-50"
                          >
                            Change File
                          </button>
                          <button onClick={() => openEditModal(m)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer whitespace-nowrap">Edit</button>
                          <button onClick={() => handleDelete(m.key)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer whitespace-nowrap">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "PageTexts" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Section Text Location</th>
                    <th className="px-6 py-4">Identifier Key</th>
                    <th className="px-6 py-4">Active Live Text Value</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900 text-left">
                  {Array.isArray(pageTexts) && pageTexts.map((txt) => (
                    <tr key={txt.key} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4"><p className="text-sm font-bold text-white">{txt.title}</p></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-400 font-mono">{txt.key}</p></td>
                      <td className="px-6 py-4"><p className="text-xs text-zinc-300 line-clamp-2 max-w-md">{txt.value}</p></td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="flex justify-end items-center gap-2">
                          <button onClick={() => openEditModal(txt)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer whitespace-nowrap">Edit</button>
                          <button onClick={() => handleDelete(txt.key)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer whitespace-nowrap">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "StatsCards" && (
              <div className="space-y-6">
                {statsBreakdown && (
                  <div className="p-5 sm:p-6 bg-zinc-900/50 border border-zinc-800 rounded-2xl text-left space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800 pb-3">
                      <div>
                        <h3 className="text-sm font-black uppercase tracking-wider text-[#52c47c]">
                          📊 Live Donations + Beneficiaries Stats Ribbon Mapping
                        </h3>
                        <p className="text-xs text-zinc-400 mt-0.5">
                          Automatically calculated from confirmed Donations ({statsBreakdown.donations?.confirmedCount || 0}) and Admin-Verified Beneficiaries ({statsBreakdown.beneficiaries?.verifiedRecords || 0}).
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => fetchData()}
                        className="px-4 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black rounded-xl cursor-pointer"
                      >
                        🔄 Recalculate Now
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                      <div className="p-3.5 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-1">
                        <span className="text-[10px] font-black uppercase text-[#F3A61E] block">
                          💳 From Donations ({statsBreakdown.donations?.confirmedCount || 0} Paid)
                        </span>
                        <p className="text-zinc-300">
                          Raised: <strong>₹{Number(statsBreakdown.donations?.totalAmount || 0).toLocaleString('en-IN')}</strong> • Donors: <strong>{statsBreakdown.donations?.uniqueDonors || 0}</strong>
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          Meals: {statsBreakdown.donations?.meals || 0} • Study Kits: {statsBreakdown.donations?.studykit || 0} • Birthday: {statsBreakdown.donations?.birthday || 0} • Welfare: {statsBreakdown.donations?.lives || 0}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-zinc-950/70 border border-zinc-800 space-y-1">
                        <span className="text-[10px] font-black uppercase text-blue-300 block">
                          🤝 From Verified Beneficiaries ({statsBreakdown.beneficiaries?.verifiedRecords || 0} Profiles)
                        </span>
                        <p className="text-zinc-300">
                          People/Children Served: <strong>{statsBreakdown.beneficiaries?.verifiedPeopleCount || 0}</strong>
                          {(statsBreakdown.beneficiaries?.pendingRecords || 0) > 0 && (
                            <span className="text-amber-400 ml-1.5">(+{statsBreakdown.beneficiaries.pendingRecords} Pending)</span>
                          )}
                        </p>
                        <p className="text-[11px] text-zinc-400">
                          Food/Meals: {statsBreakdown.beneficiaries?.meals || 0} • Study Kits: {statsBreakdown.beneficiaries?.studykit || 0} • Birthday: {statsBreakdown.beneficiaries?.birthday || 0} • Women/Care: {statsBreakdown.beneficiaries?.generalLives || 0}
                        </p>
                      </div>
                      <div className="p-3.5 rounded-xl bg-emerald-950/35 border border-emerald-500/35 space-y-1">
                        <span className="text-[10px] font-black uppercase text-[#52c47c] block">
                          ✅ Final Mapped Ribbon Output
                        </span>
                        <p className="text-white font-bold">
                          Raised: ₹{Number(statsBreakdown.mapped?.raised || 0).toLocaleString('en-IN')} • Lives Impacted: {statsBreakdown.mapped?.lives || 0}
                        </p>
                        <p className="text-[11px] text-emerald-300">
                          Meals: {statsBreakdown.mapped?.meals || 0} • Education/Study Kits: {statsBreakdown.mapped?.studykit || 0} • Birthday: {statsBreakdown.mapped?.birthday || 0}
                        </p>
                      </div>
                    </div>
                  </div>
                )}
                <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Title / Label</th>
                    <th className="px-6 py-4">Icon</th>
                    <th className="px-6 py-4">Format (Prefix + Base + Suffix)</th>
                    <th className="px-6 py-4">Automatic Tracker Category</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900 text-left">
                  {Array.isArray(statsCards) && statsCards.map((card) => (
                    <tr key={card.id} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4">
                        <p className="text-sm font-bold text-white">{card.title}</p>
                      </td>
                      <td className="px-6 py-4 whitespace-nowrap">
                        <span className="px-2.5 py-1 bg-zinc-850 border border-zinc-800 rounded-lg text-xs font-mono text-zinc-300 uppercase">
                          {card.icon}
                        </span>
                      </td>
                      <td className="px-6 py-4">
                        <p className="text-sm font-extrabold text-[#F3A61E]">
                          {(() => {
                            const base = parseFloat(card.base_value) || 0;
                            return `${card.prefix || ""}${base.toLocaleString('en-IN')}${card.suffix || ""}`;
                          })()}
                        </p>
                      </td>
                      <td className="px-6 py-4">
                        <span className="px-2 py-0.5 bg-emerald-950/30 border border-emerald-900/40 text-[#52c47c] rounded text-[10px] font-black uppercase">
                          {card.category}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="flex justify-end items-center gap-2">
                          <button onClick={() => openEditModal(card)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer whitespace-nowrap">Edit</button>
                          <button onClick={() => handleDelete(card.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer whitespace-nowrap">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>
            )}

            {activeTab === "Categories" && (
              <table className="min-w-full divide-y divide-zinc-800 text-left">
                <thead>
                  <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                    <th className="px-6 py-4">Category Name</th>
                    <th className="px-6 py-4 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-900">
                  {categoriesList.map((c) => (
                    <tr key={c.id || c.name} className="hover:bg-zinc-900/30 transition-colors">
                      <td className="px-6 py-4">
                        <span className="px-2.5 py-1 rounded bg-zinc-850 border border-zinc-800 text-sm font-bold text-[#F3A61E]">
                          {c.name}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-right whitespace-nowrap">
                        <div className="flex justify-end items-center gap-2">
                          <button onClick={() => openEditModal(c)} className="px-3 py-1 border border-zinc-700 rounded text-xs text-zinc-300 cursor-pointer whitespace-nowrap">Edit</button>
                          <button onClick={() => handleDelete(c.id)} className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded text-xs text-red-400 cursor-pointer whitespace-nowrap">Delete</button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            {activeTab === "RoleManagement" && (
              <div className="space-y-6 p-6 text-left">
                {/* 1. Custom NGO Role Builder (Create / Edit / Delete Roles & Access Permissions) */}
                <div className="bg-zinc-900/40 border border-zinc-800/85 rounded-2xl p-6 space-y-5">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div>
                      <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-[#52c47c] border border-emerald-500/30 text-[10px] font-black uppercase">
                        Custom NGO Roles &amp; Access Builder
                      </span>
                      <h3 className="text-lg font-bold text-white mt-1.5">
                        Create, Edit &amp; Delete NGO Roles ({ngoRolesList.length})
                      </h3>
                      <p className="text-xs text-zinc-400 mt-0.5">
                        All members start by signing up via the Volunteer form. Create any NGO role (Founder, Co-Founder, Treasurer, Coordinator, etc.), configure its permissions, and assign it below so that member automatically unlocks matching functionality on their profile.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenCreateNgoRole}
                      className="px-4 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase rounded-xl cursor-pointer shadow shrink-0 self-start"
                    >
                      + Create New NGO Role
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
                    {ngoRolesList.map((roleItem: any) => (
                      <div
                        key={String(roleItem.id)}
                        className="p-4 rounded-2xl bg-zinc-950/75 border border-zinc-800 flex flex-col justify-between gap-3"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h4 className="text-sm font-black text-white flex items-center gap-1.5">
                                <span>🏷️</span>
                                <span>{roleItem.name}</span>
                              </h4>
                              <span className="text-[10px] font-bold text-zinc-400">
                                {roleItem.member_count || 0} Member(s) Assigned
                                {roleItem.slug === "volunteer" ? " • Base Role" : ""}
                              </span>
                            </div>
                            <span className="px-2 py-0.5 rounded bg-emerald-500/15 text-[#52c47c] border border-emerald-500/30 text-[9px] font-black">
                              {(roleItem.permissions || []).length} Access Rules
                            </span>
                          </div>
                          {roleItem.description && (
                            <p className="text-[11px] text-zinc-400 leading-relaxed">
                              {roleItem.description}
                            </p>
                          )}
                          <div className="flex flex-wrap gap-1 pt-1">
                            {(roleItem.permissions || []).map((pKey: NgoPermission) => {
                              const meta = NGO_PERMISSION_OPTIONS.find((o) => o.key === pKey);
                              return (
                                <span
                                  key={pKey}
                                  className="px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 text-[9px] font-bold text-zinc-300"
                                >
                                  ✓ {meta?.label || pKey}
                                </span>
                              );
                            })}
                          </div>
                        </div>

                        <div className="flex items-center justify-end gap-2 pt-2 border-t border-zinc-800/80">
                          <button
                            type="button"
                            onClick={() => handleOpenEditNgoRole(roleItem)}
                            className="px-3 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 text-amber-300 border border-zinc-800 text-[10px] font-bold cursor-pointer"
                          >
                            ✏️ Edit Role / Access
                          </button>
                          {roleItem.slug !== "volunteer" && (
                            <button
                              type="button"
                              onClick={() => handleDeleteNgoRole(roleItem)}
                              className="px-3 py-1 rounded-lg bg-red-950/40 hover:bg-red-900/50 text-red-400 border border-red-900/40 text-[10px] font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          )}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 2. Registered Users & Dynamic Member NGO Role Assignment */}
                <div className="bg-zinc-900/40 border border-zinc-800/85 rounded-2xl p-6">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
                    <div>
                      <h3 className="text-lg font-bold text-white">Registered Members &amp; Role Assignment</h3>
                      <p className="text-xs text-zinc-400 mt-1">
                        Assign an NGO Role (Founder, Co-Founder, Volunteer, or Custom Role) to any approved member to grant matching functionality on their profile, or change System Level (User / Volunteer / Admin).
                      </p>
                    </div>
                    <span className="px-3 py-1 bg-zinc-800 rounded-full text-xs font-black text-[#F3A61E] self-start sm:self-center">
                      {usersList.length} Total Accounts
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="min-w-full divide-y divide-zinc-800 text-left">
                      <thead>
                        <tr className="bg-zinc-950/40 text-zinc-400 text-xs font-black uppercase tracking-wider">
                          <th className="px-6 py-4">Name / Username</th>
                          <th className="px-6 py-4">Email Address</th>
                          <th className="px-6 py-4">Phone</th>
                          <th className="px-6 py-4">DOB / Gender</th>
                          <th className="px-6 py-4">System Access</th>
                          <th className="px-6 py-4">NGO Role &amp; Profile Access</th>
                          <th className="px-6 py-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-900">
                        {usersList.map((user) => (
                          <tr key={user.id} className="hover:bg-zinc-900/20 transition-colors">
                            <td className="px-6 py-4 whitespace-nowrap">
                              <div className="flex items-center gap-2.5">
                                {user.avatar && (
                                  <img
                                    src={user.avatar}
                                    alt={user.name}
                                    className="h-7 w-7 rounded-full object-cover border border-zinc-800"
                                  />
                                )}
                                <p className="text-sm font-bold text-white">{user.name}</p>
                              </div>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <p className="text-xs text-zinc-300">{user.email}</p>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <p className="text-xs text-zinc-400">{user.phone || "N/A"}</p>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <p className="text-xs text-zinc-300">🎂 {user.dob || "N/A"}</p>
                              {user.gender && <p className="text-[10px] text-zinc-500 font-bold">{user.gender}</p>}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              <select
                                value={user.role}
                                onChange={(e) => handlePromote(e.target.value as any, user.email)}
                                className="px-3.5 py-1.5 bg-zinc-950 border border-zinc-850 rounded-xl text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E] cursor-pointer"
                              >
                                <option value="user">User</option>
                                <option value="volunteer">Volunteer / Member</option>
                                <option value="admin">Full Admin</option>
                              </select>
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap">
                              {user.role === "volunteer" ? (
                                <select
                                  value={user.ngo_role || "Volunteer"}
                                  disabled={assigningNgoRoleKey === String(user.email || user.id)}
                                  onChange={(e) => handleAssignMemberNgoRole(user, e.target.value)}
                                  className="px-3.5 py-1.5 bg-zinc-950 border border-emerald-500/40 rounded-xl text-xs font-black text-[#52c47c] focus:outline-none focus:ring-1 focus:ring-[#52c47c] cursor-pointer"
                                >
                                  {ngoRolesList.map((r) => (
                                    <option key={String(r.id)} value={r.name}>
                                      {r.name}
                                    </option>
                                  ))}
                                </select>
                              ) : user.role === "admin" ? (
                                <span className="px-2.5 py-1 rounded-lg bg-amber-500/15 text-[#F3A61E] border border-amber-500/30 text-[10px] font-black uppercase">
                                  Full Super Admin
                                </span>
                              ) : (
                                <span className="text-[10px] text-zinc-500 italic">
                                  Switch to Volunteer/Member to assign NGO role
                                </span>
                              )}
                            </td>
                            <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                              <div className="flex justify-end gap-2">
                                <button
                                  onClick={() => openEditModal(user)}
                                  className="p-2 hover:bg-zinc-800 text-zinc-300 hover:text-white rounded-xl transition-all cursor-pointer"
                                  title="Edit User Info"
                                >
                                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z" />
                                  </svg>
                                </button>
                                <button
                                  onClick={() => handleDelete(user.id, user.email)}
                                  className="p-2 hover:bg-red-950/30 text-red-400 hover:text-red-500 rounded-xl transition-all cursor-pointer"
                                  title="Delete User"
                                >
                                  <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                                    <path strokeLinecap="round" strokeLinejoin="round" d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16" />
                                  </svg>
                                </button>
                              </div>
                            </td>
                          </tr>
                        ))}
                        {usersList.length === 0 && (
                          <tr>
                            <td colSpan={7} className="py-8 text-center text-xs text-zinc-500 italic">No user accounts found.</td>
                          </tr>
                        )}
                      </tbody>
                    </table>
                  </div>
                </div>
              </div>
            )}

            {activeTab === "AuditLogs" && (
              <div className="p-6 text-left space-y-4">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-zinc-800">
                  <div>
                    <h3 className="text-lg font-bold text-white flex items-center gap-2">
                      <span className="text-emerald-400">🛡️</span> Security Audit Logs & Cyber Defense Records
                    </h3>
                    <p className="text-xs text-zinc-400 mt-1">
                      Real-time immutable security event log tracking admin actions, logins, lockouts, RBAC promotions, and attack prevention.
                    </p>
                  </div>
                  <button
                    onClick={() => fetchData()}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl transition-all border border-zinc-700 cursor-pointer flex items-center gap-2"
                  >
                    <span>🔄 Refresh Audit Logs</span>
                  </button>
                </div>

                <div className="overflow-x-auto">
                  <table className="min-w-full divide-y divide-zinc-800 text-left">
                    <thead>
                      <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                        <th className="px-4 py-3">Timestamp</th>
                        <th className="px-4 py-3">Event Type</th>
                        <th className="px-4 py-3">Severity</th>
                        <th className="px-4 py-3">Actor / Role</th>
                        <th className="px-4 py-3">IP Address</th>
                        <th className="px-4 py-3">Action Description</th>
                        <th className="px-4 py-3 text-center">Status</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-zinc-900 text-xs">
                      {auditLogsList.map((log: any) => (
                        <tr key={log.id} className="hover:bg-zinc-900/40 transition-colors">
                          <td className="px-4 py-3 whitespace-nowrap text-zinc-400 font-mono text-[11px]">
                            {log.timestamp ? new Date(log.timestamp).toLocaleString('en-IN') : '-'}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-mono font-bold text-zinc-200">
                            {log.event_type}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <span className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider ${
                              log.severity === 'critical'
                                ? 'bg-red-500/20 text-red-400 border border-red-500/30'
                                : log.severity === 'warning'
                                ? 'bg-amber-500/20 text-amber-400 border border-amber-500/30'
                                : 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                            }`}>
                              {log.severity || 'info'}
                            </span>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap">
                            <div className="font-semibold text-zinc-200">{log.actor_email || 'anonymous'}</div>
                            <div className="text-[10px] text-zinc-500 uppercase tracking-wider font-mono">{log.actor_role || 'user'}</div>
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap font-mono text-[11px] text-zinc-400">
                            {log.ip_address || '127.0.0.1'}
                          </td>
                          <td className="px-4 py-3 text-zinc-300 max-w-xs truncate" title={log.action}>
                            {log.action}
                          </td>
                          <td className="px-4 py-3 whitespace-nowrap text-center">
                            <span className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase tracking-wider ${
                              log.status === 'SUCCESS'
                                ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                : log.status === 'BLOCKED'
                                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                                : 'bg-red-500/20 text-red-400 border border-red-500/30'
                            }`}>
                              {log.status}
                            </span>
                          </td>
                        </tr>
                      ))}
                      {auditLogsList.length === 0 && (
                        <tr>
                          <td colSpan={7} className="py-12 text-center text-xs text-zinc-500 italic">
                            No security audit records logged yet.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            )}

            {activeTab === "Navbar" && (
              <div className="space-y-6 p-6 text-left">
                <form onSubmit={(e) => handleSaveNavbar(e)} className="bg-zinc-900/40 border border-zinc-800/85 rounded-2xl p-6 space-y-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-zinc-800/60">
                    <div>
                      <h3 className="text-lg font-bold text-white">Navbar Settings</h3>
                      <p className="text-xs text-zinc-400 mt-1">Configure layout, typography, logo assets, and menu navigation links for the navigation bar.</p>
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer border border-emerald-800/40 shrink-0 self-start md:self-auto"
                    >
                      Save All Navbar Settings
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Left Column: Logo & Branding */}
                    <div className="space-y-6">
                      {/* Navbar Logo Image */}
                      <div className="border border-zinc-800/50 p-4 rounded-xl space-y-3 bg-zinc-950/20">
                        <div className="flex justify-between items-center">
                          <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider font-black">Navbar Logo Image</label>
                          <button
                            type="button"
                            onClick={() => handleSaveNavbar(undefined, { logo: navbarConfig.logo }, "Navbar Logo updated successfully!")}
                            className="px-3 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer shrink-0"
                          >
                            Update Logo
                          </button>
                        </div>
                        <div className="flex items-center gap-4 bg-zinc-950/40 border border-zinc-800/80 p-3 rounded-xl">
                          {navbarConfig.logo && (
                            <div className="h-12 w-12 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center p-1 overflow-hidden shrink-0">
                              <img
                                src={navbarConfig.logo}
                                alt="Navbar Logo Preview"
                                className="h-full w-full object-contain"
                              />
                            </div>
                          )}
                          <div className="flex-1">
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleFileUpload(e, (url) => setNavbarConfig({ ...navbarConfig, logo: url }))}
                              className="block w-full text-xs text-zinc-400
                                file:mr-4 file:py-2 file:px-4
                                file:rounded-full file:border-0
                                file:text-xs file:font-black file:uppercase file:tracking-wider
                                file:bg-emerald-950 file:text-emerald-300
                                hover:file:bg-emerald-900 cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Foundation Name */}
                      <div className="border border-zinc-800/50 p-4 rounded-xl space-y-3 bg-zinc-950/20">
                        <div className="flex justify-between items-center">
                          <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider font-black">Foundation Name</label>
                          <button
                            type="button"
                            onClick={() => handleSaveNavbar(undefined, { name: navbarConfig.name }, "Foundation Name updated successfully!")}
                            className="px-3 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer shrink-0"
                          >
                            Update Name
                          </button>
                        </div>
                        <input
                          type="text"
                          value={navbarConfig.name ?? ""}
                          onChange={(e) => setNavbarConfig({ ...navbarConfig, name: e.target.value })}
                          placeholder="Leave blank for Logo only or enter Foundation Name"
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                        />
                      </div>

                      {/* Typography and Size */}
                      <div className="border border-zinc-800/50 p-4 rounded-xl space-y-4 bg-zinc-950/20">
                        <div className="flex justify-between items-center">
                          <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider font-black">Typography & Sizing</label>
                          <button
                            type="button"
                            onClick={() => handleSaveNavbar(undefined, { fontFamily: navbarConfig.fontFamily, fontSize: navbarConfig.fontSize, logoSize: navbarConfig.logoSize }, "Typography & Size updated successfully!")}
                            className="px-3 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer shrink-0"
                          >
                            Update Styling
                          </button>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Font Family</label>
                            <select
                              value={navbarConfig.fontFamily || "Inter"}
                              onChange={(e) => setNavbarConfig({ ...navbarConfig, fontFamily: e.target.value })}
                              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                            >
                              <option value="Inter">Inter (Sans-serif)</option>
                              <option value="Outfit">Outfit (Modern)</option>
                              <option value="Playfair Display">Playfair Display (Serif)</option>
                              <option value="Montserrat">Montserrat (Geometric)</option>
                              <option value="Roboto">Roboto (Clean)</option>
                              <option value="Poppins">Poppins (Friendly)</option>
                            </select>
                          </div>
                          <div>
                            <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Font Size (px)</label>
                            <input
                              type="number"
                              value={navbarConfig.fontSize || 20}
                              onChange={(e) => setNavbarConfig({ ...navbarConfig, fontSize: parseInt(e.target.value) || 20 })}
                              placeholder="20"
                              className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                            />
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Logo Height (px)</label>
                          <input
                            type="number"
                            min={40}
                            max={200}
                            value={navbarConfig.logoSize || 104}
                            onChange={(e) => setNavbarConfig({ ...navbarConfig, logoSize: parseInt(e.target.value) || 104 })}
                            placeholder="104"
                            className="w-full px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                          />
                          <p className="text-[10px] text-zinc-500 mt-1">Configure height of the logo on desktop (in pixels). Mobile scales automatically.</p>
                        </div>
                      </div>
                    </div>

                    {/* Right Column: Navbar Navigation Links */}
                    <div className="space-y-6">
                      <div className="border border-zinc-800/50 p-4 rounded-xl bg-zinc-950/20">
                        <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
                          <div>
                            <h4 className="text-xs font-black text-[#F3A61E] uppercase tracking-wider">Navigation Menu Links</h4>
                            <p className="text-[10px] text-zinc-400 mt-0.5">Manage the links shown in the top header and mobile navigation drawer.</p>
                          </div>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const currentLinks = navbarConfig.navItems && navbarConfig.navItems.length > 0
                                  ? navbarConfig.navItems
                                  : [
                                    { label: "Home", href: "/" },
                                    { label: "Causes", href: "/causes" },
                                    { label: "Our Impact", href: "/impacts" },
                                    { label: "About Us", href: "/about" },
                                    { label: "Contact", href: "/contact" }
                                  ];
                                const newLinks = [...currentLinks, { label: "New Page", href: "/" }];
                                setNavbarConfig({ ...navbarConfig, navItems: newLinks });
                              }}
                              className="px-2.5 py-1 bg-emerald-950/30 hover:bg-emerald-900/50 text-[#52c47c] border border-emerald-900/30 rounded text-[10px] font-black uppercase cursor-pointer"
                            >
                              + Add Link
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveNavbar(undefined, { navItems: navbarConfig.navItems }, "Navbar Navigation Links updated successfully!")}
                              className="px-2.5 py-1 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded text-[10px] font-black uppercase transition-all cursor-pointer"
                            >
                              Update Section
                            </button>
                          </div>
                        </div>

                        <div className="space-y-2 max-h-96 overflow-y-auto pr-1">
                          {(navbarConfig.navItems && navbarConfig.navItems.length > 0
                            ? navbarConfig.navItems
                            : [
                              { label: "Home", href: "/" },
                              { label: "Causes", href: "/causes" },
                              { label: "Our Impact", href: "/impacts" },
                              { label: "About Us", href: "/about" },
                              { label: "Contact", href: "/contact" }
                            ]
                          ).map((link: any, idx: number) => (
                            <div key={idx} className="flex gap-2 items-center">
                              <input
                                type="text"
                                value={link.label}
                                onChange={(e) => {
                                  const currentLinks = navbarConfig.navItems && navbarConfig.navItems.length > 0
                                    ? [...navbarConfig.navItems]
                                    : [
                                      { label: "Home", href: "/" },
                                      { label: "Causes", href: "/causes" },
                                      { label: "Our Impact", href: "/impacts" },
                                      { label: "About Us", href: "/about" },
                                      { label: "Contact", href: "/contact" }
                                    ];
                                  currentLinks[idx] = { ...link, label: e.target.value };
                                  setNavbarConfig({ ...navbarConfig, navItems: currentLinks });
                                }}
                                placeholder="Link Label (e.g. Home)"
                                className="w-1/3 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                              />
                              <input
                                type="text"
                                value={link.href}
                                onChange={(e) => {
                                  const currentLinks = navbarConfig.navItems && navbarConfig.navItems.length > 0
                                    ? [...navbarConfig.navItems]
                                    : [
                                      { label: "Home", href: "/" },
                                      { label: "Causes", href: "/causes" },
                                      { label: "Our Impact", href: "/impacts" },
                                      { label: "About Us", href: "/about" },
                                      { label: "Contact", href: "/contact" }
                                    ];
                                  currentLinks[idx] = { ...link, href: e.target.value };
                                  setNavbarConfig({ ...navbarConfig, navItems: currentLinks });
                                }}
                                placeholder="URL (e.g. /causes)"
                                className="flex-1 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const currentLinks = navbarConfig.navItems && navbarConfig.navItems.length > 0
                                    ? navbarConfig.navItems
                                    : [
                                      { label: "Home", href: "/" },
                                      { label: "Causes", href: "/causes" },
                                      { label: "Our Impact", href: "/impacts" },
                                      { label: "About Us", href: "/about" },
                                      { label: "Contact", href: "/contact" }
                                    ];
                                  handleSaveNavbar(undefined, { navItems: currentLinks }, `"${link.label || 'Link'}" updated successfully!`);
                                }}
                                className="px-2.5 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase cursor-pointer shrink-0"
                                title="Update this link"
                              >
                                Update
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const currentLinks = navbarConfig.navItems && navbarConfig.navItems.length > 0
                                    ? navbarConfig.navItems
                                    : [
                                      { label: "Home", href: "/" },
                                      { label: "Causes", href: "/causes" },
                                      { label: "Our Impact", href: "/impacts" },
                                      { label: "About Us", href: "/about" },
                                      { label: "Contact", href: "/contact" }
                                    ];
                                  const newLinks = currentLinks.filter((_: any, i: number) => i !== idx);
                                  const updated = { ...navbarConfig, navItems: newLinks };
                                  setNavbarConfig(updated);
                                  handleSaveNavbar(undefined, { navItems: newLinks }, `"${link.label || 'Link'}" removed successfully!`);
                                }}
                                className="px-2 py-1.5 bg-red-950/30 hover:bg-red-900/50 text-red-400 border border-red-900/35 rounded-xl text-xs cursor-pointer shrink-0"
                                title="Delete link"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>
                </form>
              </div>
            )}

            {activeTab === "Footer" && (
              <div className="space-y-6 p-6 text-left">
                <form onSubmit={(e) => handleSaveFooter(e)} className="bg-zinc-900/40 border border-zinc-800/85 rounded-2xl p-6 space-y-6">
                  <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-2 border-b border-zinc-800/60">
                    <div>
                      <h3 className="text-lg font-bold text-white">Footer Settings</h3>
                      <p className="text-xs text-zinc-400 mt-1">Configure footer content overview links, quick links, contact info, and social integration independently.</p>
                    </div>
                    <button
                      type="submit"
                      className="px-5 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer border border-emerald-800/40 shrink-0 self-start md:self-auto"
                    >
                      Save All Footer Settings
                    </button>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                    {/* Left Column: General info, email, social */}
                    <div className="space-y-6">
                      {/* Footer Logo Section */}
                      <div className="border border-zinc-800/50 p-4 rounded-xl space-y-3 bg-zinc-950/20">
                        <div className="flex justify-between items-center">
                          <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider font-black">Footer Logo Image</label>
                          <button
                            type="button"
                            onClick={() => handleSaveFooter(undefined, { logo: footerConfig.logo }, "Footer Logo updated successfully!")}
                            className="px-3 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer shrink-0"
                          >
                            Update Logo
                          </button>
                        </div>
                        <div className="flex items-center gap-4 bg-zinc-950/40 border border-zinc-800/80 p-3 rounded-xl">
                          {footerConfig.logo && (
                            <div className="h-12 w-12 rounded-lg bg-zinc-950 border border-zinc-800 flex items-center justify-center p-1 overflow-hidden shrink-0">
                              <img
                                src={footerConfig.logo}
                                alt="Footer Logo Preview"
                                className="h-full w-full object-contain"
                              />
                            </div>
                          )}
                          <div className="flex-1">
                            <input
                              type="file"
                              accept="image/*"
                              onChange={(e) => handleFileUpload(e, (url) => setFooterConfig({ ...footerConfig, logo: url }))}
                              className="block w-full text-xs text-zinc-400
                                file:mr-4 file:py-2 file:px-4
                                file:rounded-full file:border-0
                                file:text-xs file:font-black file:uppercase file:tracking-wider
                                file:bg-emerald-950 file:text-emerald-300
                                hover:file:bg-emerald-900 cursor-pointer"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Copyright Notice Section */}
                      <div className="border border-zinc-800/50 p-4 rounded-xl space-y-3 bg-zinc-950/20">
                        <div className="flex justify-between items-center">
                          <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider font-black">Copyright Notice / Name</label>
                          <button
                            type="button"
                            onClick={() => handleSaveFooter(undefined, { copyrightText: footerConfig.copyrightText }, "Copyright Notice updated successfully!")}
                            className="px-3 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer shrink-0"
                          >
                            Update Copyright
                          </button>
                        </div>
                        <input
                          type="text"
                          value={footerConfig.copyrightText ?? "Kanha Sarthi Foundation"}
                          onChange={(e) => setFooterConfig({ ...footerConfig, copyrightText: e.target.value })}
                          placeholder="Kanha Sarthi Foundation"
                          className="w-full px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                        />
                        <p className="text-[10px] text-zinc-500">
                          Appears in footer as: Copyright &copy; {new Date().getFullYear()} {footerConfig.copyrightText || "Kanha Sarthi Foundation"}
                        </p>
                      </div>

                      {/* Contact Details Section */}
                      <div className="border border-zinc-800/50 p-4 rounded-xl space-y-4 bg-zinc-950/20">
                        <div className="flex justify-between items-center">
                          <h4 className="text-xs font-black text-[#F3A61E] uppercase tracking-wider">Contact Details</h4>
                          <button
                            type="button"
                            onClick={() => handleSaveFooter(undefined, { contact: footerConfig.contact }, "Contact details updated successfully!")}
                            className="px-2.5 py-1 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-lg text-[10px] font-black uppercase transition-all cursor-pointer"
                          >
                            Update Section
                          </button>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Email</label>
                          <div className="flex gap-2 items-center">
                            <input
                              type="email"
                              value={footerConfig.contact?.email || ""}
                              onChange={(e) => setFooterConfig({
                                ...footerConfig,
                                contact: { ...footerConfig.contact, email: e.target.value }
                              })}
                              className="flex-1 px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={() => {
                                const emailVal = (footerConfig.contact?.email || "").trim();
                                const updatedContact = { ...(footerConfig.contact || {}), email: emailVal };
                                setFooterConfig({ ...footerConfig, contact: updatedContact });
                                handleSaveFooter(undefined, { contact: updatedContact }, "Contact Email updated successfully!");
                              }}
                              className="px-3 py-2 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer shrink-0"
                            >
                              Update Email
                            </button>
                          </div>
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">Call to Action (CTA) Text</label>
                          <div className="flex gap-2 items-center">
                            <input
                              type="text"
                              value={footerConfig.contact?.ctaText || ""}
                              onChange={(e) => setFooterConfig({
                                ...footerConfig,
                                contact: { ...footerConfig.contact, ctaText: e.target.value }
                              })}
                              className="flex-1 px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveFooter(undefined, { contact: { ...footerConfig.contact, ctaText: footerConfig.contact?.ctaText } }, "Contact CTA Text updated successfully!")}
                              className="px-3 py-2 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase transition-all cursor-pointer shrink-0"
                            >
                              Update CTA
                            </button>
                          </div>
                        </div>
                      </div>

                      {/* Social Integrations Section */}
                      <div className="border border-zinc-800/50 p-4 rounded-xl space-y-4 bg-zinc-950/20">
                        <div className="flex justify-between items-center flex-wrap gap-2">
                          <h4 className="text-xs font-black text-[#F3A61E] uppercase tracking-wider">Social Integrations</h4>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const newSocial = [...(footerConfig.social || []), { platform: "New Social", href: "https://" }];
                                setFooterConfig({ ...footerConfig, social: newSocial });
                              }}
                              className="px-2.5 py-1 bg-emerald-950/30 hover:bg-emerald-900/50 text-[#52c47c] border border-emerald-900/30 rounded text-[10px] font-black uppercase cursor-pointer"
                            >
                              + Add Social
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveFooter(undefined, { social: footerConfig.social }, "All social integrations updated successfully!")}
                              className="px-2.5 py-1 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded text-[10px] font-black uppercase transition-all cursor-pointer"
                            >
                              Update Section
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                          {(footerConfig.social || []).map((s: any, idx: number) => (
                            <div key={idx} className="flex gap-2 items-center">
                              <input
                                type="text"
                                value={s.platform}
                                onChange={(e) => {
                                  const newSocial = [...footerConfig.social];
                                  newSocial[idx] = { ...s, platform: e.target.value };
                                  setFooterConfig({ ...footerConfig, social: newSocial });
                                }}
                                placeholder="Platform"
                                className="w-24 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white font-bold"
                              />
                              <input
                                type="text"
                                value={s.href}
                                onChange={(e) => {
                                  const newSocial = [...footerConfig.social];
                                  newSocial[idx] = { ...s, href: e.target.value };
                                  setFooterConfig({ ...footerConfig, social: newSocial });
                                }}
                                placeholder="Link URL"
                                className="flex-1 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveFooter(undefined, { social: footerConfig.social }, `${s.platform || 'Social link'} updated successfully!`)}
                                className="px-2.5 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase cursor-pointer shrink-0"
                                title="Update this social link"
                              >
                                Update
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const newSocial = footerConfig.social.filter((_: any, i: number) => i !== idx);
                                  const updated = { ...footerConfig, social: newSocial };
                                  setFooterConfig(updated);
                                  handleSaveFooter(undefined, { social: newSocial }, `${s.platform || 'Social link'} removed successfully!`);
                                }}
                                className="px-2 py-1.5 bg-red-950/30 hover:bg-red-900/50 text-red-400 border border-red-900/35 rounded-xl text-xs cursor-pointer shrink-0"
                                title="Remove link"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Right Column: Company Overview and Quick Links lists */}
                    <div className="space-y-6">
                      {/* Company Overview Links */}
                      <div className="border border-zinc-800/50 p-4 rounded-xl bg-zinc-950/20">
                        <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
                          <h4 className="text-xs font-black text-[#F3A61E] uppercase tracking-wider">Company Overview Links</h4>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const newLinks = [...(footerConfig.companyOverview || []), { label: "New Link", href: "/" }];
                                setFooterConfig({ ...footerConfig, companyOverview: newLinks });
                              }}
                              className="px-2.5 py-1 bg-emerald-950/30 hover:bg-emerald-900/50 text-[#52c47c] border border-emerald-900/30 rounded text-[10px] font-black uppercase cursor-pointer"
                            >
                              + Add Link
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveFooter(undefined, { companyOverview: footerConfig.companyOverview }, "Company Overview links updated successfully!")}
                              className="px-2.5 py-1 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded text-[10px] font-black uppercase transition-all cursor-pointer"
                            >
                              Update Section
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                          {(footerConfig.companyOverview || []).map((link: any, idx: number) => (
                            <div key={idx} className="flex gap-2 items-center">
                              <input
                                type="text"
                                value={link.label}
                                onChange={(e) => {
                                  const newLinks = [...footerConfig.companyOverview];
                                  newLinks[idx] = { ...link, label: e.target.value };
                                  setFooterConfig({ ...footerConfig, companyOverview: newLinks });
                                }}
                                placeholder="Label"
                                className="w-1/3 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                              />
                              <input
                                type="text"
                                value={link.href}
                                onChange={(e) => {
                                  const newLinks = [...footerConfig.companyOverview];
                                  newLinks[idx] = { ...link, href: e.target.value };
                                  setFooterConfig({ ...footerConfig, companyOverview: newLinks });
                                }}
                                placeholder="Href"
                                className="flex-1 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveFooter(undefined, { companyOverview: footerConfig.companyOverview }, `"${link.label || 'Link'}" updated successfully!`)}
                                className="px-2.5 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase cursor-pointer shrink-0"
                                title="Update this link"
                              >
                                Update
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const newLinks = footerConfig.companyOverview.filter((_: any, i: number) => i !== idx);
                                  const updated = { ...footerConfig, companyOverview: newLinks };
                                  setFooterConfig(updated);
                                  handleSaveFooter(undefined, { companyOverview: newLinks }, `"${link.label || 'Link'}" deleted successfully!`);
                                }}
                                className="px-2 py-1.5 bg-red-950/30 hover:bg-red-900/50 text-red-400 border border-red-900/35 rounded-xl text-xs cursor-pointer shrink-0"
                                title="Delete link"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>

                      {/* Quick Links */}
                      <div className="border border-zinc-800/50 p-4 rounded-xl bg-zinc-950/20">
                        <div className="flex justify-between items-center mb-3 flex-wrap gap-2">
                          <h4 className="text-xs font-black text-[#F3A61E] uppercase tracking-wider">Quick Links</h4>
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                const newLinks = [...(footerConfig.quickLinks || []), { label: "New Link", href: "/" }];
                                setFooterConfig({ ...footerConfig, quickLinks: newLinks });
                              }}
                              className="px-2.5 py-1 bg-emerald-950/30 hover:bg-emerald-900/50 text-[#52c47c] border border-emerald-900/30 rounded text-[10px] font-black uppercase cursor-pointer"
                            >
                              + Add Link
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveFooter(undefined, { quickLinks: footerConfig.quickLinks }, "Quick Links updated successfully!")}
                              className="px-2.5 py-1 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded text-[10px] font-black uppercase transition-all cursor-pointer"
                            >
                              Update Section
                            </button>
                          </div>
                        </div>
                        <div className="space-y-2 max-h-64 overflow-y-auto pr-1">
                          {(footerConfig.quickLinks || []).map((link: any, idx: number) => (
                            <div key={idx} className="flex gap-2 items-center">
                              <input
                                type="text"
                                value={link.label}
                                onChange={(e) => {
                                  const newLinks = [...footerConfig.quickLinks];
                                  newLinks[idx] = { ...link, label: e.target.value };
                                  setFooterConfig({ ...footerConfig, quickLinks: newLinks });
                                }}
                                placeholder="Label"
                                className="w-1/3 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                              />
                              <input
                                type="text"
                                value={link.href}
                                onChange={(e) => {
                                  const newLinks = [...footerConfig.quickLinks];
                                  newLinks[idx] = { ...link, href: e.target.value };
                                  setFooterConfig({ ...footerConfig, quickLinks: newLinks });
                                }}
                                placeholder="Href"
                                className="flex-1 px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveFooter(undefined, { quickLinks: footerConfig.quickLinks }, `"${link.label || 'Link'}" updated successfully!`)}
                                className="px-2.5 py-1.5 bg-emerald-950/40 hover:bg-emerald-900/60 text-[#52c47c] border border-emerald-800/50 rounded-xl text-xs font-bold uppercase cursor-pointer shrink-0"
                                title="Update this link"
                              >
                                Update
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const newLinks = footerConfig.quickLinks.filter((_: any, i: number) => i !== idx);
                                  const updated = { ...footerConfig, quickLinks: newLinks };
                                  setFooterConfig(updated);
                                  handleSaveFooter(undefined, { quickLinks: newLinks }, `"${link.label || 'Link'}" deleted successfully!`);
                                }}
                                className="px-2 py-1.5 bg-red-950/30 hover:bg-red-900/50 text-red-400 border border-red-900/35 rounded-xl text-xs cursor-pointer shrink-0"
                                title="Delete link"
                              >
                                ✕
                              </button>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="pt-4 border-t border-zinc-800 flex justify-end">
                    <button
                      type="submit"
                      className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer border border-emerald-800/40"
                    >
                      Save All Footer Settings
                    </button>
                  </div>
                </form>
              </div>
            )}

            {activeTab === "AdminProfile" && (
              <div className="space-y-6 p-6 text-left">
                <div className="bg-zinc-900/40 border border-zinc-800/85 rounded-2xl p-6 space-y-6">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h3 className="text-lg font-bold text-white">Admin Profile Settings</h3>
                      <p className="text-xs text-zinc-400 mt-1">Manage your administrative credentials, email, and display avatar.</p>
                    </div>
                    <a
                      href="/admin/id-card"
                      className="px-4 py-2 rounded-xl bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase tracking-wider shadow-md transition-colors"
                    >
                      🆔 Open ID Card Studio ↗
                    </a>
                  </div>

                  {/* Profile Photo Uploader */}
                  <div className="flex flex-col items-center justify-center p-4 border border-zinc-800 bg-zinc-950/20 rounded-2xl">
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-3">Profile Picture</label>
                    <div className="relative group h-28 w-28 rounded-full overflow-hidden border-2 border-zinc-800 bg-zinc-950 flex flex-col items-center justify-center cursor-pointer">
                      <img src={adminAvatar} alt="Admin Avatar" className="h-full w-full object-cover" />
                      <div className="absolute inset-0 bg-black/60 opacity-0 group-hover:opacity-100 flex items-center justify-center transition-opacity text-xs text-white font-black uppercase text-center font-bold">
                        {isAdminPhotoUploading ? "Uploading..." : "Upload"}
                      </div>
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setIsAdminPhotoUploading(true);
                          const formData = new FormData();
                          formData.append("file", file);
                          try {
                            const res = await fetch('/api/upload', { method: 'POST', body: formData });
                            const data = await res.json();
                            if (data.success) {
                              setAdminAvatar(data.url);
                              localStorage.setItem("admin_avatar", data.url);

                              // Save immediately to DB (no PII stored in localStorage)
                              await fetch('/api/admin/auth', {
                                method: 'POST',
                                headers: { 'Content-Type': 'application/json' },
                                credentials: 'include',
                                body: JSON.stringify({
                                  action: "update",
                                  currentEmail: adminEmail,
                                  username: adminUsername,
                                  email: adminEmail,
                                  phone: adminPhone,
                                  avatar: data.url
                                })
                              });

                              window.dispatchEvent(new Event("user_avatar_update"));
                              triggerAlert("Profile picture updated and saved!");
                            } else {
                              triggerAlert(data.error || "Upload failed.");
                            }
                          } catch (err) {
                            console.error("Admin avatar upload error:", err);
                            triggerAlert("Error uploading image.");
                          } finally {
                            setIsAdminPhotoUploading(false);
                          }
                        }}
                        className="absolute inset-0 opacity-0 cursor-pointer"
                      />
                    </div>
                  </div>

                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      try {
                        const res = await fetch('/api/admin/auth', {
                          method: 'POST',
                          headers: { 'Content-Type': 'application/json' },
                          credentials: 'include',
                          body: JSON.stringify({
                            action: "update",
                            currentEmail: adminEmail,
                            username: adminUsername,
                            email: adminEmail,
                            phone: adminPhone,
                            avatar: adminAvatar
                          })
                        });
                        const data = await res.json();
                        if (data.success) {
                          localStorage.setItem("admin_username", adminUsername);
                          localStorage.setItem("admin_avatar", adminAvatar);
                          triggerAlert("Admin profile details saved successfully!");
                          window.dispatchEvent(new Event("user_avatar_update"));
                        } else {
                          triggerAlert(data.error || "Failed to save profile details.");
                        }
                      } catch (err) {
                        console.error("Save profile error:", err);
                        triggerAlert("Error saving profile details.");
                      }
                    }}
                    className="space-y-4"
                  >
                    <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Admin Name / Username</label>
                        <input
                          type="text"
                          required
                          value={adminUsername}
                          onChange={(e) => setAdminUsername(e.target.value)}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Admin Email Address</label>
                        <input
                          type="email"
                          required
                          value={adminEmail}
                          onChange={(e) => setAdminEmail(e.target.value)}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Admin Phone Number</label>
                        <input
                          type="text"
                          required
                          value={adminPhone}
                          onChange={(e) => setAdminPhone(e.target.value)}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        />
                      </div>
                    </div>

                    <div className="pt-4 border-t border-zinc-800 flex justify-end">
                      <button
                        type="submit"
                        className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer border border-emerald-800/40"
                      >
                        Save Profile Details
                      </button>
                    </div>
                  </form>
                </div>

                {/* Admin Security: Password Change (Revokes Old Sessions) & Two-Factor Authentication (MFA) */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  {/* Password Update Card */}
                  <div className="bg-zinc-900/40 border border-zinc-800/85 rounded-2xl p-6 space-y-4">
                    <div>
                      <h4 className="text-base font-bold text-white">Change Admin Password</h4>
                      <p className="text-xs text-zinc-400 mt-1">
                        Changing your password immediately invalidates all other active admin login sessions across devices.
                      </p>
                    </div>
                    <form
                      onSubmit={async (e) => {
                        e.preventDefault();
                        if (adminNewPassword.length < 8) {
                          triggerAlert("New password must be at least 8 characters long.");
                          return;
                        }
                        if (adminNewPassword !== adminConfirmNewPassword) {
                          triggerAlert("New password and confirm password do not match.");
                          return;
                        }
                        try {
                          const res = await fetch('/api/admin/auth', {
                            method: 'POST',
                            headers: { 'Content-Type': 'application/json' },
                            credentials: 'include',
                            body: JSON.stringify({
                              action: "update",
                              currentEmail: adminEmail,
                              username: adminUsername,
                              email: adminEmail,
                              phone: adminPhone,
                              avatar: adminAvatar,
                              password: adminNewPassword,
                            }),
                          });
                          const data = await res.json();
                          if (data.success) {
                            setAdminNewPassword("");
                            setAdminConfirmNewPassword("");
                            triggerAlert("Admin password updated & older sessions invalidated!");
                          } else {
                            triggerAlert(data.error || "Failed to update password.");
                          }
                        } catch {
                          triggerAlert("Error updating admin password.");
                        }
                      }}
                      className="space-y-3"
                    >
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                          New Password (min 8 chars)
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={adminNewPassword}
                          onChange={(e) => setAdminNewPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:border-emerald-500 outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                          Confirm New Password
                        </label>
                        <input
                          type="password"
                          required
                          minLength={8}
                          value={adminConfirmNewPassword}
                          onChange={(e) => setAdminConfirmNewPassword(e.target.value)}
                          placeholder="••••••••"
                          className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:border-emerald-500 outline-none"
                        />
                      </div>
                      <button
                        type="submit"
                        className="px-5 py-2 bg-amber-500 hover:bg-amber-600 text-black text-xs font-black uppercase tracking-wider rounded-xl cursor-pointer"
                      >
                        Update Password & Revoke Old Sessions
                      </button>
                    </form>
                  </div>

                  {/* Admin 2FA / MFA Card */}
                  <div className="bg-zinc-900/40 border border-zinc-800/85 rounded-2xl p-6 space-y-4">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <h4 className="text-base font-bold text-white">Two-Factor Authentication (MFA)</h4>
                        <p className="text-xs text-zinc-400 mt-1">
                          Protect Administrator access with Authenticator App (TOTP) or Email OTP verification on every login.
                        </p>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase ${
                          adminTotpEnabled || adminEmailMfaActive
                            ? "bg-emerald-950/60 text-emerald-400 border border-emerald-700/40"
                            : "bg-amber-950/50 text-amber-400 border border-amber-700/40"
                        }`}
                      >
                        {adminTotpEnabled ? "TOTP Active" : adminEmailMfaActive ? "Email OTP Active" : "Setup Needed"}
                      </span>
                    </div>

                    <div className="p-3 rounded-xl bg-zinc-950/70 border border-zinc-800 text-xs text-zinc-300 space-y-1">
                      <p>
                        Email OTP MFA:{" "}
                        <strong className={adminEmailMfaActive ? "text-emerald-400" : "text-zinc-400"}>
                          {adminEmailMfaActive ? "Active (SMTP / Resend configured)" : "Inactive (Configure SMTP/Resend env vars to enable)"}
                        </strong>
                      </p>
                      <p>
                        Authenticator App (Google Authenticator / Authy):{" "}
                        <strong className={adminTotpEnabled ? "text-emerald-400" : "text-amber-400"}>
                          {adminTotpEnabled ? "Enabled" : "Not Enabled"}
                        </strong>
                      </p>
                    </div>

                    {!adminTotpEnabled && !totpSetupSecret && (
                      <button
                        type="button"
                        disabled={isUpdatingMfa}
                        onClick={async () => {
                          setIsUpdatingMfa(true);
                          try {
                            const res = await fetch('/api/admin/auth', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              credentials: 'include',
                              body: JSON.stringify({ action: 'setup_totp' }),
                            });
                            const data = await res.json();
                            if (data.success && data.secret) {
                              setTotpSetupSecret(data.secret);
                              setTotpSetupUri(data.otpauthUri || '');
                              setTotpVerifyCode('');
                            } else {
                              triggerAlert(data.error || "Failed to generate Authenticator key.");
                            }
                          } finally {
                            setIsUpdatingMfa(false);
                          }
                        }}
                        className="px-5 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl cursor-pointer disabled:opacity-50"
                      >
                        🔐 Enable Authenticator App 2FA
                      </button>
                    )}

                    {totpSetupSecret && (
                      <div className="p-4 rounded-xl bg-zinc-950 border border-emerald-800/50 space-y-3">
                        <p className="text-xs text-emerald-300 font-bold">
                          Add this setup key to Google Authenticator / Authy, then enter the 6-digit code below:
                        </p>
                        <div className="flex items-center justify-between gap-2 p-2.5 rounded-lg bg-zinc-900 border border-zinc-800 font-mono text-xs text-amber-300 break-all">
                          <span>{totpSetupSecret}</span>
                          <button
                            type="button"
                            onClick={() => {
                              navigator.clipboard?.writeText(totpSetupSecret);
                              triggerAlert("Authenticator secret copied!");
                            }}
                            className="px-2.5 py-1 rounded bg-zinc-800 hover:bg-zinc-700 text-white text-[10px] font-sans font-bold shrink-0 cursor-pointer"
                          >
                            Copy Key
                          </button>
                        </div>
                        {totpSetupUri && (
                          <p className="text-[10px] text-zinc-500 break-all">URI: {totpSetupUri}</p>
                        )}
                        <div className="flex items-center gap-2">
                          <input
                            type="text"
                            inputMode="numeric"
                            maxLength={6}
                            value={totpVerifyCode}
                            onChange={(e) => setTotpVerifyCode(e.target.value.replace(/\D/g, ""))}
                            placeholder="Enter 6-digit code"
                            className="flex-1 px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-800 text-sm text-white text-center font-bold tracking-widest outline-none"
                          />
                          <button
                            type="button"
                            disabled={isUpdatingMfa || totpVerifyCode.length < 6}
                            onClick={async () => {
                              setIsUpdatingMfa(true);
                              try {
                                const res = await fetch('/api/admin/auth', {
                                  method: 'POST',
                                  headers: { 'Content-Type': 'application/json' },
                                  credentials: 'include',
                                  body: JSON.stringify({
                                    action: 'confirm_totp',
                                    secret: totpSetupSecret,
                                    code: totpVerifyCode,
                                  }),
                                });
                                const data = await res.json();
                                if (data.success) {
                                  setAdminTotpEnabled(true);
                                  setTotpSetupSecret('');
                                  setTotpSetupUri('');
                                  setTotpVerifyCode('');
                                  triggerAlert("Authenticator 2FA enabled!");
                                } else {
                                  triggerAlert(data.error || "Invalid authenticator code.");
                                }
                              } finally {
                                setIsUpdatingMfa(false);
                              }
                            }}
                            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                          >
                            Verify & Activate
                          </button>
                          <button
                            type="button"
                            onClick={() => setTotpSetupSecret('')}
                            className="px-3 py-2 rounded-xl border border-zinc-700 text-zinc-400 text-xs font-bold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      </div>
                    )}

                    {adminTotpEnabled && (
                      <button
                        type="button"
                        disabled={isUpdatingMfa}
                        onClick={async () => {
                          if (!window.confirm("Disable Authenticator App 2FA for this admin account?")) return;
                          setIsUpdatingMfa(true);
                          try {
                            const res = await fetch('/api/admin/auth', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              credentials: 'include',
                              body: JSON.stringify({ action: 'disable_totp' }),
                            });
                            const data = await res.json();
                            if (data.success) {
                              setAdminTotpEnabled(false);
                              triggerAlert("Authenticator App 2FA disabled.");
                            }
                          } finally {
                            setIsUpdatingMfa(false);
                          }
                        }}
                        className="px-4 py-2 rounded-xl bg-red-950/40 hover:bg-red-900/50 border border-red-800/40 text-red-400 text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        Disable Authenticator 2FA
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {activeTab === "StarVolunteers" && (
              <div className="space-y-6">
                <div className="flex justify-between items-center">
                  <h3 className="text-lg font-bold text-white">Weekly Star Volunteers</h3>
                  <span className="text-xs text-zinc-400">Manage manually configured star volunteers or override automatic weekly calculation stars.</span>
                </div>
                <table className="min-w-full divide-y divide-zinc-800 text-left">
                  <thead>
                    <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                      <th className="px-6 py-4">Photo</th>
                      <th className="px-6 py-4">Name</th>
                      <th className="px-6 py-4">Gender</th>
                      <th className="px-6 py-4">Grade</th>
                      <th className="px-6 py-4">Week Label</th>
                      <th className="px-6 py-4">Completions</th>
                      <th className="px-6 py-4">Reason / Highlight Details</th>
                      <th className="px-6 py-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-900">
                    {starVolunteers.map((star, idx) => (
                      <tr key={star.id || idx} className="hover:bg-zinc-900/30 transition-colors">
                        <td className="px-6 py-4 whitespace-nowrap">
                          <img
                            src={star.profile_photo || (star.gender === "Female"
                              ? "https://images.unsplash.com/photo-1494790108377-be9c29b29330?w=150&auto=format&fit=crop&q=80"
                              : "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80"
                            )}
                            alt={star.name}
                            className="h-10 w-10 object-cover rounded-full border border-zinc-850"
                          />
                        </td>
                        <td className="px-6 py-4"><span className="text-sm font-bold text-white">{star.name}</span></td>
                        <td className="px-6 py-4"><span className="text-xs text-zinc-350">{star.gender || "Male"}</span></td>
                        <td className="px-6 py-4"><span className="px-2.5 py-0.5 bg-amber-500/10 text-amber-400 border border-amber-500/20 text-xs font-black rounded-lg">{star.grade}</span></td>
                        <td className="px-6 py-4"><span className="text-xs text-zinc-400 font-medium">{star.week_label}</span></td>
                        <td className="px-6 py-4"><span className="text-xs text-zinc-400 font-medium">{star.tasks_completed} drives</span></td>
                        <td className="px-6 py-4"><p className="text-xs text-zinc-400 line-clamp-2 max-w-xs">{star.reason}</p></td>
                        <td className="px-6 py-4 text-right">
                          <div className="flex justify-end gap-2">
                            {star.id && !star.id.toString().startsWith("auto") && !star.id.toString().startsWith("fallback") ? (
                              <>
                                <button onClick={() => openEditModal(star)} className="px-3 py-1.5 border border-zinc-700 hover:border-zinc-500 rounded-lg text-xs text-zinc-300 transition-colors cursor-pointer">Edit</button>
                                <button onClick={() => handleDelete(star.id)} className="px-3 py-1.5 bg-red-650/15 border border-red-900/40 rounded-lg text-xs text-red-400 hover:bg-red-650/25 transition-all cursor-pointer">Delete</button>
                              </>
                            ) : (
                              <button onClick={() => openOverrideModal(star)} className="px-3 py-1.5 bg-[#1E4D2B]/20 border border-emerald-900/40 rounded-lg text-xs text-[#52c47c] hover:bg-[#1E4D2B]/30 transition-all cursor-pointer">Override / Save</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            {activeTab === "PaymentSettings" && (
              <div className="bg-[#101412] p-8 sm:p-10 rounded-[2.5rem] border border-zinc-800/80 shadow-lg text-left max-w-3xl mx-auto space-y-6">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-zinc-800 pb-5">
                  <div>
                    <h2 className="text-xl font-black text-white flex items-center gap-2">
                      <span>📱</span> Payment Gateway & UPI QR Code Settings
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      Cashfree active na hone par aap yahan se Official UPI QR Code upload kar sakte hain. Donors is QR par scan karke payment karenge aur unke email par receipt message jayega.
                    </p>
                  </div>
                  <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${
                    emailServiceConfigured
                      ? 'bg-emerald-500/10 text-emerald-400 border-emerald-500/30'
                      : 'bg-amber-500/10 text-amber-400 border-amber-500/30'
                  }`}>
                    {emailServiceConfigured ? '✓ Email Delivery Active' : '⚠ Email Env Required'}
                  </span>
                </div>

                {/* Gateway Mode Selector */}
                <div className="space-y-2">
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider">
                    Active Payment Mode on Website
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                    {[
                      { id: 'qr', title: 'UPI QR Code Only', desc: 'Recommended while Cashfree is inactive' },
                      { id: 'both', title: 'Both QR + Cashfree', desc: 'Let donors choose QR or Cashfree' },
                      { id: 'cashfree', title: 'Cashfree Only', desc: 'Official gateway checkout' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setPaymentSettingsGateway(opt.id as 'qr' | 'cashfree' | 'both')}
                        className={`p-3.5 rounded-2xl border text-left transition-all cursor-pointer ${
                          paymentSettingsGateway === opt.id
                            ? 'bg-[#1E4D2B]/40 border-[#52c47c] text-white shadow'
                            : 'bg-zinc-950 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                        }`}
                      >
                        <p className="text-xs font-black">{opt.title}</p>
                        <p className="text-[10px] opacity-80 mt-0.5">{opt.desc}</p>
                      </button>
                    ))}
                  </div>
                </div>

                {/* QR Code Upload & Preview */}
                <div className="p-5 rounded-2xl bg-zinc-950/70 border border-zinc-800 space-y-4">
                  <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider">
                    Upload Foundation Payment QR Code Image
                  </label>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 items-center">
                    <div className="space-y-3">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          setIsUploadingQrCode(true);
                          try {
                            const formData = new FormData();
                            formData.append('file', file);
                            const res = await fetch('/api/upload', {
                              method: 'POST',
                              credentials: 'include',
                              body: formData,
                            });
                            const data = await res.json();
                            if (data.success && data.url) {
                              setPaymentQrCodeUrl(data.url);
                              triggerAlert('QR Code image uploaded! Click Save Settings to apply.');
                            } else {
                              triggerAlert(data.error || 'QR upload failed.');
                            }
                          } catch {
                            triggerAlert('Error uploading QR Code.');
                          } finally {
                            setIsUploadingQrCode(false);
                          }
                        }}
                        className="block w-full text-xs text-zinc-400 file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-[#F3A61E] file:text-black hover:file:bg-[#d68f12] cursor-pointer"
                      />
                      {isUploadingQrCode && (
                        <p className="text-xs text-amber-400 font-bold animate-pulse">Uploading QR image...</p>
                      )}
                      <input
                        type="text"
                        value={paymentQrCodeUrl}
                        onChange={(e) => setPaymentQrCodeUrl(e.target.value)}
                        placeholder="Or paste QR image URL directly..."
                        className="w-full px-3.5 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                      />
                      {paymentQrCodeUrl && (
                        <button
                          type="button"
                          onClick={() => setPaymentQrCodeUrl("")}
                          className="text-xs text-red-400 font-bold hover:underline cursor-pointer"
                        >
                          Remove QR Image
                        </button>
                      )}
                    </div>

                    <div className="flex justify-center">
                      {paymentQrCodeUrl ? (
                        <div className="bg-white p-3 rounded-2xl border-2 border-[#52c47c]/50 shadow-lg">
                          <img
                            src={paymentQrCodeUrl}
                            alt="Uploaded Payment QR Code"
                            className="w-44 h-44 object-contain rounded-lg"
                          />
                        </div>
                      ) : (
                        <div className="w-44 h-44 rounded-2xl border border-dashed border-zinc-700 bg-zinc-900/40 flex items-center justify-center text-center p-4 text-xs text-zinc-500">
                          No QR Code uploaded yet
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* UPI & Account Details */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">
                      Official UPI ID (Optional)
                    </label>
                    <input
                      type="text"
                      value={paymentUpiId}
                      onChange={(e) => setPaymentUpiId(e.target.value)}
                      placeholder="e.g. kanhasarthifoundation@sbi"
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none font-mono"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">
                      Account / NGO Display Name
                    </label>
                    <input
                      type="text"
                      value={paymentAccountName}
                      onChange={(e) => setPaymentAccountName(e.target.value)}
                      placeholder="Kanha Sarthi Foundation"
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">
                    Donor Payment Instructions
                  </label>
                  <textarea
                    value={paymentInstructions}
                    onChange={(e) => setPaymentInstructions(e.target.value)}
                    className="w-full h-20 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none resize-none"
                  />
                </div>

                {/* Email Notification Config & Test */}
                <div className="p-5 rounded-2xl bg-zinc-950/70 border border-zinc-800 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-zinc-300 uppercase tracking-wider">
                      Admin Alert Email (Where Payment Notifications Arrive)
                    </label>
                    {smtpSenderEmailDisplay && (
                      <span className="text-[10px] font-mono text-zinc-400">
                        Sender: {smtpSenderEmailDisplay}
                      </span>
                    )}
                  </div>
                  <input
                    type="email"
                    value={paymentNotifyEmail}
                    onChange={(e) => setPaymentNotifyEmail(e.target.value)}
                    placeholder="e.g. kanhasarthifoundation223@gmail.com"
                    className="w-full px-4 py-2.5 bg-zinc-900 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                  />

                  {!emailServiceConfigured && (
                    <div className="p-3 rounded-xl bg-amber-500/10 border border-amber-500/20 text-[11px] text-amber-300 leading-relaxed">
                      <strong>Email Delivery Setup Note:</strong> Donors aur Admin ko automatic email bhejne ke liye Vercel Environment Variables (ya <code>.env.local</code>) me Gmail SMTP (<code>SMTP_USER</code>, <code>SMTP_PASS</code>) ya <code>RESEND_API_KEY</code> add karein.
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <input
                      type="email"
                      value={testEmailTarget}
                      onChange={(e) => setTestEmailTarget(e.target.value)}
                      placeholder="Enter email to send test message..."
                      className="flex-1 min-w-[200px] px-3.5 py-2 bg-zinc-900 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                    />
                    <button
                      type="button"
                      disabled={isSendingTestEmail}
                      onClick={async () => {
                        setIsSendingTestEmail(true);
                        try {
                          const res = await fetch('/api/payment-settings', {
                            method: 'POST',
                            headers: getAdminAuthHeaders(),
                            body: JSON.stringify({ action: 'test_email', to: testEmailTarget || paymentNotifyEmail }),
                          });
                          const data = await res.json();
                          triggerAlert(data.message || data.error || 'Test email check completed.');
                        } catch {
                          triggerAlert('Failed to send test email.');
                        } finally {
                          setIsSendingTestEmail(false);
                        }
                      }}
                      className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-xs font-bold rounded-xl border border-zinc-700 cursor-pointer disabled:opacity-50"
                    >
                      {isSendingTestEmail ? 'Sending...' : '📧 Send Test Email'}
                    </button>
                  </div>
                </div>

                <div className="flex justify-end pt-2">
                  <button
                    type="button"
                    disabled={isSavingPaymentSettings || isUploadingQrCode}
                    onClick={async () => {
                      setIsSavingPaymentSettings(true);
                      try {
                        const res = await fetch('/api/payment-settings', {
                          method: 'POST',
                          headers: getAdminAuthHeaders(),
                          body: JSON.stringify({
                            active_gateway: paymentSettingsGateway,
                            qr_code_url: paymentQrCodeUrl,
                            upi_id: paymentUpiId,
                            account_name: paymentAccountName,
                            payment_instructions: paymentInstructions,
                            notify_admin_email: paymentNotifyEmail,
                          }),
                        });
                        const result = await res.json();
                        if (result.success) {
                          triggerAlert('Payment & QR settings saved successfully!');
                        } else {
                          triggerAlert(result.error || 'Failed to save payment settings.');
                        }
                      } catch {
                        triggerAlert('Error saving payment settings.');
                      } finally {
                        setIsSavingPaymentSettings(false);
                      }
                    }}
                    className="px-6 py-3 bg-[#1E4D2B] hover:bg-[#15381E] text-white font-black text-xs uppercase tracking-wider rounded-xl shadow-lg transition-all cursor-pointer disabled:opacity-50 border border-emerald-500/30"
                  >
                    {isSavingPaymentSettings ? 'Saving Settings...' : '💾 Save Payment & QR Settings'}
                  </button>
                </div>
              </div>
            )}

            {activeTab === "WhatsAppCommunity" && (
              <div className="bg-[#101412] p-8 sm:p-10 rounded-[2.5rem] border border-zinc-800/80 shadow-lg text-left max-w-2xl mx-auto space-y-6">
                <div>
                  <h2 className="text-xl font-black text-white flex items-center gap-2">
                    <span>💬</span> WhatsApp Community Settings
                  </h2>
                  <p className="text-xs text-zinc-400 mt-1">
                    Manage the global invitation link for the WhatsApp Community. Setting this link displays the "Join Community" button in the website footer and homepage. Deleting or clearing it will hide the buttons.
                  </p>
                </div>

                <div className="space-y-4">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">
                      WhatsApp Community Invitation Link
                    </label>
                    <input
                      type="url"
                      value={whatsappCommunityLinkInput}
                      onChange={(e) => setWhatsappCommunityLinkInput(e.target.value)}
                      placeholder="e.g., https://chat.whatsapp.com/L1234567890abcdef"
                      className="w-full px-4 py-3.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                    />
                  </div>

                  <div className="flex gap-3 pt-2">
                    <button
                      type="button"
                      disabled={isSavingWhatsappLink}
                      onClick={async () => {
                        setIsSavingWhatsappLink(true);
                        try {
                          const existingItem = pageTexts.find((t: any) => t.key === "whatsapp_community_link");
                          const method = existingItem ? "PUT" : "POST";
                          const res = await fetch("/api/page-texts", {
                            method,
                            headers: { "Content-Type": "application/json" },
                            body: JSON.stringify({
                              key: "whatsapp_community_link",
                              title: "Global Settings - WhatsApp Community Invitation Link",
                              value: whatsappCommunityLinkInput
                            })
                          });
                          const result = await res.json();
                          if (result.success) {
                            triggerAlert("WhatsApp Community Link saved successfully!");
                            // Refresh page texts
                            const refRes = await fetch('/api/page-texts');
                            const refData = await refRes.json();
                            setPageTexts(Array.isArray(refData) ? refData : []);
                          } else {
                            triggerAlert("Failed to save link: " + (result.error || "Unknown error"));
                          }
                        } catch (err: any) {
                          triggerAlert("Error: " + err.message);
                        } finally {
                          setIsSavingWhatsappLink(false);
                        }
                      }}
                      className="px-6 py-3 bg-[#1E4D2B] hover:bg-[#15381E] text-white font-extrabold text-xs rounded-xl shadow-lg transition-colors cursor-pointer disabled:opacity-50 border border-emerald-800/40"
                    >
                      {isSavingWhatsappLink ? "Saving..." : "Save Link"}
                    </button>

                    <button
                      type="button"
                      disabled={isSavingWhatsappLink}
                      onClick={async () => {
                        if (!window.confirm("Are you sure you want to delete the WhatsApp Community Link? This will hide the Join Community buttons from the live website.")) return;
                        setIsSavingWhatsappLink(true);
                        try {
                          const res = await fetch("/api/page-texts?key=whatsapp_community_link", {
                            method: "DELETE"
                          });
                          const result = await res.json();
                          if (result.success) {
                            setWhatsappCommunityLinkInput("");
                            triggerAlert("WhatsApp Community Link deleted successfully!");
                            // Refresh page texts
                            const refRes = await fetch('/api/page-texts');
                            const refData = await refRes.json();
                            setPageTexts(Array.isArray(refData) ? refData : []);
                          } else {
                            triggerAlert("Failed to delete link: " + (result.error || "Unknown error"));
                          }
                        } catch (err: any) {
                          triggerAlert("Error: " + err.message);
                        } finally {
                          setIsSavingWhatsappLink(false);
                        }
                      }}
                      className="px-6 py-3 bg-red-650/10 hover:bg-red-650/20 border border-red-900/40 text-red-400 font-extrabold text-xs rounded-xl transition-colors cursor-pointer disabled:opacity-50"
                    >
                      Delete / Clear Link
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* Spotlight Campaigns Management Tab */}
            {activeTab === "SpotlightCampaign" && (
              <div className="space-y-6 text-left">
                {/* Header Action Row */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-zinc-900/40 p-6 rounded-2xl border border-zinc-800/80">
                  <div>
                    <h2 className="text-xl font-black text-white flex items-center gap-2">
                      <span>⭐</span> Spotlight Fundraising Campaigns
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      Manage multiple spotlight campaigns displayed above "Featured Causes" on the homepage. Active campaigns cycle dynamically in an interactive carousel slider.
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <span className="text-xs font-bold text-zinc-400 bg-zinc-950 px-3 py-1.5 rounded-xl border border-zinc-800">
                      Active: <strong className="text-emerald-400">{spotlightCampaigns.filter((c: any) => c.enabled !== false).length}</strong> / {spotlightCampaigns.length}
                    </span>
                    <button
                      type="button"
                      onClick={openAddCampaignModal}
                      className="px-5 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-md flex items-center gap-1.5 shrink-0"
                    >
                      <span>+</span> Add Spotlight Campaign
                    </button>
                  </div>
                </div>

                {/* Campaigns Listing Table */}
                <div className="overflow-x-auto bg-zinc-900/30 border border-zinc-800/50 rounded-2xl">
                  {spotlightCampaigns.length === 0 ? (
                    <div className="text-center py-16 space-y-3">
                      <p className="text-sm font-bold text-zinc-400">No spotlight campaigns found.</p>
                      <button
                        onClick={openAddCampaignModal}
                        className="px-4 py-2 bg-[#1E4D2B] text-white text-xs font-bold rounded-xl cursor-pointer"
                      >
                        Create First Campaign
                      </button>
                    </div>
                  ) : (
                    <table className="min-w-full divide-y divide-zinc-800 text-left">
                      <thead>
                        <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                          <th className="px-4 py-4 w-28">Rearrange</th>
                          <th className="px-6 py-4">Preview</th>
                          <th className="px-6 py-4">Campaign Title & Badge</th>
                          <th className="px-6 py-4">Fundraising Progress</th>
                          <th className="px-6 py-4">Live Status</th>
                          <th className="px-6 py-4 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-zinc-900">
                        {spotlightCampaigns.map((camp: any, index: number) => {
                          const target = Number(camp.target_amount) || 1;
                          const raised = Number(camp.raised_amount) || 0;
                          const percent = Math.min(Math.round((raised / target) * 100), 100);
                          const isActive = camp.enabled !== false;

                          return (
                            <tr key={camp.id || index} className="hover:bg-zinc-900/30 transition-colors">
                              {/* Reorder Arrows */}
                              <td className="px-4 py-4 whitespace-nowrap">
                                <div className="flex items-center gap-1.5 bg-zinc-950/60 border border-zinc-800/80 px-2 py-1 rounded-xl w-fit">
                                  <button
                                    type="button"
                                    disabled={index === 0}
                                    onClick={() => handleReorderCampaign('up', index)}
                                    title="Move Up"
                                    className="p-1 rounded-md bg-zinc-850 hover:bg-zinc-700 disabled:opacity-20 disabled:hover:bg-transparent text-zinc-300 hover:text-white transition-all text-[11px] font-black cursor-pointer disabled:cursor-not-allowed"
                                  >
                                    ▲
                                  </button>
                                  <span className="text-xs font-black text-[#F3A61E] min-w-[1.2rem] text-center">
                                    {index + 1}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={index === spotlightCampaigns.length - 1}
                                    onClick={() => handleReorderCampaign('down', index)}
                                    title="Move Down"
                                    className="p-1 rounded-md bg-zinc-850 hover:bg-zinc-700 disabled:opacity-20 disabled:hover:bg-transparent text-zinc-300 hover:text-white transition-all text-[11px] font-black cursor-pointer disabled:cursor-not-allowed"
                                  >
                                    ▼
                                  </button>
                                </div>
                              </td>

                              {/* Photo Thumbnail */}
                              <td className="px-6 py-4 whitespace-nowrap">
                                <div className="h-12 w-16 rounded-xl overflow-hidden border border-zinc-800 bg-zinc-950">
                                  <img src={camp.image} alt={camp.title} className="h-full w-full object-cover" />
                                </div>
                              </td>

                              {/* Title & Badge */}
                              <td className="px-6 py-4">
                                <span className="inline-block px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-wider bg-amber-500/15 border border-amber-500/30 text-amber-300 mb-1">
                                  {camp.badge || "Spotlight Campaign"}
                                </span>
                                <p className="text-sm font-bold text-white line-clamp-1 max-w-sm">{camp.title}</p>
                                <p className="text-xs text-zinc-400 line-clamp-1 max-w-sm mt-0.5">{camp.tagline}</p>
                              </td>

                              {/* Fundraising Progress */}
                              <td className="px-6 py-4 whitespace-nowrap">
                                <div className="space-y-1.5 min-w-[160px]">
                                  <div className="flex items-center justify-between text-xs font-bold">
                                    <span className="text-[#F3A61E]">₹{Number(raised).toLocaleString('en-IN')}</span>
                                    <span className="text-zinc-400">₹{Number(target).toLocaleString('en-IN')}</span>
                                  </div>
                                  <div className="w-full h-2 bg-zinc-800 rounded-full overflow-hidden">
                                    <div
                                      className="h-full bg-gradient-to-r from-amber-500 to-emerald-400 rounded-full"
                                      style={{ width: `${percent}%` }}
                                    />
                                  </div>
                                  <span className="text-[10px] font-bold text-emerald-400 block">{percent}% funded</span>
                                </div>
                              </td>

                              {/* Live Status Toggle */}
                              <td className="px-6 py-4 whitespace-nowrap">
                                <button
                                  type="button"
                                  onClick={() => handleToggleCampaignActive(camp)}
                                  className={`px-3 py-1 rounded-full text-xs font-black uppercase tracking-wider border cursor-pointer transition-all ${isActive
                                    ? "bg-emerald-950/60 border-emerald-500/40 text-emerald-300 hover:bg-emerald-900/60"
                                    : "bg-zinc-800 border-zinc-700 text-zinc-400 hover:text-white"
                                    }`}
                                >
                                  {isActive ? "Active on Home" : "Disabled"}
                                </button>
                              </td>

                              {/* Actions */}
                              <td className="px-6 py-4 text-right whitespace-nowrap">
                                <div className="flex justify-end gap-2">
                                  <button
                                    type="button"
                                    onClick={() => openEditCampaignModal(camp)}
                                    className="px-3 py-1 border border-zinc-700 rounded-lg text-xs text-zinc-300 hover:text-white cursor-pointer"
                                  >
                                    Edit
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleDeleteCampaign(camp.id)}
                                    className="px-3 py-1 bg-red-650/15 border border-red-900/40 rounded-lg text-xs text-red-400 hover:bg-red-650/25 cursor-pointer"
                                  >
                                    Delete
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  )}
                </div>
              </div>
            )}

            {/* Festival Popup Tab */}
            {activeTab === "FestivalPopup" && (
              <div className="bg-[#101412] p-8 sm:p-10 rounded-[2.5rem] border border-zinc-800/80 shadow-lg text-left max-w-4xl mx-auto space-y-8">
                <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-zinc-800/60">
                  <div>
                    <h2 className="text-xl font-black text-white flex items-center gap-2">
                      <span>🎉</span> Festival / Campaign Announcement Popup Modal
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      Configure the promotional popup window shown to visitors upon opening the website. Features a clear close cross button and "Donate Now" redirect.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={isFestivalSaving}
                    onClick={() => handleSaveFestivalPopup()}
                    className="px-6 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-md disabled:opacity-50 shrink-0"
                  >
                    {isFestivalSaving ? "Saving..." : "Save Popup Settings"}
                  </button>
                </div>

                {/* Status Toggle Card */}
                <div className="p-5 rounded-2xl bg-zinc-950/60 border border-zinc-800/80 flex items-center justify-between">
                  <div>
                    <span className="text-sm font-bold text-white block">Enable Popup on Website Load</span>
                    <span className="text-xs text-zinc-400">
                      When enabled, any visitor opening the website will see this announcement modal.
                    </span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={Boolean(festivalPopup?.enabled)}
                      onChange={(e) => setFestivalPopup({ ...festivalPopup, enabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-12 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                {/* Form Fields */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Popup Header / Title</label>
                    <input
                      type="text"
                      value={festivalPopup?.title || ""}
                      onChange={(e) => setFestivalPopup({ ...festivalPopup, title: e.target.value })}
                      placeholder="e.g., Spread Festive Smiles With Kanha Sarthi Foundation! 🪔"
                      className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Top Badge Label</label>
                    <input
                      type="text"
                      value={festivalPopup?.badge || ""}
                      onChange={(e) => setFestivalPopup({ ...festivalPopup, badge: e.target.value })}
                      placeholder="e.g., 🎉 Special Festival Appeal"
                      className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div className="md:col-span-2">
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Message Description / Subtitle</label>
                    <textarea
                      rows={3}
                      value={festivalPopup?.subtitle || ""}
                      onChange={(e) => setFestivalPopup({ ...festivalPopup, subtitle: e.target.value })}
                      placeholder="Write a festive greeting or appeal explaining what this drive aims to accomplish..."
                      className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Donate Button Text</label>
                    <input
                      type="text"
                      value={festivalPopup?.donate_text || ""}
                      onChange={(e) => setFestivalPopup({ ...festivalPopup, donate_text: e.target.value })}
                      placeholder="Donate Now & Share Joy"
                      className="w-full px-4 py-3 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Donate Button Redirect Link</label>
                    <select
                      value={festivalPopup?.donate_url || ""}
                      onChange={(e) => setFestivalPopup({ ...festivalPopup, donate_url: e.target.value })}
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E] mb-2 cursor-pointer"
                    >
                      <option value="">-- Choose Target Link or Particular Cause --</option>
                      <option value="/donate">💳 Direct Donation Form (/donate)</option>
                      <option value="/causes/6">📚 Study Kit: Sponsor Study Kit for Underprivileged Children (/causes/6)</option>
                      <option value="/causes/1">🍲 Food Packet: Sponsor a Food Packet for Underprivileged Children (/causes/1)</option>
                      <option value="/causes/3">🌸 Menstrual Kit: Sponsor Menstrual Hygiene Kit for Girls (/causes/3)</option>
                      <option value="/causes/2">🍛 Wholesome Thali for Underprivileged Children (/causes/2)</option>
                      <option value="/causes/4">🎂 Birthday Celebration with Slum Kids (/causes/4)</option>
                      <option value="/causes">🌟 All Causes (/causes)</option>
                    </select>
                    <input
                      type="text"
                      value={festivalPopup?.donate_url || ""}
                      onChange={(e) => setFestivalPopup({ ...festivalPopup, donate_url: e.target.value })}
                      placeholder="/donate (Donation Form)"
                      className="w-full px-4 py-2 bg-zinc-950/60 border border-zinc-800/80 rounded-lg text-xs text-zinc-300 focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  {/* Poster Banner Image Upload */}
                  <div className="md:col-span-2 border border-zinc-800/60 p-5 rounded-2xl bg-zinc-950/40 space-y-4">
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider">Festival Poster / Banner Image</label>
                    <div className="flex flex-col sm:flex-row items-center gap-4">
                      {festivalPopup?.image && (
                        <div className="h-24 w-36 rounded-xl bg-zinc-950 border border-zinc-800 overflow-hidden shrink-0">
                          <img
                            src={festivalPopup.image}
                            alt="Festival Poster Preview"
                            className="h-full w-full object-cover"
                          />
                        </div>
                      )}
                      <div className="flex-1 w-full space-y-2">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleFileUpload(e, (url) => setFestivalPopup({ ...festivalPopup, image: url }))}
                          className="block w-full text-xs text-zinc-400
                            file:mr-4 file:py-2 file:px-4
                            file:rounded-full file:border-0
                            file:text-xs file:font-black file:uppercase file:tracking-wider
                            file:bg-emerald-950 file:text-emerald-300
                            hover:file:bg-emerald-900 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={festivalPopup?.image || ""}
                          onChange={(e) => setFestivalPopup({ ...festivalPopup, image: e.target.value })}
                          placeholder="Or paste poster image URL"
                          className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-300 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                {/* Modal Mockup Preview */}
                <div className="border-t border-zinc-800/80 pt-6">
                  <span className="text-xs font-black uppercase tracking-wider text-zinc-400 block mb-4">Modal Preview (What visitors will see)</span>
                  <div className="relative p-5 max-w-xs mx-auto rounded-3xl bg-gradient-to-br from-zinc-950 via-zinc-900 to-[#0e2a14] border border-amber-500/40 text-center text-white shadow-2xl">
                    <span className="absolute top-3 right-3 h-6 w-6 rounded-full bg-black/60 flex items-center justify-center text-[10px] text-zinc-300 font-bold">✕</span>
                    <span className="text-[10px] font-black uppercase tracking-wider text-amber-300 bg-amber-500/20 px-2.5 py-0.5 rounded-full border border-amber-500/30 inline-block mb-2.5">
                      {festivalPopup?.badge || "🎉 Special Festival Appeal"}
                    </span>
                    {festivalPopup?.image && (
                      <div className="mx-auto max-h-52 w-auto rounded-xl overflow-hidden mb-3 border border-amber-500/20 bg-black/40 p-1 flex items-center justify-center">
                        <img src={festivalPopup.image} alt="preview" className="max-h-48 w-auto max-w-full object-contain" />
                      </div>
                    )}
                    <h4 className="text-sm font-black text-white mb-1.5 px-1">{festivalPopup?.title || "Festival Announcement"}</h4>
                    <p className="text-[11px] text-zinc-300 mb-3.5 line-clamp-3 px-1">{festivalPopup?.subtitle || "Message..."}</p>
                    <div className="flex gap-2 justify-center">
                      <span className="flex-1 px-3 py-2 bg-[#F3A61E] text-black font-black text-[11px] uppercase tracking-wider rounded-lg shadow-md truncate">
                        {festivalPopup?.donate_text || "Donate Now"}
                      </span>
                      <span className="px-3 py-2 bg-zinc-800 text-zinc-400 text-[11px] font-bold rounded-lg shrink-0">
                        Close
                      </span>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end pt-4">
                  <button
                    type="button"
                    disabled={isFestivalSaving}
                    onClick={() => handleSaveFestivalPopup()}
                    className="px-8 py-3 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer border border-emerald-800/40 shadow-lg disabled:opacity-50"
                  >
                    {isFestivalSaving ? "Saving..." : "Save Festival Popup"}
                  </button>
                </div>
              </div>
            )}

            {/* Donate Monthly Configuration Tab */}
            {activeTab === "DonateMonthly" && (() => {
              const currentCat = monthlyConfigs.find((c: any) => c.id === activeMonthlyId) || monthlyConfigs[0] || {
                id: "education",
                name: "Education",
                tabLabel: "Education",
                title: "Educate, Empower, Transform.",
                tagline: "Provide school uniforms, textbooks, digital learning, and tuition to underprivileged children.",
                image: "https://images.unsplash.com/photo-1509062522246-3755977927d7?w=1000&auto=format&fit=crop&q=80",
                defaultMonthly: 200,
                impactNotes: {
                  200: "₹200 / month sponsors notebook sets, pens, and study stationery for an underprivileged child.",
                  500: "₹500 / month funds school kit, textbooks, uniform and educational support for 1 child.",
                  1000: "₹1,000 / month sponsors full schooling and remedial evening coaching for 2 children.",
                  5000: "₹5,000 / month supports complete digital classroom access and fees for 10 children.",
                  default: "Every monthly rupee provides quality education and a brighter tomorrow for underprivileged children."
                }
              };

              const updateField = (field: string, val: any) => {
                const updated = { ...currentCat, [field]: val };
                setMonthlyConfigs(prev => {
                  const idx = prev.findIndex((c: any) => c.id === currentCat.id);
                  if (idx !== -1) {
                    const next = [...prev];
                    next[idx] = updated;
                    return next;
                  }
                  return [...prev, updated];
                });
              };

              const updateImpactNote = (key: string, val: string) => {
                const notes = { ...(currentCat.impactNotes || {}), [key]: val };
                updateField('impactNotes', notes);
              };

              return (
                <div className="space-y-6 text-left">
                  {/* Header Box */}
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-zinc-900/40 p-6 rounded-2xl border border-zinc-800/80">
                    <div>
                      <h2 className="text-xl font-black text-white flex items-center gap-2">
                        <span>💳</span> Donate Monthly Subscriptions Configuration
                      </h2>
                      <p className="text-xs text-zinc-400 mt-1">
                        Edit categories, default monthly amounts (e.g. ₹200 for Education, ₹500 for Healthcare/Food), banner images, titles, and impact descriptions shown on /donate-monthly.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={isMonthlySaving}
                      onClick={() => handleSaveMonthlyCategory(currentCat)}
                      className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-md disabled:opacity-50 border border-emerald-700/40 shrink-0"
                    >
                      {isMonthlySaving ? "Saving..." : "Save Category Settings 💾"}
                    </button>
                  </div>

                  {/* Category Selector Tabs */}
                  <div className="flex gap-2 p-1.5 bg-zinc-900/60 rounded-2xl border border-zinc-800/80 overflow-x-auto">
                    {[
                      { id: "education", label: "Education (Default: ₹200)" },
                      { id: "healthcare", label: "Healthcare (Default: ₹500)" },
                      { id: "food", label: "Food & Nutrition (Default: ₹500)" }
                    ].map(cat => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setActiveMonthlyId(cat.id)}
                        className={`px-5 py-2.5 rounded-xl text-xs font-black transition-all cursor-pointer whitespace-nowrap ${activeMonthlyId === cat.id
                          ? "bg-[#F3A61E] text-black shadow-md"
                          : "bg-zinc-850/60 text-zinc-400 hover:text-white"
                          }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  {/* Form Grid */}
                  <div className="grid gap-6 md:grid-cols-2 bg-zinc-900/30 p-6 rounded-2xl border border-zinc-800/80">
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Category Display Name</label>
                      <input
                        type="text"
                        value={currentCat.name || ""}
                        onChange={(e) => updateField("name", e.target.value)}
                        className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Tab Short Label</label>
                      <input
                        type="text"
                        value={currentCat.tabLabel || ""}
                        onChange={(e) => updateField("tabLabel", e.target.value)}
                        className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Category Hero Title</label>
                      <input
                        type="text"
                        value={currentCat.title || ""}
                        onChange={(e) => updateField("title", e.target.value)}
                        className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                      />
                    </div>

                    <div className="md:col-span-2">
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Tagline / Mission Summary</label>
                      <textarea
                        rows={2}
                        value={currentCat.tagline || ""}
                        onChange={(e) => updateField("tagline", e.target.value)}
                        className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Default Monthly Amount (₹)</label>
                      <input
                        type="number"
                        min="100"
                        value={currentCat.defaultMonthly || 200}
                        onChange={(e) => updateField("defaultMonthly", parseInt(e.target.value, 10) || 100)}
                        className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white font-bold focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                      />
                      <span className="text-[10px] text-zinc-400 mt-1 block">Recommended: ₹200 for Education, ₹500 for Healthcare/Food</span>
                    </div>

                    {/* Banner Image URL & File Upload */}
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Category Banner Image</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={currentCat.image || ""}
                          onChange={(e) => updateField("image", e.target.value)}
                          placeholder="Image URL"
                          className="flex-1 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-zinc-200 focus:outline-none"
                        />
                        <input
                          type="file"
                          id={`monthly-img-upload-${currentCat.id}`}
                          accept="image/*"
                          onChange={(e) => handleFileUpload(e, (url) => updateField("image", url))}
                          className="hidden"
                        />
                        <button
                          type="button"
                          onClick={() => document.getElementById(`monthly-img-upload-${currentCat.id}`)?.click()}
                          className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-xs font-bold rounded-xl text-zinc-200 cursor-pointer shrink-0"
                        >
                          Upload
                        </button>
                      </div>
                    </div>

                    {/* Impact Notes Editor */}
                    <div className="md:col-span-2 border-t border-zinc-800/80 pt-5 space-y-4">
                      <h4 className="text-xs font-black uppercase tracking-wider text-emerald-400">
                        Impact Notes by Donation Amount:
                      </h4>

                      <div className="grid gap-3 sm:grid-cols-2">
                        <div>
                          <label className="block text-[11px] font-bold text-zinc-400 mb-1">
                            Impact for ₹{currentCat.defaultMonthly || 200} (Default):
                          </label>
                          <input
                            type="text"
                            value={currentCat.impactNotes?.[currentCat.defaultMonthly] || ""}
                            onChange={(e) => updateImpactNote(String(currentCat.defaultMonthly), e.target.value)}
                            className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-zinc-400 mb-1">Impact for ₹500:</label>
                          <input
                            type="text"
                            value={currentCat.impactNotes?.["500"] || ""}
                            onChange={(e) => updateImpactNote("500", e.target.value)}
                            className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-zinc-400 mb-1">Impact for ₹1,000:</label>
                          <input
                            type="text"
                            value={currentCat.impactNotes?.["1000"] || ""}
                            onChange={(e) => updateImpactNote("1000", e.target.value)}
                            className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white"
                          />
                        </div>

                        <div>
                          <label className="block text-[11px] font-bold text-zinc-400 mb-1">Impact for ₹5,000:</label>
                          <input
                            type="text"
                            value={currentCat.impactNotes?.["5000"] || ""}
                            onChange={(e) => updateImpactNote("5000", e.target.value)}
                            className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white"
                          />
                        </div>

                        <div className="sm:col-span-2">
                          <label className="block text-[11px] font-bold text-zinc-400 mb-1">Default / Fallback Impact Note:</label>
                          <input
                            type="text"
                            value={currentCat.impactNotes?.default || ""}
                            onChange={(e) => updateImpactNote("default", e.target.value)}
                            className="w-full px-3 py-2 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-white"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Preview Card */}
                    <div className="md:col-span-2 border-t border-zinc-800/80 pt-5">
                      <span className="text-xs font-black uppercase tracking-wider text-zinc-400 block mb-3">Live Card Preview</span>
                      <div className="relative rounded-2xl overflow-hidden border border-zinc-800 bg-zinc-950 max-w-md mx-auto shadow-xl">
                        <div className="relative h-44 w-full">
                          <img src={currentCat.image} alt={currentCat.name} className="h-full w-full object-cover" />
                          <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/40 to-transparent" />
                          <div className="absolute bottom-3 left-4 right-4">
                            <span className="text-[10px] font-black uppercase tracking-wider bg-emerald-600 text-white px-2 py-0.5 rounded-full inline-block mb-1">
                              {currentCat.tabLabel}
                            </span>
                            <h4 className="text-sm font-black text-white">{currentCat.title}</h4>
                            <p className="text-[11px] text-zinc-300 line-clamp-1">{currentCat.tagline}</p>
                          </div>
                        </div>
                        <div className="p-4 flex items-center justify-between border-t border-zinc-800">
                          <div>
                            <span className="text-[10px] text-zinc-400 block">Default Monthly</span>
                            <span className="text-sm font-black text-[#F3A61E]">₹{currentCat.defaultMonthly}/mo</span>
                          </div>
                          <span className="px-3 py-1.5 bg-[#1E4D2B] text-white text-xs font-bold rounded-lg">
                            Active Category
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="flex justify-end">
                    <button
                      type="button"
                      disabled={isMonthlySaving}
                      onClick={() => handleSaveMonthlyCategory(currentCat)}
                      className="px-8 py-3 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-lg disabled:opacity-50 border border-emerald-700/40"
                    >
                      {isMonthlySaving ? "Saving..." : "Save Category Settings 💾"}
                    </button>
                  </div>
                </div>
              );
            })()}

            {/* Dedicated Monthly Donors & Dates Tracker Tab */}
            {activeTab === "MonthlySubscriptions" && (() => {
              const approvedVols = volApps.filter((v: any) => v.status === "Approved");
              const dueTodayCount = monthlySchedules.filter((s: any) => s.is_due_today).length;
              const dueNext7Count = monthlySchedules.filter((s: any) => s.days_until_due >= 0 && s.days_until_due <= 7).length;
              const assignedCount = monthlySchedules.filter((s: any) => Boolean(s.assigned_volunteer_id)).length;

              const filteredSchedules = monthlySchedules.filter((s: any) => {
                if (monthlyFilterMode === "DUE_TODAY" && !s.is_due_today) return false;
                if (monthlyFilterMode === "NEXT_7" && (s.days_until_due < 0 || s.days_until_due > 7)) return false;
                if (monthlyFilterDay !== "ALL" && String(s.renewal_day) !== monthlyFilterDay) return false;
                if (monthlySearch.trim()) {
                  const q = monthlySearch.trim().toLowerCase();
                  const hay = `${s.donor_name || ""} ${s.donor_email || ""} ${s.donor_phone || ""} ${s.cause || ""} ${s.assigned_volunteer_name || ""}`.toLowerCase();
                  if (!hay.includes(q)) return false;
                }
                return true;
              });

              const handleAssignVolunteerToSchedule = async (sched: any) => {
                const chosenVolId = assigningVolMap[sched.id] !== undefined
                  ? assigningVolMap[sched.id]
                  : (sched.assigned_volunteer_id ? String(sched.assigned_volunteer_id) : "");
                const matchedVol = approvedVols.find((v: any) => String(v.id) === String(chosenVolId));
                setSavingMonthlyActionId(sched.id);
                try {
                  const res = await fetch('/api/monthly-schedules', {
                    method: 'POST',
                    headers: getAdminAuthHeaders(),
                    credentials: 'include',
                    body: JSON.stringify({
                      action: 'assign_volunteer',
                      id: sched.id,
                      donation_id: sched.donation_id,
                      donor_name: sched.donor_name,
                      donor_email: sched.donor_email,
                      donor_phone: sched.donor_phone,
                      amount: sched.amount,
                      cause: sched.cause,
                      start_date: sched.start_date,
                      renewal_day: sched.renewal_day,
                      volunteer_id: matchedVol ? matchedVol.id : null,
                      volunteer_name: matchedVol ? matchedVol.name : "",
                      volunteer_email: matchedVol ? matchedVol.email : "",
                    }),
                  });
                  const data = await res.json();
                  if (res.ok && data.success) {
                    triggerAlert(
                      matchedVol
                        ? `✅ Assigned ${matchedVol.name} to WhatsApp-notify ${sched.donor_name} on every ${sched.renewal_day_label}!`
                        : `Unassigned volunteer from ${sched.donor_name}'s monthly reminder.`
                    );
                    await fetchData();
                  } else {
                    triggerAlert(data.error || "Failed to assign volunteer.");
                  }
                } catch {
                  triggerAlert("Error assigning volunteer to monthly schedule.");
                } finally {
                  setSavingMonthlyActionId(null);
                }
              };

              const handleUpdateScheduleDate = async (sched: any) => {
                const newDate = editingScheduleDateMap[sched.id] || sched.start_date;
                if (!/^\d{4}-\d{2}-\d{2}$/.test(newDate)) {
                  triggerAlert("Select a valid YYYY-MM-DD date.");
                  return;
                }
                setSavingMonthlyActionId(`date-${sched.id}`);
                try {
                  const res = await fetch('/api/monthly-schedules', {
                    method: 'POST',
                    headers: getAdminAuthHeaders(),
                    credentials: 'include',
                    body: JSON.stringify({
                      action: 'update_date',
                      id: sched.id,
                      donation_id: sched.donation_id,
                      donor_name: sched.donor_name,
                      donor_email: sched.donor_email,
                      donor_phone: sched.donor_phone,
                      amount: sched.amount,
                      cause: sched.cause,
                      start_date: newDate,
                    }),
                  });
                  const data = await res.json();
                  if (res.ok && data.success) {
                    triggerAlert(`📅 Updated ${sched.donor_name}'s monthly date to ${newDate}.`);
                    await fetchData();
                  } else {
                    triggerAlert(data.error || "Failed to update monthly date.");
                  }
                } catch {
                  triggerAlert("Error updating monthly date.");
                } finally {
                  setSavingMonthlyActionId(null);
                }
              };

              const handleMarkScheduleNotified = async (sched: any) => {
                setSavingMonthlyActionId(`notify-${sched.id}`);
                try {
                  const res = await fetch('/api/monthly-schedules', {
                    method: 'POST',
                    headers: getAdminAuthHeaders(),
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
                  const data = await res.json();
                  if (res.ok && data.success) {
                    triggerAlert(`📲 Marked ${sched.donor_name} as WhatsApp notified today!`);
                    await fetchData();
                  } else {
                    triggerAlert(data.error || "Failed to mark notified.");
                  }
                } catch {
                  triggerAlert("Error marking WhatsApp notification.");
                } finally {
                  setSavingMonthlyActionId(null);
                }
              };

              return (
                <div className="space-y-6 text-left">
                  <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-zinc-900/40 p-6 rounded-2xl border border-zinc-800/80">
                    <div>
                      <h2 className="text-xl font-black text-white flex items-center gap-2">
                        <span>🔁</span> Monthly Donation Dates, WhatsApp Reminders &amp; Volunteer Assignment
                      </h2>
                      <p className="text-xs text-zinc-400 mt-1">
                        Track each donor&apos;s selected monthly start/renewal date, send direct WhatsApp reminders, or assign a volunteer to get notified on that exact date.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={monthlySchedulesLoading}
                      onClick={() => fetchData()}
                      className="px-4 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase rounded-xl cursor-pointer shrink-0"
                    >
                      {monthlySchedulesLoading ? "Refreshing..." : "🔄 Refresh Tracker"}
                    </button>
                  </div>

                  {/* Summary Metrics */}
                  <div className="grid gap-4 sm:grid-cols-4">
                    <div className="p-4 bg-zinc-900/60 border border-zinc-800 rounded-2xl">
                      <span className="text-[10px] font-black uppercase text-zinc-400 block">Total Subscribers</span>
                      <span className="text-2xl font-black text-white mt-1 block">{monthlySchedules.length}</span>
                    </div>
                    <div className="p-4 bg-emerald-950/35 border border-emerald-500/35 rounded-2xl">
                      <span className="text-[10px] font-black uppercase text-emerald-300 block">🔔 Due Today</span>
                      <span className="text-2xl font-black text-[#52c47c] mt-1 block">{dueTodayCount}</span>
                    </div>
                    <div className="p-4 bg-amber-950/30 border border-amber-500/30 rounded-2xl">
                      <span className="text-[10px] font-black uppercase text-amber-300 block">⏳ Next 7 Days</span>
                      <span className="text-2xl font-black text-[#F3A61E] mt-1 block">{dueNext7Count}</span>
                    </div>
                    <div className="p-4 bg-blue-950/30 border border-blue-500/30 rounded-2xl">
                      <span className="text-[10px] font-black uppercase text-blue-300 block">👤 Volunteer Assigned</span>
                      <span className="text-2xl font-black text-blue-300 mt-1 block">{assignedCount}</span>
                    </div>
                  </div>

                  {/* Filters Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-3 bg-zinc-900/40 p-4 rounded-2xl border border-zinc-800">
                    <div className="flex flex-wrap items-center gap-2">
                      {([
                        { id: "ALL", label: `All (${monthlySchedules.length})` },
                        { id: "DUE_TODAY", label: `🔔 Due Today (${dueTodayCount})` },
                        { id: "NEXT_7", label: `⏳ Next 7 Days (${dueNext7Count})` },
                      ] as const).map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => setMonthlyFilterMode(f.id)}
                          className={`px-3 py-1.5 rounded-xl text-xs font-black border cursor-pointer ${
                            monthlyFilterMode === f.id
                              ? "bg-[#1E4D2B] text-white border-[#52c47c]"
                              : "bg-zinc-950 text-zinc-400 border-zinc-800"
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                      <select
                        value={monthlyFilterDay}
                        onChange={(e) => setMonthlyFilterDay(e.target.value)}
                        className="px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white cursor-pointer"
                      >
                        <option value="ALL">Every Day (1st – 31st)</option>
                        {Array.from({ length: 31 }, (_, i) => String(i + 1)).map((d) => (
                          <option key={d} value={d}>Day {d} of Month</option>
                        ))}
                      </select>
                    </div>

                    <input
                      type="text"
                      value={monthlySearch}
                      onChange={(e) => setMonthlySearch(e.target.value)}
                      placeholder="🔍 Search donor, email, phone, volunteer..."
                      className="px-3.5 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white w-64"
                    />
                  </div>

                  {filteredSchedules.length === 0 ? (
                    <div className="p-10 text-center border border-dashed border-zinc-800 rounded-2xl text-xs text-zinc-400">
                      No monthly donation subscriptions match your filter yet.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {filteredSchedules.map((sched: any) => {
                        const selectedVolId =
                          assigningVolMap[sched.id] !== undefined
                            ? assigningVolMap[sched.id]
                            : (sched.assigned_volunteer_id ? String(sched.assigned_volunteer_id) : "");
                        const editDateVal = editingScheduleDateMap[sched.id] ?? sched.start_date;

                        return (
                          <div
                            key={sched.id}
                            className={`p-5 rounded-2xl border flex flex-col xl:flex-row xl:items-center justify-between gap-4 ${
                              sched.is_due_today
                                ? "bg-emerald-950/25 border-emerald-500/45"
                                : "bg-zinc-900/45 border-zinc-800"
                            }`}
                          >
                            <div className="space-y-1.5 min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-black text-white">{sched.donor_name}</span>
                                <span className="px-2 py-0.5 rounded bg-[#F3A61E]/20 text-[#F3A61E] text-[10px] font-black">
                                  {sched.amount}/mo
                                </span>
                                <span className="px-2 py-0.5 rounded bg-blue-500/15 text-blue-300 text-[10px] font-black">
                                  Every {sched.renewal_day_label}
                                </span>
                                {sched.is_due_today ? (
                                  <span className="px-2 py-0.5 rounded bg-emerald-500 text-black text-[10px] font-black animate-pulse">
                                    🔔 DUE TODAY
                                  </span>
                                ) : (
                                  <span className="px-2 py-0.5 rounded bg-zinc-800 text-zinc-300 text-[10px] font-bold">
                                    Next: {sched.next_due_date} ({sched.days_until_due}d)
                                  </span>
                                )}
                                {sched.notified_today && (
                                  <span className="px-2 py-0.5 rounded bg-emerald-950/70 text-[#52c47c] border border-emerald-500/40 text-[10px] font-black">
                                    ✓ Notified Today
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-zinc-400">
                                {sched.cause} • {sched.donor_email || "No email"} • 📞 {sched.donor_phone || "No phone"}
                              </p>
                              <div className="flex flex-wrap items-center gap-2 pt-1">
                                <span className="text-[10px] font-bold text-zinc-400">Selected Start Date:</span>
                                <input
                                  type="date"
                                  value={editDateVal}
                                  onChange={(e) =>
                                    setEditingScheduleDateMap((prev) => ({ ...prev, [sched.id]: e.target.value }))
                                  }
                                  style={{ colorScheme: "dark" }}
                                  className="px-2.5 py-1 bg-zinc-950 border border-zinc-800 rounded-lg text-[11px] text-white [color-scheme:dark]"
                                />
                                {editDateVal !== sched.start_date && (
                                  <button
                                    type="button"
                                    disabled={savingMonthlyActionId === `date-${sched.id}`}
                                    onClick={() => handleUpdateScheduleDate(sched)}
                                    className="px-2.5 py-1 rounded-lg bg-[#F3A61E] text-black text-[10px] font-black cursor-pointer"
                                  >
                                    {savingMonthlyActionId === `date-${sched.id}` ? "..." : "Save Date"}
                                  </button>
                                )}
                                {sched.assigned_volunteer_name && (
                                  <span className="text-[10px] text-emerald-300 font-bold">
                                    👤 Assigned: {sched.assigned_volunteer_name}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex flex-col sm:flex-row flex-wrap items-stretch sm:items-center gap-2 shrink-0">
                              {/* Assign Volunteer Selector */}
                              <div className="flex items-center gap-1.5">
                                <select
                                  value={selectedVolId}
                                  onChange={(e) =>
                                    setAssigningVolMap((prev) => ({ ...prev, [sched.id]: e.target.value }))
                                  }
                                  className="px-2.5 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-[11px] text-white min-w-[170px]"
                                >
                                  <option value="">-- Assign Volunteer --</option>
                                  {approvedVols.map((v: any) => (
                                    <option key={v.id} value={String(v.id)}>
                                      {v.name} ({v.ngo_role || "Volunteer"})
                                    </option>
                                  ))}
                                </select>
                                <button
                                  type="button"
                                  disabled={savingMonthlyActionId === sched.id}
                                  onClick={() => handleAssignVolunteerToSchedule(sched)}
                                  className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-[11px] font-black cursor-pointer whitespace-nowrap"
                                >
                                  {savingMonthlyActionId === sched.id ? "..." : "Assign Task"}
                                </button>
                              </div>

                              {/* Direct WhatsApp Notify + Mark Notified */}
                              <div className="flex items-center gap-1.5">
                                <a
                                  href={sched.waLink}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => handleMarkScheduleNotified(sched)}
                                  className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-black shadow flex items-center gap-1 whitespace-nowrap"
                                >
                                  <span>📲 Send WhatsApp</span>
                                </a>
                                {!sched.notified_today && (
                                  <button
                                    type="button"
                                    disabled={savingMonthlyActionId === `notify-${sched.id}`}
                                    onClick={() => handleMarkScheduleNotified(sched)}
                                    className="px-3 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 text-[11px] font-bold cursor-pointer whitespace-nowrap"
                                  >
                                    ✓ Mark Notified
                                  </button>
                                )}
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Reminders Tab (Birthdays & Monthly Renewals) */}
            {activeTab === "Reminders" && (
              <div className="space-y-8 text-left">
                {/* Header Row */}
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 bg-zinc-900/40 p-6 rounded-2xl border border-zinc-800/80">
                  <div>
                    <h2 className="text-xl font-black text-white flex items-center gap-2">
                      <span>🎂</span> Birthdays & Recurring Monthly Donation Reminders
                    </h2>
                    <p className="text-xs text-zinc-400 mt-1">
                      Monitor user and volunteer birthdays today, and donors whose recurring monthly donations are scheduled for renewal today ({new Date().getDate()}th).
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={remindersLoading}
                    onClick={() => fetchData()}
                    className="px-5 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-md disabled:opacity-50 shrink-0"
                  >
                    {remindersLoading ? "Checking..." : "🔄 Refresh Reminders"}
                  </button>
                </div>

                {/* Summary Metrics */}
                <div className="grid gap-4 sm:grid-cols-3">
                  <div className="p-5 bg-gradient-to-br from-amber-950/40 to-zinc-900/80 border border-amber-500/30 rounded-2xl">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-amber-300">Birthdays Today</span>
                      <span className="text-2xl">🎂</span>
                    </div>
                    <p className="text-3xl font-black text-white mt-2">{birthdaysList.length}</p>
                    <p className="text-[11px] text-zinc-400 mt-1">Users & volunteers celebrating today</p>
                  </div>

                  <div className="p-5 bg-gradient-to-br from-emerald-950/40 to-zinc-900/80 border border-emerald-500/30 rounded-2xl">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-emerald-300">Monthly Renewals Due</span>
                      <span className="text-2xl">🔁</span>
                    </div>
                    <p className="text-3xl font-black text-white mt-2">{monthlyDonorsDueList.length}</p>
                    <p className="text-[11px] text-zinc-400 mt-1">Recurring donors due on {new Date().getDate()}th</p>
                  </div>

                  <div className="p-5 bg-zinc-900/60 border border-zinc-800 rounded-2xl">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-black uppercase tracking-wider text-zinc-300">System Date</span>
                      <span className="text-2xl">📅</span>
                    </div>
                    <p className="text-xl font-black text-white mt-2">
                      {new Date().toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </p>
                    <p className="text-[11px] text-emerald-400 mt-1">Automated daily check active</p>
                  </div>
                </div>

                {/* Sub-Section 1: Birthdays Today */}
                <div className="space-y-4 border border-zinc-800/80 p-6 rounded-2xl bg-zinc-900/30">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                      <span>🎉</span> Birthdays Celebrated Today ({birthdaysList.length})
                    </h3>
                  </div>

                  {birthdaysList.length === 0 ? (
                    <div className="text-center py-8 border border-dashed border-zinc-800 rounded-xl">
                      <span className="text-3xl block mb-2">🎂</span>
                      <p className="text-xs text-zinc-400 font-bold">No user or volunteer birthdays recorded for today.</p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">When members have their date of birth on this calendar day, they appear here with quick WhatsApp wishing.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-zinc-800 text-left">
                        <thead>
                          <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                            <th className="px-4 py-3">Member</th>
                            <th className="px-4 py-3">Role</th>
                            <th className="px-4 py-3">Phone</th>
                            <th className="px-4 py-3">Email</th>
                            <th className="px-4 py-3 text-right">WhatsApp Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-900">
                          {birthdaysList.map((b: any, idx: number) => (
                            <tr key={idx} className="hover:bg-zinc-900/40">
                              <td className="px-4 py-3 font-bold text-white text-xs flex items-center gap-2">
                                <span>🎂</span> {b.name}
                              </td>
                              <td className="px-4 py-3">
                                <span className={`px-2 py-0.5 rounded text-[10px] font-black ${b.type === 'Volunteer' ? 'bg-blue-950 text-blue-300' : 'bg-emerald-950 text-emerald-300'
                                  }`}>
                                  {b.type}
                                </span>
                              </td>
                              <td className="px-4 py-3 text-xs text-zinc-300">{b.phone || 'N/A'}</td>
                              <td className="px-4 py-3 text-xs text-zinc-400">{b.email || 'N/A'}</td>
                              <td className="px-4 py-3 text-right">
                                {b.whatsapp?.waLink ? (
                                  <a
                                    href={b.whatsapp.waLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-sm transition-all"
                                  >
                                    <span>📲 Wish on WhatsApp</span>
                                  </a>
                                ) : (
                                  <span className="text-xs text-zinc-500">No phone</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>

                {/* Sub-Section 2: Monthly Support Renewals Due Today */}
                <div className="space-y-4 border border-zinc-800/80 p-6 rounded-2xl bg-zinc-900/30">
                  <div className="flex items-center justify-between">
                    <h3 className="text-base font-black text-white flex items-center gap-2">
                      <span>🌸</span> Recurring Monthly Donations Due Today ({monthlyDonorsDueList.length})
                    </h3>
                  </div>

                  {monthlyDonorsDueList.length === 0 ? (
                    <div className="text-center py-8 border border-dashed border-zinc-800 rounded-xl">
                      <span className="text-3xl block mb-2">🔁</span>
                      <p className="text-xs text-zinc-400 font-bold">No recurring monthly donations due for renewal today ({new Date().getDate()}th).</p>
                      <p className="text-[11px] text-zinc-500 mt-0.5">Recurring donors whose subscription falls on this day of the month will be listed here with instant WhatsApp reminder links.</p>
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="min-w-full divide-y divide-zinc-800 text-left">
                        <thead>
                          <tr className="bg-zinc-900/60 text-zinc-400 text-xs font-black uppercase tracking-wider">
                            <th className="px-4 py-3">Donor Name</th>
                            <th className="px-4 py-3">Amount</th>
                            <th className="px-4 py-3">Cause / Category</th>
                            <th className="px-4 py-3">Phone</th>
                            <th className="px-4 py-3 text-right">WhatsApp Reminder</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-zinc-900">
                          {monthlyDonorsDueList.map((donor: any, idx: number) => (
                            <tr key={idx} className="hover:bg-zinc-900/40">
                              <td className="px-4 py-3 font-bold text-white text-xs">
                                {donor.name}
                              </td>
                              <td className="px-4 py-3 text-xs font-black text-[#F3A61E]">
                                {donor.amount}
                              </td>
                              <td className="px-4 py-3 text-xs text-zinc-300">
                                {donor.cause}
                              </td>
                              <td className="px-4 py-3 text-xs text-zinc-400">
                                {donor.phone || 'N/A'}
                              </td>
                              <td className="px-4 py-3 text-right">
                                {donor.waLink ? (
                                  <a
                                    href={donor.waLink}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-sm transition-all"
                                  >
                                    <span>📲 Send WhatsApp Reminder</span>
                                  </a>
                                ) : (
                                  <span className="text-xs text-zinc-500">No phone</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              </div>
            )}

          </div>
        )}

      </div>

      {/* Spotlight Campaign Add / Edit Modal Overlay */}
      <AnimatePresence>
        {isCampaignModalOpen && editingCampaign && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
            <div className="fixed inset-0" onClick={() => setIsCampaignModalOpen(false)} />
            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="relative w-full max-w-2xl max-h-[90vh] overflow-y-auto bg-zinc-900 border border-zinc-800 p-8 rounded-3xl shadow-2xl z-10 text-left space-y-6"
            >
              <div className="flex justify-between items-center pb-4 border-b border-zinc-800">
                <h3 className="text-xl font-black text-white">
                  {spotlightCampaigns.some((c: any) => String(c.id) === String(editingCampaign.id)) ? "Edit Spotlight Campaign" : "Add New Spotlight Campaign"}
                </h3>
                <button
                  type="button"
                  onClick={() => setIsCampaignModalOpen(false)}
                  className="text-zinc-400 hover:text-white p-1"
                >
                  ✕
                </button>
              </div>

              <form onSubmit={handleSaveCampaignModal} className="space-y-5">
                <div className="flex items-center justify-between p-4 bg-zinc-950/70 border border-zinc-800/80 rounded-xl">
                  <div>
                    <span className="text-xs font-bold text-white block">Active on Homepage</span>
                    <span className="text-[11px] text-zinc-400">Feature this campaign in the live homepage slider</span>
                  </div>
                  <label className="relative inline-flex items-center cursor-pointer">
                    <input
                      type="checkbox"
                      checked={editingCampaign.enabled !== false}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, enabled: e.target.checked })}
                      className="sr-only peer"
                    />
                    <div className="w-11 h-6 bg-zinc-800 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-5 after:w-5 after:transition-all peer-checked:bg-emerald-600"></div>
                  </label>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Campaign Title</label>
                    <input
                      type="text"
                      required
                      value={editingCampaign.title || ""}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, title: e.target.value })}
                      placeholder="e.g. Mission Shiksha: Educate 500 Underprivileged Children"
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Badge / Header Label</label>
                    <input
                      type="text"
                      value={editingCampaign.badge || ""}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, badge: e.target.value })}
                      placeholder="e.g. 🌟 Spotlight Fundraising Campaign"
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Redirect To Particular Cause Page</label>
                    <select
                      value={editingCampaign.donate_url || ""}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, donate_url: e.target.value })}
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E] mb-2 cursor-pointer"
                    >
                      <option value="">-- Choose Particular Cause Page --</option>
                      <option value="/causes/6">📚 Study Kit: Sponsor Study Kit for Underprivileged Children (/causes/6)</option>
                      <option value="/causes/1">🍲 Food Packet: Sponsor a Food Packet for Underprivileged Children (/causes/1)</option>
                      <option value="/causes/3">🌸 Menstrual Kit: Sponsor Menstrual Hygiene Kit for Girls (/causes/3)</option>
                      <option value="/causes/2">🍛 Wholesome Thali for Underprivileged Children (/causes/2)</option>
                      <option value="/causes/4">🎂 Birthday Celebration with Slum Kids (/causes/4)</option>
                      <option value="/causes/5">🎉 Birthday Celebration With Slum Kids (/causes/5)</option>
                      <option value="/causes/7">🌱 Planting Tree for Pollution free Environment (/causes/7)</option>
                      <option value="/causes/8">🐄 Feeding Street Cows and Dogs (/causes/8)</option>
                      <option value="/donate">💳 Direct Donation Form (/donate)</option>
                    </select>
                    <input
                      type="text"
                      value={editingCampaign.donate_url || ""}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, donate_url: e.target.value })}
                      placeholder="/causes/6 or custom URL"
                      className="w-full px-4 py-2 bg-zinc-950/60 border border-zinc-800/80 rounded-lg text-xs text-zinc-300 focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div className="sm:col-span-2">
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Campaign Tagline / Description</label>
                    <textarea
                      rows={3}
                      required
                      value={editingCampaign.tagline || ""}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, tagline: e.target.value })}
                      placeholder="Briefly describe the campaign's goals and direct grassroots impact..."
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Target Goal Amount (₹)</label>
                    <input
                      type="number"
                      required
                      value={editingCampaign.target_amount || ""}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, target_amount: Number(e.target.value) })}
                      placeholder="500000"
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Raised Amount So Far (₹)</label>
                    <input
                      type="number"
                      required
                      value={editingCampaign.raised_amount || ""}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, raised_amount: Number(e.target.value) })}
                      placeholder="284500"
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Supporters / Donors Count</label>
                    <input
                      type="number"
                      value={editingCampaign.donors_count || ""}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, donors_count: Number(e.target.value) })}
                      placeholder="142"
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Days Left (Optional)</label>
                    <input
                      type="number"
                      value={editingCampaign.days_left || ""}
                      onChange={(e) => setEditingCampaign({ ...editingCampaign, days_left: Number(e.target.value) })}
                      placeholder="18"
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-[#F3A61E]"
                    />
                  </div>

                  {/* Photo Upload */}
                  <div className="sm:col-span-2 border border-zinc-800 p-4 rounded-xl bg-zinc-950/40 space-y-3">
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider">Campaign Photo</label>
                    <div className="flex items-center gap-4">
                      {editingCampaign.image && (
                        <div className="h-16 w-24 rounded-lg overflow-hidden border border-zinc-800 shrink-0 bg-zinc-950 p-1 flex items-center justify-center">
                          <img src={editingCampaign.image} alt="preview" className="h-full w-full object-contain" />
                        </div>
                      )}
                      <div className="flex-1 space-y-2">
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => handleFileUpload(e, (url) => setEditingCampaign({ ...editingCampaign, image: url }))}
                          className="block w-full text-xs text-zinc-400
                            file:mr-4 file:py-1.5 file:px-3
                            file:rounded-full file:border-0
                            file:text-xs file:font-black file:uppercase file:tracking-wider
                            file:bg-emerald-950 file:text-emerald-300
                            hover:file:bg-emerald-900 cursor-pointer"
                        />
                        <input
                          type="text"
                          value={editingCampaign.image || ""}
                          onChange={(e) => setEditingCampaign({ ...editingCampaign, image: e.target.value })}
                          placeholder="Or paste image URL"
                          className="w-full px-3 py-1.5 bg-zinc-950 border border-zinc-800 rounded-lg text-xs text-zinc-300 focus:outline-none"
                        />
                      </div>
                    </div>
                  </div>
                </div>

                <div className="flex justify-end gap-3 pt-4 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setIsCampaignModalOpen(false)}
                    className="px-5 py-2.5 border border-zinc-700 text-zinc-300 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCampaignModalSaving}
                    className="px-6 py-2.5 bg-[#F3A61E] hover:bg-[#d68f12] text-black text-xs font-black uppercase tracking-wider rounded-xl cursor-pointer disabled:opacity-50 shadow-md"
                  >
                    {isCampaignModalSaving ? "Saving..." : "Save Campaign"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit / Add Modal Overlays popup */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/85 p-4 backdrop-blur-sm">
            <div className="fixed inset-0" onClick={() => setIsModalOpen(false)} />

            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-zinc-900 border border-zinc-800/80 w-full max-w-xl rounded-3xl overflow-hidden shadow-2xl relative z-10 p-8 max-h-[90vh] overflow-y-auto"
            >
              <h2 className="text-xl sm:text-2xl font-black text-white mb-6">
                {editingItem
                  ? `Edit ${activeTab === "Users" ? "User Account" : activeTab === "Blogs" ? "Blog" : activeTab === "Highlights" ? (highlightSubTab === "directors" ? "Director" : "Volunteer") : activeTab === "Applications" ? "Volunteer App" : activeTab === "PageMedia" ? "Banner/Media Setting" : activeTab === "PageTexts" ? "Text Setting" : activeTab === "ContactInfo" ? "Contact Card" : activeTab === "StatsCards" ? "Stats Card" : activeTab === "DetailedStories" ? "Detailed Story" : activeTab === "SuccessStories" ? "Success Story" : activeTab.substring(0, activeTab.length - 1)}`
                  : `Add ${activeTab === "Users" ? "User Account" : activeTab === "Blogs" ? "Blog" : activeTab === "Highlights" ? (highlightSubTab === "directors" ? "Director" : "Volunteer") : activeTab === "Applications" ? "Volunteer App" : activeTab === "PageMedia" ? "Banner/Media Setting" : activeTab === "PageTexts" ? "Text Setting" : activeTab === "ContactInfo" ? "Contact Card" : activeTab === "StatsCards" ? "Stats Card" : activeTab === "DetailedStories" ? "Detailed Story" : activeTab === "SuccessStories" ? "Success Story" : activeTab.substring(0, activeTab.length - 1)}`}
              </h2>

              <form onSubmit={handleSubmit} className="space-y-4 text-left">

                {activeTab === "Causes" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Campaign Title</label>
                      <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Daily Meals for Kids" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Category</label>
                        <select value={formCategory} onChange={(e) => setFormCategory(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white">
                          {categoriesList.map(c => <option key={c.id || c.name} value={c.name}>{c.name}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Price Label</label>
                        <input type="text" required value={formPrice} onChange={(e) => setFormPrice(e.target.value)} placeholder="e.g. Rs. 2,000.00" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Image Upload</label>
                        <input type="file" ref={imageInputRef} accept="image/*" onChange={(e) => handleFileUpload(e, setFormImage)} className="hidden" />
                        <button type="button" onClick={() => imageInputRef.current?.click()} className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-350 transition-all cursor-pointer flex justify-center items-center gap-1.5">
                          <svg className="h-4 w-4 text-emerald-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                          Choose Image
                        </button>
                        {formImage && <p className="text-[10px] text-zinc-400 mt-1 truncate">{formImage}</p>}
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Video Upload (Optional)</label>
                        <input type="file" ref={videoInputRef} accept="video/*" onChange={(e) => handleFileUpload(e, setFormVideo)} className="hidden" />
                        <button type="button" onClick={() => videoInputRef.current?.click()} className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer flex justify-center items-center gap-1.5">
                          <svg className="h-4 w-4 text-emerald-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                          Choose Video
                        </button>
                        {formVideo && <p className="text-[10px] text-zinc-400 mt-1 truncate">{formVideo}</p>}
                      </div>
                    </div>
                  </>
                )}

                {activeTab === "Reviews" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Review Title</label>
                      <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. One small act. One real change." className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Reviewer Author</label>
                      <input type="text" required value={formAuthor} onChange={(e) => setFormAuthor(e.target.value)} placeholder="e.g. Amit Patel, Gujarat" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Description (Snippet)</label>
                      <textarea required value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="e.g. I got proof straight on WhatsApp..." className="w-full h-24 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Video Upload</label>
                      <input type="file" ref={videoInputRef} accept="video/*" onChange={(e) => handleFileUpload(e, setFormVideo)} className="hidden" />
                      <button type="button" onClick={() => videoInputRef.current?.click()} className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer flex justify-center items-center gap-1.5">
                        <svg className="h-4 w-4 text-emerald-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                        Upload Video File
                      </button>
                      {formVideo && <p className="text-[10px] text-zinc-400 mt-1 truncate">{formVideo}</p>}
                    </div>
                  </>
                )}

                {activeTab === "Blogs" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Blog Post Title</label>
                      <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Why Feeding Strays Is Responsibility" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Thumbnail Upload</label>
                        <input type="file" ref={imageInputRef} accept="image/*" onChange={(e) => handleFileUpload(e, setFormImage)} className="hidden" />
                        <button type="button" onClick={() => imageInputRef.current?.click()} className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer flex justify-center items-center gap-1.5">
                          <svg className="h-4 w-4 text-emerald-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                          Upload Image
                        </button>
                        {formImage && <p className="text-[10px] text-zinc-400 mt-1 truncate">{formImage}</p>}
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Publish Date Label</label>
                        <input type="text" value={formDate} onChange={(e) => setFormDate(e.target.value)} placeholder="e.g. JANUARY 3, 2026" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Excerpt Description</label>
                      <textarea required value={formExcerpt} onChange={(e) => setFormExcerpt(e.target.value)} placeholder="A short description summarizing the blog article..." className="w-full h-24 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                    </div>
                  </>
                )}

                {activeTab === "Stories" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Story Image Upload</label>
                      <input type="file" ref={imageInputRef} accept="image/*" onChange={(e) => handleFileUpload(e, setFormImage)} className="hidden" />
                      <button type="button" onClick={() => imageInputRef.current?.click()} className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer flex justify-center items-center gap-1.5">
                        <svg className="h-4 w-4 text-emerald-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                        Choose Image File
                      </button>
                      {formImage && <p className="text-[10px] text-zinc-400 mt-1 truncate">{formImage}</p>}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Alternative Alt text</label>
                      <input type="text" required value={formAlt} onChange={(e) => setFormAlt(e.target.value)} placeholder="e.g. Education kit delivery smile" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                    </div>
                  </>
                )}

                {activeTab === "DetailedStories" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Story Title</label>
                      <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Empowering Schoolkids with Kits" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Category</label>
                        <select
                          value={formCategory}
                          onChange={(e) => setFormCategory(e.target.value)}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        >
                          <option value="Food Relief">Food Relief</option>
                          <option value="Education">Education</option>
                          <option value="Women Care">Women Care</option>
                          <option value="Stray Care">Stray Care</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Date Label</label>
                        <input type="text" value={formDate} onChange={(e) => setFormDate(e.target.value)} placeholder="e.g. July 2026" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Image Upload</label>
                        <input type="file" ref={imageInputRef} accept="image/*" onChange={(e) => handleFileUpload(e, setFormImage)} className="hidden" />
                        <button type="button" onClick={() => imageInputRef.current?.click()} className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-350 transition-all cursor-pointer flex justify-center items-center gap-1.5">
                          <svg className="h-4 w-4 text-emerald-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                          Choose Image
                        </button>
                        {formImage && <p className="text-[10px] text-zinc-400 mt-1 truncate">{formImage}</p>}
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Stats Highlight Label</label>
                        <input type="text" value={formExcerpt} onChange={(e) => setFormExcerpt(e.target.value)} placeholder="e.g. 150+ Kits Distributed" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Description</label>
                      <textarea required value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="Enter details of the relief work campaign story..." className="w-full h-24 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>
                  </>
                )}

                {activeTab === "SuccessStories" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Success Story Title</label>
                      <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. 7 Lakh+ Birthday Giving" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Success Story Image Upload / URL</label>
                      <div className="space-y-2">
                        <input type="file" ref={imageInputRef} accept="image/*" onChange={(e) => handleFileUpload(e, setFormImage)} className="hidden" />
                        <button type="button" onClick={() => imageInputRef.current?.click()} className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer flex justify-center items-center gap-1.5">
                          <svg className="h-4 w-4 text-emerald-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                          Choose Image File
                        </button>
                        <input type="text" required value={formImage} onChange={(e) => setFormImage(e.target.value)} placeholder="Or paste custom image URL here" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Short Description</label>
                      <textarea required value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="Enter a brief description summarizing this success metric/story..." className="w-full h-24 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>
                  </>
                )}

                {activeTab === "ContactInfo" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Card Title</label>
                      <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Registered Address" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Type</label>
                        <select
                          value={formStatus}
                          onChange={(e) => setFormStatus(e.target.value)}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        >
                          <option value="address">Address</option>
                          <option value="email">Email</option>
                          <option value="whatsapp">WhatsApp</option>
                          <option value="phone">Phone</option>
                          <option value="text">General Text</option>
                        </select>
                      </div>

                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Icon Style</label>
                        <select
                          value={formImage}
                          onChange={(e) => setFormImage(e.target.value)}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        >
                          <option value="map-pin">Map Pin</option>
                          <option value="mail">Mail Envelope</option>
                          <option value="whatsapp">WhatsApp logo</option>
                          <option value="phone">Phone handset</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Contact Detail Value</label>
                      <textarea required value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="e.g. support@kanhafoundation.org or Office Address..." className="w-full h-24 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>
                  </>
                )}

                {activeTab === "Donations" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-[#F3A61E] uppercase tracking-wider mb-1.5">Donor Name</label>
                      <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Vikram Singh" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Donor Address / Location (Optional)</label>
                      <input type="text" value={formAddress} onChange={(e) => setFormAddress(e.target.value)} placeholder="e.g. Ranchi, Jharkhand, India" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Amount Label</label>
                        <input type="text" required value={formPrice} onChange={(e) => setFormPrice(e.target.value)} placeholder="e.g. ₹10,000" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Transaction Date</label>
                        <input type="text" required value={formTransactionDate} onChange={(e) => setFormTransactionDate(e.target.value)} placeholder="e.g. 11 July 2026 at 05:33 pm" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Donated For (Product / Cause)</label>
                      <select
                        value={(causesList.some(c => c.title === formExcerpt) || formExcerpt === "General Support") ? formExcerpt : (formExcerpt ? "Custom" : "")}
                        onChange={(e) => {
                          const val = e.target.value;
                          if (val === "Custom") {
                            setFormExcerpt("");
                          } else {
                            setFormExcerpt(val);
                          }
                        }}
                        className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                      >
                        <option value="" disabled>Select a cause...</option>
                        {causesList.map((cause) => (
                          <option key={cause.id} value={cause.title}>
                            {cause.title} ({cause.price})
                          </option>
                        ))}
                        <option value="General Support">General Support</option>
                        <option value="Custom">Custom / Other...</option>
                      </select>
                      {(!(causesList.some(c => c.title === formExcerpt) || formExcerpt === "General Support") || formExcerpt === "") && (
                        <input
                          type="text"
                          required
                          value={formExcerpt}
                          onChange={(e) => setFormExcerpt(e.target.value)}
                          placeholder="Enter custom cause name..."
                          className="w-full mt-2 px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                        />
                      )}
                    </div>
                    <input type="hidden" value={formDesc} />
                  </>
                )}

                {activeTab === "Highlights" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-[#F3A61E] uppercase tracking-wider mb-1.5">Name</label>
                      <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Dr. Kiran Kumar" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Role Designation</label>
                      <input type="text" required value={formPrice} onChange={(e) => setFormPrice(e.target.value)} placeholder="e.g. Co-Founder & Director" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Quote / Statement</label>
                      <textarea required value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="e.g. Kindness is a chain reaction..." className="w-full h-24 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Photo File Upload</label>
                      <input type="file" ref={imageInputRef} accept="image/*" onChange={(e) => handleFileUpload(e, setFormImage)} className="hidden" />
                      <button type="button" onClick={() => imageInputRef.current?.click()} className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer flex justify-center items-center gap-1.5">
                        <svg className="h-4 w-4 text-emerald-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                        Upload Photo File
                      </button>
                      {formImage && <p className="text-[10px] text-zinc-400 mt-1 truncate">{formImage}</p>}
                    </div>
                  </>
                )}

                {activeTab === "Applications" && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Applicant Name</label>
                        <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Rahul Sharma" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Email Address</label>
                        <input type="email" required value={formAuthor} onChange={(e) => setFormAuthor(e.target.value)} placeholder="name@domain.com" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Phone (Mobile/WhatsApp)</label>
                        <input type="text" required value={formPrice} onChange={(e) => setFormPrice(e.target.value)} placeholder="e.g. +91 9876543210" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">City/Location</label>
                        <input type="text" required value={formCategory} onChange={(e) => setFormCategory(e.target.value)} placeholder="e.g. Ranchi" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Date of Birth (DOB) *</label>
                        <input type="date" required value={formDob} onChange={(e) => setFormDob(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none [color-scheme:dark]" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Gender</label>
                        <select value={formGender} onChange={(e) => setFormGender(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white text-zinc-300">
                          <option value="" disabled>Select Gender</option>
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Status</label>
                        <select value={formStatus} onChange={(e) => setFormStatus(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white">
                          <option value="Pending">Pending</option>
                          <option value="Approved">Approved</option>
                        </select>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-[#F3A61E] uppercase tracking-wider mb-1.5">
                        Assigned NGO Role &amp; Portal Access (Founder / Co-Founder / Volunteer / Custom)
                      </label>
                      <select
                        value={formNgoRole}
                        onChange={(e) => setFormNgoRole(e.target.value)}
                        className="w-full px-4 py-2.5 bg-zinc-950 border border-emerald-500/30 rounded-xl text-sm font-bold text-[#52c47c] focus:outline-none"
                      >
                        {(ngoRolesList.length > 0 ? ngoRolesList : [{ id: "def", name: "Volunteer" }, { id: "cof", name: "Co-Founder" }, { id: "fnd", name: "Founder" }, { id: "crd", name: "Coordinator" }]).map((r: any) => (
                          <option key={String(r.id)} value={r.name}>{r.name}</option>
                        ))}
                      </select>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">
                        Volunteer Password {editingItem && <span className="text-zinc-500 font-normal lowercase">(leave empty to keep current)</span>}
                      </label>
                      <input
                        type="password"
                        value={formPassword}
                        onChange={(e) => setFormPassword(e.target.value)}
                        placeholder={editingItem ? "Leave empty to keep current password, or enter new" : "Set volunteer password (encrypted)"}
                        className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                      />
                    </div>

                    {/* Profile Photo Edit Section inside Applications */}
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Profile Photo Link/Upload</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={formProfilePhoto}
                          onChange={(e) => setFormProfilePhoto(e.target.value)}
                          placeholder="Image URL or upload"
                          className="flex-1 px-4 py-2 bg-zinc-955 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                        />
                        <input type="file" ref={imageInputRef} accept="image/*" onChange={(e) => handleFileUpload(e, setFormProfilePhoto)} className="hidden" />
                        <button type="button" onClick={() => imageInputRef.current?.click()} className="px-4 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer">
                          Upload
                        </button>
                      </div>
                    </div>

                    {/* Aadhaar Card Edit Section inside Applications */}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Aadhaar Card Number</label>
                        <input
                          type="text"
                          value={formAadharNumber}
                          onChange={(e) => setFormAadharNumber(e.target.value)}
                          placeholder="12-digit number"
                          maxLength={12}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Aadhaar Card Document</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={formAadharUploadUrl}
                            onChange={(e) => setFormAadharUploadUrl(e.target.value)}
                            placeholder="Aadhaar URL or upload"
                            className="flex-1 px-4 py-2 bg-zinc-955 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                          />
                          <input type="file" id="admin-aadhar-file-input" accept="image/*,application/pdf" onChange={(e) => handleFileUpload(e, setFormAadharUploadUrl)} className="hidden" />
                          <button type="button" onClick={() => document.getElementById('admin-aadhar-file-input')?.click()} className="px-4 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer">
                            Upload
                          </button>
                        </div>
                      </div>
                    </div>

                    {/* Internship Duration & Dates Section inside Applications */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Internship Duration</label>
                        <select
                          value={formInternshipDuration}
                          onChange={(e) => {
                            const newDur = e.target.value;
                            setFormInternshipDuration(newDur);
                            if (formStartDate) {
                              setFormEndDate(computeEndDate(formStartDate, newDur));
                            }
                          }}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white"
                        >
                          <option value="1 Month">1 Month</option>
                          <option value="2 Months">2 Months</option>
                          <option value="3 Months">3 Months</option>
                          <option value="4 Months">4 Months</option>
                          <option value="5 Months">5 Months</option>
                          <option value="6 Months">6 Months</option>
                          <option value="12 Months">12 Months</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Start Date (Approval Date)</label>
                        <input
                          type="date"
                          value={formStartDate}
                          onChange={(e) => {
                            const newStart = e.target.value;
                            setFormStartDate(newStart);
                            setFormEndDate(computeEndDate(newStart, formInternshipDuration));
                          }}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-emerald-400 uppercase tracking-wider mb-1.5">Completion Date (Auto/Manual)</label>
                        <input
                          type="date"
                          value={formEndDate}
                          onChange={(e) => setFormEndDate(e.target.value)}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-emerald-900/50 rounded-xl text-sm text-emerald-300 focus:outline-none"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-2">Areas of Interest / Skills (Select options)</label>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 bg-zinc-950/40 p-4 rounded-xl border border-zinc-800/65">
                        {[
                          "Food Distribution & Relief Work",
                          "Children Education & Mentoring",
                          "Animal Welfare & Rescue support",
                          "Tree Plantation & Nature Drives",
                          "Social Media & Graphic Design"
                        ].map((skill) => {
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
                      <textarea value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="Why do you want to join our organization?" className="w-full h-20 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>
                  </>
                )}

                {activeTab === "Tasks" && (() => {
                  const selectedVol = volApps.find(a => String(a.id) === String(taskFormVolunteerId));
                  const volCity = selectedVol?.city || "";

                  // Filter recent donations: location matched first, then all other recent donations up to 20
                  const locMatchedDonations = donations
                    .slice()
                    .sort((a, b) => (b.id || 0) - (a.id || 0))
                    .filter(d => volCity && d.address && d.address.toLowerCase().includes(volCity.toLowerCase()));

                  const otherRecentDonations = donations
                    .slice()
                    .sort((a, b) => (b.id || 0) - (a.id || 0))
                    .filter(d => !(volCity && d.address && d.address.toLowerCase().includes(volCity.toLowerCase())));

                  const recent20 = [...locMatchedDonations, ...otherRecentDonations].slice(0, 20);

                  return (
                    <>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Select Approved Volunteer</label>
                        <select
                          required
                          value={taskFormVolunteerId}
                          onChange={(e) => setTaskFormVolunteerId(e.target.value)}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        >
                          <option value="">-- Choose a Volunteer --</option>
                          {volApps.map(a => (
                            <option key={a.id} value={a.id}>{a.name} ({a.city || "No location"}) - {a.email}</option>
                          ))}
                        </select>
                      </div>

                      {/* Recent 20 Donations Section for selected volunteer location */}
                      {taskFormVolunteerId && (
                        <div className="bg-zinc-950/80 p-4 rounded-xl border border-emerald-800/40 space-y-2">
                          <div className="flex justify-between items-center">
                            <label className="block text-xs font-extrabold text-emerald-400 uppercase tracking-wider">
                              📍 Recent 20 Donor Donations ({volCity ? `Volunteer Location: ${volCity}` : 'All Locations'})
                            </label>
                            <span className="text-[10px] text-zinc-400">Click a donation to auto-fill task</span>
                          </div>

                          {recent20.length === 0 ? (
                            <p className="text-xs text-zinc-500 italic">No recent donations found. Please make sure donations exist in system.</p>
                          ) : (
                            <div className="max-h-56 overflow-y-auto space-y-2 pr-1 custom-scrollbar">
                              {recent20.map((don) => {
                                const isMatched = volCity && don.address && don.address.toLowerCase().includes(volCity.toLowerCase());
                                const isSelected = String(don.id) === taskSelectedDonationId;
                                const qtyMatch = (don.donation_for || '').match(/Qty[:]?\s*(\d+)/i);
                                const qty = qtyMatch ? qtyMatch[1] : '1';
                                const numAmount = parseInt((don.amount || '0').replace(/[^0-9]/g, ''), 10) || 0;

                                return (
                                  <div
                                    key={don.id}
                                    onClick={() => {
                                      setTaskSelectedDonationId(String(don.id));
                                      setTaskDonorName(don.name || 'Anonymous');
                                      setTaskDonorEmail(don.email || (don as any).marketing_email || '');
                                      setTaskDonorCause(don.donation_for || 'General Support');
                                      setTaskDonorQty(qty);
                                      setTaskDonorAmount(don.amount || '');
                                      setTaskIsPremium(Boolean((don as any).is_dedicated || (don as any).photo_url));
                                      setTaskPremiumFile((don as any).photo_url || (don as any).video_wish || '');

                                      setTaskFormTitle(`${don.donation_for || 'Donation Task'} - ${don.name}`);
                                      setTaskFormDesc(
                                        `Donor Name: ${don.name}\n` +
                                        `Cause: ${don.donation_for || 'General Support'}\n` +
                                        `Quantity: ${qty}\n` +
                                        `Amount: ${don.amount || '₹0'}\n` +
                                        `Donor Address: ${don.address || 'N/A'}\n` +
                                        `Date: ${don.transaction_date || don.time || ''}` +
                                        ((don as any).is_dedicated ? `\n⭐ Premium Dedicated Donation` : '') +
                                        ((don as any).photo_url ? `\nPhoto File: ${(don as any).photo_url}` : '')
                                      );
                                      if (numAmount > 0) {
                                        setTaskFormAssignedMoney(String(numAmount));
                                      }
                                    }}
                                    className={`p-2.5 rounded-lg border text-xs cursor-pointer transition-all flex justify-between items-center ${isSelected
                                      ? 'bg-emerald-950/60 border-emerald-500 text-white'
                                      : isMatched
                                        ? 'bg-zinc-900 border-emerald-800/60 text-zinc-200 hover:border-emerald-500/50'
                                        : 'bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700'
                                      }`}
                                  >
                                    <div className="space-y-0.5">
                                      <div className="flex items-center gap-2">
                                        <span className="font-bold text-emerald-300">{don.name}</span>
                                        {isMatched && (
                                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-900/80 text-emerald-300 font-semibold">Matched Location</span>
                                        )}
                                        {(don as any).is_dedicated && (
                                          <span className="text-[9px] px-1.5 py-0.5 rounded bg-amber-900/80 text-amber-300 font-semibold">Premium File</span>
                                        )}
                                      </div>
                                      <p className="text-[11px] text-zinc-300 truncate max-w-xs">{don.donation_for || 'General Support'}</p>
                                      {don.address && <p className="text-[10px] text-zinc-400">📍 {don.address}</p>}
                                    </div>

                                    <div className="text-right flex flex-col items-end">
                                      <span className="font-black text-emerald-400 text-xs">{don.amount}</span>
                                      <span className="text-[10px] text-zinc-400">Qty: {qty}</span>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      )}

                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Task Title</label>
                        <input
                          type="text"
                          required
                          value={taskFormTitle}
                          onChange={(e) => setTaskFormTitle(e.target.value)}
                          placeholder="e.g. Ranchi Food Distribution Drive"
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Task Description / Instructions</label>
                        <textarea
                          value={taskFormDesc}
                          onChange={(e) => setTaskFormDesc(e.target.value)}
                          placeholder="Details/Instructions for the volunteer task..."
                          className="w-full h-24 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Target Date</label>
                          <input
                            type="date"
                            required
                            value={taskFormDate}
                            onChange={(e) => setTaskFormDate(e.target.value)}
                            className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none text-zinc-350"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Target Time</label>
                          <input
                            type="time"
                            required
                            value={taskFormTime}
                            onChange={(e) => setTaskFormTime(e.target.value)}
                            className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none text-zinc-350"
                          />
                        </div>
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Assigned Money / Budget (₹)</label>
                          <input
                            type="number"
                            required
                            value={taskFormAssignedMoney}
                            onChange={(e) => setTaskFormAssignedMoney(e.target.value)}
                            placeholder="e.g. 500"
                            className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Task Status</label>
                          <select
                            value={taskFormStatus}
                            onChange={(e) => setTaskFormStatus(e.target.value)}
                            className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Started">Started</option>
                            <option value="Processing">Processing</option>
                            <option value="Completed">Completed</option>
                          </select>
                        </div>
                      </div>
                    </>
                  );
                })()}

                {activeTab === "PageMedia" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Setting Section Banner Title</label>
                      {editingItem ? (
                        <input
                          type="text"
                          required
                          value={formTitle}
                          onChange={(e) => setFormTitle(e.target.value)}
                          placeholder="e.g. Home Page - Hero Background"
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      ) : (
                        <div className="space-y-2">
                          <select
                            value={
                              Object.values(KEY_MAP).map(v => v.title).includes(formTitle)
                                ? formTitle
                                : formTitle === ""
                                  ? "Home Page - Main Hero Background (Video/Image)"
                                  : "custom"
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === "custom") {
                                setFormTitle("");
                              } else {
                                setFormTitle(val);
                                // Auto-fill corresponding key and format type
                                const matchingKey = Object.keys(KEY_MAP).find(k => KEY_MAP[k].title === val);
                                if (matchingKey) {
                                  setFormAuthor(matchingKey);
                                  setSelectedMediaType(KEY_MAP[matchingKey].type);
                                }
                              }
                            }}
                            className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                          >
                            <option value="Home Page - Main Hero Background (Video/Image)">Home Page - Main Hero Background (Video/Image)</option>
                            <option value="Home Page - Hero Background Video">Home Page - Hero Background Video</option>
                            <option value="About Page - Top Banner Header Image">About Page - Top Banner Header Image</option>
                            <option value="Our Impact Page - Top Banner Header Image">Our Impact Page - Top Banner Header Image</option>
                            <option value="Causes Page - Top Banner Header Image">Causes Page - Top Banner Header Image</option>
                            <option value="About Page - Our Vision Section Image">About Page - Our Vision Section Image</option>
                            <option value="About Page - Our Mission Section Image">About Page - Our Mission Section Image</option>
                            <option value="About Page - Our Team Section Image">About Page - Our Team Section Image</option>
                            <option value="About Page - How to Donate Tutorial Video">About Page - How to Donate Tutorial Video</option>
                            <option value="About Page - Footer Banner (Smiling Kids)">About Page - Footer Banner (Smiling Kids)</option>
                            <option value="Home Page - Volunteer Onboarding Banner">Home Page - Volunteer Onboarding Banner</option>
                            <option value="Home Page - Education Campaign Banner">Home Page - Education Campaign Banner</option>
                            <option value="Home Page - Birthday Campaign Banner">Home Page - Birthday Campaign Banner</option>
                            <option value="Home Page - Trust Section (Top-Left Image)">Home Page - Trust Section (Top-Left Image)</option>
                            <option value="Home Page - Trust Section (Bottom-Right Image)">Home Page - Trust Section (Bottom-Right Image)</option>
                            <option value="custom">Other / Custom Title...</option>
                          </select>

                          {!Object.values(KEY_MAP).map(v => v.title).includes(formTitle) && (
                            <input
                              type="text"
                              required
                              value={formTitle}
                              onChange={(e) => setFormTitle(e.target.value)}
                              placeholder="Type custom banner title here"
                              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                            />
                          )}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Identifier Key</label>
                      {editingItem ? (
                        <input
                          type="text"
                          required
                          disabled
                          value={formAuthor}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none disabled:opacity-50 font-mono"
                        />
                      ) : (
                        <div className="space-y-2">
                          <select
                            value={
                              Object.keys(KEY_MAP).includes(formAuthor)
                                ? formAuthor
                                : formAuthor === ""
                                  ? "home_hero"
                                  : "custom"
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === "custom") {
                                setFormAuthor("");
                              } else {
                                setFormAuthor(val);
                                // Auto-fill corresponding title and format type
                                if (KEY_MAP[val]) {
                                  setFormTitle(KEY_MAP[val].title);
                                  setSelectedMediaType(KEY_MAP[val].type);
                                }
                              }
                            }}
                            className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none font-mono"
                          >
                            <option value="home_hero">home_hero - Home page main banner</option>
                            <option value="home_hero_video">home_hero_video - Home page background video</option>
                            <option value="about_header">about_header - About page top banner</option>
                            <option value="impacts_header">impacts_header - Our Impact page top banner</option>
                            <option value="causes_header">causes_header - Causes page top banner</option>
                            <option value="about_vision">about_vision - About page Vision image</option>
                            <option value="about_mission">about_mission - About page Mission image</option>
                            <option value="about_team">about_team - About page Team image</option>
                            <option value="about_tutorial_video">about_tutorial_video - Donate Tutorial video</option>
                            <option value="about_footer_banner">about_footer_banner - About page bottom banner</option>
                            <option value="home_volunteer_banner">home_volunteer_banner - Home page volunteer onboarding</option>
                            <option value="home_education_campaign">home_education_campaign - Education Campaign Banner</option>
                            <option value="home_birthday_campaign">home_birthday_campaign - Birthday Campaign Banner</option>
                            <option value="home_trust_top_left">home_trust_top_left - Trust Section Top-Left Image</option>
                            <option value="home_trust_bottom_right">home_trust_bottom_right - Trust Section Bottom-Right Image</option>
                            <option value="custom">Other / Custom Key...</option>
                          </select>

                          {!Object.keys(KEY_MAP).includes(formAuthor) && (
                            <input
                              type="text"
                              required
                              value={formAuthor}
                              onChange={(e) => setFormAuthor(e.target.value)}
                              placeholder="Type custom identifier key here (e.g. custom_banner)"
                              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                            />
                          )}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Format Type</label>
                      <select value={selectedMediaType} onChange={(e) => setSelectedMediaType(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white">
                        <option value="image">Image File</option>
                        <option value="video">Video File</option>
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Media File Upload</label>
                      <input type="file" ref={imageInputRef} accept={selectedMediaType === "video" ? "video/*" : "image/*"} onChange={(e) => handleFileUpload(e, setFormImage)} className="hidden" />
                      <button type="button" onClick={() => imageInputRef.current?.click()} className="w-full py-2.5 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer flex justify-center items-center gap-1.5">
                        <svg className="h-4 w-4 text-emerald-450" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5"><path strokeLinecap="round" strokeLinejoin="round" d="M4 16v1a3 3 0 003 3h10a3 3 0 003-3v-1m-4-8l-4-4m0 0L8 8m4-4v12" /></svg>
                        Upload {selectedMediaType === "video" ? "Video" : "Image"} file
                      </button>
                      {formImage && <p className="text-[10px] text-zinc-400 mt-1 truncate">{formImage}</p>}
                    </div>
                  </>
                )}

                {activeTab === "PageTexts" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Section Text Location Title</label>
                      {editingItem ? (
                        <input
                          type="text"
                          required
                          value={formTitle}
                          onChange={(e) => setFormTitle(e.target.value)}
                          placeholder="e.g. About Page - Vision Section Description"
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                        />
                      ) : (
                        <div className="space-y-2">
                          <select
                            value={
                              Object.values(TEXT_KEY_MAP).map(v => v.title).includes(formTitle)
                                ? formTitle
                                : formTitle === ""
                                  ? "About Page - Top Banner Title Prefix Text"
                                  : "custom"
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === "custom") {
                                setFormTitle("");
                              } else {
                                setFormTitle(val);
                                // Auto-fill corresponding key
                                const matchingKey = Object.keys(TEXT_KEY_MAP).find(k => TEXT_KEY_MAP[k].title === val);
                                if (matchingKey) {
                                  setFormAuthor(matchingKey);
                                }
                              }
                            }}
                            className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                          >
                            {Object.keys(TEXT_KEY_MAP).map(k => (
                              <option key={k} value={TEXT_KEY_MAP[k].title}>{TEXT_KEY_MAP[k].title}</option>
                            ))}
                            <option value="custom">Other / Custom Title...</option>
                          </select>

                          {(!Object.values(TEXT_KEY_MAP).map(v => v.title).includes(formTitle) || formTitle === "") && (
                            <input
                              type="text"
                              required
                              value={formTitle}
                              onChange={(e) => setFormTitle(e.target.value)}
                              placeholder="Type custom text title here"
                              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500"
                            />
                          )}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Identifier Key</label>
                      {editingItem ? (
                        <input
                          type="text"
                          required
                          disabled
                          value={formAuthor}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none disabled:opacity-50 font-mono"
                        />
                      ) : (
                        <div className="space-y-2">
                          <select
                            value={
                              Object.keys(TEXT_KEY_MAP).includes(formAuthor)
                                ? formAuthor
                                : formAuthor === ""
                                  ? "about_banner_title_prefix"
                                  : "custom"
                            }
                            onChange={(e) => {
                              const val = e.target.value;
                              if (val === "custom") {
                                setFormAuthor("");
                              } else {
                                setFormAuthor(val);
                                // Auto-fill corresponding title
                                if (TEXT_KEY_MAP[val]) {
                                  setFormTitle(TEXT_KEY_MAP[val].title);
                                }
                              }
                            }}
                            className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none font-mono"
                          >
                            {Object.keys(TEXT_KEY_MAP).map(k => (
                              <option key={k} value={k}>{k} - {TEXT_KEY_MAP[k].title.replace("About Page - ", "").replace("Our Impact Page - ", "")}</option>
                            ))}
                            <option value="custom">Other / Custom Key...</option>
                          </select>

                          {(!Object.keys(TEXT_KEY_MAP).includes(formAuthor) || formAuthor === "") && (
                            <input
                              type="text"
                              required
                              value={formAuthor}
                              onChange={(e) => setFormAuthor(e.target.value)}
                              placeholder="Type custom identifier key here (e.g. about_custom_text)"
                              className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500 font-mono"
                            />
                          )}
                        </div>
                      )}
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Text Value Content</label>
                      <textarea required value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="Enter details text content block..." className="w-full h-32 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                    </div>
                  </>
                )}

                {activeTab === "StarVolunteers" && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-[#F3A61E] uppercase tracking-wider mb-1.5">Volunteer Name</label>
                        <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Rajesh Kumar" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Select Approved Volunteer Profile (Optional)</label>
                        <select
                          value={formVolunteerId}
                          onChange={(e) => {
                            setFormVolunteerId(e.target.value);
                            const found = volApps.find(a => a.id.toString() === e.target.value);
                            if (found) {
                              setFormTitle(found.name);
                              setFormEmail(found.email || "");
                              setFormPhone(found.phone || "");
                              setFormGender(found.gender || "Male");
                              setFormProfilePhoto(found.profile_photo || "");
                            }
                          }}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                        >
                          <option value="">-- Manual Override Entry --</option>
                          {volApps.map(a => (
                            <option key={a.id} value={a.id}>{a.name} ({a.email})</option>
                          ))}
                        </select>
                      </div>
                    </div>

                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Gender</label>
                        <select value={formGender} onChange={(e) => setFormGender(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white text-zinc-300">
                          <option value="Male">Male (Boy)</option>
                          <option value="Female">Female (Girl)</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Grade Rating</label>
                        <select value={formGrade} onChange={(e) => setFormGrade(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white">
                          <option value="A+">A+</option>
                          <option value="A">A</option>
                          <option value="B">B</option>
                          <option value="Gold">Gold</option>
                          <option value="Silver">Silver</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Drives Completed</label>
                        <input type="number" required value={formTasksCompleted} onChange={(e) => setFormTasksCompleted(e.target.value)} placeholder="e.g. 5" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Email Address</label>
                        <input type="email" value={formEmail} onChange={(e) => setFormEmail(e.target.value)} placeholder="volunteer@example.com" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Phone Number</label>
                        <input type="text" value={formPhone} onChange={(e) => setFormPhone(e.target.value)} placeholder="+91 9876543210" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Week Label</label>
                        <input type="text" value={formWeekLabel} onChange={(e) => setFormWeekLabel(e.target.value)} placeholder="e.g. Week of July 7, 2026" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Profile Photo Link/Upload</label>
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={formProfilePhoto || formImage}
                            onChange={(e) => {
                              setFormProfilePhoto(e.target.value);
                              setFormImage(e.target.value);
                            }}
                            placeholder="Image URL or upload"
                            className="flex-1 px-4 py-2 bg-zinc-955 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                          />
                          <input type="file" ref={imageInputRef} accept="image/*" onChange={(e) => {
                            handleFileUpload(e, (url) => {
                              setFormProfilePhoto(url);
                              setFormImage(url);
                            });
                          }} className="hidden" />
                          <button type="button" onClick={() => imageInputRef.current?.click()} className="px-4 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-355 transition-all cursor-pointer">
                            Upload
                          </button>
                        </div>
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Reason / Highlights Quote</label>
                      <textarea required value={formDesc} onChange={(e) => setFormDesc(e.target.value)} placeholder="e.g. Managed food drives and water campaigns with outstanding results..." className="w-full h-24 px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                    </div>
                  </>
                )}

                {activeTab === "StatsCards" && (
                  <>
                    <div>
                      <label className="block text-xs font-bold text-[#F3A61E] uppercase tracking-wider mb-1.5">Card Title / Label</label>
                      <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Donations Raised" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                    </div>
                    <div className="grid grid-cols-3 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Base Value</label>
                        <input type="number" required value={formPrice} onChange={(e) => setFormPrice(e.target.value)} placeholder="e.g. 100000" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Prefix</label>
                        <input type="text" value={formAuthor} onChange={(e) => setFormAuthor(e.target.value)} placeholder="e.g. ₹" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Suffix</label>
                        <input type="text" value={formCategory} onChange={(e) => setFormCategory(e.target.value)} placeholder="e.g. +" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Icon Selection</label>
                        <select value={formImage} onChange={(e) => setFormImage(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none">
                          <option value="rupee">Indian Rupee (₹)</option>
                          <option value="users">Group of People (Donors)</option>
                          <option value="cake">Cake (Birthdays)</option>
                          <option value="heart">Heart (Lives Impacted)</option>
                          <option value="meals">Serving Tray (Meals)</option>
                          <option value="child-studykit">Child with Study Kit</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Category Tracker</label>
                        <select value={formStatus} onChange={(e) => setFormStatus(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none">
                          <option value="raised">Donations Raised Tracker</option>
                          <option value="donors">Active Donors Tracker</option>
                          <option value="birthday">Birthday Giving Tracker</option>
                          <option value="lives">Lives Impacted Tracker</option>
                          <option value="meals">Meals Served Tracker</option>
                          <option value="studykit">Study Kits Tracker</option>
                          <option value="none">None (Static value)</option>
                        </select>
                      </div>
                    </div>
                  </>
                )}

                {activeTab === "Categories" && (
                  <div>
                    <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Category Name</label>
                    <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Health Care" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                  </div>
                )}

                {(activeTab === "RoleManagement" || activeTab === "Users") && (
                  <>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Username / Name</label>
                        <input type="text" required value={formTitle} onChange={(e) => setFormTitle(e.target.value)} placeholder="e.g. Aman Kumar" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none focus:ring-1 focus:ring-emerald-500" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Email Address</label>
                        <input type="email" required value={formEmail} onChange={(e) => setFormEmail(e.target.value)} placeholder="user@gmail.com" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                      </div>
                    </div>
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Phone (WhatsApp)</label>
                        <input type="text" value={formPhone} onChange={(e) => setFormPhone(e.target.value)} placeholder="e.g. +9182587765159" className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Account Role</label>
                        {activeTab === "Users" ? (
                          <div className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-emerald-400 font-bold flex items-center gap-2">
                            <span>👤</span> User
                          </div>
                        ) : (
                          <select value={formRole} onChange={(e) => setFormRole(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none">
                            <option value="user">User</option>
                            <option value="volunteer">Volunteer / Member</option>
                            <option value="admin">Admin</option>
                          </select>
                        )}
                      </div>
                    </div>
                    {activeTab === "RoleManagement" && formRole === "volunteer" && (
                      <div>
                        <label className="block text-xs font-bold text-[#F3A61E] uppercase tracking-wider mb-1.5">
                          NGO Role &amp; Permissions (Assigned by Admin)
                        </label>
                        <select
                          value={formNgoRole}
                          onChange={(e) => setFormNgoRole(e.target.value)}
                          className="w-full px-4 py-2.5 bg-zinc-950 border border-emerald-500/30 rounded-xl text-sm font-bold text-[#52c47c] focus:outline-none"
                        >
                          {(ngoRolesList.length > 0 ? ngoRolesList : [{ id: "def", name: "Volunteer" }, { id: "cof", name: "Co-Founder" }, { id: "fnd", name: "Founder" }, { id: "crd", name: "Coordinator" }]).map((r: any) => (
                            <option key={String(r.id)} value={r.name}>{r.name}</option>
                          ))}
                        </select>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-4">
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Date of Birth (DOB)</label>
                        <input type="date" value={formDob} onChange={(e) => setFormDob(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none [color-scheme:dark]" />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Gender</label>
                        <select value={formGender} onChange={(e) => setFormGender(e.target.value)} className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none">
                          <option value="Male">Male</option>
                          <option value="Female">Female</option>
                          <option value="Other">Other</option>
                        </select>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Profile Photo (URL or Upload)</label>
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={formProfilePhoto}
                          onChange={(e) => setFormProfilePhoto(e.target.value)}
                          placeholder="Image URL or upload"
                          className="flex-1 px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                        />
                        <input type="file" ref={imageInputRef} accept="image/*" onChange={(e) => handleFileUpload(e, setFormProfilePhoto)} className="hidden" />
                        <button type="button" onClick={() => imageInputRef.current?.click()} className="px-4 py-2 bg-zinc-850 hover:bg-zinc-800 border border-zinc-800 text-xs font-bold rounded-xl text-zinc-300 transition-all cursor-pointer">
                          Upload
                        </button>
                      </div>
                    </div>
                    <div>
                      <label className="block text-xs font-bold text-zinc-400 uppercase tracking-wider mb-1.5">
                        Account Password {editingItem && <span className="text-zinc-500 font-normal lowercase">(leave empty to keep current)</span>}
                      </label>
                      <input
                        type="password"
                        required={!editingItem}
                        value={formPassword}
                        onChange={(e) => setFormPassword(e.target.value)}
                        placeholder={editingItem ? "Leave empty to keep current password, or enter new" : "Set password (encrypted)"}
                        className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                      />
                    </div>
                  </>
                )}

                {/* Unified Save / Cancel button */}
                <div className="flex justify-end gap-3 pt-6 border-t border-zinc-800/80 mt-6">
                  <button type="button" onClick={() => setIsModalOpen(false)} className="px-5 py-2 rounded-full border border-[#1A1A1A] text-xs font-bold text-zinc-400 hover:text-white transition-colors cursor-pointer">Cancel</button>
                  <button type="submit" disabled={isUploading || isSaving} className={`px-7 py-2 rounded-full text-white text-xs font-black uppercase tracking-wider shadow-lg cursor-pointer ${isUploading || isSaving ? 'bg-zinc-700 cursor-not-allowed opacity-75' : 'bg-[#1E4D2B] hover:bg-[#15381E]'}`}>
                    {isSaving ? "Saving..." : isUploading ? "Uploading..." : "Save changes"}
                  </button>
                </div>

              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* PDF Report Print Dialog overlay */}
      <AnimatePresence>
        {isReportOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/90 p-4 backdrop-blur-sm no-print">
            <div className="fixed inset-0" onClick={() => setIsReportOpen(false)} />

            <motion.div
              initial={{ scale: 0.95, opacity: 0 }}
              animate={{ scale: 1, opacity: 1 }}
              exit={{ scale: 0.95, opacity: 0 }}
              className="bg-zinc-900 border border-zinc-800 w-full max-w-4xl rounded-3xl overflow-hidden shadow-2xl relative z-10 flex flex-col max-h-[90vh]"
            >
              {/* Header controls inside report viewer */}
              <div className="flex flex-wrap justify-between items-center gap-3 bg-zinc-950 px-8 py-4 border-b border-zinc-800">
                <h3 className="text-sm font-black uppercase tracking-wider text-zinc-300">Donation Report Document Preview</h3>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportDonationsReport}
                    className="px-4 py-2 bg-red-650 hover:bg-red-700 text-white text-xs font-black uppercase tracking-wider rounded-xl cursor-pointer"
                  >
                    📄 Download PDF
                  </button>
                  <button
                    onClick={() => window.print()}
                    className="px-5 py-2 bg-emerald-650 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider rounded-xl cursor-pointer"
                  >
                    Print / Save PDF
                  </button>
                  <button
                    onClick={() => setIsReportOpen(false)}
                    className="px-4 py-2 border border-zinc-850 text-zinc-400 hover:text-white text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Close Preview
                  </button>
                </div>
              </div>

              {/* Actual Report Document Container (printed) */}
              <div className="flex-1 overflow-y-auto p-8 sm:p-12 bg-white text-black" id="print-report-container">
                <style dangerouslySetInnerHTML={{
                  __html: `
                  @media print {
                    body {
                      background: white !important;
                      color: black !important;
                    }
                    body * {
                      visibility: hidden;
                    }
                    #print-report-container, #print-report-container * {
                      visibility: visible;
                    }
                    #print-report-container {
                      position: absolute;
                      left: 0;
                      top: 0;
                      width: 100%;
                      background: white !important;
                      color: black !important;
                      padding: 20px !important;
                    }
                    .no-print {
                      display: none !important;
                    }
                  }
                `}} />

                {/* Document Header */}
                <div className="border-b-2 border-zinc-900 pb-6 mb-8 flex justify-between items-start">
                  <div>
                    <h1 className="text-2xl font-black uppercase tracking-tight text-gray-900">KANHA SARTHI FOUNDATION</h1>
                    <p className="text-xs text-zinc-550 mt-1 font-bold">Ranchi, Jharkhand, India</p>
                    <p className="text-[10px] text-zinc-500 font-medium">Email: contact@kanhafoundation.org | Web: kanhafoundation.org</p>
                  </div>
                  <div className="text-right">
                    <h2 className="text-base font-black uppercase tracking-wider text-zinc-800">Donation Statement</h2>
                    <p className="text-xs text-zinc-550 font-bold mt-1">
                      Report Scope: {reportFilterType === "date"
                        ? `Period: ${reportStartDate || 'All'} to ${reportEndDate || 'Today'}`
                        : `Month: ${new Date(2020, parseInt(reportMonth, 10) - 1).toLocaleString('default', { month: 'long' })} ${reportYear}`}
                    </p>
                    <p className="text-[10px] text-zinc-500 mt-0.5">Generated: {new Date().toLocaleString('en-IN')}</p>
                  </div>
                </div>

                {/* Report Table summary list */}
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-zinc-400 text-zinc-700 font-bold text-xs uppercase">
                      <th className="py-2.5">S.No.</th>
                      <th className="py-2.5">Donation Date</th>
                      <th className="py-2.5">Donor Name</th>
                      <th className="py-2.5 text-right">Amount</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-zinc-200">
                    {getFilteredReportDonations(donationStatusFilter).map((d, index) => {
                      const amtStr = d.amount.replace(/[^0-9.]/g, "");
                      const parsedAmt = parseFloat(amtStr) || 0;
                      return (
                        <tr key={d.id} className="text-zinc-800 text-xs">
                          <td className="py-3 font-medium">{index + 1}</td>
                          <td className="py-3 font-mono">
                            {d.created_at
                              ? new Date(d.created_at).toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
                              : 'Prior Record'}
                          </td>
                          <td className="py-3 font-bold">{d.name}</td>
                          <td className="py-3 text-right font-black">₹{parsedAmt.toLocaleString('en-IN')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>

                {/* Financial summaries */}
                <div className="mt-8 border-t border-zinc-900 pt-6 flex justify-between items-start">
                  <div>
                    <p className="text-[10px] text-zinc-500 leading-relaxed max-w-sm">
                      * Note: Kanha Sarthi Foundation is registered under Section 80G of the Income Tax Act. All donations compiled here are fully eligible for tax exemption computations.
                    </p>
                  </div>
                  <div className="w-64 text-right space-y-2">
                    <div className="flex justify-between text-xs text-zinc-600 font-bold">
                      <span>Total Contributions:</span>
                      <span>{getFilteredReportDonations(donationStatusFilter).length} records</span>
                    </div>
                    <div className="flex justify-between text-sm font-black border-t border-dashed border-zinc-400 pt-2 text-zinc-900">
                      <span>Total Collections:</span>
                      <span>₹{getFilteredReportDonations(donationStatusFilter).reduce((sum, d) => {
                        const amtStr = d.amount.replace(/[^0-9.]/g, "");
                        return sum + (parseFloat(amtStr) || 0);
                      }, 0).toLocaleString('en-IN')}</span>
                    </div>
                  </div>
                </div>

                {/* Signature Area */}
                <div className="mt-16 pt-8 border-t border-zinc-150 flex justify-between items-center text-xs">
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Budget Assigned</label>
                    <p className="text-sm font-extrabold text-white mt-1">₹{viewingTaskProof.assigned_money || 0}</p>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Money Received</label>
                    <p className="text-sm font-extrabold text-[#F3A61E] mt-1">₹{viewingTaskProof.money_received || 0}</p>
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider">Money Spent</label>
                    <p className="text-sm font-extrabold text-[#F3A61E] mt-1">₹{viewingTaskProof.money_spent || 0}</p>
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">Uploaded Proof Media (Photos & Videos)</label>
                  {viewingTaskProof.proof_media ? (
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2 max-h-60 overflow-y-auto pr-1">
                      {viewingTaskProof.proof_media.split(",").filter(Boolean).map((url: string, idx: number) => {
                        const cleanUrl = url.trim();
                        const isVid = cleanUrl.endsWith(".mp4") || cleanUrl.endsWith(".mov") || cleanUrl.endsWith(".webm") || cleanUrl.includes("video");
                        return (
                          <div key={idx} className="relative border border-zinc-800 rounded-xl overflow-hidden bg-black/60 aspect-video flex items-center justify-center group">
                            {isVid ? (
                              <video src={cleanUrl} className="h-full w-full object-cover" controls />
                            ) : (
                              <a href={cleanUrl} target="_blank" rel="noreferrer" className="w-full h-full block">
                                <img src={cleanUrl} alt={`Proof Media ${idx + 1}`} className="h-full w-full object-cover hover:scale-105 transition-transform" />
                              </a>
                            )}
                            <span className="absolute top-1 left-1 bg-black/80 text-[8px] text-white px-1.5 py-0.5 rounded font-black uppercase pointer-events-none">
                              {isVid ? '🎬 Video' : '📷 Photo'}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div className="border border-zinc-800 rounded-2xl overflow-hidden bg-black/40 h-32 flex items-center justify-center">
                      <span className="text-xs text-zinc-550 italic">No media uploaded by volunteer</span>
                    </div>
                  )}
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider font-extrabold">Volunteer Feedback & Comments</label>
                  <p className="text-xs text-zinc-300 mt-2 bg-zinc-950/40 p-4 rounded-xl border border-zinc-800 leading-relaxed italic">
                    "{viewingTaskProof.feedback || 'No comments provided'}"
                  </p>
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-zinc-850 mt-6">
                <button
                  onClick={() => setIsViewProofModalOpen(false)}
                  className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded-xl transition-all cursor-pointer font-bold"
                >
                  Close Window
                </button>
                <button
                  onClick={async () => {
                    try {
                      const approvedId = viewingTaskProof.id;
                      const res = await fetch('/api/volunteer/tasks', {
                        method: 'PUT',
                        headers: getAdminAuthHeaders(),
                        credentials: 'include',
                        cache: 'no-store',
                        body: JSON.stringify({
                          id: approvedId,
                          status: "Completed",
                          admin_verified: true
                        })
                      });
                      const data = await res.json();
                      if (res.ok && data.success) {
                        const updatedTask = data.task || { ...viewingTaskProof, status: "Completed", admin_verified: true };
                        setTasks((prev) =>
                          prev.map((t) =>
                            String(t.id) === String(approvedId)
                              ? { ...t, ...updatedTask, status: "Completed", admin_verified: true }
                              : t
                          )
                        );
                        setViewingTaskProof((prev: any) =>
                          prev ? { ...prev, ...updatedTask, status: "Completed", admin_verified: true } : prev
                        );
                        setIsViewProofModalOpen(false);
                        triggerAlert("✅ Task completion approved & verified! Notification cleared and proof released.");
                        await fetchData();
                      } else {
                        alert(data.error || "Failed to approve task proof.");
                      }
                    } catch (e) {
                      alert("Error approving task proof.");
                    }
                  }}
                  className="px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black uppercase tracking-wider rounded-xl transition-all cursor-pointer shadow-lg border border-emerald-500/40"
                >
                  {viewingTaskProof.admin_verified ? "✅ Approved & Released" : "Approve & Release to Donor 🚀"}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Manage Certificate Modal Overlay */}
      <AnimatePresence>
        {isCertModalOpen && certVol && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="fixed inset-0" onClick={() => setIsCertModalOpen(false)} />

            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-zinc-905 border border-zinc-800 text-white rounded-3xl p-6 sm:p-8 max-w-md w-full shadow-2xl relative text-left z-10"
              style={{ backgroundColor: "#141916" }}
            >
              <button
                onClick={() => setIsCertModalOpen(false)}
                className="absolute top-5 right-5 text-zinc-400 hover:text-white p-1 rounded-full cursor-pointer"
              >
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              <h3 className="text-lg font-black text-white border-b border-zinc-800 pb-3 mb-5">
                Manage Internship Certificate
              </h3>

              <p className="text-xs text-zinc-400 mb-4">
                Issue or upload an internship completion certificate for <span className="font-extrabold text-white">{certVol.name}</span> (Internship Duration: {certVol.internship_duration || "1 Month"}).
              </p>

              <form onSubmit={handleSaveCertificate} className="space-y-4">
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Internship Start Date</label>
                    <input
                      type="date"
                      required
                      value={certStartDate}
                      onChange={(e) => setCertStartDate(e.target.value)}
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Completion/Issue Date</label>
                    <input
                      type="date"
                      required
                      value={certDate}
                      onChange={(e) => setCertDate(e.target.value)}
                      className="w-full px-4 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-sm text-white focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-2">Certificate Method</label>
                  <div className="grid grid-cols-2 gap-2 mb-3">
                    <button
                      type="button"
                      onClick={() => setCertUrl("auto")}
                      className={`py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer text-center ${certUrl === "auto"
                        ? "bg-emerald-650 border-emerald-650 text-white shadow-lg"
                        : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white"
                        }`}
                    >
                      Auto-Generate
                    </button>
                    <div className="relative">
                      <input
                        type="file"
                        id="admin-cert-upload-input"
                        accept="image/*,application/pdf"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          const formData = new FormData();
                          formData.append("file", file);
                          try {
                            const res = await fetch('/api/upload', { method: 'POST', body: formData });
                            const data = await res.json();
                            if (data.success) {
                              setCertUrl(data.url);
                            } else {
                              alert(data.error || "Upload failed");
                            }
                          } catch (err) {
                            console.error("Upload error:", err);
                          }
                        }}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => document.getElementById('admin-cert-upload-input')?.click()}
                        className={`w-full py-2 px-3 rounded-xl border text-xs font-bold transition-all cursor-pointer text-center ${certUrl !== "auto" && certUrl !== ""
                          ? "bg-emerald-650 border-emerald-650 text-white shadow-lg"
                          : "bg-zinc-950 border-zinc-800 text-zinc-400 hover:text-white"
                          }`}
                      >
                        Upload File
                      </button>
                    </div>
                  </div>

                  {certUrl && (
                    <div className="bg-zinc-950/60 p-3 rounded-xl border border-zinc-800 text-[10px] text-zinc-400 break-all flex flex-col gap-2">
                      <div>
                        <span className="font-extrabold text-white block mb-0.5">Active Certificate:</span>
                        {certUrl === "auto" ? "✓ Dynamically auto-generated template" : certUrl}
                      </div>
                      <div className="flex gap-2">
                        {certUrl === "auto" ? (
                          <button
                            type="button"
                            onClick={() => {
                              setViewingCertVol({
                                ...certVol,
                                certificate_url: certUrl,
                                certificate_issue_date: certDate,
                                internship_start_date: certStartDate,
                                certificate_text: certText,
                                certificate_signature_name: certSigName,
                                certificate_signature_title: certSigTitle,
                                certificate_seal_text: certSealText
                              });
                              setIsViewCertModalOpen(true);
                            }}
                            className="w-full py-1 bg-amber-500 hover:bg-amber-600 text-black font-bold text-[9px] uppercase tracking-wider rounded-lg transition-all"
                          >
                            Preview Certificate 👁
                          </button>
                        ) : (
                          <a
                            href={certUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="w-full py-1 bg-amber-500 hover:bg-amber-600 text-black font-bold text-[9px] uppercase tracking-wider rounded-lg text-center transition-all"
                          >
                            View Uploaded File ↗
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (window.confirm("Are you sure you want to revoke/clear this certificate?")) {
                              setCertUrl("");
                              setCertDate("");
                            }
                          }}
                          className="w-24 py-1 bg-red-650 hover:bg-red-750 text-white font-bold text-[9px] uppercase tracking-wider rounded-lg transition-all"
                        >
                          Revoke
                        </button>
                      </div>
                    </div>
                  )}

                  {certUrl === "auto" && (
                    <div className="space-y-4 border-t border-zinc-800/80 pt-4">
                      <h4 className="text-[10px] font-black text-emerald-400 uppercase tracking-wider">Customize Certificate Content</h4>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Description Text (Optional)</label>
                        <textarea
                          value={certText}
                          onChange={(e) => setCertText(e.target.value)}
                          placeholder="e.g. has successfully completed their volunteering internship under Kanha Sarthi Foundation..."
                          className="w-full px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none h-16 resize-none"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Officer Name</label>
                          <input
                            type="text"
                            value={certSigName}
                            onChange={(e) => setCertSigName(e.target.value)}
                            placeholder="e.g. Harsh Raj"
                            className="w-full px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                          />
                        </div>
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Officer Title</label>
                          <input
                            type="text"
                            value={certSigTitle}
                            onChange={(e) => setCertSigTitle(e.target.value)}
                            placeholder="Default: Authorized Officer"
                            className="w-full px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                          />
                        </div>
                      </div>
                      <div>
                        <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Seal Text</label>
                        <input
                          type="text"
                          value={certSealText}
                          onChange={(e) => setCertSealText(e.target.value)}
                          placeholder="Default: KANHA SARTHI FOUNDATION SEAL"
                          className="w-full px-4 py-2 bg-zinc-950 border border-zinc-800 rounded-xl text-xs text-white focus:outline-none"
                        />
                      </div>

                      {/* Image Upload Inputs for custom Seal and Signature */}
                      <div className="grid grid-cols-2 gap-4 border-t border-zinc-800/40 pt-4 mt-2">
                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Signature Image (PNG)</label>
                          <div className="flex flex-col gap-2">
                            {certSigImg ? (
                              <div className="flex items-center justify-between bg-zinc-950 p-2 border border-zinc-800 rounded-xl">
                                <img src={certSigImg} className="h-8 max-w-[80px] object-contain" alt="Signature Thumbnail" />
                                <button
                                  type="button"
                                  onClick={() => setCertSigImg("")}
                                  className="text-xs text-red-500 font-bold hover:text-red-400 cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            ) : (
                              <>
                                <input
                                  type="file"
                                  id="cert-sig-image-upload"
                                  accept="image/*"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    const formData = new FormData();
                                    formData.append("file", file);
                                    try {
                                      const res = await fetch('/api/upload', { method: 'POST', body: formData });
                                      const data = await res.json();
                                      if (data.success) {
                                        setCertSigImg(data.url);
                                      } else {
                                        alert(data.error || "Upload failed");
                                      }
                                    } catch (err) {
                                      console.error("Signature image upload error:", err);
                                    }
                                  }}
                                  className="hidden"
                                />
                                <button
                                  type="button"
                                  onClick={() => document.getElementById('cert-sig-image-upload')?.click()}
                                  className="w-full py-2 bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-350 hover:text-white rounded-xl text-[10px] font-bold transition-all cursor-pointer text-center"
                                >
                                  Upload Signature
                                </button>
                              </>
                            )}
                          </div>
                        </div>

                        <div>
                          <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1.5">Seal Image (PNG)</label>
                          <div className="flex flex-col gap-2">
                            {certSealImg ? (
                              <div className="flex items-center justify-between bg-zinc-950 p-2 border border-zinc-800 rounded-xl">
                                <img src={certSealImg} className="h-8 max-w-[85px] object-contain" alt="Seal Thumbnail" />
                                <button
                                  type="button"
                                  onClick={() => setCertSealImg("")}
                                  className="text-xs text-red-500 font-bold hover:text-red-400 cursor-pointer"
                                >
                                  Remove
                                </button>
                              </div>
                            ) : (
                              <>
                                <input
                                  type="file"
                                  id="cert-seal-image-upload"
                                  accept="image/*"
                                  onChange={async (e) => {
                                    const file = e.target.files?.[0];
                                    if (!file) return;
                                    const formData = new FormData();
                                    formData.append("file", file);
                                    try {
                                      const res = await fetch('/api/upload', { method: 'POST', body: formData });
                                      const data = await res.json();
                                      if (data.success) {
                                        setCertSealImg(data.url);
                                      } else {
                                        alert(data.error || "Upload failed");
                                      }
                                    } catch (err) {
                                      console.error("Seal image upload error:", err);
                                    }
                                  }}
                                  className="hidden"
                                />
                                <button
                                  type="button"
                                  onClick={() => document.getElementById('cert-seal-image-upload')?.click()}
                                  className="w-full py-2 bg-zinc-950 border border-zinc-800 hover:border-zinc-700 text-zinc-350 hover:text-white rounded-xl text-[10px] font-bold transition-all cursor-pointer text-center"
                                >
                                  Upload Seal
                                </button>
                              </>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                <div className="flex justify-end gap-2 pt-3 border-t border-zinc-800">
                  <button
                    type="button"
                    onClick={() => setIsCertModalOpen(false)}
                    className="px-4 py-2 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 text-xs font-bold rounded-xl cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isCertSaving}
                    className="px-5 py-2 bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-bold rounded-xl cursor-pointer disabled:opacity-50"
                  >
                    {isCertSaving ? "Saving..." : "Save Certificate"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Dynamic premium certificate print modal for Admin View */}
      <AnimatePresence>
        {isViewCertModalOpen && viewingCertVol && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/85 backdrop-blur-sm flex flex-col items-center justify-center p-4">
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
                onClick={() => setIsViewCertModalOpen(false)}
                className="px-5 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-extrabold uppercase tracking-wider rounded-xl text-xs cursor-pointer transition-all"
              >
                Close Preview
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
                      {viewingCertVol.name.toUpperCase()}
                    </h3>
                  </div>

                  <p className="text-sm text-zinc-650 max-w-2xl mx-auto leading-relaxed mt-4">
                    {viewingCertVol.certificate_text ? (
                      viewingCertVol.certificate_text
                    ) : (
                      <>
                        has successfully completed their volunteering internship under Kanha Sarthi Foundation from <strong className="text-[#1E4D2B]">{viewingCertVol.internship_start_date || certStartDate || "N/A"}</strong> to <strong className="text-[#1E4D2B]">{viewingCertVol.certificate_issue_date || certDate || "N/A"}</strong>. Their contributions have significantly impacted local relief drives and education initiatives.
                      </>
                    )}
                  </p>

                  <div className="grid grid-cols-3 gap-4 max-w-lg mx-auto pt-4 text-xs font-bold text-zinc-600">
                    <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-150/40">
                      <span className="block text-[8px] text-zinc-400 uppercase tracking-wider mb-0.5">Start Date</span>
                      <span className="text-xs text-[#1E4D2B] font-black">{viewingCertVol.internship_start_date || certStartDate || "N/A"}</span>
                    </div>
                    <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-150/40">
                      <span className="block text-[8px] text-zinc-400 uppercase tracking-wider mb-0.5">Duration</span>
                      <span className="text-xs text-[#1E4D2B] font-black">{viewingCertVol.internship_duration || "1 Month"}</span>
                    </div>
                    <div className="bg-zinc-50 p-2.5 rounded-xl border border-zinc-150/40">
                      <span className="block text-[8px] text-zinc-400 uppercase tracking-wider mb-0.5">Completion Date</span>
                      <span className="text-xs text-[#1E4D2B] font-black">{viewingCertVol.certificate_issue_date || certDate || "N/A"}</span>
                    </div>
                  </div>
                </div>

                {/* Bottom Stamp and Signature block */}
                <div className="relative z-10 flex justify-between items-end border-t border-zinc-200/60 pt-3 mt-3 text-left">
                  <div>
                    <p className="text-[10px] text-zinc-400 font-bold uppercase tracking-wider">Verification ID</p>
                    <p className="text-xs font-extrabold text-[#F3A61E]">KH-VOL-CERT-{viewingCertVol.id}</p>
                  </div>

                  {/* Stamp Seal */}
                  <div className="h-16 w-16 flex items-center justify-center relative select-none">
                    {viewingCertVol.certificate_seal_image_url ? (
                      <img
                        src={viewingCertVol.certificate_seal_image_url}
                        className="h-16 w-16 object-contain"
                        alt="Seal"
                      />
                    ) : (
                      <div className="h-16 w-16 border-2 border-dashed border-[#1E4D2B]/40 rounded-full flex items-center justify-center text-[#1E4D2B] opacity-60">
                        <div className="text-[8px] font-black uppercase text-center tracking-wider leading-tight">
                          {viewingCertVol.certificate_seal_text ? (
                            viewingCertVol.certificate_seal_text.split(" ").map((w, idx) => (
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
                    {viewingCertVol.certificate_signature_image_url ? (
                      <img
                        src={viewingCertVol.certificate_signature_image_url}
                        className="h-10 max-w-full object-contain mx-auto mb-1"
                        alt="Signature"
                      />
                    ) : viewingCertVol.certificate_signature_name ? (
                      <p className="text-[10px] font-bold text-gray-800 text-center select-none font-serif italic mb-0.5 border-b border-zinc-200/60 pb-1">
                        {viewingCertVol.certificate_signature_name}
                      </p>
                    ) : null}
                    <div className={`${(viewingCertVol.certificate_signature_image_url || viewingCertVol.certificate_signature_name) ? "h-2" : "h-8 border-b border-zinc-300"} w-full mb-1`}></div>
                    <p className="text-[10px] font-black text-[#1E4D2B] uppercase tracking-wider">
                      {viewingCertVol.certificate_signature_title || "Authorized Officer"}
                    </p>
                    <p className="text-[8px] text-zinc-400 font-bold uppercase tracking-widest mt-0.5">Kanha Sarthi Foundation</p>
                  </div>
                </div>
              </div>
            </div>

          </div>
        )}
      </AnimatePresence>

      {/* Quick Delete Pending Volunteer Applications Modal (from top notification banner) */}
      {showPendingDeleteModal && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-xl rounded-2xl bg-[#101412] border border-zinc-800 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/60">
              <div>
                <h3 className="text-base font-black text-white">Pending Volunteer Applications</h3>
                <p className="text-xs text-zinc-400 mt-0.5">Delete unwanted pending applications directly from here.</p>
              </div>
              <button
                type="button"
                onClick={() => setShowPendingDeleteModal(false)}
                className="text-zinc-400 hover:text-white text-xl font-bold px-2 cursor-pointer"
              >
                ×
              </button>
            </div>
            <div className="p-5 max-h-[60vh] overflow-y-auto space-y-2.5">
              {volApps
                .filter((a) => a.status === "Pending" || !a.status)
                .map((app) => (
                  <div
                    key={app.id}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-zinc-950 border border-zinc-800"
                  >
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-white truncate">{app.name}</p>
                      <p className="text-[11px] text-zinc-400 truncate">
                        {app.email || "No email"} · {app.phone || "No phone"} · {app.city || "N/A"}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => {
                          setShowPendingDeleteModal(false);
                          handleOpenWhatsAppApprovalModal(app);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600 border border-emerald-500/40 text-emerald-300 hover:text-white text-[10px] font-black uppercase cursor-pointer"
                      >
                        Approve
                      </button>
                      <button
                        type="button"
                        disabled={deletingPendingId === app.id}
                        onClick={() => handleDeletePendingAppDirect(app)}
                        className="px-3 py-1.5 rounded-lg bg-red-600/20 hover:bg-red-600 border border-red-500/40 text-red-300 hover:text-white text-[10px] font-black uppercase cursor-pointer disabled:opacity-50"
                      >
                        {deletingPendingId === app.id ? "Deleting..." : "🗑️ Delete"}
                      </button>
                    </div>
                  </div>
                ))}
              {volApps.filter((a) => a.status === "Pending" || !a.status).length === 0 && (
                <p className="text-center text-xs text-zinc-400 py-4">No pending volunteer applications remaining.</p>
              )}
            </div>
            <div className="px-6 py-3.5 border-t border-zinc-800 flex items-center justify-between bg-zinc-900/40">
              <button
                type="button"
                onClick={() => {
                  setShowPendingDeleteModal(false);
                  setActiveTab("Applications");
                }}
                className="text-xs font-bold text-amber-400 hover:underline cursor-pointer"
              >
                Open Full Volunteer Apps Tab →
              </button>
              <button
                type="button"
                onClick={() => setShowPendingDeleteModal(false)}
                className="px-4 py-1.5 rounded-xl border border-zinc-700 text-zinc-300 text-xs font-bold hover:bg-zinc-900 cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approve & Send Customizable WhatsApp Modal */}
      {waApprovalModalApp && (
        <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-lg rounded-2xl bg-[#101412] border border-zinc-800 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/60">
              <div>
                <h3 className="text-base font-black text-white">
                  {waApprovalModalApp.status === "Approved"
                    ? `Send WhatsApp to ${waApprovalModalApp.name}`
                    : `Approve Volunteer & Send WhatsApp`}
                </h3>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Customize the WhatsApp number and message before redirecting.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setWaApprovalModalApp(null)}
                className="text-zinc-400 hover:text-white text-xl font-bold px-2 cursor-pointer"
              >
                ×
              </button>
            </div>

            <div className="p-6 space-y-4">
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="text-xs font-bold uppercase tracking-wider text-zinc-400">
                    WhatsApp Number
                  </label>
                  <div className="flex items-center gap-2 text-[11px]">
                    {waApprovalModalApp.phone && (
                      <button
                        type="button"
                        onClick={() => setWaApprovalTargetPhone(waApprovalModalApp.phone || "")}
                        className="text-emerald-400 hover:underline font-bold cursor-pointer"
                      >
                        Use Volunteer No. ({waApprovalModalApp.phone})
                      </button>
                    )}
                    {volWaCustomNumber && (
                      <button
                        type="button"
                        onClick={() => setWaApprovalTargetPhone(volWaCustomNumber)}
                        className="text-amber-400 hover:underline font-bold cursor-pointer"
                      >
                        Use Admin Custom No.
                      </button>
                    )}
                  </div>
                </div>
                <input
                  type="text"
                  value={waApprovalTargetPhone}
                  onChange={(e) => setWaApprovalTargetPhone(e.target.value)}
                  placeholder="+91 9876543210"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:border-emerald-500 outline-none"
                />
              </div>

              <div>
                <label className="block text-xs font-bold uppercase tracking-wider text-zinc-400 mb-1.5">
                  WhatsApp Message
                </label>
                <textarea
                  rows={5}
                  value={waApprovalMessageText}
                  onChange={(e) => setWaApprovalMessageText(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-sm text-white focus:border-emerald-500 outline-none leading-relaxed"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setWaApprovalModalApp(null)}
                  className="px-4 py-2 rounded-xl border border-zinc-700 text-zinc-300 text-xs font-bold hover:bg-zinc-900 cursor-pointer"
                >
                  Cancel
                </button>
                {waApprovalModalApp.status !== "Approved" && (
                  <button
                    type="button"
                    disabled={isApprovingWithWa}
                    onClick={() => handleApproveApp(waApprovalModalApp, false)}
                    className="px-4 py-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    Approve Only
                  </button>
                )}
                <button
                  type="button"
                  disabled={isApprovingWithWa}
                  onClick={() =>
                    handleApproveApp(
                      waApprovalModalApp,
                      true,
                      waApprovalTargetPhone,
                      waApprovalMessageText
                    )
                  }
                  className="px-5 py-2 rounded-xl bg-[#1E4D2B] hover:bg-[#15381E] text-white text-xs font-black uppercase tracking-wider cursor-pointer shadow-lg disabled:opacity-50"
                >
                  {isApprovingWithWa
                    ? "Processing..."
                    : waApprovalModalApp.status === "Approved"
                      ? "💬 Send on WhatsApp →"
                      : "✅ Approve & Send WhatsApp →"}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Custom NGO Role Builder Modal */}
      {showRoleBuilderModal && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-[#141916] border border-zinc-800 text-white rounded-3xl p-6 sm:p-8 max-w-2xl w-full shadow-2xl relative max-h-[90vh] overflow-y-auto text-left">
            <button
              type="button"
              onClick={() => setShowRoleBuilderModal(false)}
              className="absolute top-5 right-5 text-zinc-400 hover:text-white cursor-pointer"
            >
              ✕
            </button>
            <h3 className="text-lg font-black text-white border-b border-zinc-800 pb-3 mb-5">
              {editingNgoRole ? `Edit NGO Role: ${editingNgoRole.name}` : "Create Custom NGO Role & Permissions"}
            </h3>

            <form onSubmit={handleSaveNgoRole} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Role Title / Name *
                  </label>
                  <input
                    type="text"
                    required
                    disabled={editingNgoRole?.slug === "volunteer"}
                    value={roleFormName}
                    onChange={(e) => setRoleFormName(e.target.value)}
                    placeholder="e.g. Co-Founder, Treasurer, Event Lead"
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white disabled:opacity-60 focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                    Badge Accent Color
                  </label>
                  <select
                    value={roleFormColor}
                    onChange={(e) => setRoleFormColor(e.target.value)}
                    className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none"
                  >
                    <option value="emerald">Emerald Green</option>
                    <option value="amber">Royal Gold / Amber</option>
                    <option value="blue">Ocean Blue</option>
                    <option value="purple">Purple</option>
                    <option value="zinc">Slate / Default</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold text-zinc-400 uppercase tracking-wider mb-1">
                  Role Description
                </label>
                <input
                  type="text"
                  value={roleFormDesc}
                  onChange={(e) => setRoleFormDesc(e.target.value)}
                  placeholder="Describe responsibilities and authority for this role..."
                  className="w-full px-3.5 py-2.5 bg-zinc-950 border border-zinc-800 rounded-xl text-white focus:outline-none"
                />
              </div>

              <div className="space-y-2.5 p-4 rounded-2xl bg-zinc-950 border border-zinc-800">
                <span className="block text-[11px] font-black uppercase tracking-wider text-[#F3A61E]">
                  Profile Functionality &amp; Module Permissions ({roleFormPermissions.length} Selected)
                </span>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {NGO_PERMISSION_OPTIONS.map((perm) => {
                    const checked = roleFormPermissions.includes(perm.key);
                    return (
                      <label
                        key={perm.key}
                        className={`p-3 rounded-xl border cursor-pointer flex items-start gap-2.5 transition-all ${
                          checked
                            ? "bg-emerald-950/45 border-[#52c47c] text-white"
                            : "bg-zinc-900/50 border-zinc-800 text-zinc-400 hover:border-zinc-700"
                        }`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleRolePermission(perm.key)}
                          className="mt-0.5 accent-[#52c47c] cursor-pointer"
                        />
                        <div>
                          <span className="font-black text-white block leading-snug">{perm.label}</span>
                          <span className="text-[10px] text-zinc-400 leading-tight block mt-0.5">
                            {perm.description}
                          </span>
                        </div>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setShowRoleBuilderModal(false)}
                  className="px-4 py-2.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-300 font-bold rounded-xl cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingNgoRole}
                  className="px-6 py-2.5 bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-50 text-white font-black rounded-xl cursor-pointer shadow"
                >
                  {savingNgoRole ? "Saving..." : editingNgoRole ? "Update NGO Role" : "Create NGO Role"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Admin 80G Donation Receipt Generator Modal */}
      <DonationReceiptModal
        donation={receiptDonation}
        onClose={() => setReceiptDonation(null)}
        onReceiptUpdated={(updated) => {
          setReceiptDonation(updated);
          setDonations((prev) =>
            prev.map((row: any) => (String(row.id) === String(updated.id) ? { ...row, ...updated } : row))
          );
        }}
        onNotify={(msg) => triggerAlert(msg)}
      />

    </div>
  );
}
