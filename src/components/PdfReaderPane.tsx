import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  ChevronLeft,
  ChevronRight,
  Contrast,
  Edit3,
  FileUp,
  FileWarning,
  Lock,
  Minus,
  Plus,
  Smartphone,
  X,
} from 'lucide-react';
import { PDF_LIMITS, PdfBook, PdfChapterWithRange } from '../types';
import { PDFDocumentProxy } from '../utils/pdfLoader';
import { toBanglaDigits } from '../utils/bdCalendar';
import {
  findChapterForPage,
  formatPageRangeBn,
  formatSinglePageBn,
  parsePositiveInt,
  pdfToPrintedPage,
  printedToPdfPage,
} from '../utils/pdfChapters';
import { useWakeLock } from '../hooks/useWakeLock';

export type PdfViewMode = 'scroll' | 'single';

const ZOOM_STEPS = [
  { scale: 0.75, widthClass: 'w-[75%] max-w-[615px]' },
  { scale: 0.9, widthClass: 'w-[90%] max-w-[740px]' },
  { scale: 1, widthClass: 'w-full max-w-[820px]' },
  { scale: 1.15, widthClass: 'w-[115%]' },
  { scale: 1.3, widthClass: 'w-[130%]' },
  { scale: 1.5, widthClass: 'w-[150%]' },
  { scale: 1.75, widthClass: 'w-[175%]' },
  { scale: 2, widthClass: 'w-[200%]' },
] as const;

const DEFAULT_ZOOM_INDEX = 2; // 100%
const MAX_CANVAS_PIXELS = 12_000_000;

function pickAspectClass(ratio: number): string {
  if (ratio >= 1.2) return 'aspect-[4/3]';
  if (ratio >= 0.85) return 'aspect-[1/1]';
  if (ratio >= 0.73) return 'aspect-[3/4]';
  if (ratio >= 0.65) return 'aspect-[1/1.414]';
  return 'aspect-[1/1.6]';
}

interface PdfPageCanvasProps {
  pdfDoc: PDFDocumentProxy;
  pageNumber: number;
  pageOffset: number;
  targetCssWidth: number;
  aspectClass: string;
  invertColors: boolean;
  eager: boolean;
  widthClass: string;
  onBecomeVisible?: (pageNumber: number) => void;
  registerNode?: (pageNumber: number, node: HTMLDivElement | null) => void;
}

