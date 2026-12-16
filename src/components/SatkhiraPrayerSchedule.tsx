import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Check,
  Clock,
  Copy,
  MapPin,
  MoonStar,
  Sunrise,
  Sunset,
} from 'lucide-react';
import {
  BANGLA_GREGORIAN_MONTHS,
  formatMinutesShortBn,
  formatRangeBn,
  getCurrentDhakaMonthDay,
  getSatkhiraMonthlySchedule,
  getSatkhiraScheduleForDate,
} from '../utils/satkhiraPrayerTimes';
import { toBanglaDigits } from '../utils/bdCalendar';

interface SatkhiraPrayerScheduleProps {
  onBack?: () => void;
}

export const SatkhiraPrayerSchedule: React.FC<SatkhiraPrayerScheduleProps> = ({
  onBack,
}) => {
  const currentDhaka = useMemo(() => getCurrentDhakaMonthDay(), []);
  const [selectedMonth, setSelectedMonth] = useState<number>(currentDhaka.month);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const todaySchedule = useMemo(
    () => getSatkhiraScheduleForDate(currentDhaka.month, currentDhaka.day),
    [currentDhaka.month, currentDhaka.day]
  );

  const monthlyRows = useMemo(
    () => getSatkhiraMonthlySchedule(selectedMonth),
    [selectedMonth]
  );

  const copyText = async (text: string, key: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
    }
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((prev) => (prev === key ? null : prev));
    }, 2000);
  };

  const handleCopyToday = () => {
    const monthName = BANGLA_GREGORIAN_MONTHS[currentDhaka.month - 1];
    const summary = [
      `সাতক্ষীরা জেলার নামাজ ও রোজার সময়সূচি (${toBanglaDigits(currentDhaka.day)} ${monthName})`,
      `ইসলামিক ফাউন্ডেশন বাংলাদেশ পদ্ধতি অনুযায়ী:`,
      `• সেহরির শেষ সময়: ভোর ${formatMinutesShortBn(todaySchedule.sehriEndMin)}`,
      `• ফজর শুরু: ভোর ${formatMinutesShortBn(todaySchedule.fajrMin)}`,
      `• সূর্যোদয়: সকাল ${formatMinutesShortBn(todaySchedule.sunriseMin)}`,
      `• যোহর শুরু: দুপুর ${formatMinutesShortBn(todaySchedule.dhuhrMin)}`,
      `• আসর শুরু (হানাফী): বিকাল ${formatMinutesShortBn(todaySchedule.asrMin)}`,
      `• সূর্যাস্ত ও ইফতার / মাগরিব: সন্ধ্যা ${formatMinutesShortBn(todaySchedule.iftarMin)}`,
      `• এশা শুরু: রাত ${formatMinutesShortBn(todaySchedule.ishaMin)}`,
      `নামাজের নিষিদ্ধ সময়:`,
      `• সকাল (সূর্যোদয়): ${formatRangeBn(todaySchedule.sunriseMin, todaySchedule.morningForbiddenEndMin)}`,
      `• দুপুর (যাওয়াল): ${formatRangeBn(todaySchedule.zawalStartMin, todaySchedule.dhuhrMin)}`,
      `• বিকাল (সূর্যাস্ত পূর্ব): ${formatRangeBn(todaySchedule.afternoonForbiddenStartMin, todaySchedule.sunsetMin)}`,
    ].join('\n');
    copyText(summary, 'today-prayer');
  };

  const handleCopyMonth = () => {
    const monthName = BANGLA_GREGORIAN_MONTHS[selectedMonth - 1];
    const header = `সাতক্ষীরা চিরস্থায়ী সময়সূচি — ${monthName} (ইসলামিক ফাউন্ডেশন বাংলাদেশ)\nতারিখ | সেহরি/ফজর | সূর্যোদয় | যোহর | আসর | সূর্যাস্ত/ইফতার | এশা`;
    const lines = monthlyRows.map(
      (r) =>
        `${toBanglaDigits(r.day, true)} | ${formatMinutesShortBn(r.sehriEndMin)} | ${formatMinutesShortBn(r.sunriseMin)} | ${formatMinutesShortBn(r.dhuhrMin)} | ${formatMinutesShortBn(r.asrMin)} | ${formatMinutesShortBn(r.iftarMin)} | ${formatMinutesShortBn(r.ishaMin)}`
    );
    copyText([header, ...lines].join('\n'), 'month-prayer');
  };

  return (
    <section className="rounded-3xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 shadow-sm overflow-hidden">
      {/* Top Bar */}
      <div className="px-4 sm:px-6 py-4 border-b border-stone-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2.5">
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="lg:hidden min-h-[40px] px-3 rounded-xl bg-stone-100 dark:bg-emerald-950 text-stone-800 dark:text-stone-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <ArrowLeft className="w-4 h-4" />
              <span>সূচীপত্র</span>
            </button>
          )}
          <div>
            <h2 className="font-display text-lg sm:text-xl font-bold text-emerald-950 dark:text-amber-300 flex items-center gap-2">
              <MapPin className="w-4 h-4 text-emerald-700 dark:text-amber-300 shrink-0" />
              <span>সাতক্ষীরা জেলার নামাজ ও রোজার চিরস্থায়ী সময়সূচি</span>
            </h2>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              ইসলামিক ফাউন্ডেশন বাংলাদেশ নির্ধারিত সময়সূচি ও হিসাবপদ্ধতি অনুযায়ী
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={handleCopyToday}
          className="min-h-[38px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
        >
          {copiedKey === 'today-prayer' ? (
            <>
              <Check className="w-3.5 h-3.5" />
              <span>আজকের সময় কপি হয়েছে</span>
            </>
          ) : (
            <>
              <Copy className="w-3.5 h-3.5" />
              <span>আজকের সময় কপি</span>
            </>
          )}
        </button>
      </div>

      <div className="p-4 sm:p-6 space-y-6">
        {/* Today's Highlighted Cards */}
        <div className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
              <Clock className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
              <span>
                আজকের সময়সূচি ({toBanglaDigits(currentDhaka.day)}{' '}
                {BANGLA_GREGORIAN_MONTHS[currentDhaka.month - 1]})
              </span>
            </h3>
            <span className="text-xs text-stone-500 dark:text-stone-400">সাতক্ষীরা জেলা</span>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="rounded-2xl bg-emerald-50/90 dark:bg-emerald-950/50 border border-emerald-200 dark:border-emerald-800/60 p-3.5">
              <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">
                সেহরির শেষ ও ফজর
              </p>
              <p className="text-xl font-bold text-emerald-950 dark:text-white tabular-nums mt-1">
                {formatMinutesShortBn(todaySchedule.sehriEndMin)}
              </p>
              <p className="text-[11px] text-emerald-700/90 dark:text-emerald-300/80">ভোর</p>
            </div>

            <div className="rounded-2xl bg-amber-50/85 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800/60 p-3.5">
              <p className="text-xs font-semibold text-amber-800 dark:text-amber-300 flex items-center gap-1">
                <Sunrise className="w-3.5 h-3.5" />
                <span>সূর্যোদয়</span>
              </p>
              <p className="text-xl font-bold text-amber-950 dark:text-white tabular-nums mt-1">
                {formatMinutesShortBn(todaySchedule.sunriseMin)}
              </p>
              <p className="text-[11px] text-amber-800/85 dark:text-amber-300/80">
                ইশরাক: {formatMinutesShortBn(todaySchedule.morningForbiddenEndMin)}
              </p>
            </div>

            <div className="rounded-2xl bg-stone-50 dark:bg-[#0D1713] border border-stone-200 dark:border-emerald-900/50 p-3.5">
              <p className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                যোহর শুরু
              </p>
              <p className="text-xl font-bold text-stone-900 dark:text-white tabular-nums mt-1">
                {formatMinutesShortBn(todaySchedule.dhuhrMin)}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">দুপুর</p>
            </div>

            <div className="rounded-2xl bg-stone-50 dark:bg-[#0D1713] border border-stone-200 dark:border-emerald-900/50 p-3.5">
              <p className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                আসর (হানাফী)
              </p>
              <p className="text-xl font-bold text-stone-900 dark:text-white tabular-nums mt-1">
                {formatMinutesShortBn(todaySchedule.asrMin)}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">বিকাল</p>
            </div>

            <div className="rounded-2xl bg-amber-50/90 dark:bg-amber-950/45 border border-amber-300/80 dark:border-amber-700/60 p-3.5 col-span-2 sm:col-span-2">
              <p className="text-xs font-semibold text-amber-900 dark:text-amber-300 flex items-center gap-1">
                <Sunset className="w-3.5 h-3.5" />
                <span>সূর্যাস্ত, ইফতার ও মাগরিব শুরু</span>
              </p>
              <p className="text-xl font-bold text-amber-950 dark:text-white tabular-nums mt-1">
                {formatMinutesShortBn(todaySchedule.iftarMin)} সন্ধ্যা
              </p>
              <p className="text-[11px] text-amber-800/85 dark:text-amber-200/80">
                সূর্যাস্তের সাথে সাথেই ইফতার ও মাগরিবের ওয়াক্ত শুরু
              </p>
            </div>

            <div className="rounded-2xl bg-stone-50 dark:bg-[#0D1713] border border-stone-200 dark:border-emerald-900/50 p-3.5 col-span-2 sm:col-span-2">
              <p className="text-xs font-semibold text-stone-600 dark:text-stone-300 flex items-center gap-1">
                <MoonStar className="w-3.5 h-3.5 text-emerald-700 dark:text-emerald-300" />
                <span>এশা শুরু</span>
              </p>
              <p className="text-xl font-bold text-stone-900 dark:text-white tabular-nums mt-1">
                {formatMinutesShortBn(todaySchedule.ishaMin)} রাত
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                ফজর পর্যন্ত ওয়াক্ত বলবৎ থাকে
              </p>
            </div>
          </div>
        </div>

        {/* Forbidden Prayer Times (নামাজের নিষিদ্ধ সময়) */}
        <div className="rounded-2xl bg-rose-50/80 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900/60 p-4 space-y-3">
          <div className="flex items-center gap-2 text-rose-900 dark:text-rose-200">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <h3 className="font-display text-sm sm:text-base font-bold">
              আজকের নামাজের নিষিদ্ধ সময়সমূহ (সাতক্ষীরা)
            </h3>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-xs sm:text-sm">
            <div className="rounded-xl bg-white/90 dark:bg-[#171112] border border-rose-200/80 dark:border-rose-900/40 p-3">
              <p className="font-semibold text-rose-800 dark:text-rose-300">
                ১. সকাল (সূর্যোদয়কালীন)
              </p>
              <p className="text-base font-bold text-stone-900 dark:text-white tabular-nums mt-1">
                {formatRangeBn(todaySchedule.sunriseMin, todaySchedule.morningForbiddenEndMin)}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                সূর্যোদয় থেকে পরবর্তী ১৫ মিনিট
              </p>
            </div>

            <div className="rounded-xl bg-white/90 dark:bg-[#171112] border border-rose-200/80 dark:border-rose-900/40 p-3">
              <p className="font-semibold text-rose-800 dark:text-rose-300">
                ২. দুপুর (দ্বিপ্রহর / যাওয়াল)
              </p>
              <p className="text-base font-bold text-stone-900 dark:text-white tabular-nums mt-1">
                {formatRangeBn(todaySchedule.zawalStartMin, todaySchedule.dhuhrMin)}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                যোহরের ঠিক পূর্ববর্তী ৫ মিনিট
              </p>
            </div>

            <div className="rounded-xl bg-white/90 dark:bg-[#171112] border border-rose-200/80 dark:border-rose-900/40 p-3">
              <p className="font-semibold text-rose-800 dark:text-rose-300">
                ৩. বিকাল (সূর্যাস্তকালীন)
              </p>
              <p className="text-base font-bold text-stone-900 dark:text-white tabular-nums mt-1">
                {formatRangeBn(
                  todaySchedule.afternoonForbiddenStartMin,
                  todaySchedule.sunsetMin
                )}
              </p>
              <p className="text-[11px] text-stone-500 dark:text-stone-400 mt-0.5">
                সূর্যাস্তের পূর্ববর্তী ১৫ মিনিট (ঐ দিনের আসর ব্যতীত)
              </p>
            </div>
          </div>
        </div>

        {/* Perpetual Month-by-Month Schedule */}
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-display text-base font-bold text-stone-900 dark:text-stone-100">
              মাস ভিত্তিক চিরস্থায়ী সময়সূচি — {BANGLA_GREGORIAN_MONTHS[selectedMonth - 1]}
            </h3>

            <div className="flex items-center gap-2">
              {selectedMonth !== currentDhaka.month && (
                <button
                  type="button"
                  onClick={() => setSelectedMonth(currentDhaka.month)}
                  className="min-h-[34px] px-3 rounded-xl bg-stone-100 dark:bg-emerald-950 text-xs font-semibold text-emerald-800 dark:text-emerald-300 cursor-pointer"
                >
                  চলতি মাস
                </button>
              )}
              <button
                type="button"
                onClick={handleCopyMonth}
                className="min-h-[34px] px-3 rounded-xl bg-stone-100 dark:bg-[#0D1713] border border-stone-200 dark:border-emerald-900/50 text-xs font-semibold text-stone-700 dark:text-stone-200 inline-flex items-center gap-1.5 cursor-pointer"
              >
                {copiedKey === 'month-prayer' ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                    <span>মাস কপি হয়েছে</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5" />
                    <span>পুরো মাস কপি</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* 12 Month Selector Tabs */}
          <div className="grid grid-cols-4 sm:grid-cols-6 gap-1.5">
            {BANGLA_GREGORIAN_MONTHS.map((mName, idx) => {
              const mNum = idx + 1;
              const active = selectedMonth === mNum;
              return (
                <button
                  key={mName}
                  type="button"
                  onClick={() => setSelectedMonth(mNum)}
                  className={`min-h-[36px] px-2 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-800 text-white dark:bg-emerald-700'
                      : 'bg-stone-100 dark:bg-[#0D1713] text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-emerald-950'
                  }`}
                >
                  {mName}
                </button>
              );
            })}
          </div>

          {/* Monthly Table */}
          <div className="overflow-x-auto rounded-2xl border border-stone-200 dark:border-emerald-900/50">
            <table className="w-full text-left border-collapse text-xs sm:text-sm tabular-nums">
              <thead>
                <tr className="bg-emerald-900 text-white dark:bg-emerald-950 text-[11px] sm:text-xs">
                  <th className="py-2.5 px-2.5 font-semibold sticky left-0 bg-emerald-900 dark:bg-emerald-950 z-10 whitespace-nowrap">
                    তারিখ
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">
                    সেহরি / ফজর
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">সূর্যোদয়</th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap text-rose-200">
                    নিষিদ্ধ (সকাল)
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap text-rose-200">
                    যাওয়াল (নিষিদ্ধ)
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">যোহর</th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">আসর</th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap text-rose-200">
                    নিষিদ্ধ (বিকাল)
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap text-amber-200">
                    সূর্যাস্ত / ইফতার
                  </th>
                  <th className="py-2.5 px-2.5 font-semibold whitespace-nowrap">এশা</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-stone-200/80 dark:divide-emerald-900/40">
                {monthlyRows.map((row) => {
                  const isToday =
                    row.month === currentDhaka.month && row.day === currentDhaka.day;
                  return (
                    <tr
                      key={`${row.month}-${row.day}`}
                      className={
                        isToday
                          ? 'bg-amber-100/80 dark:bg-amber-900/35 font-bold'
                          : 'bg-white dark:bg-[#111C18] even:bg-stone-50/70 dark:even:bg-[#0D1612]'
                      }
                    >
                      <td
                        className={`py-2 px-2.5 sticky left-0 z-10 whitespace-nowrap ${
                          isToday
                            ? 'bg-amber-100 dark:bg-[#3A2E14] text-emerald-950 dark:text-amber-200'
                            : 'bg-inherit text-stone-900 dark:text-stone-100'
                        }`}
                      >
                        {toBanglaDigits(row.day, true)}{' '}
                        {isToday && (
                          <span className="text-[10px] text-emerald-800 dark:text-amber-300">
                            (আজ)
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap text-emerald-900 dark:text-emerald-200 font-semibold">
                        {formatMinutesShortBn(row.sehriEndMin)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        {formatMinutesShortBn(row.sunriseMin)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap text-rose-700 dark:text-rose-300">
                        {formatRangeBn(row.sunriseMin, row.morningForbiddenEndMin)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap text-rose-700 dark:text-rose-300">
                        {formatRangeBn(row.zawalStartMin, row.dhuhrMin)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        {formatMinutesShortBn(row.dhuhrMin)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        {formatMinutesShortBn(row.asrMin)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap text-rose-700 dark:text-rose-300">
                        {formatRangeBn(row.afternoonForbiddenStartMin, row.sunsetMin)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap text-amber-800 dark:text-amber-300 font-semibold">
                        {formatMinutesShortBn(row.iftarMin)}
                      </td>
                      <td className="py-2 px-2.5 whitespace-nowrap">
                        {formatMinutesShortBn(row.ishaMin)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
            দ্রষ্টব্য: এই চিরস্থায়ী সময়সূচি ইসলামিক ফাউন্ডেশন বাংলাদেশ-এর নির্ধারিত পদ্ধতি (ফজর ১৮°, এশা ১৮°, হানাফী আসর) ও সাতক্ষীরা জেলার ভৌগোলিক অবস্থান (২২.৭০৮২° উ., ৮৯.০৭১৯° পূ.) অনুযায়ী প্রণীত। ব্যক্তিগত সতর্কতার জন্য সেহরির শেষ সময়ের ১–২ মিনিট আগে পানাহার বন্ধ করা এবং ইফতারের সময় সূর্যাস্ত নিশ্চিত হয়ে ইফতার করা উত্তম।
          </p>
        </div>
      </div>
    </section>
  );
};
