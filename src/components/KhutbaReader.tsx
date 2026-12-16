import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  ChevronUp,
  Edit3,
  ExternalLink,
  FileText,
  Minus,
  Moon,
  Pin,
  Plus,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Sun,
  Trash2,
} from 'lucide-react';
import { Khutba } from '../types';
import { InlineSegment, isMostlyArabic, parseKhutbaContent } from '../utils/khutbaParser';
import { toBanglaDigits } from '../utils/bdCalendar';
import { getGoogleDocEditUrl } from '../utils/googleDocs';
import { useWakeLock } from '../hooks/useWakeLock';

interface KhutbaReaderProps {
  khutba: Khutba;
  fontSize: number;
  onChangeFontSize: (size: number) => void;
  isDark: boolean;
  onToggleDark: () => void;
  onBack?: () => void;
  onTogglePin: (khutba: Khutba) => void;
  onEdit: (khutba: Khutba) => void;
  onDelete: (khutba: Khutba) => void;
  onResetStarter: (khutba: Khutba) => void;
  onSyncGoogleDoc?: (khutba: Khutba) => void;
  isSyncingGoogleDoc?: boolean;
  hasGoogleDocUpdate?: boolean;
  onImportGoogleDoc?: (khutba: Khutba) => void;
}

const END_ARABIC_FIRST_KHUTBA_CONCLUSION =
  'بَارَكَ اللَّهُ لَنَا وَلَكُمْ فِي الْقُرْآنِ الْعَظِيمِ، وَنَفَعَنَا وَإِيَّاكُمْ بِالْآيَاتِ وَالذِّكْرِ الْحَكِيمِ. أَقُولُ قَوْلِي هَذَا، وَأَسْتَغْفِرُ اللَّهَ الْعَظِيمَ لِي وَلَكُمْ وَلِسَائِرِ الْمُسْلِمِينَ مِنْ كُلِّ ذَنْبٍ؛ فَاسْتَغْفِرُوهُ إِنَّهُ هُوَ الْغَفُورُ الرَّحِيمُ.';

const END_ARABIC_SANI_KHUTBA = `الْحَمْدُ لِلَّهِ وَكَفَى، وَسَلَامٌ عَلَى عِبَادِهِ الَّذِينَ اصْطَفَى، وَأَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ.
أَمَّا بَعْدُ: فَيَا عِبَادَ اللَّهِ! أُوصِيكُمْ وَنَفْسِي بِتَقْوَى اللَّهِ عَزَّ وَجَلَّ، قَالَ اللَّهُ تَعَالَى:
﴿يَا أَيُّهَا الَّذِينَ آمَنُوا اتَّقُوا اللَّهَ حَقَّ تُقَاتِهِ وَلَا تَمُوتُنَّ إِلَّا وَأَنْتُمْ مُسْلِمُونَ﴾.
وَقَالَ تَعَالَى: ﴿إِنَّ اللَّهَ وَمَلَائِكَتَهُ يُصَلُّونَ عَلَى النَّبِيِّ ۚ يَا أَيُّهَا الَّذِينَ آمَنُوا صَلُّوا عَلَيْهِ وَسَلِّمُوا تَسْلِيمًا﴾.

اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ، كَمَا صَلَّيْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ.
اللَّهُمَّ بَارِكْ عَلَى مُحَمَّدٍ وَعَلَى آلِ مُحَمَّدٍ، كَمَا بَارَكْتَ عَلَى إِبْرَاهِيمَ وَعَلَى آلِ إِبْرَاهِيمَ، إِنَّكَ حَمِيدٌ مَجِيدٌ.
وَارْضَ اللَّهُمَّ عَنِ الْخُلَفَاءِ الرَّاشِدِينَ: أَبِي بَكْرٍ وَعُمَرَ وَعُثْمَانَ وَعَلِيٍّ، وَعَنْ سَائِرِ الصَّحَابَةِ وَالتَّابِعِينَ، وَعَنَّا مَعَهُمْ بِرَحْمَتِكَ يَا أَرْحَمَ الرَّاحِمِينَ.

اللَّهُمَّ أَعِزَّ الْإِسْلَامَ وَالْمُسْلِمِينَ، وَأَذِلَّ الشِّرْكَ وَالْمُشْرِكِينَ، وَاغْفِرْ لِلْمُؤْمِنِينَ وَالْمُؤْمِنَاتِ، وَالْمُسْلِمِينَ وَالْمُسْلِمَاتِ، الْأَحْيَاءِ مِنْهُمْ وَالْأَمْوَاتِ. رَبَّنَا آتِنَا فِي الدُّنْيَا حَسَنَةً وَفِي الْآخِرَةِ حَسَنَةً وَقِنَا عَذَابَ النَّارِ.

عِبَادَ اللَّهِ! ﴿إِنَّ اللَّهَ يَأْمُرُ بِالْعَدْلِ وَالْإِحْسَانِ وَإِيتَاءِ ذِي الْقُرْبَىٰ وَيَنْهَىٰ عَنِ الْفَحْشَاءِ وَالْمُنْكَرِ وَالْبَغْيِ ۚ يَعِظُكُمْ لَعَلَّكُمْ تَذَكَّرُونَ﴾. فَاذْكُرُوا اللَّهَ الْعَظِيمَ يَذْكُرْكُمْ، وَاشْكُرُوهُ عَلَى نِعَمِهِ يَزِدْكُمْ، وَلَذِكْرُ اللَّهِ أَكْبَرُ، وَاللَّهُ يَعْلَمُ مَا تَصْنَعُونَ.`;

