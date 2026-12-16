import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeLockSentinelLike {
  released: boolean;
  release: () => Promise<void>;
  addEventListener?: (type: string, listener: () => void) => void;
}

export function useWakeLock(autoEnable = false) {
  const [isSupported] = useState<boolean>(
    typeof navigator !== 'undefined' && 'wakeLock' in navigator
  );
  const [isActive, setIsActive] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const sentinelRef = useRef<WakeLockSentinelLike | null>(null);
  const shouldKeepAwakeRef = useRef<boolean>(autoEnable);

  const requestLock = useCallback(async () => {
    if (typeof navigator === 'undefined' || !('wakeLock' in navigator)) {
      setErrorMessage('এই ব্রাউজারে স্ক্রিন চালু রাখার সুবিধা সমর্থিত নয়');
      setIsActive(false);
      return false;
    }

    try {
      const navWithWakeLock = navigator as Navigator & {
        wakeLock: { request: (type: 'screen') => Promise<WakeLockSentinelLike> };
      };
      const sentinel = await navWithWakeLock.wakeLock.request('screen');
      sentinelRef.current = sentinel;
      shouldKeepAwakeRef.current = true;
      setIsActive(true);
      setErrorMessage(null);

      sentinel.addEventListener?.('release', () => {
        setIsActive(false);
      });
      return true;
    } catch {
      setIsActive(false);
      setErrorMessage('ডিসপ্লে অন রাখতে অনুমতি প্রয়োজন বা ব্রাউজার সীমাবদ্ধতা রয়েছে');
      return false;
    }
  }, []);

  const releaseLock = useCallback(async () => {
    shouldKeepAwakeRef.current = false;
    if (sentinelRef.current && !sentinelRef.current.released) {
      try {
        await sentinelRef.current.release();
      } catch {
        // Ignore release errors
      }
    }
    sentinelRef.current = null;
    setIsActive(false);
  }, []);

  const toggleLock = useCallback(async () => {
    if (isActive) {
      await releaseLock();
    } else {
      await requestLock();
    }
  }, [isActive, releaseLock, requestLock]);

  useEffect(() => {
    if (autoEnable) {
      shouldKeepAwakeRef.current = true;
      requestLock();
    }
    return () => {
      if (sentinelRef.current && !sentinelRef.current.released) {
        sentinelRef.current.release().catch(() => {});
      }
      sentinelRef.current = null;
    };
  }, [autoEnable, requestLock]);

  useEffect(() => {
    const handleVisibility = () => {
      if (document.visibilityState === 'visible' && shouldKeepAwakeRef.current) {
        requestLock();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => document.removeEventListener('visibilitychange', handleVisibility);
  }, [requestLock]);

  return {
    isSupported,
    isActive,
    errorMessage,
    requestLock,
    releaseLock,
    toggleLock,
  };
}
