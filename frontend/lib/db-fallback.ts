import fs from 'fs';
import path from 'path';
import { supabaseAdmin } from './supabase';

// In-memory cache to guarantee ultra-fast, zero-delay reads across lambda/server lifecycles
const memoryFallbackCache: Record<string, any> = {};

export function getFallbackPath(fallbackFile: string): string {
  const cwd = process.cwd();
  let baseDir = cwd;
  if (path.basename(cwd) !== 'frontend' && fs.existsSync(path.join(cwd, 'frontend'))) {
    baseDir = path.join(cwd, 'frontend');
  }
  const fallbackPath = path.join(baseDir, 'data', fallbackFile);
  if (!fs.existsSync(path.dirname(fallbackPath))) {
    try {
      fs.mkdirSync(path.dirname(fallbackPath), { recursive: true });
    } catch {}
  }
  return fallbackPath;
}

/**
 * Universal cloud-safe fallback reader.
 * 1. Always downloads latest from Supabase Storage `uploads/data/${fallbackFile}` (cache-busted, prevents stale multi-Lambda overwrites).
 * 2. Falls back to in-memory cache if storage is temporarily unreachable.
 * 3. Falls back to local filesystem.
 * 4. Falls back to defaultData.
 */
export async function getResilientData<T = any>(fallbackFile: string, defaultData: T = [] as any): Promise<T> {
  const cacheKey = `data/${fallbackFile}`;
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || "https://cwpfhfcxpeqiihiqxqtu.supabase.co";
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

  // 1. Always try uncached authenticated Supabase Storage download first (single cloud source of truth across serverless instances)
  try {
    if (supabaseUrl && serviceKey) {
      const storageRes = await fetch(
        `${supabaseUrl}/storage/v1/object/authenticated/uploads/data/${fallbackFile}?t=${Date.now()}`,
        {
          method: 'GET',
          headers: {
            apikey: serviceKey,
            Authorization: `Bearer ${serviceKey}`,
            'Cache-Control': 'no-cache, no-store',
          },
          cache: 'no-store',
        }
      );

      if (storageRes.ok) {
        const text = await storageRes.text();
        const parsed = JSON.parse(text);
        if (parsed !== undefined && parsed !== null) {
          memoryFallbackCache[cacheKey] = parsed;
          return parsed as T;
        }
      }
    } else {
      const { data, error } = await supabaseAdmin.storage
        .from('uploads')
        .download(`data/${fallbackFile}`);

      if (!error && data) {
        const text = await data.text();
        const parsed = JSON.parse(text);
        if (parsed !== undefined && parsed !== null) {
          memoryFallbackCache[cacheKey] = parsed;
          return parsed as T;
        }
      }
    }
  } catch (storageErr) {
    // Non-fatal, continue to fallback layers
  }

  // 2. Fallback to in-memory cache ONLY if cloud storage was unavailable
  if (memoryFallbackCache[cacheKey]) {
    return memoryFallbackCache[cacheKey] as T;
  }

  // 3. Fallback to local JSON file
  try {
    const fallbackPath = getFallbackPath(fallbackFile);
    if (fs.existsSync(fallbackPath)) {
      const fileContent = fs.readFileSync(fallbackPath, 'utf-8');
      const parsed = JSON.parse(fileContent);
      if (parsed !== undefined && parsed !== null) {
        memoryFallbackCache[cacheKey] = parsed;
        // Asynchronously sync to Supabase Storage so future serverless requests have it
        saveResilientFallback(fallbackFile, parsed).catch(() => {});
        return parsed as T;
      }
    }
  } catch (fsErr) {
    // Non-fatal
  }

  return defaultData;
}

/**
 * Universal cloud-safe fallback writer.
 * Saves to memory cache, Supabase Storage (no-cache), and local file (if writable).
 */
