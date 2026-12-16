import { KHUTBA_LIMITS } from '../types';
import { toBanglaDigits } from './bdCalendar';
import { isMostlyArabic } from './khutbaParser';

export interface GoogleDocSummary {
  id: string;
  name: string;
  modifiedTime: string;
}

export interface GoogleDocContent {
  id: string;
  title: string;
  content: string;
  wasTruncated: boolean;
}

export type GoogleDocsErrorCode =
  | 'OFFLINE'
  | 'AUTH_EXPIRED'
  | 'INSUFFICIENT_SCOPE'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'INVALID_ID'
  | 'NETWORK'
  | 'UNKNOWN';

export class GoogleDocsApiError extends Error {
  code: GoogleDocsErrorCode;
  status?: number;

  constructor(code: GoogleDocsErrorCode, message: string, status?: number) {
    super(message);
    this.name = 'GoogleDocsApiError';
    this.code = code;
    this.status = status;
  }
}

const VALID_DOC_ID_REGEX = /^[a-zA-Z0-9_\-]{10,128}$/;
const DOC_URL_REGEX =
  /(?:https?:\/\/)?docs\.google\.com\/(?:a\/[^/]+\/)?document\/(?:u\/\d+\/)?d\/([a-zA-Z0-9_\-]{10,128})/i;
const DRIVE_FILE_URL_REGEX =
  /(?:https?:\/\/)?drive\.google\.com\/file\/d\/([a-zA-Z0-9_\-]{10,128})/i;
