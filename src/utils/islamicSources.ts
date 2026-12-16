import { getSurahMeta } from '../data/surahNames';

export type QuranTranslationId = 'muhiuddin' | 'rwwad';

export interface QuranAyahItem {
  surahNumber: number;
  ayahNumber: number;
  surahNameBn: string;
  arabic: string;
  bangla: string;
}

export interface QuranSearchHit {
  surahNumber: number;
  ayahNumber: number;
  surahNameBn: string;
  bangla: string;
}

export interface HadeethCategory {
  id: string;
  title: string;
  hadeethsCount: number;
  parentId: string | null;
}

export interface HadeethListItem {
  id: string;
  title: string;
}

export interface HadeethListPage {
  items: HadeethListItem[];
  currentPage: number;
  lastPage: number;
  totalItems: number;
}

export interface HadeethDetail {
  id: string;
  title: string;
  hadeethBn: string;
  hadeethAr: string;
  attribution: string;
  grade: string;
  explanation: string;
}

const BANGLA_DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function parsePositiveInt(raw: string): number | null {
  const ascii = raw.replace(/[০-৯٠-٩]/g, (ch) => BANGLA_DIGIT_MAP[ch] ?? ch).trim();
  if (!/^\d+$/.test(ascii)) return null;
  const parsed = Number.parseInt(ascii, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
}

async function fetchJson<T>(url: string, timeoutMs = 10000): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new Error('OFFLINE');
  }
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  try {
    const response = await fetch(url, { signal: controller.signal });
    if (!response.ok) {
      const err = new Error(`HTTP_${response.status}`);
      (err as { status?: number }).status = response.status;
      throw err;
    }
    return (await response.json()) as T;
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') {
      throw new Error('TIMEOUT');
    }
    throw error;
  } finally {
    globalThis.clearTimeout(timer);
  }
}

export function formatLookupError(error: unknown): string {
  const msg = error instanceof Error ? error.message : String(error);
  if (msg === 'OFFLINE' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return 'ইন্টারনেট সংযোগ না থাকায় এখন অনলাইন থেকে খোঁজা যাচ্ছে না। ফোনের অ্যাপ থেকে কপি করে “স্মার্ট পেস্ট” ব্যবহার করুন।';
  }
  if (msg === 'TIMEOUT') {
    return 'সার্ভার থেকে উত্তর আসতে দেরি হচ্ছে। কিছুক্ষণ পর আবার চেষ্টা করুন।';
  }
  return 'তথ্য লোড করা যায়নি। ইন্টারনেট সংযোগ পরীক্ষা করে আবার চেষ্টা করুন।';
}

// In-memory caches to keep browsing snappy and respect public API rate limits
const quranSurahCache = new Map<string, QuranAyahItem[]>();
const quranSingleAyahCache = new Map<string, QuranAyahItem>();
let hadeethCategoriesCache: HadeethCategory[] | null = null;
const hadeethListCache = new Map<string, HadeethListPage>();
const hadeethDetailCache = new Map<string, HadeethDetail>();

interface AlQuranEditionAyah {
  numberInSurah: number;
  text: string;
}

interface AlQuranSurahResponse {
  data: Array<{
    ayahs: AlQuranEditionAyah[];
  }>;
}

interface AlQuranAyahResponse {
  data: Array<{
    text: string;
  }>;
}

interface QuranEncSuraResponse {
  result: Array<{
    aya: string;
    arabic_text: string;
    translation: string;
  }>;
}

interface QuranEncAyaResponse {
  result: {
    arabic_text: string;
    translation: string;
  };
}

export const MAX_AYAH_RANGE = 10;

const UTHMANI_BISMILLAH_PREFIX = 'بِسْمِ ٱللَّهِ ٱلرَّحْمَٰنِ ٱلرَّحِيمِ ';

function cleanAlQuranArabic(text: string, surahNumber: number, ayahNumber: number): string {
  const trimmed = (text || '').trim();
  if (surahNumber !== 1 && surahNumber !== 9 && ayahNumber === 1 && trimmed.startsWith(UTHMANI_BISMILLAH_PREFIX)) {
    return trimmed.slice(UTHMANI_BISMILLAH_PREFIX.length).trim();
  }
  return trimmed;
}

