"use client";
import React, { useState, useEffect, Suspense } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { useCart } from '@/context/CartContext';
import { isSessionExpired, clearAllSessions, verifyServerSession } from '@/lib/session';
import { useRouter, useSearchParams } from 'next/navigation';

type PaymentMethod = "Cashfree" | "UPI_QR";

function DonateCheckoutPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const cfOrderId = searchParams ? searchParams.get('cf_order_id') : null;
  const { cartItems, clearCart } = useCart();
  const [paymentMethod, setPaymentMethod] = useState<PaymentMethod>("UPI_QR");

  // Dynamic Payment Gateway / QR Settings loaded from Admin Panel
  const [paymentSettings, setPaymentSettings] = useState<{
    active_gateway: 'qr' | 'cashfree' | 'both';
    qr_code_url: string;
    upi_id: string;
    account_name: string;
    payment_instructions: string;
  }>({
    active_gateway: 'qr',
    qr_code_url: '',
    upi_id: '',
    account_name: 'Kanha Sarthi Foundation',
    payment_instructions: 'Scan the QR code with any UPI app (Google Pay, PhonePe, Paytm, BHIM) and enter your UTR / Transaction ID below.',
  });
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [utrNumber, setUtrNumber] = useState("");
  const [qrScreenshotUrl, setQrScreenshotUrl] = useState("");
  const [isUploadingQrProof, setIsUploadingQrProof] = useState(false);
  const [qrCopied, setQrCopied] = useState(false);

  // Form states
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [monthlyStartDate, setMonthlyStartDate] = useState<string>(
    () => (searchParams?.get("start_date") || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" })).slice(0, 10)
  );

  useEffect(() => {
    if (isSessionExpired()) {
      clearAllSessions();
      const fullPath = window.location.pathname + window.location.search;
      router.push(`/signin?redirect=${encodeURIComponent(fullPath)}&expired=1`);
      return;
    }

    let active = true;
    verifyServerSession().then((session) => {
      if (!active) return;
      if (!session.authenticated || !session.user) {
        const fullPath = window.location.pathname + window.location.search;
        router.push(`/signin?redirect=${encodeURIComponent(fullPath)}`);
        return;
      }

      const paramName = searchParams?.get("name");
      const paramEmail = searchParams?.get("email");
      const paramPhone = searchParams?.get("phone");

      if (session.role === 'user') {
        const u = session.user;
        const resolvedName = paramName || u.username || u.name || "";
        const resolvedEmail = paramEmail || u.email || "";
        const resolvedPhone = paramPhone || u.phone || "";
        setFullName(resolvedName);
        setEmail(resolvedEmail);
        setMarketingEmail(resolvedEmail);
        setPhone(resolvedPhone);
        setMarketingPhone(resolvedPhone ? (resolvedPhone.startsWith("+91") ? resolvedPhone : "+91" + resolvedPhone) : "+91");
      } else if (session.role === 'volunteer') {
        const v = session.user;
        const resolvedName = paramName || v.name || "";
        const resolvedEmail = paramEmail || v.email || "";
        const resolvedPhone = paramPhone || v.phone || "";
        setFullName(resolvedName);
        setEmail(resolvedEmail);
        setMarketingEmail(resolvedEmail);
        setPhone(resolvedPhone);
        setMarketingPhone(resolvedPhone ? (resolvedPhone.startsWith("+91") ? resolvedPhone : "+91" + resolvedPhone) : "+91");
      } else if (session.role === 'admin') {
        const resolvedName = paramName || session.user.username || "Administrator";
        const resolvedEmail = paramEmail || session.user.email || "";
        setFullName(resolvedName);
        setEmail(resolvedEmail);
        setMarketingEmail(resolvedEmail);
        setPhone(paramPhone || "");
        setMarketingPhone("+91");
      }
    });

    // Fetch active payment / QR settings configured by Admin
    fetch('/api/payment-settings', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (data?.success && data.settings) {
          setPaymentSettings(data.settings);
          setPaymentMethod(data.settings.active_gateway === 'cashfree' ? 'Cashfree' : 'UPI_QR');
        }
      })
      .catch((err) => console.error('Failed to load payment settings:', err));

    return () => { active = false; };
  }, [router, searchParams]);

  const [causesList, setCausesList] = useState<any[]>([]);
  const [selectedCauseId, setSelectedCauseId] = useState<string>("");
  const [customAmount, setCustomAmount] = useState<string>("1000");
  const [localCart, setLocalCart] = useState<any[]>([]);

  useEffect(() => {
    fetch('/api/causes')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          setCausesList(data);

          // If global cart has items from cause grid click, let the cartItems sync effect handle it
          if (cartItems.length > 0) return;

          // Check if user came from a specific campaign, causeId, festival popup, or monthly donation
          const paramCauseId = searchParams?.get("causeId");
          const paramTitle = searchParams?.get("title");
          const paramAmount = searchParams?.get("amount");
          const paramCategory = searchParams?.get("category");
          const paramType = searchParams?.get("type"); // e.g. "monthly"

          if (paramCauseId) {
            const found = data.find((c: any) => c.id.toString() === paramCauseId);
            if (found) {
              const unitPrice = parseFloat((paramAmount || found.price || "0").replace(/[^0-9.]/g, "")) || 0;
              setSelectedCauseId(found.id.toString());
              setLocalCart([{
                id: found.id,
                title: found.title,
                unitPrice: unitPrice,
                amount: `₹${unitPrice}`,
                quantity: 1,
                category: found.category,
                frequency: paramType === "monthly" ? "Monthly Subscription" : "One-Time"
              }]);
              return;
            }
          }

          if (paramTitle || paramAmount) {
            const cleanAmt = (paramAmount || "1000").replace(/[^0-9.]/g, "");
            const unitPrice = parseFloat(cleanAmt) || 1000;
            setCustomAmount(cleanAmt || "1000");
            setSelectedCauseId("custom");
            setLocalCart([{
              id: "direct_" + Date.now(),
              title: paramTitle || (paramType === "monthly" ? "Monthly Giving Subscription" : "Campaign Giving"),
              unitPrice: unitPrice,
              amount: `₹${unitPrice}`,
              quantity: 1,
              category: paramCategory || (paramType === "monthly" ? "Monthly Subscription" : "General Support"),
              frequency: paramType === "monthly" ? "Monthly Subscription" : "One-Time"
            }]);
            return;
          }

          setSelectedCauseId("");
          setLocalCart([]);
        }
      })
      .catch(err => console.error("Error loading causes on checkout:", err));
  }, [cartItems, searchParams]);

  // Sync with global cartItems if user came from causes grid click
  useEffect(() => {
    if (cartItems.length > 0) {
      setSelectedCauseId("cart");
      setLocalCart(cartItems.map((item: any) => {
        const unit = item.unitPrice || parseFloat((item.amount || "").replace(/[^0-9.]/g, "")) || 0;
        const qty = item.quantity || 1;
        return {
          ...item,
          unitPrice: unit,
          quantity: qty,
          amount: `₹${unit * qty}`
        };
      }));
    }
  }, [cartItems]);

  // Pre-fill tomorrow's date by default
  useEffect(() => {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const yyyy = tomorrow.getFullYear();
    const mm = String(tomorrow.getMonth() + 1).padStart(2, '0');
    const dd = String(tomorrow.getDate()).padStart(2, '0');
    setDeliveryDate(`${yyyy}-${mm}-${dd}`);
  }, []);

  // Redirect to receipt page if cfOrderId is present in query parameters
  useEffect(() => {
    if (cfOrderId) {
      router.replace(`/donate/receipt?order_id=${cfOrderId}`);
    }
  }, [cfOrderId, router]);

  const handleCauseChange = (id: string) => {
    setSelectedCauseId(id);
    if (id === "") {
      setLocalCart([]);
    } else if (id === "cart") {
      setLocalCart(cartItems.map((item: any) => {
        const unit = item.unitPrice || parseFloat((item.amount || "").replace(/[^0-9.]/g, "")) || 0;
        const qty = item.quantity || 1;
        return {
          ...item,
          unitPrice: unit,
          quantity: qty,
          amount: `₹${unit * qty}`
        };
      }));
    } else if (id === "custom") {
      const unit = parseFloat(customAmount) || 0;
      setLocalCart([{
        id: "custom",
        title: "General Support",
        unitPrice: unit,
        amount: `₹${unit}`,
        quantity: 1,
        category: "Giving To The Needy"
      }]);
    } else {
      const found = causesList.find(c => c.id.toString() === id);
      if (found) {
        const unit = parseFloat((found.price || "0").replace(/[^0-9.]/g, "")) || 0;
        setLocalCart([{
          id: found.id,
          title: found.title,
          unitPrice: unit,
          amount: `₹${unit}`,
          quantity: 1,
          category: found.category
        }]);
      }
    }
  };

  const toggleCauseSelection = (cause: any) => {
    setLocalCart((prev) => {
      const exists = prev.some((item) => String(item.id) === String(cause.id));
      if (exists) {
        return prev.filter((item) => String(item.id) !== String(cause.id));
      } else {
        const unitPrice = parseFloat((cause.price || "0").replace(/[^0-9.]/g, "")) || 0;
        return [
          ...prev,
          {
            id: cause.id,
            title: cause.title,
            unitPrice: unitPrice,
            amount: `₹${unitPrice}`,
            quantity: 1,
            category: cause.category,
          },
        ];
      }
    });
  };

  const handleQuantityChange = (causeId: string | number, delta: number, e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    setLocalCart((prev) =>
      prev.map((item) => {
        if (String(item.id) === String(causeId)) {
          const currentQty = item.quantity || 1;
          const newQty = Math.max(1, currentQty + delta);
          const unit = typeof item.unitPrice === "number" && item.unitPrice > 0
            ? item.unitPrice
            : (parseFloat((item.amount || "").replace(/[^0-9.]/g, "")) / currentQty || 0);
          const newTotal = unit * newQty;
          return {
            ...item,
            quantity: newQty,
            unitPrice: unit,
            amount: `₹${newTotal}`,
          };
        }
        return item;
      })
    );
  };

  const isCustomSelected = localCart.some((item) => item.id === "custom");

  const toggleCustomAmount = (checked: boolean) => {
    setLocalCart((prev) => {
      if (checked) {
        const filtered = prev.filter((item) => item.id !== "custom");
        const unit = parseFloat(customAmount) || 0;
        return [
          ...filtered,
          {
            id: "custom",
            title: "General Support",
            unitPrice: unit,
            amount: `₹${unit}`,
            quantity: 1,
            category: "Giving To The Needy",
          },
        ];
      } else {
        return prev.filter((item) => item.id !== "custom");
      }
    });
  };

  const handleCustomAmountChange = (val: string) => {
    setCustomAmount(val);
    const unit = parseFloat(val) || 0;
    setLocalCart((prev) =>
      prev.map((item) =>
        item.id === "custom"
          ? {
              ...item,
              unitPrice: unit,
              amount: `₹${unit * (item.quantity || 1)}`,
            }
          : item
      )
    );
  };
  const [receiveMarketing, setReceiveMarketing] = useState(true);
  const [marketingPhone, setMarketingPhone] = useState("+91");
  const [marketingEmail, setMarketingEmail] = useState("");

  const [isAnonymous, setIsAnonymous] = useState(false);
  const [printedName, setPrintedName] = useState("");
  const [deliveryDate, setDeliveryDate] = useState("");

  const [customPhotoFile, setCustomPhotoFile] = useState<File | null>(null);
  const [customPhotoUrl, setCustomPhotoUrl] = useState("");
  const [videoWish, setVideoWish] = useState("");
  const [instagramId, setInstagramId] = useState("");
  const [isGift, setIsGift] = useState(false);
  const [giftMessage, setGiftMessage] = useState("");
  const [isOtherRequest, setIsOtherRequest] = useState(false);
  const [otherRequestText, setOtherRequestText] = useState("");
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);

  const [isDedicated, setIsDedicated] = useState(false);
  const [dedicatedTo, setDedicatedTo] = useState("");
  const [dedicationMsg, setDedicationMsg] = useState("");

  const handleAnonymousChange = (checked: boolean) => {
    setIsAnonymous(checked);
    if (checked) {
      setPrintedName("");
    } else if (isDedicated && dedicatedTo) {
      setPrintedName(dedicatedTo);
    }
  };

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (file.size > 5 * 1024 * 1024) {
      alert("File size exceeds 5 MB limits.");
      return;
    }

    setIsUploadingPhoto(true);
    const formData = new FormData();
    formData.append("file", file);

    try {
      const res = await fetch("/api/upload", {
        method: "POST",
        body: formData
      });
      const data = await res.json();
      if (data.success && data.url) {
        setCustomPhotoUrl(data.url);
      } else {
        alert(data.error || "Upload failed.");
      }
    } catch (err) {
      console.error("Photo upload error:", err);
      alert("Error uploading file.");
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  // Flow states
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMsg, setErrorMsg] = useState("");

  // Sum calculations based on chosen local selection
  const baseCartTotal = localCart.reduce((sum, item) => {
    const clean = item.amount ? item.amount.replace(/[a-zA-Z]+\.?/g, "").trim() : "0";
    const numericStr = clean.replace(/[^0-9.]/g, "");
    return sum + (parseFloat(numericStr) || 0);
  }, 0);

  // Dynamic +₹100 top-up per 600 or 1200 Birthday Cause when NOT anonymous (customization requested)
  const birthdayTopup = localCart.reduce((acc, item) => {
    const isBirthday = item.category === "Birthday Giving" || item.title?.toLowerCase().includes("birthday");
    if (isBirthday && !isAnonymous) {
      const qty = item.quantity || 1;
      const unit = typeof item.unitPrice === "number" && item.unitPrice > 0
        ? item.unitPrice
        : (parseFloat((item.amount || "").replace(/[^0-9.]/g, "")) / qty || 0);
      if (unit === 600 || unit === 1200) {
        return acc + (100 * qty);
      }
    }
    return acc;
  }, 0);

  const totalAmount = baseCartTotal + birthdayTopup;

  const handleCashfreePayment = async (amountToSend: number) => {
    try {
      setIsProcessing(true);
      setErrorMsg("");

      // 1. Create order on the backend
      const res = await fetch("/api/payment/create-order", {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          amount: amountToSend,
          name: fullName,
          email: email,
          phone: phone,
          address: address,
          localCart: localCart,
          receiveMarketing,
          marketingPhone,
          marketingEmail,
          isAnonymous,
          printedName,
          deliveryDate,
          monthlyStartDate:
            searchParams?.get("type") === "monthly" ||
            localCart.some((it: any) => String(it.frequency || it.title || "").toLowerCase().includes("monthly"))
              ? monthlyStartDate
              : "",
          customPhotoUrl,
          videoWish,
          instagramId,
          isGift,
          giftMessage,
          isOtherRequest,
          otherRequestText,
          isDedicated,
          dedicatedTo,
          dedicationMsg
        })
      });

      const data = await res.json();
      if (!data.success) {
        throw new Error(data.error || "Failed to create payment order.");
      }

      // 2. Load Cashfree SDK dynamically and open checkout
      const script = document.createElement("script");
      script.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
      script.async = true;
      script.onload = () => {
        try {
          const cashfree = (window as any).Cashfree({
            mode: data.environment // sandbox or production from server
          });
          
          cashfree.checkout({
            paymentSessionId: data.payment_session_id,
            redirectTarget: "_self"
          }).then((result: any) => {
            if (result && result.error) {
              console.error("Cashfree checkout error:", result.error);
              setErrorMsg(result.error.message || "Payment initiation failed.");
              setIsProcessing(false);
            }
          });
        } catch (sdkErr: any) {
          console.error("Cashfree SDK Initialization failed:", sdkErr);
          setErrorMsg("Failed to initialize payment gateway. Please try again.");
          setIsProcessing(false);
        }
      };
      script.onerror = () => {
        setIsProcessing(false);
        setErrorMsg("Failed to load Cashfree SDK. Please check your internet connection.");
      };
      document.body.appendChild(script);

    } catch (err: any) {
      console.error("Error starting Cashfree payment:", err);
      setErrorMsg(err.message || "An unexpected error occurred while processing your payment.");
      setIsProcessing(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!fullName.trim() || !email.trim() || !phone.trim()) {
      setErrorMsg("Please fill in your name, email, and mobile number.");
      return;
    }

    if (totalAmount <= 0) {
      setErrorMsg("Your donation cart is empty. Please add causes to support.");
      return;
    }

    const finalAmount = totalAmount;

    // Only validate customization fields if they originally had 700 or more
    if (!isAnonymous && totalAmount >= 700 && (!printedName.trim() || !deliveryDate.trim())) {
      setErrorMsg("Please fill in the printed name and preferred delivery date for customization, or choose anonymous donation.");
      return;
    }

    if (videoWish.length > 80) {
      setErrorMsg("Video wish line cannot exceed 80 characters.");
      return;
    }

    if (paymentMethod === "UPI_QR") {
      if (!paymentSettings.qr_code_url && !paymentSettings.upi_id) {
        setErrorMsg("UPI QR Code is not configured yet by Admin. Please check again shortly.");
        return;
      }
      setIsQrModalOpen(true);
      return;
    }

    // Trigger loader for Cashfree
    setIsProcessing(true);
    handleCashfreePayment(finalAmount);
  };

  const handleUploadQrScreenshot = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingQrProof(true);
    try {
      const formData = new FormData();
      formData.append('file', file);
      const res = await fetch('/api/upload', { method: 'POST', body: formData });
      const data = await res.json();
      if (data.success && data.url) {
        setQrScreenshotUrl(data.url);
      } else {
        setErrorMsg(data.error || 'Failed to upload payment screenshot.');
      }
    } catch {
      setErrorMsg('Error uploading payment screenshot.');
    } finally {
      setIsUploadingQrProof(false);
    }
  };

  const handleConfirmQrPayment = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg("");

    if (!utrNumber.trim() || utrNumber.trim().length < 6) {
      setErrorMsg("Please enter a valid 12-digit UTR / UPI Transaction Reference ID.");
      return;
    }

    try {
      setIsProcessing(true);
      const res = await fetch('/api/payment/qr-submit', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          amount: totalAmount,
          name: fullName,
          email: email,
          phone: phone,
          address: address,
          localCart: localCart,
          receiveMarketing,
          marketingPhone,
          marketingEmail,
          isAnonymous,
          printedName,
          deliveryDate,
          monthlyStartDate:
            searchParams?.get("type") === "monthly" ||
            localCart.some((it: any) => String(it.frequency || it.title || "").toLowerCase().includes("monthly"))
              ? monthlyStartDate
              : "",
          customPhotoUrl,
          videoWish,
          instagramId,
          isGift,
          giftMessage,
          isOtherRequest,
          otherRequestText,
          isDedicated,
          dedicatedTo,
          dedicationMsg,
          utrNumber: utrNumber.trim(),
          paymentScreenshotUrl: qrScreenshotUrl,
        }),
      });

      const data = await res.json();
      if (!data.success || !data.order_id) {
        throw new Error(data.error || 'Failed to submit QR payment.');
      }

      clearCart();
      setIsQrModalOpen(false);
      router.push(`/donate/receipt?order_id=${encodeURIComponent(data.order_id)}`);
    } catch (err: any) {
      setErrorMsg(err.message || 'An unexpected error occurred while submitting your QR payment.');
      setIsProcessing(false);
    }
  };

  return (
    <div className="min-h-screen bg-gray-50 dark:bg-[#07100b] font-sans pt-28 pb-16 md:pt-32 md:pb-20 px-4 md:px-8">
      
      {/* Loading Overlay */}
      {isProcessing && (
        <div className="fixed inset-0 bg-black/75 z-50 flex flex-col items-center justify-center text-white backdrop-blur-sm">
          <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-emerald-500" />
          <p className="mt-4 text-sm font-extrabold tracking-wider uppercase text-emerald-450">Securing Payment Connection...</p>
          <p className="mt-1 text-xs text-zinc-400">Do not refresh or close this tab</p>
        </div>
      )}

      <div className="mx-auto max-w-6xl">
        
        {/* Header Title */}
        <div className="mb-12 text-center sm:text-left">
          <h1 className="text-3xl sm:text-4xl font-extrabold text-[#1E4D2B] dark:text-[#52c47c] tracking-tight">
            Complete Your Donation
          </h1>
          <p className="mt-2 text-sm text-gray-500 dark:text-gray-400">
            Secure checkout powered by 256-bit encryption. Fill details below to complete.
          </p>
        </div>

        {/* 2-Column Grid */}
        <div className="grid gap-8 lg:grid-cols-12 items-start">
          
          {/* Left Form: Col 7 */}
          <form onSubmit={handleSubmit} className="lg:col-span-7 bg-white dark:bg-[#101412] p-6 sm:p-10 rounded-[2rem] border border-gray-200 dark:border-zinc-800 shadow-md space-y-8">
            
            {/* Logged in User Profile Info Banner */}
            <div className="bg-emerald-950/20 border border-emerald-900/35 p-5 rounded-2xl flex items-center justify-between mb-6">
              <div className="flex items-center gap-3 text-left">
                <div className="h-10 w-10 bg-[#1E4D2B] rounded-full flex items-center justify-center font-bold text-white uppercase text-sm border border-emerald-500/20">
                  {fullName.charAt(0) || "U"}
                </div>
                <div>
                  <h3 className="text-sm font-black text-white">Logged in as {fullName}</h3>
                  <p className="text-[10px] text-zinc-400 mt-0.5">{email} • {phone}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  clearAllSessions();
                  router.push("/signin?redirect=/donate");
                }}
                className="px-4 py-1.5 border border-zinc-800 text-zinc-400 hover:text-white hover:border-zinc-700 text-xs font-bold rounded-full transition-colors cursor-pointer"
              >
                Logout
              </button>
            </div>

            {/* Step 1: Donor Info */}
            <div className="space-y-4">
              <h2 className="text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1E4D2B] text-white text-xs font-black">1</span>
                Donor Contact Information
              </h2>
              
              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="block text-[10px] font-extrabold text-gray-700 dark:text-gray-300 uppercase tracking-wider mb-2">Full Name *</label>
                  <input
                    type="text"
                    required
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="e.g. Vikram Singh"
                    className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-300 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white font-semibold focus:outline-none focus:border-[#1E4D2B] dark:focus:border-[#52c47c] focus:ring-1 focus:ring-[#1E4D2B]"
                  />
                </div>
                <div>
                  <label className="block text-[10px] font-extrabold text-gray-700 dark:text-gray-300 uppercase tracking-wider mb-2">WhatsApp Number (For Proofs) *</label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    placeholder="e.g. +91 98765 43210"
                    className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-300 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white font-semibold focus:outline-none focus:border-[#1E4D2B] dark:focus:border-[#52c47c] focus:ring-1 focus:ring-[#1E4D2B]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-extrabold text-gray-700 dark:text-gray-300 uppercase tracking-wider mb-2">Email Address (For Tax Receipt) *</label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-300 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white font-semibold focus:outline-none focus:border-[#1E4D2B] dark:focus:border-[#52c47c] focus:ring-1 focus:ring-[#1E4D2B]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-extrabold text-gray-700 dark:text-gray-300 uppercase tracking-wider mb-2">Residential Address / Location (Optional)</label>
                <input
                  type="text"
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  placeholder="e.g. Ranchi, Jharkhand, India"
                  className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-300 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white font-semibold focus:outline-none focus:border-[#1E4D2B] dark:focus:border-[#52c47c] focus:ring-1 focus:ring-[#1E4D2B]"
                />
              </div>
            </div>
              {/* Dedication Checkbox */}
            <div className="border-t border-gray-100 dark:border-zinc-800/80 pt-6">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={isDedicated}
                  onChange={(e) => setIsDedicated(e.target.checked)}
                  className="h-4.5 w-4.5 rounded border-gray-300 dark:border-gray-700 text-[#5850ec] focus:ring-[#5850ec]"
                />
                <span className="text-xs font-black text-gray-900 dark:text-white">
                  Dedicate this donation in honor of someone's birthday or memory
                </span>
              </label>

              <AnimatePresence>
                {isDedicated && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden mt-4 grid gap-4 sm:grid-cols-2 pt-2"
                  >
                    {/* Dedication Inputs */}
                    <div>
                      <label className="block text-[10px] font-black text-gray-555 dark:text-gray-400 uppercase tracking-wider mb-2">Honoree Name</label>
                      <input
                        type="text"
                        value={dedicatedTo}
                        onChange={(e) => {
                          setDedicatedTo(e.target.value);
                          if (!isAnonymous) {
                            setPrintedName(e.target.value);
                          }
                        }}
                        placeholder="e.g. Shwetha's Birthday"
                        className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B]"
                      />
                    </div>
                    <div>
                      <label className="block text-[10px] font-black text-gray-550 dark:text-gray-400 uppercase tracking-wider mb-2">Dedication Note (Wishes)</label>
                      <input
                        type="text"
                        value={dedicationMsg}
                        onChange={(e) => setDedicationMsg(e.target.value)}
                        placeholder="e.g. Wish you a very happy birthday!"
                        className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B]"
                      />
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Step 2: Choose Cause / Product to Support (Multi-Cause Checkbox List) */}
            <div className="space-y-4 border-t border-gray-100 dark:border-zinc-800/80 pt-6 text-left">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h2 className="text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
                  <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1E4D2B] text-white text-xs font-black">2</span>
                  Choose Causes to Support <span className="text-xs font-bold text-[#52c47c]">(Select Multiple)</span>
                </h2>
                <span className="px-3 py-1 bg-emerald-950/20 text-[#52c47c] border border-emerald-900/35 rounded-full text-[10px] font-black uppercase tracking-wider">
                  {localCart.length} {localCart.length === 1 ? 'Cause' : 'Causes'} Selected
                </span>
              </div>

              <p className="text-xs text-gray-500 dark:text-gray-400 font-bold -mt-1">
                Check one or multiple causes to combine them in your single donation transaction.
              </p>

              {/* Multi-Select Causes Grid */}
              <div className="grid gap-3.5 sm:grid-cols-2 mt-4">
                {causesList.map((c) => {
                  const cartItem = localCart.find((item) => String(item.id) === String(c.id));
                  const isChecked = Boolean(cartItem);
                  const qty = cartItem?.quantity || 1;
                  const unitPrice = parseFloat((c.price || "0").replace(/[^0-9.]/g, "")) || 0;
                  const itemTotal = (cartItem?.unitPrice ? cartItem.unitPrice * qty : unitPrice * qty) || (unitPrice * qty);

                  return (
                    <div
                      key={c.id}
                      onClick={() => toggleCauseSelection(c)}
                      className={`p-4 rounded-2xl border transition-all duration-200 cursor-pointer flex flex-col justify-between select-none ${
                        isChecked
                          ? 'bg-emerald-950/20 border-emerald-500/60 shadow-sm ring-1 ring-emerald-500/30'
                          : 'bg-gray-50/70 dark:bg-[#0c1510] border-gray-200 dark:border-gray-800 hover:border-gray-300 dark:hover:border-gray-700'
                      }`}
                    >
                      <div className="flex items-start gap-3.5">
                        <input
                          type="checkbox"
                          checked={isChecked}
                          onChange={() => {}} // Handled by container onClick
                          className="h-5 w-5 mt-0.5 rounded border-gray-300 dark:border-gray-700 text-[#1E4D2B] focus:ring-[#1E4D2B] cursor-pointer"
                        />
                        <div className="flex-1 min-w-0 space-y-1 text-left">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[9px] font-black uppercase tracking-wider text-[#52c47c]">
                              {c.category}
                            </span>
                            <span className="text-xs font-black text-[#1E4D2B] dark:text-[#52c47c]">
                              {isChecked ? `₹${itemTotal.toLocaleString('en-IN')}` : c.price}
                              {isChecked && qty > 1 && (
                                <span className="text-[10px] text-gray-400 font-normal ml-1">({c.price} / unit)</span>
                              )}
                            </span>
                          </div>
                          <p className="text-xs font-extrabold text-gray-900 dark:text-white line-clamp-2 leading-snug">
                            {c.title}
                          </p>
                        </div>
                      </div>

                      {/* Quantity Stepper & Subtotal - Active when checked */}
                      {isChecked && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="mt-3 pt-3 border-t border-emerald-500/25 flex items-center justify-between gap-2"
                        >
                          <div className="flex items-center gap-2">
                            <span className="text-[11px] font-black text-gray-700 dark:text-gray-300">
                              Quantity:
                            </span>
                            <div className="inline-flex items-center bg-white dark:bg-zinc-900 border border-emerald-600/40 rounded-xl overflow-hidden shadow-xs">
                              <button
                                type="button"
                                onClick={(e) => handleQuantityChange(c.id, -1, e)}
                                disabled={qty <= 1}
                                className={`w-7 h-7 flex items-center justify-center font-bold text-sm transition-colors ${
                                  qty <= 1
                                    ? 'text-gray-300 dark:text-zinc-600 cursor-not-allowed bg-gray-100 dark:bg-zinc-800/40'
                                    : 'text-gray-800 dark:text-gray-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 active:scale-95'
                                }`}
                                title="Decrease quantity"
                              >
                                −
                              </button>
                              <span className="w-8 text-center text-xs font-black text-gray-900 dark:text-white">
                                {qty}
                              </span>
                              <button
                                type="button"
                                onClick={(e) => handleQuantityChange(c.id, 1, e)}
                                className="w-7 h-7 flex items-center justify-center font-bold text-sm text-gray-800 dark:text-gray-100 hover:bg-emerald-50 dark:hover:bg-emerald-950/50 active:scale-95 transition-colors"
                                title="Increase quantity"
                              >
                                +
                              </button>
                            </div>
                          </div>

                          <div className="text-right">
                            <span className="text-[9px] text-gray-400 block font-semibold leading-none">Subtotal</span>
                            <span className="text-xs font-black text-[#F3A61E]">
                              ₹{itemTotal.toLocaleString('en-IN')}
                            </span>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Custom Amount Checkbox Option */}
              <div className="mt-4 bg-gray-50/70 dark:bg-[#0c1510] border border-gray-200 dark:border-gray-800 p-4 rounded-2xl space-y-3 text-left">
                <label className="flex items-center gap-3 cursor-pointer select-none">
                  <input
                    type="checkbox"
                    checked={isCustomSelected}
                    onChange={(e) => toggleCustomAmount(e.target.checked)}
                    className="h-5 w-5 rounded border-gray-300 dark:border-gray-700 text-[#1E4D2B] focus:ring-[#1E4D2B]"
                  />
                  <span className="text-xs font-black text-gray-900 dark:text-white">
                    General Support / Enter Custom Amount (₹)
                  </span>
                </label>

                {isCustomSelected && (
                  <div className="pt-2">
                    <input
                      type="number"
                      min="10"
                      required
                      value={customAmount}
                      onChange={(e) => {
                        handleCustomAmountChange(e.target.value);
                      }}
                      placeholder="e.g. 1000"
                      className="w-full px-4 py-3 bg-white dark:bg-[#101412] border border-gray-200 dark:border-gray-700 rounded-xl text-sm text-gray-900 dark:text-white font-bold focus:outline-none focus:ring-1 focus:ring-[#1E4D2B]"
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Review & Customise Block */}
            <div className="border-t border-gray-150/40 dark:border-zinc-800/80 pt-6 space-y-3 text-left">
              <h2 className="text-lg font-black text-gray-900 dark:text-white">Review & Customise</h2>
              <p className="text-xs text-gray-400 font-bold -mt-1 block">
                Add the details (optional premium field unlock at ₹700+).
              </p>

              {(() => {
                const isBirthdayCartCause = localCart.some(item => item.category === "Birthday Giving" || item.title?.toLowerCase().includes("birthday"));
                return (
                  <div className="grid gap-6 md:grid-cols-12 items-start mt-4">
                    {/* Anonymous Box - Col 5 (Exclusive to Birthday Causes) */}
                    <div className="md:col-span-5 bg-gray-50/75 dark:bg-zinc-950/40 border border-zinc-200 dark:border-zinc-800 p-5 rounded-2xl flex flex-col justify-start text-left min-h-[160px]">
                      {isBirthdayCartCause ? (
                        <label className="flex items-start gap-3 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isAnonymous}
                            onChange={(e) => handleAnonymousChange(e.target.checked)}
                            className="h-4.5 w-4.5 mt-0.5 rounded border-gray-300 dark:border-gray-700 text-[#5850ec] focus:ring-[#5850ec]"
                          />
                          <div className="space-y-1">
                            <span className="text-xs font-black text-gray-900 dark:text-white">
                              Make my donation anonymous <span className="text-[10px] text-zinc-555 dark:text-zinc-500 font-medium">(skip all customisation)</span>
                            </span>
                            <p className="text-[10px] text-gray-500 dark:text-zinc-500 leading-normal font-bold">
                              If selected, we will process your donation without printed name, wishes, or special requests.
                            </p>
                          </div>
                        </label>
                      ) : (
                        <div className="space-y-1 my-auto">
                          <span className="text-xs font-black text-[#1E4D2B] dark:text-[#52c47c] flex items-center gap-1">
                            <span>🎂 Birthday Anonymous Option</span>
                          </span>
                          <p className="text-[10px] text-gray-500 dark:text-zinc-400 leading-normal font-bold mt-1">
                            Anonymous donation option is applicable exclusively for Birthday Giving causes.
                          </p>
                        </div>
                      )}
                    </div>

                {/* Customisation inputs - Col 7 */}
                <div className="md:col-span-7 space-y-4 text-left">
                  {!isAnonymous ? (
                    <>
                      {totalAmount >= 700 ? (
                        <>
                          <div>
                            <label className="block text-[10px] font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Name to be printed *</label>
                            <input
                              type="text"
                              value={printedName}
                              onChange={(e) => setPrintedName(e.target.value)}
                              placeholder="Example: Prathamesh"
                              className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-250 dark:border-gray-750 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B]"
                              required={!isAnonymous}
                            />
                            <span className="block text-[10px] text-gray-450 dark:text-zinc-555 mt-1.5 font-bold">
                              This will be used for name plate / acknowledgement.
                            </span>
                          </div>

                          <div>
                            <label className="block text-[10px] font-black text-gray-500 dark:text-gray-400 uppercase tracking-wider mb-2">Preferred delivery date *</label>
                            <input
                              type="date"
                              value={deliveryDate}
                              onChange={(e) => setDeliveryDate(e.target.value)}
                              className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-250 dark:border-gray-750 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B] text-gray-800 dark:text-white"
                              required={!isAnonymous}
                            />
                            <span className="block text-[10px] text-gray-450 dark:text-zinc-555 mt-1.5 font-bold">
                              Earliest available date is tomorrow.
                            </span>
                          </div>
                        </>
                      ) : (
                        <div className="p-6 bg-amber-500/5 border border-amber-500/20 rounded-2xl flex flex-col items-center justify-center text-center min-h-[160px]">
                          <p className="text-xs font-black text-amber-600 dark:text-amber-400 leading-normal">
                            🔒 Donate ₹{(700 - totalAmount).toFixed(0)} more to unlock customization details & premium fields (printed name, preferred date, wishes).
                          </p>
                        </div>
                      )}
                    </>
                  ) : (
                    <div className="p-6 bg-zinc-500/5 border border-zinc-500/10 rounded-2xl flex items-center justify-center text-center min-h-[160px]">
                      <p className="text-xs font-bold text-zinc-500 italic">
                        Anonymous donation selected. Customisation skipped.
                      </p>
                    </div>
                  )}
                </div>
              </div>
            );
          })()}

              {/* Premium Fields Subsection */}
              {!isAnonymous && totalAmount >= 700 && (
                <div className="mt-6 border-t border-dashed border-gray-150/80 dark:border-zinc-800/80 pt-6 space-y-5">
                  <h3 className="text-sm font-black text-gray-900 dark:text-white uppercase tracking-wider">Premium fields:</h3>

                  {/* Photo Upload */}
                  <div>
                    <label className="block text-[10px] font-black text-gray-550 dark:text-gray-400 uppercase tracking-wider mb-2">Upload a photo (max 5 MB)</label>
                    <div className="flex items-center gap-4 bg-gray-50 dark:bg-[#0c1510] p-4 rounded-xl border border-gray-200 dark:border-gray-700">
                      <input
                        type="file"
                        accept="image/*"
                        onChange={handlePhotoUpload}
                        disabled={isUploadingPhoto}
                        className="text-xs text-gray-500 file:mr-4 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-extrabold file:bg-[#1E4D2B] file:text-white hover:file:bg-[#15381E] file:cursor-pointer"
                      />
                      {isUploadingPhoto && <span className="text-xs text-gray-400 animate-pulse font-bold">Uploading...</span>}
                      {customPhotoUrl && (
                        <div className="flex items-center gap-2">
                          <img src={customPhotoUrl} alt="Uploaded preview" className="h-10 w-10 object-cover rounded-lg border border-gray-200" />
                          <span className="text-[10px] text-emerald-500 font-bold">✓ Uploaded</span>
                        </div>
                      )}
                    </div>
                    <span className="block text-[10px] text-gray-450 dark:text-zinc-555 mt-1.5 font-bold">Any photo format. Max 5 MB.</span>
                  </div>

                  {/* Video wish line */}
                  <div>
                    <div className="flex justify-between items-center mb-2">
                      <label className="block text-[10px] font-black text-gray-555 dark:text-gray-400 uppercase tracking-wider">Video wish line (max 80 characters)</label>
                      <span className="text-[10px] font-bold text-gray-400">{videoWish.length}/80</span>
                    </div>
                    <input
                      type="text"
                      maxLength={80}
                      value={videoWish}
                      onChange={(e) => setVideoWish(e.target.value)}
                      placeholder="Example: Happy Birthday / Anniversary Prathamesh"
                      className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B]"
                    />
                  </div>

                  {/* Beneficiary Instagram ID */}
                  <div>
                    <label className="block text-[10px] font-black text-gray-555 dark:text-gray-400 uppercase tracking-wider mb-2">Beneficiary Instagram ID (optional)</label>
                    <input
                      type="text"
                      value={instagramId}
                      onChange={(e) => setInstagramId(e.target.value)}
                      placeholder="Example: @prathamesh"
                      className="w-full px-4 py-3 bg-gray-50 dark:bg-[#0c1510] border border-gray-200 dark:border-gray-700 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B]"
                    />
                    <span className="block text-[10px] text-gray-450 dark:text-zinc-555 mt-1.5 font-bold">If you want us to tag them (where possible).</span>
                  </div>

                  {/* Any Special Request */}
                  <div className="space-y-4">
                    <label className="block text-[10px] font-black text-gray-550 dark:text-gray-400 uppercase tracking-wider">Any Special Request?</label>
                    <p className="text-[10px] text-gray-450 dark:text-zinc-555 font-bold -mt-3">We'll try our best to consider them.</p>

                    <div className="grid gap-4 sm:grid-cols-2">
                      <div className="bg-gray-50 dark:bg-[#0c1510] border border-gray-200 dark:border-gray-700 p-4 rounded-2xl text-left space-y-3">
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isGift}
                            onChange={(e) => setIsGift(e.target.checked)}
                            className="h-4.5 w-4.5 rounded border-gray-300 dark:border-gray-700 text-[#5850ec] focus:ring-[#5850ec]"
                          />
                          <span className="text-xs font-black text-gray-850 dark:text-zinc-200">
                            🎁 Is this a gift or on behalf of someone else?
                          </span>
                        </label>
                        <AnimatePresence>
                          {isGift && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              className="overflow-hidden pt-1"
                            >
                              <input
                                type="text"
                                value={giftMessage}
                                onChange={(e) => setGiftMessage(e.target.value)}
                                placeholder="Enter name or gift message..."
                                className="w-full px-3 py-2 bg-white dark:bg-[#101412] border border-gray-200 dark:border-gray-700 rounded-xl text-xs focus:outline-none"
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>

                      <div className="bg-gray-50 dark:bg-[#0c1510] border border-gray-200 dark:border-gray-700 p-4 rounded-2xl text-left space-y-3">
                        <label className="flex items-center gap-3 cursor-pointer select-none">
                          <input
                            type="checkbox"
                            checked={isOtherRequest}
                            onChange={(e) => setIsOtherRequest(e.target.checked)}
                            className="h-4.5 w-4.5 rounded border-gray-300 dark:border-gray-700 text-[#5850ec] focus:ring-[#5850ec]"
                          />
                          <span className="text-xs font-black text-gray-850 dark:text-zinc-200">
                            ✍️ Any other request?
                          </span>
                        </label>
                        <AnimatePresence>
                          {isOtherRequest && (
                            <motion.div
                              initial={{ height: 0, opacity: 0 }}
                              animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              className="overflow-hidden pt-1"
                            >
                              <textarea
                                value={otherRequestText}
                                onChange={(e) => setOtherRequestText(e.target.value)}
                                placeholder="Describe your request..."
                                rows={2}
                                className="w-full px-3 py-2 bg-white dark:bg-[#101412] border border-gray-200 dark:border-gray-700 rounded-xl text-xs focus:outline-none resize-none"
                              />
                            </motion.div>
                          )}
                        </AnimatePresence>
                      </div>
                    </div>
                  </div>

                </div>
              )}
            </div>

            {/* Step 3: Secure Payment */}
            <div className="border-t border-gray-100 dark:border-zinc-800/80 pt-6 space-y-4">
              <h2 className="text-lg font-black text-gray-900 dark:text-white flex items-center gap-2">
                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#1E4D2B] text-white text-xs font-black">3</span>
                Payment Method
              </h2>

              {paymentSettings.active_gateway === 'both' && (
                <div className="grid grid-cols-2 gap-2.5">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('UPI_QR')}
                    className={`p-3 rounded-xl border text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      paymentMethod === 'UPI_QR'
                        ? 'bg-[#1E4D2B] text-white border-emerald-500 shadow'
                        : 'bg-zinc-900/40 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <span>📱</span>
                    <span>UPI QR Code</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('Cashfree')}
                    className={`p-3 rounded-xl border text-xs font-black transition-all cursor-pointer flex items-center justify-center gap-2 ${
                      paymentMethod === 'Cashfree'
                        ? 'bg-[#1E4D2B] text-white border-emerald-500 shadow'
                        : 'bg-zinc-900/40 text-zinc-300 border-zinc-800 hover:border-zinc-700'
                    }`}
                  >
                    <span>🔒</span>
                    <span>Cashfree Gateway</span>
                  </button>
                </div>
              )}

              {paymentMethod === 'UPI_QR' ? (
                <div className="bg-emerald-950/10 border border-emerald-900/20 p-6 rounded-2xl text-left space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-emerald-900/20 rounded-xl text-emerald-500 text-xl">
                        📱
                      </div>
                      <div>
                        <h4 className="text-sm font-extrabold text-gray-900 dark:text-white">
                          UPI QR Code Payment ({paymentSettings.account_name || 'Kanha Sarthi Foundation'})
                        </h4>
                        <p className="text-[10px] text-gray-500 dark:text-zinc-400">
                          Scan & Pay using Google Pay, PhonePe, Paytm, or BHIM UPI (Zero Fee)
                        </p>
                      </div>
                    </div>
                    <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 rounded-full text-[10px] font-black uppercase tracking-wider">
                      Instant UPI & Email Receipt
                    </span>
                  </div>

                  <p className="text-xs text-gray-600 dark:text-zinc-300 leading-relaxed font-sans">
                    {paymentSettings.payment_instructions}
                  </p>
                </div>
              ) : (
                <div className="bg-emerald-950/10 border border-emerald-900/20 p-6 rounded-2xl text-left space-y-4">
                  <div className="flex items-center justify-between flex-wrap gap-4">
                    <div className="flex items-center gap-3">
                      <div className="p-2.5 bg-emerald-900/20 rounded-xl text-emerald-500">
                        <svg className="h-6 w-6 stroke-current" fill="none" viewBox="0 0 24 24" strokeWidth="2">
                          <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                        </svg>
                      </div>
                      <div>
                        <h4 className="text-sm font-extrabold text-white">Cashfree Secure Checkout</h4>
                        <p className="text-[10px] text-zinc-400">Supports UPI, Cards, NetBanking, and Wallets</p>
                      </div>
                    </div>
                    <span className="px-3 py-1 bg-emerald-500/10 text-emerald-450 border border-emerald-500/20 rounded-full text-[10px] font-black uppercase tracking-wider">
                      Official Gateway
                    </span>
                  </div>

                  <p className="text-xs text-zinc-300 leading-relaxed font-sans">
                    Your transaction is secure and processed using Cashfree Payments. You can pay via Google Pay, PhonePe, Paytm, credit/debit cards, net banking, or major digital wallets.
                  </p>
                </div>
              )}
            </div>

            {/* Step 4: Text and email me with news and offers section */}
            <div className="border-t border-gray-150/40 dark:border-zinc-800/80 pt-6 space-y-4 text-left">
              <label className="flex items-center gap-3 cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={receiveMarketing}
                  onChange={(e) => setReceiveMarketing(e.target.checked)}
                  className="h-4.5 w-4.5 rounded border-gray-300 dark:border-gray-700 text-[#5850ec] focus:ring-[#5850ec]"
                />
                <span className="text-xs font-black text-gray-900 dark:text-white">
                  Text and email me with news and offers
                </span>
              </label>

              <AnimatePresence>
                {receiveMarketing && (
                  <motion.div
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1 }}
                    exit={{ height: 0, opacity: 0 }}
                    className="overflow-hidden space-y-3"
                  >
                    <div className="bg-gray-50/70 dark:bg-zinc-950/40 border border-zinc-200 dark:border-zinc-800 p-5 rounded-2xl space-y-4">
                      <div>
                        <label className="block text-[10px] font-black text-gray-550 dark:text-gray-400 uppercase tracking-widest mb-2">Mobile phone number</label>
                        <div className="flex items-center border border-zinc-250 dark:border-zinc-750 bg-white dark:bg-[#0c1510] rounded-xl overflow-hidden px-3 py-1.5 focus-within:ring-1 focus-within:ring-[#1E4D2B]">
                          <span className="text-sm font-bold text-zinc-550 select-none mr-1.5">+91</span>
                          <input
                            type="tel"
                            value={marketingPhone.replace(/^\+91/, "")}
                            onChange={(e) => setMarketingPhone("+91" + e.target.value.replace(/[^0-9]/g, ""))}
                            placeholder="9876543210"
                            className="flex-1 bg-transparent text-sm text-gray-900 dark:text-white focus:outline-none py-1.5"
                            required={receiveMarketing}
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-black text-gray-500 dark:text-gray-400 uppercase tracking-widest mb-2">Email Address</label>
                        <input
                          type="email"
                          value={marketingEmail || email}
                          onChange={(e) => setMarketingEmail(e.target.value)}
                          placeholder="name@example.com"
                          className="w-full px-4 py-3 bg-white dark:bg-[#0c1510] border border-zinc-250 dark:border-zinc-750 rounded-xl text-sm focus:outline-none focus:ring-1 focus:ring-[#1E4D2B] text-gray-900 dark:text-white"
                          required={receiveMarketing}
                        />
                      </div>
                    </div>

                    <p className="text-[10px] text-zinc-450 dark:text-zinc-550 leading-normal font-bold">
                      By signing up via text or email, you agree to receive recurring automated marketing messages, including cart reminders, at the contact information provided. Consent is not a condition of purchase. Reply STOP to unsubscribe. Reply HELP for help. Message frequency varies. Msg & data rates may apply. View our <a href="/privacy" target="_blank" rel="noopener noreferrer" className="underline hover:text-emerald-500">Privacy policy</a> and <a href="/terms" target="_blank" rel="noopener noreferrer" className="underline hover:text-emerald-500">Terms of service</a>.
                    </p>
                  </motion.div>
                )}
              </AnimatePresence>
            </div>

            {/* Error Indicators */}
            {errorMsg && (
              <p className="text-xs font-bold text-red-500 bg-red-50 dark:bg-red-950/20 p-2.5 rounded-lg border border-red-200 dark:border-red-900/30">
                {errorMsg}
              </p>
            )}

            {/* Pay Button */}
            <button
              type="submit"
              className="w-full py-4 bg-[#1E4D2B] hover:bg-[#15381E] text-white font-extrabold text-sm rounded-xl transition-all duration-300 active:scale-98 shadow-xl shadow-emerald-900/10 cursor-pointer flex justify-center items-center gap-2"
            >
              <svg className="h-4.5 w-4.5 text-emerald-450 fill-current" viewBox="0 0 20 20">
                <path fillRule="evenodd" d="M5 9V7a5 5 0 0110 0v2a2 2 0 012 2v5a2 2 0 01-2 2H5a2 2 0 01-2-2v-5a2 2 0 012-2zm8-2v2H7V7a3 3 0 016 0z" clipRule="evenodd" />
              </svg>
              Proceed to Secure Pay
            </button>

          </form>

          {/* Right Summary: Col 5 */}
          <div className="lg:col-span-5 space-y-6">
            
            {/* Cart Items Box */}
            <div className="bg-white dark:bg-[#101412] p-6 rounded-[2rem] border border-gray-150/40 dark:border-zinc-800/80 shadow-sm">
              <h2 className="text-base font-black text-gray-900 dark:text-white mb-6 border-b border-gray-50 dark:border-zinc-800/80 pb-3 flex items-center gap-2">
                Donation Summary
              </h2>

              {(searchParams?.get("type") === "monthly" ||
                localCart.some((it) => String(it.frequency || it.title || "").toLowerCase().includes("monthly"))) && (
                <div className="mb-4 p-3.5 bg-amber-500/10 border border-amber-500/30 rounded-xl space-y-2 text-xs">
                  <div className="flex items-center justify-between gap-2 font-black text-amber-500">
                    <span>🔁 Monthly Recurring Subscription</span>
                    <span className="text-[10px]">
                      Day {parseInt(monthlyStartDate.split("-")[2] || "1", 10)} / month
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <label className="text-[10px] font-bold text-gray-600 dark:text-zinc-300 uppercase">
                      Start / Renewal Date:
                    </label>
                    <input
                      type="date"
                      value={monthlyStartDate}
                      onChange={(e) => setMonthlyStartDate(e.target.value)}
                      onClick={(e) => {
                        try {
                          (e.currentTarget as HTMLInputElement & { showPicker?: () => void }).showPicker?.();
                        } catch {}
                      }}
                      className="px-2.5 py-1 bg-white dark:bg-zinc-900 border border-amber-500/40 rounded-lg text-xs font-bold text-gray-900 dark:text-white cursor-pointer"
                    />
                  </div>
                </div>
              )}

              {localCart.length > 0 ? (
                <div className="space-y-4 max-h-[250px] overflow-y-auto pr-1">
                  {localCart.map((item) => (
                    <div key={item.id} className="flex justify-between items-start gap-3">
                      <div className="text-left flex-1 min-w-0">
                        <div className="flex items-center gap-1.5 flex-wrap">
                          <p className="text-xs font-bold text-gray-800 dark:text-gray-200 line-clamp-1">
                            {item.title}
                          </p>
                          {item.quantity && item.quantity > 1 ? (
                            <span className="px-1.5 py-0.5 text-[9px] font-black rounded-md bg-amber-500/15 text-[#F3A61E] border border-amber-500/30">
                              ×{item.quantity}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[10px] text-gray-400 font-bold block mt-0.5">
                          {item.frequency || (searchParams?.get("type") === "monthly" ? "Monthly Subscription" : "One-time Donation")}
                          {item.unitPrice && item.quantity && item.quantity > 1 ? ` (₹${item.unitPrice.toLocaleString('en-IN')} each)` : ""}
                        </span>
                      </div>

                      <div className="flex items-center gap-2 flex-shrink-0">
                        {item.id !== "custom" && (
                          <div className="inline-flex items-center bg-gray-100 dark:bg-zinc-800/80 rounded-lg p-0.5 border border-gray-200 dark:border-zinc-700/60">
                            <button
                              type="button"
                              onClick={(e) => handleQuantityChange(item.id, -1, e)}
                              disabled={(item.quantity || 1) <= 1}
                              className={`w-5 h-5 flex items-center justify-center font-bold text-xs rounded transition-colors ${
                                (item.quantity || 1) <= 1
                                  ? 'text-gray-300 dark:text-zinc-600 cursor-not-allowed'
                                  : 'text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-zinc-750 active:scale-95'
                              }`}
                              title="Decrease quantity"
                            >
                              −
                            </button>
                            <span className="w-4 text-center text-[10px] font-black text-gray-800 dark:text-gray-100">
                              {item.quantity || 1}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => handleQuantityChange(item.id, 1, e)}
                              className="w-5 h-5 flex items-center justify-center font-bold text-xs text-gray-700 dark:text-gray-200 hover:bg-gray-200 dark:hover:bg-zinc-750 active:scale-95 rounded transition-colors"
                              title="Increase quantity"
                            >
                              +
                            </button>
                          </div>
                        )}
                        <span className="text-xs font-black text-[#1E4D2B] dark:text-[#52c47c] min-w-[55px] text-right">
                          {item.amount}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <p className="text-xs text-gray-400 font-medium py-4 text-center">Your donation cart is empty.</p>
              )}

              {/* Pricing breakdown */}
              <div className="border-t border-gray-100 dark:border-zinc-800/80 pt-6 mt-6 space-y-3">
                <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 font-bold">
                  <span>Donation Contribution</span>
                  <span>₹{totalAmount.toLocaleString('en-IN')}</span>
                </div>
                <div className="flex justify-between text-xs text-gray-500 dark:text-gray-400 font-bold">
                  <span>Platform Fee</span>
                  <span className="text-[#52c47c]">Free</span>
                </div>
                <div className="flex justify-between text-base font-black text-gray-900 dark:text-white pt-3 border-t border-dashed border-gray-100 dark:border-zinc-800">
                  <span>Total Amount</span>
                  <span className="text-[#F3A61E]">₹{totalAmount.toLocaleString('en-IN')}</span>
                </div>
              </div>
            </div>

            {/* Secures & Badges card */}
            <div className="bg-[#103E1C]/5 border border-[#103E1C]/25 dark:border-emerald-950 p-6 rounded-[2rem] space-y-4">
              <div className="flex gap-3">
                <svg className="h-5 w-5 text-[#103E1C] dark:text-[#52c47c] flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z" />
                </svg>
                <div className="text-left">
                  <p className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider">Tax Benefit Available</p>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-relaxed mt-0.5">Donations are 50% tax exempt under Section 80G of the Income Tax Act.</p>
                </div>
              </div>
              
              <div className="flex gap-3">
                <svg className="h-5 w-5 text-[#103E1C] dark:text-[#52c47c] flex-shrink-0 mt-0.5" fill="none" stroke="currentColor" strokeWidth="2.5" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z" />
                </svg>
                <div className="text-left">
                  <p className="text-xs font-black text-gray-900 dark:text-white uppercase tracking-wider">Secure Payment Gateway</p>
                  <p className="text-[10px] text-gray-500 dark:text-gray-400 leading-relaxed mt-0.5">Your connection is encrypted using standard 256-bit SSL protocols.</p>
                </div>
              </div>
            </div>

          </div>

        </div>

      </div>

      {/* UPI QR Code Scan & Pay Modal */}
      <AnimatePresence>
        {isQrModalOpen && (
          <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white dark:bg-[#0c120e] text-gray-900 dark:text-white rounded-3xl p-6 sm:p-8 max-w-lg w-full border border-emerald-500/20 shadow-2xl relative max-h-[92vh] overflow-y-auto text-left"
            >
              <button
                type="button"
                onClick={() => setIsQrModalOpen(false)}
                className="absolute top-5 right-5 text-gray-400 hover:text-white p-1.5 rounded-full cursor-pointer"
              >
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="2.5">
                  <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>

              <div className="text-center space-y-2 border-b border-gray-200 dark:border-zinc-800 pb-4 mb-5">
                <span className="px-3 py-1 bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 rounded-full text-[10px] font-black uppercase tracking-wider">
                  Scan & Pay via UPI QR
                </span>
                <h3 className="text-xl font-black mt-1">
                  Pay ₹{totalAmount.toLocaleString('en-IN')}
                </h3>
                <p className="text-xs text-gray-500 dark:text-zinc-400">
                  {paymentSettings.account_name || 'Kanha Sarthi Foundation'}
                </p>
              </div>

              {paymentSettings.qr_code_url && (
                <div className="flex flex-col items-center mb-5">
                  <div className="bg-white p-3 rounded-2xl border-2 border-emerald-500/40 shadow-lg">
                    <img
                      src={paymentSettings.qr_code_url}
                      alt="NGO Donation QR Code"
                      className="w-56 h-56 object-contain rounded-lg"
                    />
                  </div>
                </div>
              )}

              {paymentSettings.upi_id && (
                <div className="mb-5 p-3 rounded-xl bg-gray-100 dark:bg-zinc-900 border border-gray-200 dark:border-zinc-800 flex items-center justify-between gap-2">
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-gray-500 dark:text-zinc-400 uppercase block">Official UPI ID</span>
                    <span className="text-xs font-mono font-bold truncate block">{paymentSettings.upi_id}</span>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(paymentSettings.upi_id);
                        setQrCopied(true);
                        setTimeout(() => setQrCopied(false), 2000);
                      }}
                      className="px-3 py-1.5 bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 rounded-lg text-[11px] font-bold cursor-pointer"
                    >
                      {qrCopied ? "Copied ✓" : "Copy"}
                    </button>
                    <a
                      href={`upi://pay?pa=${encodeURIComponent(paymentSettings.upi_id)}&pn=${encodeURIComponent(paymentSettings.account_name || 'Kanha Sarthi Foundation')}&am=${totalAmount}&cu=INR`}
                      className="px-3 py-1.5 bg-[#1E4D2B] text-white rounded-lg text-[11px] font-bold"
                    >
                      Open UPI App ↗
                    </a>
                  </div>
                </div>
              )}

              <p className="text-[11px] text-gray-500 dark:text-zinc-400 mb-4 leading-relaxed">
                {paymentSettings.payment_instructions}
              </p>

              <form onSubmit={handleConfirmQrPayment} className="space-y-4">
                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 dark:text-zinc-300 mb-1.5">
                    UTR / UPI Transaction Reference ID <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={utrNumber}
                    onChange={(e) => setUtrNumber(e.target.value)}
                    placeholder="e.g. 412345678901 (12-digit UTR from payment app)"
                    className="w-full px-4 py-2.5 bg-gray-50 dark:bg-zinc-950 border border-gray-200 dark:border-zinc-800 rounded-xl text-sm font-mono focus:outline-none focus:ring-1 focus:ring-[#52c47c]"
                  />
                </div>

                <div>
                  <label className="block text-[10px] font-black uppercase tracking-wider text-gray-600 dark:text-zinc-300 mb-1.5">
                    Payment Screenshot <span className="text-zinc-400 font-normal lowercase">(optional)</span>
                  </label>
                  <div className="flex items-center gap-3">
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadQrScreenshot}
                      className="block w-full text-xs text-zinc-500 file:mr-3 file:py-2 file:px-3 file:rounded-lg file:border-0 file:text-xs file:font-bold file:bg-zinc-200 dark:file:bg-zinc-800 file:text-gray-800 dark:file:text-zinc-200 cursor-pointer"
                    />
                    {isUploadingQrProof && (
                      <span className="text-xs text-amber-500 font-bold shrink-0 animate-pulse">Uploading...</span>
                    )}
                    {qrScreenshotUrl && (
                      <a href={qrScreenshotUrl} target="_blank" rel="noreferrer" className="text-xs font-bold text-emerald-500 shrink-0 hover:underline">
                        ✓ Attached
                      </a>
                    )}
                  </div>
                </div>

                {errorMsg && (
                  <div className="p-3 bg-red-500/10 border border-red-500/30 rounded-xl text-xs font-bold text-red-500">
                    {errorMsg}
                  </div>
                )}

                <div className="flex gap-3 pt-2">
                  <button
                    type="button"
                    onClick={() => setIsQrModalOpen(false)}
                    disabled={isProcessing}
                    className="px-4 py-3 bg-gray-100 dark:bg-zinc-900 hover:bg-gray-200 dark:hover:bg-zinc-800 rounded-xl text-xs font-bold cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isProcessing || isUploadingQrProof}
                    className="flex-1 py-3 bg-[#1E4D2B] hover:bg-[#15381E] disabled:opacity-60 text-white rounded-xl text-xs font-black uppercase tracking-wider shadow-lg cursor-pointer"
                  >
                    {isProcessing ? "Confirming & Sending Email..." : "✅ Confirm Payment & Get Receipt"}
                  </button>
                </div>
              </form>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

    </div>
  );
}

export default function DonateCheckoutPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gray-50 dark:bg-[#07100b] flex items-center justify-center font-sans">
        <p className="text-emerald-500 font-bold uppercase tracking-wider text-xs">Loading donation checkout...</p>
      </div>
    }>
      <DonateCheckoutPageContent />
    </Suspense>
  );
}
