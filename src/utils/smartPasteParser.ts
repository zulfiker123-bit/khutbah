import { isMostlyArabic } from './khutbaParser';

export type CitationKind = 'quran' | 'hadith';

export interface ParsedCitation {
  kind: CitationKind;
  arabic: string;
  bangla: string;
  source: string;
  grade: string;
  skippedChapter: string;
}

const PROMO_LINE_PATTERNS: RegExp[] = [
  /^https?:\/\/\S+$/i,
  /^(?:source|উৎস|ডাউনলোড|download|shared\s*(?:via|from)|sent\s*from)\s*[:ঃ\-]/i,
  /\b(?:hadithbd\.com|irdfoundation|greentechapps|quran\.com\/app|play\.google\.com|apps\.apple\.com)\b/i,
  /^(?:get|download|install)\s+(?:al[\s-]?hadith|al[\s-]?quran|hadithbd)/i,
  /(?:অ্যাপটি?\s*(?:ডাউনলোড|ইনস্টল)\s*করুন|হাদিস\s*বিডি\s*অ্যাপ\s*থেকে|আল[\s-]?হাদিস\s*অ্যাপ|আল[\s-]?কুরআন\s*অ্যাপ)/i,
  /^[-_=*~•·]{4,}$/,
];

const HADITH_BOOK_REGEX =
  /(?:সহীহ\s*বুখার[ীি]|সহিহ\s*বুখার[ীি]|সহীহ\s*মুসলিম|সহিহ\s*মুসলিম|সুনান(?:ে|ু)?\s*আব[ূু]\s*দা[ঊু]দ|সুনান(?:ে|ু)?\s*তিরমিয[ীি]|সুনান(?:ে|ু)?\s*তিরমিজ[ীি]|সুনান(?:ে|ু)?\s*নাসা[ঈী]|সুনান(?:ে|ু)?\s*ইবন[েু]?\s*মাজাহ|সুনান(?:ে|ু)?\s*দারেম[ীি]|মুসনাদ(?:ে|ু)?\s*আহম[াা]দ|মুওয়াত্তা|মুয়াত্তা|মিশকাতুল\s*মাসাব[ীি]হ|মিশকাত|রিয়া[যজদ]ুস\s*স[াো]ল[িে]হ[ীি]ন|আদাবুল\s*মুফরাদ|বুলুগুল\s*মারাম|আল[\s-]?লু['’‘]?লু\s*ওয়াল\s*মারজান|সিলসিলা\s*সহীহা|সহীহ\s*তারগ[ীি]ব|মুস্তাদরাক|শামায়েলে\s*তিরমিয[ীি]|হিসনুল\s*মুসলিম|ইমাম\s*নবব[ীি]র?\s*চল্লিশ\s*হাদ[ীি]স|বুখার[ীি]\s*শর[ীি]ফ|মুসলিম\s*শর[ীি]ফ|তিরমিয[ীি]\s*শর[ীি]ফ|আব[ূু]\s*দা[ঊু]দ\s*শর[ীি]ফ|বুখার[ীি]|মুসলিম|তিরমিয[ীি]|নাসা[ঈী]|ইবন[েু]?\s*মাজাহ|আব[ূু]\s*দা[ঊু]দ|sahih\s*bukhari|sahih\s*muslim|sunan\s*abi\s*dawud|jami[`']?\s*at-?tirmidhi|sunan\s*an-?nasa['’]?i|sunan\s*ibn\s*majah|riyad\s*as-?salihin|mishkat)/i;

const HADITH_NUMBER_LINE_REGEX =
  /^(?:হাদ[ীি]স\s*(?:নং|নম্বর|নাম্বার)?|hadith\s*(?:no\.?|number|#)?|আন্তর্জাতিক\s*নং)\s*[:ঃ.\-]?\s*([০-৯0-9]+(?:\s*[-–/]\s*[০-৯0-9]+)?)$/i;

const HADITH_INLINE_NUMBER_REGEX =
  /(?:হাদ[ীি]স\s*(?:নং|নম্বর|নাম্বার)\s*[:ঃ.\-]?\s*([০-৯0-9]+(?:\s*[-–/]\s*[০-৯0-9]+)?))/i;

const GRADE_LINE_REGEX =
  /^(?:হাদ[ীি]সের\s*মান|মান|তাহক[ীি]ক|হুকুম|গ্রেড|grade|status)\s*[:ঃ\-]\s*(.+)$/i;

const CHAPTER_LINE_REGEX =
  /^(?:পরিচ্ছেদ|অধ্যায়|অধ্যায়|পর্ব|কিতাব|বাব|অনুচ্ছেদ|chapter|book|section)\s*[:ঃ\-]|^[০-৯0-9]+\s*\/\s*[০-৯0-9.]*\s+\S/i;

const QURAN_LINE_REGEX =
  /^(?:আল[\s-]?কুরআন|আল[\s-]?কোরআন|স[ূু]রা|surah?)\s+[\u0980-\u09FFa-zA-Z'\-‘’\s]+(?:[,\s:ঃ\-–(]*(?:আয়াত|আয়াত|ayah?)?\s*(?:নং|নম্বর)?\s*[:ঃ.\-]?\s*[০-৯0-9]+(?:\s*[:ঃ\-–]\s*[০-৯0-9]+)*\)?)?$/i;

const STANDALONE_AYAH_NO_REGEX =
  /^(?:আয়াত|আয়াত|ayah?)\s*(?:নং|নম্বর|নাম্বার)?\s*[:ঃ.\-]?\s*([০-৯0-9]+(?:\s*[-–]\s*[০-৯0-9]+)?)$/i;

const BRACKET_REF_LINE_REGEX = /^[\[(]\s*([^\]()]{2,140})\s*[\])]$/;

const TRAILING_BRACKET_REF_REGEX =
  /\s*[\[(]\s*((?:স[ূু]রা|আল[\s-]?কুরআন|সহ[ীি]হ|সুনান|মুসনাদ|মিশকাত|মুওয়াত্তা|বুখার[ীি]|মুসলিম|তিরমিয[ীি]|তিরমিজ[ীি]|আব[ূু]\s*দা[ঊু]দ|নাসা[ঈী]|ইবন[েু]?\s*মাজাহ|হাদ[ীি]স|রিয়া[যজদ]ুস|ইসলামিক\s*ফাউন্ডেশন|মুত্তাফাকুন|আদাবুল|বুলুগুল|সিলসিলা|শামায়েল)[^\]()]{0,120})\s*[\])]\s*\.?$/i;

const LEADING_BANGLA_LABEL_REGEX =
  /^(?:বাংলা\s*অনুবাদ|অনুবাদ|বাংলা\s*অর্থ|অর্থ|বাংলা|translation|meaning|হাদ[ীি]সের\s*বাংলা)\s*[:ঃ\-]\s*/i;

const LABEL_ONLY_REGEX =
  /^(?:আরব[ীি]|arabic|বাংলা\s*অনুবাদ|অনুবাদ|বাংলা\s*অর্থ|অর্থ|বাংলা|মূল\s*হাদ[ীি]স|হাদ[ীি]স)\s*[:ঃ\-]?$/i;

function normalizeGrade(raw: string): string {
  const cleaned = raw
    .replace(/\((?:sahih|hasan|da'?if|daeef|zaeef|mawdu|maudu|sound|authentic|weak)\)/gi, '')
    .replace(/হাদ[ীি]স$/i, '')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';
  if (/^সহিহ$/.test(cleaned) || /^sahih$/i.test(cleaned)) return 'সহীহ';
  if (/^হাসান$/.test(cleaned) || /^hasan$/i.test(cleaned)) return 'হাসান';
  return cleaned;
}

function isPromoLine(line: string): boolean {
  return PROMO_LINE_PATTERNS.some((pattern) => pattern.test(line));
}

function detectKind(raw: string, hasSurahRef: boolean, hasHadithBook: boolean, hasHadithGrade: boolean): CitationKind {
  if (hasHadithBook || hasHadithGrade) return 'hadith';
  if (hasSurahRef) return 'quran';

  let hadithScore = 0;
  let quranScore = 0;

  if (HADITH_BOOK_REGEX.test(raw)) hadithScore += 3;
  if (/(?:হাদ[ীি]স|বর্ণিত|রাস[ূু]লুল্লাহ|নব[ীি]\s*\(|পরিচ্ছেদ|তাহক[ীি]ক|মুত্তাফাকুন|হাদিসের\s*মান)/i.test(raw)) {
    hadithScore += 2;
  }
  if (/(?:حَدَّثَنَا|أَخْبَرَنَا|عَنْ\s+|قَالَ\s+رَسُولُ\s+اللَّ|رَضِيَ\s+اللَّهُ\s+عَنْهُ)/u.test(raw)) {
    hadithScore += 2;
  }

  if (/(?:স[ূু]রা|আল[\s-]?কুরআন|আয়াত|আয়াত|surah|\uFD3E|\uFD3F)/i.test(raw)) {
    quranScore += 3;
  }

  return quranScore > hadithScore ? 'quran' : 'hadith';
}

function buildSource(parts: string[], book: string, hadithNum: string, surah: string, ayahNum: string): string {
  const combined: string[] = [];

  if (book) {
    const hasNumInBook = /[০-৯0-9]/.test(book) && hadithNum && book.includes(hadithNum);
    combined.push(hadithNum && !hasNumInBook ? `${book}: ${hadithNum}` : book);
  } else if (hadithNum) {
    combined.push(`হাদীস: ${hadithNum}`);
  }

  if (surah) {
    const hasAyah = ayahNum && surah.includes(ayahNum);
    combined.push(ayahNum && !hasAyah ? `${surah}, আয়াত ${ayahNum}` : surah);
  } else if (ayahNum && !hadithNum) {
    combined.push(`আয়াত ${ayahNum}`);
  }

  for (const part of parts) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const alreadyCovered = combined.some(
      (existing) => existing.includes(trimmed) || trimmed.includes(existing)
    );
    if (!alreadyCovered) {
      combined.push(trimmed);
    }
  }

  return combined.join(', ').replace(/\s+/g, ' ').trim();
}

export function parseSmartCitation(rawInput: string): ParsedCitation {
  const normalized = rawInput
    .replace(/\r\n?/g, '\n')
    .replace(/\u200B|\u200C|\u200D|\uFEFF/g, '')
    .trim();

  if (!normalized) {
    return {
      kind: 'hadith',
      arabic: '',
      bangla: '',
      source: '',
      grade: '',
      skippedChapter: '',
    };
  }

  const lines = normalized
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .filter((line) => line.length > 0 && !isPromoLine(line));

  const arabicLines: string[] = [];
  const banglaLines: string[] = [];
  const extraRefParts: string[] = [];
  const skippedChapters: string[] = [];

  let bookName = '';
  let hadithNumber = '';
  let surahLine = '';
  let ayahNumber = '';
  let grade = '';

  for (const rawLine of lines) {
    if (LABEL_ONLY_REGEX.test(rawLine)) {
      continue;
    }

    // Grade line (e.g. হাদিসের মানঃ সহিহ (Sahih))
    const gradeMatch = rawLine.match(GRADE_LINE_REGEX);
    if (gradeMatch) {
      const cleanedGrade = normalizeGrade(gradeMatch[1]);
      if (cleanedGrade && !grade) {
        grade = cleanedGrade;
      }
      continue;
    }

    // Standalone hadith number (e.g. হাদীস নং: ১)
    const numMatch = rawLine.match(HADITH_NUMBER_LINE_REGEX);
    if (numMatch) {
      if (!hadithNumber) {
        hadithNumber = numMatch[1].replace(/\s+/g, '');
      }
      continue;
    }

    // Standalone ayah number (e.g. আয়াত নং ১)
    const ayahMatch = rawLine.match(STANDALONE_AYAH_NO_REGEX);
    if (ayahMatch) {
      if (!ayahNumber) {
        ayahNumber = ayahMatch[1].replace(/\s+/g, '');
      }
      continue;
    }

    // Standalone bracketed reference (e.g. [বুখারী: ৩২০৭, মুসলিম: ১৬২])
    const bracketMatch = rawLine.match(BRACKET_REF_LINE_REGEX);
    if (bracketMatch) {
      const inner = bracketMatch[1].trim();
      if (
        HADITH_BOOK_REGEX.test(inner) ||
        /(?:স[ূু]রা|আয়াত|আয়াত|হাদ[ীি]স|মুত্তাফাকুন|ইসলামিক\s*ফাউন্ডেশন|[০-৯0-9]+:[০-৯0-9]+)/i.test(inner)
      ) {
        extraRefParts.push(inner);
        continue;
      }
    }

    // Quran surah reference header (short line)
    if (rawLine.length <= 90 && QURAN_LINE_REGEX.test(rawLine) && !isMostlyArabic(rawLine)) {
      if (!surahLine) {
        surahLine = rawLine.replace(/^\(|\)$/g, '').trim();
      } else {
        extraRefParts.push(rawLine);
      }
      continue;
    }

    // Chapter / section header from HadithBD (e.g. ১/ ওহীর সূচনা, পরিচ্ছেদঃ ...)
    if (CHAPTER_LINE_REGEX.test(rawLine) && !isMostlyArabic(rawLine)) {
      if (rawLine.length <= 160) {
        skippedChapters.push(rawLine);
        continue;
      }
    }

    // Short line that is purely a hadith book header (e.g. সহীহ বুখারী (তাওহীদ পাবলিকেশন))
    if (
      rawLine.length <= 85 &&
      !isMostlyArabic(rawLine) &&
      HADITH_BOOK_REGEX.test(rawLine) &&
      !/(?:থেকে\s*বর্ণিত|হতে\s*বর্ণিত|বলেন|বলেছেন|রাদিয়াল্লাহু|রাদিয়াল্লাহু|রহ\.|রাঃ|রা\.|আলাইহি\s*ওয়া|আলাইহি\s*ওয়া|।)/.test(
        rawLine
      )
    ) {
      const inlineNum = rawLine.match(HADITH_INLINE_NUMBER_REGEX);
      if (inlineNum && !hadithNumber) {
        hadithNumber = inlineNum[1].replace(/\s+/g, '');
      }
      const cleanedBook = rawLine
        .replace(HADITH_INLINE_NUMBER_REGEX, '')
        .replace(/[,:ঃ\-–]+$/, '')
        .trim();
      if (cleanedBook && !bookName) {
        bookName = cleanedBook;
      } else if (cleanedBook) {
        extraRefParts.push(cleanedBook);
      }
      continue;
    }

    // Short standalone reference with book + number (e.g. "সহীহ বুখারী, হাদিস ১" or "তাহকীক: ...")
    if (rawLine.length <= 60 && /^গ্রন্থ\s*[:ঃ\-]/i.test(rawLine)) {
      const val = rawLine.replace(/^গ্রন্থ\s*[:ঃ\-]\s*/i, '').trim();
      if (val && !bookName) bookName = val;
      continue;
    }

    // Arabic line vs Bangla body line
    if (isMostlyArabic(rawLine)) {
      arabicLines.push(rawLine);
      continue;
    }

    // Strip redundant leading label like "বাংলা অনুবাদ:" or "অর্থ:"
    let cleanedBangla = rawLine.replace(LEADING_BANGLA_LABEL_REGEX, '').trim();

    // Strip a trailing citation like [বুখারী: ৩২০৭] or (সূরা ফাতির: ১)
    const trailingMatch = cleanedBangla.match(TRAILING_BRACKET_REF_REGEX);
    if (trailingMatch && cleanedBangla.length > trailingMatch[0].length + 12) {
      extraRefParts.push(trailingMatch[1].trim());
      cleanedBangla = cleanedBangla.slice(0, trailingMatch.index).trim();
    }

    // Also strip inline footnote footer like "পাদটীকা:"? Keep if meaningful prose; only strip URL-only suffix
    cleanedBangla = cleanedBangla.replace(/\s+https?:\/\/\S+$/i, '').trim();

    if (cleanedBangla) {
      banglaLines.push(cleanedBangla);
    }
  }

  const kind = detectKind(
    normalized,
    Boolean(surahLine),
    Boolean(bookName || extraRefParts.some((p) => HADITH_BOOK_REGEX.test(p))),
    Boolean(grade || hadithNumber)
  );

  const source = buildSource(extraRefParts, bookName, hadithNumber, surahLine, ayahNumber);

  return {
    kind,
    arabic: arabicLines.join('\n').trim(),
    bangla: banglaLines.join('\n').trim(),
    source,
    grade: kind === 'hadith' ? grade : '',
    skippedChapter: skippedChapters[0] ?? '',
  };
}

/**
 * Returns true when pasted text strongly resembles a Quran ayah or Hadith excerpt
 * (e.g., copied from HadithBD, Al Hadith, or a Quran app) so the editor can offer
 * an optional one-tap formatting action without altering normal pasted prose.
 */
export function looksLikeCitationPaste(rawInput: string): boolean {
  const trimmed = rawInput.trim();
  if (trimmed.length < 24 || trimmed.length > 4500) return false;
  if (/\[\/?(?:quran|hadith|arabic)\]/i.test(trimmed)) return false;
  if (/^#{1,3}\s/m.test(trimmed)) return false;

  const parsed = parseSmartCitation(trimmed);
  if (!parsed.arabic && !parsed.bangla) return false;

  if (parsed.arabic && parsed.bangla) {
    return true;
  }

  const hasExplicitMetadata =
    Boolean(parsed.grade) ||
    Boolean(parsed.skippedChapter) ||
    PROMO_LINE_PATTERNS.some((p) => p.test(trimmed)) ||
    GRADE_LINE_REGEX.test(trimmed) ||
    /^হাদ[ীি]স\s*(?:নং|নম্বর|নাম্বার)/im.test(trimmed) ||
    (Boolean(parsed.source) && (trimmed.includes('\n') || TRAILING_BRACKET_REF_REGEX.test(trimmed)));

  return hasExplicitMetadata && Boolean(parsed.source || parsed.grade);
}

export interface FormatCitationInput {
  kind: CitationKind;
  arabic?: string;
  bangla?: string;
  source?: string;
  grade?: string;
  preserveBanglaPrefix?: boolean;
}

export function formatCitationBlock({
  kind,
  arabic = '',
  bangla = '',
  source = '',
  grade = '',
  preserveBanglaPrefix = false,
}: FormatCitationInput): string {
  const cleanArabic = arabic.trim();
  const cleanBangla = bangla.trim();
  const cleanSource = source.trim().replace(/^\(|\)$/g, '').replace(/[।.,;]+$/, '').trim();
  const cleanGrade = grade.trim();

  if (!cleanArabic && !cleanBangla) return '';

  const refSegments: string[] = [];
  if (cleanSource) refSegments.push(cleanSource);
  if (
    kind === 'hadith' &&
    cleanGrade &&
    !cleanSource.toLowerCase().includes(cleanGrade.toLowerCase())
  ) {
    refSegments.push(`মান: ${cleanGrade}`);
  }
  const refSuffix = refSegments.length > 0 ? `(${refSegments.join('; ')})` : '';

  const lines: string[] = [];
  if (cleanArabic) {
    lines.push(cleanArabic);
  }

  if (cleanBangla) {
    let formattedBangla = cleanBangla;
    if (!preserveBanglaPrefix) {
      const hasPrefix = /^অর্থ\s*[:ঃ]/.test(cleanBangla);
      const looksLikeNarrator =
        kind === 'hadith' &&
        /(?:থেকে\s*বর্ণিত|হতে\s*বর্ণিত|বর্ণনা\s*করেন|বলেন,\s*রাস[ূু]লুল্লাহ)/i.test(
          cleanBangla.slice(0, 140)
        );
      if (!hasPrefix && !looksLikeNarrator && kind === 'quran') {
        formattedBangla = `অর্থ: ${cleanBangla}`;
      } else if (!hasPrefix && !looksLikeNarrator && kind === 'hadith') {
        formattedBangla = `অর্থ: ${cleanBangla}`;
      }
    }
    lines.push(refSuffix ? `${formattedBangla} ${refSuffix}` : formattedBangla);
  } else if (refSuffix) {
    lines.push(refSuffix);
  }

  return `[${kind}]\n${lines.join('\n')}\n[/${kind}]`;
}