export async function fetchQuranAyahRange(
  surahNumber: number,
  fromAyah: number,
  toAyah: number,
  translation: QuranTranslationId
): Promise<QuranAyahItem[]> {
  const surah = getSurahMeta(surahNumber);
  if (!surah) {
    throw new Error('INVALID_SURAH');
  }

  const start = Math.max(1, Math.min(surah.ayahCount, fromAyah));
  const end = Math.max(start, Math.min(surah.ayahCount, toAyah, start + MAX_AYAH_RANGE - 1));

  // Fast single-ayah fetch (avoids downloading full 286-ayah surah for 1 verse)
  if (start === end) {
    const cacheKey = `${translation}:${surahNumber}:${start}`;
    const cached = quranSingleAyahCache.get(cacheKey);
    if (cached) return [cached];

    let item: QuranAyahItem;
    if (translation === 'rwwad') {
      const json = await fetchJson<QuranEncAyaResponse>(
        `https://quranenc.com/api/v1/translation/aya/bengali_rwwad/${surahNumber}/${start}`
      );
      item = {
        surahNumber,
        ayahNumber: start,
        surahNameBn: surah.nameBn,
        arabic: (json.result?.arabic_text || '').trim(),
        bangla: (json.result?.translation || '').trim(),
      };
    } else {
      const json = await fetchJson<AlQuranAyahResponse>(
        `https://api.alquran.cloud/v1/ayah/${surahNumber}:${start}/editions/quran-uthmani,bn.bengali`
      );
      item = {
        surahNumber,
        ayahNumber: start,
        surahNameBn: surah.nameBn,
        arabic: cleanAlQuranArabic(json.data?.[0]?.text || '', surahNumber, start),
        bangla: (json.data?.[1]?.text || '').trim(),
      };
    }
    quranSingleAyahCache.set(cacheKey, item);
    return [item];
  }

  // Range fetch: cache whole surah once so subsequent ranges are instant
  const surahKey = `${translation}:${surahNumber}`;
  let allAyahs = quranSurahCache.get(surahKey);

  if (!allAyahs) {
    if (translation === 'rwwad') {
      const json = await fetchJson<QuranEncSuraResponse>(
        `https://quranenc.com/api/v1/translation/sura/bengali_rwwad/${surahNumber}`
      );
      allAyahs = (json.result || []).map((row) => ({
        surahNumber,
        ayahNumber: Number(row.aya),
        surahNameBn: surah.nameBn,
        arabic: (row.arabic_text || '').trim(),
        bangla: (row.translation || '').trim(),
      }));
    } else {
      const json = await fetchJson<AlQuranSurahResponse>(
        `https://api.alquran.cloud/v1/surah/${surahNumber}/editions/quran-uthmani,bn.bengali`
      );
      const arList = json.data?.[0]?.ayahs || [];
      const bnList = json.data?.[1]?.ayahs || [];
      allAyahs = arList.map((ar, idx) => ({
        surahNumber,
        ayahNumber: ar.numberInSurah,
        surahNameBn: surah.nameBn,
        arabic: cleanAlQuranArabic(ar.text || '', surahNumber, ar.numberInSurah),
        bangla: (bnList[idx]?.text || '').trim(),
      }));
    }
    quranSurahCache.set(surahKey, allAyahs);
    for (const item of allAyahs) {
      quranSingleAyahCache.set(`${translation}:${surahNumber}:${item.ayahNumber}`, item);
    }
  }

  return allAyahs.filter((a) => a.ayahNumber >= start && a.ayahNumber <= end);
}