export const KhutbaReader: React.FC<KhutbaReaderProps> = ({
  khutba,
  fontSize,
  onChangeFontSize,
  isDark,
  onToggleDark,
  onBack,
  onTogglePin,
  onEdit,
  onDelete,
  onResetStarter,
  onSyncGoogleDoc,
  isSyncingGoogleDoc = false,
  hasGoogleDocUpdate = false,
  onImportGoogleDoc,
}) => {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [showEndArabicDraft, setShowEndArabicDraft] = useState(false);

  useEffect(() => {
    setConfirmDelete(false);
    setConfirmReset(false);
    setShowEndArabicDraft(false);
  }, [khutba.id]);

  // Automatically engage screen wake lock while reading a Khutba on the mimbar
  const wakeLock = useWakeLock(true);

  const { blocks } = useMemo(() => parseKhutbaContent(khutba.content), [khutba.content]);
  const isEmpty = !khutba.content.trim() && !khutba.arabicIntro.trim();

  const showEndArabicKhutba =
    khutba.category !== 'ভূমিকা' &&
    khutba.category !== 'জুমুআর সানী খুতবা' &&
    khutba.category !== 'জানাযার খুতবা';

  const isEidKhutba =
    khutba.category === 'ঈদুল ফিতরের খুতবা' || khutba.category === 'ঈদুল আযহার খুতবা';

  const renderInlineSegment = (seg: InlineSegment, idx: number) => {
    if (seg.type === 'bold') {
      return (
        <strong key={idx} className="font-bold text-black dark:text-white">
          {seg.text}
        </strong>
      );
    }

    if (seg.type === 'arabic') {
      return (
        <span
          key={idx}
          className="font-arabic inline-block px-1 text-[1.15em] text-black dark:text-white"
        >
          {seg.text}
        </span>
      );
    }

    if (seg.type === 'quran-ref' || seg.type === 'hadith-ref') {
      return (
        <span key={idx} className="font-semibold text-black dark:text-white">
          {seg.text}
        </span>
      );
    }

    return <React.Fragment key={idx}>{seg.text}</React.Fragment>;
  };

  return (
    <article className="rounded-3xl bg-white dark:bg-[#111111] border border-neutral-300 dark:border-neutral-800 shadow-sm overflow-hidden">
      {/* Mimbar Reader Control Toolbar */}
      <div className="sticky top-0 z-20 bg-white/95 dark:bg-[#111111]/95 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 px-3.5 sm:px-6 py-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="lg:hidden min-h-[40px] px-3 rounded-xl bg-neutral-100 dark:bg-neutral-900 text-black dark:text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>তালিকা</span>
            </button>
          )}

          {/* Font Size Adjuster */}
          <div
            aria-label="ফন্ট সাইজ নিয়ন্ত্রণ"
            className="inline-flex items-center bg-neutral-100 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl p-0.5"
          >
            <button
              type="button"
              onClick={() => onChangeFontSize(Math.max(14, fontSize - 2))}
              disabled={fontSize <= 14}
              aria-label="ফন্ট ছোট করুন"
              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-black dark:text-white hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Minus className="w-4 h-4" />
            </button>
            <span className="px-2 text-xs font-semibold tabular-nums text-black dark:text-white select-none">
              {toBanglaDigits(fontSize)}
            </span>
            <button
              type="button"
              onClick={() => onChangeFontSize(Math.min(34, fontSize + 2))}
              disabled={fontSize >= 34}
              aria-label="ফন্ট বড় করুন"
              className="min-w-[36px] min-h-[36px] rounded-lg flex items-center justify-center text-black dark:text-white hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-40 transition-colors cursor-pointer"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          {/* Wake Lock Toggle */}
          <button
            type="button"
            onClick={wakeLock.toggleLock}
            title={
              wakeLock.errorMessage ||
              'খুতবার সময় মোবাইলের স্ক্রিন স্বয়ংক্রিয়ভাবে বন্ধ হওয়া থেকে বিরত রাখবে'
            }
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              wakeLock.isActive
                ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 border-neutral-300 dark:border-neutral-700'
            }`}
          >
            <Smartphone className="w-3.5 h-3.5" />
            <span>{wakeLock.isActive ? 'ডিসপ্লে অন: চালু' : 'ডিসপ্লে অন'}</span>
          </button>

          {/* Quick Night Mode Toggle */}
          <button
            type="button"
            onClick={onToggleDark}
            aria-label={isDark ? 'ডে মোড' : 'নাইট মোড'}
            className="min-w-[38px] min-h-[38px] px-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-black dark:text-white inline-flex items-center justify-center transition-colors cursor-pointer"
          >
            {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
          </button>
        </div>

        {/* Author Actions — Pin & Direct Edit */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={() => onTogglePin(khutba)}
            aria-label={khutba.isPinned ? 'পিন সরান' : 'খুতবা পিন করুন'}
            aria-pressed={khutba.isPinned}
            title={khutba.isPinned ? 'পিন সরান' : 'হোম পেজে পিন করে রাখুন'}
            className={`min-h-[38px] px-3 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              khutba.isPinned
                ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                : 'bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-black dark:text-white border-neutral-300 dark:border-neutral-700'
            }`}
          >
            <Pin className={`w-3.5 h-3.5 ${khutba.isPinned ? 'fill-current' : ''}`} />
            <span>{khutba.isPinned ? 'পিনকৃত' : 'পিন'}</span>
          </button>

          {khutba.googleDocId && onSyncGoogleDoc && (
            <button
              type="button"
              onClick={() => onSyncGoogleDoc(khutba)}
              disabled={isSyncingGoogleDoc}
              title="যুক্ত Google Docs ফাইল থেকে নতুন লেখা আনুন"
              className="min-h-[38px] px-3 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isSyncingGoogleDoc ? 'animate-spin' : ''}`} />
              <span>{isSyncingGoogleDoc ? 'আপডেট হচ্ছে...' : 'Docs আপডেট'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onEdit(khutba)}
            className="min-h-[38px] px-3 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Edit3 className="w-3.5 h-3.5" />
            <span>{isEmpty ? 'লিখুন' : 'সম্পাদনা'}</span>
          </button>

          {khutba.isEditedStarter ? (
            confirmReset ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetStarter(khutba);
                  }}
                  className="min-h-[38px] px-2.5 rounded-xl bg-black dark:bg-white text-white dark:text-black text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  মূল সংস্করণে ফিরুন
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[38px] px-2.5 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-black dark:text-white text-xs font-medium cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                title="মূল সংস্করণে ফিরিয়ে আনুন"
                aria-label="মূল সংস্করণে ফিরুন"
                className="min-w-[38px] min-h-[38px] px-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 text-xs font-medium inline-flex items-center justify-center gap-1 transition-colors whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">রিসেট</span>
              </button>
            )
          ) : !khutba.isStarter ? (
            confirmDelete ? (
              <div className="inline-flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmDelete(false);
                    onDelete(khutba);
                  }}
                  className="min-h-[38px] px-2.5 rounded-xl bg-black dark:bg-white text-white dark:text-black text-xs font-semibold cursor-pointer"
                >
                  নিশ্চিত মুছুন
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDelete(false)}
                  className="min-h-[38px] px-2.5 rounded-xl bg-neutral-200 dark:bg-neutral-800 text-black dark:text-white text-xs font-medium cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDelete(true)}
                aria-label="খুতবা মুছে ফেলুন"
                className="min-w-[38px] min-h-[38px] px-2.5 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 text-black dark:text-white border border-neutral-300 dark:border-neutral-700 inline-flex items-center justify-center transition-colors cursor-pointer"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            )
          ) : null}
        </div>
      </div>

      {/* Quiet Monochrome Update Banner When Linked Google Doc Changed */}
      {khutba.googleDocId && hasGoogleDocUpdate && onSyncGoogleDoc && (
        <div className="px-4 sm:px-6 py-2.5 bg-neutral-100 dark:bg-neutral-900 border-b border-neutral-300 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs text-black dark:text-neutral-100">
          <span className="font-medium">
            যুক্ত Google Docs ফাইলে নতুন পরিবর্তন পাওয়া গেছে।
          </span>
          <button
            type="button"
            onClick={() => onSyncGoogleDoc(khutba)}
            disabled={isSyncingGoogleDoc}
            className="min-h-[34px] px-3 rounded-lg bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black font-semibold inline-flex items-center gap-1.5 whitespace-nowrap disabled:opacity-60 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isSyncingGoogleDoc ? 'animate-spin' : ''}`} />
            <span>{isSyncingGoogleDoc ? 'আপডেট হচ্ছে...' : 'এখনই আপডেট করুন'}</span>
          </button>
        </div>
      )}

      {/* Unified Single Black-and-White Book Page */}
      <div className="p-5 sm:p-8 lg:p-10 space-y-5 bg-white dark:bg-[#111111] text-black dark:text-neutral-100">
        {/* Khutba Header */}
        <header className="space-y-2.5 pb-5 border-b border-neutral-300 dark:border-neutral-700">
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-medium text-neutral-700 dark:text-neutral-300">
            <span className="font-semibold text-black dark:text-white">{khutba.category}</span>
            {khutba.khutbaDate && (
              <>
                <span aria-hidden="true">·</span>
                <span>{khutba.khutbaDate}</span>
              </>
            )}
            {khutba.isEditedStarter && (
              <>
                <span aria-hidden="true">·</span>
                <span className="font-semibold text-black dark:text-white">সম্পাদিত</span>
              </>
            )}
            {khutba.isLocalOnly && (
              <>
                <span aria-hidden="true">·</span>
                <span>ডিভাইসে সংরক্ষিত</span>
              </>
            )}
            {khutba.googleDocId && (
              <>
                <span aria-hidden="true">·</span>
                <a
                  href={getGoogleDocEditUrl(khutba.googleDocId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 underline underline-offset-2 text-black dark:text-white hover:opacity-75"
                >
                  <span>Google Docs: {khutba.googleDocName || 'খুলুন'}</span>
                  <ExternalLink className="w-3 h-3" />
                </a>
              </>
            )}
          </div>

          <h1
            className="font-display font-bold text-black dark:text-white leading-snug text-balance"
            style={{ fontSize: `${Math.round(fontSize * 1.45)}px` }}
          >
            {khutba.title}
          </h1>

          {khutba.summary && (
            <p className="text-sm sm:text-base text-neutral-700 dark:text-neutral-300 leading-relaxed">
              {khutba.summary}
            </p>
          )}
        </header>

        {isEmpty ? (
          <div className="rounded-2xl border border-dashed border-neutral-400 dark:border-neutral-600 px-6 py-10 text-center space-y-4">
            <div className="space-y-1.5 max-w-md mx-auto">
              <h2 className="font-display text-xl font-bold text-black dark:text-white">
                এই শিরোনামের খুতবা এখনো লেখা হয়নি
              </h2>
              <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
                কুরআন ও হাদীস অ্যাপ থেকে আয়াত, হাদীস ও আপনার নিজস্ব আলোচনা কপি করে সহজেই এখানে সাজিয়ে সংরক্ষণ করুন।
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => onEdit(khutba)}
                className="min-h-[44px] px-4 py-2 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Edit3 className="w-4 h-4" />
                <span>খুতবাটি লিখুন ও সম্পাদনা করুন</span>
              </button>
              {onImportGoogleDoc && (
                <button
                  type="button"
                  onClick={() => onImportGoogleDoc(khutba)}
                  className="min-h-[44px] px-4 py-2 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-black dark:text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
                >
                  <FileText className="w-4 h-4" />
                  <span>Google Docs থেকে আনুন</span>
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {/* Arabic Introduction on the same page */}
            {khutba.arabicIntro.trim() && (
              <div className="pb-4 border-b border-neutral-200 dark:border-neutral-800">
                <p
                  className="font-arabic text-black dark:text-white leading-[2.2] text-right whitespace-pre-line"
                  style={{ fontSize: `${Math.round(fontSize * 1.25)}px` }}
                >
                  {khutba.arabicIntro}
                </p>
              </div>
            )}

            {/* Parsed Khutba Body — Unified Black & White */}
            <div
              className="space-y-5 text-black dark:text-neutral-100 leading-[1.9]"
              style={{ fontSize: `${fontSize}px` }}
            >
              {blocks.map((block, index) => {
                if (block.type === 'heading') {
                  const headingScale =
                    block.level === 1 ? 1.3 : block.level === 2 ? 1.18 : 1.08;
                  return (
                    <h2
                      key={index}
                      className="font-display font-bold pt-3 pb-1.5 text-black dark:text-white border-b border-neutral-300 dark:border-neutral-700"
                      style={{ fontSize: `${Math.round(fontSize * headingScale)}px` }}
                    >
                      {block.text}
                    </h2>
                  );
                }

                if (block.type === 'quran' || block.type === 'hadith') {
                  const label = block.type === 'quran' ? 'আল-কুরআন:' : 'হাদীস শরীফ:';
                  return (
                    <div key={index} className="py-1.5 space-y-2 whitespace-pre-line">
                      <span className="block text-[0.82em] font-bold text-black dark:text-white tracking-wide">
                        {label}
                      </span>
                      {block.text.split('\n').map((line, lIdx) => {
                        const hasArabic = isMostlyArabic(line);
                        return (
                          <p
                            key={lIdx}
                            className={
                              hasArabic
                                ? 'font-arabic text-right text-black dark:text-white leading-[2.15]'
                                : 'text-black dark:text-neutral-100 leading-[1.85]'
                            }
                            style={
                              hasArabic
                                ? { fontSize: `${Math.round(fontSize * 1.25)}px` }
                                : undefined
                            }
                          >
                            {line}
                          </p>
                        );
                      })}
                    </div>
                  );
                }

                if (block.type === 'arabic') {
                  return (
                    <p
                      key={index}
                      className="font-arabic text-right text-black dark:text-white leading-[2.2] whitespace-pre-line py-1"
                      style={{ fontSize: `${Math.round(fontSize * 1.25)}px` }}
                    >
                      {block.text}
                    </p>
                  );
                }

                return (
                  <p key={index} className="leading-[1.9] text-black dark:text-neutral-100">
                    {block.segments.map((seg, sIdx) => renderInlineSegment(seg, sIdx))}
                  </p>
                );
              })}
            </div>
          </>
        )}

        {/* End of the Same Page: Complete Arabic Khutba (Conclusion + Sani Khutba) */}
        {showEndArabicKhutba && (
          isEmpty ? (
            <div className="pt-4 border-t border-neutral-200 dark:border-neutral-800">
              <button
                type="button"
                onClick={() => setShowEndArabicDraft((prev) => !prev)}
                aria-expanded={showEndArabicDraft}
                className="min-h-[40px] text-xs font-semibold text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white inline-flex items-center gap-1.5 cursor-pointer"
              >
                <span>
                  শেষাংশের আরবি সানী খুতবা দেখুন (লেখা যোগ করলে স্বয়ংক্রিয়ভাবে দেখাবে)
                </span>
                {showEndArabicDraft ? (
                  <ChevronUp className="w-4 h-4" />
                ) : (
                  <ChevronDown className="w-4 h-4" />
                )}
              </button>
              {showEndArabicDraft && (
                <section
                  aria-label="খুতবার শেষাংশ ও আরবি সানী খুতবা"
                  className="mt-4 pt-5 border-t border-neutral-300 dark:border-neutral-700 space-y-5"
                >
                  <div className="space-y-2">
                    <h2
                      className="font-display font-bold text-black dark:text-white"
                      style={{ fontSize: `${Math.round(fontSize * 1.15)}px` }}
                    >
                      প্রথম খুতবার সমাপ্তি (আরবি)
                    </h2>
                    <p
                      className="font-arabic text-right text-black dark:text-white leading-[2.2]"
                      style={{ fontSize: `${Math.round(fontSize * 1.25)}px` }}
                    >
                      {END_ARABIC_FIRST_KHUTBA_CONCLUSION}
                    </p>
                  </div>
                  <div className="pt-4 border-t border-neutral-300 dark:border-neutral-700 space-y-3">
                    <h2
                      className="font-display font-bold text-black dark:text-white"
                      style={{ fontSize: `${Math.round(fontSize * 1.18)}px` }}
                    >
                      {isEidKhutba
                        ? 'দ্বিতীয় খুতবা (শুরুতে ৭ বার তাকবীর ও সানী আরবি খুতবা)'
                        : 'দ্বিতীয় খুতবা (সানী আরবি খুতবা)'}
                    </h2>
                    <p
                      className="font-arabic text-right text-black dark:text-white leading-[2.25] whitespace-pre-line"
                      style={{ fontSize: `${Math.round(fontSize * 1.25)}px` }}
                    >
                      {END_ARABIC_SANI_KHUTBA}
                    </p>
                  </div>
                </section>
              )}
            </div>
          ) : (
            <section
              aria-label="খুতবার শেষাংশ ও আরবি সানী খুতবা"
              className="mt-8 pt-6 border-t-2 border-neutral-800 dark:border-neutral-300 space-y-5"
            >
              <div className="space-y-2">
                <h2
                  className="font-display font-bold text-black dark:text-white"
                  style={{ fontSize: `${Math.round(fontSize * 1.15)}px` }}
                >
                  প্রথম খুতবার সমাপ্তি (আরবি)
                </h2>
                <p
                  className="font-arabic text-right text-black dark:text-white leading-[2.2]"
                  style={{ fontSize: `${Math.round(fontSize * 1.25)}px` }}
                >
                  {END_ARABIC_FIRST_KHUTBA_CONCLUSION}
                </p>
              </div>

              <div className="pt-4 border-t border-neutral-300 dark:border-neutral-700 space-y-3">
                <h2
                  className="font-display font-bold text-black dark:text-white"
                  style={{ fontSize: `${Math.round(fontSize * 1.18)}px` }}
                >
                  {isEidKhutba
                    ? 'দ্বিতীয় খুতবা (শুরুতে ৭ বার তাকবীর ও সানী আরবি খুতবা)'
                    : 'দ্বিতীয় খুতবা (সানী আরবি খুতবা)'}
                </h2>
                <p
                  className="font-arabic text-right text-black dark:text-white leading-[2.25] whitespace-pre-line"
                  style={{ fontSize: `${Math.round(fontSize * 1.25)}px` }}
                >
                  {END_ARABIC_SANI_KHUTBA}
                </p>
              </div>
            </section>
          )
        )}
      </div>
    </article>
  );
};
