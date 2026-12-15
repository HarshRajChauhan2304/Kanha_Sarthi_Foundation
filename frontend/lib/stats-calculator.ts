import fs from 'fs';
import path from 'path';
import { supabaseAdmin } from '@/lib/supabase';
import { getFallbackPath, getResilientData, saveResilientFallback } from '@/lib/db-fallback';

export interface StatsRibbonBreakdown {
  donations: {
    confirmedCount: number;
    totalAmount: number;
    uniqueDonors: number;
    birthday: number;
    meals: number;
    studykit: number;
    lives: number;
  };
  beneficiaries: {
    totalRecords: number;
    verifiedRecords: number;
    pendingRecords: number;
    verifiedPeopleCount: number;
    birthday: number;
    meals: number;
    studykit: number;
    generalLives: number;
  };
  mapped: {
    raised: number;
    donors: number;
    birthday: number;
    meals: number;
    studykit: number;
    lives: number;
  };
}

function normalizeBenVerification(b: any): 'Pending' | 'Verified' | 'Rejected' {
  const raw = String(b?.verification_status || '').trim().toLowerCase();
  if (raw === 'verified' || raw === 'approved') return 'Verified';
  if (raw === 'rejected') return 'Rejected';
  if (raw === 'pending') return 'Pending';
  if (b?.is_verified === true) return 'Verified';
  if (b?.is_verified === false || String(b?.added_by_role || '').toLowerCase() === 'volunteer') {
    return 'Pending';
  }
  return 'Verified';
}

function mergeById(primary: any[], secondary: any[]): any[] {
  const map = new Map<string, any>();
  for (const item of Array.isArray(secondary) ? secondary : []) {
    if (item && item.id !== undefined && item.id !== null) {
      map.set(String(item.id), item);
    }
  }
  for (const item of Array.isArray(primary) ? primary : []) {
    if (item && item.id !== undefined && item.id !== null) {
      const prev = map.get(String(item.id)) || {};
      map.set(String(item.id), { ...prev, ...item });
    }
  }
  return Array.from(map.values());
}

export function isConfirmedDonation(d: any): boolean {
  if (!d) return false;
  const st = String(d.payment_status || '').trim().toUpperCase();
  if (!st) return true;
  return st === 'SUCCESS' || st === 'PAID' || st === 'COMPLETED' || st === 'VERIFIED' || st === 'APPROVED';
}

export async function loadMergedDonations(overrideDonations?: any[]): Promise<any[]> {
  if (Array.isArray(overrideDonations)) return overrideDonations;
  let dbRows: any[] = [];
  try {
    const { data, error } = await supabaseAdmin
      .from('donations')
      .select('*')
      .order('id', { ascending: true });
    if (!error && Array.isArray(data)) dbRows = data;
  } catch {}
  const resRows = await getResilientData<any[]>('donations.json', []);
  return mergeById(dbRows, Array.isArray(resRows) ? resRows : []);
}

async function loadBeneficiaries(overrideBeneficiaries?: any[]): Promise<any[]> {
  if (Array.isArray(overrideBeneficiaries)) return overrideBeneficiaries;
  let dbRows: any[] = [];
  try {
    const { data, error } = await supabaseAdmin.from('beneficiaries').select('*');
    if (!error && Array.isArray(data)) dbRows = data;
  } catch {}
  const resRows = await getResilientData<any[]>('beneficiaries.json', []);
  return mergeById(dbRows, Array.isArray(resRows) ? resRows : []);
}

