import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Bold,
  BookMarked,
  BookOpen,
  CalendarPlus,
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Eraser,
  ExternalLink,
  Eye,
  FileText,
  Heading2,
  LayoutTemplate,
  PenLine,
  RefreshCw,
  RotateCcw,
  Save,
  ScrollText,
  Search,
  SlidersHorizontal,
  Unlink,
  X,
} from 'lucide-react';
import { KHUTBA_CATEGORIES, KHUTBA_LIMITS, KhutbaFormValues } from '../types';
import { clearWorkspaceAccessToken, getWorkspaceAccessToken } from '../firebase';
import { getBangladeshDates, toBanglaDigits } from '../utils/bdCalendar';
import { isMostlyArabic, parseKhutbaContent } from '../utils/khutbaParser';
import { getArabicIntroForCategory, getOutlineForCategory } from '../utils/khutbaTemplates';
import {
  CitationKind,
  formatCitationBlock,
  looksLikeCitationPaste,
  parseSmartCitation,
} from '../utils/smartPasteParser';
import {
  GoogleDocContent,
  GoogleDocsApiError,
  fetchGoogleDoc,
  formatGoogleDocsError,
  getGoogleDocEditUrl,
} from '../utils/googleDocs';
import { GoogleDocsPicker } from './GoogleDocsPicker';
import { GoogleSignInButton } from './GoogleSignInButton';
import { ScriptureLookupPanel } from './ScriptureLookupPanel';

interface KhutbaEditorProps {
  initialValues: KhutbaFormValues;
  isEditing: boolean;
  isEditingStarter: boolean;
  canResetStarter: boolean;
  isAuthenticated: boolean;
  isSaving: boolean;
  hijriOffset: number;
  workspaceAccessToken: string | null;
  isConnectingGoogleDocs: boolean;
  openGoogleDocsInitially?: boolean;
  onSignIn: () => void;
  onConnectGoogleDocs: (forceConsent?: boolean) => Promise<boolean>;
  onSave: (values: KhutbaFormValues) => Promise<string | null>;
  onResetStarter?: () => void;
  onCancel: () => void;
}

interface EditorNotice {
  message: string;
  undoSnapshot?: {
    title: string;
    content: string;
    googleDocId?: string;
    googleDocName?: string;
  };
  undoLabel?: string;
  suggestedTitle?: string;
  tone?: 'info' | 'error';
}

interface PendingSmartFormat {
  raw: string;
  start: number;
  end: number;
  formatted: string;
  kind: CitationKind;
}

