import React from 'react';
import { FeatureTabId } from '../types';
import { toBanglaDigits } from '../utils/bdCalendar';
import { Icon3D, Icon3DName } from './Icon3D';

interface FeatureTabBarProps {
  activeTab: FeatureTabId;
  onSelectTab: (tab: FeatureTabId) => void;
  pinnedCount: number;
  myWrittenCount: number;
  pdfBookCount: number;
  janazahCount: number;
  eidFitrCount: number;
  eidAdhaCount: number;
}

interface CoreTabDef {
  id: FeatureTabId;
  label: string;
  icon: Icon3DName;
  count?: number;
}

interface OccasionTabDef {
  id: FeatureTabId;
  shortLabel: string;
  fullLabel: string;
  subtitle: string;
  icon: Icon3DName;
  count: number;
}

export const FeatureTabBar: React.FC<FeatureTabBarProps> = ({
  activeTab,
  onSelectTab,
  pinnedCount,
  myWrittenCount,
  pdfBookCount,
  janazahCount,
  eidFitrCount,
  eidAdhaCount,
}) => {
  const coreTabs: CoreTabDef[] = [
    { id: 'mine', label: 'আমার লেখা', icon: 'saved', count: myWrittenCount },
    { id: 'pinned', label: 'পিন করা', icon: 'pin', count: pinnedCount },
    { id: 'pdf', label: 'পিডিএফ বই', icon: 'index', count: pdfBookCount },
    { id: 'write', label: 'নতুন লিখুন', icon: 'write' },
    { id: 'prayer', label: 'নামাজের সময়', icon: 'prayer' },
  ];

  const occasionTabs: OccasionTabDef[] = [
    {
      id: 'janazah',
      shortLabel: 'জানাযা',
      fullLabel: 'জানাযার খুতবা',
      subtitle: 'সংক্ষিপ্ত বয়ান ও দুআ',
      icon: 'janazah',
      count: janazahCount,
    },
    {
      id: 'eid-fitr',
      shortLabel: 'ঈদুল ফিতর',
      fullLabel: 'ঈদুল ফিতরের খুতবা',
      subtitle: 'ফিতরা, শোকর ও তাকবীর',
      icon: 'eidFitr',
      count: eidFitrCount,
    },
    {
      id: 'eid-adha',
      shortLabel: 'ঈদুল আযহা',
      fullLabel: 'ঈদুল আযহার খুতবা',
      subtitle: 'কুরবানী ও তাকবীরে তাশরীক',
      icon: 'eidAdha',
      count: eidAdhaCount,
    },
  ];

  const baseTabClasses =
    'group relative rounded-2xl border transition-[transform,box-shadow,background-color,border-color] duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-600 focus-visible:ring-offset-2 focus-visible:ring-offset-[#F6F5F0] dark:focus-visible:ring-offset-[#0B1210] cursor-pointer select-none';

  const activeTabClasses =
    'bg-[#064A12] dark:bg-emerald-800 border-[#04360D] dark:border-emerald-500/80 text-white shadow-[0_3px_0_rgba(3,46,12,0.55),0_8px_18px_rgba(6,74,18,0.22)] -translate-y-0.5';

  const inactiveTabClasses =
    'bg-white dark:bg-[#121E1A] border-stone-200/90 dark:border-emerald-900/60 text-stone-800 dark:text-stone-100 shadow-[0_3px_0_rgba(120,113,108,0.14),0_4px_10px_rgba(0,0,0,0.04)] hover:-translate-y-0.5 hover:border-emerald-500/60 dark:hover:border-emerald-600 active:translate-y-0';

  return (
    <nav
      aria-label="প্রধান ফিচারসমূহ"
      className="max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-4 space-y-2.5"
    >
      {/* Row 1: 5 Core Feature Button Tabs */}
      <div role="tablist" aria-label="মূল বিভাগ ও টুলস" className="grid grid-cols-2 sm:grid-cols-5 gap-2.5 sm:gap-3">
        {coreTabs.map((tab, idx) => {
          const isActive = activeTab === tab.id;
          const isLastMobileFull = idx === coreTabs.length - 1;
          const labelWithCount =
            typeof tab.count === 'number' && tab.count > 0
              ? `${tab.label} (${toBanglaDigits(tab.count)})`
              : tab.label;

          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(tab.id)}
              className={`${baseTabClasses} ${
                isActive ? activeTabClasses : inactiveTabClasses
              } ${
                isLastMobileFull
                  ? 'col-span-2 sm:col-span-1 min-h-[60px] sm:min-h-[96px] flex-row sm:flex-col gap-2.5 sm:gap-2'
                  : 'min-h-[88px] sm:min-h-[96px] flex-col gap-2'
              } px-2.5 py-2.5 flex items-center justify-center text-center`}
            >
              <Icon3D
                name={tab.icon}
                size="lg"
                decorative
                priority
                className="transition-transform duration-150 group-hover:scale-105"
              />
              <span className="text-xs sm:text-[13px] font-semibold leading-tight whitespace-nowrap truncate max-w-full tabular-nums">
                {labelWithCount}
              </span>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full bg-amber-300"
                />
              )}
            </button>
          );
        })}
      </div>

      {/* Row 2: 3 Dedicated Special-Occasion Khutba Button Tabs */}
      <div
        role="tablist"
        aria-label="বিশেষ অনুষ্ঠানের খুতবা"
        className="grid grid-cols-3 gap-2.5 sm:gap-3"
      >
        {occasionTabs.map((tab) => {
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => onSelectTab(tab.id)}
              className={`${baseTabClasses} ${
                isActive ? activeTabClasses : inactiveTabClasses
              } min-h-[80px] sm:min-h-[68px] px-2.5 sm:px-4 py-2.5 flex flex-col sm:flex-row items-center justify-center sm:justify-start gap-2 sm:gap-3 text-center sm:text-left`}
            >
              <Icon3D
                name={tab.icon}
                size="md"
                decorative
                priority
                className="transition-transform duration-150 group-hover:scale-105"
              />
              <div className="min-w-0 flex-1">
                <span className="block sm:hidden text-xs font-semibold leading-tight whitespace-nowrap truncate">
                  {tab.shortLabel}
                </span>
                <span className="hidden sm:block text-sm font-bold leading-snug whitespace-nowrap truncate">
                  {tab.fullLabel}
                </span>
                <span
                  className={`hidden md:block text-xs leading-snug truncate mt-0.5 tabular-nums ${
                    isActive ? 'text-emerald-100/90' : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  {tab.subtitle} · {toBanglaDigits(tab.count)}টি
                </span>
              </div>
              {isActive && (
                <span
                  aria-hidden="true"
                  className="absolute bottom-1 left-1/2 -translate-x-1/2 h-0.5 w-8 rounded-full bg-amber-300"
                />
              )}
            </button>
          );
        })}
      </div>
    </nav>
  );
};