export async function calculateAndSyncStatsCards(options?: {
  donationsOverride?: any[];
  beneficiariesOverride?: any[];
}): Promise<{ cards: any[]; breakdown: StatsRibbonBreakdown }> {
  const [donations, beneficiaries, events, cards] = await Promise.all([
    loadMergedDonations(options?.donationsOverride),
    loadBeneficiaries(options?.beneficiariesOverride),
    getResilientData<any[]>('events.json', []),
    getResilientData<any[]>('stats_cards.json', []),
  ]);

  // Map linked events by beneficiary_id so event causes also enrich beneficiary impact
  const eventCausesByBenId = new Map<string, string[]>();
  if (Array.isArray(events)) {
    for (const ev of events) {
      const ids = Array.isArray(ev?.report?.beneficiary_ids) ? ev.report.beneficiary_ids : [];
      const causesCovered = Array.isArray(ev?.report?.causes_covered) ? ev.report.causes_covered : [];
      for (const bid of ids) {
        const key = String(bid);
        const existing = eventCausesByBenId.get(key) || [];
        eventCausesByBenId.set(key, [...existing, ...causesCovered, ev?.category || '', ev?.title || '']);
      }
    }
  }

  // 1. Aggregate confirmed donations
  let totalAmount = 0;
  let confirmedDonationCount = 0;
  let donBirthday = 0;
  let donMeals = 0;
  let donLives = 0;
  let donStudykit = 0;
  const donorKeys = new Set<string>();

  for (const d of donations) {
    if (!isConfirmedDonation(d)) continue;

    confirmedDonationCount += 1;
    const clean = d.amount ? String(d.amount).replace(/[^\d.]/g, '') : '0';
    const amt = parseFloat(clean) || 0;
    totalAmount += amt;

    const donorIdentity =
      String(d.email || '').trim().toLowerCase() ||
      String(d.phone || '').replace(/[^0-9]/g, '').slice(-10) ||
      String(d.name || '').trim().toLowerCase();
    if (donorIdentity) donorKeys.add(donorIdentity);

    let parsedBirthday = 0;
    let parsedMeals = 0;
    let parsedLives = 0;
    let parsedStudykit = 0;
    let hasMetaMetrics = false;

    if (d.time && String(d.time).includes('|')) {
      try {
        const meta = JSON.parse(String(d.time).split('|')[1]);
        if (
          meta &&
          (meta.meals !== undefined ||
            meta.lives !== undefined ||
            meta.studykit !== undefined ||
            meta.birthday !== undefined)
        ) {
          let pb = Number(meta.birthday) || 0;
          if (pb >= 600) {
            pb = Math.round(pb / 1200) || 1;
          }
          parsedBirthday = pb;
          parsedMeals = Number(meta.meals) || 0;
          parsedLives = Number(meta.lives) || 0;
          parsedStudykit = Number(meta.studykit) || 0;
          hasMetaMetrics = true;
        }
      } catch {}
    }

    if (!hasMetaMetrics) {
      const donationFor = String(d.donation_for || '').toLowerCase();
      if (
        donationFor.includes('birthday') ||
        donationFor.includes('celebration') ||
        donationFor.includes('anniversary')
      ) {
        parsedBirthday = amt >= 600 ? Math.round(amt / 1200) || 1 : 1;
      }
      if (
        donationFor.includes('thali') ||
        donationFor.includes('meals') ||
        donationFor.includes('feed') ||
        donationFor.includes('cows') ||
        donationFor.includes('dogs') ||
        donationFor.includes('chara') ||
        donationFor.includes('fodder') ||
        donationFor.includes('food')
      ) {
        parsedMeals = Math.round(amt / 30);
      }
      if (
        donationFor.includes('study') ||
        donationFor.includes('notebook') ||
        (donationFor.includes('kit') &&
          (donationFor.includes('study') ||
            donationFor.includes('school') ||
            donationFor.includes('education')))
      ) {
        parsedStudykit = Math.round(amt / 150);
      }
      if (
        donationFor.includes('women') ||
        donationFor.includes('hygiene') ||
        donationFor.includes('menstrual') ||
        donationFor.includes('pad') ||
        donationFor.includes('girl') ||
        donationFor.includes('child') ||
        donationFor.includes('care') ||
        donationFor.includes('water') ||
        donationFor.includes('healthcare') ||
        donationFor.includes('education')
      ) {
        parsedLives = Math.round(amt / 50);
      }
    }

    donBirthday += parsedBirthday;
    donMeals += parsedMeals;
    donLives += parsedLives;
    donStudykit += parsedStudykit;
  }

  // 2. Aggregate verified beneficiaries & their causes / handovers
  let verifiedRecords = 0;
  let pendingRecords = 0;
  let verifiedPeopleCount = 0;
  let benBirthday = 0;
  let benMeals = 0;
  let benStudykit = 0;
  let benGeneralLives = 0;

  for (const b of beneficiaries) {
    if (!b) continue;
    const vStatus = normalizeBenVerification(b);
    if (vStatus === 'Pending') {
      pendingRecords += 1;
      continue;
    }
    if (vStatus === 'Rejected') continue;

    verifiedRecords += 1;
    const childrenArr = Array.isArray(b.children) ? b.children.filter((c: any) => c?.name) : [];
    const headCount = Math.max(1, childrenArr.length || 1);
    const handoverCount = Math.max(
      1,
      Array.isArray(b.benefit_records) && b.benefit_records.length > 0
        ? b.benefit_records.length
        : Array.isArray(b.donation_pics) && b.donation_pics.length > 0
        ? b.donation_pics.length
        : 0
    );

    verifiedPeopleCount += headCount;

    const causeText = [
      b.cause_type || '',
      b.cause_title || '',
      ...(Array.isArray(b.causes_donated) ? b.causes_donated : []),
      ...(Array.isArray(b.benefit_records) ? b.benefit_records.map((r: any) => `${r?.cause || ''} ${r?.note || ''}`) : []),
      ...(eventCausesByBenId.get(String(b.id)) || []),
    ]
      .join(' ')
      .toLowerCase();

    const isBirthday =
      String(b.cause_type || '').toLowerCase() === 'birthday' ||
      causeText.includes('birthday') ||
      causeText.includes('celebration') ||
      causeText.includes('anniversary');

    const isMeals =
      String(b.cause_type || '').toLowerCase() === 'food' ||
      causeText.includes('food') ||
      causeText.includes('meal') ||
      causeText.includes('thali') ||
      causeText.includes('ration') ||
      causeText.includes('feed');

    const isStudyKit =
      String(b.cause_type || '').toLowerCase() === 'studykit' ||
      causeText.includes('study') ||
      causeText.includes('kit') ||
      causeText.includes('education') ||
      causeText.includes('school') ||
      causeText.includes('student') ||
      causeText.includes('notebook');

    if (isBirthday) benBirthday += handoverCount;
    if (isMeals) benMeals += headCount * handoverCount;
    if (isStudyKit) benStudykit += headCount * handoverCount;
    if (!isBirthday && !isMeals && !isStudyKit) {
      benGeneralLives += headCount * handoverCount;
    } else if (
      String(b.cause_type || '').toLowerCase() === 'women_care' ||
      causeText.includes('women') ||
      causeText.includes('care') ||
      causeText.includes('health')
    ) {
      benGeneralLives += headCount;
    }
  }

  // 3. Map Donations + Verified Beneficiaries cleanly without double-counting online funded causes,
  // while ensuring verified ground beneficiaries automatically reflect whenever they exceed estimates.
  const mappedBirthday = Math.max(donBirthday, benBirthday);
  const mappedMeals = Math.max(donMeals, benMeals);
  const mappedStudykit = Math.max(donStudykit, benStudykit);
  const mappedGeneralLives = Math.max(donLives, benGeneralLives);
  const mappedLives = Math.max(
    mappedGeneralLives + mappedBirthday + mappedMeals + mappedStudykit,
    verifiedPeopleCount
  );

  const safeCards = Array.isArray(cards) ? cards : [];
  const updatedCards = safeCards.map((card: any) => {
    switch (card.category) {
      case 'raised':
        return { ...card, base_value: totalAmount };
      case 'donors':
        return { ...card, base_value: donorKeys.size };
      case 'birthday':
        return { ...card, base_value: mappedBirthday };
      case 'lives':
        return { ...card, base_value: mappedLives };
      case 'meals':
        return { ...card, base_value: mappedMeals };
      case 'studykit':
        return { ...card, base_value: mappedStudykit };
      default:
        return card;
    }
  });

  try {
    await saveResilientFallback('stats_cards.json', updatedCards);
    const localPath = getFallbackPath('stats_cards.json');
    fs.mkdirSync(path.dirname(localPath), { recursive: true });
    fs.writeFileSync(localPath, JSON.stringify(updatedCards, null, 2), 'utf-8');
  } catch (e) {
    console.warn('Could not persist stats_cards cache:', e);
  }

  return {
    cards: updatedCards,
    breakdown: {
      donations: {
        confirmedCount: confirmedDonationCount,
        totalAmount,
        uniqueDonors: donorKeys.size,
        birthday: donBirthday,
        meals: donMeals,
        studykit: donStudykit,
        lives: donLives,
      },
      beneficiaries: {
        totalRecords: beneficiaries.length,
        verifiedRecords,
        pendingRecords,
        verifiedPeopleCount,
        birthday: benBirthday,
        meals: benMeals,
        studykit: benStudykit,
        generalLives: benGeneralLives,
      },
      mapped: {
        raised: totalAmount,
        donors: donorKeys.size,
        birthday: mappedBirthday,
        meals: mappedMeals,
        studykit: mappedStudykit,
        lives: mappedLives,
      },
    },
  };
}
