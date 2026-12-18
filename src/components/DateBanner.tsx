import React, { useEffect, useState } from 'react';
import {
  FileText,
  LogOut,
  Menu,
  Moon,
  Plus,
  SlidersHorizontal,
  Sun,
  X,
} from 'lucide-react';
import { User } from 'firebase/auth';
import { OccasionCategory } from '../types';
import { getBangladeshDates, toBanglaDigits } from '../utils/bdCalendar';
import { Icon3D } from './Icon3D';
import { GoogleSignInButton } from './GoogleSignInButton';
import { PWAInstallButton } from './PWAInstallButton';

interface DateBannerProps {
  isDark: boolean;
  onToggleDark: () => void;
  hijriOffset: number;
  onChangeHijriOffset: (offset: number) => void;
  user: User | null;
  onSignIn: () => void;
  onSignOut: () => void;
  onNewKhutba: () => void;
  onImportFromGoogleDocs?: () => void;
  onGoHome: () => void;
  onOpenPdfLibrary?: () => void;
  onOpenPrayerSchedule: () => void;
  onOpenOccasion: (category: OccasionCategory) => void;
  userKhutbaCount: number;
  onNotify?: (msg: string) => void;
}

export const DateBanner: React.FC<DateBannerProps> = ({
  isDark,
  onToggleDark,
  hijriOffset,
  onChangeHijriOffset,
  user,
  onSignIn,
  onSignOut,
  onNewKhutba,
  onImportFromGoogleDocs,
  onGoHome,
  onOpenPdfLibrary,
  onOpenPrayerSchedule,
  onOpenOccasion,
  userKhutbaCount,
  onNotify,
}) => {
  const [now, setNow] = useState<Date>(() => new Date());
  const [drawerOpen, setDrawerOpen] = useState(false);

  useEffect(() => {
    const timer = window.setInterval(() => {
      setNow(new Date());
    }, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const dates = getBangladeshDates(now, hijriOffset);

  return (
    <>
      <header className="islamic-lattice-bg text-white relative overflow-hidden pt-[env(safe-area-inset-top)]">
        {/* Subtle geometric decorative SVG overlay */}
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 w-full h-full opacity-[0.07]"
          xmlns="http://www.w3.org/2000/svg"
        >
          <defs>
            <pattern id="islamic-star" width="56" height="56" patternUnits="userSpaceOnUse">
              <path
                d="M28 2 L34 22 L54 28 L34 34 L28 54 L22 34 L2 28 L22 22 Z"
                fill="none"
                stroke="#ffffff"
                strokeWidth="1"
              />
              <circle cx="28" cy="28" r="8" fill="none" stroke="#ffffff" strokeWidth="0.8" />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#islamic-star)" />
        </svg>

        {/* Top Bar: [Menu] — [Centered Title] — [Theme + Write] */}
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-3 pb-1 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setDrawerOpen(true)}
              aria-label="মেনু খুলুন"
              className="min-w-[44px] min-h-[44px] rounded-xl hover:bg-white/12 flex items-center justify-center transition-colors cursor-pointer"
            >
              <Menu className="w-6 h-6 text-white" />
            </button>
          </div>

          <button
            type="button"
            onClick={onGoHome}
            className="font-display text-lg sm:text-xl font-bold tracking-tight text-white whitespace-nowrap truncate cursor-pointer"
          >
            খুতবাতু জুলফিকার
          </button>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onToggleDark}
              aria-label={isDark ? 'ডে মোড' : 'নাইট মোড'}
              className="min-w-[40px] min-h-[40px] px-2.5 rounded-xl bg-white/10 hover:bg-white/18 border border-white/15 inline-flex items-center justify-center transition-colors cursor-pointer"
            >
              {isDark ? (
                <Sun className="w-4 h-4 text-amber-300" />
              ) : (
                <Moon className="w-4 h-4 text-amber-200" />
              )}
            </button>

            <button
              type="button"
              onClick={onNewKhutba}
              className="min-h-[40px] px-3 sm:px-3.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-emerald-950 font-semibold text-xs sm:text-sm inline-flex items-center gap-1 shadow-sm transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              <span>লিখুন</span>
            </button>
          </div>
        </div>

        {/* Centered Bangladesh English, Arabic (Hijri), Bangla Date & Live Clock */}
        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-1 pb-8 text-center space-y-0.5">
          <p className="text-xl sm:text-2xl font-bold tracking-tight text-white">
            {dates.englishDateBn}
          </p>

          <p className="text-sm sm:text-base font-semibold text-[#D4F542]">
            {dates.hijriDateBn}
          </p>

          <p className="text-xs sm:text-sm font-medium text-emerald-100/95">
            {dates.banglaDateBn}
          </p>

          <p className="text-sm sm:text-base font-medium text-white/95 tabular-nums pt-0.5">
            {dates.dhakaTime}
          </p>
        </div>

        {/* Curved bottom sheet transition */}
        <div className="relative z-10 h-6 w-full rounded-t-[28px] bg-[#F6F5F0] dark:bg-[#0B1210] -mt-5" />
      </header>

      {/* Slide-out Navigation Drawer */}
      {drawerOpen && (
        <div className="fixed inset-0 z-50 flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={() => setDrawerOpen(false)}
          />
          <aside className="relative z-10 w-80 max-w-[85vw] h-full bg-white dark:bg-[#101C16] text-stone-900 dark:text-stone-100 shadow-2xl flex flex-col">
            <div className="islamic-lattice-bg text-white p-5 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <Icon3D name="index" size="md" decorative />
                <div>
                  <h2 className="font-display text-lg font-bold leading-tight">
                    খুতবাতু জুলফিকার
                  </h2>
                  <p className="text-xs text-emerald-100/90">ডিজিটাল খুতবা সংকলন</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setDrawerOpen(false)}
                aria-label="মেনু বন্ধ করুন"
                className="min-w-[40px] min-h-[40px] rounded-xl hover:bg-white/15 flex items-center justify-center cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-4 space-y-5">
              <div className="space-y-1">
                <button
                  type="button"
                  onClick={() => {
                    onGoHome();
                    setDrawerOpen(false);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center gap-3 text-sm font-semibold text-left cursor-pointer"
                >
                  <Icon3D name="saved" size="xs" decorative />
                  <span>আমার লেখা</span>
                </button>

                {onOpenPdfLibrary && (
                  <button
                    type="button"
                    onClick={() => {
                      onOpenPdfLibrary();
                      setDrawerOpen(false);
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center gap-3 text-sm font-semibold text-left cursor-pointer"
                  >
                    <Icon3D name="index" size="xs" decorative />
                    <span>পিডিএফ বই (পৃষ্ঠাভিত্তিক)</span>
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => {
                    onOpenOccasion('জানাযার খুতবা');
                    setDrawerOpen(false);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center gap-3 text-sm font-semibold text-left cursor-pointer"
                >
                  <Icon3D name="janazah" size="xs" decorative />
                  <span>জানাযার খুতবা</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenOccasion('ঈদুল ফিতরের খুতবা');
                    setDrawerOpen(false);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center gap-3 text-sm font-semibold text-left cursor-pointer"
                >
                  <Icon3D name="eidFitr" size="xs" decorative />
                  <span>ঈদুল ফিতরের খুতবা</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenOccasion('ঈদুল আযহার খুতবা');
                    setDrawerOpen(false);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center gap-3 text-sm font-semibold text-left cursor-pointer"
                >
                  <Icon3D name="eidAdha" size="xs" decorative />
                  <span>ঈদুল আযহার খুতবা</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onOpenPrayerSchedule();
                    setDrawerOpen(false);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center gap-3 text-sm font-semibold text-left cursor-pointer"
                >
                  <Icon3D name="prayer" size="xs" decorative />
                  <span>নামাজ ও সেহরি-ইফতার (সাতক্ষীরা)</span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    onNewKhutba();
                    setDrawerOpen(false);
                  }}
                  className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center gap-3 text-sm font-semibold text-left cursor-pointer"
                >
                  <Icon3D name="write" size="xs" decorative />
                  <span>নতুন খুতবা লিখুন</span>
                </button>

                {onImportFromGoogleDocs && (
                  <button
                    type="button"
                    onClick={() => {
                      onImportFromGoogleDocs();
                      setDrawerOpen(false);
                    }}
                    className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center gap-3 text-sm font-semibold text-left cursor-pointer"
                  >
                    <span className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-emerald-950 flex items-center justify-center shrink-0">
                      <FileText className="w-4 h-4 text-[#4285F4]" />
                    </span>
                    <span>Google Docs থেকে আনুন</span>
                  </button>
                )}

                <PWAInstallButton
                  variant="menu"
                  onActionComplete={() => setDrawerOpen(false)}
                  onNotify={onNotify}
                />

                <button
                  type="button"
                  onClick={onToggleDark}
                  className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center justify-between text-sm font-semibold cursor-pointer"
                >
                  <span className="inline-flex items-center gap-3">
                    <span className="w-7 h-7 rounded-lg bg-stone-100 dark:bg-emerald-950 flex items-center justify-center shrink-0">
                      {isDark ? (
                        <Sun className="w-4 h-4 text-amber-400" />
                      ) : (
                        <Moon className="w-4 h-4 text-emerald-700" />
                      )}
                    </span>
                    <span>{isDark ? 'ডে মোড চালু করুন' : 'নাইট মোড চালু করুন'}</span>
                  </span>
                  <span className="text-xs text-stone-500 dark:text-stone-400">
                    {isDark ? 'নাইট' : 'ডে'}
                  </span>
                </button>
              </div>

              {/* Bangladesh Hijri Moon-Sighting Adjustment */}
              <div className="rounded-2xl bg-stone-50 dark:bg-[#0B1410] border border-stone-200 dark:border-emerald-900/50 p-3.5 space-y-2.5">
                <div className="flex items-center gap-2 text-xs font-bold text-stone-700 dark:text-stone-200">
                  <SlidersHorizontal className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                  <span>বাংলাদেশ চাঁদ দেখা (হিজরি সমন্বয়)</span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {[-2, -1, 0, 1, 2].map((val) => (
                    <button
                      key={val}
                      type="button"
                      onClick={() => onChangeHijriOffset(val)}
                      className={`py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                        hijriOffset === val
                          ? 'bg-emerald-800 text-white'
                          : 'bg-white dark:bg-[#13221B] border border-stone-200 dark:border-emerald-900/50 text-stone-700 dark:text-stone-200'
                      }`}
                    >
                      {val > 0
                        ? `+${toBanglaDigits(val)}`
                        : val < 0
                        ? `-${toBanglaDigits(Math.abs(val))}`
                        : '০'}
                    </button>
                  ))}
                </div>
              </div>

              {/* Account section */}
              <div className="rounded-2xl bg-stone-50 dark:bg-[#0B1410] border border-stone-200 dark:border-emerald-900/50 p-3.5 space-y-3">
                {user ? (
                  <>
                    <div className="space-y-0.5">
                      <p className="text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
                        {user.displayName || 'খতীব'}
                      </p>
                      <p className="text-xs text-stone-500 dark:text-stone-400 truncate">
                        {user.email}
                      </p>
                      <p className="text-xs font-medium text-emerald-700 dark:text-emerald-300 pt-1 tabular-nums">
                        সংরক্ষিত খুতবা: {toBanglaDigits(userKhutbaCount)}টি
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        onSignOut();
                        setDrawerOpen(false);
                      }}
                      className="w-full min-h-[40px] rounded-xl bg-stone-200/80 hover:bg-stone-300 dark:bg-emerald-950 dark:hover:bg-emerald-900 text-stone-800 dark:text-stone-200 text-xs font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                    >
                      <LogOut className="w-4 h-4" />
                      <span>সাইন-আউট করুন</span>
                    </button>
                  </>
                ) : (
                  <>
                    <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed">
                      নিজের লেখা খুতবা ক্লাউডে সংরক্ষণ করতে গুগল অ্যাকাউন্টে সাইন-ইন করুন।
                    </p>
                    <GoogleSignInButton
                      size="sm"
                      className="w-full"
                      label="Google দিয়ে সাইন-ইন"
                      onClick={() => {
                        onSignIn();
                        setDrawerOpen(false);
                      }}
                    />
                  </>
                )}
              </div>
            </div>
          </aside>
        </div>
      )}
    </>
  );
};
