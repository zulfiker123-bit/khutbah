const BANGLA_DIGITS = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];

const GREGORIAN_MONTHS_BN = [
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

const WEEKDAYS_BN = [
  'রবিবার',
  'সোমবার',
  'মঙ্গলবার',
  'বুধবার',
  'বৃহস্পতিবার',
  'শুক্রবার',
  'শনিবার',
];

const BANGLA_MONTHS = [
  'বৈশাখ',
  'জ্যৈষ্ঠ',
  'আষাঢ়',
  'শ্রাবণ',
  'ভাদ্র',
  'আশ্বিন',
  'কার্তিক',
  'অগ্রহায়ণ',
  'পৌষ',
  'মাঘ',
  'ফাল্গুন',
  'চৈত্র',
];

const HIJRI_MONTHS_BN = [
  'মুহাররম',
  'সফর',
  'রবিউল আউয়াল',
  'রবিউস সানী',
  'জমাদিউল আউয়াল',
  'জমাদিউস সানী',
  'রজব',
  "শা'বান",
  'রমজান',
  'শাওয়াল',
  'জিলকদ',
  'জিলহজ',
];

export function toBanglaDigits(value: number | string, padTwo = false): string {
  let str = String(value);
  if (padTwo && str.length === 1) {
    str = `0${str}`;
  }
  return str.replace(/\d/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
}

interface DhakaDateParts {
  year: number;
  month: number;
  day: number;
  weekday: number;
  timeFormatted: string;
}

export function getDhakaParts(date: Date = new Date()): DhakaDateParts {
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Dhaka',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    weekday: 'short',
    hour: 'numeric',
    minute: '2-digit',
    second: '2-digit',
    hour12: true,
  });

  const parts = dtf.formatToParts(date);
  const map: Record<string, string> = {};
  for (const p of parts) {
    map[p.type] = p.value;
  }

  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  const hour = map.hour ?? '12';
  const minute = map.minute ?? '00';
  const second = map.second ?? '00';
  const dayPeriod = map.dayPeriod ?? 'AM';

  return {
    year: Number(map.year),
    month: Number(map.month),
    day: Number(map.day),
    weekday: weekdayMap[map.weekday ?? 'Sun'] ?? 0,
    timeFormatted: `${hour}:${minute}:${second} ${dayPeriod}`,
  };
}

export function getBanglaRevisedDate(year: number, month: number, day: number): string {
  const isOnOrAfterPohelaBoishakh = month > 4 || (month === 4 && day >= 14);
  const banglaYear = isOnOrAfterPohelaBoishakh ? year - 593 : year - 594;
  const startGregorianYear = isOnOrAfterPohelaBoishakh ? year : year - 1;
  const falgunGregorianYear = startGregorianYear + 1;

  const isLeap =
    (falgunGregorianYear % 4 === 0 && falgunGregorianYear % 100 !== 0) ||
    falgunGregorianYear % 400 === 0;

  const monthLengths = [
    31,
    31,
    31,
    31,
    31,
    31,
    30,
    30,
    30,
    30,
    isLeap ? 30 : 29,
    30,
  ];

  const startUtc = Date.UTC(startGregorianYear, 3, 14);
  const currentUtc = Date.UTC(year, month - 1, day);
  let remainingDays = Math.floor((currentUtc - startUtc) / 86400000);

  let monthIdx = 0;
  while (monthIdx < 11 && remainingDays >= monthLengths[monthIdx]) {
    remainingDays -= monthLengths[monthIdx];
    monthIdx += 1;
  }

  const banglaDay = remainingDays + 1;
  return `${toBanglaDigits(banglaDay, true)} ${BANGLA_MONTHS[monthIdx]} ${toBanglaDigits(banglaYear)}`;
}

export function getHijriDateBangladesh(
  year: number,
  month: number,
  day: number,
  offsetDays = 0
): string {
  const utcMidday = Date.UTC(year, month - 1, day, 12, 0, 0) + offsetDays * 86400000;
  const adjustedDate = new Date(utcMidday);

  const hijriFormatter = new Intl.DateTimeFormat('en-u-ca-islamic-umalqura', {
    timeZone: 'UTC',
    day: 'numeric',
    month: 'numeric',
    year: 'numeric',
  });

  const parts = hijriFormatter.formatToParts(adjustedDate);
  let hDay = 1;
  let hMonth = 1;
  let hYear = 1448;

  for (const part of parts) {
    if (part.type === 'day') hDay = Number(part.value);
    if (part.type === 'month') hMonth = Number(part.value);
    if (part.type === 'year') {
      const numericYear = parseInt(part.value.replace(/\D/g, ''), 10);
      if (!Number.isNaN(numericYear)) hYear = numericYear;
    }
  }

  const monthName = HIJRI_MONTHS_BN[Math.max(0, Math.min(11, hMonth - 1))];
  return `${toBanglaDigits(hDay, true)} ${monthName} ${toBanglaDigits(hYear)}`;
}

export interface BangladeshDateSnapshot {
  englishDateBn: string;
  banglaDateBn: string;
  hijriDateBn: string;
  dhakaTime: string;
  isFriday: boolean;
}

export function getBangladeshDates(
  now: Date = new Date(),
  hijriOffset = 0
): BangladeshDateSnapshot {
  const dhaka = getDhakaParts(now);
  const englishDateBn = `${toBanglaDigits(dhaka.day, true)} ${
    GREGORIAN_MONTHS_BN[dhaka.month - 1]
  } ${toBanglaDigits(dhaka.year)}, ${WEEKDAYS_BN[dhaka.weekday]}`;
  const banglaDateBn = getBanglaRevisedDate(dhaka.year, dhaka.month, dhaka.day);
  const hijriDateBn = getHijriDateBangladesh(dhaka.year, dhaka.month, dhaka.day, hijriOffset);

  return {
    englishDateBn,
    banglaDateBn,
    hijriDateBn,
    dhakaTime: dhaka.timeFormatted,
    isFriday: dhaka.weekday === 5,
  };
}
