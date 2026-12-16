export type KhutbaCategory =
  | 'ভূমিকা'
  | 'জুমুআর খুতবা'
  | 'জানাযার খুতবা'
  | 'ঈদুল ফিতরের খুতবা'
  | 'ঈদুল আযহার খুতবা'
  | 'খুতবা ও মাতৃভাষা'
  | 'খুতবাতুল হাজাত'
  | 'বিবাহের খুতবা'
  | 'জুমুআর সানী খুতবা'
  | 'অন্যান্য';

export type OccasionCategory = 'জানাযার খুতবা' | 'ঈদুল ফিতরের খুতবা' | 'ঈদুল আযহার খুতবা';

export type FeatureTabId =
  | 'prayer'
  | 'pinned'
  | 'mine'
  | 'pdf'
  | 'write'
  | 'janazah'
  | 'eid-fitr'
  | 'eid-adha';

export function isOccasionCategory(cat: string): cat is OccasionCategory {
  return cat === 'জানাযার খুতবা' || cat === 'ঈদুল ফিতরের খুতবা' || cat === 'ঈদুল আযহার খুতবা';
}

export interface CategoryMeta {
  id: KhutbaCategory;
  displayTitle: string;
  subtitle: string;
}

export const KHUTBA_SECTIONS: CategoryMeta[] = [
  {
    id: 'ভূমিকা',
    displayTitle: 'ভূমিকা',
    subtitle: 'অ্যাপ পরিচিতি ও খুতবা লেখার নিয়মাবলি',
  },
  {
    id: 'জুমুআর খুতবা',
    displayTitle: 'জুমুআর খুতবা সমূহ',
    subtitle: 'মাসভিত্তিক ৪৮টি জুমুআর খুতবার শিরোনাম ও আপনার লেখা',
  },
  {
    id: 'জানাযার খুতবা',
    displayTitle: 'জানাযার খুতবা ও বয়ান',
    subtitle: 'জানাযা ও দাফন উপলক্ষ্যে সংক্ষিপ্ত বয়ান, সান্ত্বনা ও দুআ',
  },
  {
    id: 'ঈদুল ফিতরের খুতবা',
    displayTitle: 'ঈদুল ফিতরের খুতবা',
    subtitle: 'ঈদুল ফিতরের খুতবা, সাদাকাতুল ফিতর ও তাকবীর',
  },
  {
    id: 'ঈদুল আযহার খুতবা',
    displayTitle: 'ঈদুল আযহার খুতবা',
    subtitle: 'ঈদুল আযহার খুতবা, কুরবানী ও তাকবীরে তাশরীক',
  },
  {
    id: 'খুতবা ও মাতৃভাষা',
    displayTitle: 'সুন্নাতের আলোকে খুতবা ও মাতৃভাষা',
    subtitle: 'মাতৃভাষায় খুতবা প্রদানের দলিল ও গুরুত্ব',
  },
  {
    id: 'খুতবাতুল হাজাত',
    displayTitle: 'খুতবাতুল হাজাত',
    subtitle: 'সকল খুতবার প্রারম্ভিক মাসনূন আরবি পাঠ ও আয়াত',
  },
  {
    id: 'বিবাহের খুতবা',
    displayTitle: 'বিবাহের খুতবা',
    subtitle: 'নিকাহ ও আকদ অনুষ্ঠানের মাসনূন খুতবা ও দোয়া',
  },
  {
    id: 'জুমুআর সানী খুতবা',
    displayTitle: 'সকল জুমুআর সানী খুতবা',
    subtitle: 'দ্বিতীয় খুতবা, দরুদ শরীফ ও সম্মিলিত দোয়া',
  },
  {
    id: 'অন্যান্য',
    displayTitle: 'অন্যান্য খুতবা ও বয়ান',
    subtitle: 'বিশেষ দ্বীনি আলোচনা ও নোটসমূহ',
  },
];

export const KHUTBA_CATEGORIES: KhutbaCategory[] = KHUTBA_SECTIONS.map((s) => s.id);

export const KHUTBA_LIMITS = {
  title: 200,
  category: 80,
  khutbaDate: 80,
  arabicIntro: 10000,
  content: 100000,
  summary: 1000,
  starterId: 128,
  googleDocId: 128,
  googleDocName: 200,
} as const;

export interface Khutba {
  id: string;
  ownerId: string;
  title: string;
  category: string;
  khutbaDate: string;
  arabicIntro: string;
  content: string;
  summary: string;
  isPinned: boolean;
  isStarter?: boolean;
  starterId?: string;
  googleDocId?: string;
  googleDocName?: string;
  isEditedStarter?: boolean;
  isLocalOnly?: boolean;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface KhutbaFormValues {
  title: string;
  category: string;
  khutbaDate: string;
  arabicIntro: string;
  content: string;
  summary: string;
  isPinned: boolean;
  googleDocId?: string;
  googleDocName?: string;
}

export interface ExtractedReference {
  id: string;
  kind: 'quran' | 'hadith';
  text: string;
}

export const PDF_LIMITS = {
  bookName: 200,
  fileName: 255,
  chapterTitle: 200,
  maxPages: 10000,
  maxOffset: 500,
  maxFileSizeBytes: 250 * 1024 * 1024,
  maxChaptersPerBook: 500,
  maxBooks: 100,
  maxBulkLines: 150,
} as const;

export interface PdfChapter {
  id: string;
  title: string;
  startPage: number; // 1-based actual PDF page
  endPage: number | null; // Optional explicit 1-based actual PDF end page (null = auto)
  createdAtMs: number;
}

export interface PdfChapterWithRange extends PdfChapter {
  effectiveEndPage: number;
  pageCount: number;
  isCustomEnd: boolean;
  prevChapterId: string | null;
  nextChapterId: string | null;
  index: number;
}

export interface PdfBook {
  id: string;
  ownerId: string;
  name: string;
  fileName: string;
  fileSize: number;
  totalPages: number;
  pageOffset: number; // actualPdfPage = printedPage + pageOffset
  chapters: PdfChapter[];
  createdAtMs: number;
  updatedAtMs: number;
  isLocalOnly?: boolean;
}