const DRIVE_OPEN_URL_REGEX =
  /(?:https?:\/\/)?(?:drive|docs)\.google\.com\/open\?(?:[^#\s]*&)?id=([a-zA-Z0-9_\-]{10,128})/i;

export function extractGoogleDocId(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;

  if (VALID_DOC_ID_REGEX.test(trimmed)) {
    return trimmed;
  }

  const docMatch = trimmed.match(DOC_URL_REGEX);
  if (docMatch?.[1] && VALID_DOC_ID_REGEX.test(docMatch[1])) {
    return docMatch[1];
  }

  const fileMatch = trimmed.match(DRIVE_FILE_URL_REGEX);
  if (fileMatch?.[1] && VALID_DOC_ID_REGEX.test(fileMatch[1])) {
    return fileMatch[1];
  }

  const openMatch = trimmed.match(DRIVE_OPEN_URL_REGEX);
  if (openMatch?.[1] && VALID_DOC_ID_REGEX.test(openMatch[1])) {
    return openMatch[1];
  }

  return null;
}

export function getGoogleDocEditUrl(docId: string): string {
  return `https://docs.google.com/document/d/${encodeURIComponent(docId)}/edit`;
}

function escapeDriveQueryValue(value: string): string {
  return value.replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

async function fetchGoogleJson<T>(url: string, accessToken: string, timeoutMs = 15000): Promise<T> {
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    throw new GoogleDocsApiError('OFFLINE', 'Client is offline');
  }

  const controller = new AbortController();
  const timerId = globalThis.setTimeout(() => controller.abort(), timeoutMs);

  let response: Response;
  try {
    response = await fetch(url, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        Accept: 'application/json',
      },
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new GoogleDocsApiError('NETWORK', 'Request timed out');
    }
    throw new GoogleDocsApiError('NETWORK', 'Network request failed');
  } finally {
    globalThis.clearTimeout(timerId);
  }

  if (response.ok) {
    return (await response.json()) as T;
  }

  let errorDetail = '';
  try {
    const body = (await response.json()) as {
      error?: { message?: string; errors?: Array<{ reason?: string }> };
    };
    const reasons = body.error?.errors?.map((e) => e.reason || '').join(' ') || '';
    errorDetail = `${body.error?.message || ''} ${reasons}`.trim();
  } catch {
    errorDetail = response.statusText;
  }

  if (response.status === 401) {
    throw new GoogleDocsApiError('AUTH_EXPIRED', errorDetail || 'Unauthorized', 401);
  }
  if (response.status === 403) {
    if (/insufficient|ACCESS_TOKEN_SCOPE_INSUFFICIENT/i.test(errorDetail)) {
      throw new GoogleDocsApiError('INSUFFICIENT_SCOPE', errorDetail, 403);
    }
    throw new GoogleDocsApiError('FORBIDDEN', errorDetail || 'Forbidden', 403);
  }
  if (response.status === 404) {
    throw new GoogleDocsApiError('NOT_FOUND', errorDetail || 'Not found', 404);
  }

  throw new GoogleDocsApiError('UNKNOWN', errorDetail || `HTTP ${response.status}`, response.status);
}

interface DriveFilesListResponse {
  files?: Array<{
    id?: string;
    name?: string;
    modifiedTime?: string;
  }>;
  nextPageToken?: string;
}

export async function listGoogleDocs(
  accessToken: string,
  options?: { searchQuery?: string; pageToken?: string; pageSize?: number }
): Promise<{ files: GoogleDocSummary[]; nextPageToken?: string }> {
  const parts = ["mimeType='application/vnd.google-apps.document'", 'trashed=false'];
  const trimmedSearch = options?.searchQuery?.trim() ?? '';
  if (trimmedSearch) {
    parts.push(`name contains '${escapeDriveQueryValue(trimmedSearch.slice(0, 100))}'`);
  }

  const params = new URLSearchParams({
    q: parts.join(' and '),
    fields: 'nextPageToken,files(id,name,modifiedTime)',
    orderBy: 'modifiedTime desc',
    pageSize: String(Math.min(50, Math.max(5, options?.pageSize ?? 20))),
  });
  if (options?.pageToken) {
    params.set('pageToken', options.pageToken);
  }

  const data = await fetchGoogleJson<DriveFilesListResponse>(
    `https://www.googleapis.com/drive/v3/files?${params.toString()}`,
    accessToken
  );

  const files: GoogleDocSummary[] = (data.files ?? [])
    .filter((f): f is { id: string; name?: string; modifiedTime?: string } => Boolean(f.id))
    .map((f) => ({
      id: f.id,
      name: (f.name || 'শিরোনামহীন ডকুমেন্ট').trim().slice(0, KHUTBA_LIMITS.googleDocName),
      modifiedTime: f.modifiedTime || '',
    }));

  return {
    files,
    nextPageToken: data.nextPageToken,
  };
}

export async function getGoogleDocMetadata(
  accessToken: string,
  docId: string
): Promise<GoogleDocSummary> {
  if (!VALID_DOC_ID_REGEX.test(docId)) {
    throw new GoogleDocsApiError('INVALID_ID', 'Invalid Google Docs ID');
  }
  const params = new URLSearchParams({
    fields: 'id,name,modifiedTime',
  });
  const data = await fetchGoogleJson<{ id?: string; name?: string; modifiedTime?: string }>(
    `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(docId)}?${params.toString()}`,
    accessToken
  );
  return {
    id: data.id || docId,
    name: (data.name || 'শিরোনামহীন ডকুমেন্ট').trim().slice(0, KHUTBA_LIMITS.googleDocName),
    modifiedTime: data.modifiedTime || '',
  };
}

// Subset of Google Docs REST API v1 types needed for text conversion
export interface DocsTextStyle {
  bold?: boolean;
  italic?: boolean;
}

export interface DocsTextRun {
  content?: string;
  textStyle?: DocsTextStyle;
}

export interface DocsParagraphElement {
  textRun?: DocsTextRun;
}

export interface DocsParagraph {
  elements?: DocsParagraphElement[];
  paragraphStyle?: {
    namedStyleType?: string;
  };
  bullet?: {
    listId?: string;
    nestingLevel?: number;
  };
}

export interface DocsStructuralElement {
  paragraph?: DocsParagraph;
  table?: {
    tableRows?: Array<{
      tableCells?: Array<{
        content?: DocsStructuralElement[];
      }>;
    }>;
  };
  sectionBreak?: Record<string, unknown>;
}

export interface DocsDocument {
  documentId?: string;
  title?: string;
  body?: {
    content?: DocsStructuralElement[];
  };
  lists?: Record<
    string,
    {
      listProperties?: {
        nestingLevels?: Array<{
          glyphType?: string;
          glyphSymbol?: string;
        }>;
      };
    }
  >;
}

function isOrderedListLevel(
  lists: DocsDocument['lists'],
  listId: string | undefined,
  nestingLevel: number
): boolean {
  if (!lists || !listId) return false;
  const level = lists[listId]?.listProperties?.nestingLevels?.[nestingLevel];
  if (!level) return false;
  if (level.glyphSymbol) return false;
  const glyphType = level.glyphType || '';
  return Boolean(glyphType && glyphType !== 'GLYPH_TYPE_UNSPECIFIED' && glyphType !== 'NONE');
}

function wrapBoldSegment(text: string): string {
  return text
    .split('\n')
    .map((line) => {
      const match = line.match(/^(\s*)(.*?)(\s*)$/);
      if (!match) return line;
      const [, leading, core, trailing] = match;
      if (!core) return line;
      return `${leading}**${core}**${trailing}`;
    })
    .join('\n');
}

function extractParagraphText(paragraph: DocsParagraph, allowBold: boolean): string {
  const elements = paragraph.elements ?? [];
  const rawSegments: Array<{ text: string; bold: boolean }> = [];

  for (const el of elements) {
    const content = el.textRun?.content;
    if (!content) continue;
    const cleaned = content.replace(/\r\n?/g, '\n').replace(/\u000b/g, '\n');
    const bold = Boolean(allowBold && el.textRun?.textStyle?.bold);
    const prev = rawSegments[rawSegments.length - 1];
    if (prev && prev.bold === bold) {
      prev.text += cleaned;
    } else {
      rawSegments.push({ text: cleaned, bold });
    }
  }

  // Strip the single trailing newline that Google Docs appends to every paragraph
  if (rawSegments.length > 0) {
    const last = rawSegments[rawSegments.length - 1];
    if (last.text.endsWith('\n')) {
      last.text = last.text.slice(0, -1);
    }
  }

  const plainCombined = rawSegments.map((s) => s.text).join('');
  if (!plainCombined.trim()) return '';

  // Avoid inserting markdown `**` on Arabic-dominant paragraphs because Arabic
  // blocks render verbatim in KhutbaReader without bold markdown parsing.
  if (!allowBold || isMostlyArabic(plainCombined)) {
    return plainCombined.replace(/[ \t]+\n/g, '\n').trimEnd();
  }

  return rawSegments
    .map((seg) => (seg.bold ? wrapBoldSegment(seg.text) : seg.text))
    .join('')
    .replace(/[ \t]+\n/g, '\n')
    .trimEnd();
}

function extractCellPlainText(elements: DocsStructuralElement[] | undefined): string {
  if (!elements || elements.length === 0) return '';
  const parts: string[] = [];
  for (const el of elements) {
    if (el.paragraph) {
      const text = extractParagraphText(el.paragraph, false).replace(/\s*\n\s*/g, ' ').trim();
      if (text) parts.push(text);
    }
  }
  return parts.join(' ');
}

function normalizeForTitleCompare(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLowerCase();
}

export function convertGoogleDocToKhutbaText(doc: DocsDocument): {
  title: string;
  content: string;
  wasTruncated: boolean;
} {
  const docTitle = (doc.title || 'শিরোনামহীন খুতবা').trim().slice(0, KHUTBA_LIMITS.title);
  const normalizedTitle = normalizeForTitleCompare(docTitle);
  const elements = doc.body?.content ?? [];
  const lines: string[] = [];
  const listCounters = new Map<string, number>();
  let activeListId: string | null = null;
  let seenFirstNonEmpty = false;

  for (const el of elements) {
    if (el.paragraph) {
      const styleType = el.paragraph.paragraphStyle?.namedStyleType || 'NORMAL_TEXT';
      const isHeading =
        styleType === 'TITLE' ||
        styleType === 'SUBTITLE' ||
        styleType.startsWith('HEADING_');
      const bullet = el.paragraph.bullet;
      const text = extractParagraphText(el.paragraph, !isHeading);

      if (!text.trim()) {
        activeListId = null;
        if (lines.length > 0 && lines[lines.length - 1] !== '') {
          lines.push('');
        }
        continue;
      }

      const trimmed = text.trim();

      if (styleType === 'TITLE') {
        activeListId = null;
        if (!seenFirstNonEmpty && normalizeForTitleCompare(trimmed) === normalizedTitle) {
          seenFirstNonEmpty = true;
          continue;
        }
        seenFirstNonEmpty = true;
        lines.push(`# ${trimmed}`);
        lines.push('');
        continue;
      }

      seenFirstNonEmpty = true;

      if (styleType === 'HEADING_1') {
        activeListId = null;
        if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('');
        lines.push(`# ${trimmed}`);
        lines.push('');
        continue;
      }

      if (styleType === 'HEADING_2') {
        activeListId = null;
        if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('');
        lines.push(`## ${trimmed}`);
        lines.push('');
        continue;
      }

      if (
        styleType === 'HEADING_3' ||
        styleType === 'HEADING_4' ||
        styleType === 'HEADING_5' ||
        styleType === 'HEADING_6'
      ) {
        activeListId = null;
        if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('');
        lines.push(`### ${trimmed}`);
        lines.push('');
        continue;
      }

      if (bullet) {
        const listId = bullet.listId || 'default';
        const level = Math.max(0, bullet.nestingLevel ?? 0);
        if (activeListId !== listId) {
          listCounters.clear();
          activeListId = listId;
        }
        const indent = '  '.repeat(Math.min(level, 3));
        if (isOrderedListLevel(doc.lists, listId, level)) {
          const counterKey = `${listId}:${level}`;
          const nextNum = (listCounters.get(counterKey) ?? 0) + 1;
          listCounters.set(counterKey, nextNum);
          // Reset deeper nested counters when advancing a parent item
          for (const key of Array.from(listCounters.keys())) {
            const keyLevel = Number(key.split(':')[1]);
            if (key.startsWith(`${listId}:`) && keyLevel > level) {
              listCounters.delete(key);
            }
          }
          lines.push(`${indent}${toBanglaDigits(nextNum)}. ${trimmed}`);
        } else {
          lines.push(`${indent}• ${trimmed}`);
        }
        continue;
      }

      activeListId = null;
      lines.push(trimmed);
      lines.push('');
      continue;
    }

    if (el.table?.tableRows && el.table.tableRows.length > 0) {
      activeListId = null;
      seenFirstNonEmpty = true;
      if (lines.length > 0 && lines[lines.length - 1] !== '') lines.push('');
      for (const row of el.table.tableRows) {
        const cells = (row.tableCells ?? [])
          .map((cell) => extractCellPlainText(cell.content))
          .filter((c) => c.length > 0);
        if (cells.length === 0) continue;
        lines.push(cells.length >= 3 ? cells.join(' | ') : cells.join(' — '));
      }
      lines.push('');
      continue;
    }

    if (el.sectionBreak && lines.length > 0 && lines[lines.length - 1] !== '') {
      activeListId = null;
      lines.push('');
    }
  }

  const joined = lines
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();

  const wasTruncated = joined.length > KHUTBA_LIMITS.content;
  return {
    title: docTitle,
    content: wasTruncated ? joined.slice(0, KHUTBA_LIMITS.content).trimEnd() : joined,
    wasTruncated,
  };
}

export async function fetchGoogleDoc(
  accessToken: string,
  docId: string
): Promise<GoogleDocContent> {
  if (!VALID_DOC_ID_REGEX.test(docId)) {
    throw new GoogleDocsApiError('INVALID_ID', 'Invalid Google Docs ID');
  }

  const doc = await fetchGoogleJson<DocsDocument>(
    `https://docs.googleapis.com/v1/documents/${encodeURIComponent(docId)}`,
    accessToken
  );

  const converted = convertGoogleDocToKhutbaText(doc);
  return {
    id: doc.documentId || docId,
    title: converted.title,
    content: converted.content,
    wasTruncated: converted.wasTruncated,
  };
}

export function formatDocModifiedTimeBn(isoString: string): string {
  if (!isoString) return '';
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return '';

  const diffMs = Date.now() - date.getTime();
  const diffMin = Math.floor(diffMs / 60000);
  if (diffMin >= 0 && diffMin < 1) return 'এইমাত্র হালনাগাদ';
  if (diffMin >= 1 && diffMin < 60) return `${toBanglaDigits(diffMin)} মিনিট আগে`;
  const diffHours = Math.floor(diffMin / 60);
  if (diffHours >= 1 && diffHours < 24) return `${toBanglaDigits(diffHours)} ঘণ্টা আগে`;

  try {
    return new Intl.DateTimeFormat('bn-BD', {
      timeZone: 'Asia/Dhaka',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(date);
  } catch {
    return toBanglaDigits(date.toISOString().slice(0, 10));
  }
}

export function formatGoogleDocsError(error: unknown): string {
  if (error instanceof GoogleDocsApiError) {
    switch (error.code) {
      case 'OFFLINE':
        return 'ইন্টারনেট সংযোগ নেই। অনলাইনে এসে আবার চেষ্টা করুন।';
      case 'AUTH_EXPIRED':
        return 'Google Docs সংযোগের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার যুক্ত করুন।';
      case 'INSUFFICIENT_SCOPE':
        return 'Google Docs দেখার ও পড়ার সম্পূর্ণ অনুমতি দেওয়া হয়নি। আবার যুক্ত করে অনুমতি দিন।';
      case 'FORBIDDEN':
        return 'এই ডকুমেন্টটি দেখার অনুমতি আপনার অ্যাকাউন্টে নেই।';
      case 'NOT_FOUND':
        return 'ডকুমেন্টটি পাওয়া যায়নি। লিংক বা ফাইলটি মুছে ফেলা হয়েছে কি না দেখুন।';
      case 'INVALID_ID':
        return 'সঠিক Google Docs লিংক দিন (যেমন: docs.google.com/document/d/...)।';
      case 'NETWORK':
        return 'Google Docs-এর সাথে যোগাযোগ করা যায়নি। কিছুক্ষণ পর আবার চেষ্টা করুন।';
      default:
        return 'Google Docs থেকে লেখা আনতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
    }
  }
  return 'Google Docs থেকে লেখা আনতে সমস্যা হয়েছে। অনুগ্রহ করে আবার চেষ্টা করুন।';
}