const QURAN_SPELLING_FALLBACKS: Record<string, string[]> = {
  সালাত: ['নামায', 'সালাত'],
  নামাজ: ['নামায'],
  নামায: ['নামায'],
  রোজা: ['রোযা', 'রোযা'],
  রোযা: ['রোযা', 'রোযা'],
  সিয়াম: ['রোযা', 'রোযা'],
  সাওম: ['রোযা', 'রোযা'],
  জাকাত: ['যাকাত'],
  তাওবা: ['তওবা'],
  তওবা: ['তওবা', 'তাওবা'],
  ধৈর্য: ['ধৈর্য্য', 'সবর'],
  সবর: ['ধৈর্য্য', 'সবর'],
  হজ: ['হজ্জ'],
  হজ্ব: ['হজ্জ'],
  কুরআন: ['কোরআন', 'কুরআন'],
  কোরআন: ['কোরআন', 'কুরআন'],
  মা: ['মাতা-পিতা', 'পিতা-মাতা'],
  বাবা: ['পিতা-মাতা'],
  আল্লাহ: ['আল্লাহ'],
  ইসলাম: ['ইসলাম'],
  তাকওয়া: ['তাকওয়া', 'খোদাভীতি'],
  গুনাহ: ['গুনাহ', 'পাপ'],
  দোয়া: ['দোয়া', 'প্রার্থনা'],
  দুআ: ['দোয়া', 'প্রার্থনা'],
  সুদ: ['সুদ'],
  মিথ্যা: ['মিথ্যা'],
  সত্য: ['সত্য'],
  জান্নাত: ['জান্নাত'],
  জাহান্নাম: ['জাহান্নাম'],
  কিয়ামত: ['কেয়ামত', 'কিয়ামত'],
  কেয়ামত: ['কেয়ামত', 'কিয়ামত'],
  রিজিক: ['রিযিক', 'জীবিকা'],
  রিযিক: ['রিযিক', 'জীবিকা'],
  মৃত্যু: ['মৃত্যু'],
  দান: ['দান', 'ব্যয়'],
  যুলুম: ['যুলুম', 'অত্যাচার'],
  জুলুম: ['যুলুম', 'অত্যাচার'],
};

interface AlQuranSearchResponse {
  data?: {
    matches?: Array<{
      numberInSurah: number;
      text: string;
      surah: {
        number: number;
      };
    }>;
  };
}

export async function searchQuranBangla(
  rawQuery: string
): Promise<{ hits: QuranSearchHit[]; matchedTerm: string }> {
  const cleaned = rawQuery.trim().slice(0, 80);
  if (!cleaned) return { hits: [], matchedTerm: '' };

  const candidates = [cleaned, ...(QURAN_SPELLING_FALLBACKS[cleaned] || [])];
  const uniqueCandidates = Array.from(new Set(candidates));

  for (const term of uniqueCandidates) {
    try {
      const json = await fetchJson<AlQuranSearchResponse>(
        `https://api.alquran.cloud/v1/search/${encodeURIComponent(term)}/all/bn.bengali`
      );
      const matches = json.data?.matches || [];
      if (matches.length > 0) {
        const hits: QuranSearchHit[] = matches.map((m) => {
          const surahNum = m.surah?.number || 1;
          return {
            surahNumber: surahNum,
            ayahNumber: m.numberInSurah,
            surahNameBn: getSurahMeta(surahNum)?.nameBn || `সূরা ${surahNum}`,
            bangla: (m.text || '').trim(),
          };
        });
        return { hits, matchedTerm: term };
      }
    } catch (error) {
      const status = typeof error === 'object' && error !== null && 'status' in error
        ? (error as { status?: number }).status
        : undefined;
      if (status === 404) {
        continue;
      }
      throw error;
    }
  }

  return { hits: [], matchedTerm: cleaned };
}

interface RawHadeethCategory {
  id: string;
  title: string;
  hadeeths_count: string | number;
  parent_id: string | null;
}

export async function fetchHadeethCategories(): Promise<HadeethCategory[]> {
  if (hadeethCategoriesCache) return hadeethCategoriesCache;
  const raw = await fetchJson<RawHadeethCategory[]>(
    'https://hadeethenc.com/api/v1/categories/list/?language=bn'
  );
  hadeethCategoriesCache = (Array.isArray(raw) ? raw : [])
    .map((c) => ({
      id: String(c.id),
      title: String(c.title || '').trim(),
      hadeethsCount: Number(c.hadeeths_count) || 0,
      parentId: c.parent_id ? String(c.parent_id) : null,
    }))
    .filter((c) => c.title.length > 0 && c.hadeethsCount > 0);
  return hadeethCategoriesCache;
}

