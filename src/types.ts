export type KhutbaCategory =
  | 'ভূমিকা'
  | 'জুমুআর খুতবা'
  | 'খুতবা ও মাতৃভাষা'
  | 'খুতবাতুল হাজাত'
  | 'দুই ঈদের খুতবা'
  | 'বিবাহের খুতবা'
  | 'জুমুআর সানী খুতবা'
  | 'অন্যান্য';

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
    subtitle: 'বিষয়ভিত্তিক সাপ্তাহিক জুমুআর খুতবা ও আপনার লেখা খুতবা',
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
    id: 'দুই ঈদের খুতবা',
    displayTitle: 'দুই ঈদের খুতবা',
    subtitle: 'ঈদুল ফিতর ও ঈদুল আযহার খুতবা এবং তাকবীর',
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
}

export interface ExtractedReference {
  id: string;
  kind: 'quran' | 'hadith';
  text: string;
}
