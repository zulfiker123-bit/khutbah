import React, { Suspense, lazy, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';
import { App as CapacitorApp } from '@capacitor/app';
import { StatusBar, Style } from '@capacitor/status-bar';
import { User, onAuthStateChanged } from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import {
  OperationType,
  auth,
  awaitWriteWithOfflineFallback,
  buildFirestoreErrorInfo,
  clearWorkspaceAccessToken,
  connectGoogleDocs,
  db,
  getWorkspaceAccessToken,
  isFirestoreOfflineError,
  isFirestorePermissionError,
  signInWithGoogleWorkspace,
  signOutGoogle,
  subscribeWorkspaceToken,
} from './firebase';
import {
  FeatureTabId,
  KHUTBA_LIMITS,
  Khutba,
  KhutbaFormValues,
  OccasionCategory,
  isOccasionCategory,
} from './types';
import { STARTER_KHUTBAS } from './data/starterKhutbas';
import { DateBanner } from './components/DateBanner';
import { FeatureTabBar } from './components/FeatureTabBar';
import { KhutbaList } from './components/KhutbaList';
import { KhutbaReader } from './components/KhutbaReader';
import { KhutbaEditor } from './components/KhutbaEditor';
import { SatkhiraPrayerSchedule } from './components/SatkhiraPrayerSchedule';
import { ErrorBoundary } from './components/ErrorBoundary';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import { getBangladeshDates, toBanglaDigits } from './utils/bdCalendar';
import { getArabicIntroForCategory, getOutlineForCategory } from './utils/khutbaTemplates';
import {
  GoogleDocsApiError,
  fetchGoogleDoc,
  formatGoogleDocsError,
  getGoogleDocMetadata,
} from './utils/googleDocs';
import { loadLocalPdfBooks } from './utils/pdfChapters';
import { CloudUpload } from 'lucide-react';

const PdfWorkspace = lazy(() =>
  import('./components/PdfWorkspace').then((m) => ({ default: m.PdfWorkspace }))
);

const STORAGE_THEME_KEY = 'khutbatu_zulfikar_theme';
const STORAGE_FONT_KEY = 'khutbatu_zulfikar_font_size';
const STORAGE_HIJRI_OFFSET_KEY = 'khutbatu_zulfikar_hijri_offset';
const STORAGE_LOCAL_KHUTBAS_KEY = 'khutbatu_zulfikar_local_khutbas_v1';
const STORAGE_PINNED_IDS_KEY = 'khutbatu_zulfikar_pinned_ids_v1';
const MAX_PINNED_KHUTBAS = 100;
const VALID_ID_REGEX = /^[a-zA-Z0-9_\-]{1,128}$/;
const VALID_GOOGLE_DOC_ID_REGEX = /^[a-zA-Z0-9_\-]{10,128}$/;
const DEFAULT_USER_KHUTBA_ID = 'zulfikar-fereshta-iman';

function isMyWrittenKhutba(khutba: Khutba): boolean {
  return !khutba.isStarter || khutba.id === DEFAULT_USER_KHUTBA_ID;
}

function sanitizeGoogleDocId(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  return VALID_GOOGLE_DOC_ID_REGEX.test(trimmed) ? trimmed : undefined;
}

function sanitizeGoogleDocName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const trimmed = raw.trim().slice(0, KHUTBA_LIMITS.googleDocName);
  return trimmed.length > 0 ? trimmed : undefined;
}

function getPinKey(khutba: { id: string; starterId?: string }): string {
  return khutba.starterId || khutba.id;
}

function normalizeLegacyCategory(raw: string): string {
  return raw === 'দুই ঈদের খুতবা' ? 'ঈদুল ফিতরের খুতবা' : raw;
}

function normalizeLegacyStarterId(raw: string | undefined): string | undefined {
  return raw === 'starter-eid-khutba' ? 'starter-eid-fitr-khutba' : raw;
}

function sanitizePinnedIds(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const entry of raw) {
    if (typeof entry === 'string' && VALID_ID_REGEX.test(entry) && !seen.has(entry)) {
      seen.add(entry);
      out.push(entry);
      if (out.length >= MAX_PINNED_KHUTBAS) break;
    }
  }
  return out;
}

function loadLocalPinnedIds(): string[] {
  try {
    const raw = localStorage.getItem(STORAGE_PINNED_IDS_KEY);
    if (!raw) return [];
    return sanitizePinnedIds(JSON.parse(raw));
  } catch {
    return [];
  }
}

function persistLocalPinnedIds(ids: string[]): void {
  try {
    localStorage.setItem(STORAGE_PINNED_IDS_KEY, JSON.stringify(sanitizePinnedIds(ids)));
  } catch {
    // ignore storage quota errors
  }
}

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function loadLocalKhutbas(): Khutba[] {
  try {
    const raw = localStorage.getItem(STORAGE_LOCAL_KHUTBAS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
      .map((item) => ({
        id: String(item.id ?? `local_${Date.now()}`),
        ownerId: 'local',
        title: String(item.title ?? '').slice(0, KHUTBA_LIMITS.title),
        category: normalizeLegacyCategory(String(item.category ?? 'জুমুআর খুতবা')).slice(
          0,
          KHUTBA_LIMITS.category
        ),
        khutbaDate: String(item.khutbaDate ?? '').slice(0, KHUTBA_LIMITS.khutbaDate),
        arabicIntro: String(item.arabicIntro ?? '').slice(0, KHUTBA_LIMITS.arabicIntro),
        content: String(item.content ?? '').slice(0, KHUTBA_LIMITS.content),
        summary: String(item.summary ?? '').slice(0, KHUTBA_LIMITS.summary),
        isPinned: Boolean(item.isPinned),
        isStarter: false,
        starterId: normalizeLegacyStarterId(
          typeof item.starterId === 'string' && /^[a-zA-Z0-9_\-]+$/.test(item.starterId)
            ? item.starterId.slice(0, KHUTBA_LIMITS.starterId)
            : undefined
        ),
        googleDocId: sanitizeGoogleDocId(item.googleDocId),
        googleDocName: sanitizeGoogleDocId(item.googleDocId)
          ? sanitizeGoogleDocName(item.googleDocName)
          : undefined,
        isLocalOnly: true,
        createdAtMs: typeof item.createdAtMs === 'number' ? item.createdAtMs : Date.now(),
        updatedAtMs: typeof item.updatedAtMs === 'number' ? item.updatedAtMs : Date.now(),
      }))
      .filter((item) => item.title.trim().length > 0);
  } catch {
    return [];
  }
}

function persistLocalKhutbas(items: Khutba[]): boolean {
  try {
    localStorage.setItem(STORAGE_LOCAL_KHUTBAS_KEY, JSON.stringify(items));
    return true;
  } catch {
    return false;
  }
}

function sanitizeValues(values: KhutbaFormValues): KhutbaFormValues {
  const googleDocId = sanitizeGoogleDocId(values.googleDocId);
  return {
    title: values.title.trim().slice(0, KHUTBA_LIMITS.title),
    category: (values.category.trim() || 'জুমুআর খুতবা').slice(0, KHUTBA_LIMITS.category),
    khutbaDate: values.khutbaDate.trim().slice(0, KHUTBA_LIMITS.khutbaDate),
    arabicIntro: values.arabicIntro.trim().slice(0, KHUTBA_LIMITS.arabicIntro),
    content: values.content.trim().slice(0, KHUTBA_LIMITS.content),
    summary: values.summary.trim().slice(0, KHUTBA_LIMITS.summary),
    isPinned: Boolean(values.isPinned),
    googleDocId,
    googleDocName: googleDocId ? sanitizeGoogleDocName(values.googleDocName) : undefined,
  };
}

function logAndFormatFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string
): string {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  const message = errInfo.error;
  if (isFirestoreOfflineError(error)) {
    console.warn('Firestore offline:', JSON.stringify(errInfo));
    return 'ইন্টারনেট সংযোগ না থাকায় এখন ক্লাউডের সাথে যোগাযোগ করা যাচ্ছে না।';
  }
  console.error('Firestore Error:', JSON.stringify(errInfo));
  if (/quota/i.test(message)) {
    return 'দৈনিক ক্লাউড সংরক্ষণ কোটা শেষ হয়ে গেছে। অনুগ্রহ করে আগামীকাল পুনরায় চেষ্টা করুন।';
  }
  if (isFirestorePermissionError(error)) {
    return 'অনুমতিজনিত ত্রুটির কারণে সংরক্ষণ করা যায়নি। পুনরায় সাইন-ইন করে চেষ্টা করুন।';
  }
  return 'সংরক্ষণ করার সময় একটি ত্রুটি হয়েছে। অনুগ্রহ করে পুনরায় চেষ্টা করুন।';
}

function KhutbaAppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);
  const [fatalFirestoreError, setFatalFirestoreError] = useState<Error | null>(null);

  const [userKhutbas, setUserKhutbas] = useState<Khutba[]>([]);
  const [localKhutbas, setLocalKhutbas] = useState<Khutba[]>(() => loadLocalKhutbas());
  const [pinnedIds, setPinnedIds] = useState<string[]>(() => loadLocalPinnedIds());
  const remoteHasPinnedFieldRef = useRef(false);
  const profileCreateAttemptedUidRef = useRef<string | null>(null);
  const [isLoadingKhutbas, setIsLoadingKhutbas] = useState(false);
  const [isSyncingLocal, setIsSyncingLocal] = useState(false);

  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem(STORAGE_THEME_KEY) === 'dark';
    } catch {
      return false;
    }
  });

  const [fontSize, setFontSize] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_FONT_KEY));
      return saved >= 14 && saved <= 34 ? saved : 18;
    } catch {
      return 18;
    }
  });

  const [hijriOffset, setHijriOffset] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem(STORAGE_HIJRI_OFFSET_KEY));
      return saved >= -2 && saved <= 2 ? saved : 0;
    } catch {
      return 0;
    }
  });
  const hijriOffsetRef = useRef(hijriOffset);
  hijriOffsetRef.current = hijriOffset;

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('আমার লেখা');

  const [selectedId, setSelectedId] = useState<string | null>(DEFAULT_USER_KHUTBA_ID);
  const [mobileShowReader, setMobileShowReader] = useState(false);
  const [showPrayerSchedule, setShowPrayerSchedule] = useState(false);
  const [showPdfLibrary, setShowPdfLibrary] = useState(false);
  const [pdfBookCount, setPdfBookCount] = useState<number>(() => loadLocalPdfBooks().length);

  const [editorMode, setEditorMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editorSession, setEditorSession] = useState(0);
  const [editorOpenGoogleDocs, setEditorOpenGoogleDocs] = useState(false);
  const [editingKhutba, setEditingKhutba] = useState<Khutba | null>(null);
  const [draftPrefill, setDraftPrefill] = useState<KhutbaFormValues | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const [workspaceAccessToken, setWorkspaceAccessToken] = useState<string | null>(() =>
    getWorkspaceAccessToken()
  );
  const [isConnectingGoogleDocs, setIsConnectingGoogleDocs] = useState(false);
  const [syncingGoogleDocId, setSyncingGoogleDocId] = useState<string | null>(null);
  const [outdatedGoogleDocIds, setOutdatedGoogleDocIds] = useState<Record<string, boolean>>({});
  const needsDocScopeConsentRef = useRef(false);
  const lastDocCheckRef = useRef<Map<string, number>>(new Map());

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem(STORAGE_THEME_KEY, isDark ? 'dark' : 'light');
    } catch {
      // ignore storage quota errors
    }
  }, [isDark]);

  const handleFontSizeChange = (nextSize: number) => {
    setFontSize(nextSize);
    try {
      localStorage.setItem(STORAGE_FONT_KEY, String(nextSize));
    } catch {
      // ignore
    }
  };

  useEffect(() => subscribeWorkspaceToken(setWorkspaceAccessToken), []);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (!nextUser) {
        remoteHasPinnedFieldRef.current = false;
        profileCreateAttemptedUidRef.current = null;
        setUserKhutbas([]);
        setPinnedIds(loadLocalPinnedIds());
        setPdfBookCount(loadLocalPdfBooks().length);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid;

  // Offline-safe live sync for the signed-in user's profile (hijriOffset + pinnedIds)
  useEffect(() => {
    if (!authReady || !uid) return;

    const userPath = `users/${uid}`;
    const userDocRef = doc(db, 'users', uid);

    const unsubscribe = onSnapshot(
      userDocRef,
      (snap) => {
        if (snap.exists()) {
          profileCreateAttemptedUidRef.current = uid;
          const data = snap.data();
          if (
            typeof data.hijriOffset === 'number' &&
            data.hijriOffset >= -2 &&
            data.hijriOffset <= 2
          ) {
            setHijriOffset(data.hijriOffset);
            try {
              localStorage.setItem(STORAGE_HIJRI_OFFSET_KEY, String(data.hijriOffset));
            } catch {
              // ignore
            }
          }
          if (Array.isArray(data.pinnedIds)) {
            remoteHasPinnedFieldRef.current = true;
            setPinnedIds(sanitizePinnedIds(data.pinnedIds));
          } else {
            remoteHasPinnedFieldRef.current = false;
            setPinnedIds(loadLocalPinnedIds());
          }
          return;
        }

        // Only initialize a brand-new profile once we hear from the server (never overwrite while offline)
        if (
          !snap.metadata.fromCache &&
          profileCreateAttemptedUidRef.current !== uid &&
          auth.currentUser?.uid === uid
        ) {
          profileCreateAttemptedUidRef.current = uid;
          const currentUser = auth.currentUser;
          const initialPins = loadLocalPinnedIds();
          remoteHasPinnedFieldRef.current = true;
          setPinnedIds(initialPins);
          if (currentUser.emailVerified) {
            window.queueMicrotask(() => {
              void setDoc(userDocRef, {
                uid,
                displayName: (currentUser.displayName || 'খতীব').slice(0, 120),
                email: (currentUser.email || '').slice(0, 200),
                hijriOffset: hijriOffsetRef.current,
                pinnedIds: initialPins,
                updatedAt: serverTimestamp(),
              }).catch((err) => {
                if (!isFirestoreOfflineError(err)) {
                  logAndFormatFirestoreError(err, OperationType.CREATE, userPath);
                }
              });
            });
          }
        }
      },
      (error) => {
        if (isFirestoreOfflineError(error)) {
          return;
        }
        const errInfo = buildFirestoreErrorInfo(error, OperationType.GET, userPath);
        console.error('Firestore Error:', JSON.stringify(errInfo));
        if (isFirestorePermissionError(error)) {
          setFatalFirestoreError(new Error(JSON.stringify(errInfo)));
        }
      }
    );

    return unsubscribe;
  }, [authReady, uid]);

  useEffect(() => {
    if (!authReady || !uid) {
      setIsLoadingKhutbas(false);
      return;
    }

    const initiallyOffline = typeof navigator !== 'undefined' && navigator.onLine === false;
    setIsLoadingKhutbas(!initiallyOffline);
    const loadingFallbackTimer = window.setTimeout(() => {
      setIsLoadingKhutbas(false);
    }, 4500);

    const khutbasPath = 'khutbas';
    const q = query(
      collection(db, khutbasPath),
      where('ownerId', '==', uid),
      limit(200)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        window.clearTimeout(loadingFallbackTimer);
        const loaded: Khutba[] = snapshot.docs.map((d) => {
          const data = d.data();
          const starterId = normalizeLegacyStarterId(
            typeof data.starterId === 'string' && data.starterId.length > 0
              ? data.starterId
              : undefined
          );
          const googleDocId = sanitizeGoogleDocId(data.googleDocId);
          return {
            id: d.id,
            ownerId: String(data.ownerId ?? uid),
            title: String(data.title ?? ''),
            category: normalizeLegacyCategory(String(data.category ?? 'জুমুআর খুতবা')),
            khutbaDate: String(data.khutbaDate ?? ''),
            arabicIntro: String(data.arabicIntro ?? ''),
            content: String(data.content ?? ''),
            summary: String(data.summary ?? ''),
            isPinned: Boolean(data.isPinned),
            isStarter: false,
            starterId,
            googleDocId,
            googleDocName: googleDocId ? sanitizeGoogleDocName(data.googleDocName) : undefined,
            isEditedStarter: Boolean(starterId),
            isLocalOnly: false,
            createdAtMs: timestampToMs(data.createdAt),
            updatedAtMs: timestampToMs(data.updatedAt),
          };
        });

        loaded.sort((a, b) => {
          if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
          return b.updatedAtMs - a.updatedAtMs;
        });

        setUserKhutbas(loaded);
        setIsLoadingKhutbas(false);
      },
      (error) => {
        window.clearTimeout(loadingFallbackTimer);
        setIsLoadingKhutbas(false);
        if (isFirestoreOfflineError(error)) {
          return;
        }
        const errInfo = buildFirestoreErrorInfo(error, OperationType.LIST, khutbasPath);
        console.error('Firestore Error:', JSON.stringify(errInfo));
        if (isFirestorePermissionError(error)) {
          setFatalFirestoreError(new Error(JSON.stringify(errInfo)));
        }
      }
    );

    return () => {
      window.clearTimeout(loadingFallbackTimer);
      unsubscribe();
    };
  }, [authReady, uid]);

  const showToast = useCallback((msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  }, []);

  const handleSignIn = async () => {
    try {
      await signInWithGoogleWorkspace();
      needsDocScopeConsentRef.current = false;
      showToast('সফলভাবে সাইন-ইন সম্পন্ন হয়েছে।');
    } catch (err) {
      const code =
        typeof err === 'object' && err && 'code' in err
          ? String((err as { code?: unknown }).code)
          : '';
      const msg = err instanceof Error ? err.message : '';
      if (msg === 'NATIVE_GOOGLE_SIGNIN_UNAVAILABLE') {
        showToast(
          'অ্যান্ড্রয়েড APK-তে সরাসরি Google সাইন-ইন চালু নেই। সব খুতবা ও পিডিএফ এখানেই অফলাইনে সংরক্ষিত থাকবে।'
        );
        return;
      }
      if (code !== 'auth/popup-closed-by-user' && !msg.includes('popup-closed-by-user')) {
        showToast('সাইন-ইন করা যায়নি। অনুগ্রহ করে পপ-আপ অনুমতি দিন এবং পুনরায় চেষ্টা করুন।');
      }
    }
  };

  const handleConnectGoogleDocs = async (forceConsent = false): Promise<boolean> => {
    if (isConnectingGoogleDocs) return Boolean(getWorkspaceAccessToken());
    setIsConnectingGoogleDocs(true);
    try {
      await connectGoogleDocs({
        forceConsent: forceConsent || needsDocScopeConsentRef.current,
      });
      needsDocScopeConsentRef.current = false;
      return true;
    } catch (err) {
      if (err instanceof Error && err.message === 'NATIVE_GOOGLE_SIGNIN_UNAVAILABLE') {
        showToast('অ্যান্ড্রয়েড APK-তে Google Docs সংযোগ চালু নেই; ওয়েব ভার্সনে ব্যবহার করুন।');
      }
      return false;
    } finally {
      setIsConnectingGoogleDocs(false);
    }
  };

  const handleSignOut = async () => {
    await signOutGoogle();
    setOutdatedGoogleDocIds({});
    lastDocCheckRef.current.clear();
    showToast('সাইন-আউট সম্পন্ন হয়েছে।');
  };

  const handleChangeHijriOffset = async (offset: number) => {
    const clamped = Math.max(-2, Math.min(2, Math.trunc(offset)));
    setHijriOffset(clamped);
    try {
      localStorage.setItem(STORAGE_HIJRI_OFFSET_KEY, String(clamped));
    } catch {
      // ignore
    }

    if (user) {
      const userPath = `users/${user.uid}`;
      const writePromise = setDoc(doc(db, 'users', user.uid), {
        uid: user.uid,
        displayName: (user.displayName || 'খতীব').slice(0, 120),
        email: (user.email || '').slice(0, 200),
        hijriOffset: clamped,
        pinnedIds: sanitizePinnedIds(pinnedIds),
        updatedAt: serverTimestamp(),
      });
      let settledInCaller = false;
      writePromise.catch((error) => {
        if (!settledInCaller && !isFirestoreOfflineError(error)) {
          showToast(logAndFormatFirestoreError(error, OperationType.WRITE, userPath));
        }
      });
      try {
        const result = await awaitWriteWithOfflineFallback(writePromise);
        if (result.status === 'synced') {
          settledInCaller = true;
        }
      } catch (error) {
        settledInCaller = true;
        if (!isFirestoreOfflineError(error)) {
          showToast(logAndFormatFirestoreError(error, OperationType.WRITE, userPath));
        }
      }
    }
  };

  // Migrate legacy isPinned flags from older custom Firestore khutbas once if user doc lacks pinnedIds
  useEffect(() => {
    if (!user || remoteHasPinnedFieldRef.current || userKhutbas.length === 0) return;
    const legacyPins = userKhutbas.filter((k) => k.isPinned && !k.starterId).map(getPinKey);
    if (legacyPins.length === 0) return;
    remoteHasPinnedFieldRef.current = true;
    setPinnedIds((prev) => sanitizePinnedIds([...legacyPins, ...prev]));
  }, [user, userKhutbas]);

  const activeSavedKhutbas = user ? userKhutbas : localKhutbas;

  const pinOrderMap = useMemo(() => {
    const map = new Map<string, number>();
    pinnedIds.forEach((id, idx) => map.set(id, idx));
    return map;
  }, [pinnedIds]);

  const allKhutbas = useMemo(() => {
    const overrideByStarterId = new Map<string, Khutba>();
    const customKhutbas: Khutba[] = [];

    for (const item of activeSavedKhutbas) {
      const withPin = { ...item, isPinned: pinOrderMap.has(getPinKey(item)) };
      if (withPin.starterId) {
        const prev = overrideByStarterId.get(withPin.starterId);
        if (!prev || withPin.updatedAtMs >= prev.updatedAtMs) {
          overrideByStarterId.set(withPin.starterId, {
            ...withPin,
            isStarter: false,
            isEditedStarter: true,
          });
        }
      } else {
        customKhutbas.push(withPin);
      }
    }

    customKhutbas.sort((a, b) => b.updatedAtMs - a.updatedAtMs);

    const mergedStarters = STARTER_KHUTBAS.map((starter) => {
      const override = overrideByStarterId.get(starter.id);
      if (override) return override;
      return { ...starter, isPinned: pinOrderMap.has(starter.id) };
    });

    return [...customKhutbas, ...mergedStarters];
  }, [activeSavedKhutbas, pinOrderMap]);

  const pinnedKhutbas = useMemo(() => {
    const byKey = new Map<string, Khutba>();
    for (const item of allKhutbas) {
      byKey.set(getPinKey(item), item);
    }
    const ordered: Khutba[] = [];
    for (const id of pinnedIds) {
      const found = byKey.get(id);
      if (found) ordered.push(found);
    }
    return ordered;
  }, [allKhutbas, pinnedIds]);

  const visibleKhutbas = useMemo(
    () =>
      allKhutbas.filter(
        (item) => isMyWrittenKhutba(item) || item.isPinned || isOccasionCategory(item.category)
      ),
    [allKhutbas]
  );

  const filteredKhutbas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const matched = visibleKhutbas.filter((item) => {
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.content.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q)
        );
      }
      if (activeCategory === 'পিন করা') return item.isPinned;
      if (activeCategory === 'আমার লেখা') return isMyWrittenKhutba(item);
      return item.category === activeCategory;
    });

    return matched.sort((a, b) => {
      if (a.isPinned !== b.isPinned) return a.isPinned ? -1 : 1;
      if (a.isPinned && b.isPinned) {
        return (
          (pinOrderMap.get(getPinKey(a)) ?? MAX_PINNED_KHUTBAS) -
          (pinOrderMap.get(getPinKey(b)) ?? MAX_PINNED_KHUTBAS)
        );
      }
      return 0;
    });
  }, [visibleKhutbas, activeCategory, searchQuery, pinOrderMap]);

  const selectedKhutba = useMemo(() => {
    if (selectedId) {
      const found = visibleKhutbas.find((k) => k.id === selectedId);
      if (found) return found;
    }
    return filteredKhutbas[0] || visibleKhutbas[0] || null;
  }, [visibleKhutbas, filteredKhutbas, selectedId]);

  const selectedGoogleDocId = selectedKhutba?.googleDocId;
  const selectedUpdatedAtMs = selectedKhutba?.updatedAtMs ?? 0;
  const isReadingSelected = editorMode === 'closed' && !showPrayerSchedule && !showPdfLibrary;

  // Quietly check whether the currently opened linked Google Doc has newer edits
  useEffect(() => {
    if (!workspaceAccessToken || !selectedGoogleDocId || !isReadingSelected) return;
    let cancelled = false;

    const checkFreshness = async () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
      const now = Date.now();
      const lastChecked = lastDocCheckRef.current.get(selectedGoogleDocId) ?? 0;
      if (now - lastChecked < 45000) return;
      lastDocCheckRef.current.set(selectedGoogleDocId, now);

      try {
        const meta = await getGoogleDocMetadata(workspaceAccessToken, selectedGoogleDocId);
        if (cancelled) return;
        const modifiedMs = meta.modifiedTime ? new Date(meta.modifiedTime).getTime() : NaN;
        const hasUpdate = !Number.isNaN(modifiedMs) && modifiedMs > selectedUpdatedAtMs + 5000;
        setOutdatedGoogleDocIds((prev) => {
          if (Boolean(prev[selectedGoogleDocId]) === hasUpdate) return prev;
          return { ...prev, [selectedGoogleDocId]: hasUpdate };
        });
      } catch (err) {
        if (err instanceof GoogleDocsApiError && err.code === 'AUTH_EXPIRED') {
          clearWorkspaceAccessToken();
        }
      }
    };

    void checkFreshness();
    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkFreshness();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [workspaceAccessToken, selectedGoogleDocId, selectedUpdatedAtMs, isReadingSelected]);

  const handleGoHome = () => {
    setActiveCategory('আমার লেখা');
    setSearchQuery('');
    setEditorMode('closed');
    setShowPrayerSchedule(false);
    setShowPdfLibrary(false);
    setMobileShowReader(false);
    const firstMine = allKhutbas.find(isMyWrittenKhutba);
    if (firstMine) setSelectedId(firstMine.id);
  };

  const androidNavRef = useRef({
    editorMode,
    isSaving,
    showPrayerSchedule,
    mobileShowReader,
    showPdfLibrary,
    goHome: handleGoHome,
  });
  androidNavRef.current = {
    editorMode,
    isSaving,
    showPrayerSchedule,
    mobileShowReader,
    showPdfLibrary,
    goHome: handleGoHome,
  };

  useEffect(() => {
    if (!Capacitor.isNativePlatform()) return;

    void StatusBar.setOverlaysWebView({ overlay: false }).catch(() => {});
    void StatusBar.setStyle({ style: Style.Dark }).catch(() => {});
    void StatusBar.setBackgroundColor({ color: '#054d16' }).catch(() => {});

    let cancelled = false;
    let removeListener: (() => void) | null = null;
    void CapacitorApp.addListener('backButton', () => {
      const openDialog = document.querySelector('[role="dialog"]');
      if (openDialog) {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
        return;
      }
      const nav = androidNavRef.current;
      if (nav.editorMode !== 'closed') {
        if (!nav.isSaving) {
          setEditorMode('closed');
          setEditingKhutba(null);
        }
        return;
      }
      if (nav.showPrayerSchedule) {
        setShowPrayerSchedule(false);
        setMobileShowReader(false);
        return;
      }
      if (nav.mobileShowReader) {
        setMobileShowReader(false);
        return;
      }
      if (nav.showPdfLibrary) {
        nav.goHome();
        return;
      }
      void CapacitorApp.minimizeApp().catch(() => {});
    }).then((handle) => {
      if (cancelled) {
        void handle.remove();
        return;
      }
      removeListener = () => {
        void handle.remove();
      };
    });

    return () => {
      cancelled = true;
      removeListener?.();
    };
  }, []);

  const handleOpenPdfLibrary = () => {
    setEditorMode('closed');
    setShowPrayerSchedule(false);
    setShowPdfLibrary(true);
    setMobileShowReader(false);
  };

  const handleOpenPrayerSchedule = () => {
    setEditorMode('closed');
    setShowPdfLibrary(false);
    setShowPrayerSchedule(true);
    setMobileShowReader(true);
  };

  const handleOpenOccasion = (category: OccasionCategory) => {
    setEditorMode('closed');
    setShowPrayerSchedule(false);
    setShowPdfLibrary(false);
    setSearchQuery('');
    setActiveCategory(category);
    setMobileShowReader(false);
    const firstMatch = allKhutbas.find((k) => k.category === category);
    if (firstMatch) {
      setSelectedId(firstMatch.id);
    }
  };

  const handleOpenCreateWithOptions = (
    category?: string,
    withTemplate = false,
    openGoogleDocs = false
  ) => {
    const todaySnap = getBangladeshDates(new Date(), hijriOffset);
    const resolvedCategory =
      category ||
      (isOccasionCategory(activeCategory) ? activeCategory : 'জুমুআর খুতবা');

    setShowPrayerSchedule(false);
    setShowPdfLibrary(false);
    setEditingKhutba(null);
    setEditorOpenGoogleDocs(openGoogleDocs);
    setDraftPrefill({
      title: '',
      category: resolvedCategory,
      khutbaDate: `${todaySnap.englishDateBn} · ${todaySnap.hijriDateBn}`.slice(0, 80),
      arabicIntro: '',
      content: withTemplate
        ? `${getArabicIntroForCategory(resolvedCategory)}\n\n${getOutlineForCategory(resolvedCategory)}`
        : '',
      summary: '',
      isPinned: false,
      googleDocId: undefined,
      googleDocName: undefined,
    });
    setEditorSession((n) => n + 1);
    setEditorMode('create');
    setMobileShowReader(true);
  };

  const handleOpenCreate = () => handleOpenCreateWithOptions(undefined, false, false);

  const handleImportFromGoogleDocs = () => handleOpenCreateWithOptions(undefined, false, true);

  const handleCreateForOccasion = (category: OccasionCategory) =>
    handleOpenCreateWithOptions(category, true, false);

  const handleOpenEdit = (khutba: Khutba, openGoogleDocs = false) => {
    setShowPrayerSchedule(false);
    setShowPdfLibrary(false);
    setEditingKhutba(khutba);
    setEditorOpenGoogleDocs(openGoogleDocs);
    setDraftPrefill({
      title: khutba.title,
      category: khutba.category,
      khutbaDate: khutba.khutbaDate,
      arabicIntro: khutba.arabicIntro,
      content: khutba.content,
      summary: khutba.summary,
      isPinned: khutba.isPinned,
      googleDocId: khutba.googleDocId,
      googleDocName: khutba.googleDocName,
    });
    setEditorSession((n) => n + 1);
    setEditorMode('edit');
    setMobileShowReader(true);
  };

  const activeFeatureTab: FeatureTabId = useMemo(() => {
    if (editorMode === 'create') return 'write';
    if (showPrayerSchedule) return 'prayer';
    if (showPdfLibrary) return 'pdf';
    if (activeCategory === 'পিন করা') return 'pinned';
    if (activeCategory === 'জানাযার খুতবা') return 'janazah';
    if (activeCategory === 'ঈদুল ফিতরের খুতবা') return 'eid-fitr';
    if (activeCategory === 'ঈদুল আযহার খুতবা') return 'eid-adha';
    return 'mine';
  }, [editorMode, showPrayerSchedule, showPdfLibrary, activeCategory]);

  const handleSelectFeatureTab = (tab: FeatureTabId) => {
    switch (tab) {
      case 'prayer':
        handleOpenPrayerSchedule();
        break;
      case 'pdf':
        handleOpenPdfLibrary();
        break;
      case 'write':
        handleOpenCreate();
        break;
      case 'pinned': {
        setEditorMode('closed');
        setShowPrayerSchedule(false);
        setShowPdfLibrary(false);
        setSearchQuery('');
        setActiveCategory('পিন করা');
        setMobileShowReader(false);
        if (pinnedKhutbas[0]) setSelectedId(pinnedKhutbas[0].id);
        break;
      }
      case 'mine':
        handleGoHome();
        break;
      case 'janazah':
        handleOpenOccasion('জানাযার খুতবা');
        break;
      case 'eid-fitr':
        handleOpenOccasion('ঈদুল ফিতরের খুতবা');
        break;
      case 'eid-adha':
        handleOpenOccasion('ঈদুল আযহার খুতবা');
        break;
    }
  };

  const handleSaveKhutba = async (rawValues: KhutbaFormValues): Promise<string | null> => {
    const values = sanitizeValues(rawValues);
    const targetStarterId = editingKhutba?.isStarter
      ? editingKhutba.id
      : editingKhutba?.starterId;

    setIsSaving(true);
    try {
      if (user) {
        const existingOverride = targetStarterId
          ? userKhutbas.find((k) => k.starterId === targetStarterId)
          : undefined;

        const existingDoc =
          editorMode === 'edit' && editingKhutba && !editingKhutba.isStarter && !editingKhutba.isLocalOnly
            ? editingKhutba
            : existingOverride;
        const docIdToUpdate = existingDoc?.id;

        if (docIdToUpdate) {
          const path = `khutbas/${docIdToUpdate}`;
          const updatePayload: Record<string, unknown> = {
            title: values.title,
            category: values.category,
            khutbaDate: values.khutbaDate,
            arabicIntro: values.arabicIntro,
            content: values.content,
            summary: values.summary,
            isPinned: values.isPinned,
            updatedAt: serverTimestamp(),
          };
          if (values.googleDocId) {
            updatePayload.googleDocId = values.googleDocId;
            updatePayload.googleDocName = values.googleDocName ?? '';
          } else if (existingDoc?.googleDocId || existingDoc?.googleDocName) {
            updatePayload.googleDocId = '';
            updatePayload.googleDocName = '';
          }

          const writePromise = updateDoc(doc(db, 'khutbas', docIdToUpdate), updatePayload);
          let settledInCaller = false;
          writePromise.catch((error) => {
            if (!settledInCaller && !isFirestoreOfflineError(error)) {
              showToast(logAndFormatFirestoreError(error, OperationType.UPDATE, path));
            }
          });
          try {
            const result = await awaitWriteWithOfflineFallback(writePromise);
            if (result.status === 'synced') settledInCaller = true;
            if (result.status === 'queued') {
              void applyPinState(targetStarterId || docIdToUpdate, values.isPinned, false);
            } else {
              await applyPinState(targetStarterId || docIdToUpdate, values.isPinned, false);
            }
            if (values.googleDocId) {
              const savedDocId = values.googleDocId;
              setOutdatedGoogleDocIds((prev) =>
                prev[savedDocId] ? { ...prev, [savedDocId]: false } : prev
              );
            }
            setSelectedId(docIdToUpdate);
            setEditorMode('closed');
            setEditingKhutba(null);
            showToast(
              result.status === 'queued'
                ? 'অফলাইনে হালনাগাদ সংরক্ষিত হয়েছে — ইন্টারনেট এলে ক্লাউডে সিঙ্ক হবে।'
                : 'খুতবা সফলভাবে হালনাগাদ হয়েছে।'
            );
            return null;
          } catch (error) {
            settledInCaller = true;
            return logAndFormatFirestoreError(error, OperationType.UPDATE, path);
          }
        }

        const path = 'khutbas';
        const newDocRef = doc(collection(db, path));
        const payload: Record<string, unknown> = {
          ownerId: user.uid,
          title: values.title,
          category: values.category,
          khutbaDate: values.khutbaDate,
          arabicIntro: values.arabicIntro,
          content: values.content,
          summary: values.summary,
          isPinned: values.isPinned,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        };
        if (targetStarterId && /^[a-zA-Z0-9_\-]+$/.test(targetStarterId)) {
          payload.starterId = targetStarterId.slice(0, KHUTBA_LIMITS.starterId);
        }
        if (values.googleDocId) {
          payload.googleDocId = values.googleDocId;
          if (values.googleDocName) {
            payload.googleDocName = values.googleDocName;
          }
        }
        const writePromise = setDoc(newDocRef, payload);
        let settledInCaller = false;
        writePromise.catch((error) => {
          if (!settledInCaller && !isFirestoreOfflineError(error)) {
            showToast(logAndFormatFirestoreError(error, OperationType.CREATE, `${path}/${newDocRef.id}`));
          }
        });
        try {
          const result = await awaitWriteWithOfflineFallback(writePromise);
          if (result.status === 'synced') settledInCaller = true;
          if (result.status === 'queued') {
            void applyPinState(targetStarterId || newDocRef.id, values.isPinned, false);
          } else {
            await applyPinState(targetStarterId || newDocRef.id, values.isPinned, false);
          }
          if (values.googleDocId) {
            const savedDocId = values.googleDocId;
            setOutdatedGoogleDocIds((prev) =>
              prev[savedDocId] ? { ...prev, [savedDocId]: false } : prev
            );
          }
          setSelectedId(newDocRef.id);
          if (!targetStarterId) {
            setActiveCategory(isOccasionCategory(values.category) ? values.category : 'আমার লেখা');
          }
          setEditorMode('closed');
          setEditingKhutba(null);
          showToast(
            result.status === 'queued'
              ? 'অফলাইনে সংরক্ষিত হয়েছে — ইন্টারনেট এলে ক্লাউডে সিঙ্ক হবে।'
              : targetStarterId
              ? 'সম্পাদিত খুতবা সংরক্ষিত হয়েছে।'
              : 'নতুন খুতবা সংরক্ষিত হয়েছে।'
          );
          return null;
        } catch (error) {
          settledInCaller = true;
          return logAndFormatFirestoreError(error, OperationType.CREATE, `${path}/${newDocRef.id}`);
        }
      }

      // Guest / offline device-local persistence
      const nowMs = Date.now();
      const existingLocalOverride = targetStarterId
        ? localKhutbas.find((k) => k.starterId === targetStarterId)
        : undefined;
      const localIdToUpdate =
        editorMode === 'edit' && editingKhutba?.isLocalOnly
          ? editingKhutba.id
          : existingLocalOverride?.id;

      let nextLocal: Khutba[];
      let savedId: string;

      if (localIdToUpdate) {
        savedId = localIdToUpdate;
        nextLocal = localKhutbas.map((item) =>
          item.id === localIdToUpdate
            ? {
                ...item,
                ...values,
                isPinned: targetStarterId ? false : values.isPinned,
                isEditedStarter: Boolean(targetStarterId),
                isLocalOnly: true,
                updatedAtMs: nowMs,
              }
            : item
        );
      } else {
        savedId = `local_${nowMs}_${Math.random().toString(36).slice(2, 8)}`;
        const created: Khutba = {
          id: savedId,
          ownerId: 'local',
          ...values,
          isPinned: targetStarterId ? false : values.isPinned,
          isStarter: false,
          starterId: targetStarterId,
          isEditedStarter: Boolean(targetStarterId),
          isLocalOnly: true,
          createdAtMs: nowMs,
          updatedAtMs: nowMs,
        };
        nextLocal = [created, ...localKhutbas];
      }

      if (!persistLocalKhutbas(nextLocal)) {
        return 'ডিভাইসের স্টোরেজ পূর্ণ হয়ে গেছে। ক্লাউডে সংরক্ষণ করতে গুগল সাইন-ইন করুন।';
      }

      setLocalKhutbas(nextLocal);
      await applyPinState(targetStarterId || savedId, values.isPinned, false);
      setSelectedId(savedId);
      if (!targetStarterId) {
        setActiveCategory(isOccasionCategory(values.category) ? values.category : 'আমার লেখা');
      }
      setEditorMode('closed');
      setEditingKhutba(null);
      showToast('এই ডিভাইসে সংরক্ষিত হয়েছে। ক্লাউডে ব্যাকআপ রাখতে গুগল সাইন-ইন করুন।');
      return null;
    } finally {
      setIsSaving(false);
    }
  };

  const handleSyncLocalToCloud = async () => {
    if (!user || localKhutbas.length === 0 || isSyncingLocal) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) {
      showToast('ইন্টারনেট সংযোগ চালু করে তারপর ক্লাউডে আপলোড করুন।');
      return;
    }
    setIsSyncingLocal(true);
    const remaining: Khutba[] = [];
    const localPinSet = new Set(loadLocalPinnedIds());
    const syncedLocalCustomIds: string[] = [];
    const newlyPinnedCloudIds: string[] = [];
    let uploadedCount = 0;
    let lastError: string | null = null;

    try {
      for (const item of localKhutbas) {
        const clean = sanitizeValues({
          title: item.title,
          category: item.category,
          khutbaDate: item.khutbaDate,
          arabicIntro: item.arabicIntro,
          content: item.content,
          summary: item.summary,
          isPinned: item.isPinned,
          googleDocId: item.googleDocId,
          googleDocName: item.googleDocName,
        });
        const existingOverride = item.starterId
          ? userKhutbas.find((k) => k.starterId === item.starterId)
          : undefined;
        const wasPinnedLocally = item.starterId
          ? localPinSet.has(item.starterId)
          : item.isPinned || localPinSet.has(item.id);
        try {
          if (existingOverride) {
            const updatePayload: Record<string, unknown> = {
              title: clean.title,
              category: clean.category,
              khutbaDate: clean.khutbaDate,
              arabicIntro: clean.arabicIntro,
              content: clean.content,
              summary: clean.summary,
              isPinned: wasPinnedLocally,
              updatedAt: serverTimestamp(),
            };
            if (clean.googleDocId) {
              updatePayload.googleDocId = clean.googleDocId;
              updatePayload.googleDocName = clean.googleDocName ?? '';
            }
            const p = updateDoc(doc(db, 'khutbas', existingOverride.id), updatePayload);
            p.catch(() => {});
            await awaitWriteWithOfflineFallback(p, 5000);
            if (item.starterId && wasPinnedLocally && !pinnedIds.includes(item.starterId)) {
              newlyPinnedCloudIds.push(item.starterId);
            }
          } else {
            const payload: Record<string, unknown> = {
              ownerId: user.uid,
              title: clean.title,
              category: clean.category,
              khutbaDate: clean.khutbaDate,
              arabicIntro: clean.arabicIntro,
              content: clean.content,
              summary: clean.summary,
              isPinned: wasPinnedLocally,
              createdAt: serverTimestamp(),
              updatedAt: serverTimestamp(),
            };
            if (item.starterId && /^[a-zA-Z0-9_\-]+$/.test(item.starterId)) {
              payload.starterId = item.starterId.slice(0, KHUTBA_LIMITS.starterId);
            }
            if (clean.googleDocId) {
              payload.googleDocId = clean.googleDocId;
              if (clean.googleDocName) {
                payload.googleDocName = clean.googleDocName;
              }
            }
            const createdRef = doc(collection(db, 'khutbas'));
            const p = setDoc(createdRef, payload);
            p.catch(() => {});
            await awaitWriteWithOfflineFallback(p, 5000);
            if (!item.starterId) {
              syncedLocalCustomIds.push(item.id);
              if (wasPinnedLocally) {
                newlyPinnedCloudIds.push(createdRef.id);
              }
            } else if (wasPinnedLocally && !pinnedIds.includes(item.starterId)) {
              newlyPinnedCloudIds.push(item.starterId);
            }
          }
          uploadedCount += 1;
        } catch (error) {
          remaining.push(item);
          lastError = logAndFormatFirestoreError(error, OperationType.WRITE, 'khutbas');
        }
      }

      setLocalKhutbas(remaining);
      persistLocalKhutbas(remaining);
      if (syncedLocalCustomIds.length > 0) {
        const syncedSet = new Set(syncedLocalCustomIds);
        const prunedLocalPins = Array.from(localPinSet).filter((id) => !syncedSet.has(id));
        if (prunedLocalPins.length !== localPinSet.size) {
          persistLocalPinnedIds(prunedLocalPins);
        }
      }
      if (newlyPinnedCloudIds.length > 0) {
        const mergedPins = sanitizePinnedIds([...newlyPinnedCloudIds, ...pinnedIds]);
        setPinnedIds(mergedPins);
        remoteHasPinnedFieldRef.current = true;
        await setDoc(doc(db, 'users', user.uid), {
          uid: user.uid,
          displayName: (user.displayName || 'খতীব').slice(0, 120),
          email: (user.email || '').slice(0, 200),
          hijriOffset,
          pinnedIds: mergedPins,
          updatedAt: serverTimestamp(),
        }).catch(() => {});
      }

      if (uploadedCount > 0 && remaining.length === 0) {
        showToast(`${toBanglaDigits(uploadedCount)}টি লেখা সফলভাবে ক্লাউডে সংরক্ষিত হয়েছে।`);
      } else if (uploadedCount > 0) {
        showToast(
          `${toBanglaDigits(uploadedCount)}টি আপলোড হয়েছে, ${toBanglaDigits(remaining.length)}টি বাকি আছে।`
        );
      } else if (lastError) {
        showToast(lastError);
      }
    } finally {
      setIsSyncingLocal(false);
    }
  };

  const handleDeleteKhutba = async (khutba: Khutba) => {
    if (khutba.isStarter) return;

    if (khutba.isLocalOnly && !user) {
      const next = localKhutbas.filter((item) => item.id !== khutba.id);
      persistLocalKhutbas(next);
      setLocalKhutbas(next);
      if (!khutba.starterId) {
        await applyPinState(khutba.id, false, false);
      }
      setSelectedId(khutba.starterId || DEFAULT_USER_KHUTBA_ID);
      if (!khutba.starterId) setMobileShowReader(false);
      showToast('খুতবাটি মুছে ফেলা হয়েছে।');
      return;
    }

    if (!user) return;
    const path = `khutbas/${khutba.id}`;
    const deletePromise = deleteDoc(doc(db, 'khutbas', khutba.id));
    let settledInCaller = false;
    deletePromise.catch((error) => {
      if (!settledInCaller && !isFirestoreOfflineError(error)) {
        showToast(logAndFormatFirestoreError(error, OperationType.DELETE, path));
      }
    });
    try {
      const result = await awaitWriteWithOfflineFallback(deletePromise);
      if (result.status === 'synced') settledInCaller = true;
      if (!khutba.starterId) {
        if (result.status === 'queued') {
          void applyPinState(khutba.id, false, false);
        } else {
          await applyPinState(khutba.id, false, false);
        }
      }
      setSelectedId(khutba.starterId || DEFAULT_USER_KHUTBA_ID);
      if (!khutba.starterId) setMobileShowReader(false);
      showToast(
        result.status === 'queued'
          ? 'খুতবাটি মুছে ফেলা হয়েছে (ইন্টারনেট এলে সিঙ্ক হবে)।'
          : 'খুতবাটি মুছে ফেলা হয়েছে।'
      );
    } catch (error) {
      settledInCaller = true;
      showToast(logAndFormatFirestoreError(error, OperationType.DELETE, path));
    }
  };

  const handleResetStarter = async (khutba: Khutba) => {
    const originalId = khutba.starterId;
    if (!originalId) return;

    if (khutba.isLocalOnly && !user) {
      const next = localKhutbas.filter((item) => item.id !== khutba.id);
      persistLocalKhutbas(next);
      setLocalKhutbas(next);
      setSelectedId(originalId);
      setEditorMode('closed');
      setEditingKhutba(null);
      showToast('খুতবাটি মূল সংস্করণে ফিরিয়ে আনা হয়েছে।');
      return;
    }

    if (!user) return;
    const path = `khutbas/${khutba.id}`;
    const resetPromise = deleteDoc(doc(db, 'khutbas', khutba.id));
    let settledInCaller = false;
    resetPromise.catch((error) => {
      if (!settledInCaller && !isFirestoreOfflineError(error)) {
        showToast(logAndFormatFirestoreError(error, OperationType.DELETE, path));
      }
    });
    try {
      const result = await awaitWriteWithOfflineFallback(resetPromise);
      if (result.status === 'synced') settledInCaller = true;
      setSelectedId(originalId);
      setEditorMode('closed');
      setEditingKhutba(null);
      showToast(
        result.status === 'queued'
          ? 'খুতবাটি মূল সংস্করণে ফিরিয়ে আনা হয়েছে (ইন্টারনেট এলে সিঙ্ক হবে)।'
          : 'খুতবাটি মূল সংস্করণে ফিরিয়ে আনা হয়েছে।'
      );
    } catch (error) {
      settledInCaller = true;
      showToast(logAndFormatFirestoreError(error, OperationType.DELETE, path));
    }
  };

  const handleSyncKhutbaFromGoogleDoc = async (khutba: Khutba) => {
    const docId = sanitizeGoogleDocId(khutba.googleDocId);
    if (!docId || syncingGoogleDocId) return;

    let token = getWorkspaceAccessToken();
    let activeUser = auth.currentUser;

    if (!token) {
      const ok = await handleConnectGoogleDocs(needsDocScopeConsentRef.current);
      if (!ok) {
        showToast('Google Docs যুক্ত করা যায়নি। পপ-আপ চালু রেখে আবার চেষ্টা করুন।');
        return;
      }
      token = getWorkspaceAccessToken();
      activeUser = auth.currentUser;
      if (!token) return;
    }

    setSyncingGoogleDocId(khutba.id);
    try {
      const docData = await fetchGoogleDoc(token, docId);
      const cleanContent = docData.content.trim().slice(0, KHUTBA_LIMITS.content);
      const cleanDocName = (docData.title || khutba.googleDocName || '')
        .trim()
        .slice(0, KHUTBA_LIMITS.googleDocName);

      lastDocCheckRef.current.set(docId, Date.now());
      setOutdatedGoogleDocIds((prev) => (prev[docId] ? { ...prev, [docId]: false } : prev));

      if (cleanContent === khutba.content.trim() && cleanDocName === (khutba.googleDocName || '')) {
        showToast('এই খুতবাটি Google Docs-এর সর্বশেষ লেখার সাথে মিল আছে।');
        return;
      }

      if (activeUser && !khutba.isStarter && !khutba.isLocalOnly) {
        const path = `khutbas/${khutba.id}`;
        const writePromise = updateDoc(doc(db, 'khutbas', khutba.id), {
          content: cleanContent,
          googleDocName: cleanDocName,
          updatedAt: serverTimestamp(),
        });
        let settledInCaller = false;
        writePromise.catch((error) => {
          if (!settledInCaller && !isFirestoreOfflineError(error)) {
            showToast(logAndFormatFirestoreError(error, OperationType.UPDATE, path));
          }
        });
        try {
          const result = await awaitWriteWithOfflineFallback(writePromise);
          if (result.status === 'synced') settledInCaller = true;
          showToast(
            result.status === 'queued'
              ? 'Google Docs থেকে আনা হয়েছে — ইন্টারনেট এলে ক্লাউডে সংরক্ষিত হবে।'
              : docData.wasTruncated
              ? 'Google Docs থেকে আপডেট হয়েছে (সর্বোচ্চ সীমায় শেষের কিছু অংশ বাদ পড়েছে)।'
              : 'Google Docs থেকে খুতবা সফলভাবে আপডেট হয়েছে।'
          );
        } catch (error) {
          settledInCaller = true;
          showToast(logAndFormatFirestoreError(error, OperationType.UPDATE, path));
        }
        return;
      }

      if (khutba.isLocalOnly) {
        const nextLocal = localKhutbas.map((item) =>
          item.id === khutba.id
            ? {
                ...item,
                content: cleanContent,
                googleDocName: cleanDocName || undefined,
                updatedAtMs: Date.now(),
              }
            : item
        );
        if (!persistLocalKhutbas(nextLocal)) {
          showToast('ডিভাইসের স্টোরেজ পূর্ণ হয়ে গেছে। ক্লাউডে সংরক্ষণ করতে সাইন-ইন করুন।');
          return;
        }
        setLocalKhutbas(nextLocal);
        showToast(
          docData.wasTruncated
            ? 'Google Docs থেকে আপডেট হয়েছে (সর্বোচ্চ সীমায় শেষের কিছু অংশ বাদ পড়েছে)।'
            : 'Google Docs থেকে খুতবা সফলভাবে আপডেট হয়েছে।'
        );
      }
    } catch (err) {
      if (err instanceof GoogleDocsApiError) {
        if (err.code === 'AUTH_EXPIRED') {
          clearWorkspaceAccessToken();
          showToast('Google Docs সংযোগের মেয়াদ শেষ হয়েছে। অনুগ্রহ করে আবার ‘Docs আপডেট’ চাপুন।');
          return;
        }
        if (err.code === 'INSUFFICIENT_SCOPE') {
          needsDocScopeConsentRef.current = true;
          clearWorkspaceAccessToken();
          showToast('Google Docs পড়ার সম্পূর্ণ অনুমতি প্রয়োজন। আবার ‘Docs আপডেট’ চাপুন।');
          return;
        }
      }
      showToast(formatGoogleDocsError(err));
    } finally {
      setSyncingGoogleDocId(null);
    }
  };

  const applyPinState = async (
    key: string,
    shouldPin: boolean,
    notify: boolean
  ): Promise<void> => {
    if (!VALID_ID_REGEX.test(key)) return;
    const currentlyPinned = pinnedIds.includes(key);
    if (currentlyPinned === shouldPin) return;

    if (shouldPin && pinnedIds.length >= MAX_PINNED_KHUTBAS) {
      showToast('সর্বোচ্চ ১০০টি খুতবা পিন করা যাবে। নতুন পিন করতে আগের একটি সরান।');
      return;
    }

    const prevIds = pinnedIds;
    const nextIds = shouldPin ? [key, ...prevIds] : prevIds.filter((id) => id !== key);

    if (!user) {
      persistLocalPinnedIds(nextIds);
      setPinnedIds(nextIds);
      if (notify) {
        showToast(shouldPin ? 'খুতবাটি পিন করা হয়েছে।' : 'খুতবার পিন সরানো হয়েছে।');
      }
      return;
    }

    setPinnedIds(nextIds);
    remoteHasPinnedFieldRef.current = true;
    const userPath = `users/${user.uid}`;
    const writePromise = setDoc(doc(db, 'users', user.uid), {
      uid: user.uid,
      displayName: (user.displayName || 'খতীব').slice(0, 120),
      email: (user.email || '').slice(0, 200),
      hijriOffset,
      pinnedIds: nextIds,
      updatedAt: serverTimestamp(),
    });
    let settledInCaller = false;
    writePromise.catch((error) => {
      if (!settledInCaller && !isFirestoreOfflineError(error)) {
        setPinnedIds(prevIds);
        showToast(logAndFormatFirestoreError(error, OperationType.WRITE, userPath));
      }
    });
    try {
      const result = await awaitWriteWithOfflineFallback(writePromise);
      if (result.status === 'synced') settledInCaller = true;
      if (notify) {
        showToast(
          result.status === 'queued'
            ? shouldPin
              ? 'খুতবাটি পিন করা হয়েছে (ইন্টারনেট এলে সিঙ্ক হবে)।'
              : 'খুতবার পিন সরানো হয়েছে (ইন্টারনেট এলে সিঙ্ক হবে)।'
            : shouldPin
            ? 'খুতবাটি পিন করা হয়েছে।'
            : 'খুতবার পিন সরানো হয়েছে।'
        );
      }
    } catch (error) {
      settledInCaller = true;
      setPinnedIds(prevIds);
      showToast(logAndFormatFirestoreError(error, OperationType.WRITE, userPath));
    }
  };

  if (fatalFirestoreError) {
    throw fatalFirestoreError;
  }

  const handleTogglePin = async (khutba: Khutba) => {
    const key = getPinKey(khutba);
    await applyPinState(key, !pinnedIds.includes(key), true);
  };

  return (
    <div className="min-h-screen flex flex-col bg-[#F6F5F0] dark:bg-[#0B1210] text-stone-900 dark:text-stone-100 transition-colors">
      <DateBanner
        isDark={isDark}
        onToggleDark={() => setIsDark((prev) => !prev)}
        hijriOffset={hijriOffset}
        onChangeHijriOffset={handleChangeHijriOffset}
        user={user}
        onSignIn={handleSignIn}
        onSignOut={handleSignOut}
        onNewKhutba={handleOpenCreate}
        onImportFromGoogleDocs={handleImportFromGoogleDocs}
        onGoHome={handleGoHome}
        onOpenPdfLibrary={handleOpenPdfLibrary}
        onOpenPrayerSchedule={handleOpenPrayerSchedule}
        onOpenOccasion={handleOpenOccasion}
        userKhutbaCount={activeSavedKhutbas.length}
        onNotify={showToast}
      />

      <FeatureTabBar
        activeTab={activeFeatureTab}
        onSelectTab={handleSelectFeatureTab}
        pinnedCount={pinnedKhutbas.length}
        myWrittenCount={allKhutbas.filter(isMyWrittenKhutba).length}
        pdfBookCount={pdfBookCount}
        janazahCount={allKhutbas.filter((k) => k.category === 'জানাযার খুতবা').length}
        eidFitrCount={allKhutbas.filter((k) => k.category === 'ঈদুল ফিতরের খুতবা').length}
        eidAdhaCount={allKhutbas.filter((k) => k.category === 'ঈদুল আযহার খুতবা').length}
      />

      <PWAInstallButton variant="banner" onNotify={showToast} />

      {user && localKhutbas.length > 0 && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-2">
          <div className="rounded-xl bg-white dark:bg-[#121E1A] border border-emerald-300 dark:border-emerald-700/70 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-xs">
            <p className="text-xs sm:text-sm text-stone-800 dark:text-stone-200">
              সাইন-ইনের আগে এই ডিভাইসে সংরক্ষিত {toBanglaDigits(localKhutbas.length)}টি লেখা রয়েছে।
            </p>
            <button
              type="button"
              onClick={handleSyncLocalToCloud}
              disabled={isSyncingLocal}
              className="min-h-[36px] px-3 rounded-lg bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <CloudUpload className="w-3.5 h-3.5" />
              <span>{isSyncingLocal ? 'আপলোড হচ্ছে...' : 'ক্লাউডে আপলোড করুন'}</span>
            </button>
          </div>
        </div>
      )}

      {statusNotice && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-2">
          <div className="rounded-xl bg-emerald-900 text-white dark:bg-emerald-800 px-4 py-2.5 text-xs sm:text-sm font-medium text-center shadow-sm">
            {statusNotice}
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-12 pt-1">
        {showPdfLibrary ? (
          <Suspense
            fallback={
              <div className="rounded-3xl bg-white dark:bg-[#121E1A] border border-stone-200 dark:border-emerald-900/50 p-12 text-center text-sm text-stone-600 dark:text-stone-300 animate-pulse">
                পিডিএফ রিডার লোড হচ্ছে...
              </div>
            }
          >
            <PdfWorkspace
              user={user}
              authReady={authReady}
              isDark={isDark}
              mobileShowReader={mobileShowReader}
              onChangeMobileShowReader={setMobileShowReader}
              onNotify={showToast}
              onBookCountChange={setPdfBookCount}
              onFatalFirestoreError={setFatalFirestoreError}
            />
          </Suspense>
        ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Khutba List */}
          <div
            className={`lg:col-span-5 xl:col-span-4 ${
              mobileShowReader ? 'hidden lg:block' : 'block'
            }`}
          >
            <KhutbaList
              filteredKhutbas={filteredKhutbas}
              selectedId={
                editorMode === 'closed' && !showPrayerSchedule
                  ? selectedKhutba?.id ?? null
                  : null
              }
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              activeCategory={activeCategory}
              onSelectKhutba={(item) => {
                setSelectedId(item.id);
                setEditorMode('closed');
                setShowPrayerSchedule(false);
                setMobileShowReader(true);
              }}
              onEditKhutba={(item) => handleOpenEdit(item)}
              onCreateForOccasion={handleCreateForOccasion}
              onTogglePin={handleTogglePin}
              onOpenPrayerSchedule={handleOpenPrayerSchedule}
              isLoading={isLoadingKhutbas}
            />
          </div>

          {/* Right Column: Active Khutba Reader, Satkhira Prayer Schedule, or Writer */}
          <div
            className={`lg:col-span-7 xl:col-span-8 ${
              mobileShowReader ? 'block' : 'hidden lg:block'
            }`}
          >
            {editorMode !== 'closed' && draftPrefill ? (
              <KhutbaEditor
                key={`${editingKhutba?.id || 'new'}-${editorSession}`}
                initialValues={draftPrefill}
                isEditing={editorMode === 'edit'}
                isEditingStarter={Boolean(editingKhutba?.isStarter || editingKhutba?.isEditedStarter)}
                canResetStarter={Boolean(editingKhutba?.isEditedStarter)}
                isAuthenticated={Boolean(user)}
                isSaving={isSaving}
                hijriOffset={hijriOffset}
                workspaceAccessToken={workspaceAccessToken}
                isConnectingGoogleDocs={isConnectingGoogleDocs}
                openGoogleDocsInitially={editorOpenGoogleDocs}
                onSignIn={handleSignIn}
                onConnectGoogleDocs={handleConnectGoogleDocs}
                onSave={handleSaveKhutba}
                onResetStarter={
                  editingKhutba?.isEditedStarter
                    ? () => handleResetStarter(editingKhutba)
                    : undefined
                }
                onCancel={() => {
                  setEditorMode('closed');
                  setEditingKhutba(null);
                }}
              />
            ) : showPrayerSchedule ? (
              <SatkhiraPrayerSchedule
                onBack={() => {
                  setShowPrayerSchedule(false);
                  setMobileShowReader(false);
                }}
              />
            ) : selectedKhutba ? (
              <KhutbaReader
                khutba={selectedKhutba}
                fontSize={fontSize}
                onChangeFontSize={handleFontSizeChange}
                isDark={isDark}
                onToggleDark={() => setIsDark((prev) => !prev)}
                onBack={() => setMobileShowReader(false)}
                onTogglePin={handleTogglePin}
                onEdit={(item) => handleOpenEdit(item)}
                onDelete={handleDeleteKhutba}
                onResetStarter={handleResetStarter}
                onSyncGoogleDoc={handleSyncKhutbaFromGoogleDoc}
                isSyncingGoogleDoc={syncingGoogleDocId === selectedKhutba.id}
                hasGoogleDocUpdate={Boolean(
                  selectedKhutba.googleDocId && outdatedGoogleDocIds[selectedKhutba.googleDocId]
                )}
                onImportGoogleDoc={(item) => handleOpenEdit(item, true)}
              />
            ) : null}
          </div>
        </div>
        )}
      </main>

      <OfflineIndicator />
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <KhutbaAppContent />
    </ErrorBoundary>
  );
}