const HADEETH_TOPIC_SYNONYMS: Record<string, string[]> = {
  নামাজ: ['সালাত'],
  নামায: ['সালাত'],
  রোজা: ['সিয়াম', 'সিয়াম'],
  রোযা: ['সিয়াম', 'সিয়াম'],
  সাওম: ['সিয়াম', 'সিয়াম'],
  জানাজা: ['জানাযা'],
  কুরবানি: ['কুরবানী', 'উদহিয়া'],
  জাকাত: ['যাকাত'],
  হজ: ['হজ্জ'],
  হজ্ব: ['হজ্জ'],
  তওবা: ['তাওবা'],
  'মা-বাবা': ['পিতা-মাতা'],
  মা: ['পিতা-মাতা'],
  বাবা: ['পিতা-মাতা'],
  জুম্মা: ['জুমু‘আ', 'জুমুআ'],
  জুমা: ['জুমু‘আ', 'জুমুআ'],
  জুমুআ: ['জুমু‘আ', 'জুমুআ'],
  দোয়া: ['দু‘আ', 'দুআ'],
  দুআ: ['দু‘আ', 'দুআ'],
  দোয়া: ['দু‘আ', 'দুআ'],
  রমজান: ['রমযান', 'রমাদান', 'সিয়াম'],
  বিয়ে: ['বিবাহ'],
  বিয়ে: ['বিবাহ'],
  সদকা: ['সাদাকা', 'দান'],
  কবর: ['কবর', 'জানাযা'],
  জুলুম: ['যুলুম', 'অত্যাচার'],
  কিয়ামত: ['কিয়ামত', 'আখিরাত'],
  কেয়ামত: ['কিয়ামত', 'আখিরাত'],
  ধৈর্য: ['ধৈর্য', 'সবর'],
  কুরআন: ['কুরআন'],
  কোরআন: ['কুরআন'],
};

function normalizeBanglaSearch(text: string): string {
  return text
    .toLowerCase()
    .replace(/[‘’'ʻ`]/g, '')
    .replace(/য়/g, 'য়')
    .replace(/ড়/g, 'ড়')
    .replace(/ঢ়/g, 'ঢ়')
    .replace(/ো/g, 'ো')
    .replace(/\s+/g, ' ')
    .trim();
}

export function filterHadeethCategories(
  categories: HadeethCategory[],
  rawQuery: string
): HadeethCategory[] {
  const q = normalizeBanglaSearch(rawQuery);
  if (!q) return [];
  const terms = new Set<string>([q]);
  for (const [key, alts] of Object.entries(HADEETH_TOPIC_SYNONYMS)) {
    if (normalizeBanglaSearch(key) === q || q.includes(normalizeBanglaSearch(key))) {
      for (const alt of alts) {
        terms.add(normalizeBanglaSearch(alt));
      }
    }
  }
  const termList = Array.from(terms);
  return categories.filter((cat) => {
    const title = normalizeBanglaSearch(cat.title);
    return termList.some((t) => title.includes(t));
  });
}

interface RawHadeethListResponse {
  data?: Array<{ id: string | number; title: string }>;
  meta?: {
    current_page?: string | number;
    last_page?: string | number;
    total_items?: string | number;
  };
}

export async function fetchHadeethsByCategory(
  categoryId: string,
  page = 1,
  perPage = 25
): Promise<HadeethListPage> {
  const safeId = encodeURIComponent(categoryId);
  const cacheKey = `${categoryId}:${page}:${perPage}`;
  const cached = hadeethListCache.get(cacheKey);
  if (cached) return cached;

  const json = await fetchJson<RawHadeethListResponse>(
    `https://hadeethenc.com/api/v1/hadeeths/list/?language=bn&category_id=${safeId}&page=${page}&per_page=${perPage}`
  );
  const result: HadeethListPage = {
    items: (json.data || []).map((item) => ({
      id: String(item.id),
      title: String(item.title || '').trim(),
    })),
    currentPage: Number(json.meta?.current_page) || page,
    lastPage: Number(json.meta?.last_page) || 1,
    totalItems: Number(json.meta?.total_items) || 0,
  };
  hadeethListCache.set(cacheKey, result);
  return result;
}

interface RawHadeethOneResponse {
  id: string | number;
  title?: string;
  hadeeth?: string;
  hadeeth_ar?: string;
  attribution?: string;
  grade?: string;
  explanation?: string;
}

export async function fetchHadeethDetail(hadeethId: string): Promise<HadeethDetail> {
  const cached = hadeethDetailCache.get(hadeethId);
  if (cached) return cached;

  const json = await fetchJson<RawHadeethOneResponse>(
    `https://hadeethenc.com/api/v1/hadeeths/one/?language=bn&id=${encodeURIComponent(hadeethId)}`
  );
  const detail: HadeethDetail = {
    id: String(json.id ?? hadeethId),
    title: String(json.title || '').trim(),
    hadeethBn: String(json.hadeeth || '').trim(),
    hadeethAr: String(json.hadeeth_ar || '').trim(),
    attribution: String(json.attribution || '').trim(),
    grade: String(json.grade || '').trim(),
    explanation: String(json.explanation || '').trim(),
  };
  hadeethDetailCache.set(hadeethId, detail);
  return detail;
}
