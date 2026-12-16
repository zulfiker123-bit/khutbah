import React, { useEffect, useMemo, useState } from 'react';
import { User, onAuthStateChanged, signInWithPopup, signOut } from 'firebase/auth';
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDoc,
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
  db,
  googleProvider,
  handleFirestoreError,
} from './firebase';
import { Khutba, KhutbaFormValues } from './types';
import { STARTER_KHUTBAS } from './data/starterKhutbas';
import { DateBanner } from './components/DateBanner';
import { KhutbaList } from './components/KhutbaList';
import { KhutbaReader } from './components/KhutbaReader';
import { KhutbaEditor } from './components/KhutbaEditor';
import { SatkhiraPrayerSchedule } from './components/SatkhiraPrayerSchedule';
import { ErrorBoundary } from './components/ErrorBoundary';
import { getBangladeshDates } from './utils/bdCalendar';

const STORAGE_THEME_KEY = 'khutbatu_zulfikar_theme';
const STORAGE_FONT_KEY = 'khutbatu_zulfikar_font_size';
const STORAGE_HIJRI_OFFSET_KEY = 'khutbatu_zulfikar_hijri_offset';

function timestampToMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

function KhutbaAppContent() {
  const [user, setUser] = useState<User | null>(null);
  const [authReady, setAuthReady] = useState(false);

  const [userKhutbas, setUserKhutbas] = useState<Khutba[]>([]);
  const [isLoadingKhutbas, setIsLoadingKhutbas] = useState(false);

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

  const [searchQuery, setSearchQuery] = useState('');
  const [activeCategory, setActiveCategory] = useState('সূচীপত্র');

  const [selectedId, setSelectedId] = useState<string | null>('khutbatul-islam-01');
  const [mobileShowReader, setMobileShowReader] = useState(false);
  const [showPrayerSchedule, setShowPrayerSchedule] = useState(false);

  const [editorMode, setEditorMode] = useState<'closed' | 'create' | 'edit'>('closed');
  const [editingKhutba, setEditingKhutba] = useState<Khutba | null>(null);
  const [draftPrefill, setDraftPrefill] = useState<KhutbaFormValues | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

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

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (nextUser) => {
      setUser(nextUser);
      setAuthReady(true);

      if (nextUser) {
        try {
          const userDocRef = doc(db, 'users', nextUser.uid);
          const snap = await getDoc(userDocRef);
          if (snap.exists()) {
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
          } else {
            await setDoc(userDocRef, {
              uid: nextUser.uid,
              displayName: (nextUser.displayName || 'খতীব').slice(0, 120),
              email: (nextUser.email || '').slice(0, 200),
              hijriOffset,
              updatedAt: serverTimestamp(),
            });
          }
        } catch (err) {
          console.error('User profile sync error:', err);
        }
      } else {
        setUserKhutbas([]);
      }
    });
    return unsub;
  }, []);

  const uid = user?.uid;
  useEffect(() => {
    if (!authReady || !uid) {
      setIsLoadingKhutbas(false);
      return;
    }

    setIsLoadingKhutbas(true);
    const khutbasPath = 'khutbas';
    const q = query(
      collection(db, khutbasPath),
      where('ownerId', '==', uid),
      limit(100)
    );

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const loaded: Khutba[] = snapshot.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            ownerId: String(data.ownerId ?? uid),
            title: String(data.title ?? ''),
            category: String(data.category ?? 'জুমুআর খুতবা'),
            khutbaDate: String(data.khutbaDate ?? ''),
            arabicIntro: String(data.arabicIntro ?? ''),
            content: String(data.content ?? ''),
            summary: String(data.summary ?? ''),
            isPinned: Boolean(data.isPinned),
            isStarter: false,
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
        setIsLoadingKhutbas(false);
        handleFirestoreError(error, OperationType.LIST, khutbasPath);
      }
    );

    return unsubscribe;
  }, [authReady, uid]);

  const showToast = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? null : prev));
    }, 3500);
  };

  const handleSignIn = async () => {
    try {
      await signInWithPopup(auth, googleProvider);
      showToast('সফলভাবে সাইন-ইন সম্পন্ন হয়েছে।');
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (!msg.includes('popup-closed-by-user')) {
        showToast('সাইন-ইন করা যায়নি। অনুগ্রহ করে পপ-আপ অনুমতি দিন এবং পুনরায় চেষ্টা করুন।');
      }
    }
  };

  const handleSignOut = async () => {
    await signOut(auth);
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
      try {
        await setDoc(doc(db, 'users', user.uid), {
          uid: user.uid,
          displayName: (user.displayName || 'খতীব').slice(0, 120),
          email: (user.email || '').slice(0, 200),
          hijriOffset: clamped,
          updatedAt: serverTimestamp(),
        });
      } catch (error) {
        handleFirestoreError(error, OperationType.WRITE, userPath);
      }
    }
  };

  const allKhutbas = useMemo(() => [...userKhutbas, ...STARTER_KHUTBAS], [userKhutbas]);

  const filteredKhutbas = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return allKhutbas.filter((item) => {
      if (q) {
        return (
          item.title.toLowerCase().includes(q) ||
          item.category.toLowerCase().includes(q) ||
          item.content.toLowerCase().includes(q) ||
          item.summary.toLowerCase().includes(q)
        );
      }
      if (activeCategory === 'সূচীপত্র') return true;
      if (activeCategory === 'আমার লেখা') return !item.isStarter;
      return item.category === activeCategory;
    });
  }, [allKhutbas, activeCategory, searchQuery]);

  const selectedKhutba = useMemo(() => {
    if (selectedId) {
      const found = allKhutbas.find((k) => k.id === selectedId);
      if (found) return found;
    }
    return filteredKhutbas[0] || allKhutbas[0];
  }, [allKhutbas, filteredKhutbas, selectedId]);

  const handleGoHome = () => {
    setActiveCategory('সূচীপত্র');
    setSearchQuery('');
    setEditorMode('closed');
    setShowPrayerSchedule(false);
    setMobileShowReader(false);
  };

  const handleOpenPrayerSchedule = () => {
    setEditorMode('closed');
    setShowPrayerSchedule(true);
    setMobileShowReader(true);
  };

  const handleOpenCreate = () => {
    const todaySnap = getBangladeshDates(new Date(), hijriOffset);
    setShowPrayerSchedule(false);
    setEditingKhutba(null);
    setDraftPrefill({
      title: '',
      category:
        activeCategory !== 'সূচীপত্র' && activeCategory !== 'আমার লেখা'
          ? activeCategory
          : 'জুমুআর খুতবা',
      khutbaDate: `${todaySnap.englishDateBn} · ${todaySnap.hijriDateBn}`.slice(0, 80),
      arabicIntro: '',
      content: '',
      summary: '',
      isPinned: false,
    });
    setEditorMode('create');
    setMobileShowReader(true);
  };

  const handleOpenEdit = (khutba: Khutba) => {
    setEditingKhutba(khutba);
    setDraftPrefill({
      title: khutba.title,
      category: khutba.category,
      khutbaDate: khutba.khutbaDate,
      arabicIntro: khutba.arabicIntro,
      content: khutba.content,
      summary: khutba.summary,
      isPinned: khutba.isPinned,
    });
    setEditorMode('edit');
    setMobileShowReader(true);
  };

  const handleDuplicateToLibrary = (starter: Khutba) => {
    setEditingKhutba(null);
    setDraftPrefill({
      title: `${starter.title} (কপি)`.slice(0, 200),
      category: starter.category.slice(0, 80),
      khutbaDate: starter.khutbaDate.slice(0, 80),
      arabicIntro: starter.arabicIntro.slice(0, 4000),
      content: starter.content.slice(0, 50000),
      summary: starter.summary.slice(0, 500),
      isPinned: false,
    });
    setEditorMode('create');
    setMobileShowReader(true);
  };

  const handleSaveKhutba = async (values: KhutbaFormValues) => {
    if (!user) return;
    setIsSaving(true);
    try {
      if (editorMode === 'edit' && editingKhutba && !editingKhutba.isStarter) {
        const path = `khutbas/${editingKhutba.id}`;
        try {
          await updateDoc(doc(db, 'khutbas', editingKhutba.id), {
            title: values.title,
            category: values.category,
            khutbaDate: values.khutbaDate,
            arabicIntro: values.arabicIntro,
            content: values.content,
            summary: values.summary,
            isPinned: values.isPinned,
            updatedAt: serverTimestamp(),
          });
          setSelectedId(editingKhutba.id);
          setEditorMode('closed');
          showToast('খুতবা সফলভাবে হালনাগাদ হয়েছে।');
        } catch (error) {
          handleFirestoreError(error, OperationType.UPDATE, path);
        }
      } else {
        const path = 'khutbas';
        try {
          const docRef = await addDoc(collection(db, path), {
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
          });
          setSelectedId(docRef.id);
          setActiveCategory(values.category);
          setEditorMode('closed');
          showToast('নতুন খুতবা সংরক্ষিত হয়েছে।');
        } catch (error) {
          handleFirestoreError(error, OperationType.CREATE, path);
        }
      }
    } finally {
      setIsSaving(false);
    }
  };

  const handleDeleteKhutba = async (khutba: Khutba) => {
    if (!user || khutba.isStarter) return;
    const path = `khutbas/${khutba.id}`;
    try {
      await deleteDoc(doc(db, 'khutbas', khutba.id));
      setSelectedId(STARTER_KHUTBAS[0].id);
      setMobileShowReader(false);
      showToast('খুতবাটি মুছে ফেলা হয়েছে।');
    } catch (error) {
      handleFirestoreError(error, OperationType.DELETE, path);
    }
  };

  const handleTogglePin = async (khutba: Khutba) => {
    if (!user || khutba.isStarter) return;
    const path = `khutbas/${khutba.id}`;
    try {
      await updateDoc(doc(db, 'khutbas', khutba.id), {
        isPinned: !khutba.isPinned,
        updatedAt: serverTimestamp(),
      });
    } catch (error) {
      handleFirestoreError(error, OperationType.UPDATE, path);
    }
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
        onGoHome={handleGoHome}
        onOpenPrayerSchedule={handleOpenPrayerSchedule}
        userKhutbaCount={userKhutbas.length}
      />

      {statusNotice && (
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-2">
          <div className="rounded-xl bg-emerald-900 text-white dark:bg-emerald-800 px-4 py-2.5 text-xs sm:text-sm font-medium text-center shadow-sm">
            {statusNotice}
          </div>
        </div>
      )}

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 pb-12 pt-1">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left Column: Khutbatul Islam Style 7-Section Index & Category Drill-down */}
          <div
            className={`lg:col-span-5 xl:col-span-4 ${
              mobileShowReader ? 'hidden lg:block' : 'block'
            }`}
          >
            <KhutbaList
              allKhutbas={allKhutbas}
              filteredKhutbas={filteredKhutbas}
              selectedId={
                editorMode === 'closed' && !showPrayerSchedule
                  ? selectedKhutba?.id ?? null
                  : null
              }
              searchQuery={searchQuery}
              onSearchChange={setSearchQuery}
              activeCategory={activeCategory}
              onCategoryChange={setActiveCategory}
              onSelectKhutba={(item) => {
                setSelectedId(item.id);
                setEditorMode('closed');
                setShowPrayerSchedule(false);
                setMobileShowReader(true);
              }}
              onTogglePin={handleTogglePin}
              onOpenPrayerSchedule={handleOpenPrayerSchedule}
              isPrayerActive={showPrayerSchedule && editorMode === 'closed'}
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
                key={editingKhutba?.id || 'new-khutba'}
                initialValues={draftPrefill}
                isEditing={editorMode === 'edit'}
                isAuthenticated={Boolean(user)}
                isSaving={isSaving}
                hijriOffset={hijriOffset}
                onSignIn={handleSignIn}
                onSave={handleSaveKhutba}
                onCancel={() => {
                  setEditorMode('closed');
                  setEditingKhutba(null);
                }}
              />
            ) : showPrayerSchedule ? (
              <SatkhiraPrayerSchedule onBack={() => setMobileShowReader(false)} />
            ) : selectedKhutba ? (
              <KhutbaReader
                khutba={selectedKhutba}
                fontSize={fontSize}
                onChangeFontSize={handleFontSizeChange}
                isDark={isDark}
                onToggleDark={() => setIsDark((prev) => !prev)}
                onBack={() => setMobileShowReader(false)}
                onEdit={handleOpenEdit}
                onDelete={handleDeleteKhutba}
                onDuplicateToLibrary={handleDuplicateToLibrary}
              />
            ) : null}
          </div>
        </div>
      </main>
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