const PdfPageCanvas: React.FC<PdfPageCanvasProps> = React.memo(
  ({
    pdfDoc,
    pageNumber,
    pageOffset,
    targetCssWidth,
    aspectClass,
    invertColors,
    eager,
    widthClass,
    onBecomeVisible,
    registerNode,
  }) => {
    const wrapperRef = useRef<HTMLDivElement | null>(null);
    const canvasRef = useRef<HTMLCanvasElement | null>(null);
    const [shouldRender, setShouldRender] = useState(eager);
    const [isRendered, setIsRendered] = useState(false);
    const [renderError, setRenderError] = useState(false);

    useEffect(() => {
      if (registerNode) {
        registerNode(pageNumber, wrapperRef.current);
        return () => registerNode(pageNumber, null);
      }
      return undefined;
    }, [pageNumber, registerNode]);

    useEffect(() => {
      if (eager) {
        setShouldRender(true);
        return undefined;
      }
      const node = wrapperRef.current;
      if (!node || typeof IntersectionObserver === 'undefined') {
        setShouldRender(true);
        return undefined;
      }

      const renderObserver = new IntersectionObserver(
        (entries) => {
          const entry = entries[0];
          if (!entry) return;
          setShouldRender(entry.isIntersecting);
        },
        { rootMargin: '900px 0px' }
      );
      renderObserver.observe(node);

      let visibilityObserver: IntersectionObserver | null = null;
      if (onBecomeVisible) {
        visibilityObserver = new IntersectionObserver(
          (entries) => {
            const entry = entries[0];
            if (entry?.isIntersecting) {
              onBecomeVisible(pageNumber);
            }
          },
          { rootMargin: '-25% 0px -55% 0px', threshold: 0.01 }
        );
        visibilityObserver.observe(node);
      }

      return () => {
        renderObserver.disconnect();
        visibilityObserver?.disconnect();
      };
    }, [eager, onBecomeVisible, pageNumber]);

    useEffect(() => {
      const canvas = canvasRef.current;
      if (!shouldRender) {
        setIsRendered(false);
        if (canvas && (canvas.width > 0 || canvas.height > 0)) {
          canvas.width = 0;
          canvas.height = 0;
        }
        return undefined;
      }

      if (!canvas) return undefined;
      let cancelled = false;
      let activeRenderTask: { cancel: () => void; promise: Promise<void> } | null = null;

      const renderPage = async () => {
        setRenderError(false);
        try {
          const page = await pdfDoc.getPage(pageNumber);
          if (cancelled) return;

          const baseViewport = page.getViewport({ scale: 1 });
          const safeWidth = Math.max(240, targetCssWidth);
          const cssScale = safeWidth / Math.max(1, baseViewport.width);
          const viewport = page.getViewport({ scale: cssScale });

          const rawDpr = typeof window !== 'undefined' ? Math.min(window.devicePixelRatio || 1, 2) : 1;
          const totalPixels = viewport.width * rawDpr * viewport.height * rawDpr;
          const safeDpr =
            totalPixels > MAX_CANVAS_PIXELS
              ? rawDpr * Math.sqrt(MAX_CANVAS_PIXELS / totalPixels)
              : rawDpr;

          const nextW = Math.max(1, Math.floor(viewport.width * safeDpr));
          const nextH = Math.max(1, Math.floor(viewport.height * safeDpr));
          canvas.width = nextW;
          canvas.height = nextH;

          const transform = safeDpr !== 1 ? [safeDpr, 0, 0, safeDpr, 0, 0] : undefined;
          activeRenderTask = page.render({
            canvas,
            viewport,
            transform,
          });
          await activeRenderTask.promise;
          if (!cancelled) {
            setIsRendered(true);
          }
        } catch (err) {
          if (cancelled) return;
          const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
          if (name === 'RenderingCancelledException') return;
          setRenderError(true);
        }
      };

      void renderPage();

      return () => {
        cancelled = true;
        if (activeRenderTask) {
          try {
            activeRenderTask.cancel();
          } catch {
            // ignore cancellation errors
          }
        }
      };
    }, [pdfDoc, pageNumber, shouldRender, targetCssWidth]);

    return (
      <figure ref={wrapperRef} className={`${widthClass} mx-auto space-y-1.5`}>
        <div
          className={`relative w-full overflow-hidden rounded-lg border border-neutral-300 dark:border-neutral-700 bg-white shadow-xs ${
            !isRendered ? aspectClass : ''
          }`}
        >
          {!isRendered && !renderError && (
            <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 dark:bg-neutral-900">
              <span className="text-xs font-medium text-neutral-500 dark:text-neutral-400 tabular-nums">
                {formatSinglePageBn(pageNumber, pageOffset)} লোড হচ্ছে...
              </span>
            </div>
          )}
          {renderError && (
            <div className="absolute inset-0 flex items-center justify-center bg-neutral-100 dark:bg-neutral-900 px-4 text-center">
              <span className="text-xs font-medium text-neutral-700 dark:text-neutral-300">
                {formatSinglePageBn(pageNumber, pageOffset)} দেখানো যায়নি।
              </span>
            </div>
          )}
          <canvas
            ref={canvasRef}
            aria-label={formatSinglePageBn(pageNumber, pageOffset)}
            className={`block w-full h-auto transition-opacity duration-150 ${
              isRendered ? 'opacity-100' : 'opacity-0'
            } ${invertColors ? 'invert-[0.92] hue-rotate-180' : ''}`}
          />
        </div>
        <figcaption className="text-center text-xs text-neutral-500 dark:text-neutral-400 tabular-nums select-none">
          {formatSinglePageBn(pageNumber, pageOffset)}
        </figcaption>
      </figure>
    );
  }
);

PdfPageCanvas.displayName = 'PdfPageCanvas';

interface PdfReaderPaneProps {
  book: PdfBook;
  pdfDoc: PDFDocumentProxy | null;
  isLoadingPdf: boolean;
  pdfError: string | null;
  isMissingLocalFile: boolean;
  hasStorageWarning: boolean;
  activeChapter: PdfChapterWithRange | null;
  prevChapter: PdfChapterWithRange | null;
  nextChapter: PdfChapterWithRange | null;
  allRanges: PdfChapterWithRange[];
  isDark: boolean;
  onBack: () => void;
  onSelectChapter: (chapterId: string) => void;
  onRelinkFile: (file: File) => void;
  onQuickAddChapterAtPage: (pdfPage: number, title: string, endPage?: number | null) => Promise<void>;
  onEditActiveChapter: (chapter: PdfChapterWithRange) => void;
}

