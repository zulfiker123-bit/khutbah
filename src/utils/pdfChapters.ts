import { PDF_LIMITS, PdfBook, PdfChapter, PdfChapterWithRange } from '../types';
import { toBanglaDigits } from './bdCalendar';

export const STORAGE_LOCAL_PDF_BOOKS_KEY = 'khutbatu_zulfikar_pdf_books_v1';
const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;

const DIGIT_MAP: Record<string, string> = {
  '০': '0',
  '১': '1',
  '২': '2',
  '৩': '3',
  '৪': '4',
  '৫': '5',
  '৬': '6',
  '৭': '7',
  '৮': '8',
  '৯': '9',
  '٠': '0',
  '١': '1',
  '٢': '2',
  '٣': '3',
  '٤': '4',
  '٥': '5',
  '٦': '6',
  '٧': '7',
  '٨': '8',
  '٩': '9',
};

export function fromBanglaDigits(raw: string): string {
  return raw.replace(/[০-৯٠-٩]/g, (ch) => DIGIT_MAP[ch] ?? ch);
}

export function parsePositiveInt(raw: string): number | null {
  const normalized = fromBanglaDigits(raw).trim();
  if (!/^\d+$/.test(normalized)) return null;
  const num = Number.parseInt(normalized, 10);
  if (!Number.isSafeInteger(num) || num < 1) return null;
  return num;
}

export function parseSignedInt(raw: string): number | null {
  const normalized = fromBanglaDigits(raw).trim();
  if (!/^-?\d+$/.test(normalized)) return null;
  const num = Number.parseInt(normalized, 10);
  if (!Number.isSafeInteger(num)) return null;
  return num;
}

export function clampPage(page: number, totalPages: number): number {
  const safeTotal = Math.max(1, Math.min(PDF_LIMITS.maxPages, Math.trunc(totalPages || 1)));
  return Math.max(1, Math.min(safeTotal, Math.trunc(page)));
}

export function clampOffset(offset: number): number {
  if (!Number.isFinite(offset)) return 0;
  return Math.max(-PDF_LIMITS.maxOffset, Math.min(PDF_LIMITS.maxOffset, Math.trunc(offset)));
}

export function printedToPdfPage(printedPage: number, pageOffset: number, totalPages: number): number {
  return clampPage(Math.trunc(printedPage) + clampOffset(pageOffset), totalPages);
}

export function pdfToPrintedPage(pdfPage: number, pageOffset: number): number {
  return Math.trunc(pdfPage) - clampOffset(pageOffset);
}

export function formatSinglePageBn(pdfPage: number, pageOffset: number): string {
  const offset = clampOffset(pageOffset);
  if (offset === 0) {
    return `পৃষ্ঠা ${toBanglaDigits(pdfPage)}`;
  }
  const printed = pdfToPrintedPage(pdfPage, offset);
  if (printed >= 1) {
    return `পৃষ্ঠা ${toBanglaDigits(printed)} (পিডিএফ ${toBanglaDigits(pdfPage)})`;
  }
  return `পিডিএফ পৃষ্ঠা ${toBanglaDigits(pdfPage)}`;
}

export function formatPageRangeBn(startPdf: number, endPdf: number, pageOffset: number): string {
  const offset = clampOffset(pageOffset);
  const pdfPart =
    startPdf === endPdf
      ? toBanglaDigits(startPdf)
      : `${toBanglaDigits(startPdf)}–${toBanglaDigits(endPdf)}`;

  if (offset === 0) {
    return `পৃষ্ঠা ${pdfPart}`;
  }
  const startPrinted = pdfToPrintedPage(startPdf, offset);
  const endPrinted = pdfToPrintedPage(endPdf, offset);
  if (startPrinted >= 1 && endPrinted >= startPrinted) {
    const printedPart =
      startPrinted === endPrinted
        ? toBanglaDigits(startPrinted)
        : `${toBanglaDigits(startPrinted)}–${toBanglaDigits(endPrinted)}`;
    return `পৃষ্ঠা ${printedPart} (পিডিএফ ${pdfPart})`;
  }
  return `পিডিএফ পৃষ্ঠা ${pdfPart}`;
}

