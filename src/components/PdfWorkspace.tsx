import React, { useEffect, useMemo, useRef, useState } from 'react';
import { User } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  BookOpen,
  ChevronDown,
  ChevronRight,
  ChevronUp,
  CloudUpload,
  Edit3,
  FilePlus2,
  FileText,
  FileUp,
  ListPlus,
  Lock,
  Plus,
  Search,
  Settings2,
  Trash2,
  X,
} from 'lucide-react';
import {
  OperationType,
  awaitWriteWithOfflineFallback,
  buildFirestoreErrorInfo,
  db,
  isFirestoreOfflineError,
  isFirestorePermissionError,
} from '../firebase';
import { PDF_LIMITS, PdfBook, PdfChapter, PdfChapterWithRange } from '../types';
import { toBanglaDigits } from '../utils/bdCalendar';
import {
  clampOffset,
  clampPage,
  computeChapterRanges,
  createValidId,
  formatFileSizeBn,
  formatPageRangeBn,
  fromBanglaDigits,
  loadLocalPdfBooks,
  parseBulkChapterLines,
  parsePositiveInt,
  pdfToPrintedPage,
  persistLocalPdfBooks,
  printedToPdfPage,
  stripPdfExtension,
} from '../utils/pdfChapters';
import {
  deletePdfBlob,
  listStoredPdfIds,
  loadPdfBlob,
  savePdfBlob,
} from '../utils/pdfStorage';
import {
  PDFDocumentProxy,
  PdfDocumentHandle,
  inspectPdfPageCount,
  openPdfDocument,
} from '../utils/pdfLoader';
import { Icon3D } from './Icon3D';
import { PdfReaderPane } from './PdfReaderPane';

interface PdfWorkspaceProps {
  user: User | null;
  authReady: boolean;
  isDark: boolean;
  mobileShowReader: boolean;
  onChangeMobileShowReader: (show: boolean) => void;
  onNotify: (msg: string) => void;
  onBookCountChange: (count: number) => void;
  onFatalFirestoreError: (error: Error) => void;
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number' && Number.isFinite(val)) return val;
  return Date.now();
}

function formatPdfError(err: unknown): string {
  const name = err && typeof err === 'object' && 'name' in err ? String((err as { name?: unknown }).name) : '';
  const msg = err instanceof Error ? err.message : String(err ?? '');
  if (name === 'PasswordException' || /password/i.test(msg)) {
    return 'এই পিডিএফটি পাসওয়ার্ড দিয়ে সুরক্ষিত। পাসওয়ার্ড ছাড়া ফাইল নির্বাচন করুন।';
  }
  if (name === 'InvalidPDFException' || /invalid pdf/i.test(msg)) {
    return 'নির্বাচিত ফাইলটি বৈধ পিডিএফ নয় অথবা ক্ষতিগ্রস্ত হয়েছে।';
  }
  return 'পিডিএফ ফাইলটি পড়া যায়নি। অনুগ্রহ করে অন্য ফাইল নির্বাচন করে চেষ্টা করুন।';
}

function isPdfFile(file: File): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name);
}