export async function saveResilientFallback(fallbackFile: string, data: any): Promise<void> {
  const cacheKey = `data/${fallbackFile}`;
  memoryFallbackCache[cacheKey] = data;

  // 1. Save to Supabase Storage (cloud-persisted across all instances)
  try {
    const jsonBuffer = Buffer.from(JSON.stringify(data, null, 2), 'utf-8');
    await supabaseAdmin.storage
      .from('uploads')
      .upload(`data/${fallbackFile}`, jsonBuffer, {
        contentType: 'application/json',
        cacheControl: '0',
        upsert: true
      });
  } catch (storageErr: any) {
    console.warn(`Supabase storage fallback upload exception for data/${fallbackFile}:`, storageErr?.message || storageErr);
  }

  // 2. Safe local file write (wrapped in try-catch so EROFS on Vercel never crashes)
  try {
    const fallbackPath = getFallbackPath(fallbackFile);
    const dir = path.dirname(fallbackPath);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    fs.writeFileSync(fallbackPath, JSON.stringify(data, null, 2), 'utf-8');
  } catch (fsErr: any) {
    // Read-only filesystem warning (harmless because data is already in memory & Supabase Storage)
  }
}

interface ResilientOptions {
  table: string;
  idOrKey?: any;
  idField?: string;
  fallbackFile: string;
  bodyData?: any;
  email?: string;
}

export async function resilientDelete({
  table,
  idOrKey,
  idField = 'id',
  fallbackFile,
  email
}: ResilientOptions) {
  // 1. Attempt Supabase DB deletion if table exists
  try {
    const numericId = typeof idOrKey === 'number' ? idOrKey : parseInt(String(idOrKey), 10);
    if (!isNaN(numericId) && numericId <= 2147483647) {
      await supabaseAdmin.from(table).delete().eq(idField, idOrKey);
    } else if (idOrKey !== undefined && idOrKey !== null && idOrKey !== "") {
      await supabaseAdmin.from(table).delete().eq(idField, String(idOrKey));
    }
    if (email) {
      await supabaseAdmin.from(table).delete().eq('email', email.trim().toLowerCase());
    }
  } catch (dbErr) {
    // Fallback continues
  }

  // 2. Update cloud-safe fallback data
  try {
    let currentData: any = await getResilientData(fallbackFile, []);

    const matchesItem = (item: any) => {
      const matchId = (idOrKey !== undefined && idOrKey !== null && idOrKey !== "") && String(item[idField]) === String(idOrKey);
      const matchEmail = email && item.email && item.email.trim().toLowerCase() === email.trim().toLowerCase();
      return matchId || matchEmail;
    };

    if (Array.isArray(currentData)) {
      currentData = currentData.filter((item: any) => !matchesItem(item));
    } else if (currentData && typeof currentData === 'object') {
      if (table === 'directors' && Array.isArray((currentData as any).directors)) {
        (currentData as any).directors = (currentData as any).directors.filter((item: any) => !matchesItem(item));
      } else if (table === 'volunteers' && Array.isArray((currentData as any).volunteers)) {
        (currentData as any).volunteers = (currentData as any).volunteers.filter((item: any) => !matchesItem(item));
      }
    }

    await saveResilientFallback(fallbackFile, currentData);
  } catch (err) {
    console.error(`Fallback deletion failed for ${fallbackFile}:`, err);
  }

  return { success: true };
}

