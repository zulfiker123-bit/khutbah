import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookMarked,
  Check,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Loader2,
  Plus,
  RotateCcw,
  ScrollText,
  Search,
  X,
} from 'lucide-react';
import { SURAHS, getSurahMeta } from '../data/surahNames';
import { toBanglaDigits } from '../utils/bdCalendar';
import {
  HadeethCategory,
  HadeethDetail,
  HadeethListItem,
  MAX_AYAH_RANGE,
  QuranAyahItem,
  QuranSearchHit,
  QuranTranslationId,
  fetchHadeethCategories,
  fetchHadeethDetail,
  fetchHadeethsByCategory,
  fetchQuranAyahRange,
  filterHadeethCategories,
  formatLookupError,
  parsePositiveInt,
  searchQuranBangla,
} from '../utils/islamicSources';
import { formatCitationBlock } from '../utils/smartPasteParser';

interface ScriptureLookupPanelProps {
  initialTab?: 'quran' | 'hadith';
  onInsertBlock: (block: string) => void;
  onClose: () => void;
}

const QURAN_QUICK_TOPICS = [
  'নামায',
  'তাকওয়া',
  'যাকাত',
  'তাওবা',
  'ধৈর্য',
  'মৃত্যু',
  'পিতা-মাতা',
  'জান্নাত',
];

const HADEETH_QUICK_TOPICS = [
  'সালাত',
  'সিয়াম',
  'জানাযা',
  'ঈদ',
  'জুমুআ',
  'তাওবা',
  'পিতা-মাতা',
  'যাকাত',
];

function formatAyahReference(surahNameBn: string, surahNumber: number, start: number, end: number): string {
  const s = toBanglaDigits(surahNumber);
  if (start === end) {
    return `সূরা ${surahNameBn}, ${s}:${toBanglaDigits(start)}`;
  }
  return `সূরা ${surahNameBn}, ${s}:${toBanglaDigits(start)}–${toBanglaDigits(end)}`;
}

