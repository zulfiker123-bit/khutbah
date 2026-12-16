import React, { useMemo, useRef, useState } from 'react';
import {
  BookMarked,
  Bold,
  CalendarPlus,
  Eye,
  Heading2,
  Languages,
  LogIn,
  PenLine,
  Save,
  ScrollText,
  Sparkles,
  X,
} from 'lucide-react';
import { KHUTBA_CATEGORIES, KhutbaFormValues } from '../types';
import { getBangladeshDates, toBanglaDigits } from '../utils/bdCalendar';
import { parseKhutbaContent } from '../utils/khutbaParser';

const DEFAULT_ARABIC_HAJAT =
  'إِنَّ الْحَمْدَ لِلَّهِ، نَحْمَدُهُ وَنَسْتَعِينُهُ وَنَسْتَغْفِرُهُ، وَنَعُوذُ بِاللَّهِ مِنْ شُرُورِ أَنْفُسِنَا، وَمِنْ سَيِّئَاتِ أَعْمَالِنَا، مَنْ يَهْدِهِ اللَّهُ فَلَا مُضِلَّ لَهُ، وَمَنْ يُضْلِلْ فَلَا هَادِيَ لَهُ، وَأَشْهَدُ أَنْ لَا إِلَهَ إِلَّا اللَّهُ وَحْدَهُ لَا شَرِيكَ لَهُ، وَأَشْهَدُ أَنَّ مُحَمَّدًا عَبْدُهُ وَرَسُولُهُ.';

interface KhutbaEditorProps {
  initialValues: KhutbaFormValues;
  isEditing: boolean;
  isAuthenticated: boolean;
  isSaving: boolean;
  hijriOffset: number;
  onSignIn: () => void;
  onSave: (values: KhutbaFormValues) => Promise<void>;
  onCancel: () => void;
}

