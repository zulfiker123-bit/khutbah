import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  Edit3,
  Pin,
  Plus,
  Search,
  X,
} from 'lucide-react';
import { Khutba, OccasionCategory, isOccasionCategory } from '../types';
import { toBanglaDigits } from '../utils/bdCalendar';
import { OCCASION_INFO } from '../utils/khutbaTemplates';
import {
  formatMinutesShortBn,
  getCurrentDhakaMonthDay,
  getSatkhiraScheduleForDate,
} from '../utils/satkhiraPrayerTimes';
import { Icon3D, getSectionIconKey } from './Icon3D';

interface KhutbaListProps {
  filteredKhutbas: Khutba[];
  selectedId: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeCategory: string;
  onSelectKhutba: (khutba: Khutba) => void;
  onEditKhutba: (khutba: Khutba) => void;
  onCreateForOccasion: (category: OccasionCategory) => void;
  onTogglePin?: (khutba: Khutba) => void;
  onOpenPrayerSchedule: () => void;
  isLoading: boolean;
}

export const KhutbaList: React.FC<KhutbaListProps> = ({
  filteredKhutbas,
  selectedId,
  searchQuery,
  onSearchChange,
  activeCategory,
  onSelectKhutba,
  onEditKhutba,
  onCreateForOccasion,
  onTogglePin,
  onOpenPrayerSchedule,
  isLoading,
}) => {
  const [occasionRefOpen, setOccasionRefOpen] = useState(false);

  useEffect(() => {
    setOccasionRefOpen(false);
  }, [activeCategory]);

  const trimmedQuery = searchQuery.trim();
  const isSearching = trimmedQuery.length > 0;
  const activeOccasionInfo =
    !isSearching && isOccasionCategory(activeCategory)
      ? OCCASION_INFO[activeCategory]
      : null;

  const todaySatkhira = useMemo(() => {
    const { month, day } = getCurrentDhakaMonthDay();
    return getSatkhiraScheduleForDate(month, day);
  }, []);

  const emptyStateCopy = useMemo(() => {
    if (isSearching) {
      return {
        title: 'কোনো মিল পাওয়া যায়নি',
        body: 'অন্য শব্দ বা শিরোনাম লিখে আবার খুঁজুন।',
      };
    }
    if (activeCategory === 'পিন করা') {
      return {
        title: 'এখনো কোনো খুতবা পিন করা হয়নি',
        body: 'যেকোনো খুতবার পাশের পিন আইকনে চাপলে সেটি এখানে জমা থাকবে।',
      };
    }
    if (activeCategory === 'আমার লেখা') {
      return {
        title: 'এখনো কোনো লেখা সংরক্ষিত হয়নি',
        body: '“নতুন লিখুন” ট্যাবে গিয়ে সরাসরি লিখুন অথবা Google Docs থেকে আপনার খুতবা আনুন।',
      };
    }
    return {
      title: 'এই বিভাগে কোনো খুতবা পাওয়া যায়নি',
      body: 'উপরের বাটনে চাপ দিয়ে নতুন খুতবা যোগ করতে পারেন।',
    };
  }, [activeCategory, isSearching]);

  return (
    <section aria-label="খুতবার তালিকা" className="space-y-3.5">
      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="খুতবার শিরোনাম বা বিষয় খুঁজুন..."
          className="w-full min-h-[44px] pl-10 pr-10 py-2.5 rounded-2xl bg-white dark:bg-[#121E1A] border border-stone-200/90 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 shadow-xs focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
        />
        {isSearching && (
          <button
            type="button"
            onClick={() => onSearchChange('')}
            aria-label="খোঁজা মুছুন"
            className="w-8 h-8 rounded-lg absolute right-2 top-1/2 -translate-y-1/2 flex items-center justify-center text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 hover:bg-stone-100 dark:hover:bg-emerald-950/60 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Compact Today's Satkhira Prayer Strip on default home list */}
      {!isSearching && activeCategory === 'আমার লেখা' && (
        <button
          type="button"
          onClick={onOpenPrayerSchedule}
          className="w-full min-h-[44px] rounded-xl px-3.5 py-2 bg-white dark:bg-[#121E1A] border border-stone-200/90 dark:border-emerald-900/50 hover:border-emerald-400 dark:hover:border-emerald-700 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer"
        >
          <span className="text-xs text-stone-700 dark:text-stone-200 tabular-nums truncate">
            <strong className="font-semibold text-emerald-900 dark:text-emerald-300">
              সাতক্ষীরা:
            </strong>{' '}
            সেহরি {formatMinutesShortBn(todaySatkhira.sehriEndMin)} · সূর্যোদয়{' '}
            {formatMinutesShortBn(todaySatkhira.sunriseMin)} · ইফতার{' '}
            {formatMinutesShortBn(todaySatkhira.iftarMin)}
          </span>
          <ChevronRight className="w-4 h-4 text-stone-400 dark:text-stone-500 shrink-0" />
        </button>
      )}

      {/* List Header / Count */}
      <div className="flex items-center justify-between gap-2 px-1">
        <h2 className="text-xs font-semibold text-stone-600 dark:text-stone-300 truncate">
          {isSearching ? `খোঁজার ফলাফল: “${trimmedQuery}”` : activeCategory}
        </h2>
        <span className="text-xs font-medium text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
          {toBanglaDigits(filteredKhutbas.length)}টি
        </span>
      </div>

      {/* Dedicated Feature Panel for Janazah, Eid-ul-Fitr, and Eid-ul-Adha */}
      {activeOccasionInfo && (
        <div className="rounded-2xl bg-white dark:bg-[#121E1A] border border-emerald-300/80 dark:border-emerald-700/60 p-4 space-y-3.5 shadow-xs">
          <div className="flex items-start gap-3">
            <Icon3D
              name={getSectionIconKey(activeOccasionInfo.category)}
              size="lg"
              decorative
            />
            <div className="min-w-0 space-y-1">
              <h3 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100 leading-snug">
                {activeOccasionInfo.heading}
              </h3>
              <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                {activeOccasionInfo.description}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => onCreateForOccasion(activeOccasionInfo.category)}
            className="w-full min-h-[44px] px-4 rounded-xl bg-[#064A12] hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-white text-xs sm:text-sm font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>{activeOccasionInfo.createLabel}</span>
          </button>

          <div className="pt-2 border-t border-stone-200/80 dark:border-emerald-900/50">
            <button
              type="button"
              onClick={() => setOccasionRefOpen((prev) => !prev)}
              aria-expanded={occasionRefOpen}
              className="w-full min-h-[36px] flex items-center justify-between gap-2 text-xs font-semibold text-emerald-900 dark:text-emerald-300 text-left cursor-pointer"
            >
              <span>{activeOccasionInfo.referenceTitle}</span>
              {occasionRefOpen ? (
                <ChevronUp className="w-4 h-4 shrink-0" />
              ) : (
                <ChevronDown className="w-4 h-4 shrink-0" />
              )}
            </button>
            {occasionRefOpen && (
              <div className="pt-2.5 space-y-2.5">
                {activeOccasionInfo.referenceArabic && (
                  <p className="font-arabic text-right text-lg text-stone-900 dark:text-stone-100 leading-[2.1] bg-stone-50 dark:bg-[#0B1411] rounded-xl px-3.5 py-2.5">
                    {activeOccasionInfo.referenceArabic}
                  </p>
                )}
                <ul className="space-y-1.5 text-xs text-stone-700 dark:text-stone-300 leading-relaxed list-disc pl-4">
                  {activeOccasionInfo.referencePoints.map((pt) => (
                    <li key={pt}>{pt}</li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </div>
      )}

      {isLoading ? (
        <div className="space-y-2.5">
          {[1, 2, 3].map((n) => (
            <div
              key={n}
              className="h-20 rounded-2xl bg-white/70 dark:bg-[#121E1A]/70 border border-stone-200/70 dark:border-emerald-900/30 animate-pulse"
            />
          ))}
        </div>
      ) : filteredKhutbas.length === 0 ? (
        <div className="rounded-2xl bg-white dark:bg-[#121E1A] border border-stone-200 dark:border-emerald-900/40 p-7 text-center space-y-2">
          <BookOpen className="w-7 h-7 text-emerald-700 dark:text-emerald-400 mx-auto" />
          <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
            {emptyStateCopy.title}
          </p>
          <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
            {emptyStateCopy.body}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filteredKhutbas.map((item) => {
            const isSelected = selectedId === item.id;
            const hasContent = item.content.trim().length > 0;
            const statusLabel = hasContent
              ? item.isEditedStarter
                ? 'সম্পাদিত'
                : 'লেখা আছে'
              : 'শুধু শিরোনাম';

            return (
              <div
                key={item.id}
                onClick={() => onSelectKhutba(item)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onSelectKhutba(item);
                  }
                }}
                className={`w-full min-h-[68px] rounded-2xl p-3 sm:p-3.5 flex items-center gap-3 transition-colors cursor-pointer border ${
                  isSelected
                    ? 'bg-emerald-50/90 dark:bg-emerald-950/60 border-emerald-500/70 dark:border-emerald-500/60'
                    : 'bg-white dark:bg-[#121E1A] border-stone-200/90 dark:border-emerald-900/40 hover:border-emerald-300 dark:hover:border-emerald-700'
                }`}
              >
                <Icon3D name={getSectionIconKey(item.category)} size="sm" decorative />

                <div className="min-w-0 flex-1 space-y-0.5">
                  <h3 className="font-display text-[15px] sm:text-base font-bold text-stone-900 dark:text-stone-100 leading-snug line-clamp-2">
                    {item.title}
                  </h3>
                  <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400">
                    {item.khutbaDate ? (
                      <span className="truncate max-w-[170px]">{item.khutbaDate}</span>
                    ) : (
                      <span>{item.category}</span>
                    )}
                    <span aria-hidden="true">·</span>
                    <span
                      className={
                        hasContent
                          ? 'font-semibold text-emerald-800 dark:text-emerald-300'
                          : 'text-stone-500 dark:text-stone-400'
                      }
                    >
                      {statusLabel}
                    </span>
                    {item.googleDocId && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Google Docs</span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-0.5 shrink-0">
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onEditKhutba(item);
                    }}
                    aria-label={hasContent ? 'খুতবা সম্পাদনা করুন' : 'খুতবা লিখুন'}
                    title={hasContent ? 'সম্পাদনা করুন' : 'লিখুন / সম্পাদনা করুন'}
                    className="min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center text-stone-600 hover:text-emerald-800 hover:bg-stone-100 dark:text-stone-300 dark:hover:text-emerald-200 dark:hover:bg-emerald-900/40 transition-colors cursor-pointer"
                  >
                    <Edit3 className="w-4 h-4" />
                  </button>
                  {onTogglePin && (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onTogglePin(item);
                      }}
                      aria-label={item.isPinned ? 'পিন সরান' : 'পিন করুন'}
                      aria-pressed={item.isPinned}
                      title={item.isPinned ? 'পিন সরান' : 'পিন করুন'}
                      className={`min-w-[40px] min-h-[40px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                        item.isPinned
                          ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                          : 'text-stone-400 hover:text-amber-600 hover:bg-stone-100 dark:hover:bg-emerald-900/40'
                      }`}
                    >
                      <Pin className={`w-4 h-4 ${item.isPinned ? 'fill-current' : ''}`} />
                    </button>
                  )}
                  <ChevronRight className="w-4 h-4 text-stone-400 dark:text-stone-500 ml-0.5" />
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
};