export const PdfReaderPane: React.FC<PdfReaderPaneProps> = ({
  book,
  pdfDoc,
  isLoadingPdf,
  pdfError,
  isMissingLocalFile,
  hasStorageWarning,
  activeChapter,
  prevChapter,
  nextChapter,
  allRanges,
  isDark,
  onBack,
  onSelectChapter,
  onRelinkFile,
  onQuickAddChapterAtPage,
  onEditActiveChapter,
}) => {
  const readerTopRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const relinkInputRef = useRef<HTMLInputElement | null>(null);
  const pageNodeMapRef = useRef<Map<number, HTMLDivElement>>(new Map());
  const quickTitleInputRef = useRef<HTMLInputElement | null>(null);

  const wakeLock = useWakeLock(true);

  const isLocked = activeChapter !== null;
  const totalPages = Math.max(1, pdfDoc?.numPages || book.totalPages || 1);
  const minPage = activeChapter ? Math.min(totalPages, Math.max(1, activeChapter.startPage)) : 1;
  const maxPage = activeChapter
    ? Math.min(totalPages, Math.max(minPage, activeChapter.effectiveEndPage))
    : totalPages;

  // Scroll mode feels seamless inside a bounded chapter; single-page feels snappy when browsing a full book
  const [viewMode, setViewMode] = useState<PdfViewMode>(isLocked ? 'scroll' : 'single');
  const [currentPage, setCurrentPage] = useState<number>(minPage);
  const [jumpInput, setJumpInput] = useState<string>('');
  const [zoomIndex, setZoomIndex] = useState<number>(DEFAULT_ZOOM_INDEX);
  const [invertPdf, setInvertPdf] = useState<boolean>(isDark);
  const [frameWidth, setFrameWidth] = useState<number>(720);
  const [aspectClass, setAspectClass] = useState<string>('aspect-[1/1.414]');

  const [quickAddOpen, setQuickAddOpen] = useState(false);
  const [quickTitle, setQuickTitle] = useState('');
  const [quickEndInput, setQuickEndInput] = useState('');
  const [isAddingQuick, setIsAddingQuick] = useState(false);

  useEffect(() => {
    setInvertPdf(isDark);
  }, [isDark]);

  // Reset position and default view mode whenever the book or locked chapter changes
  const activeChapterKey = activeChapter
    ? `${activeChapter.id}:${activeChapter.startPage}:${activeChapter.effectiveEndPage}`
    : `browse:${book.id}`;

  useEffect(() => {
    setViewMode(activeChapter ? 'scroll' : 'single');
    setCurrentPage(minPage);
    setJumpInput('');
    setQuickAddOpen(false);
    setQuickTitle('');
    setQuickEndInput('');
    if (readerTopRef.current && typeof window !== 'undefined') {
      const rect = readerTopRef.current.getBoundingClientRect();
      if (rect.top < 0 || rect.top > window.innerHeight * 0.5) {
        readerTopRef.current.scrollIntoView({ behavior: 'auto', block: 'start' });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChapterKey]);

  // Measure the available stage width once and on meaningful resizes
  useEffect(() => {
    const node = stageRef.current;
    if (!node || typeof ResizeObserver === 'undefined') return undefined;

    const updateWidth = () => {
      const next = Math.max(260, Math.floor(node.clientWidth - 24));
      setFrameWidth((prev) => (Math.abs(next - prev) > 16 ? next : prev));
    };
    updateWidth();

    const observer = new ResizeObserver(updateWidth);
    observer.observe(node);
    return () => observer.disconnect();
  }, [book.id, Boolean(pdfDoc)]);

  // Detect natural page aspect ratio from the first available page of the range
  useEffect(() => {
    if (!pdfDoc) return undefined;
    let cancelled = false;
    void pdfDoc
      .getPage(minPage)
      .then((page) => {
        if (cancelled) return;
        const vp = page.getViewport({ scale: 1 });
        if (vp.width > 0 && vp.height > 0) {
          setAspectClass(pickAspectClass(vp.width / vp.height));
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [pdfDoc, minPage]);

  const clampedCurrentPage = Math.max(minPage, Math.min(maxPage, currentPage));
  const zoomDef = ZOOM_STEPS[zoomIndex] || ZOOM_STEPS[DEFAULT_ZOOM_INDEX];
  const baseStageWidth = zoomDef.scale <= 1 ? Math.min(frameWidth, 820) : frameWidth;
  const targetCssWidth = Math.round(baseStageWidth * zoomDef.scale);

  // Strictly build the page list solely inside [minPage, maxPage]
  const renderedPages = useMemo(() => {
    if (viewMode === 'single') {
      return [clampedCurrentPage];
    }
    const count = Math.max(1, maxPage - minPage + 1);
    const list: number[] = new Array(count);
    for (let i = 0; i < count; i += 1) {
      list[i] = minPage + i;
    }
    return list;
  }, [viewMode, clampedCurrentPage, minPage, maxPage]);

  const registerPageNode = useCallback((pageNum: number, node: HTMLDivElement | null) => {
    if (node) {
      pageNodeMapRef.current.set(pageNum, node);
    } else {
      pageNodeMapRef.current.delete(pageNum);
    }
  }, []);

  const handlePageVisible = useCallback(
    (pageNum: number) => {
      const clamped = Math.max(minPage, Math.min(maxPage, pageNum));
      setCurrentPage((prev) => (prev === clamped ? prev : clamped));
    },
    [minPage, maxPage]
  );

  const goToPage = useCallback(
    (target: number) => {
      const clamped = Math.max(minPage, Math.min(maxPage, Math.trunc(target)));
      setCurrentPage(clamped);
      if (viewMode === 'scroll') {
        const el = pageNodeMapRef.current.get(clamped);
        if (el) {
          el.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
      }
    },
    [minPage, maxPage, viewMode]
  );

  // Keyboard arrow navigation strictly clamped to [minPage, maxPage] in single-page mode
  useEffect(() => {
    if (!pdfDoc || viewMode !== 'single') return undefined;
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }
      if (e.key === 'ArrowRight') {
        e.preventDefault();
        goToPage(clampedCurrentPage + 1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        goToPage(clampedCurrentPage - 1);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pdfDoc, viewMode, clampedCurrentPage, goToPage]);

  const handleJumpSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = parsePositiveInt(jumpInput);
    if (parsed === null) {
      setJumpInput('');
      return;
    }
    const pdfPage = printedToPdfPage(parsed, book.pageOffset, totalPages);
    goToPage(pdfPage);
    setJumpInput('');
  };

  const handleQuickAddSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleanTitle = quickTitle.trim().slice(0, PDF_LIMITS.chapterTitle);
    if (!cleanTitle || isAddingQuick) return;

    let endPdf: number | null = null;
    if (quickEndInput.trim()) {
      const parsedEnd = parsePositiveInt(quickEndInput);
      if (parsedEnd !== null) {
        const candidate = printedToPdfPage(parsedEnd, book.pageOffset, totalPages);
        if (candidate >= clampedCurrentPage) {
          endPdf = candidate;
        }
      }
    }

    setIsAddingQuick(true);
    try {
      await onQuickAddChapterAtPage(clampedCurrentPage, cleanTitle, endPdf);
      setQuickTitle('');
      setQuickEndInput('');
      setQuickAddOpen(false);
    } finally {
      setIsAddingQuick(false);
    }
  };

  const currentBrowseChapter = useMemo(() => {
    if (isLocked) return null;
    return findChapterForPage(allRanges, clampedCurrentPage);
  }, [isLocked, allRanges, clampedCurrentPage]);

  const displayCurrentNum =
    book.pageOffset !== 0 && pdfToPrintedPage(clampedCurrentPage, book.pageOffset) >= 1
      ? pdfToPrintedPage(clampedCurrentPage, book.pageOffset)
      : clampedCurrentPage;

  const canGoPrev = clampedCurrentPage > minPage;
  const canGoNext = clampedCurrentPage < maxPage;

  return (
    <article
      ref={readerTopRef}
      aria-label={activeChapter ? activeChapter.title : book.name}
      className="rounded-3xl bg-white dark:bg-[#111111] border border-neutral-300 dark:border-neutral-800 shadow-sm overflow-hidden"
    >
      {/* Hidden input for re-linking missing local PDF binary */}
      <input
        ref={relinkInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) onRelinkFile(file);
        }}
      />

      {/* Compact Sticky Reader Toolbar */}
      <div className="sticky top-0 z-20 bg-white/95 dark:bg-[#111111]/95 backdrop-blur-md border-b border-neutral-200 dark:border-neutral-800 px-3 sm:px-5 py-2 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={onBack}
            className="lg:hidden min-h-[38px] px-2.5 rounded-xl bg-neutral-100 dark:bg-neutral-900 text-black dark:text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>তালিকা</span>
          </button>

          {/* Clamped Prev / Page / Next Controls */}
          {pdfDoc && (
            <div className="inline-flex items-center bg-neutral-100 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl p-0.5">
              <button
                type="button"
                onClick={() => goToPage(clampedCurrentPage - 1)}
                disabled={!canGoPrev}
                aria-label="পূর্বের পৃষ্ঠা"
                className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-black dark:text-white hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-35 transition-colors cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>

              {isLocked ? (
                <span
                  title="এই শিরোনামের পূর্ব ও পরবর্তী শিরোনামের পৃষ্ঠায় সীমাবদ্ধ"
                  className="px-2 text-xs font-semibold tabular-nums text-black dark:text-white inline-flex items-center gap-1 whitespace-nowrap select-none"
                >
                  <Lock className="w-3 h-3 text-neutral-600 dark:text-neutral-300" />
                  <span>
                    {toBanglaDigits(clampedCurrentPage - minPage + 1)} /{' '}
                    {toBanglaDigits(maxPage - minPage + 1)}
                  </span>
                </span>
              ) : (
                <form onSubmit={handleJumpSubmit} className="inline-flex items-center px-1 gap-1">
                  <input
                    type="text"
                    inputMode="numeric"
                    value={jumpInput}
                    onChange={(e) => setJumpInput(e.target.value)}
                    placeholder={toBanglaDigits(displayCurrentNum)}
                    aria-label="পৃষ্ঠা নম্বরে যান"
                    className="w-11 h-[30px] rounded-md bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-center text-xs font-semibold tabular-nums text-black dark:text-white placeholder:text-black dark:placeholder:text-white focus:outline-none focus:ring-1 focus:ring-black dark:focus:ring-white"
                  />
                  <span className="text-xs text-neutral-600 dark:text-neutral-300 tabular-nums whitespace-nowrap pr-1">
                    / {toBanglaDigits(totalPages)}
                  </span>
                </form>
              )}

              <button
                type="button"
                onClick={() => goToPage(clampedCurrentPage + 1)}
                disabled={!canGoNext}
                aria-label="পরের পৃষ্ঠা"
                className="min-w-[34px] min-h-[34px] rounded-lg flex items-center justify-center text-black dark:text-white hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-35 transition-colors cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* Reading Mode Segmented Switch (Scroll vs Single Page) */}
          {pdfDoc && maxPage > minPage && (
            <div
              role="group"
              aria-label="পড়ার ধরন"
              className="hidden sm:inline-flex items-center bg-neutral-100 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl p-0.5"
            >
              <button
                type="button"
                onClick={() => setViewMode('scroll')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'scroll'
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white'
                }`}
              >
                স্ক্রল
              </button>
              <button
                type="button"
                onClick={() => setViewMode('single')}
                className={`min-h-[32px] px-2.5 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                  viewMode === 'single'
                    ? 'bg-black text-white dark:bg-white dark:text-black'
                    : 'text-neutral-700 dark:text-neutral-300 hover:text-black dark:hover:text-white'
                }`}
              >
                ১ পৃষ্ঠা
              </button>
            </div>
          )}
        </div>

        {/* Right Toolbar Controls: Zoom, Invert, Wake Lock, Quick Bookmark */}
        <div className="flex items-center gap-1.5">
          {pdfDoc && (
            <>
              <div
                aria-label="জুম নিয়ন্ত্রণ"
                className="inline-flex items-center bg-neutral-100 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 rounded-xl p-0.5"
              >
                <button
                  type="button"
                  onClick={() => setZoomIndex((i) => Math.max(0, i - 1))}
                  disabled={zoomIndex <= 0}
                  aria-label="ছোট করুন"
                  className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-black dark:text-white hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-35 cursor-pointer"
                >
                  <Minus className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => setZoomIndex(DEFAULT_ZOOM_INDEX)}
                  title="স্বাভাবিক মাপে ফিরুন"
                  className="px-1.5 text-xs font-semibold tabular-nums text-black dark:text-white whitespace-nowrap cursor-pointer"
                >
                  {toBanglaDigits(Math.round(zoomDef.scale * 100))}%
                </button>
                <button
                  type="button"
                  onClick={() => setZoomIndex((i) => Math.min(ZOOM_STEPS.length - 1, i + 1))}
                  disabled={zoomIndex >= ZOOM_STEPS.length - 1}
                  aria-label="বড় করুন"
                  className="min-w-[32px] min-h-[32px] rounded-lg flex items-center justify-center text-black dark:text-white hover:bg-white dark:hover:bg-neutral-800 disabled:opacity-35 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => setInvertPdf((prev) => !prev)}
                aria-pressed={invertPdf}
                aria-label={invertPdf ? 'সাদা পৃষ্ঠা দেখুন' : 'ডার্ক পৃষ্ঠা দেখুন'}
                title={invertPdf ? 'স্বাভাবিক সাদা পৃষ্ঠা' : 'চোখের আরামের জন্য ডার্ক পৃষ্ঠা'}
                className={`min-w-[36px] min-h-[36px] px-2 rounded-xl border inline-flex items-center justify-center transition-colors cursor-pointer ${
                  invertPdf
                    ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                    : 'bg-neutral-100 dark:bg-neutral-900 text-black dark:text-white border-neutral-300 dark:border-neutral-700'
                }`}
              >
                <Contrast className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={wakeLock.toggleLock}
                title={wakeLock.errorMessage || 'পড়ার সময় স্ক্রিন বন্ধ হওয়া থেকে বিরত রাখুন'}
                aria-label={wakeLock.isActive ? 'ডিসপ্লে অন চালু' : 'ডিসপ্লে অন করুন'}
                className={`min-h-[36px] px-2.5 rounded-xl text-xs font-semibold inline-flex items-center gap-1 border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  wakeLock.isActive
                    ? 'bg-black text-white border-black dark:bg-white dark:text-black dark:border-white'
                    : 'bg-neutral-100 dark:bg-neutral-900 text-neutral-800 dark:text-neutral-200 border-neutral-300 dark:border-neutral-700'
                }`}
              >
                <Smartphone className="w-3.5 h-3.5" />
                <span className="hidden md:inline">
                  {wakeLock.isActive ? 'ডিসপ্লে অন' : 'ডিসপ্লে'}
                </span>
              </button>

              {!isLocked && (
                <button
                  type="button"
                  onClick={() => {
                    setQuickAddOpen((prev) => !prev);
                    window.setTimeout(() => quickTitleInputRef.current?.focus(), 50);
                  }}
                  className="min-h-[36px] px-2.5 sm:px-3 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>এই পৃষ্ঠায় শিরোনাম</span>
                </button>
              )}
            </>
          )}
        </div>
      </div>

      {/* Inline Quick-Add Chapter Bar (when browsing full PDF) */}
      {pdfDoc && !isLocked && quickAddOpen && (
        <form
          onSubmit={handleQuickAddSubmit}
          className="px-4 sm:px-6 py-3 bg-neutral-100 dark:bg-neutral-900 border-b border-neutral-300 dark:border-neutral-800 flex flex-wrap items-center gap-2"
        >
          <span className="text-xs font-semibold text-black dark:text-white whitespace-nowrap tabular-nums">
            {formatSinglePageBn(clampedCurrentPage, book.pageOffset)}:
          </span>
          <input
            ref={quickTitleInputRef}
            type="text"
            value={quickTitle}
            onChange={(e) => setQuickTitle(e.target.value)}
            maxLength={PDF_LIMITS.chapterTitle}
            placeholder="শিরোনাম লিখুন (যেমন: তাকওয়ার গুরুত্ব)"
            className="flex-1 min-w-[180px] min-h-[38px] px-3 rounded-lg bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-sm text-black dark:text-white focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
          />
          <input
            type="text"
            inputMode="numeric"
            value={quickEndInput}
            onChange={(e) => setQuickEndInput(e.target.value)}
            placeholder="শেষ পৃ. (ঐচ্ছিক)"
            className="w-28 min-h-[38px] px-2.5 rounded-lg bg-white dark:bg-neutral-950 border border-neutral-300 dark:border-neutral-700 text-xs text-black dark:text-white tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
          />
          <button
            type="submit"
            disabled={!quickTitle.trim() || isAddingQuick}
            className="min-h-[38px] px-3.5 rounded-lg bg-[#064A12] hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
          >
            {isAddingQuick ? 'যোগ হচ্ছে...' : 'যোগ করুন'}
          </button>
          <button
            type="button"
            onClick={() => setQuickAddOpen(false)}
            aria-label="বন্ধ করুন"
            className="min-w-[36px] min-h-[36px] rounded-lg hover:bg-neutral-200 dark:hover:bg-neutral-800 flex items-center justify-center text-neutral-700 dark:text-neutral-300 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </form>
      )}

      {/* Optional Storage Quota Notice */}
      {hasStorageWarning && (
        <div className="px-4 sm:px-6 py-2 bg-neutral-100 dark:bg-neutral-900 border-b border-neutral-200 dark:border-neutral-800 text-xs text-neutral-700 dark:text-neutral-300">
          ডিভাইসের ব্রাউজার স্টোরেজ সীমাবদ্ধ হওয়ায় এই পিডিএফটি শুধু এই সেশনের জন্য খোলা আছে; শিরোনামগুলো সংরক্ষিত থাকবে এবং পরেরবার ফাইলটি পুনরায় নির্বাচন করলেই চলবে।
        </div>
      )}

      {/* Locked Chapter Editorial Header OR Full Browse Caption */}
      {pdfDoc && activeChapter && (
        <header className="px-4 sm:px-6 py-4 border-b border-neutral-200 dark:border-neutral-800 flex items-start justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-neutral-600 dark:text-neutral-300 tabular-nums">
              <span className="inline-flex items-center gap-1 font-semibold text-black dark:text-white">
                <Lock className="w-3 h-3" />
                <span>সীমাবদ্ধ: {formatPageRangeBn(minPage, maxPage, book.pageOffset)}</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>মোট {toBanglaDigits(activeChapter.pageCount)} পৃষ্ঠা</span>
              <span aria-hidden="true">·</span>
              <span className="truncate max-w-[220px]">{book.name}</span>
            </div>
            <h1 className="font-display text-lg sm:text-2xl font-bold text-black dark:text-white leading-snug text-balance">
              {activeChapter.title}
            </h1>
          </div>
          <div className="flex items-center gap-1.5 shrink-0">
            {maxPage > minPage && (
              <button
                type="button"
                onClick={() => setViewMode((m) => (m === 'scroll' ? 'single' : 'scroll'))}
                className="sm:hidden min-h-[36px] px-2.5 rounded-lg bg-neutral-100 dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-black dark:text-white whitespace-nowrap cursor-pointer"
              >
                {viewMode === 'scroll' ? '১ পৃষ্ঠা' : 'স্ক্রল'}
              </button>
            )}
            <button
              type="button"
              onClick={() => onEditActiveChapter(activeChapter)}
              className="min-h-[36px] px-2.5 sm:px-3 rounded-xl bg-neutral-100 hover:bg-neutral-200 dark:bg-neutral-900 dark:hover:bg-neutral-800 border border-neutral-300 dark:border-neutral-700 text-xs font-semibold text-black dark:text-white inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
            >
              <Edit3 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">পৃষ্ঠা সম্পাদনা</span>
            </button>
          </div>
        </header>
      )}

      {pdfDoc && !activeChapter && (
        <div className="px-4 sm:px-6 py-2.5 border-b border-neutral-200 dark:border-neutral-800 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600 dark:text-neutral-300">
          <span className="truncate">
            <strong className="font-semibold text-black dark:text-white">পুরো পিডিএফ:</strong>{' '}
            {book.name} · {formatSinglePageBn(clampedCurrentPage, book.pageOffset)}
          </span>
          {currentBrowseChapter ? (
            <button
              type="button"
              onClick={() => onSelectChapter(currentBrowseChapter.id)}
              className="font-semibold text-emerald-800 dark:text-emerald-300 underline underline-offset-2 whitespace-nowrap cursor-pointer"
            >
              “{currentBrowseChapter.title}” সীমাবদ্ধ করে খুলুন
            </button>
          ) : (
            <span className="text-neutral-500 dark:text-neutral-400">
              পৃষ্ঠা দেখে উপরে “এই পৃষ্ঠায় শিরোনাম” চাপুন
            </span>
          )}
        </div>
      )}

      {/* Main Reader Stage */}
      <div
        ref={stageRef}
        className="bg-neutral-100 dark:bg-[#0A0A0A] px-3 sm:px-5 py-5 sm:py-6 overflow-x-auto min-h-[55vh]"
      >
        {isLoadingPdf ? (
          <div className="max-w-[820px] mx-auto space-y-4">
            <div className="w-full aspect-[1/1.414] rounded-lg bg-white dark:bg-neutral-900 border border-neutral-200 dark:border-neutral-800 flex flex-col items-center justify-center gap-2 animate-pulse">
              <BookOpen className="w-7 h-7 text-neutral-400" />
              <span className="text-sm font-medium text-neutral-600 dark:text-neutral-300">
                পিডিএফ প্রস্তুত হচ্ছে...
              </span>
            </div>
          </div>
        ) : isMissingLocalFile ? (
          <div className="max-w-md mx-auto my-12 rounded-2xl bg-white dark:bg-[#141414] border border-neutral-300 dark:border-neutral-700 p-6 sm:p-8 text-center space-y-4">
            <FileUp className="w-8 h-8 text-emerald-800 dark:text-emerald-300 mx-auto" />
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-black dark:text-white">
                এই ডিভাইসে পিডিএফ ফাইলটি যুক্ত করুন
              </h2>
              <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                আপনার সংরক্ষিত সব শিরোনাম অক্ষত আছে। মূল পিডিএফ ফাইলটি (
                <span className="font-semibold text-black dark:text-white">{book.fileName}</span>)
                নিরাপত্তার জন্য সার্ভারে আপলোড হয় না — আপনার ডিভাইস থেকে একবার নির্বাচন করলেই পড়তে পারবেন।
              </p>
            </div>
            <button
              type="button"
              onClick={() => relinkInputRef.current?.click()}
              className="min-h-[44px] px-5 rounded-xl bg-[#064A12] hover:bg-emerald-800 text-white text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileUp className="w-4 h-4" />
              <span>পিডিএফ ফাইল নির্বাচন করুন</span>
            </button>
          </div>
        ) : pdfError ? (
          <div className="max-w-md mx-auto my-12 rounded-2xl bg-white dark:bg-[#141414] border border-neutral-300 dark:border-neutral-700 p-6 sm:p-8 text-center space-y-4">
            <FileWarning className="w-8 h-8 text-neutral-700 dark:text-neutral-300 mx-auto" />
            <div className="space-y-1.5">
              <h2 className="font-display text-lg font-bold text-black dark:text-white">
                পিডিএফ খোলা যায়নি
              </h2>
              <p className="text-xs sm:text-sm text-neutral-600 dark:text-neutral-300 leading-relaxed">
                {pdfError}
              </p>
            </div>
            <button
              type="button"
              onClick={() => relinkInputRef.current?.click()}
              className="min-h-[44px] px-4 rounded-xl bg-black hover:bg-neutral-800 dark:bg-white dark:hover:bg-neutral-200 text-white dark:text-black text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
            >
              <FileUp className="w-4 h-4" />
              <span>পুনরায় ফাইল নির্বাচন করুন</span>
            </button>
          </div>
        ) : pdfDoc ? (
          <div className="space-y-5">
            {isLocked && minPage > 1 && viewMode === 'scroll' && (
              <p className="text-center text-xs text-neutral-500 dark:text-neutral-400">
                শুরু — {formatSinglePageBn(minPage, book.pageOffset)} (আগের শিরোনামের পৃষ্ঠা সীমাবদ্ধ)
              </p>
            )}

            {renderedPages.map((pageNum) => (
              <PdfPageCanvas
                key={`${book.id}-${pageNum}`}
                pdfDoc={pdfDoc}
                pageNumber={pageNum}
                pageOffset={book.pageOffset}
                targetCssWidth={targetCssWidth}
                aspectClass={aspectClass}
                invertColors={invertPdf}
                eager={viewMode === 'single'}
                widthClass={zoomDef.widthClass}
                onBecomeVisible={viewMode === 'scroll' ? handlePageVisible : undefined}
                registerNode={viewMode === 'scroll' ? registerPageNode : undefined}
              />
            ))}

            {/* Single-page bottom stepper */}
            {viewMode === 'single' && maxPage > minPage && (
              <div className="max-w-[820px] mx-auto pt-2 flex items-center justify-between gap-3">
                <button
                  type="button"
                  onClick={() => goToPage(clampedCurrentPage - 1)}
                  disabled={!canGoPrev}
                  className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-black dark:text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <ChevronLeft className="w-4 h-4" />
                  <span>পূর্বের পৃষ্ঠা</span>
                </button>
                <span className="text-xs text-neutral-600 dark:text-neutral-300 tabular-nums">
                  {formatSinglePageBn(clampedCurrentPage, book.pageOffset)}
                </span>
                <button
                  type="button"
                  onClick={() => goToPage(clampedCurrentPage + 1)}
                  disabled={!canGoNext}
                  className="min-h-[44px] px-4 rounded-xl bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 text-black dark:text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                >
                  <span>পরের পৃষ্ঠা</span>
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Locked chapter end boundary & adjacent chapter switcher */}
            {isLocked && activeChapter && (
              <footer className="max-w-[820px] mx-auto pt-5 mt-4 border-t border-neutral-300 dark:border-neutral-800 space-y-3">
                <p className="text-center text-xs text-neutral-600 dark:text-neutral-300">
                  “{activeChapter.title}”-এর শেষ সীমা ({formatSinglePageBn(maxPage, book.pageOffset)})
                  {nextChapter ? ' — পরের শিরোনামের পৃষ্ঠায় যেতে নিচে চাপুন' : ''}
                </p>
                {(prevChapter || nextChapter) && (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                    {prevChapter ? (
                      <button
                        type="button"
                        onClick={() => onSelectChapter(prevChapter.id)}
                        className="min-h-[52px] px-4 py-2.5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 hover:border-black dark:hover:border-white text-left flex items-center gap-2.5 transition-colors cursor-pointer"
                      >
                        <ArrowLeft className="w-4 h-4 text-neutral-700 dark:text-neutral-300 shrink-0" />
                        <span className="min-w-0">
                          <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
                            পূর্ববর্তী শিরোনাম
                          </span>
                          <span className="block text-xs sm:text-sm font-bold text-black dark:text-white truncate">
                            {prevChapter.title}
                          </span>
                        </span>
                      </button>
                    ) : (
                      <div className="hidden sm:block" />
                    )}

                    {nextChapter && (
                      <button
                        type="button"
                        onClick={() => onSelectChapter(nextChapter.id)}
                        className="min-h-[52px] px-4 py-2.5 rounded-2xl bg-white dark:bg-neutral-900 border border-neutral-300 dark:border-neutral-700 hover:border-black dark:hover:border-white text-right flex items-center justify-end gap-2.5 transition-colors cursor-pointer"
                      >
                        <span className="min-w-0">
                          <span className="block text-[11px] text-neutral-500 dark:text-neutral-400">
                            পরবর্তী শিরোনাম
                          </span>
                          <span className="block text-xs sm:text-sm font-bold text-black dark:text-white truncate">
                            {nextChapter.title}
                          </span>
                        </span>
                        <ArrowRight className="w-4 h-4 text-neutral-700 dark:text-neutral-300 shrink-0" />
                      </button>
                    )}
                  </div>
                )}
              </footer>
            )}
          </div>
        ) : null}
      </div>
    </article>
  );
};
