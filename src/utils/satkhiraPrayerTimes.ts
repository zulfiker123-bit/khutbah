import { toBanglaDigits } from './bdCalendar';

// Official Satkhira District coordinates & Islamic Foundation Bangladesh parameters
const SATKHIRA_LAT = 22.7082;
const SATKHIRA_LON = 89.0719;
const BD_TZ = 6; // UTC+6 (Bangladesh Standard Time)
const FAJR_ANGLE = 18.0; // Islamic Foundation Bangladesh / Karachi standard
const ISHA_ANGLE = 18.0;

export const BANGLA_GREGORIAN_MONTHS = [
  'জানুয়ারি',
  'ফেব্রুয়ারি',
  'মার্চ',
  'এপ্রিল',
  'মে',
  'জুন',
  'জুলাই',
  'আগস্ট',
  'সেপ্টেম্বর',
  'অক্টোবর',
  'নভেম্বর',
  'ডিসেম্বর',
];

export const DAYS_IN_PERPETUAL_MONTH = [
  31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31,
];

export interface SatkhiraDaySchedule {
  month: number; // 1-12
  day: number; // 1-31
  sehriEndMin: number;
  fajrMin: number;
  sunriseMin: number;
  morningForbiddenEndMin: number;
  zawalStartMin: number;
  dhuhrMin: number;
  asrMin: number;
  afternoonForbiddenStartMin: number;
  sunsetMin: number;
  iftarMin: number;
  maghribMin: number;
  ishaMin: number;
}

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

function toDeg(rad: number): number {
  return (rad * 180) / Math.PI;
}

function normalizeAngle(deg: number): number {
  const res = deg % 360;
  return res < 0 ? res + 360 : res;
}

function normalizeHours(h: number): number {
  const res = h % 24;
  return res < 0 ? res + 24 : res;
}

export function formatMinutesBn(totalMinutes: number, includePeriod = true): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh24 = Math.floor(normalized / 60);
  const mm = normalized % 60;
  const hh12 = hh24 % 12 || 12;

  const timeDigits = `${toBanglaDigits(hh12)}:${toBanglaDigits(mm, true)}`;
  if (!includePeriod) return timeDigits;

  let period = '';
  if (hh24 < 4) period = 'রাত';
  else if (hh24 < 6) period = 'ভোর';
  else if (hh24 < 12) period = 'সকাল';
  else if (hh24 < 15) period = 'দুপুর';
  else if (hh24 < 18) period = 'বিকাল';
  else if (hh24 < 20) period = 'সন্ধ্যা';
  else period = 'রাত';

  return `${timeDigits} (${period})`;
}

export function formatMinutesShortBn(totalMinutes: number): string {
  const normalized = ((Math.round(totalMinutes) % 1440) + 1440) % 1440;
  const hh24 = Math.floor(normalized / 60);
  const mm = normalized % 60;
  const hh12 = hh24 % 12 || 12;
  return `${toBanglaDigits(hh12)}:${toBanglaDigits(mm, true)}`;
}

export function formatRangeBn(startMin: number, endMin: number): string {
  return `${formatMinutesShortBn(startMin)} – ${formatMinutesShortBn(endMin)}`;
}

/**
 * Calculates perpetual prayer & fasting schedule for Satkhira District
 * using Islamic Foundation Bangladesh astronomical parameters (18°/18°, Hanafi Asr 2x).
 * Uses a leap-year reference (2024) so Feb 29 is included for perpetual calendars.
 */