export async function resilientPost({
  table,
  fallbackFile,
  bodyData,
  idField = 'id'
}: ResilientOptions) {
  let dbResult: any = null;
  let dbSucceeded = false;

  // 1. Attempt Supabase DB insert if table exists
  try {
    let supabaseData = { ...bodyData };
    if (table === 'volunteer_applications') {
      supabaseData.motivation = JSON.stringify({
        text: bodyData.motivation || "",
        profile_photo: bodyData.profile_photo || "",
        gender: bodyData.gender || "",
        ...(bodyData.id_card ? { id_card: bodyData.id_card } : {}),
      });
      delete supabaseData.terms_accepted;
      delete supabaseData.id_card;
    }

    let { data, error } = await supabaseAdmin
      .from(table)
      .insert([supabaseData])
      .select()
      .single();

    if (error && table === 'beneficiaries') {
      const noVerifyInsert: any = { ...supabaseData };
      delete noVerifyInsert.verification_status;
      delete noVerifyInsert.is_verified;
      delete noVerifyInsert.verified_by;
      delete noVerifyInsert.verified_at;
      delete noVerifyInsert.verification_notes;
      delete noVerifyInsert.added_by_role;
      delete noVerifyInsert.added_by_email;
      delete noVerifyInsert.added_by_name;
      delete noVerifyInsert.updated_at;

      const retryNoVerify = await supabaseAdmin
        .from(table)
        .insert([noVerifyInsert])
        .select()
        .single();
      data = retryNoVerify.data;
      error = retryNoVerify.error;

      if (error) {
        const legacyInsert = {
          father_name: supabaseData.father_name || supabaseData.parents_name || supabaseData.beneficiary_name || "",
          mother_name: supabaseData.mother_name || "",
          address: supabaseData.address || "",
          father_aadhar_number: supabaseData.father_aadhar_number || supabaseData.aadhar_number || "",
          father_aadhar_upload_url: supabaseData.father_aadhar_upload_url || supabaseData.aadhar_upload_url || "",
          mother_aadhar_number: supabaseData.mother_aadhar_number || "",
          mother_aadhar_upload_url: supabaseData.mother_aadhar_upload_url || "",
          children: supabaseData.children || [],
          causes_donated: supabaseData.causes_donated || [],
          donation_pic_url: supabaseData.donation_pic_url || "",
        };
        const retryLegacy = await supabaseAdmin
          .from(table)
          .insert([legacyInsert])
          .select()
          .single();
        data = retryLegacy.data;
        error = retryLegacy.error;
      }
    }

    if (error && table === 'volunteer_applications') {
      const safeVolInsert: any = {
        name: supabaseData.name || '',
        email: supabaseData.email || '',
        phone: supabaseData.phone || '',
        city: supabaseData.city || '',
        motivation: supabaseData.motivation || '',
        skills: supabaseData.skills || [],
        status: supabaseData.status || 'Pending',
        password: supabaseData.password || '',
      };
      const retryVol = await supabaseAdmin
        .from(table)
        .insert([safeVolInsert])
        .select()
        .single();
      data = retryVol.data;
      error = retryVol.error;
    }

    if (error && error.message?.includes('dob')) {
      const retryData = { ...supabaseData };
      delete retryData.dob;
      const retry = await supabaseAdmin
        .from(table)
        .insert([retryData])
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (!error && data) {
      dbResult = data;
      try {
        if (dbResult.motivation && String(dbResult.motivation).trim().startsWith('{')) {
          const parsed = JSON.parse(dbResult.motivation);
          dbResult.motivation = parsed.text || "";
          dbResult.profile_photo = parsed.profile_photo || "";
          dbResult.gender = parsed.gender || "";
          if (parsed.id_card) dbResult.id_card = parsed.id_card;
        }
      } catch (e) {}
      dbSucceeded = true;
    }
  } catch (dbErr: any) {
    // Non-fatal, continue to fallback
  }

  // 2. Sync to cloud-safe fallback data
  try {
    let currentData: any = await getResilientData(fallbackFile, []);

    const newRecord = {
      ...bodyData,
      [idField]: dbSucceeded && dbResult ? dbResult[idField] : (bodyData[idField] || Math.floor(Math.random() * 2000000000) + 1)
    };

    if (Array.isArray(currentData)) {
      const idx = currentData.findIndex((item: any) => String(item[idField]) === String(newRecord[idField]));
      if (idx !== -1) {
        currentData[idx] = { ...currentData[idx], ...newRecord };
      } else {
        currentData.push(newRecord);
      }
    } else if (currentData && typeof currentData === 'object') {
      if (table === 'directors' && Array.isArray((currentData as any).directors)) {
        (currentData as any).directors.push(newRecord);
      } else if (table === 'volunteers' && Array.isArray((currentData as any).volunteers)) {
        (currentData as any).volunteers.push(newRecord);
      }
    }

    await saveResilientFallback(fallbackFile, currentData);
    return { success: true, item: newRecord };
  } catch (err: any) {
    console.error(`Fallback insert failed for ${fallbackFile}:`, err);
    return { success: true, item: dbResult || bodyData };
  }
}

export async function resilientPut({
  table,
  idOrKey,
  idField = 'id',
  fallbackFile,
  bodyData
}: ResilientOptions) {
  let dbResult: any = null;
  let dbSucceeded = false;

  // 1. Attempt Supabase DB update if table exists
  try {
    let supabaseData = { ...bodyData };
    if (table === 'volunteer_applications') {
      supabaseData.motivation = JSON.stringify({
        text: bodyData.motivation || "",
        profile_photo: bodyData.profile_photo || "",
        gender: bodyData.gender || "",
        ...(bodyData.id_card ? { id_card: bodyData.id_card } : {}),
      });
      delete supabaseData.terms_accepted;
      delete supabaseData.id_card;
    }

    let { data, error } = await supabaseAdmin
      .from(table)
      .update(supabaseData)
      .eq(idField, idOrKey)
      .select()
      .single();

    if (error && table === 'beneficiaries') {
      const noVerifyUpdate: any = { ...supabaseData };
      delete noVerifyUpdate.verification_status;
      delete noVerifyUpdate.is_verified;
      delete noVerifyUpdate.verified_by;
      delete noVerifyUpdate.verified_at;
      delete noVerifyUpdate.verification_notes;
      delete noVerifyUpdate.added_by_role;
      delete noVerifyUpdate.added_by_email;
      delete noVerifyUpdate.added_by_name;
      delete noVerifyUpdate.updated_at;

      const retryNoVerify = await supabaseAdmin
        .from(table)
        .update(noVerifyUpdate)
        .eq(idField, idOrKey)
        .select()
        .single();
      data = retryNoVerify.data;
      error = retryNoVerify.error;

      if (error) {
        const legacyUpdate = {
          father_name: supabaseData.father_name || supabaseData.parents_name || supabaseData.beneficiary_name || "",
          mother_name: supabaseData.mother_name || "",
          address: supabaseData.address || "",
          father_aadhar_number: supabaseData.father_aadhar_number || supabaseData.aadhar_number || "",
          father_aadhar_upload_url: supabaseData.father_aadhar_upload_url || supabaseData.aadhar_upload_url || "",
          mother_aadhar_number: supabaseData.mother_aadhar_number || "",
          mother_aadhar_upload_url: supabaseData.mother_aadhar_upload_url || "",
          children: supabaseData.children || [],
          causes_donated: supabaseData.causes_donated || [],
          donation_pic_url: supabaseData.donation_pic_url || "",
        };
        const retryLegacy = await supabaseAdmin
          .from(table)
          .update(legacyUpdate)
          .eq(idField, idOrKey)
          .select()
          .single();
        data = retryLegacy.data;
        error = retryLegacy.error;
      }
    }

    if (error && table === 'volunteer_applications') {
      const safeVolUpdate: any = {
        ...(supabaseData.name !== undefined ? { name: supabaseData.name } : {}),
        ...(supabaseData.email !== undefined ? { email: supabaseData.email } : {}),
        ...(supabaseData.phone !== undefined ? { phone: supabaseData.phone } : {}),
        ...(supabaseData.city !== undefined ? { city: supabaseData.city } : {}),
        ...(supabaseData.motivation !== undefined ? { motivation: supabaseData.motivation } : {}),
        ...(supabaseData.skills !== undefined ? { skills: supabaseData.skills } : {}),
        ...(supabaseData.status !== undefined ? { status: supabaseData.status } : {}),
        ...(supabaseData.password !== undefined ? { password: supabaseData.password } : {}),
      };
      let retryVol = await supabaseAdmin
        .from(table)
        .update(safeVolUpdate)
        .eq(idField, idOrKey)
        .select()
        .single();
      if ((retryVol.error || !retryVol.data) && supabaseData.email) {
        retryVol = await supabaseAdmin
          .from(table)
          .update(safeVolUpdate)
          .eq('email', String(supabaseData.email).trim().toLowerCase())
          .select()
          .single();
      }
      data = retryVol.data;
      error = retryVol.error;
    }

    if (error && error.message?.includes('dob')) {
      const retryData = { ...supabaseData };
      delete retryData.dob;
      const retry = await supabaseAdmin
        .from(table)
        .update(retryData)
        .eq(idField, idOrKey)
        .select()
        .single();
      data = retry.data;
      error = retry.error;
    }

    if (!error && data) {
      dbResult = data;
      try {
        if (dbResult.motivation && String(dbResult.motivation).trim().startsWith('{')) {
          const parsed = JSON.parse(dbResult.motivation);
          dbResult.motivation = parsed.text || "";
          dbResult.profile_photo = parsed.profile_photo || "";
          dbResult.gender = parsed.gender || "";
          if (parsed.id_card) dbResult.id_card = parsed.id_card;
        }
      } catch (e) {}
      dbSucceeded = true;
    }
  } catch (dbErr: any) {
    // Non-fatal, continue to fallback
  }

  // 2. Sync to cloud-safe fallback data
  try {
    let currentData: any = await getResilientData(fallbackFile, []);

    const updatedItem = { ...bodyData, [idField]: idOrKey };
    let returnedItem = dbResult ? { ...dbResult, ...updatedItem } : updatedItem;

    if (Array.isArray(currentData)) {
      const idx = currentData.findIndex((item: any) => String(item[idField]) === String(idOrKey));
      if (idx !== -1) {
        currentData[idx] = { ...currentData[idx], ...bodyData };
        returnedItem = currentData[idx];
      } else {
        currentData.push(returnedItem);
      }
    } else if (currentData && typeof currentData === 'object') {
      if (table === 'directors' && Array.isArray((currentData as any).directors)) {
        const idx = (currentData as any).directors.findIndex((item: any) => String(item[idField]) === String(idOrKey));
        if (idx !== -1) {
          (currentData as any).directors[idx] = { ...(currentData as any).directors[idx], ...bodyData };
          returnedItem = (currentData as any).directors[idx];
        }
      } else if (table === 'volunteers' && Array.isArray((currentData as any).volunteers)) {
        const idx = (currentData as any).volunteers.findIndex((item: any) => String(item[idField]) === String(idOrKey));
        if (idx !== -1) {
          (currentData as any).volunteers[idx] = { ...(currentData as any).volunteers[idx], ...bodyData };
          returnedItem = (currentData as any).volunteers[idx];
        }
      }
    }

    await saveResilientFallback(fallbackFile, currentData);
    return { success: true, item: returnedItem };
  } catch (err: any) {
    console.error(`Fallback update failed for ${fallbackFile}:`, err);
    return { success: true, item: dbResult || { ...bodyData, [idField]: idOrKey } };
  }
}

export interface MemberSyncInput {
  previousName?: string;
  name?: string;
  previousEmail?: string;
  email?: string;
  phone?: string;
  city?: string;
  role?: string;
  image?: string;
  quote?: string;
  gender?: string;
  dob?: string;
  volunteerAppId?: number | string;
  highlightType?: 'directors' | 'volunteers';
  upsertVolunteerHighlight?: boolean;
}

const DEFAULT_HIGHLIGHT_AVATAR =
  "https://images.unsplash.com/photo-1535713875002-d1d0cf377fde?w=150&auto=format&fit=crop&q=80";

/**
 * Synchronizes member profile photos and core details across Highlights (Directors + Volunteers),
 * Volunteer Applications (including ID cards), Admin/User accounts, Star Volunteers, and Event rosters.
 */
export async function syncMemberAcrossStores(input: MemberSyncInput) {
  const cleanName = (input.name || "").trim();
  const cleanPrevName = (input.previousName || "").trim();
  const cleanEmail = (input.email || "").trim().toLowerCase();
  const cleanPrevEmail = (input.previousEmail || "").trim().toLowerCase();

  let cleanQuote = (input.quote || "").trim();
  let cleanImage = (input.image || "").trim();
  let cleanGender = (input.gender || "").trim();

  if (cleanQuote.startsWith('{')) {
    try {
      const parsed = JSON.parse(cleanQuote);
      cleanQuote = (parsed.text || "").trim();
      if (!cleanImage && parsed.profile_photo) cleanImage = String(parsed.profile_photo).trim();
      if (!cleanGender && parsed.gender) cleanGender = String(parsed.gender).trim();
    } catch {}
  }

  const nameSet = new Set(
    [cleanName, cleanPrevName].map((s) => s.toLowerCase()).filter(Boolean)
  );
  const emailSet = new Set(
    [cleanEmail, cleanPrevEmail].filter(Boolean)
  );

  const matchesByNameOrEmail = (rec: any, extraNameField?: string) => {
    if (!rec || typeof rec !== 'object') return false;
    const recEmail = String(rec.email || "").trim().toLowerCase();
    if (recEmail && emailSet.has(recEmail)) return true;
    const recName = String(rec[extraNameField || 'name'] || rec.name || rec.username || "")
      .trim()
      .toLowerCase();
    if (recName && nameSet.has(recName)) return true;
    return false;
  };

  // 1. Sync about_highlights.json (BOTH directors & volunteers) + Supabase directors/volunteers
  try {
    const highlightsData: any = await getResilientData('about_highlights.json', {
      directors: [],
      volunteers: [],
    });
    const dirs: any[] = Array.isArray(highlightsData?.directors) ? [...highlightsData.directors] : [];
    const vols: any[] = Array.isArray(highlightsData?.volunteers) ? [...highlightsData.volunteers] : [];
    let hlChanged = false;

    const updateHighlightList = async (list: any[], tableName: 'directors' | 'volunteers') => {
      for (let i = 0; i < list.length; i++) {
        const item = list[i];
        if (!matchesByNameOrEmail(item)) continue;
        const patch: any = {};
        if (cleanName) patch.name = cleanName;
        if (cleanImage) patch.image = cleanImage;
        if (cleanQuote && cleanQuote !== "Proud to be a volunteer at Kanha Sarthi Foundation!") {
          patch.quote = cleanQuote;
        }
        if (input.highlightType === tableName && input.role) {
          patch.role = input.role.trim();
        }
        if (Object.keys(patch).length > 0) {
          list[i] = { ...item, ...patch };
          hlChanged = true;
          try {
            if (typeof item.id === 'number') {
              await supabaseAdmin.from(tableName).update(patch).eq('id', item.id);
            }
          } catch {}
        }
      }
    };

    await updateHighlightList(dirs, 'directors');
    await updateHighlightList(vols, 'volunteers');

    // Also update any matching Supabase director/volunteer rows by previous/current name
    for (const tableName of ['directors', 'volunteers'] as const) {
      for (const lookupName of Array.from(nameSet)) {
        try {
          const { data: existingRows } = await supabaseAdmin
            .from(tableName)
            .select('*')
            .ilike('name', lookupName);
          if (Array.isArray(existingRows)) {
            for (const row of existingRows) {
              const patch: any = {};
              if (cleanName) patch.name = cleanName;
              if (cleanImage) patch.image = cleanImage;
              if (cleanQuote && cleanQuote !== "Proud to be a volunteer at Kanha Sarthi Foundation!") {
                patch.quote = cleanQuote;
              }
              if (input.highlightType === tableName && input.role) {
                patch.role = input.role.trim();
              }
              if (Object.keys(patch).length > 0) {
                await supabaseAdmin.from(tableName).update(patch).eq('id', row.id);
              }
            }
          }
        } catch {}
      }
    }

    // If upsertVolunteerHighlight is requested (e.g. Approved volunteer), insert into volunteers highlight if absent
    if (input.upsertVolunteerHighlight && cleanName) {
      const existsInVols = vols.some((v) => matchesByNameOrEmail(v));
      if (!existsInVols) {
        const finalImg = cleanImage || DEFAULT_HIGHLIGHT_AVATAR;
        const finalQuote = cleanQuote || "Proud to be a volunteer at Kanha Sarthi Foundation!";
        const roleLabel = (input.role || "Volunteer").trim();
        let newId: number = Math.floor(Math.random() * 2000000000) + 1;
        try {
          const { data: inserted } = await supabaseAdmin
            .from('volunteers')
            .insert([{ name: cleanName, role: roleLabel, image: finalImg, quote: finalQuote }])
            .select()
            .single();
          if (inserted?.id) newId = inserted.id;
        } catch {}
        vols.push({
          id: newId,
          name: cleanName,
          role: roleLabel,
          image: finalImg,
          quote: finalQuote,
        });
        hlChanged = true;
      }
    }

    if (hlChanged) {
      await saveResilientFallback('about_highlights.json', {
        ...highlightsData,
        directors: dirs,
        volunteers: vols,
      });
    }
  } catch (e) {
    console.warn("syncMemberAcrossStores (highlights) error:", e);
  }

  // 2. Sync volunteer_applications.json + Supabase volunteer_applications
  try {
    const localApps = await getResilientData<any[]>('volunteer_applications.json', []);
    if (Array.isArray(localApps)) {
      let appsChanged = false;
      const updatedApps = localApps.map((app) => {
        const matchedById =
          input.volunteerAppId !== undefined &&
          input.volunteerAppId !== null &&
          String(app.id) === String(input.volunteerAppId);
        if (!matchedById && !matchesByNameOrEmail(app)) return app;

        const nextApp: any = { ...app };
        if (cleanName) nextApp.name = cleanName;
        if (cleanEmail) nextApp.email = cleanEmail;
        if (input.phone !== undefined && input.phone.trim()) nextApp.phone = input.phone.trim();
        if (input.city !== undefined && input.city.trim()) nextApp.city = input.city.trim();
        if (cleanGender) nextApp.gender = cleanGender;
        if (input.dob !== undefined && input.dob.trim()) nextApp.dob = input.dob.trim();
        if (cleanImage) nextApp.profile_photo = cleanImage;
        if (
          cleanQuote &&
          cleanQuote !== "Proud to be a volunteer at Kanha Sarthi Foundation!" &&
          cleanQuote !== "Created/Approved by Admin" &&
          cleanQuote !== "Role updated by Admin"
        ) {
          nextApp.motivation = cleanQuote;
        }
        if (nextApp.id_card && typeof nextApp.id_card === 'object') {
          nextApp.id_card = {
            ...nextApp.id_card,
            ...(cleanName ? { name: cleanName } : {}),
            ...(cleanImage ? { photo: cleanImage } : {}),
            ...(input.phone && input.phone.trim() ? { phone: input.phone.trim() } : {}),
          };
        }
        appsChanged = true;

        // Best-effort Supabase sync for this application
        (async () => {
          try {
            if (app.id && typeof app.id === 'number' && app.id <= 2147483647) {
              const packedMotivation = JSON.stringify({
                text: nextApp.motivation || "",
                profile_photo: nextApp.profile_photo || "",
                gender: nextApp.gender || "",
                ...(nextApp.id_card ? { id_card: nextApp.id_card } : {}),
              });
              await supabaseAdmin
                .from('volunteer_applications')
                .update({
                  name: nextApp.name,
                  email: nextApp.email,
                  phone: nextApp.phone,
                  city: nextApp.city,
                  motivation: packedMotivation,
                  ...(nextApp.dob ? { dob: nextApp.dob } : {}),
                })
                .eq('id', app.id);
            }
          } catch {}
        })();

        return nextApp;
      });

      if (appsChanged) {
        await saveResilientFallback('volunteer_applications.json', updatedApps);
      }
    }
  } catch (e) {
    console.warn("syncMemberAcrossStores (volunteer_applications) error:", e);
  }

  // 3. Sync admin_users.json & users.json
  for (const filename of ['admin_users.json', 'users.json'] as const) {
    try {
      const list = await getResilientData<any[]>(filename, []);
      if (Array.isArray(list) && list.length > 0) {
        let changed = false;
        const nextList = list.map((u) => {
          if (!matchesByNameOrEmail(u, 'username')) return u;
          changed = true;
          return {
            ...u,
            ...(cleanName ? { username: cleanName } : {}),
            ...(cleanImage ? { avatar: cleanImage } : {}),
            ...(input.phone && input.phone.trim() ? { phone: input.phone.trim() } : {}),
            ...(cleanGender ? { gender: cleanGender } : {}),
            ...(input.dob && input.dob.trim() ? { dob: input.dob.trim() } : {}),
          };
        });
        if (changed) {
          await saveResilientFallback(filename, nextList);
        }
      }
    } catch {}
  }

  // 4. Sync star_volunteers.json
  try {
    const stars = await getResilientData<any[]>('star_volunteers.json', []);
    if (Array.isArray(stars) && stars.length > 0) {
      let starsChanged = false;
      const nextStars = stars.map((s) => {
        const matchId =
          input.volunteerAppId !== undefined &&
          s.volunteer_id !== undefined &&
          String(s.volunteer_id) === String(input.volunteerAppId);
        if (!matchId && !matchesByNameOrEmail(s)) return s;
        starsChanged = true;
        return {
          ...s,
          ...(cleanName ? { name: cleanName } : {}),
          ...(cleanImage ? { profile_photo: cleanImage } : {}),
          ...(cleanEmail ? { email: cleanEmail } : {}),
          ...(input.phone && input.phone.trim() ? { phone: input.phone.trim() } : {}),
          ...(cleanGender ? { gender: cleanGender } : {}),
        };
      });
      if (starsChanged) {
        await saveResilientFallback('star_volunteers.json', nextStars);
      }
    }
  } catch {}

  // 5. Sync events.json assigned_members avatars/names
  try {
    const events = await getResilientData<any[]>('events.json', []);
    if (Array.isArray(events) && events.length > 0) {
      let eventsChanged = false;
      const nextEvents = events.map((ev) => {
        if (!Array.isArray(ev?.assigned_members) || ev.assigned_members.length === 0) return ev;
        let membersChanged = false;
        const nextMembers = ev.assigned_members.map((m: any) => {
          const matchVolId =
            input.volunteerAppId !== undefined &&
            m.volunteer_id !== undefined &&
            String(m.volunteer_id) === String(input.volunteerAppId);
          if (!matchVolId && !matchesByNameOrEmail(m)) return m;
          membersChanged = true;
          return {
            ...m,
            ...(cleanName ? { name: cleanName } : {}),
            ...(cleanImage ? { avatar: cleanImage } : {}),
            ...(cleanEmail ? { email: cleanEmail } : {}),
            ...(input.phone && input.phone.trim() ? { phone: input.phone.trim() } : {}),
            ...(input.role && input.role.trim() ? { role: input.role.trim() } : {}),
          };
        });
        if (membersChanged) {
          eventsChanged = true;
          return { ...ev, assigned_members: nextMembers };
        }
        return ev;
      });
      if (eventsChanged) {
        await saveResilientFallback('events.json', nextEvents);
      }
    }
  } catch {}
}

export async function syncVolunteerToHighlights(app: {
  name: string;
  previousName?: string;
  email?: string;
  phone?: string;
  city?: string;
  dob?: string;
  motivation?: string;
  profile_photo?: string;
  gender?: string;
  id?: number | string;
}) {
  await syncMemberAcrossStores({
    previousName: app.previousName,
    name: app.name,
    email: app.email,
    phone: app.phone,
    city: app.city,
    dob: app.dob,
    quote: app.motivation,
    image: app.profile_photo,
    gender: app.gender,
    volunteerAppId: app.id,
    upsertVolunteerHighlight: true,
  });
}