export function formatFileSizeBn(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return '০ কেবি';
  const mb = bytes / (1024 * 1024);
  if (mb >= 1) {
    return `${toBanglaDigits(mb.toFixed(mb >= 10 ? 0 : 1))} এমবি`;
  }
  const kb = Math.max(1, Math.round(bytes / 1024));
  return `${toBanglaDigits(kb)} কেবি`;
}

export function stripPdfExtension(fileName: string): string {
  const cleaned = fileName.replace(/\.pdf$/i, '').replace(/[_]+/g, ' ').trim();
  return (cleaned || fileName || 'পিডিএফ বই').slice(0, PDF_LIMITS.bookName);
}

export function createValidId(prefix: string): string {
  const safePrefix = prefix.replace(/[^a-zA-Z0-9_\-]/g, '') || 'id';
  const rand =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID().replace(/-/g, '').slice(0, 12)
      : Math.random().toString(36).slice(2, 12);
  return `${safePrefix}_${Date.now()}_${rand}`.slice(0, 128);
}

/**
 * Sorts chapters by 1-based startPage ascending and computes the locked
 * [startPage, effectiveEndPage] range for each chapter so it stays strictly
 * bounded between its own start page and the next chapter's start page - 1
 * (unless the user explicitly provides a custom endPage override).
 */
export function computeChapterRanges(
  chapters: PdfChapter[],
  totalPages: number
): PdfChapterWithRange[] {
  const safeTotal = Math.max(1, Math.min(PDF_LIMITS.maxPages, Math.trunc(totalPages || 1)));

  const sorted = [...chapters]
    .map((ch) => {
      const startPage = clampPage(ch.startPage, safeTotal);
      const rawEnd =
        typeof ch.endPage === 'number' && Number.isFinite(ch.endPage) && ch.endPage >= 1
          ? Math.trunc(ch.endPage)
          : null;
      const endPage = rawEnd !== null && rawEnd >= startPage ? clampPage(rawEnd, safeTotal) : null;
      return {
        ...ch,
        startPage,
        endPage,
      };
    })
    .sort((a, b) => {
      if (a.startPage !== b.startPage) return a.startPage - b.startPage;
      if (a.createdAtMs !== b.createdAtMs) return a.createdAtMs - b.createdAtMs;
      return a.id.localeCompare(b.id);
    });

  return sorted.map((ch, idx) => {
    let effectiveEndPage: number;
    let isCustomEnd = false;

    if (ch.endPage !== null && ch.endPage >= ch.startPage) {
      effectiveEndPage = ch.endPage;
      isCustomEnd = true;
    } else if (idx + 1 < sorted.length) {
      const nextStart = sorted[idx + 1].startPage;
      effectiveEndPage = nextStart > ch.startPage ? Math.min(safeTotal, nextStart - 1) : ch.startPage;
    } else {
      effectiveEndPage = safeTotal;
    }

    return {
      ...ch,
      effectiveEndPage,
      pageCount: Math.max(1, effectiveEndPage - ch.startPage + 1),
      isCustomEnd,
      prevChapterId: idx > 0 ? sorted[idx - 1].id : null,
      nextChapterId: idx + 1 < sorted.length ? sorted[idx + 1].id : null,
      index: idx,
    };
  });
}

export function findChapterForPage(
  ranges: PdfChapterWithRange[],
  pdfPage: number
): PdfChapterWithRange | null {
  for (const range of ranges) {
    if (pdfPage >= range.startPage && pdfPage <= range.effectiveEndPage) {
      return range;
    }
  }
  return null;
}

export interface ParsedBulkChapter {
  title: string;
  startPage: number;
  endPage: number | null;
}

const NUM_RE = '[0-9০-৯٠-٩]+';
const DASH_RE = '[-–—]';
const SEP_RE = '(?:[-–—:|।)\\]]|\\.(?=\\s))';

