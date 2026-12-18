import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, Copy, Download, MoreVertical, Share, Smartphone, WifiOff, X } from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant: 'banner' | 'menu';
  onActionComplete?: () => void;
  onNotify?: (msg: string) => void;
}

const DISMISS_KEY = 'khutbatu_zulfikar_pwa_banner_dismissed_v2';

function loadDismissed(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return window.sessionStorage.getItem(DISMISS_KEY) === '1';
  } catch {
    return false;
  }
}

function copyTextFallback(text: string): boolean {
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.className = 'fixed -top-[9999px] left-0 opacity-0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant,
  onActionComplete,
  onNotify,
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuide, setShowGuide] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [dismissed, setDismissed] = useState<boolean>(() => loadDismissed());

  useEffect(() => {
    if (!showGuide) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowGuide(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showGuide]);

  // Automatically suppress once running as an installed standalone app
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const outcome = await install();
      if (outcome === 'accepted') {
        onNotify?.('অ্যাপটি আপনার ফোনের হোম স্ক্রিনে যুক্ত হচ্ছে।');
        onActionComplete?.();
        return;
      }
      if (outcome === 'dismissed') {
        onActionComplete?.();
        return;
      }
    }
    setCopiedLink(false);
    setShowGuide(true);
  };

  const handleCopyLink = async () => {
    const url = typeof window !== 'undefined' ? window.location.href : '';
    if (!url) return;
    let copied = false;
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(url);
        copied = true;
      }
    } catch {
      copied = false;
    }
    if (!copied) {
      copied = copyTextFallback(url);
    }
    if (copied) {
      setCopiedLink(true);
      onNotify?.('অ্যাপের লিংক কপি হয়েছে — এখন Chrome বা Safari-তে পেস্ট করে খুলুন।');
      window.setTimeout(() => setCopiedLink(false), 3000);
    } else {
      onNotify?.('ব্রাউজারের উপরের ঠিকানা (URL) থেকে লিংকটি কপি করে নতুন ট্যাবে খুলুন।');
    }
  };

  const guideModal =
    showGuide && typeof document !== 'undefined'
      ? createPortal(
          <div
            className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 backdrop-blur-xs p-4"
            onClick={() => setShowGuide(false)}
          >
            <div
              role="dialog"
              aria-modal="true"
              aria-labelledby="pwa-install-guide-title"
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl bg-white dark:bg-[#101C16] border border-stone-200 dark:border-emerald-900/60 p-6 shadow-2xl space-y-4 text-stone-900 dark:text-stone-100"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3">
                  <img
                    src="/pwa-192x192.png"
                    alt="খুতবাতু জুলফিকার"
                    className="w-11 h-11 rounded-2xl shadow-xs ring-1 ring-black/10 shrink-0"
                  />
                  <div>
                    <h3
                      id="pwa-install-guide-title"
                      className="font-display text-lg font-bold leading-snug"
                    >
                      ফোনে ইনস্টল করুন
                    </h3>
                    <p className="text-xs text-stone-500 dark:text-stone-400">
                      হোম স্ক্রিন থেকে অ্যাপের মতো খুলুন
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setShowGuide(false)}
                  aria-label="বন্ধ করুন"
                  className="min-w-[36px] min-h-[36px] rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950 flex items-center justify-center cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {isInIframe ? (
                <div className="space-y-3">
                  <p className="text-sm text-stone-700 dark:text-stone-200 leading-relaxed">
                    প্রিভিউ বক্সের ভেতর থেকে ব্রাউজার সরাসরি ইনস্টল করতে দেয় না। নিচের বাটনে চেপে লিংক কপি করুন অথবা উপরের <strong>Open in new tab</strong> বাটন দিয়ে সরাসরি <strong>Chrome</strong> (অ্যান্ড্রয়েড) বা <strong>Safari</strong> (আইফোন) ব্রাউজারে খুলুন।
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyLink()}
                    className="w-full min-h-[42px] px-4 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-emerald-950 dark:hover:bg-emerald-900 border border-stone-200 dark:border-emerald-800/70 text-stone-900 dark:text-stone-100 text-sm font-semibold inline-flex items-center justify-center gap-2 cursor-pointer"
                  >
                    {copiedLink ? (
                      <>
                        <Check className="w-4 h-4 text-emerald-700 dark:text-emerald-300" />
                        <span>লিংক কপি হয়েছে</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-4 h-4 text-emerald-800 dark:text-emerald-300" />
                        <span>লিংক কপি করুন</span>
                      </>
                    )}
                  </button>
                </div>
              ) : isIOS ? (
                <ol className="space-y-2.5 text-sm text-stone-700 dark:text-stone-200 leading-relaxed list-decimal pl-5">
                  <li>
                    Safari ব্রাউজারের নিচে{' '}
                    <span className="inline-flex items-center gap-1 font-semibold">
                      <Share className="w-3.5 h-3.5" /> Share
                    </span>{' '}
                    বাটনে চাপুন।
                  </li>
                  <li>
                    নিচে স্ক্রল করে <strong>Add to Home Screen</strong> নির্বাচন করুন।
                  </li>
                  <li>
                    উপরে ডানদিকে <strong>Add</strong> চাপুন।
                  </li>
                </ol>
              ) : (
                <div className="space-y-3">
                  <ol className="space-y-2.5 text-sm text-stone-700 dark:text-stone-200 leading-relaxed list-decimal pl-5">
                    <li>
                      Chrome ব্রাউজারের উপরে ডানদিকের{' '}
                      <span className="inline-flex items-center font-semibold">
                        <MoreVertical className="w-3.5 h-3.5" />
                      </span>{' '}
                      তিন ডট মেনুতে চাপুন।
                    </li>
                    <li>
                      <strong>Install app</strong> অথবা <strong>Add to Home screen</strong> নির্বাচন করুন।
                    </li>
                    <li>
                      নিশ্চিত করতে <strong>Install</strong> চাপুন — আইকনটি হোম স্ক্রিনে চলে আসবে।
                    </li>
                  </ol>
                  <p className="text-xs text-stone-500 dark:text-stone-400 leading-relaxed">
                    অপশনটি না দেখালে পেজটি একবার রিলোড করে কয়েক সেকেন্ড অপেক্ষা করুন অথবা লাইভ লিংকটি সরাসরি Chrome-এ খুলুন।
                  </p>
                </div>
              )}

              <button
                type="button"
                onClick={() => setShowGuide(false)}
                className="w-full min-h-[44px] rounded-xl bg-[#064A12] hover:bg-emerald-800 text-white text-sm font-semibold cursor-pointer"
              >
                বুঝেছি
              </button>
            </div>
          </div>,
          document.body
        )
      : null;

  if (variant === 'banner') {
    if (dismissed) return guideModal;

    return (
      <>
        <div className="max-w-7xl mx-auto w-full px-4 sm:px-6 lg:px-8 pb-2.5">
          <div className="rounded-2xl bg-[#064A12] dark:bg-emerald-900 text-white px-3 sm:px-4 py-2 flex items-center justify-between gap-2 shadow-xs">
            <div className="flex items-center gap-2.5 min-w-0">
              <span className="hidden sm:flex w-8 h-8 rounded-xl bg-white/15 items-center justify-center shrink-0">
                <Smartphone className="w-4 h-4 text-amber-300" />
              </span>
              <p className="text-xs sm:text-sm font-medium leading-tight">
                {isInstallable
                  ? 'অফলাইনে দ্রুত পড়তে ফোনে রাখুন'
                  : 'ফোনের হোম স্ক্রিনে রাখুন'}
              </p>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => void handleClick()}
                className="min-h-[36px] px-2.5 sm:px-3.5 rounded-xl bg-amber-400 hover:bg-amber-300 text-emerald-950 text-xs font-bold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>অ্যাপ ইনস্টল করুন</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setDismissed(true);
                  try {
                    window.sessionStorage.setItem(DISMISS_KEY, '1');
                  } catch {
                    // ignore
                  }
                }}
                aria-label="বার্তাটি বন্ধ করুন"
                className="min-w-[34px] min-h-[34px] rounded-xl hover:bg-white/15 flex items-center justify-center text-white/90 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>
        {guideModal}
      </>
    );
  }

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        className="w-full min-h-[44px] px-3 rounded-xl hover:bg-stone-100 dark:hover:bg-emerald-950/60 flex items-center justify-between gap-3 text-sm font-semibold text-left cursor-pointer"
      >
        <span className="inline-flex items-center gap-3 min-w-0">
          <span className="w-7 h-7 rounded-lg bg-emerald-100 dark:bg-emerald-900/70 flex items-center justify-center shrink-0">
            <Download className="w-4 h-4 text-emerald-800 dark:text-emerald-200" />
          </span>
          <span className="truncate">ফোনে অ্যাপ ইনস্টল করুন</span>
        </span>
        {isInstallable && (
          <span className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 shrink-0">
            প্রস্তুত
          </span>
        )}
      </button>
      {guideModal}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-4 left-4 right-4 sm:right-auto z-40 rounded-xl bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 px-3.5 py-2.5 text-xs font-semibold shadow-lg inline-flex items-center gap-2"
    >
      <WifiOff className="w-4 h-4 shrink-0" />
      <span>অফলাইন মোড — সংরক্ষিত খুতবা ও পিডিএফ পড়তে পারবেন</span>
    </div>
  );
};
