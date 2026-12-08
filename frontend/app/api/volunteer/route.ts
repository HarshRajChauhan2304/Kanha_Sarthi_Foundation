import { NextResponse } from 'next/server';
import { supabaseAdmin } from '@/lib/supabase';
import fs from 'fs';
import path from 'path';
import { resilientDelete, resilientPost, resilientPut, syncMemberAcrossStores, getFallbackPath, getResilientData } from '@/lib/db-fallback';
import crypto from 'crypto';
import { hashPassword, sanitizeUser, sanitizeUsers } from '@/lib/security';
import { requireAuth, generateAuthToken, attachAuthCookies } from '@/lib/rbac';
import { resolveMemberAccess } from '@/lib/ngo-roles-server';
import { logAuditEvent } from '@/lib/audit-logger';
import { checkRateLimit, getClientIp } from '@/lib/rate-limiter';
import { revokeSessionsForEmail } from '@/lib/session-revocation';

// GET volunteer registrations (Protected: Admin gets all, Volunteer gets ONLY self)
export async function GET(request: Request) {
  const auth = await requireAuth(request, ['admin', 'volunteer']);
  if (!auth.authorized) {
    return NextResponse.json({ success: false, error: auth.error || 'Unauthorized' }, { status: auth.status });
  }
  const clientIp = getClientIp(request);
  let applications: any[] = [];
  let useFallback = false;

  // Load local JSON fallback data to merge or fallback to
  let localApps: any[] = [];
  try {
    const fallbackPath = getFallbackPath('volunteer_applications.json');
    if (fs.existsSync(fallbackPath)) {
      localApps = JSON.parse(fs.readFileSync(fallbackPath, 'utf-8'));
    }
  } catch (e) {
    console.error("Failed to read local fallback in GET:", e);
  }

  try {
    const { data, error } = await supabaseAdmin
      .from('volunteer_applications')
      .select('*')
      .order('id', { ascending: false });

    if (error || !data || data.length === 0) {
      useFallback = true;
    } else {
      applications = data.map((item: any) => {
        let newItem = { ...item };
        try {
          if (item.motivation && item.motivation.trim().startsWith('{')) {
            const parsed = JSON.parse(item.motivation);
            newItem.motivation = parsed.text || "";
            newItem.profile_photo = parsed.profile_photo || item.profile_photo || "";
            newItem.gender = parsed.gender || item.gender || "";
            if (parsed.id_card) newItem.id_card = parsed.id_card;
          }
        } catch (e) {}

        // Merge from local fallback if available to ensure schema additions like certificate exist
        const localMatch = localApps.find((la: any) => String(la.id) === String(item.id) || (la.email && item.email && la.email.trim().toLowerCase() === item.email.trim().toLowerCase()));
        if (localMatch) {
          newItem = { ...newItem, ...localMatch };
        }
        return newItem;
      });
    }
  } catch (err) {
    useFallback = true;
  }
  if (useFallback) {
    applications = localApps;
  }

function calculateEndDate(startDateStr: string, durationStr: string): string {
  const start = startDateStr ? new Date(startDateStr) : new Date();
  if (isNaN(start.getTime())) {
    const today = new Date();
    return calculateEndDate(today.toISOString().split('T')[0], durationStr);
  }

  const durationLower = (durationStr || '1 Month').toLowerCase();
  const end = new Date(start);

  const matchNum = durationLower.match(/\d+/);
  const num = matchNum ? parseInt(matchNum[0], 10) : 1;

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
}

  const todayStr = new Date().toISOString().split('T')[0]; // YYYY-MM-DD
  applications = applications.map((newItem: any) => {
    if (newItem.status === 'Approved') {
      if (!newItem.internship_start_date) {
        newItem.internship_start_date = newItem.created_at ? newItem.created_at.split('T')[0] : todayStr;
      }
      if (!newItem.internship_end_date) {
        newItem.internship_end_date = calculateEndDate(newItem.internship_start_date, newItem.internship_duration || '1 Month');
      }

      // Auto-generate certificate if completion date is reached and not already created
      if ((!newItem.certificate_url || newItem.certificate_url === '') && newItem.internship_end_date) {
        if (todayStr >= newItem.internship_end_date) {
          newItem.certificate_url = 'auto';
          newItem.certificate_issue_date = newItem.internship_end_date;

          // Asynchronously update local JSON fallback file and Supabase
          (async () => {
            try {
              const fallbackPath = getFallbackPath('volunteer_applications.json');
              if (fs.existsSync(fallbackPath)) {
                const fileContent = fs.readFileSync(fallbackPath, 'utf-8');
                const currentData = JSON.parse(fileContent);
                if (Array.isArray(currentData)) {
                  const idx = currentData.findIndex((item: any) => String(item.id) === String(newItem.id));
                  if (idx !== -1) {
                    currentData[idx].internship_start_date = newItem.internship_start_date;
                    currentData[idx].internship_end_date = newItem.internship_end_date;
                    currentData[idx].certificate_url = 'auto';
                    currentData[idx].certificate_issue_date = newItem.internship_end_date;
                    fs.writeFileSync(fallbackPath, JSON.stringify(currentData, null, 2), 'utf-8');
                  }
                }
              }
            } catch (e) {
              console.error("Auto-issue local JSON update failed:", e);
            }

            try {
              await supabaseAdmin
                .from('volunteer_applications')
                .update({
                  internship_start_date: newItem.internship_start_date,
                  internship_end_date: newItem.internship_end_date,
                  certificate_url: 'auto',
                  certificate_issue_date: newItem.internship_end_date
                })
                .eq('id', newItem.id);
            } catch (dbErr) {
              console.warn("Auto-issue Supabase update failed:", dbErr);
            }
          })();
        }
      }
    }
    return newItem;
  });

  let sanitized = sanitizeUsers(applications);
  if (auth.user?.role === 'volunteer') {
    const access = await resolveMemberAccess(auth.user);
    const canViewDirectory =
      access.hasPermission('manage_events') ||
      access.hasPermission('manage_id_cards') ||
      access.hasPermission('manage_volunteers') ||
      access.hasPermission('view_donations');
    if (!canViewDirectory) {
      sanitized = sanitized.filter(
        (v: any) =>
          String(v.id) === String(auth.user?.id) ||
          (v.email && v.email.trim().toLowerCase() === auth.user?.email.toLowerCase())
      );
    }
  }

  return NextResponse.json(sanitized);
}