/**
 * Parses lines like:
 *   "১৫ - ঈমানের পরিচয়"
 *   "15-23 : তাকওয়ার ফজিলত"
 *   "ঈমানের পরিচয় - ১৫"
 *   "ঈমানের পরিচয় (১৫–২৩)"
 *   "১৫. সালাতের গুরুত্ব"
 */
export function parseBulkChapterLines(
  rawText: string,
  pageOffset: number,
  totalPages: number
): { items: ParsedBulkChapter[]; skippedLines: number } {
  const safeTotal = Math.max(1, Math.min(PDF_LIMITS.maxPages, Math.trunc(totalPages || 1)));
  const offset = clampOffset(pageOffset);
  const lines = rawText.split(/\r?\n/);

  const leadingRange = new RegExp(`^(${NUM_RE})\\s*${DASH_RE}\\s*(${NUM_RE})\\s*${SEP_RE}?\\s+(.+)$`);
  const leadingSingle = new RegExp(`^(${NUM_RE})\\s*(?:${SEP_RE}\\s*|\\s+)(.+)$`);
  const trailingParensRange = new RegExp(`^(.+?)\\s*\\(\\s*(${NUM_RE})\\s*${DASH_RE}\\s*(${NUM_RE})\\s*\\)\\s*$`);
  const trailingParensSingle = new RegExp(`^(.+?)\\s*\\(\\s*(${NUM_RE})\\s*\\)\\s*$`);
  const trailingSepRange = new RegExp(`^(.+?)\\s*(?:${SEP_RE}|\\s)\\s*(${NUM_RE})\\s*${DASH_RE}\\s*(${NUM_RE})\\s*$`);
  const trailingSepSingle = new RegExp(`^(.+?)\\s*${SEP_RE}\\s*(${NUM_RE})\\s*$`);
  const trailingSpaceSingle = new RegExp(`^(.+?)\\s{1,}(${NUM_RE})\\s*$`);

  const items: ParsedBulkChapter[] = [];
  let skippedLines = 0;

  for (const rawLine of lines) {
    if (items.length >= PDF_LIMITS.maxBulkLines) break;
    const line = rawLine.replace(/^[\s•●▪◦*]+/, '').trim();
    if (!line) continue;

    let rawTitle = '';
    let startStr = '';
    let endStr = '';

    let m = line.match(leadingRange);
    if (m) {
      startStr = m[1];
      endStr = m[2];
      rawTitle = m[3];
    } else if ((m = line.match(leadingSingle))) {
      startStr = m[1];
      rawTitle = m[2];
    } else if ((m = line.match(trailingParensRange))) {
      rawTitle = m[1];
      startStr = m[2];
      endStr = m[3];
    } else if ((m = line.match(trailingParensSingle))) {
      rawTitle = m[1];
      startStr = m[2];
    } else if ((m = line.match(trailingSepRange))) {
      rawTitle = m[1];
      startStr = m[2];
      endStr = m[3];
    } else if ((m = line.match(trailingSepSingle))) {
      rawTitle = m[1];
      startStr = m[2];
    } else if ((m = line.match(trailingSpaceSingle))) {
      rawTitle = m[1];
      startStr = m[2];
    } else {
      skippedLines += 1;
      continue;
    }

    const title = rawTitle.replace(/^[\s\-–—:|.]+/, '').replace(/[\s\-–—:|]+$/, '').trim();
    const parsedStart = parsePositiveInt(startStr);
    const parsedEnd = endStr ? parsePositiveInt(endStr) : null;

    if (!title || parsedStart === null) {
      skippedLines += 1;
      continue;
    }

    const startPdf = clampPage(parsedStart + offset, safeTotal);
    let endPdf: number | null = null;
    if (parsedEnd !== null) {
      const candidateEnd = clampPage(parsedEnd + offset, safeTotal);
      endPdf = candidateEnd >= startPdf ? candidateEnd : startPdf;
    }

    items.push({
      title: title.slice(0, PDF_LIMITS.chapterTitle),
      startPage: startPdf,
      endPage: endPdf,
    });
  }

  return { items, skippedLines };
}