export const KhutbaEditor: React.FC<KhutbaEditorProps> = ({
  initialValues,
  isEditing,
  isAuthenticated,
  isSaving,
  hijriOffset,
  onSignIn,
  onSave,
  onCancel,
}) => {
  const [form, setForm] = useState<KhutbaFormValues>(initialValues);
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [validationError, setValidationError] = useState<string | null>(null);
  const contentRef = useRef<HTMLTextAreaElement | null>(null);

  const previewParsed = useMemo(() => parseKhutbaContent(form.content), [form.content]);

  const insertSnippet = (before: string, after: string, fallbackText: string) => {
    const textarea = contentRef.current;
    if (!textarea) {
      setForm((prev) => ({
        ...prev,
        content: `${prev.content}${prev.content ? '\n\n' : ''}${before}${fallbackText}${after}`.slice(
          0,
          50000
        ),
      }));
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = form.content.slice(start, end);
    const body = selected || fallbackText;
    const inserted = `${before}${body}${after}`;
    const nextValue = (
      form.content.slice(0, start) +
      inserted +
      form.content.slice(end)
    ).slice(0, 50000);

    setForm((prev) => ({ ...prev, content: nextValue }));
    window.requestAnimationFrame(() => {
      textarea.focus();
      const cursorEnd = start + inserted.length;
      textarea.setSelectionRange(cursorEnd, cursorEnd);
    });
  };

  const handleFillTodayDate = () => {
    const snap = getBangladeshDates(new Date(), hijriOffset);
    const formatted = `${snap.englishDateBn} · ${snap.hijriDateBn}`.slice(0, 80);
    setForm((prev) => ({ ...prev, khutbaDate: formatted }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    const content = form.content.trim();
    const category = form.category.trim();

    if (!title) {
      setValidationError('অনুগ্রহ করে খুতবার শিরোনাম লিখুন।');
      return;
    }
    if (!content) {
      setValidationError('অনুগ্রহ করে খুতবার মূল বক্তব্য লিখুন।');
      return;
    }
    if (!isAuthenticated) {
      setValidationError('খুতবা ক্লাউডে সংরক্ষণ করতে প্রথমে গুগল অ্যাকাউন্টে সাইন-ইন করুন।');
      return;
    }

    setValidationError(null);
    await onSave({
      title: title.slice(0, 200),
      category: (category || 'জুমুআর খুতবা').slice(0, 80),
      khutbaDate: form.khutbaDate.trim().slice(0, 80),
      arabicIntro: form.arabicIntro.trim().slice(0, 4000),
      content: content.slice(0, 50000),
      summary: form.summary.trim().slice(0, 500),
      isPinned: form.isPinned,
    });
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-3xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 shadow-sm overflow-hidden"
    >
      {/* Editor Header */}
      <div className="px-4 sm:px-6 py-4 border-b border-stone-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="font-display text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100">
            {isEditing ? 'খুতবা সম্পাদনা করুন' : 'নতুন খুতবা লিখুন'}
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            শিরোনাম ও কুরআন-হাদীসের রেফারেন্স বাটন ব্যবহার করে সুন্দরভাবে সাজিয়ে নিন
          </p>
        </div>

        <div className="flex items-center gap-2">
          <div className="inline-flex p-0.5 rounded-xl bg-stone-100 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50">
            <button
              type="button"
              onClick={() => setMode('write')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'write'
                  ? 'bg-white dark:bg-emerald-800 text-stone-900 dark:text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>লিখুন</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer ${
                mode === 'preview'
                  ? 'bg-white dark:bg-emerald-800 text-stone-900 dark:text-white shadow-xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>প্রিভিউ</span>
            </button>
          </div>

          <button
            type="button"
            onClick={onCancel}
            aria-label="বাতিল করুন"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-stone-100 dark:bg-[#0B1411] text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-emerald-900/40 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Sign-in Prompt Banner if not authenticated */}
      {!isAuthenticated && (
        <div className="mx-4 sm:mx-6 mt-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-3.5 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs sm:text-sm text-amber-950 dark:text-amber-100">
            খুতবা সংরক্ষণ করতে গুগল অ্যাকাউন্ট দিয়ে সাইন-ইন করুন। আপনার লেখা নিরাপদে ক্লাউডে জমা থাকবে।
          </p>
          <button
            type="button"
            onClick={onSignIn}
            className="min-h-[38px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>গুগল সাইন-ইন</span>
          </button>
        </div>
      )}

      {validationError && (
        <div className="mx-4 sm:mx-6 mt-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-4 py-2.5 text-xs sm:text-sm text-red-700 dark:text-red-200">
          {validationError}
        </div>
      )}

      {mode === 'write' ? (
        <div className="p-4 sm:p-6 space-y-5">
          {/* Title & Category */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="md:col-span-2 space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                খুতবার শিরোনাম *
              </label>
              <input
                type="text"
                required
                maxLength={200}
                value={form.title}
                onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
                placeholder="যেমন: তাকওয়া ও আত্মশুদ্ধির গুরুত্ব"
                className="w-full min-h-[44px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                বিভাগ *
              </label>
              <select
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                className="w-full min-h-[44px] px-3 py-2 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              >
                {KHUTBA_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Date Note & Summary */}
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                  খুতবার তারিখ / উপলক্ষ
                </label>
                <button
                  type="button"
                  onClick={handleFillTodayDate}
                  className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  <CalendarPlus className="w-3.5 h-3.5" />
                  <span>আজকের তারিখ বসান</span>
                </button>
              </div>
              <input
                type="text"
                maxLength={80}
                value={form.khutbaDate}
                onChange={(e) => setForm((prev) => ({ ...prev, khutbaDate: e.target.value }))}
                placeholder="যেমন: জুমুআ · ১৮ ডিসেম্বর ২০২৬"
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              />
            </div>

            <div className="space-y-1.5">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                সংক্ষিপ্ত সারমর্ম (ঐচ্ছিক)
              </label>
              <input
                type="text"
                maxLength={500}
                value={form.summary}
                onChange={(e) => setForm((prev) => ({ ...prev, summary: e.target.value }))}
                placeholder="খুতবার মূল আলোচ্য বিষয় এক লাইনে..."
                className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              />
            </div>
          </div>

          {/* Optional Arabic Intro */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                প্রারম্ভিক আরবি খুতবা (ঐচ্ছিক)
              </label>
              <button
                type="button"
                onClick={() => setForm((prev) => ({ ...prev, arabicIntro: DEFAULT_ARABIC_HAJAT }))}
                className="text-xs font-semibold text-amber-700 dark:text-amber-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>খুতবাতুল হাজাত বসান</span>
              </button>
            </div>
            <textarea
              rows={2}
              maxLength={4000}
              value={form.arabicIntro}
              onChange={(e) => setForm((prev) => ({ ...prev, arabicIntro: e.target.value }))}
              placeholder="আরবি খুতবার প্রারম্ভিক হামদ ও ছানা..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 font-arabic text-base text-right text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
            />
          </div>

          {/* Formatting & Reference Insert Toolbar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                খুতবার মূল বক্তব্য ও রেফারেন্স *
              </label>
              <span className="text-[11px] text-stone-400 tabular-nums">
                {toBanglaDigits(form.content.length)} / {toBanglaDigits(50000)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5 p-2 rounded-xl bg-stone-100 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50">
              <button
                type="button"
                onClick={() => insertSnippet('## ', '\n', 'নতুন শিরোনাম')}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#14231D] border border-stone-200 dark:border-emerald-800/60 text-xs font-semibold text-emerald-900 dark:text-amber-300 inline-flex items-center gap-1 hover:bg-emerald-50 dark:hover:bg-emerald-900/50 cursor-pointer"
              >
                <Heading2 className="w-3.5 h-3.5" />
                <span>শিরোনাম</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  insertSnippet(
                    '[quran]\n',
                    '\n[/quran]',
                    'আয়াত ও অনুবাদ লিখুন (সূরা নাম, আয়াত নং)'
                  )
                }
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-emerald-50 dark:bg-emerald-950 border border-emerald-300 dark:border-emerald-700 text-xs font-semibold text-emerald-900 dark:text-emerald-200 inline-flex items-center gap-1 hover:bg-emerald-100 dark:hover:bg-emerald-900 cursor-pointer"
              >
                <BookMarked className="w-3.5 h-3.5" />
                <span>কুরআন রেফারেন্স</span>
              </button>

              <button
                type="button"
                onClick={() =>
                  insertSnippet(
                    '[hadith]\n',
                    '\n[/hadith]',
                    'হাদীসের বাণী লিখুন (সহীহ বুখারী: হাদীস নং)'
                  )
                }
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-amber-50 dark:bg-amber-950/60 border border-amber-300 dark:border-amber-700 text-xs font-semibold text-amber-900 dark:text-amber-200 inline-flex items-center gap-1 hover:bg-amber-100 dark:hover:bg-amber-900/70 cursor-pointer"
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span>হাদীস রেফারেন্স</span>
              </button>

              <button
                type="button"
                onClick={() => insertSnippet('[arabic]\n', '\n[/arabic]', 'আরবি পাঠ লিখুন')}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#14231D] border border-stone-200 dark:border-emerald-800/60 text-xs font-semibold text-stone-700 dark:text-stone-200 inline-flex items-center gap-1 hover:bg-stone-50 dark:hover:bg-emerald-900/50 cursor-pointer"
              >
                <Languages className="w-3.5 h-3.5" />
                <span>আরবি পাঠ</span>
              </button>

              <button
                type="button"
                onClick={() => insertSnippet('**', '**', 'গুরুত্বপূর্ণ অংশ')}
                className="min-h-[34px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#14231D] border border-stone-200 dark:border-emerald-800/60 text-xs font-semibold text-stone-700 dark:text-stone-200 inline-flex items-center gap-1 hover:bg-stone-50 dark:hover:bg-emerald-900/50 cursor-pointer"
              >
                <Bold className="w-3.5 h-3.5" />
                <span>বোল্ড</span>
              </button>
            </div>

            <textarea
              ref={contentRef}
              rows={13}
              required
              maxLength={50000}
              value={form.content}
              onChange={(e) => setForm((prev) => ({ ...prev, content: e.target.value }))}
              placeholder="এখানে আপনার খুতবা লিখুন...&#10;&#10;টিপস: উপরের বাটন দিয়ে শিরোনাম, কুরআন ও হাদীস রেফারেন্স আলাদা রঙে সাজাতে পারবেন। এছাড়া প্রথম বন্ধনীতে (সূরা বাকারাহ, ২:১৮৩) বা (সহীহ বুখারী: ১) লিখলেও তা স্বয়ংক্রিয়ভাবে হাইলাইট হবে।"
              className="w-full px-4 py-3 rounded-2xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 text-sm sm:text-base leading-relaxed text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
            />
          </div>

          <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-stone-700 dark:text-stone-300 cursor-pointer select-none">
            <input
              type="checkbox"
              checked={form.isPinned}
              onChange={(e) => setForm((prev) => ({ ...prev, isPinned: e.target.checked }))}
              className="w-4 h-4 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>খুতবাটি তালিকার উপরে পিন করে রাখুন</span>
          </label>
        </div>
      ) : (
        /* Live Preview Tab — Unified Black & White */
        <div className="p-5 sm:p-8 space-y-5 bg-white dark:bg-[#111111] text-black dark:text-neutral-100">
          <h3 className="font-display text-2xl font-bold text-black dark:text-white border-b border-neutral-300 dark:border-neutral-700 pb-3">
            {form.title || 'শিরোনামহীন খুতবা'}
          </h3>
          {form.arabicIntro.trim() && (
            <div className="pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <p className="font-arabic text-xl text-right leading-[2.15] text-black dark:text-white">
                {form.arabicIntro}
              </p>
            </div>
          )}
          <div className="space-y-4 text-base leading-[1.9]">
            {previewParsed.blocks.map((block, idx) => {
              if (block.type === 'heading') {
                return (
                  <h4
                    key={idx}
                    className="font-display text-xl font-bold text-black dark:text-white border-b border-neutral-300 dark:border-neutral-700 pb-1"
                  >
                    {block.text}
                  </h4>
                );
              }
              if (block.type === 'quran' || block.type === 'hadith') {
                return (
                  <div key={idx} className="py-1 text-black dark:text-neutral-100 whitespace-pre-line">
                    <span className="block text-xs font-bold text-black dark:text-white mb-1">
                      {block.type === 'quran' ? 'আল-কুরআন:' : 'হাদীস শরীফ:'}
                    </span>
                    {block.text}
                  </div>
                );
              }
              if (block.type === 'arabic') {
                return (
                  <p
                    key={idx}
                    className="font-arabic text-xl text-right leading-[2.15] text-black dark:text-white"
                  >
                    {block.text}
                  </p>
                );
              }
              return (
                <p key={idx} className="text-black dark:text-neutral-100">
                  {block.segments.map((s, sIdx) => {
                    if (s.type === 'quran-ref' || s.type === 'hadith-ref') {
                      return (
                        <span key={sIdx} className="font-semibold text-black dark:text-white">
                          {s.text}
                        </span>
                      );
                    }
                    if (s.type === 'bold') {
                      return <strong key={sIdx}>{s.text}</strong>;
                    }
                    return <React.Fragment key={sIdx}>{s.text}</React.Fragment>;
                  })}
                </p>
              );
            })}
          </div>
        </div>
      )}

      {/* Footer Save Bar */}
      <div className="px-4 sm:px-6 py-4 bg-stone-50 dark:bg-[#0C1612] border-t border-stone-200 dark:border-emerald-900/50 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="min-h-[42px] px-4 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-emerald-950 cursor-pointer"
        >
          বাতিল
        </button>
        <button
          type="submit"
          disabled={isSaving}
          className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer"
        >
          <Save className="w-4 h-4" />
          <span>{isSaving ? 'সংরক্ষণ হচ্ছে...' : isEditing ? 'হালনাগাদ করুন' : 'খুতবা সংরক্ষণ করুন'}</span>
        </button>
      </div>
    </form>
  );
};