// POST a new volunteer application (Public signup - strictly Pending, rate limited)
export async function POST(request: Request) {
  try {
    const clientIp = getClientIp(request);
    const rateCheck = checkRateLimit(`volunteer_apply:${clientIp}`, 5, 3600000);
    if (!rateCheck.allowed) {
      return NextResponse.json(
        { success: false, error: 'Too many registration attempts from your IP. Please try again later.' },
        { status: 429 }
      );
    }

    const body = await request.json();
    const { name, email, phone, city, motivation, skills, password, profile_photo, gender, dob, terms_accepted, aadhar_number, aadhar_upload_url, internship_duration } = body;

    if (!name || !email || !phone || !city || !dob || !skills || skills.length === 0) {
      return NextResponse.json({ success: false, error: "Please fill all required profile fields including Date of Birth." }, { status: 400 });
    }

    const hashedPassword = hashPassword(password && String(password).trim() ? String(password).trim() : crypto.randomBytes(24).toString('hex'));

    const result = await resilientPost({
      table: 'volunteer_applications',
      fallbackFile: 'volunteer_applications.json',
      bodyData: {
        name,
        email,
        phone,
        city,
        motivation: motivation || "",
        skills,
        status: "Pending",
        password: hashedPassword,
        profile_photo: profile_photo || "",
        gender: gender || "",
        dob: dob || "",
        terms_accepted: !!terms_accepted,
        aadhar_number: aadhar_number || "",
        aadhar_upload_url: aadhar_upload_url || "",
        internship_duration: internship_duration || "1 Month",
        certificate_url: "",
        certificate_issue_date: "",
        internship_start_date: "",
        internship_end_date: "",
        certificate_text: "",
        certificate_signature_name: "",
        certificate_signature_title: "",
        certificate_seal_text: "",
        certificate_signature_image_url: "",
        certificate_seal_image_url: ""
      }
    });

    if (result.success && result.item) {
      return NextResponse.json({ success: true, application: sanitizeUser(result.item) });
    }

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// PUT (Edit) an existing volunteer application
export async function PUT(request: Request) {
  try {
    const auth = await requireAuth(request, ['admin', 'volunteer']);
    if (!auth.authorized) {
      return NextResponse.json(
        { success: false, error: auth.error || "Authentication required." },
        { status: auth.status }
      );
    }

    const clientIp = getClientIp(request);
    const body = await request.json();
    const { id, name, email, phone, city, motivation, skills, status, password, profile_photo, gender, dob, terms_accepted, aadhar_number, aadhar_upload_url, internship_duration, certificate_url, certificate_issue_date, internship_start_date, internship_end_date, certificate_text, certificate_signature_name, certificate_signature_title, certificate_seal_text, certificate_signature_image_url, certificate_seal_image_url, id_card, ngo_role, custom_permissions } = body;

    if (!id || !name || !email || !phone || !city) {
      return NextResponse.json({ success: false, error: "Missing required fields" }, { status: 400 });
    }

    // IDOR Protection: If caller is Volunteer without privileged permissions, verify ownership
    const isVolunteer = auth.user?.role === 'volunteer';
    const access = await resolveMemberAccess(auth.user);
    const canManageIdCards = access.isAdmin || access.hasPermission('manage_id_cards');
    if (isVolunteer && !canManageIdCards) {
      const isOwner = String(auth.user?.id) === String(id) || auth.user?.email.toLowerCase() === email.toLowerCase();
      if (!isOwner) {
        logAuditEvent({
          eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
          severity: 'critical',
          actorEmail: auth.user?.email || 'unknown',
          actorRole: 'volunteer',
          ipAddress: clientIp,
          action: `Volunteer attempted to edit another volunteer record: ID ${id}`,
          status: 'BLOCKED'
        });
        return NextResponse.json({ success: false, error: "Forbidden: You cannot modify another volunteer's profile." }, { status: 403 });
      }
    }

    const existingApps = await getResilientData<any[]>('volunteer_applications.json', []);
    const previousRecord = Array.isArray(existingApps)
      ? existingApps.find((v) => String(v.id) === String(id))
      : null;

    // Prepare update payload: Volunteers CANNOT self-approve or issue certificates
    const updateBodyData: any = {
      name,
      email,
      phone,
      city,
      motivation: motivation || "",
      skills: skills || [],
      profile_photo: profile_photo || "",
      gender: gender || "",
      dob: dob || "",
      terms_accepted: terms_accepted === undefined ? true : !!terms_accepted,
      aadhar_number: aadhar_number || "",
      aadhar_upload_url: aadhar_upload_url || "",
      internship_duration: internship_duration || "1 Month",
    };

    if (password && password.trim()) {
      updateBodyData.password = hashPassword(password.trim());
    }

    // Admin-only fields (plus ID Card Studio authorized leaders)
    if (!isVolunteer) {
      updateBodyData.status = status || "Pending";
      if (ngo_role !== undefined) updateBodyData.ngo_role = ngo_role || "Volunteer";
      if (custom_permissions !== undefined) updateBodyData.custom_permissions = custom_permissions;
      updateBodyData.certificate_url = certificate_url || "";
      updateBodyData.certificate_issue_date = certificate_issue_date || "";
      updateBodyData.internship_start_date = internship_start_date || "";
      updateBodyData.internship_end_date = internship_end_date || "";
      updateBodyData.certificate_text = certificate_text || "";
      updateBodyData.certificate_signature_name = certificate_signature_name || "";
      updateBodyData.certificate_signature_title = certificate_signature_title || "";
      updateBodyData.certificate_seal_text = certificate_seal_text || "";
      updateBodyData.certificate_signature_image_url = certificate_signature_image_url || "";
      updateBodyData.certificate_seal_image_url = certificate_seal_image_url || "";
      if (id_card !== undefined) {
        updateBodyData.id_card = id_card;
      } else if (previousRecord?.id_card && (profile_photo || ngo_role)) {
        updateBodyData.id_card = {
          ...previousRecord.id_card,
          name: name || previousRecord.id_card.name,
          ...(profile_photo ? { photo: profile_photo } : {}),
          ...(ngo_role ? { role: ngo_role } : {}),
          phone: phone || previousRecord.id_card.phone,
        };
      }
    } else {
      if (previousRecord?.status) {
        updateBodyData.status = previousRecord.status;
      }
      if (canManageIdCards && id_card !== undefined) {
        updateBodyData.id_card = id_card;
      }
    }

    const result = await resilientPut({
      table: 'volunteer_applications',
      idOrKey: id,
      fallbackFile: 'volunteer_applications.json',
      bodyData: updateBodyData
    });

    logAuditEvent({
      eventType: 'VOLUNTEER_UPDATE',
      severity: 'info',
      actorEmail: auth.user?.email || email,
      actorRole: auth.user?.role || 'volunteer',
      ipAddress: clientIp,
      action: `Volunteer application updated (ID: ${id})`,
      status: 'SUCCESS'
    });

    if (result.success && result.item) {
      const effectivePhoto = (id_card?.photo || result.item.profile_photo || profile_photo || "").trim();
      if (!isVolunteer || result.item.status === 'Approved') {
        try {
          await syncMemberAcrossStores({
            previousName: previousRecord?.name,
            name: result.item.name,
            previousEmail: previousRecord?.email,
            email: result.item.email,
            phone: result.item.phone,
            city: result.item.city,
            gender: result.item.gender,
            dob: result.item.dob,
            quote: result.item.motivation,
            image: effectivePhoto,
            role: ngo_role || id_card?.role || previousRecord?.ngo_role || previousRecord?.id_card?.role || "Volunteer",
            volunteerAppId: result.item.id || id,
            upsertVolunteerHighlight: result.item.status === 'Approved',
          });
        } catch (e) {
          console.warn("Sync across stores failed in volunteer update route:", e);
        }
      }

      const pwdChanged = Boolean(password && password.trim());
      const effectiveStatus = result.item.status || previousRecord?.status || 'Approved';
      const statusDeactivated = !isVolunteer && effectiveStatus !== 'Approved';
      if (pwdChanged || statusDeactivated) {
        const revokedAt = await revokeSessionsForEmail(email);
        if (previousRecord?.email && previousRecord.email.toLowerCase() !== email.toLowerCase()) {
          await revokeSessionsForEmail(previousRecord.email);
        }
        if (isVolunteer && pwdChanged && effectiveStatus === 'Approved') {
          const freshVolToken = generateAuthToken({
            id: result.item.id || id,
            email: result.item.email || email,
            username: result.item.name || name,
            role: 'volunteer',
            issuedAt: revokedAt + 1,
          });
          const res = NextResponse.json({ success: true, application: sanitizeUser(result.item) });
          return attachAuthCookies(res, freshVolToken, 'volunteer');
        }
      }

      return NextResponse.json({ success: true, application: sanitizeUser(result.item) });
    }

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}

// DELETE a volunteer application (Admin Only)
export async function DELETE(request: Request) {
  const auth = await requireAuth(request, ['admin']);
  if (!auth.authorized) {
    const clientIp = getClientIp(request);
    logAuditEvent({
      eventType: 'UNAUTHORIZED_ACCESS_ATTEMPT',
      severity: 'critical',
      actorEmail: 'unknown',
      actorRole: 'unauthorized',
      ipAddress: clientIp,
      action: 'Unauthorized attempt to delete a volunteer application',
      status: 'BLOCKED'
    });
    return NextResponse.json(
      { success: false, error: auth.error || "Administrator privileges required to delete volunteer records." },
      { status: auth.status }
    );
  }
  try {
    const { searchParams } = new URL(request.url);
    const idStr = searchParams.get('id');
    let emailParam = searchParams.get('email') || undefined;
    if (!idStr && !emailParam) {
      return NextResponse.json({ success: false, error: "ID or email missing" }, { status: 400 });
    }

    const id = idStr ? (isNaN(parseInt(idStr, 10)) ? idStr : parseInt(idStr, 10)) : undefined;

    // Resolve email if missing
    if (!emailParam && id !== undefined) {
      try {
        const fallbackPath = getFallbackPath('volunteer_applications.json');
        if (fs.existsSync(fallbackPath)) {
          const local = JSON.parse(fs.readFileSync(fallbackPath, 'utf-8'));
          const found = local.find((a: any) => String(a.id) === String(id));
          if (found?.email) emailParam = found.email;
        }
      } catch (e) {}

      if (!emailParam) {
        try {
          const { data } = await supabaseAdmin.from('volunteer_applications').select('email').eq('id', id).maybeSingle();
          if (data?.email) emailParam = data.email;
        } catch (e) {}
      }
    }

    const result = await resilientDelete({
      table: 'volunteer_applications',
      idOrKey: id,
      fallbackFile: 'volunteer_applications.json',
      email: emailParam
    });

    return NextResponse.json(result);
  } catch (error: any) {
    return NextResponse.json({ success: false, error: error.message }, { status: 500 });
  }
}