function sanitizeChapter(raw: unknown, totalPages: number): PdfChapter | null {
  if (!raw || typeof raw !== 'object') return null;
  const obj = raw as Record<string, unknown>;
  const id = typeof obj.id === 'string' && VALID_ID_REGEX.test(obj.id) ? obj.id : createValidId('ch');
  const title = typeof obj.title === 'string' ? obj.title.trim().slice(0, PDF_LIMITS.chapterTitle) : '';
  if (!title) return null;
  const rawStart = typeof obj.startPage === 'number' ? obj.startPage : Number(obj.startPage);
  if (!Number.isFinite(rawStart) || rawStart < 1) return null;
  const startPage = clampPage(rawStart, totalPages);
  const rawEnd =
    obj.endPage === null || obj.endPage === undefined || obj.endPage === 0
      ? null
      : Number(obj.endPage);
  const endPage =
    rawEnd !== null && Number.isFinite(rawEnd) && Math.trunc(rawEnd) >= startPage
      ? clampPage(rawEnd, totalPages)
      : null;
  const createdAtMs =
    typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
      ? Math.max(0, Math.trunc(obj.createdAtMs))
      : Date.now();
  return { id, title, startPage, endPage, createdAtMs };
}

export function loadLocalPdfBooks(): PdfBook[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(STORAGE_LOCAL_PDF_BOOKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const books: PdfBook[] = [];
    for (const entry of parsed) {
      if (!entry || typeof entry !== 'object') continue;
      const obj = entry as Record<string, unknown>;
      const id =
        typeof obj.id === 'string' && VALID_ID_REGEX.test(obj.id) ? obj.id : createValidId('pdf');
      const totalPages = clampPage(Number(obj.totalPages) || 1, PDF_LIMITS.maxPages);
      const fileName = String(obj.fileName ?? 'document.pdf')
        .trim()
        .slice(0, PDF_LIMITS.fileName) || 'document.pdf';
      const name =
        String(obj.name ?? stripPdfExtension(fileName))
          .trim()
          .slice(0, PDF_LIMITS.bookName) || stripPdfExtension(fileName);
      const rawFileSize = Number(obj.fileSize);
      const fileSize =
        Number.isFinite(rawFileSize) && rawFileSize >= 0
          ? Math.min(PDF_LIMITS.maxFileSizeBytes, Math.trunc(rawFileSize))
          : 0;
      const pageOffset = clampOffset(Number(obj.pageOffset) || 0);
      const rawChapters = Array.isArray(obj.chapters) ? obj.chapters : [];
      const chapters: PdfChapter[] = [];
      for (const ch of rawChapters) {
        const clean = sanitizeChapter(ch, totalPages);
        if (clean) chapters.push(clean);
        if (chapters.length >= PDF_LIMITS.maxChaptersPerBook) break;
      }
      const createdAtMs =
        typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
          ? obj.createdAtMs
          : Date.now();
      const updatedAtMs =
        typeof obj.updatedAtMs === 'number' && Number.isFinite(obj.updatedAtMs)
          ? obj.updatedAtMs
          : createdAtMs;
      books.push({
        id,
        ownerId: 'local',
        name,
        fileName,
        fileSize,
        totalPages,
        pageOffset,
        chapters,
        createdAtMs,
        updatedAtMs,
        isLocalOnly: true,
      });
      if (books.length >= PDF_LIMITS.maxBooks) break;
    }
    return books.sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch {
    return [];
  }
}

export function persistLocalPdfBooks(books: PdfBook[]): boolean {
  if (typeof window === 'undefined') return false;
  try {
    const trimmed = books.slice(0, PDF_LIMITS.maxBooks).map((b) => ({
      ...b,
      isLocalOnly: true,
      chapters: b.chapters.slice(0, PDF_LIMITS.maxChaptersPerBook),
    }));
    localStorage.setItem(STORAGE_LOCAL_PDF_BOOKS_KEY, JSON.stringify(trimmed));
    return true;
  } catch {
    return false;
  }
}