export const ScriptureLookupPanel: React.FC<ScriptureLookupPanelProps> = ({
  initialTab = 'hadith',
  onInsertBlock,
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<'quran' | 'hadith'>(initialTab);
  const [insertedFeedback, setInsertedFeedback] = useState<string | null>(null);

  // Quran state
  const [quranMode, setQuranMode] = useState<'ref' | 'keyword'>('ref');
  const [selectedSurah, setSelectedSurah] = useState<number>(1);
  const [fromAyahInput, setFromAyahInput] = useState<string>('1');
  const [toAyahInput, setToAyahInput] = useState<string>('');
  const [translation, setTranslation] = useState<QuranTranslationId>('muhiuddin');
  const [includeQuranArabic, setIncludeQuranArabic] = useState<boolean>(true);
  const [fetchedAyahs, setFetchedAyahs] = useState<QuranAyahItem[]>([]);
  const [isLoadingAyahs, setIsLoadingAyahs] = useState<boolean>(false);
  const [quranError, setQuranError] = useState<string | null>(null);

  const [quranQuery, setQuranQuery] = useState<string>('');
  const [quranHits, setQuranHits] = useState<QuranSearchHit[]>([]);
  const [quranMatchedTerm, setQuranMatchedTerm] = useState<string>('');
  const [quranSearched, setQuranSearched] = useState<boolean>(false);
  const [quranVisibleCount, setQuranVisibleCount] = useState<number>(15);
  const [isSearchingQuran, setIsSearchingQuran] = useState<boolean>(false);
  const [insertingHitKey, setInsertingHitKey] = useState<string | null>(null);

  // Hadith (HadeethEnc.com) state
  const [categories, setCategories] = useState<HadeethCategory[]>([]);
  const [isLoadingCats, setIsLoadingCats] = useState<boolean>(false);
  const [catsError, setCatsError] = useState<string | null>(null);
  const [topicQuery, setTopicQuery] = useState<string>('');
  const [selectedCategory, setSelectedCategory] = useState<HadeethCategory | null>(null);
  const [hadeethItems, setHadeethItems] = useState<HadeethListItem[]>([]);
  const [hadeethPage, setHadeethPage] = useState<number>(1);
  const [hadeethLastPage, setHadeethLastPage] = useState<number>(1);
  const [hadeethTotal, setHadeethTotal] = useState<number>(0);
  const [isLoadingList, setIsLoadingList] = useState<boolean>(false);
  const [isLoadingMore, setIsLoadingMore] = useState<boolean>(false);
  const [listError, setListError] = useState<string | null>(null);
  const [titleFilter, setTitleFilter] = useState<string>('');

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [detailsById, setDetailsById] = useState<Record<string, HadeethDetail>>({});
  const [loadingDetailId, setLoadingDetailId] = useState<string | null>(null);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [includeHadithArabic, setIncludeHadithArabic] = useState<boolean>(true);
  const [includeHadithExplanation, setIncludeHadithExplanation] = useState<boolean>(false);
  const [showExplanationId, setShowExplanationId] = useState<string | null>(null);

  const triggerInserted = (label: string) => {
    setInsertedFeedback(label);
    window.setTimeout(() => {
      setInsertedFeedback((prev) => (prev === label ? null : prev));
    }, 2200);
  };

  const loadCategories = async () => {
    setIsLoadingCats(true);
    setCatsError(null);
    try {
      const list = await fetchHadeethCategories();
      setCategories(list);
    } catch (err) {
      setCatsError(formatLookupError(err));
    } finally {
      setIsLoadingCats(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'hadith' && categories.length === 0 && !isLoadingCats && !catsError) {
      void loadCategories();
    }
  }, [activeTab]);

  const currentSurahMeta = useMemo(() => getSurahMeta(selectedSurah) ?? SURAHS[0], [selectedSurah]);

  const handleFetchAyahs = async () => {
    const startRaw = parsePositiveInt(fromAyahInput) ?? 1;
    const start = Math.max(1, Math.min(currentSurahMeta.ayahCount, startRaw));
    const endParsed = toAyahInput.trim() ? parsePositiveInt(toAyahInput) : start;
    const endRaw = endParsed ?? start;
    const end = Math.max(
      start,
      Math.min(currentSurahMeta.ayahCount, endRaw, start + MAX_AYAH_RANGE - 1)
    );

    setFromAyahInput(String(start));
    if (toAyahInput.trim() && end !== start) {
      setToAyahInput(String(end));
    } else if (toAyahInput.trim() && end === start) {
      setToAyahInput('');
    }

    setIsLoadingAyahs(true);
    setQuranError(null);
    try {
      const ayahs = await fetchQuranAyahRange(selectedSurah, start, end, translation);
      setFetchedAyahs(ayahs);
    } catch (err) {
      setQuranError(formatLookupError(err));
      setFetchedAyahs([]);
    } finally {
      setIsLoadingAyahs(false);
    }
  };

  const handleInsertFetchedAyahs = () => {
    if (fetchedAyahs.length === 0) return;
    const first = fetchedAyahs[0];
    const last = fetchedAyahs[fetchedAyahs.length - 1];
    const ref = formatAyahReference(
      first.surahNameBn,
      first.surahNumber,
      first.ayahNumber,
      last.ayahNumber
    );
    const arabicJoined = includeQuranArabic
      ? fetchedAyahs
          .map((a) => (fetchedAyahs.length > 1 ? `${a.arabic} ﴿${toBanglaDigits(a.ayahNumber)}﴾` : a.arabic))
          .join(' ')
      : '';
    const banglaJoined = fetchedAyahs
      .map((a) => (fetchedAyahs.length > 1 ? `(${toBanglaDigits(a.ayahNumber)}) ${a.bangla}` : a.bangla))
      .join(' ');

    const block = formatCitationBlock({
      kind: 'quran',
      arabic: arabicJoined,
      bangla: banglaJoined,
      source: ref,
    });
    if (block) {
      onInsertBlock(block);
      triggerInserted(`${ref} যোগ হয়েছে`);
    }
  };

  const handleSearchQuran = async (overrideTerm?: string) => {
    const term = (overrideTerm ?? quranQuery).trim();
    if (!term) return;
    if (overrideTerm !== undefined) {
      setQuranQuery(overrideTerm);
    }
    setIsSearchingQuran(true);
    setQuranError(null);
    setQuranVisibleCount(15);
    try {
      const { hits, matchedTerm } = await searchQuranBangla(term);
      setQuranHits(hits);
      setQuranMatchedTerm(matchedTerm);
      setQuranSearched(true);
    } catch (err) {
      setQuranError(formatLookupError(err));
    } finally {
      setIsSearchingQuran(false);
    }
  };

  const handleInsertSearchHit = async (hit: QuranSearchHit) => {
    const key = `${hit.surahNumber}:${hit.ayahNumber}`;
    const ref = formatAyahReference(hit.surahNameBn, hit.surahNumber, hit.ayahNumber, hit.ayahNumber);

    if (!includeQuranArabic) {
      const block = formatCitationBlock({
        kind: 'quran',
        bangla: hit.bangla,
        source: ref,
      });
      if (block) {
        onInsertBlock(block);
        triggerInserted(`${ref} যোগ হয়েছে`);
      }
      return;
    }

    setInsertingHitKey(key);
    try {
      const [full] = await fetchQuranAyahRange(
        hit.surahNumber,
        hit.ayahNumber,
        hit.ayahNumber,
        'muhiuddin'
      );
      const block = formatCitationBlock({
        kind: 'quran',
        arabic: full?.arabic || '',
        bangla: full?.bangla || hit.bangla,
        source: ref,
      });
      if (block) {
        onInsertBlock(block);
        triggerInserted(`${ref} যোগ হয়েছে`);
      }
    } catch (err) {
      setQuranError(formatLookupError(err));
    } finally {
      setInsertingHitKey(null);
    }
  };

  const rootCategories = useMemo(
    () => categories.filter((c) => c.parentId === null),
    [categories]
  );

  const matchingCategories = useMemo(() => {
    if (!topicQuery.trim()) return [];
    return filterHadeethCategories(categories, topicQuery).slice(0, 30);
  }, [categories, topicQuery]);

  const childCategories = useMemo(() => {
    if (!selectedCategory) return [];
    return categories.filter((c) => c.parentId === selectedCategory.id);
  }, [categories, selectedCategory]);

  const handleOpenCategory = async (category: HadeethCategory) => {
    setSelectedCategory(category);
    setTitleFilter('');
    setExpandedId(null);
    setShowExplanationId(null);
    setDetailError(null);
    setListError(null);
    setIsLoadingList(true);
    try {
      const pageData = await fetchHadeethsByCategory(category.id, 1, 25);
      setHadeethItems(pageData.items);
      setHadeethPage(pageData.currentPage);
      setHadeethLastPage(pageData.lastPage);
      setHadeethTotal(pageData.totalItems || category.hadeethsCount);
    } catch (err) {
      setListError(formatLookupError(err));
      setHadeethItems([]);
    } finally {
      setIsLoadingList(false);
    }
  };

  const handleLoadMoreHadeeths = async () => {
    if (!selectedCategory || isLoadingMore || hadeethPage >= hadeethLastPage) return;
    setIsLoadingMore(true);
    setListError(null);
    try {
      const next = hadeethPage + 1;
      const pageData = await fetchHadeethsByCategory(selectedCategory.id, next, 25);
      setHadeethItems((prev) => [...prev, ...pageData.items]);
      setHadeethPage(pageData.currentPage);
      setHadeethLastPage(pageData.lastPage);
    } catch (err) {
      setListError(formatLookupError(err));
    } finally {
      setIsLoadingMore(false);
    }
  };

  const handleToggleHadeeth = async (id: string) => {
    if (expandedId === id) {
      setExpandedId(null);
      return;
    }
    setExpandedId(id);
    setShowExplanationId(null);
    setDetailError(null);
    if (detailsById[id]) return;

    setLoadingDetailId(id);
    try {
      const detail = await fetchHadeethDetail(id);
      setDetailsById((prev) => ({ ...prev, [id]: detail }));
    } catch (err) {
      setDetailError(formatLookupError(err));
    } finally {
      setLoadingDetailId(null);
    }
  };

  const handleInsertHadeeth = (detail: HadeethDetail) => {
    const sourceText = detail.attribution
      ? `${detail.attribution}`
      : 'HadeethEnc.com';
    const block = formatCitationBlock({
      kind: 'hadith',
      arabic: includeHadithArabic ? detail.hadeethAr : '',
      bangla: detail.hadeethBn,
      source: sourceText,
      grade: detail.grade,
      preserveBanglaPrefix: true,
    });
    if (!block) return;

    const fullSnippet =
      includeHadithExplanation && detail.explanation.trim()
        ? `${block}\n\n**সংক্ষিপ্ত ব্যাখ্যা:** ${detail.explanation.trim()}`
        : block;

    onInsertBlock(fullSnippet);
    triggerInserted('হাদীসটি খুতবায় যোগ হয়েছে');
  };

  const visibleHadeethItems = useMemo(() => {
    const q = titleFilter.trim().toLowerCase();
    if (!q) return hadeethItems;
    return hadeethItems.filter((item) => item.title.toLowerCase().includes(q));
  }, [hadeethItems, titleFilter]);

  return (
    <div className="rounded-2xl bg-stone-50 dark:bg-[#0B1411] border border-emerald-400/70 dark:border-emerald-700/70 p-4 space-y-3.5">
      {/* Header & Source Switcher */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="inline-flex p-0.5 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50">
          <button
            type="button"
            onClick={() => setActiveTab('hadith')}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'hadith'
                ? 'bg-[#064A12] dark:bg-emerald-700 text-white'
                : 'text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <ScrollText className="w-3.5 h-3.5" />
            <span>হাদীস শরীফ</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('quran')}
            className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              activeTab === 'quran'
                ? 'bg-[#064A12] dark:bg-emerald-700 text-white'
                : 'text-stone-700 dark:text-stone-300 hover:text-stone-900 dark:hover:text-white'
            }`}
          >
            <BookMarked className="w-3.5 h-3.5" />
            <span>আল-কুরআন</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          {insertedFeedback && (
            <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1">
              <Check className="w-3.5 h-3.5" />
              <span>{insertedFeedback}</span>
            </span>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="বন্ধ করুন"
            className="min-w-[38px] min-h-[38px] rounded-xl text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-emerald-900/40 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {activeTab === 'quran' ? (
        <div className="space-y-3">
          {/* Sub-mode Switcher */}
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-stone-200/70 dark:bg-[#111C18]">
              <button
                type="button"
                onClick={() => {
                  setQuranMode('ref');
                  setQuranError(null);
                }}
                className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  quranMode === 'ref'
                    ? 'bg-white dark:bg-emerald-900/70 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                সূরা ও আয়াত নম্বর
              </button>
              <button
                type="button"
                onClick={() => {
                  setQuranMode('keyword');
                  setQuranError(null);
                }}
                className={`min-h-[34px] px-2.5 rounded-md text-xs font-semibold whitespace-nowrap cursor-pointer ${
                  quranMode === 'keyword'
                    ? 'bg-white dark:bg-emerald-900/70 text-stone-900 dark:text-white shadow-2xs'
                    : 'text-stone-600 dark:text-stone-400'
                }`}
              >
                শব্দ দিয়ে খুঁজুন
              </button>
            </div>

            <label className="inline-flex items-center gap-1.5 text-xs text-stone-700 dark:text-stone-300 cursor-pointer select-none">
              <input
                type="checkbox"
                checked={includeQuranArabic}
                onChange={(e) => setIncludeQuranArabic(e.target.checked)}
                className="w-4 h-4 rounded border-stone-300 text-emerald-700"
              />
              <span>আরবি যুক্ত করুন</span>
            </label>
          </div>

          {quranMode === 'ref' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <div className="sm:col-span-6">
                  <select
                    aria-label="সূরা নির্বাচন করুন"
                    value={selectedSurah}
                    onChange={(e) => {
                      setSelectedSurah(Number(e.target.value));
                      setFromAyahInput('1');
                      setToAyahInput('');
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  >
                    {SURAHS.map((s) => (
                      <option key={s.number} value={s.number}>
                        {toBanglaDigits(s.number)}. {s.nameBn} ({toBanglaDigits(s.ayahCount)})
                      </option>
                    ))}
                  </select>
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="শুরুর আয়াত নম্বর"
                    value={fromAyahInput}
                    onChange={(e) => setFromAyahInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleFetchAyahs();
                      }
                    }}
                    placeholder="আয়াত শুরু (১)"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  />
                </div>
                <div className="sm:col-span-3">
                  <input
                    type="text"
                    inputMode="numeric"
                    aria-label="শেষ আয়াত নম্বর (ঐচ্ছিক)"
                    value={toAyahInput}
                    onChange={(e) => setToAyahInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleFetchAyahs();
                      }
                    }}
                    placeholder="পর্যন্ত (ঐচ্ছিক)"
                    className="w-full min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <select
                  aria-label="অনুবাদ নির্বাচন করুন"
                  value={translation}
                  onChange={(e) => setTranslation(e.target.value as QuranTranslationId)}
                  className="flex-1 min-w-[200px] min-h-[44px] px-3 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                >
                  <option value="muhiuddin">অনুবাদ: মাওলানা মুহিউদ্দীন খান</option>
                  <option value="rwwad">অনুবাদ: রাওয়াদ অনুবাদ (QuranEnc)</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleFetchAyahs()}
                  disabled={isLoadingAyahs}
                  className="min-h-[44px] px-4 rounded-xl bg-[#064A12] hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isLoadingAyahs ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>আয়াত দেখুন</span>
                </button>
              </div>

              {quranError && (
                <p className="text-xs sm:text-sm text-red-700 dark:text-red-300">{quranError}</p>
              )}

              {fetchedAyahs.length > 0 && (
                <div className="pt-3 border-t border-stone-200 dark:border-emerald-900/50 space-y-2.5">
                  {includeQuranArabic && (
                    <p
                      dir="rtl"
                      className="font-arabic text-xl text-right leading-[2.15] text-stone-900 dark:text-stone-100"
                    >
                      {fetchedAyahs
                        .map((a) =>
                          fetchedAyahs.length > 1
                            ? `${a.arabic} ﴿${toBanglaDigits(a.ayahNumber)}﴾`
                            : a.arabic
                        )
                        .join(' ')}
                    </p>
                  )}
                  <p className="text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                    {fetchedAyahs
                      .map((a) =>
                        fetchedAyahs.length > 1
                          ? `(${toBanglaDigits(a.ayahNumber)}) ${a.bangla}`
                          : a.bangla
                      )
                      .join(' ')}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span className="text-xs font-medium text-stone-600 dark:text-stone-400">
                      {formatAyahReference(
                        fetchedAyahs[0].surahNameBn,
                        fetchedAyahs[0].surahNumber,
                        fetchedAyahs[0].ayahNumber,
                        fetchedAyahs[fetchedAyahs.length - 1].ayahNumber
                      )}
                      {fetchedAyahs.length >= MAX_AYAH_RANGE &&
                        ` · একসাথে সর্বোচ্চ ${toBanglaDigits(MAX_AYAH_RANGE)}টি আয়াত`}
                    </span>
                    <button
                      type="button"
                      onClick={handleInsertFetchedAyahs}
                      className="min-h-[42px] px-4 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                    >
                      <Plus className="w-4 h-4" />
                      <span>খুতবায় যোগ করুন</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={quranQuery}
                  onChange={(e) => setQuranQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      void handleSearchQuran();
                    }
                  }}
                  placeholder="বাংলা শব্দ লিখুন (যেমন: নামায, তাকওয়া, মৃত্যু)..."
                  className="flex-1 min-w-0 min-h-[44px] px-3.5 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                />
                <button
                  type="button"
                  onClick={() => void handleSearchQuran()}
                  disabled={isSearchingQuran || !quranQuery.trim()}
                  className="min-h-[44px] px-4 rounded-xl bg-[#064A12] hover:bg-emerald-800 dark:bg-emerald-700 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {isSearchingQuran ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Search className="w-4 h-4" />
                  )}
                  <span>খুঁজুন</span>
                </button>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                {QURAN_QUICK_TOPICS.map((word) => (
                  <button
                    key={word}
                    type="button"
                    onClick={() => void handleSearchQuran(word)}
                    className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-xs font-medium text-stone-700 dark:text-stone-300 hover:border-emerald-500 hover:text-stone-900 dark:hover:text-white whitespace-nowrap cursor-pointer"
                  >
                    {word}
                  </button>
                ))}
              </div>

              {quranError && (
                <p className="text-xs sm:text-sm text-red-700 dark:text-red-300">{quranError}</p>
              )}

              {quranSearched && !isSearchingQuran && (
                <div className="pt-2 border-t border-stone-200 dark:border-emerald-900/50 space-y-2">
                  <p className="text-xs text-stone-600 dark:text-stone-400">
                    “{quranMatchedTerm}” শব্দে {toBanglaDigits(quranHits.length)}টি আয়াত পাওয়া গেছে
                  </p>
                  {quranHits.length === 0 ? (
                    <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 py-2">
                      কোনো মিল পাওয়া যায়নি। অন্য একটি সহজ বাংলা শব্দ (যেমন: নামায, যাকাত, জান্নাত) দিয়ে চেষ্টা করুন।
                    </p>
                  ) : (
                    <div className="max-h-[300px] overflow-y-auto divide-y divide-stone-200 dark:divide-emerald-900/40 pr-1">
                      {quranHits.slice(0, quranVisibleCount).map((hit) => {
                        const key = `${hit.surahNumber}:${hit.ayahNumber}`;
                        const busy = insertingHitKey === key;
                        return (
                          <div key={key} className="py-2.5 flex items-start justify-between gap-3">
                            <div className="space-y-1 min-w-0">
                              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                                সূরা {hit.surahNameBn} · {toBanglaDigits(hit.surahNumber)}:
                                {toBanglaDigits(hit.ayahNumber)}
                              </p>
                              <p className="text-xs sm:text-sm text-stone-800 dark:text-stone-200 leading-relaxed">
                                {hit.bangla}
                              </p>
                            </div>
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => void handleInsertSearchHit(hit)}
                              className="min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#14231D] border border-stone-300 dark:border-emerald-700/70 hover:bg-emerald-800 hover:text-white hover:border-emerald-800 dark:hover:bg-emerald-700 text-xs font-semibold text-stone-800 dark:text-stone-100 inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer"
                            >
                              {busy ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Plus className="w-3.5 h-3.5" />
                              )}
                              <span>যোগ করুন</span>
                            </button>
                          </div>
                        );
                      })}
                      {quranHits.length > quranVisibleCount && (
                        <div className="pt-2.5 text-center">
                          <button
                            type="button"
                            onClick={() => setQuranVisibleCount((c) => c + 15)}
                            className="min-h-[38px] px-3.5 rounded-lg text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
                          >
                            আরও আয়াত দেখুন ({toBanglaDigits(quranHits.length - quranVisibleCount)}টি বাকি)
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <p className="text-[11px] text-stone-500 dark:text-stone-400 pt-1">
            উৎস: AlQuran.cloud (অনুবাদ: মাওলানা মুহিউদ্দীন খান) ও QuranEnc.com (Rowwad Translation Center)
          </p>
        </div>
      ) : (
        /* Hadith Tab — HadeethEnc.com */
        <div className="space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={topicQuery}
              onChange={(e) => {
                setTopicQuery(e.target.value);
                if (e.target.value.trim()) {
                  setSelectedCategory(null);
                }
              }}
              placeholder="বিষয় লিখুন (যেমন: সালাত, জানাযা, ঈদ, তাওবা, পিতা-মাতা)..."
              className="w-full min-h-[44px] pl-10 pr-10 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
            />
            {topicQuery && (
              <button
                type="button"
                aria-label="মুছুন"
                onClick={() => setTopicQuery('')}
                className="min-w-[36px] min-h-[36px] absolute right-1 top-1/2 -translate-y-1/2 rounded-lg text-stone-500 hover:bg-stone-100 dark:hover:bg-emerald-900/40 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {!selectedCategory && !topicQuery.trim() && (
            <div className="flex flex-wrap items-center gap-1.5">
              {HADEETH_QUICK_TOPICS.map((topic) => (
                <button
                  key={topic}
                  type="button"
                  onClick={() => setTopicQuery(topic)}
                  className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-xs font-medium text-stone-700 dark:text-stone-300 hover:border-emerald-500 hover:text-stone-900 dark:hover:text-white whitespace-nowrap cursor-pointer"
                >
                  {topic}
                </button>
              ))}
            </div>
          )}

          {isLoadingCats ? (
            <div className="py-6 flex items-center justify-center gap-2 text-xs text-stone-600 dark:text-stone-400">
              <Loader2 className="w-4 h-4 animate-spin" />
              <span>হাদীসের বিষয়ভিত্তিক সূচী লোড হচ্ছে...</span>
            </div>
          ) : catsError ? (
            <div className="py-4 space-y-2 text-center">
              <p className="text-xs sm:text-sm text-red-700 dark:text-red-300">{catsError}</p>
              <button
                type="button"
                onClick={() => void loadCategories()}
                className="min-h-[38px] px-3.5 rounded-xl bg-white dark:bg-[#111C18] border border-stone-300 dark:border-emerald-800 text-xs font-semibold text-stone-800 dark:text-stone-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>আবার চেষ্টা করুন</span>
              </button>
            </div>
          ) : selectedCategory ? (
            <div className="space-y-2.5 pt-1 border-t border-stone-200 dark:border-emerald-900/50">
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedCategory(null);
                    setExpandedId(null);
                  }}
                  className="min-h-[36px] text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  <span>সব বিষয়</span>
                </button>
                <span className="text-xs text-stone-600 dark:text-stone-400 tabular-nums">
                  {toBanglaDigits(hadeethTotal)}টি হাদীস
                </span>
              </div>

              <p className="text-sm font-bold text-stone-900 dark:text-stone-100">
                {selectedCategory.title}
              </p>

              {childCategories.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pb-1">
                  {childCategories.slice(0, 12).map((sub) => (
                    <button
                      key={sub.id}
                      type="button"
                      onClick={() => void handleOpenCategory(sub)}
                      className="min-h-[32px] px-2.5 rounded-lg bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-[11px] font-medium text-stone-700 dark:text-stone-300 hover:border-emerald-500 cursor-pointer"
                    >
                      {sub.title} ({toBanglaDigits(sub.hadeethsCount)})
                    </button>
                  ))}
                </div>
              )}

              {hadeethItems.length >= 8 && (
                <input
                  type="text"
                  value={titleFilter}
                  onChange={(e) => setTitleFilter(e.target.value)}
                  placeholder="এই তালিকার ভেতর শিরোনাম দিয়ে খুঁজুন..."
                  className="w-full min-h-[38px] px-3 rounded-lg bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                />
              )}

              {isLoadingList ? (
                <div className="py-6 flex items-center justify-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>হাদীস লোড হচ্ছে...</span>
                </div>
              ) : listError ? (
                <p className="text-xs sm:text-sm text-red-700 dark:text-red-300 py-2">{listError}</p>
              ) : (
                <div className="max-h-[340px] overflow-y-auto divide-y divide-stone-200 dark:divide-emerald-900/40 pr-1">
                  {visibleHadeethItems.map((item) => {
                    const isOpen = expandedId === item.id;
                    const detail = detailsById[item.id];
                    const isLoadingThis = loadingDetailId === item.id;
                    return (
                      <div key={item.id} className="py-1.5">
                        <button
                          type="button"
                          onClick={() => void handleToggleHadeeth(item.id)}
                          aria-expanded={isOpen}
                          className="w-full min-h-[44px] py-1.5 text-left flex items-start justify-between gap-2 text-xs sm:text-sm font-medium text-stone-900 dark:text-stone-100 hover:text-emerald-800 dark:hover:text-emerald-300 cursor-pointer"
                        >
                          <span className="leading-snug">{item.title}</span>
                          {isOpen ? (
                            <ChevronUp className="w-4 h-4 shrink-0 mt-0.5 text-stone-500" />
                          ) : (
                            <ChevronDown className="w-4 h-4 shrink-0 mt-0.5 text-stone-500" />
                          )}
                        </button>

                        {isOpen && (
                          <div className="pt-2 pb-2.5 space-y-2.5">
                            {isLoadingThis ? (
                              <div className="py-2 flex items-center gap-2 text-xs text-stone-600 dark:text-stone-400">
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                <span>আরবি ও পূর্ণ অনুবাদ লোড হচ্ছে...</span>
                              </div>
                            ) : detailError && !detail ? (
                              <p className="text-xs text-red-700 dark:text-red-300">{detailError}</p>
                            ) : detail ? (
                              <>
                                {detail.hadeethAr && (
                                  <p
                                    dir="rtl"
                                    className="font-arabic text-lg text-right leading-[2.1] text-stone-900 dark:text-stone-100"
                                  >
                                    {detail.hadeethAr}
                                  </p>
                                )}
                                <p className="text-xs sm:text-sm leading-relaxed text-stone-800 dark:text-stone-200 whitespace-pre-line">
                                  {detail.hadeethBn}
                                </p>
                                <p className="text-xs font-medium text-stone-600 dark:text-stone-400">
                                  {[detail.attribution, detail.grade ? `মান: ${detail.grade}` : '']
                                    .filter(Boolean)
                                    .join(' · ')}
                                </p>

                                {detail.explanation && (
                                  <div className="space-y-1">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setShowExplanationId((prev) =>
                                          prev === detail.id ? null : detail.id
                                        )
                                      }
                                      className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
                                    >
                                      {showExplanationId === detail.id
                                        ? 'ব্যাখ্যা লুকান'
                                        : 'সংক্ষিপ্ত ব্যাখ্যা পড়ুন'}
                                    </button>
                                    {showExplanationId === detail.id && (
                                      <p className="text-xs leading-relaxed text-stone-700 dark:text-stone-300 whitespace-pre-line pt-1">
                                        {detail.explanation}
                                      </p>
                                    )}
                                  </div>
                                )}

                                <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                                  <div className="flex flex-wrap items-center gap-3 text-xs text-stone-700 dark:text-stone-300">
                                    <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                      <input
                                        type="checkbox"
                                        checked={includeHadithArabic}
                                        onChange={(e) => setIncludeHadithArabic(e.target.checked)}
                                        className="w-4 h-4 rounded border-stone-300 text-emerald-700"
                                      />
                                      <span>আরবি</span>
                                    </label>
                                    {detail.explanation && (
                                      <label className="inline-flex items-center gap-1.5 cursor-pointer select-none">
                                        <input
                                          type="checkbox"
                                          checked={includeHadithExplanation}
                                          onChange={(e) =>
                                            setIncludeHadithExplanation(e.target.checked)
                                          }
                                          className="w-4 h-4 rounded border-stone-300 text-emerald-700"
                                        />
                                        <span>ব্যাখ্যাসহ</span>
                                      </label>
                                    )}
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleInsertHadeeth(detail)}
                                    className="min-h-[40px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                                  >
                                    <Plus className="w-3.5 h-3.5" />
                                    <span>খুতবায় যোগ করুন</span>
                                  </button>
                                </div>
                              </>
                            ) : null}
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {hadeethPage < hadeethLastPage && !titleFilter.trim() && (
                    <div className="pt-2.5 text-center">
                      <button
                        type="button"
                        disabled={isLoadingMore}
                        onClick={() => void handleLoadMoreHadeeths()}
                        className="min-h-[38px] px-4 rounded-lg text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                        <span>আরও হাদীস দেখুন</span>
                      </button>
                    </div>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="max-h-[280px] overflow-y-auto divide-y divide-stone-200 dark:divide-emerald-900/40 pr-1">
              {(topicQuery.trim() ? matchingCategories : rootCategories).length === 0 ? (
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 py-3">
                  “{topicQuery.trim()}” নামে কোনো বিষয় পাওয়া যায়নি। অন্য একটি শব্দ (যেমন: সালাত, সিয়াম, জানাযা, ঈদ, তাওবা) লিখুন।
                </p>
              ) : (
                (topicQuery.trim() ? matchingCategories : rootCategories).map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => void handleOpenCategory(cat)}
                    className="w-full min-h-[46px] py-2 text-left flex items-center justify-between gap-3 hover:text-emerald-800 dark:hover:text-emerald-300 cursor-pointer"
                  >
                    <span className="text-xs sm:text-sm font-medium text-stone-900 dark:text-stone-100 leading-snug">
                      {cat.title}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs text-stone-500 dark:text-stone-400 tabular-nums whitespace-nowrap shrink-0">
                      <span>{toBanglaDigits(cat.hadeethsCount)}টি</span>
                      <ChevronRight className="w-3.5 h-3.5" />
                    </span>
                  </button>
                ))
              )}
            </div>
          )}

          <p className="text-[11px] text-stone-500 dark:text-stone-400 pt-1">
            উৎস: HadeethEnc.com (বিনামূল্যে উন্মুক্ত হাদীস বিশ্বকোষ — মূল অনুবাদ অপরিবর্তিত রাখুন)
          </p>
        </div>
      )}
    </div>
  );
};
