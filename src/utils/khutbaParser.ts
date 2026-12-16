import { ExtractedReference } from '../types';

export type KhutbaBlock =
  | { type: 'heading'; level: 1 | 2 | 3; text: string }
  | { type: 'quran'; text: string; id: string }
  | { type: 'hadith'; text: string; id: string }
  | { type: 'arabic'; text: string; id: string }
  | { type: 'paragraph'; segments: InlineSegment[] };

export type InlineSegment =
  | { type: 'text'; text: string }
  | { type: 'bold'; text: string }
  | { type: 'arabic'; text: string }
  | { type: 'quran-ref'; text: string; id: string }
  | { type: 'hadith-ref'; text: string; id: string };

const QURAN_INLINE_REGEX =
  /(\[\[কুরআন:\s*[^\]]+\]\]|\[\[quran:\s*[^\]]+\]\]|\((?:আল-?কুরআন|সূরা|সুরা)\s+[^)]+\)|\[(?:আল-?কুরআন|সূরা|সুরা)\s+[^\]]+\]|\([০-৯0-9]+:[০-৯0-9\-]+\))/gi;

const HADITH_INLINE_REGEX =
  /(\[\[হাদীস:\s*[^\]]+\]\]|\[\[hadith:\s*[^\]]+\]\]|\((?:সহীহ\s+বুখারী|সহীহ\s+মুসলিম|সুনানে\s+তিরমিযী|সুনানে\s+আবু\s+দাউদ|সুনানে\s+নাসাঈ|সুনানে\s+ইবনে\s+মাজাহ|মুসনাদে\s+আহমাদ|মিশকাত|বুখারী|মুসলিম|তিরমিযী|আবু\s+দাউদ|নাসাঈ|ইবনে\s+মাজাহ|মুসলিম\s+শরীফ|বুখারী\s+শরীফ|ইসলামিক\s+ফাউন্ডেশন|হাদীস)[^)]*\)|\[(?:হাদীস|সহীহ\s+বুখারী|সহীহ\s+মুসলিম|বুখারী|মুসলিম|ইসলামিক\s+ফাউন্ডেশন)[^\]]*\])/gi;

const ARABIC_RUN_REGEX = /([\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF][\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF\s،؛؟.,:()«»\-]{4,})/g;

function cleanTagPrefix(raw: string, prefixes: string[]): string {
  let result = raw.trim();
  if (result.startsWith('[[') && result.endsWith(']]')) {
    result = result.slice(2, -2).trim();
  }
  for (const prefix of prefixes) {
    if (result.toLowerCase().startsWith(prefix.toLowerCase())) {
      result = result.slice(prefix.length).trim();
      break;
    }
  }
  return result;
}

