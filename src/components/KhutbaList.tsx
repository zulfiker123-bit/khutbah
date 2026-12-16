import React, { useEffect, useMemo, useState } from 'react';
import { ArrowLeft, BookOpen, ChevronRight, Clock, Pin, Search, Sparkles } from 'lucide-react';
import { KHUTBA_SECTIONS, Khutba } from '../types';
import { toBanglaDigits } from '../utils/bdCalendar';
import {
  formatMinutesShortBn,
  getCurrentDhakaMonthDay,
  getSatkhiraScheduleForDate,
} from '../utils/satkhiraPrayerTimes';

const JUMUAH_THEMES = [
  'সবগুলো',
  'মুহাররম',
  'সফর',
  'রবিউল আউয়াল',
  'রবিউস সানী',
  'জুমাদাল উলা',
  'জুমাদাস সানিয়া',
  'রজব',
  'শাবান',
  'রমযান',
  'শাওয়াল',
  'যুলকদ',
  'যুলহাজ্জ',
] as const;

type JumuahTheme = (typeof JUMUAH_THEMES)[number];

function matchesJumuahTheme(item: Khutba, theme: JumuahTheme): boolean {
  if (theme === 'সবগুলো') return true;
  const dateTag = item.khutbaDate ?? '';
  return dateTag.startsWith(theme) || dateTag.includes(theme) || item.title.includes(theme);
}

interface KhutbaListProps {
  allKhutbas: Khutba[];
  filteredKhutbas: Khutba[];
  selectedId: string | null;
  searchQuery: string;
  onSearchChange: (value: string) => void;
  activeCategory: string;
  onCategoryChange: (cat: string) => void;
  onSelectKhutba: (khutba: Khutba) => void;
  onTogglePin?: (khutba: Khutba) => void;
  onOpenPrayerSchedule: () => void;
  isPrayerActive: boolean;
  isLoading: boolean;
}

const PalmEmblem: React.FC = () => (
  <svg viewBox="0 0 40 40" className="w-10 h-10 shrink-0" aria-hidden="true">
    <circle cx="20" cy="20" r="20" fill="#DE6600" />
    <path d="M20 40 A20 20 0 0 0 38 14 L22 14 L14 34 Z" fill="#8C3400" opacity="0.65" />
    <g fill="#FFFDF7">
      {/* Palm trunk */}
      <path d="M18.8 30 C19 25 19.3 21 19.6 17.5 L20.8 17.5 C20.5 21 20.4 25 20.6 30 Z" />
      <path d="M15 30.5 C16.5 29.8 23.5 29.8 25 30.5 L24 31.4 C21.5 31 18.5 31 16 31.4 Z" />
      {/* Palm fronds */}
      <path d="M20 17.5 C17 13.5 13 13 10.5 15 C13.5 15 16.5 16 19.2 18 Z" />
      <path d="M20 17 C16.5 11.5 12.5 10 9.5 11.5 C13 12 16.5 14 19.5 17.4 Z" />
      <path d="M20 17 C19 11.5 16.5 9 14 8.5 C16.5 10.5 18.5 13.5 19.8 17.2 Z" />
      <path d="M20.3 17.5 C23.3 13.5 27.3 13 29.8 15 C26.8 15 23.8 16 21.1 18 Z" />
      <path d="M20.3 17 C23.8 11.5 27.8 10 30.8 11.5 C27.3 12 23.8 14 20.8 17.4 Z" />
      <path d="M20.3 17 C21.3 11.5 23.8 9 26.3 8.5 C23.8 10.5 21.8 13.5 20.5 17.2 Z" />
    </g>
  </svg>
);

const BookBadge: React.FC = () => (
  <div className="w-10 h-10 rounded-full bg-[#064A12] dark:bg-emerald-900 flex items-center justify-center shrink-0 shadow-xs">
    <BookOpen className="w-5 h-5 text-white" />
  </div>
);