export const PdfWorkspace: React.FC<PdfWorkspaceProps> = ({
  user,
  authReady,
  isDark,
  mobileShowReader,
  onChangeMobileShowReader,
  onNotify,
  onBookCountChange,
  onFatalFirestoreError,
}) => {
  const uid = user?.uid;
  const addFileInputRef = useRef<HTMLInputElement | null>(null);
  const relinkSettingsInputRef = useRef<HTMLInputElement | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);

  const [localBooks, setLocalBooks] = useState<PdfBook[]>(() => loadLocalPdfBooks());
  const [cloudBooks, setCloudBooks] = useState<Omit<PdfBook, 'chapters'>[]>([]);
  const [cloudChapters, setCloudChapters] = useState<PdfChapter[]>([]);
  const [storedBlobIds, setStoredBlobIds] = useState<Set<string>>(() => new Set());

  const [selectedBookId, setSelectedBookId] = useState<string | null>(null);
  const [selectedChapterId, setSelectedChapterId] = useState<string | null>(null);
  const [isBrowseMode, setIsBrowseMode] = useState(false);

  const [pdfDoc, setPdfDoc] = useState<PDFDocumentProxy | null>(null);
  const pdfHandleRef = useRef<PdfDocumentHandle | null>(null);
  const [isLoadingPdf, setIsLoadingPdf] = useState(false);
  const [pdfError, setPdfError] = useState<string | null>(null);
  const [isMissingLocalFile, setIsMissingLocalFile] = useState(false);
  const [hasStorageWarning, setHasStorageWarning] = useState(false);
  const [blobReloadNonce, setBlobReloadNonce] = useState(0);

  const [isImportingFile, setIsImportingFile] = useState(false);
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);

  // Add / Edit chapter form state
  const [editingChapterId, setEditingChapterId] = useState<string | null>(null);
  const [chapterTitleInput, setChapterTitleInput] = useState('');
  const [startPageInput, setStartPageInput] = useState('');
  const [endPageInput, setEndPageInput] = useState('');
  const [showEndField, setShowEndField] = useState(false);
  const [isSavingChapter, setIsSavingChapter] = useState(false);

  // Bulk add state
  const [bulkOpen, setBulkOpen] = useState(false);
  const [bulkText, setBulkText] = useState('');
  const [isSavingBulk, setIsSavingBulk] = useState(false);

  // Book settings & search state
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [bookListOpen, setBookListOpen] = useState(false);
  const [bookNameDraft, setBookNameDraft] = useState('');
  const [firstPrintedPageDraft, setFirstPrintedPageDraft] = useState('');
  const [confirmDeleteBook, setConfirmDeleteBook] = useState(false);
  const [confirmDeleteChapterId, setConfirmDeleteChapterId] = useState<string | null>(null);
  const [chapterSearch, setChapterSearch] = useState('');

  // Load IDs of PDF blobs currently stored on this device
  useEffect(() => {
    let active = true;
    void listStoredPdfIds().then((ids) => {
      if (active) setStoredBlobIds(ids);
    });
    return () => {
      active = false;
    };
  }, [blobReloadNonce]);

  // Subscribe to signed-in user's cloud PDF book metadata (no PDF binaries)
  useEffect(() => {
    if (!authReady || !uid) {
      setCloudBooks([]);
      setCloudChapters([]);
      return undefined;
    }

    const q = query(
      collection(db, 'pdfBooks'),
      where('ownerId', '==', uid),
      limit(PDF_LIMITS.maxBooks)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const loaded: Omit<PdfBook, 'chapters'>[] = snap.docs
          .map((d) => {
            const data = d.data();
            const totalPages = clampPage(Number(data.totalPages) || 1, PDF_LIMITS.maxPages);
            const fileName = String(data.fileName ?? 'document.pdf').slice(0, PDF_LIMITS.fileName);
            const name = String(data.name ?? stripPdfExtension(fileName)).slice(
              0,
              PDF_LIMITS.bookName
            );
            return {
              id: d.id,
              ownerId: String(data.ownerId ?? uid),
              name,
              fileName,
              fileSize: Math.max(0, Math.trunc(Number(data.fileSize) || 0)),
              totalPages,
              pageOffset: clampOffset(Number(data.pageOffset) || 0),
              createdAtMs: timestampToMs(data.createdAt),
              updatedAtMs: timestampToMs(data.updatedAt),
              isLocalOnly: false,
            };
          })
          .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
        setCloudBooks(loaded);
      },
      (error) => {
        if (isFirestoreOfflineError(error)) return;
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, 'pdfBooks');
        console.error('Firestore Error:', JSON.stringify(info));
        if (isFirestorePermissionError(error)) {
          onFatalFirestoreError(new Error(JSON.stringify(info)));
        }
      }
    );

    return unsubscribe;
  }, [authReady, uid, onFatalFirestoreError]);

  const books: PdfBook[] = useMemo(() => {
    if (!user) return localBooks;
    return cloudBooks.map((b) => ({
      ...b,
      chapters: b.id === selectedBookId ? cloudChapters : [],
    }));
  }, [user, localBooks, cloudBooks, selectedBookId, cloudChapters]);

  useEffect(() => {
    onBookCountChange(books.length);
  }, [books.length, onBookCountChange]);

  // Keep selectedBookId valid whenever the list changes
  useEffect(() => {
    if (isImportingFile) return;
    if (books.length === 0) {
      if (selectedBookId !== null) setSelectedBookId(null);
      return;
    }
    if (!selectedBookId || !books.some((b) => b.id === selectedBookId)) {
      setSelectedBookId(books[0].id);
      setSelectedChapterId(null);
      setIsBrowseMode(false);
    }
  }, [books, selectedBookId, isImportingFile]);

  const activeBook = useMemo(
    () => books.find((b) => b.id === selectedBookId) ?? null,
    [books, selectedBookId]
  );

  const hasSelectedCloudBook = Boolean(
    selectedBookId && cloudBooks.some((b) => b.id === selectedBookId)
  );

  // Subscribe to the active cloud book's chapters subcollection
  useEffect(() => {
    if (!authReady || !uid || !selectedBookId || !hasSelectedCloudBook) {
      setCloudChapters([]);
      return undefined;
    }

    const chaptersPath = `pdfBooks/${selectedBookId}/chapters`;
    const q = query(
      collection(db, 'pdfBooks', selectedBookId, 'chapters'),
      where('ownerId', '==', uid),
      limit(PDF_LIMITS.maxChaptersPerBook)
    );

    const unsubscribe = onSnapshot(
      q,
      (snap) => {
        const loaded: PdfChapter[] = snap.docs
          .map((d) => {
            const data = d.data();
            const startPage = clampPage(Number(data.startPage) || 1, PDF_LIMITS.maxPages);
            const rawEnd = Number(data.endPage) || 0;
            const endPage = rawEnd >= startPage ? clampPage(rawEnd, PDF_LIMITS.maxPages) : null;
            return {
              id: d.id,
              title: String(data.title ?? '').trim().slice(0, PDF_LIMITS.chapterTitle),
              startPage,
              endPage,
              createdAtMs: Math.max(0, Math.trunc(Number(data.createdAtMs) || timestampToMs(data.createdAt))),
            };
          })
          .filter((ch) => ch.title.length > 0);
        setCloudChapters(loaded);
      },
      (error) => {
        if (isFirestoreOfflineError(error)) return;
        const info = buildFirestoreErrorInfo(error, OperationType.LIST, chaptersPath);
        console.error('Firestore Error:', JSON.stringify(info));
        if (isFirestorePermissionError(error)) {
          onFatalFirestoreError(new Error(JSON.stringify(info)));
        }
      }
    );

    return unsubscribe;
  }, [authReady, uid, selectedBookId, hasSelectedCloudBook, onFatalFirestoreError]);

  // Load PDF binary from IndexedDB whenever activeBook changes or a file is re-linked
  const activeBookId = activeBook?.id ?? null;
  useEffect(() => {
    let cancelled = false;
    let openedHandle: PdfDocumentHandle | null = null;

    const releaseCurrentHandle = () => {
      const prev = pdfHandleRef.current;
      pdfHandleRef.current = null;
      if (prev) void prev.destroy();
      setPdfDoc(null);
    };

    setPdfError(null);
    setIsMissingLocalFile(false);

    if (!activeBookId) {
      releaseCurrentHandle();
      setIsLoadingPdf(false);
      return undefined;
    }

    setIsLoadingPdf(true);

    const load = async () => {
      try {
        const blob = await loadPdfBlob(activeBookId);
        if (cancelled) return;
        if (!blob) {
          releaseCurrentHandle();
          setIsMissingLocalFile(true);
          setIsLoadingPdf(false);
          return;
        }
        const handle = await openPdfDocument(blob);
        if (cancelled) {
          await handle.destroy();
          return;
        }
        openedHandle = handle;
        const prev = pdfHandleRef.current;
        pdfHandleRef.current = handle;
        if (prev && prev !== handle) void prev.destroy();
        setPdfDoc(handle.doc);
        setIsLoadingPdf(false);
      } catch (err) {
        if (cancelled) return;
        releaseCurrentHandle();
        setPdfError(formatPdfError(err));
        setIsLoadingPdf(false);
      }
    };

    void load();

    return () => {
      cancelled = true;
      if (openedHandle) {
        if (pdfHandleRef.current === openedHandle) {
          pdfHandleRef.current = null;
        }
        void openedHandle.destroy();
      }
    };
  }, [activeBookId, blobReloadNonce]);

  // Reset form drafts when switching active book
  useEffect(() => {
    setEditingChapterId(null);
    setChapterTitleInput('');
    setStartPageInput('');
    setEndPageInput('');
    setShowEndField(false);
    setBulkOpen(false);
    setBulkText('');
    setSettingsOpen(false);
    setConfirmDeleteBook(false);
    setConfirmDeleteChapterId(null);
    setChapterSearch('');
    setHasStorageWarning(false);
    if (activeBook) {
      setBookNameDraft(activeBook.name);
      setFirstPrintedPageDraft(
        activeBook.pageOffset !== 0 ? toBanglaDigits(activeBook.pageOffset + 1) : ''
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeBookId]);

  const effectiveTotalPages = Math.max(1, pdfDoc?.numPages || activeBook?.totalPages || 1);

  const chapterRanges: PdfChapterWithRange[] = useMemo(() => {
    if (!activeBook) return [];
    return computeChapterRanges(activeBook.chapters, effectiveTotalPages);
  }, [activeBook, effectiveTotalPages]);

  // If the user hasn't picked a chapter yet and isn't explicitly in browse mode, auto-highlight the first chapter
  useEffect(() => {
    if (!activeBook || isBrowseMode) return;
    if (selectedChapterId && chapterRanges.some((r) => r.id === selectedChapterId)) return;
    if (chapterRanges.length > 0) {
      setSelectedChapterId(chapterRanges[0].id);
    } else if (selectedChapterId !== null) {
      setSelectedChapterId(null);
    }
  }, [activeBook, chapterRanges, selectedChapterId, isBrowseMode]);

  const activeChapter = useMemo(() => {
    if (isBrowseMode || !selectedChapterId) return null;
    return chapterRanges.find((r) => r.id === selectedChapterId) ?? null;
  }, [isBrowseMode, selectedChapterId, chapterRanges]);

  const prevChapter = useMemo(() => {
    if (!activeChapter?.prevChapterId) return null;
    return chapterRanges.find((r) => r.id === activeChapter.prevChapterId) ?? null;
  }, [activeChapter, chapterRanges]);

  const nextChapter = useMemo(() => {
    if (!activeChapter?.nextChapterId) return null;
    return chapterRanges.find((r) => r.id === activeChapter.nextChapterId) ?? null;
  }, [activeChapter, chapterRanges]);

  const filteredRanges = useMemo(() => {
    const q = chapterSearch.trim().toLowerCase();
    if (!q) return chapterRanges;
    const qAscii = fromBanglaDigits(q);
    return chapterRanges.filter((r) => {
      if (r.title.toLowerCase().includes(q)) return true;
      const pdfStart = String(r.startPage);
      const pdfEnd = String(r.effectiveEndPage);
      if (pdfStart.includes(qAscii) || pdfEnd.includes(qAscii)) return true;
      if (activeBook && activeBook.pageOffset !== 0) {
        const printedStart = String(pdfToPrintedPage(r.startPage, activeBook.pageOffset));
        const printedEnd = String(pdfToPrintedPage(r.effectiveEndPage, activeBook.pageOffset));
        if (printedStart.includes(qAscii) || printedEnd.includes(qAscii)) return true;
      }
      return false;
    });
  }, [chapterRanges, chapterSearch, activeBook]);

  const bulkPreview = useMemo(() => {
    if (!bulkOpen || !bulkText.trim() || !activeBook) return { items: [], skippedLines: 0 };
    return parseBulkChapterLines(bulkText, activeBook.pageOffset, effectiveTotalPages);
  }, [bulkOpen, bulkText, activeBook, effectiveTotalPages]);

  const updateLocalBooks = (updater: (prev: PdfBook[]) => PdfBook[]): boolean => {
    let saved = false;
    setLocalBooks((prev) => {
      const next = updater(prev);
      saved = persistLocalPdfBooks(next);
      return saved ? next : prev;
    });
    if (!saved) {
      onNotify('ডিভাইসের ব্রাউজার স্টোরেজ পূর্ণ হয়ে গেছে। কিছু ডেটা মুছে আবার চেষ্টা করুন।');
    }
    return saved;
  };

  const handleAddPdfFile = async (file: File) => {
    if (!isPdfFile(file)) {
      onNotify('অনুগ্রহ করে শুধু পিডিএফ (.pdf) ফাইল নির্বাচন করুন।');
      return;
    }
    if (file.size > PDF_LIMITS.maxFileSizeBytes) {
      onNotify('ফাইলটি ২৫০ এমবির চেয়ে বড়। অনুগ্রহ করে ছোট পিডিএফ ফাইল বেছে নিন।');
      return;
    }
    if (books.length >= PDF_LIMITS.maxBooks) {
      onNotify('সর্বোচ্চ ১০০টি পিডিএফ বই যুক্ত করা যাবে।');
      return;
    }

    setIsImportingFile(true);
    try {
      const totalPages = clampPage(await inspectPdfPageCount(file), PDF_LIMITS.maxPages);
      const bookId = createValidId('pdf');
      const saveResult = await savePdfBlob(bookId, file, file.name);
      const nowMs = Date.now();
      const fileName = file.name.trim().slice(0, PDF_LIMITS.fileName) || 'document.pdf';
      const name = stripPdfExtension(fileName);

      if (user) {
        const bookRef = doc(db, 'pdfBooks', bookId);
        const writePromise = setDoc(bookRef, {
          ownerId: user.uid,
          name,
          fileName,
          fileSize: Math.min(PDF_LIMITS.maxFileSizeBytes, Math.max(0, Math.trunc(file.size))),
          totalPages,
          pageOffset: 0,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        writePromise.catch((error) => {
          if (!isFirestoreOfflineError(error)) {
            onNotify('পিডিএফের তথ্য সংরক্ষণ করা যায়নি। পুনরায় চেষ্টা করুন।');
            console.error(
              'Firestore Error:',
              JSON.stringify(buildFirestoreErrorInfo(error, OperationType.CREATE, `pdfBooks/${bookId}`))
            );
          }
        });
        await awaitWriteWithOfflineFallback(writePromise);
      } else {
        const newBook: PdfBook = {
          id: bookId,
          ownerId: 'local',
          name,
          fileName,
          fileSize: Math.min(PDF_LIMITS.maxFileSizeBytes, Math.max(0, Math.trunc(file.size))),
          totalPages,
          pageOffset: 0,
          chapters: [],
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
          isLocalOnly: true,
        };
        if (!updateLocalBooks((prev) => [newBook, ...prev])) {
          await deletePdfBlob(bookId);
          return;
        }
      }

      setSelectedBookId(bookId);
      setSelectedChapterId(null);
      setIsBrowseMode(true);
      setBookListOpen(false);
      setHasStorageWarning(!saveResult.persisted);
      setBlobReloadNonce((n) => n + 1);
      onNotify(
        saveResult.persisted
          ? `“${name}” যুক্ত হয়েছে (${toBanglaDigits(totalPages)} পৃষ্ঠা)। এখন পৃষ্ঠা অনুযায়ী শিরোনাম যোগ করুন।`
          : `“${name}” খোলা হয়েছে (স্টোরেজ সীমাবদ্ধ থাকায় শুধু এই সেশনে থাকবে)।`
      );
    } catch (err) {
      onNotify(formatPdfError(err));
    } finally {
      setIsImportingFile(false);
    }
  };

  const handleRelinkFile = async (file: File) => {
    if (!activeBook) return;
    if (!isPdfFile(file)) {
      onNotify('অনুগ্রহ করে একটি বৈধ পিডিএফ (.pdf) ফাইল নির্বাচন করুন।');
      return;
    }
    if (file.size > PDF_LIMITS.maxFileSizeBytes) {
      onNotify('ফাইলটি ২৫০ এমবির চেয়ে বড়।');
      return;
    }

    setIsImportingFile(true);
    try {
      const totalPages = clampPage(await inspectPdfPageCount(file), PDF_LIMITS.maxPages);
      const saveResult = await savePdfBlob(activeBook.id, file, file.name);
      const fileName = file.name.trim().slice(0, PDF_LIMITS.fileName) || activeBook.fileName;
      const fileSize = Math.min(PDF_LIMITS.maxFileSizeBytes, Math.max(0, Math.trunc(file.size)));

      if (user) {
        const writePromise = updateDoc(doc(db, 'pdfBooks', activeBook.id), {
          fileName,
          fileSize,
          totalPages,
          updatedAt: serverTimestamp(),
        });
        writePromise.catch(() => {});
        await awaitWriteWithOfflineFallback(writePromise);
      } else {
        updateLocalBooks((prev) =>
          prev.map((b) =>
            b.id === activeBook.id
              ? { ...b, fileName, fileSize, totalPages, updatedAtMs: Date.now() }
              : b
          )
        );
      }

      setHasStorageWarning(!saveResult.persisted);
      setBlobReloadNonce((n) => n + 1);
      onNotify('পিডিএফ ফাইলটি সফলভাবে যুক্ত হয়েছে।');
    } catch (err) {
      onNotify(formatPdfError(err));
    } finally {
      setIsImportingFile(false);
    }
  };

  const handleSaveBookSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBook) return;
    const cleanName = bookNameDraft.trim().slice(0, PDF_LIMITS.bookName);
    if (!cleanName) {
      onNotify('বইয়ের একটি নাম লিখুন।');
      return;
    }

    let nextOffset = 0;
    if (firstPrintedPageDraft.trim()) {
      const parsed = parsePositiveInt(firstPrintedPageDraft);
      if (parsed === null) {
        onNotify('বইয়ের ১ নং পৃষ্ঠার জন্য সঠিক সংখ্যা লিখুন।');
        return;
      }
      nextOffset = clampOffset(parsed - 1);
    }

    if (user) {
      const writePromise = updateDoc(doc(db, 'pdfBooks', activeBook.id), {
        name: cleanName,
        pageOffset: nextOffset,
        updatedAt: serverTimestamp(),
      });
      writePromise.catch(() => {});
      await awaitWriteWithOfflineFallback(writePromise);
    } else {
      updateLocalBooks((prev) =>
        prev.map((b) =>
          b.id === activeBook.id
            ? { ...b, name: cleanName, pageOffset: nextOffset, updatedAtMs: Date.now() }
            : b
        )
      );
    }

    setSettingsOpen(false);
    onNotify('বইয়ের তথ্য হালনাগাদ হয়েছে।');
  };

  const handleDeleteBook = async () => {
    if (!activeBook) return;
    const targetId = activeBook.id;
    const targetName = activeBook.name;

    if (user) {
      try {
        // Delete child chapter docs before parent to satisfy Master Gate rules
        const chSnap = await getDocs(
          query(
            collection(db, 'pdfBooks', targetId, 'chapters'),
            where('ownerId', '==', user.uid),
            limit(PDF_LIMITS.maxChaptersPerBook)
          )
        );
        const docs = chSnap.docs;
        for (let i = 0; i < docs.length; i += 400) {
          const batch = writeBatch(db);
          for (const d of docs.slice(i, i + 400)) {
            batch.delete(d.ref);
          }
          await batch.commit();
        }
        await deleteDoc(doc(db, 'pdfBooks', targetId));
      } catch (err) {
        if (!isFirestoreOfflineError(err)) {
          onNotify('বইটি মুছে ফেলা যায়নি। পুনরায় চেষ্টা করুন।');
          return;
        }
      }
    } else {
      updateLocalBooks((prev) => prev.filter((b) => b.id !== targetId));
    }

    await deletePdfBlob(targetId);
    setSelectedChapterId(null);
    setIsBrowseMode(false);
    setConfirmDeleteBook(false);
    setSettingsOpen(false);
    onChangeMobileShowReader(false);
    setBlobReloadNonce((n) => n + 1);
    onNotify(`“${targetName}” মুছে ফেলা হয়েছে।`);
  };

  const saveChapterInternal = async (
    book: PdfBook,
    title: string,
    startPdf: number,
    endPdf: number | null,
    existingId: string | null
  ): Promise<string | null> => {
    const cleanTitle = title.trim().slice(0, PDF_LIMITS.chapterTitle);
    if (!cleanTitle) return null;
    const safeStart = clampPage(startPdf, effectiveTotalPages);
    const safeEnd =
      endPdf !== null && endPdf >= safeStart ? clampPage(endPdf, effectiveTotalPages) : null;
    const chapterId = existingId || createValidId('ch');

    if (user) {
      const chRef = doc(db, 'pdfBooks', book.id, 'chapters', chapterId);
      const bookRef = doc(db, 'pdfBooks', book.id);
      try {
        if (existingId) {
          const writePromise = updateDoc(chRef, {
            title: cleanTitle,
            startPage: safeStart,
            endPage: safeEnd ?? 0,
            updatedAt: serverTimestamp(),
          });
          writePromise.catch((err) => {
            if (!isFirestoreOfflineError(err)) {
              console.error(
                'Firestore Error:',
                JSON.stringify(
                  buildFirestoreErrorInfo(err, OperationType.UPDATE, `pdfBooks/${book.id}/chapters/${chapterId}`)
                )
              );
            }
          });
          await awaitWriteWithOfflineFallback(writePromise);
        } else {
          const writePromise = setDoc(chRef, {
            ownerId: user.uid,
            bookId: book.id,
            title: cleanTitle,
            startPage: safeStart,
            endPage: safeEnd ?? 0,
            createdAtMs: Date.now(),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
          writePromise.catch((err) => {
            if (!isFirestoreOfflineError(err)) {
              console.error(
                'Firestore Error:',
                JSON.stringify(
                  buildFirestoreErrorInfo(err, OperationType.CREATE, `pdfBooks/${book.id}/chapters/${chapterId}`)
                )
              );
            }
          });
          await awaitWriteWithOfflineFallback(writePromise);
        }
        void updateDoc(bookRef, { updatedAt: serverTimestamp() }).catch(() => {});
        return chapterId;
      } catch (err) {
        if (!isFirestoreOfflineError(err)) {
          onNotify(existingId ? 'শিরোনামটি হালনাগাদ করা যায়নি।' : 'শিরোনামটি সংরক্ষণ করা যায়নি।');
        }
        return null;
      }
    }

    const nowMs = Date.now();
    const ok = updateLocalBooks((prev) =>
      prev.map((b) => {
        if (b.id !== book.id) return b;
        const exists = b.chapters.some((c) => c.id === chapterId);
        const nextChapters = exists
          ? b.chapters.map((c) =>
              c.id === chapterId
                ? { ...c, title: cleanTitle, startPage: safeStart, endPage: safeEnd }
                : c
            )
          : [
              ...b.chapters,
              {
                id: chapterId,
                title: cleanTitle,
                startPage: safeStart,
                endPage: safeEnd,
                createdAtMs: nowMs,
              },
            ];
        return { ...b, chapters: nextChapters, updatedAtMs: nowMs };
      })
    );
    return ok ? chapterId : null;
  };

  const handleSubmitChapterForm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBook || isSavingChapter) return;
    const cleanTitle = chapterTitleInput.trim();
    if (!cleanTitle) {
      onNotify('শিরোনাম লিখুন।');
      return;
    }
    const parsedStart = parsePositiveInt(startPageInput);
    if (parsedStart === null) {
      onNotify('সঠিক শুরুর পৃষ্ঠা নম্বর লিখুন (বাংলা বা ইংরেজি সংখ্যা)।');
      return;
    }

    if (!editingChapterId && activeBook.chapters.length >= PDF_LIMITS.maxChaptersPerBook) {
      onNotify(`একটি বইয়ে সর্বোচ্চ ${toBanglaDigits(PDF_LIMITS.maxChaptersPerBook)}টি শিরোনাম যোগ করা যাবে।`);
      return;
    }

    const startPdf = printedToPdfPage(parsedStart, activeBook.pageOffset, effectiveTotalPages);
    let endPdf: number | null = null;

    if (endPageInput.trim()) {
      const parsedEnd = parsePositiveInt(endPageInput);
      if (parsedEnd === null) {
        onNotify('শেষ পৃষ্ঠার জন্য সঠিক সংখ্যা লিখুন অথবা খালি রাখুন।');
        return;
      }
      const candidateEnd = printedToPdfPage(parsedEnd, activeBook.pageOffset, effectiveTotalPages);
      if (candidateEnd < startPdf) {
        onNotify('শেষ পৃষ্ঠা শুরুর পৃষ্ঠার চেয়ে ছোট হতে পারবে না।');
        return;
      }
      endPdf = candidateEnd;
    }

    setIsSavingChapter(true);
    try {
      const savedId = await saveChapterInternal(
        activeBook,
        cleanTitle,
        startPdf,
        endPdf,
        editingChapterId
      );
      if (savedId) {
        setSelectedChapterId(savedId);
        setIsBrowseMode(false);
        const wasEditing = Boolean(editingChapterId);
        setEditingChapterId(null);
        setChapterTitleInput('');
        setStartPageInput('');
        setEndPageInput('');
        setShowEndField(false);
        onNotify(wasEditing ? 'শিরোনাম হালনাগাদ হয়েছে।' : 'শিরোনাম যোগ হয়েছে।');
      }
    } finally {
      setIsSavingChapter(false);
    }
  };

  const handleBulkSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeBook || isSavingBulk || bulkPreview.items.length === 0) return;
    const remainingSlots = Math.max(0, PDF_LIMITS.maxChaptersPerBook - activeBook.chapters.length);
    if (remainingSlots === 0) {
      onNotify(`একটি বইয়ে সর্বোচ্চ ${toBanglaDigits(PDF_LIMITS.maxChaptersPerBook)}টি শিরোনাম যোগ করা যাবে।`);
      return;
    }
    const itemsToAdd = bulkPreview.items.slice(0, remainingSlots);
    const baseMs = Date.now();

    setIsSavingBulk(true);
    try {
      if (user) {
        const batch = writeBatch(db);
        itemsToAdd.forEach((item, idx) => {
          const chId = createValidId(`ch${idx}`);
          const ref = doc(db, 'pdfBooks', activeBook.id, 'chapters', chId);
          batch.set(ref, {
            ownerId: user.uid,
            bookId: activeBook.id,
            title: item.title,
            startPage: item.startPage,
            endPage: item.endPage ?? 0,
            createdAtMs: baseMs + idx,
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });
        });
        batch.update(doc(db, 'pdfBooks', activeBook.id), { updatedAt: serverTimestamp() });
        const writePromise = batch.commit();
        writePromise.catch(() => {});
        await awaitWriteWithOfflineFallback(writePromise);
      } else {
        const created: PdfChapter[] = itemsToAdd.map((item, idx) => ({
          id: createValidId(`ch${idx}`),
          title: item.title,
          startPage: item.startPage,
          endPage: item.endPage,
          createdAtMs: baseMs + idx,
        }));
        updateLocalBooks((prev) =>
          prev.map((b) =>
            b.id === activeBook.id
              ? { ...b, chapters: [...b.chapters, ...created], updatedAtMs: baseMs }
              : b
          )
        );
      }

      setBulkText('');
      setBulkOpen(false);
      setIsBrowseMode(false);
      onNotify(`${toBanglaDigits(itemsToAdd.length)}টি শিরোনাম সফলভাবে যোগ হয়েছে।`);
    } catch {
      onNotify('শিরোনামগুলো যোগ করা যায়নি। আবার চেষ্টা করুন।');
    } finally {
      setIsSavingBulk(false);
    }
  };

  const handleStartEditChapter = (ch: PdfChapterWithRange) => {
    if (!activeBook) return;
    setEditingChapterId(ch.id);
    setChapterTitleInput(ch.title);
    const displayStart =
      activeBook.pageOffset !== 0 && pdfToPrintedPage(ch.startPage, activeBook.pageOffset) >= 1
        ? pdfToPrintedPage(ch.startPage, activeBook.pageOffset)
        : ch.startPage;
    setStartPageInput(toBanglaDigits(displayStart));
    if (ch.endPage !== null) {
      const displayEnd =
        activeBook.pageOffset !== 0 && pdfToPrintedPage(ch.endPage, activeBook.pageOffset) >= 1
          ? pdfToPrintedPage(ch.endPage, activeBook.pageOffset)
          : ch.endPage;
      setEndPageInput(toBanglaDigits(displayEnd));
      setShowEndField(true);
    } else {
      setEndPageInput('');
      setShowEndField(false);
    }
    setBulkOpen(false);
    onChangeMobileShowReader(false);
    window.setTimeout(() => titleInputRef.current?.focus(), 60);
  };

  const handleDeleteChapter = async (chapterId: string) => {
    if (!activeBook) return;
    if (user) {
      const p = deleteDoc(doc(db, 'pdfBooks', activeBook.id, 'chapters', chapterId));
      p.catch(() => {});
      await awaitWriteWithOfflineFallback(p);
      void updateDoc(doc(db, 'pdfBooks', activeBook.id), { updatedAt: serverTimestamp() }).catch(
        () => {}
      );
    } else {
      updateLocalBooks((prev) =>
        prev.map((b) =>
          b.id === activeBook.id
            ? {
                ...b,
                chapters: b.chapters.filter((c) => c.id !== chapterId),
                updatedAtMs: Date.now(),
              }
            : b
        )
      );
    }
    if (selectedChapterId === chapterId) setSelectedChapterId(null);
    if (editingChapterId === chapterId) {
      setEditingChapterId(null);
      setChapterTitleInput('');
      setStartPageInput('');
      setEndPageInput('');
    }
    setConfirmDeleteChapterId(null);
    onNotify('শিরোনামটি মুছে ফেলা হয়েছে।');
  };

  const handleSyncLocalPdfBooksToCloud = async () => {
    if (!user || localBooks.length === 0 || isSyncingLocal) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      onNotify('ইন্টারনেট সংযোগ চালু করে তারপর আপলোড করুন।');
      return;
    }
    setIsSyncingLocal(true);
    const remaining: PdfBook[] = [];
    let uploaded = 0;

    try {
      for (const book of localBooks) {
        try {
          // Reuse the same bookId so the IndexedDB PDF blob stays linked automatically on this device
          await setDoc(doc(db, 'pdfBooks', book.id), {
            ownerId: user.uid,
            name: book.name.slice(0, PDF_LIMITS.bookName),
            fileName: book.fileName.slice(0, PDF_LIMITS.fileName),
            fileSize: Math.min(PDF_LIMITS.maxFileSizeBytes, Math.max(0, Math.trunc(book.fileSize))),
            totalPages: clampPage(book.totalPages, PDF_LIMITS.maxPages),
            pageOffset: clampOffset(book.pageOffset),
            createdAt: serverTimestamp(),
            updatedAt: serverTimestamp(),
          });

          const chs = book.chapters.slice(0, PDF_LIMITS.maxChaptersPerBook);
          for (let i = 0; i < chs.length; i += 400) {
            const batch = writeBatch(db);
            for (const ch of chs.slice(i, i + 400)) {
              const safeStart = clampPage(ch.startPage, book.totalPages);
              const safeEnd =
                ch.endPage !== null && ch.endPage >= safeStart
                  ? clampPage(ch.endPage, book.totalPages)
                  : 0;
              batch.set(doc(db, 'pdfBooks', book.id, 'chapters', ch.id), {
                ownerId: user.uid,
                bookId: book.id,
                title: ch.title.slice(0, PDF_LIMITS.chapterTitle),
                startPage: safeStart,
                endPage: safeEnd,
                createdAtMs: ch.createdAtMs,
                createdAt: serverTimestamp(),
                updatedAt: serverTimestamp(),
              });
            }
            await batch.commit();
          }
          uploaded += 1;
        } catch {
          remaining.push(book);
        }
      }

      setLocalBooks(remaining);
      persistLocalPdfBooks(remaining);
      if (uploaded > 0 && remaining.length === 0) {
        onNotify(`${toBanglaDigits(uploaded)}টি পিডিএফ বইয়ের শিরোনাম ক্লাউডে সংরক্ষিত হয়েছে।`);
      } else if (uploaded > 0) {
        onNotify(`${toBanglaDigits(uploaded)}টি আপলোড হয়েছে, ${toBanglaDigits(remaining.length)}টি বাকি আছে।`);
      } else {
        onNotify('ক্লাউডে আপলোড করা যায়নি। পুনরায় চেষ্টা করুন।');
      }
    } finally {
      setIsSyncingLocal(false);
    }
  };

  return (
    <section aria-label="পিডিএফ বই ও পৃষ্ঠাভিত্তিক শিরোনাম" className="space-y-4">
      <input
        ref={addFileInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleAddPdfFile(file);
        }}
      />
      <input
        ref={relinkSettingsInputRef}
        type="file"
        accept="application/pdf,.pdf"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) void handleRelinkFile(file);
        }}
      />

      {user && localBooks.length > 0 && (
        <div className="rounded-xl bg-white dark:bg-[#121E1A] border border-emerald-300 dark:border-emerald-700/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
          <p className="text-xs sm:text-sm text-stone-800 dark:text-stone-200">
            সাইন-ইনের আগে এই ডিভাইসে {toBanglaDigits(localBooks.length)}টি পিডিএফের শিরোনাম সংরক্ষিত আছে (মূল পিডিএফ ফাইলটি আপনার ডিভাইসেই থাকবে)।
          </p>
          <button
            type="button"
            onClick={() => void handleSyncLocalPdfBooksToCloud()}
            disabled={isSyncingLocal}
            className="min-h-[36px] px-3 rounded-lg bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
          >
            <CloudUpload className="w-3.5 h-3.5" />
            <span>{isSyncingLocal ? 'আপলোড হচ্ছে...' : 'শিরোনাম ক্লাউডে তুলুন'}</span>
          </button>
        </div>
      )}

      {books.length === 0 ? (
        <div className="rounded-3xl bg-white dark:bg-[#121E1A] border border-stone-200/90 dark:border-emerald-900/50 px-6 py-12 sm:py-16 text-center space-y-5 shadow-xs">
          <Icon3D name="index" size="lg" decorative className="mx-auto" />
          <div className="space-y-2 max-w-lg mx-auto">
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-stone-900 dark:text-stone-100 leading-snug text-balance">
              পিডিএফ বই থেকে পৃষ্ঠা অনুযায়ী খুতবা পড়ুন
            </h1>
            <p className="text-sm sm:text-[15px] text-stone-600 dark:text-stone-300 leading-relaxed">
              আপনার ডিভাইস থেকে যেকোনো পিডিএফ যুক্ত করে পৃষ্ঠা নম্বর অনুযায়ী শিরোনাম লিখুন। যেকোনো শিরোনামে চাপলে সরাসরি ঐ পৃষ্ঠা খুলবে এবং শুধু পরবর্তী শিরোনামের আগের পৃষ্ঠা পর্যন্ত সীমাবদ্ধ থাকবে।
            </p>
          </div>
          <div className="pt-1 flex flex-col items-center gap-2.5">
            <button
              type="button"
              onClick={() => addFileInputRef.current?.click()}
              disabled={isImportingFile}
              className="min-h-[48px] px-6 rounded-2xl bg-[#064A12] hover:bg-emerald-800 disabled:opacity-60 text-white text-sm sm:text-base font-semibold inline-flex items-center gap-2 shadow-sm transition-colors cursor-pointer"
            >
              <FilePlus2 className="w-5 h-5" />
              <span>{isImportingFile ? 'প্রস্তুত হচ্ছে...' : 'পিডিএফ ফাইল নির্বাচন করুন'}</span>
            </button>
            <p className="text-xs text-stone-500 dark:text-stone-400">
              পিডিএফ ফাইলটি সম্পূর্ণ আপনার নিজের ডিভাইসেই সংরক্ষিত থাকে, কোথাও আপলোড হয় না।
            </p>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Active PDF Selector, Add Chapter Form & Bounded Chapter List */}
          <div
            className={`lg:col-span-5 xl:col-span-4 space-y-4 ${
              mobileShowReader ? 'hidden lg:block' : 'block'
            }`}
          >
            {/* Active Book Card + Switcher */}
            {activeBook && (
              <div className="rounded-2xl bg-white dark:bg-[#121E1A] border border-stone-200/90 dark:border-emerald-900/50 p-4 space-y-3 shadow-xs">
                <div className="flex items-start justify-between gap-2.5">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <button
                      type="button"
                      onClick={() => setBookListOpen((prev) => !prev)}
                      aria-expanded={bookListOpen}
                      className="w-full text-left flex items-center gap-1.5 group cursor-pointer"
                    >
                      <h2 className="font-display text-lg font-bold text-stone-900 dark:text-stone-100 leading-snug truncate">
                        {activeBook.name}
                      </h2>
                      {books.length > 1 &&
                        (bookListOpen ? (
                          <ChevronUp className="w-4 h-4 text-stone-500 shrink-0" />
                        ) : (
                          <ChevronDown className="w-4 h-4 text-stone-500 shrink-0" />
                        ))}
                    </button>
                    <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums truncate">
                      {toBanglaDigits(effectiveTotalPages)} পৃষ্ঠা · {formatFileSizeBn(activeBook.fileSize)}
                      {activeBook.pageOffset !== 0
                        ? ` · ১ নং = পিডিএফ ${toBanglaDigits(activeBook.pageOffset + 1)}`
                        : ''}
                    </p>
                  </div>

                  <button
                    type="button"
                    onClick={() => {
                      setSettingsOpen((prev) => !prev);
                      setConfirmDeleteBook(false);
                    }}
                    aria-label="বইয়ের সেটিংস"
                    aria-expanded={settingsOpen}
                    className={`min-w-[38px] min-h-[38px] rounded-xl border flex items-center justify-center shrink-0 transition-colors cursor-pointer ${
                      settingsOpen
                        ? 'bg-emerald-900 text-white border-emerald-900'
                        : 'bg-stone-50 dark:bg-[#0B1411] text-stone-700 dark:text-stone-200 border-stone-200 dark:border-emerald-900/60 hover:border-emerald-500'
                    }`}
                  >
                    <Settings2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Book Action Buttons */}
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setIsBrowseMode(true);
                      setSelectedChapterId(null);
                      onChangeMobileShowReader(true);
                    }}
                    className={`min-h-[40px] px-3 rounded-xl text-xs font-semibold inline-flex items-center justify-center gap-1.5 border transition-colors whitespace-nowrap cursor-pointer ${
                      isBrowseMode
                        ? 'bg-[#064A12] text-white border-[#064A12]'
                        : 'bg-stone-50 dark:bg-[#0B1411] text-stone-800 dark:text-stone-100 border-stone-200 dark:border-emerald-900/60 hover:border-emerald-500'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>পুরো পিডিএফ</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => addFileInputRef.current?.click()}
                    disabled={isImportingFile}
                    className="min-h-[40px] px-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] hover:border-emerald-500 text-stone-800 dark:text-stone-100 border border-stone-200 dark:border-emerald-900/60 text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors whitespace-nowrap disabled:opacity-60 cursor-pointer"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                    <span>{isImportingFile ? 'লোড হচ্ছে...' : 'নতুন পিডিএফ'}</span>
                  </button>
                </div>

                {/* Book Switcher Dropdown (when user has multiple PDFs) */}
                {books.length > 1 && bookListOpen && (
                  <div className="pt-2.5 border-t border-stone-200 dark:border-emerald-900/50 space-y-1">
                    {books.map((b) => {
                      const isCurrent = b.id === activeBook.id;
                      const hasLocal = storedBlobIds.has(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            setSelectedBookId(b.id);
                            setSelectedChapterId(null);
                            setIsBrowseMode(false);
                            setBookListOpen(false);
                          }}
                          className={`w-full min-h-[42px] px-3 py-2 rounded-xl text-left flex items-center justify-between gap-2 text-xs transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-emerald-50 dark:bg-emerald-950/70 text-emerald-950 dark:text-emerald-100 font-semibold'
                              : 'hover:bg-stone-100 dark:hover:bg-emerald-950/40 text-stone-700 dark:text-stone-200'
                          }`}
                        >
                          <span className="inline-flex items-center gap-2 min-w-0">
                            <FileText className="w-3.5 h-3.5 shrink-0 text-emerald-700 dark:text-emerald-400" />
                            <span className="truncate">{b.name}</span>
                          </span>
                          <span className="text-[11px] text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
                            {hasLocal ? `${toBanglaDigits(b.totalPages)} পৃ.` : 'যুক্ত করুন'}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}

                {/* Collapsible Book Settings */}
                {settingsOpen && (
                  <form
                    onSubmit={handleSaveBookSettings}
                    className="pt-3 border-t border-stone-200 dark:border-emerald-900/50 space-y-3"
                  >
                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-stone-700 dark:text-stone-200">
                        বইয়ের নাম
                      </label>
                      <input
                        type="text"
                        value={bookNameDraft}
                        onChange={(e) => setBookNameDraft(e.target.value)}
                        maxLength={PDF_LIMITS.bookName}
                        className="w-full min-h-[40px] px-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-300 dark:border-emerald-900/60 text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="block text-xs font-semibold text-stone-700 dark:text-stone-200">
                        বইয়ের ১ নং পৃষ্ঠা = পিডিএফের কত নং? (ঐচ্ছিক)
                      </label>
                      <input
                        type="text"
                        inputMode="numeric"
                        value={firstPrintedPageDraft}
                        onChange={(e) => setFirstPrintedPageDraft(e.target.value)}
                        placeholder="খালি রাখলে সরাসরি পিডিএফ পৃষ্ঠা"
                        className="w-full min-h-[40px] px-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-300 dark:border-emerald-900/60 text-sm text-stone-900 dark:text-stone-100 tabular-nums focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                      />
                      <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                        কভার ও শুরুর পাতা বাদে বইয়ের মুদ্রিত ১ নং পৃষ্ঠা যদি পিডিএফের ১২ নং হয়, তবে ১২ লিখুন।
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="submit"
                        className="min-h-[38px] px-4 rounded-xl bg-[#064A12] hover:bg-emerald-800 text-white text-xs font-semibold cursor-pointer"
                      >
                        সংরক্ষণ
                      </button>
                      <button
                        type="button"
                        onClick={() => relinkSettingsInputRef.current?.click()}
                        className="min-h-[38px] px-3 rounded-xl bg-stone-100 dark:bg-emerald-950/60 text-stone-800 dark:text-stone-100 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <FileUp className="w-3.5 h-3.5" />
                        <span>ফাইল পরিবর্তন</span>
                      </button>
                    </div>

                    <div className="pt-2 border-t border-stone-200 dark:border-emerald-900/40">
                      {confirmDeleteBook ? (
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-stone-700 dark:text-stone-200">
                            বই ও সব শিরোনাম মুছবেন?
                          </span>
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleDeleteBook()}
                              className="min-h-[34px] px-3 rounded-lg bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
                            >
                              নিশ্চিত মুছুন
                            </button>
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteBook(false)}
                              className="min-h-[34px] px-2.5 rounded-lg bg-stone-200 dark:bg-neutral-800 text-stone-800 dark:text-stone-200 text-xs font-medium cursor-pointer"
                            >
                              বাতিল
                            </button>
                          </div>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteBook(true)}
                          className="min-h-[36px] text-xs font-semibold text-red-700 dark:text-red-400 hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>এই পিডিএফ বইটি মুছে ফেলুন</span>
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Add / Edit Chapter Form */}
            {activeBook && (
              <div className="rounded-2xl bg-white dark:bg-[#121E1A] border border-stone-200/90 dark:border-emerald-900/50 p-4 space-y-3 shadow-xs">
                <div className="flex items-center justify-between gap-2">
                  <h3 className="text-xs font-bold text-stone-800 dark:text-stone-100">
                    {editingChapterId ? 'শিরোনাম ও পৃষ্ঠা সম্পাদনা' : 'নতুন শিরোনাম যোগ করুন'}
                  </h3>
                  {!editingChapterId && (
                    <button
                      type="button"
                      onClick={() => setBulkOpen((prev) => !prev)}
                      className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:underline inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
                    >
                      <ListPlus className="w-3.5 h-3.5" />
                      <span>{bulkOpen ? 'একটি করে লিখুন' : 'একাধিক একসাথে'}</span>
                    </button>
                  )}
                </div>

                {bulkOpen && !editingChapterId ? (
                  <form onSubmit={handleBulkSubmit} className="space-y-2.5">
                    <textarea
                      rows={5}
                      value={bulkText}
                      onChange={(e) => setBulkText(e.target.value)}
                      placeholder={'প্রতি লাইনে একটি শিরোনাম ও পৃষ্ঠা নম্বর লিখুন:\n১৫ - ঈমানের পরিচয়\n২৪ - তাকওয়ার ফজিলত\nসালাতের গুরুত্ব - ৩৩'}
                      className="w-full p-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-300 dark:border-emerald-900/60 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500 leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                    />
                    <div className="flex items-center justify-between gap-2 text-xs text-stone-600 dark:text-stone-300 tabular-nums">
                      <span>
                        {bulkPreview.items.length > 0
                          ? `${toBanglaDigits(bulkPreview.items.length)}টি শিরোনাম পাওয়া গেছে`
                          : 'বাংলা বা ইংরেজি সংখ্যায় পৃষ্ঠা লিখুন'}
                        {bulkPreview.skippedLines > 0
                          ? ` (${toBanglaDigits(bulkPreview.skippedLines)} লাইন বাদ)`
                          : ''}
                      </span>
                      <button
                        type="submit"
                        disabled={bulkPreview.items.length === 0 || isSavingBulk}
                        className="min-h-[38px] px-4 rounded-xl bg-[#064A12] hover:bg-emerald-800 disabled:opacity-50 text-white text-xs font-semibold whitespace-nowrap cursor-pointer"
                      >
                        {isSavingBulk ? 'যোগ হচ্ছে...' : 'সবগুলো যোগ করুন'}
                      </button>
                    </div>
                  </form>
                ) : (
                  <form onSubmit={handleSubmitChapterForm} className="space-y-2.5">
                    <input
                      ref={titleInputRef}
                      type="text"
                      value={chapterTitleInput}
                      onChange={(e) => setChapterTitleInput(e.target.value)}
                      maxLength={PDF_LIMITS.chapterTitle}
                      placeholder="শিরোনাম (যেমন: ঈমানের পরিচয়)"
                      className="w-full min-h-[42px] px-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-300 dark:border-emerald-900/60 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                    />

                    <div className="flex items-center gap-2">
                      <input
                        type="text"
                        inputMode="numeric"
                        value={startPageInput}
                        onChange={(e) => setStartPageInput(e.target.value)}
                        placeholder={
                          activeBook.pageOffset !== 0 ? 'বইয়ের পৃষ্ঠা নং' : 'শুরুর পৃষ্ঠা নং'
                        }
                        className="flex-1 min-w-0 min-h-[42px] px-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-300 dark:border-emerald-900/60 text-sm text-stone-900 dark:text-stone-100 tabular-nums placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                      />
                      {showEndField && (
                        <input
                          type="text"
                          inputMode="numeric"
                          value={endPageInput}
                          onChange={(e) => setEndPageInput(e.target.value)}
                          placeholder="শেষ পৃষ্ঠা"
                          className="w-28 min-h-[42px] px-3 rounded-xl bg-stone-50 dark:bg-[#0B1411] border border-stone-300 dark:border-emerald-900/60 text-sm text-stone-900 dark:text-stone-100 tabular-nums placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                        />
                      )}
                      <button
                        type="submit"
                        disabled={isSavingChapter}
                        className="min-h-[42px] px-4 rounded-xl bg-[#064A12] hover:bg-emerald-800 disabled:opacity-60 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>{editingChapterId ? 'সংরক্ষণ' : 'যোগ করুন'}</span>
                      </button>
                    </div>

                    <div className="flex items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
                      <button
                        type="button"
                        onClick={() => {
                          setShowEndField((prev) => {
                            if (prev) setEndPageInput('');
                            return !prev;
                          });
                        }}
                        className="font-medium text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
                      >
                        {showEndField
                          ? 'শেষ পৃষ্ঠা স্বয়ংক্রিয় রাখুন'
                          : '+ শেষ পৃষ্ঠা নিজে ঠিক করুন (ঐচ্ছিক)'}
                      </button>
                      {editingChapterId && (
                        <button
                          type="button"
                          onClick={() => {
                            setEditingChapterId(null);
                            setChapterTitleInput('');
                            setStartPageInput('');
                            setEndPageInput('');
                            setShowEndField(false);
                          }}
                          className="font-semibold text-stone-600 dark:text-stone-300 hover:underline cursor-pointer"
                        >
                          বাতিল
                        </button>
                      )}
                    </div>
                  </form>
                )}
              </div>
            )}

            {/* Search Chapters (shown when >= 4 chapters) */}
            {chapterRanges.length >= 4 && (
              <div className="relative">
                <Search className="w-4 h-4 text-stone-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="search"
                  value={chapterSearch}
                  onChange={(e) => setChapterSearch(e.target.value)}
                  placeholder="শিরোনাম বা পৃষ্ঠা নম্বর খুঁজুন..."
                  className="w-full min-h-[42px] pl-10 pr-9 rounded-2xl bg-white dark:bg-[#121E1A] border border-stone-200/90 dark:border-emerald-900/50 text-sm text-stone-900 dark:text-stone-100 placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                />
                {chapterSearch && (
                  <button
                    type="button"
                    onClick={() => setChapterSearch('')}
                    aria-label="খোঁজা মুছুন"
                    className="w-8 h-8 rounded-lg absolute right-1.5 top-1/2 -translate-y-1/2 flex items-center justify-center text-stone-400 hover:text-stone-700 cursor-pointer"
                  >
                    <X className="w-4 h-4" />
                  </button>
                )}
              </div>
            )}

            {/* Sorted, Bounded Chapter List */}
            {activeBook && (
              <div className="space-y-2">
                <div className="flex items-center justify-between px-1">
                  <h3 className="text-xs font-semibold text-stone-600 dark:text-stone-300">
                    সংরক্ষিত শিরোনাম (পৃষ্ঠা ক্রমে)
                  </h3>
                  <span className="text-xs font-medium text-stone-500 dark:text-stone-400 tabular-nums">
                    {toBanglaDigits(filteredRanges.length)}টি
                  </span>
                </div>

                {chapterRanges.length === 0 ? (
                  <div className="rounded-2xl bg-white dark:bg-[#121E1A] border border-stone-200 dark:border-emerald-900/40 p-6 text-center space-y-1.5">
                    <Lock className="w-6 h-6 text-emerald-700 dark:text-emerald-400 mx-auto" />
                    <p className="text-sm font-semibold text-stone-800 dark:text-stone-200">
                      এখনো কোনো শিরোনাম যোগ করা হয়নি
                    </p>
                    <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                      উপরের ঘরে শিরোনাম ও পৃষ্ঠা নম্বর লিখুন, অথবা “পুরো পিডিএফ” খুলে পছন্দের পৃষ্ঠায় গিয়ে শিরোনাম দিন।
                    </p>
                  </div>
                ) : filteredRanges.length === 0 ? (
                  <div className="rounded-2xl bg-white dark:bg-[#121E1A] border border-stone-200 dark:border-emerald-900/40 p-6 text-center text-xs text-stone-500 dark:text-stone-400">
                    কোনো শিরোনাম পাওয়া যায়নি।
                  </div>
                ) : (
                  <div className="space-y-2">
                    {filteredRanges.map((ch) => {
                      const isSelected = activeChapter?.id === ch.id;
                      const isConfirmingDel = confirmDeleteChapterId === ch.id;
                      const displayStart =
                        activeBook.pageOffset !== 0 &&
                        pdfToPrintedPage(ch.startPage, activeBook.pageOffset) >= 1
                          ? pdfToPrintedPage(ch.startPage, activeBook.pageOffset)
                          : ch.startPage;

                      return (
                        <div
                          key={ch.id}
                          role="button"
                          tabIndex={0}
                          onClick={() => {
                            if (isConfirmingDel) return;
                            setSelectedChapterId(ch.id);
                            setIsBrowseMode(false);
                            onChangeMobileShowReader(true);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              if (isConfirmingDel) return;
                              setSelectedChapterId(ch.id);
                              setIsBrowseMode(false);
                              onChangeMobileShowReader(true);
                            }
                          }}
                          className={`w-full min-h-[64px] rounded-2xl p-3 flex items-center gap-3 border transition-colors cursor-pointer ${
                            isSelected
                              ? 'bg-emerald-50/90 dark:bg-emerald-950/60 border-emerald-500/70 dark:border-emerald-500/60'
                              : 'bg-white dark:bg-[#121E1A] border-stone-200/90 dark:border-emerald-900/40 hover:border-emerald-300 dark:hover:border-emerald-700'
                          }`}
                        >
                          <div
                            className={`w-11 h-11 rounded-xl flex flex-col items-center justify-center shrink-0 tabular-nums border ${
                              isSelected
                                ? 'bg-[#064A12] text-white border-[#064A12]'
                                : 'bg-stone-50 dark:bg-[#0B1411] text-stone-800 dark:text-stone-100 border-stone-200 dark:border-emerald-900/60'
                            }`}
                          >
                            <span className="text-xs font-bold leading-none">
                              {toBanglaDigits(displayStart)}
                            </span>
                            <span
                              className={`text-[10px] leading-tight mt-0.5 ${
                                isSelected
                                  ? 'text-emerald-100'
                                  : 'text-stone-500 dark:text-stone-400'
                              }`}
                            >
                              পৃষ্ঠা
                            </span>
                          </div>

                          <div className="min-w-0 flex-1 space-y-0.5">
                            <h4 className="font-display text-[15px] font-bold text-stone-900 dark:text-stone-100 leading-snug line-clamp-2">
                              {ch.title}
                            </h4>
                            <p className="text-xs text-stone-500 dark:text-stone-400 tabular-nums truncate">
                              {formatPageRangeBn(ch.startPage, ch.effectiveEndPage, activeBook.pageOffset)}{' '}
                              · {toBanglaDigits(ch.pageCount)} পৃষ্ঠা
                              {ch.isCustomEnd ? ' · নির্ধারিত' : ''}
                            </p>
                          </div>

                          {isConfirmingDel ? (
                            <div
                              className="flex items-center gap-1 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => void handleDeleteChapter(ch.id)}
                                className="min-h-[34px] px-2.5 rounded-lg bg-red-700 text-white text-xs font-semibold cursor-pointer"
                              >
                                মুছুন
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteChapterId(null)}
                                className="min-h-[34px] px-2 rounded-lg bg-stone-200 dark:bg-neutral-800 text-stone-800 dark:text-stone-200 text-xs cursor-pointer"
                              >
                                না
                              </button>
                            </div>
                          ) : (
                            <div
                              className="flex items-center gap-0.5 shrink-0"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                onClick={() => handleStartEditChapter(ch)}
                                aria-label="শিরোনাম সম্পাদনা"
                                className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-stone-500 hover:text-emerald-800 hover:bg-stone-100 dark:text-stone-300 dark:hover:text-emerald-200 dark:hover:bg-emerald-900/40 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteChapterId(ch.id)}
                                aria-label="শিরোনাম মুছুন"
                                className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-stone-400 hover:text-red-700 hover:bg-stone-100 dark:hover:text-red-400 dark:hover:bg-emerald-900/40 cursor-pointer"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                              <ChevronRight className="w-4 h-4 text-stone-400 dark:text-stone-500" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>

          {/* Right Column: Locked Page-Range PDF Reader */}
          <div
            className={`lg:col-span-7 xl:col-span-8 ${
              mobileShowReader ? 'block' : 'hidden lg:block'
            }`}
          >
            {activeBook && (
              <PdfReaderPane
                book={activeBook}
                pdfDoc={pdfDoc}
                isLoadingPdf={isLoadingPdf}
                pdfError={pdfError}
                isMissingLocalFile={isMissingLocalFile}
                hasStorageWarning={hasStorageWarning}
                activeChapter={activeChapter}
                prevChapter={prevChapter}
                nextChapter={nextChapter}
                allRanges={chapterRanges}
                isDark={isDark}
                onBack={() => onChangeMobileShowReader(false)}
                onSelectChapter={(chapterId) => {
                  setSelectedChapterId(chapterId);
                  setIsBrowseMode(false);
                }}
                onRelinkFile={(file) => void handleRelinkFile(file)}
                onQuickAddChapterAtPage={async (pdfPage, title, endPdf) => {
                  const savedId = await saveChapterInternal(
                    activeBook,
                    title,
                    pdfPage,
                    endPdf ?? null,
                    null
                  );
                  if (savedId) {
                    setSelectedChapterId(savedId);
                    setIsBrowseMode(false);
                    onNotify('শিরোনাম যোগ হয়েছে এবং ঐ পৃষ্ঠাগুলোর মধ্যে সীমাবদ্ধ করা হয়েছে।');
                  }
                }}
                onEditActiveChapter={handleStartEditChapter}
              />
            )}
          </div>
        </div>
      )}
    </section>
  );
};