export const KhutbaEditor: React.FC<KhutbaEditorProps> = ({
  initialValues,
  isEditing,
  isEditingStarter,
  canResetStarter,
  isAuthenticated,
  isSaving,
  hijriOffset,
  workspaceAccessToken,
  isConnectingGoogleDocs,
  openGoogleDocsInitially = false,
  onSignIn,
  onConnectGoogleDocs,
  onSave,
  onResetStarter,
  onCancel,
}) => {
  const [form, setForm] = useState<KhutbaFormValues>(initialValues);
  const [mode, setMode] = useState<'write' | 'preview'>('write');
  const [showDetails, setShowDetails] = useState(false);
  const [showGoogleDocs, setShowGoogleDocs] = useState(openGoogleDocsInitially);
  const [showLookup, setShowLookup] = useState(false);

  const [validationError, setValidationError] = useState<string | null>(null);
  const [editorNotice, setEditorNotice] = useState<EditorNotice | null>(null);
  const [pendingSmartFormat, setPendingSmartFormat] = useState<PendingSmartFormat | null>(null);
  const [pendingDocImport, setPendingDocImport] = useState<GoogleDocContent | null>(null);
  const [isRefreshingLinkedDoc, setIsRefreshingLinkedDoc] = useState(false);

  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const [confirmClearBody, setConfirmClearBody] = useState(false);

  // Strictly browser-local PDF reference viewer (never uploaded)
  const [pdfUrl, setPdfUrl] = useState<string | null>(null);
  const [pdfName, setPdfName] = useState<string>('');
  const [pdfCollapsed, setPdfCollapsed] = useState(false);

  const contentRef = useRef<HTMLTextAreaElement | null>(null);
  const pdfInputRef = useRef<HTMLInputElement | null>(null);
  const justPastedRef = useRef(false);
  const needsScopeRetryRef = useRef(false);

  useEffect(() => {
    return () => {
      if (pdfUrl) {
        URL.revokeObjectURL(pdfUrl);
      }
    };
  }, [pdfUrl]);

  const isDirty = useMemo(
    () =>
      form.title !== initialValues.title ||
      form.category !== initialValues.category ||
      form.khutbaDate !== initialValues.khutbaDate ||
      form.arabicIntro !== initialValues.arabicIntro ||
      form.content !== initialValues.content ||
      form.summary !== initialValues.summary ||
      form.isPinned !== initialValues.isPinned ||
      (form.googleDocId || '') !== (initialValues.googleDocId || '') ||
      (form.googleDocName || '') !== (initialValues.googleDocName || ''),
    [form, initialValues]
  );

  const hasExtraDetails = Boolean(form.arabicIntro.trim() || form.summary.trim());

  const previewParsed = useMemo(() => parseKhutbaContent(form.content), [form.content]);

  const arabicIntroLabel =
    form.category === 'ঈদুল ফিতরের খুতবা' || form.category === 'ঈদুল আযহার খুতবা'
      ? 'ঈদের আরবি সূচনা'
      : form.category === 'জানাযার খুতবা'
      ? 'জানাযার আরবি সূচনা'
      : 'খুতবাতুল হাজাত';

  const handleRequestCancel = () => {
    if (isDirty) {
      setConfirmDiscard(true);
    } else {
      onCancel();
    }
  };

  const handlePickPdf = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    if (file.type && file.type !== 'application/pdf') {
      setValidationError('অনুগ্রহ করে শুধুমাত্র PDF ফাইল নির্বাচন করুন।');
      return;
    }
    if (pdfUrl) {
      URL.revokeObjectURL(pdfUrl);
    }
    setPdfUrl(URL.createObjectURL(file));
    setPdfName(file.name);
    setPdfCollapsed(false);
    setValidationError(null);
  };

  const handleClosePdf = () => {
    if (pdfUrl) {
      URL.revokeObjectURL(pdfUrl);
    }
    setPdfUrl(null);
    setPdfName('');
    setPdfCollapsed(false);
  };

  const insertSnippet = (before: string, after: string, fallbackText: string) => {
    const textarea = contentRef.current;
    setPendingSmartFormat(null);

    if (!textarea) {
      setForm((prev) => ({
        ...prev,
        content: `${prev.content}${prev.content ? '\n\n' : ''}${before}${fallbackText}${after}`.slice(
          0,
          KHUTBA_LIMITS.content
        ),
      }));
      return;
    }

    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selected = form.content.slice(start, end);
    const body = selected || fallbackText;
    const inserted = `${before}${body}${after}`;
    const nextValue = (
      form.content.slice(0, start) +
      inserted +
      form.content.slice(end)
    ).slice(0, KHUTBA_LIMITS.content);

    setForm((prev) => ({ ...prev, content: nextValue }));
    window.requestAnimationFrame(() => {
      textarea.focus();
      const cursorEnd = Math.min(nextValue.length, start + inserted.length);
      textarea.setSelectionRange(cursorEnd, cursorEnd);
    });
  };

  const handleInsertBlock = (block: string) => {
    const prefix = form.content.trim().length > 0 ? '\n\n' : '';
    insertSnippet(prefix, '\n', block);
  };

  const handleFillTodayDate = () => {
    const snap = getBangladeshDates(new Date(), hijriOffset);
    const formatted = `${snap.englishDateBn} · ${snap.hijriDateBn}`.slice(0, KHUTBA_LIMITS.khutbaDate);
    setForm((prev) => ({ ...prev, khutbaDate: formatted }));
  };

  const handleInsertArabicIntro = () => {
    const intro = getArabicIntroForCategory(form.category);
    const trimmedContent = form.content.trim();
    if (trimmedContent.startsWith(intro.trim()) || form.arabicIntro.trim() === intro.trim()) {
      setEditorNotice({
        message: 'এই খুতবায় আরবি সূচনা ইতিমধ্যেই যুক্ত আছে।',
      });
      return;
    }

    const snapshot = {
      title: form.title,
      content: form.content,
      googleDocId: form.googleDocId,
      googleDocName: form.googleDocName,
    };
    const nextContent = trimmedContent
      ? `${intro}\n\n${form.content}`
      : `${intro}\n\n`;

    setForm((prev) => ({
      ...prev,
      content: nextContent.slice(0, KHUTBA_LIMITS.content),
    }));
    setPendingSmartFormat(null);
    setEditorNotice({
      message: `${arabicIntroLabel} লেখার শুরুতে বসানো হয়েছে।`,
      undoSnapshot: snapshot,
      undoLabel: 'পূর্বাবস্থায় ফিরুন',
    });

    window.requestAnimationFrame(() => {
      const textarea = contentRef.current;
      if (textarea) {
        textarea.focus();
        const pos = Math.min(nextContent.length, intro.length + 2);
        textarea.setSelectionRange(pos, pos);
      }
    });
  };

  const handleInsertOutline = () => {
    const outline = getOutlineForCategory(form.category);
    const snapshot = {
      title: form.title,
      content: form.content,
      googleDocId: form.googleDocId,
      googleDocName: form.googleDocName,
    };
    if (!form.content.trim()) {
      setForm((prev) => ({
        ...prev,
        content: outline.slice(0, KHUTBA_LIMITS.content),
      }));
    } else {
      insertSnippet('\n\n', '\n', outline);
    }
    setEditorNotice({
      message: 'বিষয়ভিত্তিক খুতবার কাঠামো যোগ করা হয়েছে।',
      undoSnapshot: snapshot,
      undoLabel: 'পূর্বাবস্থায় ফিরুন',
    });
  };

  const handleWrapCitation = (kind: CitationKind) => {
    const textarea = contentRef.current;
    if (textarea) {
      const selected = form.content.slice(textarea.selectionStart, textarea.selectionEnd).trim();
      if (selected) {
        if (looksLikeCitationPaste(selected)) {
          const parsed = parseSmartCitation(selected);
          const formatted = formatCitationBlock({
            kind,
            arabic: parsed.arabic,
            bangla: parsed.bangla,
            source: parsed.source,
            grade: kind === 'hadith' ? parsed.grade : '',
          });
          if (formatted) {
            const snapshot = {
              title: form.title,
              content: form.content,
              googleDocId: form.googleDocId,
              googleDocName: form.googleDocName,
            };
            insertSnippet('', '', formatted);
            setEditorNotice({
              message:
                kind === 'quran'
                  ? 'নির্বাচিত আয়াতটি সাজিয়ে বসানো হয়েছে।'
                  : 'নির্বাচিত হাদীসটি সাজিয়ে বসানো হয়েছে।',
              undoSnapshot: snapshot,
              undoLabel: 'পূর্বাবস্থায় ফিরুন',
            });
            return;
          }
        }
        insertSnippet(`[${kind}]\n`, `\n[/${kind}]`, selected);
        return;
      }
    }

    const template =
      kind === 'quran'
        ? 'আরবি আয়াত এখানে\nঅর্থ: বাংলা অনুবাদ (সূরা নাম, ০:০)'
        : 'আরবি হাদীস এখানে\nঅর্থ: বাংলা অনুবাদ (সহীহ বুখারী: ০)';
    const prefix = form.content.trim().length > 0 ? '\n\n' : '';
    insertSnippet(`${prefix}[${kind}]\n`, `\n[/${kind}]\n`, template);
  };

  const handleSmartPasteClick = async () => {
    setShowLookup(false);
    setShowGoogleDocs(false);

    if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      try {
        const clipText = await navigator.clipboard.readText();
        const normalized = clipText.replace(/\r\n?/g, '\n').trim();
        if (!normalized) {
          setEditorNotice({
            message: 'ক্লিপবোর্ড খালি আছে। কুরআন বা হাদীস অ্যাপ থেকে কপি করে আবার চেষ্টা করুন।',
          });
          return;
        }

        const snapshot = {
          title: form.title,
          content: form.content,
          googleDocId: form.googleDocId,
          googleDocName: form.googleDocName,
        };

        if (looksLikeCitationPaste(normalized)) {
          const parsed = parseSmartCitation(normalized);
          const formatted = formatCitationBlock({
            kind: parsed.kind,
            arabic: parsed.arabic,
            bangla: parsed.bangla,
            source: parsed.source,
            grade: parsed.grade,
          });
          if (formatted) {
            handleInsertBlock(formatted);
            setEditorNotice({
              message:
                parsed.kind === 'quran'
                  ? 'কুরআনের আয়াতটি সাজিয়ে বসানো হয়েছে।'
                  : 'হাদীসটি সাজিয়ে বসানো হয়েছে।',
              undoSnapshot: snapshot,
              undoLabel: 'পূর্বাবস্থায় ফিরুন',
            });
            return;
          }
        }

        handleInsertBlock(normalized);
        setEditorNotice({
          message: 'ক্লিপবোর্ডের লেখাটি যুক্ত করা হয়েছে।',
          undoSnapshot: snapshot,
          undoLabel: 'পূর্বাবস্থায় ফিরুন',
        });
        return;
      } catch {
        // Browser blocked programmatic clipboard read; guide user to native paste in the same box.
      }
    }

    setEditorNotice({
      message:
        'সরাসরি নিচের লেখার ঘরে চাপ দিয়ে ধরে পেস্ট (Paste) করুন — আয়াত বা হাদীস হলে স্বয়ংক্রিয়ভাবে সাজানোর বাটন দেখাবে।',
    });
    window.requestAnimationFrame(() => {
      contentRef.current?.focus();
    });
  };

  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const raw = e.clipboardData?.getData('text');
    if (!raw) return;
    const normalized = raw.replace(/\r\n?/g, '\n');
    const start = e.currentTarget.selectionStart;
    const end = e.currentTarget.selectionEnd;

    if (form.content.length - (end - start) + normalized.length > KHUTBA_LIMITS.content) {
      setPendingSmartFormat(null);
      return;
    }

    if (!looksLikeCitationPaste(normalized)) {
      setPendingSmartFormat(null);
      return;
    }

    const parsed = parseSmartCitation(normalized);
    const formatted = formatCitationBlock({
      kind: parsed.kind,
      arabic: parsed.arabic,
      bangla: parsed.bangla,
      source: parsed.source,
      grade: parsed.grade,
    });
    if (!formatted || formatted.trim() === normalized.trim()) {
      setPendingSmartFormat(null);
      return;
    }

    justPastedRef.current = true;
    setPendingSmartFormat({
      raw: normalized,
      start,
      end: start + normalized.length,
      formatted,
      kind: parsed.kind,
    });
  };

  const handleApplyPendingSmartFormat = () => {
    if (!pendingSmartFormat) return;
    const { raw, start, end, formatted, kind } = pendingSmartFormat;
    if (form.content.slice(start, end) !== raw) {
      setPendingSmartFormat(null);
      return;
    }

    const snapshot = {
      title: form.title,
      content: form.content,
      googleDocId: form.googleDocId,
      googleDocName: form.googleDocName,
    };
    const nextContent = (
      form.content.slice(0, start) +
      formatted +
      form.content.slice(end)
    ).slice(0, KHUTBA_LIMITS.content);

    setForm((prev) => ({ ...prev, content: nextContent }));
    setPendingSmartFormat(null);
    setEditorNotice({
      message:
        kind === 'quran'
          ? 'কুরআনের আয়াতটি আরবি, অনুবাদ ও রেফারেন্সসহ সাজানো হয়েছে।'
          : 'হাদীসটি আরবি, অনুবাদ ও রেফারেন্সসহ সাজানো হয়েছে।',
      undoSnapshot: snapshot,
      undoLabel: 'সাধারণভাবে রাখুন',
    });

    window.requestAnimationFrame(() => {
      const textarea = contentRef.current;
      if (textarea) {
        textarea.focus();
        const pos = Math.min(nextContent.length, start + formatted.length);
        textarea.setSelectionRange(pos, pos);
      }
    });
  };

  const applyGoogleDoc = (doc: GoogleDocContent) => {
    const snapshot = {
      title: form.title,
      content: form.content,
      googleDocId: form.googleDocId,
      googleDocName: form.googleDocName,
    };

    const currentTitle = form.title.trim();
    const shouldAutoFillTitle = currentTitle.length === 0;
    const suggestedTitle =
      !shouldAutoFillTitle && doc.title.trim() && doc.title.trim() !== currentTitle
        ? doc.title.trim()
        : undefined;

    setForm((prev) => ({
      ...prev,
      title: shouldAutoFillTitle ? doc.title.slice(0, KHUTBA_LIMITS.title) : prev.title,
      content: doc.content.slice(0, KHUTBA_LIMITS.content),
      googleDocId: doc.id.slice(0, KHUTBA_LIMITS.googleDocId),
      googleDocName: doc.title.slice(0, KHUTBA_LIMITS.googleDocName),
    }));
    setPendingDocImport(null);
    setPendingSmartFormat(null);
    setShowGoogleDocs(false);
    setValidationError(null);
    setEditorNotice({
      message: doc.wasTruncated
        ? `“${doc.title}” থেকে লেখা আনা হয়েছে (সর্বোচ্চ সীমার কারণে শেষের কিছু অংশ বাদ পড়েছে)। সংরক্ষণ করতে নিচে চাপুন।`
        : `“${doc.title}” থেকে লেখা আনা হয়েছে। সংরক্ষণ করতে নিচে চাপুন।`,
      undoSnapshot: snapshot,
      undoLabel: 'পূর্বের লেখায় ফিরুন',
      suggestedTitle,
    });
  };

  const handleIncomingGoogleDoc = (doc: GoogleDocContent, isExplicitRefresh = false) => {
    const currentTrimmed = form.content.trim();
    const incomingTrimmed = doc.content.trim();

    if (
      currentTrimmed === incomingTrimmed &&
      (form.googleDocId || '') === doc.id &&
      (form.googleDocName || '') === doc.title
    ) {
      setShowGoogleDocs(false);
      setPendingDocImport(null);
      setEditorNotice({
        message: 'Google Docs-এর সর্বশেষ লেখা ইতিমধ্যেই এখানে রয়েছে।',
      });
      return;
    }

    const isSameLinkedDoc = Boolean(form.googleDocId && form.googleDocId === doc.id);
    const hasUnsavedContentEdits = form.content !== initialValues.content;

    if (
      currentTrimmed.length === 0 ||
      (isSameLinkedDoc && !hasUnsavedContentEdits && (isExplicitRefresh || showGoogleDocs))
    ) {
      applyGoogleDoc(doc);
      return;
    }

    setPendingDocImport(doc);
    setShowGoogleDocs(false);
  };

  const handleRefreshLinkedDoc = async () => {
    if (!form.googleDocId || isRefreshingLinkedDoc) return;
    setEditorNotice(null);

    let token = workspaceAccessToken || getWorkspaceAccessToken();
    if (!token) {
      const ok = await onConnectGoogleDocs(needsScopeRetryRef.current);
      if (!ok) {
        setEditorNotice({
          message: 'Google Docs যুক্ত করা যায়নি। পপ-আপ চালু রেখে আবার চেষ্টা করুন।',
          tone: 'error',
        });
        return;
      }
      needsScopeRetryRef.current = false;
      token = getWorkspaceAccessToken();
      if (!token) return;
    }

    setIsRefreshingLinkedDoc(true);
    try {
      const doc = await fetchGoogleDoc(token, form.googleDocId);
      handleIncomingGoogleDoc(doc, true);
    } catch (err) {
      if (err instanceof GoogleDocsApiError) {
        if (err.code === 'AUTH_EXPIRED') {
          clearWorkspaceAccessToken();
        } else if (err.code === 'INSUFFICIENT_SCOPE') {
          needsScopeRetryRef.current = true;
          clearWorkspaceAccessToken();
        }
      }
      setEditorNotice({
        message: formatGoogleDocsError(err),
        tone: 'error',
      });
    } finally {
      setIsRefreshingLinkedDoc(false);
    }
  };

  const handleUnlinkGoogleDoc = () => {
    setForm((prev) => ({
      ...prev,
      googleDocId: undefined,
      googleDocName: undefined,
    }));
    setPendingDocImport(null);
    setEditorNotice({
      message: 'Google Docs সংযোগ সরানো হয়েছে। লেখাটি এখানেই থাকবে।',
    });
  };

  const handleToggleGoogleDocs = () => {
    setShowLookup(false);
    setPendingDocImport(null);
    setShowGoogleDocs((prev) => !prev);
  };

  const handleToggleLookup = () => {
    setShowGoogleDocs(false);
    setShowLookup((prev) => !prev);
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = form.title.trim();
    const content = form.content.trim();
    const category = form.category.trim();

    if (!title) {
      setValidationError('অনুগ্রহ করে খুতবার শিরোনাম লিখুন।');
      return;
    }

    setValidationError(null);
    const cleanDocId = form.googleDocId?.trim().slice(0, KHUTBA_LIMITS.googleDocId) || undefined;
    const cleanDocName = cleanDocId
      ? form.googleDocName?.trim().slice(0, KHUTBA_LIMITS.googleDocName) || undefined
      : undefined;

    const errMsg = await onSave({
      title: title.slice(0, KHUTBA_LIMITS.title),
      category: (category || 'জুমুআর খুতবা').slice(0, KHUTBA_LIMITS.category),
      khutbaDate: form.khutbaDate.trim().slice(0, KHUTBA_LIMITS.khutbaDate),
      arabicIntro: form.arabicIntro.trim().slice(0, KHUTBA_LIMITS.arabicIntro),
      content: content.slice(0, KHUTBA_LIMITS.content),
      summary: form.summary.trim().slice(0, KHUTBA_LIMITS.summary),
      isPinned: form.isPinned,
      googleDocId: cleanDocId,
      googleDocName: cleanDocName,
    });
    if (errMsg) {
      setValidationError(errMsg);
    }
  };

  return (
    <form
      onSubmit={handleSubmit}
      className="rounded-3xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 shadow-sm overflow-hidden"
    >
      {/* Editor Header */}
      <div className="px-4 sm:px-6 py-4 border-b border-stone-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <h2 className="font-display text-lg sm:text-xl font-bold text-stone-900 dark:text-stone-100">
            {isEditing ? 'খুতবা সম্পাদনা করুন' : 'নতুন খুতবা লিখুন'}
          </h2>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {isEditingStarter
              ? 'সবকিছু এক ঘরেই লিখুন; যেকোনো সময় মূল সংস্করণে ফিরতে পারবেন'
              : 'সবকিছু এক ঘরেই লিখুন, অথবা Google Docs থেকে সরাসরি আনুন'}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleToggleGoogleDocs}
            aria-pressed={showGoogleDocs}
            className={`min-h-[38px] px-3 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              showGoogleDocs
                ? 'bg-emerald-800 text-white border-emerald-800 dark:bg-emerald-700 dark:border-emerald-700'
                : 'bg-stone-50 hover:bg-stone-100 dark:bg-[#0B1411] dark:hover:bg-emerald-900/40 border-stone-300 dark:border-emerald-800/70 text-stone-800 dark:text-stone-100'
            }`}
          >
            <FileText className={`w-3.5 h-3.5 ${showGoogleDocs ? 'text-white' : 'text-[#4285F4]'}`} />
            <span>Google Docs</span>
          </button>

          <div className="inline-flex p-0.5 rounded-xl bg-stone-100 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50">
            <button
              type="button"
              onClick={() => setMode('write')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'write'
                  ? 'bg-white dark:bg-emerald-800 text-stone-900 dark:text-white shadow-2xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              <PenLine className="w-3.5 h-3.5" />
              <span>লিখুন</span>
            </button>
            <button
              type="button"
              onClick={() => setMode('preview')}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
                mode === 'preview'
                  ? 'bg-white dark:bg-emerald-800 text-stone-900 dark:text-white shadow-2xs'
                  : 'text-stone-600 dark:text-stone-400'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>প্রিভিউ</span>
            </button>
          </div>

          <button
            type="button"
            onClick={handleRequestCancel}
            aria-label="বাতিল করুন"
            className="min-w-[38px] min-h-[38px] rounded-xl bg-stone-100 dark:bg-[#0B1411] text-stone-600 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-emerald-900/40 inline-flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Inline Unsaved-Changes Confirmation */}
      {confirmDiscard && (
        <div className="mx-4 sm:mx-6 mt-4 rounded-xl bg-stone-100 dark:bg-[#0B1411] border border-stone-300 dark:border-emerald-800/60 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200">
            সংরক্ষণ না করেই বের হলে আপনার পরিবর্তনগুলো মুছে যাবে। বাতিল করবেন?
          </p>
          <div className="inline-flex items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setConfirmDiscard(false);
                onCancel();
              }}
              className="min-h-[36px] px-3 rounded-lg bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-xs font-semibold whitespace-nowrap cursor-pointer"
            >
              হ্যাঁ, বাতিল করুন
            </button>
            <button
              type="button"
              onClick={() => setConfirmDiscard(false)}
              className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#14231D] border border-stone-300 dark:border-emerald-800/60 text-stone-700 dark:text-stone-200 text-xs font-medium whitespace-nowrap cursor-pointer"
            >
              লিখতে থাকুন
            </button>
          </div>
        </div>
      )}

      {/* Optional Local-Only PDF Reference Pane */}
      <input
        ref={pdfInputRef}
        type="file"
        accept="application/pdf"
        onChange={handlePickPdf}
        className="hidden"
      />
      {pdfUrl && (
        <div className="mx-4 sm:mx-6 mt-4 rounded-2xl border border-stone-200 dark:border-emerald-900/50 bg-stone-50 dark:bg-[#0B1411] overflow-hidden">
          <div className="px-3.5 py-2 flex items-center justify-between gap-2 border-b border-stone-200 dark:border-emerald-900/40">
            <div className="flex items-center gap-2 min-w-0">
              <FileText className="w-4 h-4 text-emerald-700 dark:text-emerald-300 shrink-0" />
              <span className="text-xs font-semibold text-stone-800 dark:text-stone-200 truncate">
                {pdfName}
              </span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setPdfCollapsed((prev) => !prev)}
                className="min-h-[32px] px-2 rounded-lg text-xs font-medium text-stone-600 dark:text-stone-300 hover:bg-stone-200/70 dark:hover:bg-emerald-900/40 inline-flex items-center gap-1 cursor-pointer"
              >
                {pdfCollapsed ? (
                  <>
                    <ChevronDown className="w-3.5 h-3.5" />
                    <span>দেখান</span>
                  </>
                ) : (
                  <>
                    <ChevronUp className="w-3.5 h-3.5" />
                    <span>লুকান</span>
                  </>
                )}
              </button>
              <button
                type="button"
                onClick={handleClosePdf}
                aria-label="PDF বন্ধ করুন"
                className="min-w-[32px] min-h-[32px] rounded-lg text-stone-500 hover:bg-stone-200/70 dark:hover:bg-emerald-900/40 inline-flex items-center justify-center cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>
          {!pdfCollapsed && (
            <>
              <iframe
                src={pdfUrl}
                title={pdfName || 'নির্বাচিত PDF'}
                className="w-full h-[360px] sm:h-[460px] bg-white border-0"
              />
              <p className="px-3.5 py-1.5 text-[11px] text-stone-500 dark:text-stone-400">
                ফাইলটি শুধুমাত্র আপনার ডিভাইসে দেখা হচ্ছে, কোথাও আপলোড হয় না। মোবাইলে প্রদর্শিত না হলে ডিভাইসের PDF অ্যাপে পাশে খুলুন।
              </p>
            </>
          )}
        </div>
      )}

      {validationError && (
        <div className="mx-4 sm:mx-6 mt-4 rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/60 px-4 py-2.5 text-xs sm:text-sm text-red-700 dark:text-red-200">
          {validationError}
        </div>
      )}

      {mode === 'write' ? (
        <div className="p-4 sm:p-6 space-y-4">
          {/* Calm Cloud Backup Prompt when signed out */}
          {!isAuthenticated && (
            <div className="rounded-2xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5">
              <p className="text-xs text-stone-600 dark:text-stone-300">
                এখন সংরক্ষণ করলে এই ডিভাইসে জমা থাকবে। ক্লাউড ব্যাকআপ ও Google Docs-এর জন্য সাইন-ইন করুন।
              </p>
              <GoogleSignInButton
                size="sm"
                onClick={onSignIn}
                label="Google দিয়ে সাইন-ইন"
              />
            </div>
          )}

          {/* Google Docs Picker Drawer */}
          {showGoogleDocs && (
            <GoogleDocsPicker
              accessToken={workspaceAccessToken}
              linkedDocId={form.googleDocId}
              linkedDocName={form.googleDocName}
              isConnecting={isConnectingGoogleDocs}
              onConnect={onConnectGoogleDocs}
              onImportDoc={(doc) => handleIncomingGoogleDoc(doc, false)}
              onUnlinkDoc={form.googleDocId ? handleUnlinkGoogleDoc : undefined}
              onClose={() => setShowGoogleDocs(false)}
            />
          )}

          {/* Currently Linked Google Doc Strip (when picker is closed) */}
          {form.googleDocId && !showGoogleDocs && (
            <div className="rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 text-xs text-stone-700 dark:text-stone-300">
                <FileText className="w-3.5 h-3.5 text-[#4285F4] shrink-0" />
                <span className="truncate">
                  Google Docs:{' '}
                  <strong className="font-semibold text-stone-900 dark:text-stone-100">
                    {form.googleDocName || 'যুক্ত ডকুমেন্ট'}
                  </strong>
                </span>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => void handleRefreshLinkedDoc()}
                  disabled={isRefreshingLinkedDoc || isConnectingGoogleDocs}
                  className="min-h-[34px] px-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${isRefreshingLinkedDoc ? 'animate-spin' : ''}`}
                  />
                  <span>{isRefreshingLinkedDoc ? 'আপডেট হচ্ছে...' : 'Docs থেকে আপডেট'}</span>
                </button>
                <a
                  href={getGoogleDocEditUrl(form.googleDocId)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="min-h-[34px] px-2.5 rounded-lg bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 hover:bg-stone-100 dark:hover:bg-emerald-950 text-stone-700 dark:text-stone-200 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>খুলুন</span>
                </a>
                <button
                  type="button"
                  onClick={handleUnlinkGoogleDoc}
                  aria-label="Google Docs সংযোগ সরান"
                  title="সংযোগ সরান"
                  className="min-h-[34px] px-2 rounded-lg text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 hover:bg-stone-200/70 dark:hover:bg-emerald-900/40 inline-flex items-center justify-center cursor-pointer"
                >
                  <Unlink className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Inline Confirmation Before Overwriting Existing Content from Google Docs */}
          {pendingDocImport && (
            <div className="rounded-xl bg-stone-100 dark:bg-[#0B1411] border border-stone-300 dark:border-emerald-800/70 px-4 py-3 flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200">
                “{pendingDocImport.title}” এর লেখা বর্তমান লেখার জায়গায় বসাবেন?
              </p>
              <div className="inline-flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => applyGoogleDoc(pendingDocImport)}
                  className="min-h-[36px] px-3 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  হ্যাঁ, নতুন লেখা বসান
                </button>
                <button
                  type="button"
                  onClick={() => setPendingDocImport(null)}
                  className="min-h-[36px] px-3 rounded-lg bg-white dark:bg-[#14231D] border border-stone-300 dark:border-emerald-800/60 text-stone-700 dark:text-stone-200 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            </div>
          )}

          {/* Seamless Document Title + Slim Metadata Row */}
          <div className="space-y-3">
            <input
              type="text"
              required
              aria-label="খুতবার শিরোনাম"
              maxLength={KHUTBA_LIMITS.title}
              value={form.title}
              onChange={(e) => setForm((prev) => ({ ...prev, title: e.target.value }))}
              placeholder="খুতবার শিরোনাম লিখুন (যেমন: তাকওয়া ও আত্মশুদ্ধির গুরুত্ব)"
              className="w-full bg-transparent border-0 border-b border-stone-200 dark:border-emerald-900/60 focus:border-emerald-700 dark:focus:border-emerald-500 pb-2.5 pt-1 font-display text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:outline-none transition-colors"
            />

            <div className="flex flex-wrap items-center gap-2">
              <select
                aria-label="বিভাগ"
                value={form.category}
                onChange={(e) => setForm((prev) => ({ ...prev, category: e.target.value }))}
                className="min-h-[38px] px-3 py-1.5 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 text-xs sm:text-sm font-medium text-stone-800 dark:text-stone-200 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
              >
                {KHUTBA_CATEGORIES.map((cat) => (
                  <option key={cat} value={cat}>
                    {cat}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={() => setShowDetails((prev) => !prev)}
                aria-expanded={showDetails}
                className="min-h-[38px] px-3 rounded-xl bg-stone-50 hover:bg-stone-100 dark:bg-[#0B1411] dark:hover:bg-emerald-900/40 border border-stone-200 dark:border-emerald-900/50 text-xs font-medium text-stone-700 dark:text-stone-300 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
                <span>অতিরিক্ত তথ্য{hasExtraDetails ? ' · যুক্ত আছে' : ''}</span>
                {showDetails ? (
                  <ChevronUp className="w-3.5 h-3.5" />
                ) : (
                  <ChevronDown className="w-3.5 h-3.5" />
                )}
              </button>

              <button
                type="button"
                onClick={() => pdfInputRef.current?.click()}
                title="আপনার ডিভাইসের কোনো PDF পাশে খুলে দেখে লিখুন"
                className="min-h-[38px] px-3 rounded-xl bg-stone-50 hover:bg-stone-100 dark:bg-[#0B1411] dark:hover:bg-emerald-900/40 border border-stone-200 dark:border-emerald-900/50 text-xs font-medium text-stone-700 dark:text-stone-300 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <FileText className="w-3.5 h-3.5" />
                <span>{pdfUrl ? 'অন্য PDF' : 'PDF দেখে লিখুন'}</span>
              </button>
            </div>
          </div>

          {/* Collapsed Optional Details (preserved for backward compatibility) */}
          {showDetails && (
            <div className="rounded-2xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 p-4 space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                      তারিখ / উপলক্ষ
                    </label>
                    <button
                      type="button"
                      onClick={handleFillTodayDate}
                      className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <CalendarPlus className="w-3.5 h-3.5" />
                      <span>আজকের তারিখ</span>
                    </button>
                  </div>
                  <input
                    type="text"
                    maxLength={KHUTBA_LIMITS.khutbaDate}
                    value={form.khutbaDate}
                    onChange={(e) => setForm((prev) => ({ ...prev, khutbaDate: e.target.value }))}
                    placeholder="যেমন: জুমুআ · ১৮ ডিসেম্বর ২০২৬"
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    সংক্ষিপ্ত সারমর্ম (ঐচ্ছিক)
                  </label>
                  <input
                    type="text"
                    maxLength={KHUTBA_LIMITS.summary}
                    value={form.summary}
                    onChange={(e) => setForm((prev) => ({ ...prev, summary: e.target.value }))}
                    placeholder="খুতবার মূল আলোচ্য বিষয় সংক্ষেপে..."
                    className="w-full min-h-[42px] px-3.5 py-2 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="block text-xs font-semibold text-stone-700 dark:text-stone-300">
                    আলাদা আরবি সূচনা (ঐচ্ছিক)
                  </label>
                  <button
                    type="button"
                    onClick={() =>
                      setForm((prev) => ({
                        ...prev,
                        arabicIntro: getArabicIntroForCategory(prev.category),
                      }))
                    }
                    className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 hover:underline inline-flex items-center gap-1 cursor-pointer"
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{arabicIntroLabel} বসান</span>
                  </button>
                </div>
                <textarea
                  rows={2}
                  maxLength={KHUTBA_LIMITS.arabicIntro}
                  value={form.arabicIntro}
                  onChange={(e) => setForm((prev) => ({ ...prev, arabicIntro: e.target.value }))}
                  placeholder="আলাদা না লিখে সরাসরি নিচের মূল লেখার ঘরেও আরবি সূচনা রাখতে পারবেন..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 font-arabic text-base text-right text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40 resize-y"
                />
              </div>
            </div>
          )}

          {/* Inline Editor Feedback / Undo Strip */}
          {editorNotice && (
            <div
              className={`rounded-xl px-3.5 py-2.5 border flex flex-wrap items-center justify-between gap-2 text-xs ${
                editorNotice.tone === 'error'
                  ? 'bg-red-50 dark:bg-red-950/40 border-red-200 dark:border-red-900/60 text-red-700 dark:text-red-200'
                  : 'bg-stone-50 dark:bg-[#0B1411] border-stone-200 dark:border-emerald-800/60 text-stone-700 dark:text-stone-200'
              }`}
            >
              <span className="leading-relaxed">{editorNotice.message}</span>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                {editorNotice.suggestedTitle && (
                  <button
                    type="button"
                    onClick={() => {
                      const nextTitle = editorNotice.suggestedTitle!;
                      setForm((prev) => ({
                        ...prev,
                        title: nextTitle.slice(0, KHUTBA_LIMITS.title),
                      }));
                      setEditorNotice((prev) =>
                        prev ? { ...prev, suggestedTitle: undefined } : null
                      );
                    }}
                    className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline whitespace-nowrap cursor-pointer"
                  >
                    শিরোনামও বদলান
                  </button>
                )}
                {editorNotice.undoSnapshot && (
                  <button
                    type="button"
                    onClick={() => {
                      const snap = editorNotice.undoSnapshot!;
                      setForm((prev) => ({
                        ...prev,
                        title: snap.title,
                        content: snap.content,
                        googleDocId: snap.googleDocId,
                        googleDocName: snap.googleDocName,
                      }));
                      setEditorNotice(null);
                    }}
                    className="font-semibold text-stone-900 dark:text-white hover:underline whitespace-nowrap cursor-pointer"
                  >
                    {editorNotice.undoLabel || 'পূর্বাবস্থায় ফিরুন'}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setEditorNotice(null)}
                  aria-label="বার্তা বন্ধ করুন"
                  className="text-stone-400 hover:text-stone-700 dark:hover:text-stone-200 cursor-pointer"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          )}

          {/* Single Unified Writing Field + Focused Toolbar */}
          <div className="space-y-2.5">
            <div className="sm:sticky sm:top-0 z-10 flex flex-wrap items-center gap-1.5 p-1.5 rounded-xl bg-stone-100/95 dark:bg-[#0B1411]/95 backdrop-blur-xs border border-stone-200 dark:border-emerald-900/50">
              <button
                type="button"
                onClick={() => void handleSmartPasteClick()}
                title="হাদিস বিডি বা কুরআন অ্যাপ থেকে কপি করা লেখা সরাসরি এই ঘরেই সাজিয়ে পেস্ট করুন"
                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-[#064A12] hover:bg-emerald-800 dark:bg-emerald-700 dark:hover:bg-emerald-600 text-xs font-semibold text-white inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ClipboardPaste className="w-3.5 h-3.5" />
                <span>স্মার্ট পেস্ট</span>
              </button>

              <button
                type="button"
                onClick={handleToggleLookup}
                aria-pressed={showLookup}
                title="অনলাইন উন্মুক্ত উৎস থেকে কুরআনের আয়াত ও হাদীস খুঁজে সরাসরি এখানে যোগ করুন"
                className={`min-h-[38px] px-2.5 py-1 rounded-lg border text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                  showLookup
                    ? 'bg-emerald-800 text-white border-emerald-800 dark:bg-emerald-700 dark:border-emerald-700'
                    : 'bg-white dark:bg-[#14231D] border-stone-200 dark:border-emerald-800/60 text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-emerald-900/50'
                }`}
              >
                <Search className="w-3.5 h-3.5" />
                <span>অনলাইন খুঁজুন</span>
              </button>

              <button
                type="button"
                onClick={handleInsertOutline}
                title="৫ অংশের রেডিমেড বিষয়ভিত্তিক খুতবার কাঠামো যোগ করুন"
                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#14231D] border border-stone-200 dark:border-emerald-800/60 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-emerald-900/50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <LayoutTemplate className="w-3.5 h-3.5" />
                <span>কাঠামো</span>
              </button>

              <button
                type="button"
                onClick={handleInsertArabicIntro}
                title={`${arabicIntroLabel} লেখার শুরুতে বসান`}
                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#14231D] border border-stone-200 dark:border-emerald-800/60 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-emerald-900/50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>আরবি সূচনা</span>
              </button>

              <button
                type="button"
                onClick={() => insertSnippet('## ', '\n', 'নতুন শিরোনাম')}
                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#14231D] border border-stone-200 dark:border-emerald-800/60 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-emerald-900/50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Heading2 className="w-3.5 h-3.5" />
                <span>শিরোনাম</span>
              </button>

              <button
                type="button"
                onClick={() => handleWrapCitation('quran')}
                title="নির্বাচিত লেখা কুরআন আয়াত হিসেবে চিহ্নিত করুন, অথবা সরাসরি আয়াত বসান"
                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#14231D] border border-stone-200 dark:border-emerald-800/60 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-emerald-900/50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <BookMarked className="w-3.5 h-3.5" />
                <span>কুরআন</span>
              </button>

              <button
                type="button"
                onClick={() => handleWrapCitation('hadith')}
                title="নির্বাচিত লেখা হাদীস হিসেবে চিহ্নিত করুন, অথবা সরাসরি হাদীস বসান"
                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#14231D] border border-stone-200 dark:border-emerald-800/60 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-emerald-900/50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <ScrollText className="w-3.5 h-3.5" />
                <span>হাদীস</span>
              </button>

              <button
                type="button"
                onClick={() => insertSnippet('**', '**', 'গুরুত্বপূর্ণ অংশ')}
                className="min-h-[38px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#14231D] border border-stone-200 dark:border-emerald-800/60 text-xs font-semibold text-stone-800 dark:text-stone-100 hover:bg-stone-50 dark:hover:bg-emerald-900/50 inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Bold className="w-3.5 h-3.5" />
                <span>বোল্ড</span>
              </button>
            </div>

            {/* Online Public Quran & Hadith Lookup (inserts straight into the single field) */}
            {showLookup && (
              <ScriptureLookupPanel
                initialTab="hadith"
                onInsertBlock={handleInsertBlock}
                onClose={() => setShowLookup(false)}
              />
            )}

            {/* Optional One-Tap Format Suggestion After Native Paste */}
            {pendingSmartFormat && (
              <div className="rounded-xl bg-emerald-50/80 dark:bg-emerald-950/50 border border-emerald-300/80 dark:border-emerald-800/70 px-3.5 py-2 flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-emerald-950 dark:text-emerald-100 font-medium">
                  পেস্ট করা{' '}
                  {pendingSmartFormat.kind === 'quran' ? 'আয়াতটি' : 'হাদীসটি'} (আরবি, অনুবাদ ও রেফারেন্স) সুন্দরভাবে সাজাবেন?
                </span>
                <div className="inline-flex items-center gap-1.5 shrink-0">
                  <button
                    type="button"
                    onClick={handleApplyPendingSmartFormat}
                    className="min-h-[34px] px-3 rounded-lg bg-emerald-800 hover:bg-emerald-700 text-white font-semibold whitespace-nowrap cursor-pointer"
                  >
                    সাজিয়ে দিন
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingSmartFormat(null)}
                    className="min-h-[34px] px-2.5 rounded-lg text-emerald-900 dark:text-emerald-200 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 font-medium whitespace-nowrap cursor-pointer"
                  >
                    এভাবেই থাক
                  </button>
                </div>
              </div>
            )}

            <textarea
              ref={contentRef}
              aria-label="খুতবার সম্পূর্ণ লেখা ও রেফারেন্স"
              maxLength={KHUTBA_LIMITS.content}
              value={form.content}
              onPaste={handleTextareaPaste}
              onChange={(e) => {
                if (justPastedRef.current) {
                  justPastedRef.current = false;
                } else if (pendingSmartFormat) {
                  setPendingSmartFormat(null);
                }
                setForm((prev) => ({ ...prev, content: e.target.value }));
              }}
              placeholder="এখানে এক জায়গাতেই আপনার পুরো খুতবা, আরবি আয়াত, হাদীস ও রেফারেন্স লিখুন বা পেস্ট করুন...&#10;&#10;• কুরআন বা হাদীস অ্যাপ থেকে সরাসরি পেস্ট করলে সাজানোর বাটন দেখাবে।&#10;• উপরে Google Docs চাপলে আপনার লেখা ডকুমেন্ট সরাসরি এখানে আসবে।"
              className="w-full min-h-[420px] sm:min-h-[500px] px-4 sm:px-5 py-4 rounded-2xl bg-stone-50/70 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/50 text-[15px] sm:text-base leading-[1.9] text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 focus:bg-white dark:focus:bg-[#0E1915] focus:outline-none focus:ring-2 focus:ring-emerald-600/35 resize-y transition-colors"
            />

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400 px-0.5">
              <span>
                আরবি লাইন স্বয়ংক্রিয়ভাবে ডানদিকে বড় ফন্টে এবং সূরা/হাদীস রেফারেন্স পরিপাটিভাবে দেখাবে।
              </span>
              <span className="tabular-nums whitespace-nowrap">
                {toBanglaDigits(form.content.length)} / {toBanglaDigits(KHUTBA_LIMITS.content)}
              </span>
            </div>
          </div>

          <label className="inline-flex items-center gap-2 text-xs sm:text-sm text-stone-700 dark:text-stone-300 cursor-pointer select-none pt-1">
            <input
              type="checkbox"
              checked={form.isPinned}
              onChange={(e) => setForm((prev) => ({ ...prev, isPinned: e.target.checked }))}
              className="w-4 h-4 rounded border-stone-300 text-emerald-700 focus:ring-emerald-600"
            />
            <span>খুতবাটি হোম পেজ ও তালিকার উপরে পিন করে রাখুন</span>
          </label>
        </div>
      ) : (
        /* Live Preview Tab — Unified Black & White matching KhutbaReader */
        <div className="p-5 sm:p-8 space-y-5 bg-white dark:bg-[#111111] text-black dark:text-neutral-100">
          <div className="space-y-1.5 border-b border-neutral-300 dark:border-neutral-700 pb-3">
            <h3 className="font-display text-2xl font-bold text-black dark:text-white leading-snug">
              {form.title || 'শিরোনামহীন খুতবা'}
            </h3>
            {form.summary.trim() && (
              <p className="text-sm text-neutral-700 dark:text-neutral-300 leading-relaxed">
                {form.summary}
              </p>
            )}
          </div>
          {form.arabicIntro.trim() && (
            <div className="pb-3 border-b border-neutral-200 dark:border-neutral-800">
              <p className="font-arabic text-xl text-right leading-[2.2] whitespace-pre-line text-black dark:text-white">
                {form.arabicIntro}
              </p>
            </div>
          )}
          <div className="space-y-5 text-base leading-[1.9]">
            {previewParsed.blocks.length === 0 ? (
              <p className="text-sm text-neutral-500 dark:text-neutral-400">
                এখনো কোনো লেখা যোগ করা হয়নি।
              </p>
            ) : (
              previewParsed.blocks.map((block, idx) => {
                if (block.type === 'heading') {
                  const headingClass =
                    block.level === 1
                      ? 'text-2xl'
                      : block.level === 2
                      ? 'text-xl'
                      : 'text-lg';
                  return (
                    <h4
                      key={idx}
                      className={`font-display ${headingClass} font-bold pt-2 pb-1 text-black dark:text-white border-b border-neutral-300 dark:border-neutral-700`}
                    >
                      {block.text}
                    </h4>
                  );
                }
                if (block.type === 'quran' || block.type === 'hadith') {
                  return (
                    <div key={idx} className="py-1.5 space-y-2 whitespace-pre-line">
                      <span className="block text-xs font-bold text-black dark:text-white tracking-wide">
                        {block.type === 'quran' ? 'আল-কুরআন:' : 'হাদীস শরীফ:'}
                      </span>
                      {block.text.split('\n').map((line, lIdx) => {
                        const hasArabic = isMostlyArabic(line);
                        return (
                          <p
                            key={lIdx}
                            className={
                              hasArabic
                                ? 'font-arabic text-xl text-right text-black dark:text-white leading-[2.15]'
                                : 'text-black dark:text-neutral-100 leading-[1.85]'
                            }
                          >
                            {line}
                          </p>
                        );
                      })}
                    </div>
                  );
                }
                if (block.type === 'arabic') {
                  return (
                    <p
                      key={idx}
                      className="font-arabic text-xl text-right leading-[2.2] whitespace-pre-line text-black dark:text-white"
                    >
                      {block.text}
                    </p>
                  );
                }
                return (
                  <p key={idx} className="text-black dark:text-neutral-100 leading-[1.9]">
                    {block.segments.map((s, sIdx) => {
                      if (s.type === 'quran-ref' || s.type === 'hadith-ref') {
                        return (
                          <span key={sIdx} className="font-semibold text-black dark:text-white">
                            {s.text}
                          </span>
                        );
                      }
                      if (s.type === 'arabic') {
                        return (
                          <span
                            key={sIdx}
                            className="font-arabic inline-block px-1 text-[1.15em] text-black dark:text-white"
                          >
                            {s.text}
                          </span>
                        );
                      }
                      if (s.type === 'bold') {
                        return (
                          <strong key={sIdx} className="font-bold text-black dark:text-white">
                            {s.text}
                          </strong>
                        );
                      }
                      return <React.Fragment key={sIdx}>{s.text}</React.Fragment>;
                    })}
                  </p>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Footer Save Bar */}
      <div className="px-4 sm:px-6 py-4 bg-stone-50 dark:bg-[#0C1612] border-t border-stone-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {canResetStarter && onResetStarter && (
            confirmReset ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setConfirmReset(false);
                    onResetStarter();
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  মূল সংস্করণে ফিরুন
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmReset(false)}
                  className="min-h-[38px] px-3 rounded-xl bg-stone-200 dark:bg-emerald-950 text-stone-800 dark:text-stone-200 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmReset(true)}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#111C18] border border-stone-300 dark:border-emerald-900/60 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-emerald-950 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>মূল সংস্করণে ফিরুন</span>
              </button>
            )
          )}

          {(form.content.trim().length > 0 || form.arabicIntro.trim().length > 0) && (
            confirmClearBody ? (
              <div className="inline-flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    setForm((prev) => ({ ...prev, content: '', arabicIntro: '', summary: '' }));
                    setPendingSmartFormat(null);
                    setConfirmClearBody(false);
                  }}
                  className="min-h-[38px] px-3 rounded-xl bg-stone-900 dark:bg-white text-white dark:text-stone-900 text-xs font-semibold whitespace-nowrap cursor-pointer"
                >
                  হ্যাঁ, লেখা মুছুন
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmClearBody(false)}
                  className="min-h-[38px] px-3 rounded-xl bg-stone-200 dark:bg-emerald-950 text-stone-800 dark:text-stone-200 text-xs font-medium whitespace-nowrap cursor-pointer"
                >
                  বাতিল
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmClearBody(true)}
                className="min-h-[38px] px-3 rounded-xl bg-white dark:bg-[#111C18] border border-stone-300 dark:border-emerald-900/60 text-xs font-semibold text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-emerald-950 inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Eraser className="w-3.5 h-3.5" />
                <span>লেখা খালি করুন</span>
              </button>
            )
          )}
        </div>

        <div className="flex items-center gap-3 ml-auto">
          <button
            type="button"
            onClick={handleRequestCancel}
            className="min-h-[42px] px-4 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-sm font-medium text-stone-700 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-emerald-950 whitespace-nowrap cursor-pointer"
          >
            বাতিল
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="min-h-[42px] px-5 rounded-xl bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors whitespace-nowrap cursor-pointer"
          >
            <Save className="w-4 h-4" />
            <span>
              {isSaving
                ? 'সংরক্ষণ হচ্ছে...'
                : !isAuthenticated
                ? 'ডিভাইসে সংরক্ষণ'
                : isEditing
                ? 'হালনাগাদ করুন'
                : 'খুতবা সংরক্ষণ করুন'}
            </span>
          </button>
        </div>
      </div>
    </form>
  );
};