export function getSatkhiraScheduleForDate(
  month: number,
  day: number,
  referenceYear = 2024
): SatkhiraDaySchedule {
  const jd = Date.UTC(referenceYear, month - 1, day) / 86400000 + 2440587.5;
  const d = jd - 2451545.0;

  const g = normalizeAngle(357.529 + 0.98560028 * d);
  const q = normalizeAngle(280.459 + 0.98564736 * d);
  const L = normalizeAngle(
    q + 1.915 * Math.sin(toRad(g)) + 0.02 * Math.sin(toRad(2 * g))
  );
  const e = 23.439 - 0.00000036 * d;

  const raHours =
    toDeg(Math.atan2(Math.cos(toRad(e)) * Math.sin(toRad(L)), Math.cos(toRad(L)))) /
    15;
  const eqtRaw = q / 15 - normalizeHours(raHours);
  const eqt = eqtRaw > 12 ? eqtRaw - 24 : eqtRaw < -12 ? eqtRaw + 24 : eqtRaw;

  const decl = toDeg(Math.asin(Math.sin(toRad(e)) * Math.sin(toRad(L))));
  const noonHours = 12 + BD_TZ - SATKHIRA_LON / 15 - eqt;

  const hourAngleForAlt = (altitudeDeg: number): number => {
    const cosH =
      (Math.sin(toRad(altitudeDeg)) -
        Math.sin(toRad(SATKHIRA_LAT)) * Math.sin(toRad(decl))) /
      (Math.cos(toRad(SATKHIRA_LAT)) * Math.cos(toRad(decl)));
    const clamped = Math.max(-1, Math.min(1, cosH));
    return toDeg(Math.acos(clamped)) / 15;
  };

  const fajrHours = noonHours - hourAngleForAlt(-FAJR_ANGLE);
  const sunriseHours = noonHours - hourAngleForAlt(-0.833);
  const asrAlt = toDeg(
    Math.atan(1 / (2 + Math.tan(toRad(Math.abs(SATKHIRA_LAT - decl)))))
  );
  const asrHours = noonHours + hourAngleForAlt(asrAlt);
  const sunsetHours = noonHours + hourAngleForAlt(-0.833);
  const ishaHours = noonHours + hourAngleForAlt(-ISHA_ANGLE);

  const fajrMin = Math.round(fajrHours * 60);
  const sehriEndMin = fajrMin; // IFB current standard: Sehri end = Subh Sadiq (Fajr start)
  const sunriseMin = Math.round(sunriseHours * 60);
  const morningForbiddenEndMin = sunriseMin + 15; // 15 min after sunrise
  const solarNoonMin = Math.round(noonHours * 60);
  const zawalStartMin = solarNoonMin - 4; // ~5 min Zawal window before Dhuhr
  const dhuhrMin = solarNoonMin + 1;
  const asrMin = Math.round(asrHours * 60);
  const sunsetMin = Math.round(sunsetHours * 60);
  const afternoonForbiddenStartMin = sunsetMin - 15; // 15 min before sunset
  const iftarMin = sunsetMin;
  const maghribMin = sunsetMin;
  const ishaMin = Math.round(ishaHours * 60);

  return {
    month,
    day,
    sehriEndMin,
    fajrMin,
    sunriseMin,
    morningForbiddenEndMin,
    zawalStartMin,
    dhuhrMin,
    asrMin,
    afternoonForbiddenStartMin,
    sunsetMin,
    iftarMin,
    maghribMin,
    ishaMin,
  };
}

export function getSatkhiraMonthlySchedule(month: number): SatkhiraDaySchedule[] {
  const days = DAYS_IN_PERPETUAL_MONTH[Math.max(0, Math.min(11, month - 1))];
  const list: SatkhiraDaySchedule[] = [];
  for (let day = 1; day <= days; day += 1) {
    list.push(getSatkhiraScheduleForDate(month, day));
  }
  return list;
}

export function getCurrentDhakaMonthDay(): { month: number; day: number; minutesOfDay: number } {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false,
  }).formatToParts(new Date());

  const map: Record<string, number> = {};
  for (const p of parts) {
    if (p.type !== 'literal') {
      map[p.type] = Number(p.value);
    }
  }
  const hour = (map.hour ?? 0) % 24;
  const minute = map.minute ?? 0;

  return {
    month: map.month ?? 1,
    day: map.day ?? 1,
    minutesOfDay: hour * 60 + minute,
  };
}