export const KhutbaList: React.FC<KhutbaListProps> = ({
  allKhutbas,
  filteredKhutbas,
  selectedId,
  searchQuery,
  onSearchChange,
  activeCategory,
  onCategoryChange,
  onSelectKhutba,
  onTogglePin,
  onOpenPrayerSchedule,
  isPrayerActive,
  isLoading,
}) => {
  const [jumuahThemeFilter, setJumuahThemeFilter] = useState<JumuahTheme>('সবগুলো');

  useEffect(() => {
    if (activeCategory !== 'জুমুআর খুতবা') {
      setJumuahThemeFilter('সবগুলো');
    }
  }, [activeCategory]);

  const isShowingIndex = activeCategory === 'সূচীপত্র' && !searchQuery.trim();
  const isJumuahSubView = activeCategory === 'জুমুআর খুতবা' && !searchQuery.trim();

  const displayedKhutbas = useMemo(() => {
    if (!isJumuahSubView || jumuahThemeFilter === 'সবগুলো') {
      return filteredKhutbas;
    }
    return filteredKhutbas.filter((item) => matchesJumuahTheme(item, jumuahThemeFilter));
  }, [filteredKhutbas, isJumuahSubView, jumuahThemeFilter]);

  const todaySatkhira = useMemo(() => {
    const { month, day } = getCurrentDhakaMonthDay();
    return getSatkhiraScheduleForDate(month, day);
  }, []);

  const countBySection = (sectionId: string) =>
    allKhutbas.filter((k) => k.category === sectionId).length;

  const myWrittenCount = allKhutbas.filter((k) => !k.isStarter).length;

  return (
    <section aria-label="খুতবার সূচীপত্র ও তালিকা" className="space-y-3.5">
      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-stone-400 dark:text-stone-500 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="search"
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          placeholder="খুতবা, সূরা বা হাদীস খুঁজুন..."
          className="w-full min-h-[44px] pl-10 pr-4 py-2.5 rounded-2xl bg-white dark:bg-[#121E1A] border border-stone-200/90 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 shadow-xs focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
        />
      </div>

      {/* Mode 1: Main Index Cards matching Khutbatul Islam screenshot */}
      {isShowingIndex ? (
        <div className="space-y-3 pt-1">
          {/* Satkhira Perpetual Prayer & Fasting Schedule Card */}
          <div
            onClick={onOpenPrayerSchedule}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                onOpenPrayerSchedule();
              }
            }}
            className={`w-full rounded-2xl px-4 py-3.5 border shadow-[0_2px_8px_rgba(0,0,0,0.05)] hover:shadow-md flex items-center justify-between gap-3.5 transition-all cursor-pointer ${
              isPrayerActive
                ? 'bg-emerald-50/95 dark:bg-emerald-950/65 border-emerald-500/70 dark:border-emerald-500/60'
                : 'bg-white dark:bg-[#121E1A] border-amber-300/80 dark:border-amber-700/50 hover:border-emerald-400'
            }`}
          >
            <div className="flex items-center gap-3.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-[#064A12] dark:bg-emerald-900 flex items-center justify-center shrink-0 shadow-xs">
                <Clock className="w-5 h-5 text-amber-300" />
              </div>
              <div className="min-w-0">
                <h3 className="font-display text-base sm:text-[17px] font-bold text-emerald-950 dark:text-amber-200 leading-snug">
                  নামাজ, সেহরি ও ইফতার (সাতক্ষীরা)
                </h3>
                <p className="text-xs text-stone-600 dark:text-stone-300 mt-0.5 tabular-nums truncate">
                  সেহরি {formatMinutesShortBn(todaySatkhira.sehriEndMin)} · সূর্যোদয় {formatMinutesShortBn(todaySatkhira.sunriseMin)} · ইফতার {formatMinutesShortBn(todaySatkhira.iftarMin)}
                </p>
              </div>
            </div>
            <PalmEmblem />
          </div>

          {myWrittenCount > 0 && (
            <div
              onClick={() => onCategoryChange('আমার লেখা')}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  onCategoryChange('আমার লেখা');
                }
              }}
              className="w-full rounded-2xl px-4 py-3.5 bg-emerald-50/95 dark:bg-emerald-950/60 border border-emerald-300/80 dark:border-emerald-700/70 shadow-sm hover:shadow-md flex items-center justify-between gap-3.5 transition-all cursor-pointer"
            >
              <div className="flex items-center gap-3.5 min-w-0">
                <BookBadge />
                <div className="min-w-0">
                  <h3 className="font-display text-base sm:text-lg font-bold text-emerald-950 dark:text-emerald-100 truncate">
                    আমার লেখা খুতবা সমূহ
                  </h3>
                  <p className="text-xs text-emerald-800/85 dark:text-emerald-300/90">
                    সংরক্ষিত {toBanglaDigits(myWrittenCount)}টি খুতবা
                  </p>
                </div>
              </div>
              <PalmEmblem />
            </div>
          )}

          {KHUTBA_SECTIONS.map((section) => {
            const count = countBySection(section.id);
            return (
              <div
                key={section.id}
                onClick={() => {
                  const matching = allKhutbas.filter((k) => k.category === section.id);
                  if (matching.length === 1) {
                    onCategoryChange(section.id);
                    onSelectKhutba(matching[0]);
                  } else {
                    onCategoryChange(section.id);
                  }
                }}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    const matching = allKhutbas.filter((k) => k.category === section.id);
                    if (matching.length === 1) {
                      onCategoryChange(section.id);
                      onSelectKhutba(matching[0]);
                    } else {
                      onCategoryChange(section.id);
                    }
                  }
                }}
                className="w-full rounded-2xl px-4 py-3.5 bg-white dark:bg-[#121E1A] border border-stone-200/80 dark:border-emerald-900/45 shadow-[0_2px_8px_rgba(0,0,0,0.05)] hover:shadow-md hover:border-emerald-300 dark:hover:border-emerald-700 flex items-center justify-between gap-3.5 transition-all cursor-pointer"
              >
                <div className="flex items-center gap-3.5 min-w-0">
                  <BookBadge />
                  <div className="min-w-0">
                    <h3 className="font-display text-base sm:text-[17px] font-semibold text-stone-900 dark:text-stone-100 leading-snug">
                      {section.displayTitle}
                    </h3>
                    {count > 1 && (
                      <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">
                        {toBanglaDigits(count)}টি খুতবা
                      </p>
                    )}
                  </div>
                </div>
                <PalmEmblem />
              </div>
            );
          })}
        </div>
      ) : (
        /* Mode 2: Inside a Category or Search Results */
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2 px-1">
            <button
              type="button"
              onClick={() => {
                onCategoryChange('সূচীপত্র');
                onSearchChange('');
              }}
              className="min-h-[36px] px-3 py-1 rounded-xl bg-white dark:bg-[#121E1A] border border-stone-200 dark:border-emerald-900/50 text-xs font-semibold text-emerald-800 dark:text-emerald-300 inline-flex items-center gap-1.5 hover:bg-stone-50 dark:hover:bg-emerald-950/60 cursor-pointer"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>মূল সূচীপত্র</span>
            </button>

            <span className="text-xs font-medium text-stone-500 dark:text-stone-400 tabular-nums">
              {searchQuery.trim()
                ? `ফলাফল: ${toBanglaDigits(displayedKhutbas.length)}টি`
                : `${activeCategory} · ${toBanglaDigits(displayedKhutbas.length)}টি`}
            </span>
          </div>

          {isJumuahSubView && (
            <div
              role="tablist"
              aria-label="বিষয়ভিত্তিক জুমুআর খুতবা ফিল্টার"
              className="flex flex-wrap gap-1.5 px-0.5"
            >
              {JUMUAH_THEMES.map((theme) => {
                const isActive = jumuahThemeFilter === theme;
                const themeCount =
                  theme === 'সবগুলো'
                    ? filteredKhutbas.length
                    : filteredKhutbas.filter((item) => matchesJumuahTheme(item, theme)).length;
                return (
                  <button
                    key={theme}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => setJumuahThemeFilter(theme)}
                    className={`min-h-[38px] px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer border inline-flex items-center gap-1.5 ${
                      isActive
                        ? 'bg-[#064A12] dark:bg-emerald-700 text-white border-[#064A12] dark:border-emerald-600 shadow-xs'
                        : 'bg-white dark:bg-[#121E1A] text-stone-700 dark:text-stone-300 border-stone-200 dark:border-emerald-900/50 hover:border-emerald-400 dark:hover:border-emerald-700'
                    }`}
                  >
                    <span>{theme}</span>
                    <span
                      className={`text-[11px] tabular-nums ${
                        isActive ? 'text-emerald-100' : 'text-stone-400 dark:text-stone-500'
                      }`}
                    >
                      ({toBanglaDigits(themeCount)})
                    </span>
                  </button>
                );
              })}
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
          ) : displayedKhutbas.length === 0 ? (
            <div className="rounded-2xl bg-white dark:bg-[#121E1A] border border-stone-200 dark:border-emerald-900/40 p-7 text-center space-y-2">
              <Sparkles className="w-7 h-7 text-amber-500 mx-auto" />
              <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                এই বিভাগে কোনো খুতবা পাওয়া যায়নি
              </p>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                উপরের "লিখুন" বাটনে ক্লিক করে নতুন খুতবা যোগ করতে পারেন।
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {displayedKhutbas.map((item) => {
                const isSelected = selectedId === item.id;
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
                    className={`w-full rounded-2xl p-3.5 sm:p-4 flex items-center gap-3.5 transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-emerald-50/90 dark:bg-emerald-950/60 border-emerald-500/70 dark:border-emerald-500/60 shadow-sm'
                        : 'bg-white dark:bg-[#121E1A] border-stone-200/90 dark:border-emerald-900/40 hover:border-emerald-300 dark:hover:border-emerald-700 shadow-xs'
                    }`}
                  >
                    <BookBadge />

                    <div className="min-w-0 flex-1 space-y-1">
                      <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100 leading-snug line-clamp-2">
                        {item.title}
                      </h3>
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-stone-500 dark:text-stone-400">
                        <span className="font-medium text-emerald-800 dark:text-emerald-300">
                          {item.category}
                        </span>
                        {item.khutbaDate && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="truncate max-w-[180px]">{item.khutbaDate}</span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      {!item.isStarter && onTogglePin && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onTogglePin(item);
                          }}
                          aria-label={item.isPinned ? 'পিন সরান' : 'পিন করুন'}
                          className={`min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                            item.isPinned
                              ? 'bg-amber-100 dark:bg-amber-900/40 text-amber-700 dark:text-amber-300'
                              : 'text-stone-400 hover:text-amber-600 hover:bg-stone-100 dark:hover:bg-emerald-900/40'
                          }`}
                        >
                          <Pin className="w-4 h-4" />
                        </button>
                      )}
                      <div className="w-8 h-8 rounded-full bg-amber-600/12 dark:bg-amber-500/15 text-amber-700 dark:text-amber-300 flex items-center justify-center">
                        <ChevronRight className="w-4 h-4" />
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </section>
  );
};