export function isMostlyArabic(text: string): boolean {
  const stripped = text.replace(/[\s\d.,،؛؟()[\]{}﴿﴾\-«»"']/g, '');
  if (!stripped) return false;
  const arabicChars = (stripped.match(/[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g) || []).length;
  return arabicChars / stripped.length > 0.6;
}

export function parseInlineSegments(
  line: string,
  refCounter: { count: number },
  extracted: ExtractedReference[]
): InlineSegment[] {
  const combinedRegex = new RegExp(
    `(${QURAN_INLINE_REGEX.source}|${HADITH_INLINE_REGEX.source}|\\*\\*[^*]+\\*\\*|${ARABIC_RUN_REGEX.source})`,
    'gi'
  );

  const segments: InlineSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = combinedRegex.exec(line)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', text: line.slice(lastIndex, match.index) });
    }

    const token = match[0];

    if (
      /^\[\[(?:কুরআন|quran):/i.test(token) ||
      /^[(\[](?:আল-?কুরআন|সূরা|সুরা)/i.test(token) ||
      /^\([০-৯0-9]+:[০-৯0-9\-]+\)$/.test(token)
    ) {
      const cleaned = cleanTagPrefix(token, ['কুরআন:', 'quran:']);
      const id = `ref-${++refCounter.count}`;
      extracted.push({ id, kind: 'quran', text: cleaned });
      segments.push({ type: 'quran-ref', text: cleaned, id });
    } else if (
      /^\[\[(?:হাদীস|hadith):/i.test(token) ||
      /^[(\[](?:সহীহ|সুনানে|মুসনাদে|মিশকাত|বুখারী|মুসলিম|তিরমিযী|আবু\s+দাউদ|নাসাঈ|ইবনে\s+মাজাহ|ইসলামিক\s+ফাউন্ডেশন|হাদীস)/i.test(
        token
      )
    ) {
      const cleaned = cleanTagPrefix(token, ['হাদীস:', 'hadith:']);
      const id = `ref-${++refCounter.count}`;
      extracted.push({ id, kind: 'hadith', text: cleaned });
      segments.push({ type: 'hadith-ref', text: cleaned, id });
    } else if (token.startsWith('**') && token.endsWith('**')) {
      segments.push({ type: 'bold', text: token.slice(2, -2) });
    } else if (isMostlyArabic(token)) {
      segments.push({ type: 'arabic', text: token });
    } else {
      segments.push({ type: 'text', text: token });
    }

    lastIndex = match.index + token.length;
  }

  if (lastIndex < line.length) {
    segments.push({ type: 'text', text: line.slice(lastIndex) });
  }

  return segments.length > 0 ? segments : [{ type: 'text', text: line }];
}

export function parseKhutbaContent(rawContent: string): {
  blocks: KhutbaBlock[];
  references: ExtractedReference[];
} {
  const lines = rawContent.split(/\r?\n/);
  const blocks: KhutbaBlock[] = [];
  const references: ExtractedReference[] = [];
  const refCounter = { count: 0 };

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i].trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    // Multi-line or single-line explicit block tags:
    // [[কুরআন]]...[[/কুরআন]] or [[কুরআন: ...]]
    const singleQuran = trimmed.match(/^\[\[(?:কুরআন|quran):\s*(.+)\]\]$/i);
    if (singleQuran) {
      const id = `ref-${++refCounter.count}`;
      const text = singleQuran[1].trim();
      references.push({ id, kind: 'quran', text });
      blocks.push({ type: 'quran', text, id });
      i += 1;
      continue;
    }

    const singleHadith = trimmed.match(/^\[\[(?:হাদীস|hadith):\s*(.+)\]\]$/i);
    if (singleHadith) {
      const id = `ref-${++refCounter.count}`;
      const text = singleHadith[1].trim();
      references.push({ id, kind: 'hadith', text });
      blocks.push({ type: 'hadith', text, id });
      i += 1;
      continue;
    }

    const singleArabic = trimmed.match(/^\[\[(?:আরবি|arabic):\s*(.+)\]\]$/i);
    if (singleArabic) {
      const id = `ar-${++refCounter.count}`;
      blocks.push({ type: 'arabic', text: singleArabic[1].trim(), id });
      i += 1;
      continue;
    }

    const singleHeading = trimmed.match(/^\[\[(?:শিরোনাম|heading):\s*(.+)\]\]$/i);
    if (singleHeading) {
      blocks.push({ type: 'heading', level: 2, text: singleHeading[1].trim() });
      i += 1;
      continue;
    }

    // Markdown style multi-line tag blocks [quran] ... [/quran]
    if (/^\[(quran|কুরআন)\]$/i.test(trimmed)) {
      const collected: string[] = [];
      i += 1;
      while (i < lines.length && !/^\[\/(quran|কুরআন)\]$/i.test(lines[i].trim())) {
        collected.push(lines[i]);
        i += 1;
      }
      i += 1;
      const text = collected.join('\n').trim();
      if (text) {
        const id = `ref-${++refCounter.count}`;
        references.push({ id, kind: 'quran', text });
        blocks.push({ type: 'quran', text, id });
      }
      continue;
    }

    if (/^\[(hadith|হাদীস)\]$/i.test(trimmed)) {
      const collected: string[] = [];
      i += 1;
      while (i < lines.length && !/^\[\/(hadith|হাদীস)\]$/i.test(lines[i].trim())) {
        collected.push(lines[i]);
        i += 1;
      }
      i += 1;
      const text = collected.join('\n').trim();
      if (text) {
        const id = `ref-${++refCounter.count}`;
        references.push({ id, kind: 'hadith', text });
        blocks.push({ type: 'hadith', text, id });
      }
      continue;
    }

    if (/^\[(arabic|আরবি)\]$/i.test(trimmed)) {
      const collected: string[] = [];
      i += 1;
      while (i < lines.length && !/^\[\/(arabic|আরবি)\]$/i.test(lines[i].trim())) {
        collected.push(lines[i]);
        i += 1;
      }
      i += 1;
      const text = collected.join('\n').trim();
      if (text) {
        const id = `ar-${++refCounter.count}`;
        blocks.push({ type: 'arabic', text, id });
      }
      continue;
    }

    // Markdown Headings
    if (trimmed.startsWith('### ')) {
      blocks.push({ type: 'heading', level: 3, text: trimmed.slice(4).trim() });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('## ')) {
      blocks.push({ type: 'heading', level: 2, text: trimmed.slice(3).trim() });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('# ')) {
      blocks.push({ type: 'heading', level: 1, text: trimmed.slice(2).trim() });
      i += 1;
      continue;
    }

    // Pure Arabic paragraph
    if (isMostlyArabic(trimmed)) {
      const id = `ar-${++refCounter.count}`;
      blocks.push({ type: 'arabic', text: trimmed, id });
      i += 1;
      continue;
    }

    // Normal paragraph (may contain inline Quran/Hadith citations)
    const segments = parseInlineSegments(trimmed, refCounter, references);
    blocks.push({ type: 'paragraph', segments });
    i += 1;
  }

  return { blocks, references };
}
