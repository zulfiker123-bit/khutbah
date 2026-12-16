import React, { useCallback, useEffect, useState } from 'react';
import {
  ExternalLink,
  FileText,
  Link2,
  Loader2,
  RefreshCw,
  Search,
  Unlink,
  X,
} from 'lucide-react';
import {
  GoogleDocContent,
  GoogleDocSummary,
  GoogleDocsApiError,
  extractGoogleDocId,
  fetchGoogleDoc,
  formatDocModifiedTimeBn,
  formatGoogleDocsError,
  getGoogleDocEditUrl,
  listGoogleDocs,
} from '../utils/googleDocs';
import { clearWorkspaceAccessToken } from '../firebase';
import { GoogleSignInButton } from './GoogleSignInButton';

interface GoogleDocsPickerProps {
  accessToken: string | null;
  linkedDocId?: string;
  linkedDocName?: string;
  isConnecting: boolean;
  onConnect: (forceConsent?: boolean) => Promise<boolean>;
  onImportDoc: (doc: GoogleDocContent) => void;
  onUnlinkDoc?: () => void;
  onClose: () => void;
}

export const GoogleDocsPicker: React.FC<GoogleDocsPickerProps> = ({
  accessToken,
  linkedDocId,
  linkedDocName,
  isConnecting,
  onConnect,
  onImportDoc,
  onUnlinkDoc,
  onClose,
}) => {
  const [files, setFiles] = useState<GoogleDocSummary[]>([]);
  const [nextPageToken, setNextPageToken] = useState<string | undefined>(undefined);
  const [searchInput, setSearchInput] = useState('');
  const [activeQuery, setActiveQuery] = useState('');
  const [linkInput, setLinkInput] = useState('');
  const [isLoadingList, setIsLoadingList] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [importingId, setImportingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsScopeConsent, setNeedsScopeConsent] = useState(false);
  const [hasLoadedOnce, setHasLoadedOnce] = useState(false);

  const handleApiError = useCallback((err: unknown) => {
    if (err instanceof GoogleDocsApiError) {
      if (err.code === 'AUTH_EXPIRED') {
        clearWorkspaceAccessToken();
        setFiles([]);
        setNextPageToken(undefined);
        setHasLoadedOnce(false);
        setNeedsScopeConsent(false);
      } else if (err.code === 'INSUFFICIENT_SCOPE') {
        setNeedsScopeConsent(true);
      }
    }
    setErrorMsg(formatGoogleDocsError(err));
  }, []);

  const loadFiles = useCallback(
    async (token: string, query: string, pageToken?: string) => {
      if (pageToken) {
        setIsLoadingMore(true);
      } else {
        setIsLoadingList(true);
        setErrorMsg(null);
        setNeedsScopeConsent(false);
      }
      try {
        const result = await listGoogleDocs(token, {
          searchQuery: query,
          pageToken,
          pageSize: 15,
        });
        setFiles((prev) => (pageToken ? [...prev, ...result.files] : result.files));
        setNextPageToken(result.nextPageToken);
        setHasLoadedOnce(true);
      } catch (err) {
        handleApiError(err);
      } finally {
        setIsLoadingList(false);
        setIsLoadingMore(false);
      }
    },
    [handleApiError]
  );

  useEffect(() => {
    if (!accessToken) {
      setFiles([]);
      setNextPageToken(undefined);
      setHasLoadedOnce(false);
      return;
    }
    void loadFiles(accessToken, activeQuery);
  }, [accessToken, activeQuery, loadFiles]);

  const handleConnectClick = async (forceConsent = false) => {
    setErrorMsg(null);
    setNeedsScopeConsent(false);
    const ok = await onConnect(forceConsent);
    if (!ok) {
      setErrorMsg('Google Docs যুক্ত করা যায়নি। পপ-আপ চালু রেখে আবার চেষ্টা করুন।');
    }
  };

  const handleSelectDoc = async (docId: string) => {
    if (!accessToken || importingId) return;
    setErrorMsg(null);
    setNeedsScopeConsent(false);
    setImportingId(docId);
    try {
      const doc = await fetchGoogleDoc(accessToken, docId);
      onImportDoc(doc);
    } catch (err) {
      handleApiError(err);
    } finally {
      setImportingId(null);
    }
  };

  const handleImportByLink = () => {
    const parsedId = extractGoogleDocId(linkInput);
    if (!parsedId) {
      setErrorMsg('সঠিক Google Docs লিংক দিন (যেমন: docs.google.com/document/d/...)।');
      return;
    }
    setLinkInput('');
    void handleSelectDoc(parsedId);
  };

  const handleRunSearch = () => {
    const next = searchInput.trim();
    if (next === activeQuery && accessToken) {
      void loadFiles(accessToken, next);
    } else {
      setActiveQuery(next);
    }
  };

  return (
    <section
      aria-label="Google Docs থেকে খুতবা আনুন"
      className="rounded-2xl bg-stone-50 dark:bg-[#0B1411] border border-stone-200 dark:border-emerald-900/60 overflow-hidden"
    >
      {/* Header */}
      <div className="px-4 py-3 border-b border-stone-200 dark:border-emerald-900/50 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <FileText className="w-4 h-4 text-[#4285F4] shrink-0" />
          <h3 className="text-xs sm:text-sm font-bold text-stone-900 dark:text-stone-100 truncate">
            Google Docs থেকে খুতবা আনুন
          </h3>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="বন্ধ করুন"
          className="min-w-[36px] min-h-[36px] rounded-lg text-stone-500 hover:bg-stone-200/70 dark:hover:bg-emerald-900/40 inline-flex items-center justify-center shrink-0 cursor-pointer"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      {/* Currently Linked Document Bar */}
      {linkedDocId && (
        <div className="px-4 py-2.5 bg-white dark:bg-[#111C18] border-b border-stone-200 dark:border-emerald-900/50 flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0 text-xs text-stone-700 dark:text-stone-300">
            <span className="text-stone-500 dark:text-stone-400">যুক্ত ফাইল: </span>
            <span className="font-semibold text-stone-900 dark:text-stone-100 break-words">
              {linkedDocName || 'Google Docs ফাইল'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-1.5">
            {accessToken && (
              <button
                type="button"
                onClick={() => void handleSelectDoc(linkedDocId)}
                disabled={importingId !== null}
                className="min-h-[36px] px-2.5 rounded-lg bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${importingId === linkedDocId ? 'animate-spin' : ''}`}
                />
                <span>{importingId === linkedDocId ? 'আনা হচ্ছে...' : 'এখনই আপডেট করুন'}</span>
              </button>
            )}
            <a
              href={getGoogleDocEditUrl(linkedDocId)}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[36px] px-2.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#0B1411] dark:hover:bg-emerald-950 border border-stone-200 dark:border-emerald-900/50 text-stone-800 dark:text-stone-200 text-xs font-medium inline-flex items-center gap-1 whitespace-nowrap"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span>Docs-এ খুলুন</span>
            </a>
            {onUnlinkDoc && (
              <button
                type="button"
                onClick={onUnlinkDoc}
                className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-stone-600 dark:text-stone-400 hover:bg-stone-200/70 dark:hover:bg-emerald-900/40 inline-flex items-center gap-1 whitespace-nowrap cursor-pointer"
              >
                <Unlink className="w-3.5 h-3.5" />
                <span>সংযোগ সরান</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Body */}
      <div className="p-4 space-y-3">
        {!accessToken ? (
          <div className="py-5 px-3 text-center space-y-3.5 max-w-md mx-auto">
            <div className="w-11 h-11 rounded-2xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/60 mx-auto flex items-center justify-center">
              <FileText className="w-5 h-5 text-[#4285F4]" />
            </div>
            <div className="space-y-1.5">
              <h4 className="text-sm sm:text-base font-bold text-stone-900 dark:text-stone-100">
                Google Docs ও Google Drive যুক্ত করুন
              </h4>
              <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed">
                আপনার অনুমতি নিয়ে Google Drive-এর Docs তালিকা দেখা যাবে এবং Google Docs-এ লেখা খুতবা সরাসরি এখানে আনা ও আপডেট করা যাবে। অ্যাপটি শুধু ফাইল পড়বে — আপনার কোনো ফাইল পরিবর্তন বা মুছবে না।
              </p>
            </div>
            {errorMsg && (
              <p className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 rounded-xl px-3 py-2">
                {errorMsg}
              </p>
            )}
            <div className="flex justify-center pt-0.5">
              <GoogleSignInButton
                onClick={() => void handleConnectClick(false)}
                loading={isConnecting}
                label="Google Docs যুক্ত করুন"
              />
            </div>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              নতুন খুতবা লিখতে{' '}
              <a
                href="https://docs.google.com/document/create"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline"
              >
                নতুন Google Doc খুলুন
              </a>
            </p>
          </div>
        ) : (
          <>
            {/* Search & Refresh */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Search className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleRunSearch();
                    }
                  }}
                  placeholder="ফাইলের নাম দিয়ে খুঁজুন..."
                  className="w-full min-h-[42px] pl-9 pr-3 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-xs sm:text-sm text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                />
              </div>
              <button
                type="button"
                onClick={handleRunSearch}
                disabled={isLoadingList}
                className="min-h-[42px] px-3.5 rounded-xl bg-emerald-800 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
              >
                খুঁজুন
              </button>
              <button
                type="button"
                onClick={() => void loadFiles(accessToken, activeQuery)}
                disabled={isLoadingList}
                aria-label="তালিকা রিফ্রেশ করুন"
                title="তালিকা রিফ্রেশ করুন"
                className="min-w-[42px] min-h-[42px] rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-stone-700 dark:text-stone-200 hover:bg-stone-100 dark:hover:bg-emerald-950 inline-flex items-center justify-center shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-4 h-4 ${isLoadingList ? 'animate-spin' : ''}`} />
              </button>
            </div>

            {/* Direct Link Input */}
            <div className="flex items-center gap-2">
              <div className="relative flex-1 min-w-0">
                <Link2 className="w-4 h-4 text-stone-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={linkInput}
                  onChange={(e) => setLinkInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleImportByLink();
                    }
                  }}
                  placeholder="অথবা Google Docs লিংক পেস্ট করুন..."
                  className="w-full min-h-[40px] pl-9 pr-3 rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 text-xs text-stone-900 dark:text-stone-100 focus:outline-none focus:ring-2 focus:ring-emerald-600/40"
                />
              </div>
              <button
                type="button"
                onClick={handleImportByLink}
                disabled={!linkInput.trim() || importingId !== null}
                className="min-h-[40px] px-3 rounded-xl bg-white dark:bg-[#111C18] border border-stone-300 dark:border-emerald-800/70 hover:bg-stone-100 dark:hover:bg-emerald-950 disabled:opacity-50 text-xs font-semibold text-stone-800 dark:text-stone-200 whitespace-nowrap shrink-0 cursor-pointer"
              >
                লিংক থেকে আনুন
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-xl bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900/50 px-3 py-2.5 flex flex-wrap items-center justify-between gap-2 text-xs text-red-700 dark:text-red-200">
                <span>{errorMsg}</span>
                {needsScopeConsent ? (
                  <button
                    type="button"
                    onClick={() => void handleConnectClick(true)}
                    disabled={isConnecting}
                    className="min-h-[34px] px-3 rounded-lg bg-red-700 hover:bg-red-600 text-white font-semibold whitespace-nowrap cursor-pointer"
                  >
                    অনুমতি আবার দিন
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void loadFiles(accessToken, activeQuery)}
                    className="font-semibold underline whitespace-nowrap cursor-pointer"
                  >
                    আবার চেষ্টা করুন
                  </button>
                )}
              </div>
            )}

            {/* Recent Google Docs List */}
            <div className="rounded-xl bg-white dark:bg-[#111C18] border border-stone-200 dark:border-emerald-900/50 overflow-hidden">
              {isLoadingList && files.length === 0 ? (
                <div className="divide-y divide-stone-100 dark:divide-emerald-900/30 p-1">
                  {[0, 1, 2, 3].map((row) => (
                    <div key={row} className="px-3 py-3 flex items-center justify-between gap-3">
                      <div className="space-y-1.5 flex-1">
                        <div className="h-3.5 w-2/3 rounded bg-stone-200 dark:bg-emerald-950 animate-pulse" />
                        <div className="h-2.5 w-1/3 rounded bg-stone-100 dark:bg-emerald-950/60 animate-pulse" />
                      </div>
                      <div className="h-8 w-14 rounded-lg bg-stone-100 dark:bg-emerald-950 animate-pulse" />
                    </div>
                  ))}
                </div>
              ) : hasLoadedOnce && files.length === 0 ? (
                <div className="px-4 py-8 text-center space-y-2">
                  <p className="text-xs sm:text-sm font-medium text-stone-700 dark:text-stone-300">
                    {activeQuery
                      ? `“${activeQuery}” নামে কোনো Google Docs ফাইল পাওয়া যায়নি।`
                      : 'আপনার Google Drive-এ এখনো কোনো Google Docs ফাইল নেই।'}
                  </p>
                  <div className="flex flex-wrap items-center justify-center gap-3 text-xs">
                    {activeQuery && (
                      <button
                        type="button"
                        onClick={() => {
                          setSearchInput('');
                          setActiveQuery('');
                        }}
                        className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline cursor-pointer"
                      >
                        সব ফাইল দেখুন
                      </button>
                    )}
                    <a
                      href="https://docs.google.com/document/create"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline inline-flex items-center gap-1"
                    >
                      <span>নতুন Google Doc তৈরি করুন</span>
                      <ExternalLink className="w-3 h-3" />
                    </a>
                  </div>
                </div>
              ) : (
                <ul className="max-h-72 overflow-y-auto divide-y divide-stone-100 dark:divide-emerald-900/40">
                  {files.map((file) => {
                    const isCurrent = linkedDocId === file.id;
                    const isImporting = importingId === file.id;
                    const modifiedLabel = formatDocModifiedTimeBn(file.modifiedTime);
                    return (
                      <li
                        key={file.id}
                        className="px-3.5 py-2.5 flex items-center justify-between gap-3 hover:bg-stone-50 dark:hover:bg-emerald-950/40 transition-colors"
                      >
                        <div className="min-w-0 flex-1">
                          <p className="text-xs sm:text-sm font-semibold text-stone-900 dark:text-stone-100 truncate">
                            {file.name}
                          </p>
                          <p className="text-[11px] text-stone-500 dark:text-stone-400 truncate">
                            {modifiedLabel}
                            {isCurrent ? (modifiedLabel ? ' · যুক্ত আছে' : 'যুক্ত আছে') : ''}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => void handleSelectDoc(file.id)}
                          disabled={importingId !== null}
                          className={`min-h-[38px] px-3 rounded-lg text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap shrink-0 disabled:opacity-50 transition-colors cursor-pointer ${
                            isCurrent
                              ? 'bg-emerald-800 hover:bg-emerald-700 text-white'
                              : 'bg-stone-100 hover:bg-stone-200 dark:bg-[#0B1411] dark:hover:bg-emerald-900/60 text-stone-900 dark:text-stone-100 border border-stone-200 dark:border-emerald-900/50'
                          }`}
                        >
                          {isImporting ? (
                            <>
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              <span>আনছে...</span>
                            </>
                          ) : (
                            <span>{isCurrent ? 'আপডেট' : 'আনুন'}</span>
                          )}
                        </button>
                      </li>
                    );
                  })}
                </ul>
              )}

              {nextPageToken && (
                <div className="p-2 border-t border-stone-100 dark:border-emerald-900/40 text-center">
                  <button
                    type="button"
                    onClick={() => void loadFiles(accessToken, activeQuery, nextPageToken)}
                    disabled={isLoadingMore}
                    className="min-h-[38px] px-4 rounded-lg text-xs font-semibold text-emerald-800 dark:text-emerald-300 hover:bg-stone-100 dark:hover:bg-emerald-950/60 inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    {isLoadingMore && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                    <span>{isLoadingMore ? 'লোড হচ্ছে...' : 'আরও ফাইল দেখুন'}</span>
                  </button>
                </div>
              )}
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-stone-500 dark:text-stone-400">
              <span>একবার আনলে ফাইলটি এই খুতবার সাথে যুক্ত থাকবে — পরে Docs-এ লিখলে এক ট্যাপেই আপডেট হবে।</span>
              <a
                href="https://docs.google.com/document/create"
                target="_blank"
                rel="noopener noreferrer"
                className="font-semibold text-emerald-800 dark:text-emerald-300 hover:underline inline-flex items-center gap-1 whitespace-nowrap"
              >
                <span>নতুন Doc লিখুন</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </>
        )}
      </div>
    </section>
  );
};
