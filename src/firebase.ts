import { Capacitor } from '@capacitor/core';
import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  User,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import {
  Firestore,
  doc,
  getDocFromServer,
  getFirestore,
  initializeFirestore,
  memoryLocalCache,
  persistentLocalCache,
  persistentMultipleTabManager,
  setLogLevel,
} from 'firebase/firestore';
import firebaseConfig from '../firebase-applet-config.json';

const isBrowser = typeof window !== 'undefined';

// Suppress Firestore's noisy internal console.error on single transient mobile/offline
// transport drops; all real errors (permissions, quota, invalid config, missing index)
// remain logged via structured console.error handlers across the app.
if (isBrowser) {
  setLogLevel('silent');
}

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);

function createFirestoreInstance(): Firestore {
  const databaseId = firebaseConfig.firestoreDatabaseId;
  if (!isBrowser) {
    return getFirestore(app, databaseId);
  }

  try {
    return initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
        experimentalLongPollingOptions: {
          // Close hanging GET polls before strict mobile/proxy NATs drop idle sockets at ~30s.
          timeoutSeconds: 20,
        },
        localCache: persistentLocalCache({
          tabManager: persistentMultipleTabManager(),
        }),
      },
      databaseId
    );
  } catch {
    try {
      return initializeFirestore(
        app,
        {
          experimentalForceLongPolling: true,
          experimentalLongPollingOptions: {
            timeoutSeconds: 20,
          },
          localCache: memoryLocalCache(),
        },
        databaseId
      );
    } catch {
      return getFirestore(app, databaseId);
    }
  }
}

export const db: Firestore = createFirestoreInstance();
export const auth = getAuth(app);

// Strictly read-only Google Workspace scopes for browsing & reading Google Docs.
export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/documents.readonly',
  'https://www.googleapis.com/auth/drive.metadata.readonly',
] as const;

export const SCOPES: readonly string[] = WORKSPACE_SCOPES;

function buildGoogleProvider(options?: { forceConsent?: boolean; loginHint?: string | null }) {
  const provider = new GoogleAuthProvider();
  for (const scope of WORKSPACE_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    include_granted_scopes: 'true',
  };
  if (options?.forceConsent) {
    params.prompt = 'consent';
  }
  if (options?.loginHint) {
    params.login_hint = options.loginHint;
  }
  provider.setCustomParameters(params);
  return provider;
}

export const googleProvider = buildGoogleProvider();

// Access token is kept strictly in memory (never in localStorage or sessionStorage).
let cachedWorkspaceToken: string | null = null;
let isWorkspaceSigningIn = false;
const workspaceTokenListeners = new Set<(token: string | null) => void>();

function notifyWorkspaceTokenListeners() {
  for (const listener of workspaceTokenListeners) {
    listener(cachedWorkspaceToken);
  }
}

export function getWorkspaceAccessToken(): string | null {
  return cachedWorkspaceToken;
}

export function setWorkspaceAccessToken(token: string | null): void {
  if (cachedWorkspaceToken === token) return;
  cachedWorkspaceToken = token;
  notifyWorkspaceTokenListeners();
}

export function clearWorkspaceAccessToken(): void {
  setWorkspaceAccessToken(null);
}

export function subscribeWorkspaceToken(listener: (token: string | null) => void): () => void {
  workspaceTokenListeners.add(listener);
  listener(cachedWorkspaceToken);
  return () => {
    workspaceTokenListeners.delete(listener);
  };
}

if (isBrowser) {
  onAuthStateChanged(auth, (user) => {
    if (!user && !isWorkspaceSigningIn) {
      clearWorkspaceAccessToken();
    }
  });
}

export async function signInWithGoogleWorkspace(options?: {
  forceConsent?: boolean;
  loginHint?: string | null;
}): Promise<{ user: User; accessToken: string | null }> {
  if (Capacitor.isNativePlatform()) {
    throw new Error('NATIVE_GOOGLE_SIGNIN_UNAVAILABLE');
  }
  isWorkspaceSigningIn = true;
  try {
    const provider =
      options?.forceConsent || options?.loginHint ? buildGoogleProvider(options) : googleProvider;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    const accessToken = credential?.accessToken ?? null;
    if (accessToken) {
      setWorkspaceAccessToken(accessToken);
    }
    return { user: result.user, accessToken };
  } finally {
    isWorkspaceSigningIn = false;
  }
}

export async function connectGoogleDocs(options?: {
  forceConsent?: boolean;
}): Promise<{ user: User; accessToken: string }> {
  const { user, accessToken } = await signInWithGoogleWorkspace({
    forceConsent: options?.forceConsent,
    loginHint: auth.currentUser?.email ?? null,
  });
  if (!accessToken) {
    throw new Error('GOOGLE_NO_ACCESS_TOKEN');
  }
  return { user, accessToken };
}

export async function signOutGoogle(): Promise<void> {
  clearWorkspaceAccessToken();
  await firebaseSignOut(auth);
}

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function isFirestoreOfflineError(error: unknown): boolean {
  if (!error) return false;
  const code = typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : '';
  const message = error instanceof Error ? error.message : String(error);
  return (
    code === 'unavailable' ||
    code === 'failed-precondition' && /offline/i.test(message) ||
    /client is offline|could not reach cloud firestore|network|unavailable/i.test(message)
  );
}

export function isFirestorePermissionError(error: unknown): boolean {
  if (!error) return false;
  const code = typeof error === 'object' && 'code' in error ? String((error as { code?: unknown }).code) : '';
  const message = error instanceof Error ? error.message : String(error);
  return code === 'permission-denied' || /permission-denied|insufficient permissions/i.test(message);
}

export function buildFirestoreErrorInfo(
  error: unknown,
  operationType: OperationType,
  path: string | null
): FirestoreErrorInfo {
  return {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo = buildFirestoreErrorInfo(error, operationType, path);
  const serialized = JSON.stringify(errInfo);
  console.error('Firestore Error: ', serialized);
  throw new Error(serialized);
}

/**
 * With persistent local cache enabled, Firestore writes resolve only after the
 * server acknowledges them. When offline, the write is queued safely in IndexedDB
 * immediately, so we return `'queued'` instead of blocking the UI indefinitely.
 */
export async function awaitWriteWithOfflineFallback<T>(
  writePromise: Promise<T>,
  timeoutMs = 5000
): Promise<{ status: 'synced'; value: T } | { status: 'queued' }> {
  if (isBrowser && navigator.onLine === false) {
    return { status: 'queued' };
  }

  let timerId: number | undefined;
  try {
    const outcome = await Promise.race<
      { status: 'synced'; value: T } | { status: 'queued' }
    >([
      writePromise.then((value) => ({ status: 'synced' as const, value })),
      new Promise<{ status: 'queued' }>((resolve) => {
        timerId = window.setTimeout(() => resolve({ status: 'queued' }), timeoutMs);
      }),
    ]);
    return outcome;
  } finally {
    if (timerId !== undefined) {
      window.clearTimeout(timerId);
    }
  }
}

let connectionCheckDone = false;
let connectionCheckInFlight = false;
let connectionCheckTimer: number | undefined;

type ReachabilityStatus = 'ok' | 'invalid' | 'unreachable';

async function probeFirestoreReachability(): Promise<ReachabilityStatus> {
  if (!isBrowser || navigator.onLine === false) return 'unreachable';
  const controller = new AbortController();
  const timeoutId = window.setTimeout(() => controller.abort(), 5000);
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
      firebaseConfig.projectId
    )}/databases/${encodeURIComponent(
      firebaseConfig.firestoreDatabaseId
    )}/documents/test/connection?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const response = await fetch(url, { signal: controller.signal, cache: 'no-store' });
    // 400/404 indicates an invalid project, database ID, or API key configuration.
    if (response.status === 400 || response.status === 404) {
      return 'invalid';
    }
    // 200/403 (and other HTTP responses) prove the backend is reachable and rules are active.
    return 'ok';
  } catch {
    return 'unreachable';
  } finally {
    window.clearTimeout(timeoutId);
  }
}

export async function testConnection(): Promise<void> {
  if (connectionCheckDone || connectionCheckInFlight) return;
  if (isBrowser && navigator.onLine === false) return;
  connectionCheckInFlight = true;

  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
    connectionCheckDone = true;
  } catch (error) {
    if (isFirestorePermissionError(error)) {
      connectionCheckDone = true;
      return;
    }
    if (
      isFirestoreOfflineError(error) ||
      (error instanceof Error && error.message.includes('the client is offline'))
    ) {
      const status = await probeFirestoreReachability();
      if (status === 'invalid') {
        connectionCheckDone = true;
        console.error('Please check your Firebase configuration.');
      } else {
        console.warn('Cloud Firestore is temporarily unreachable; operating in offline mode.');
      }
    }
  } finally {
    connectionCheckInFlight = false;
  }
}

function scheduleConnectionCheck(delayMs: number): void {
  if (!isBrowser || connectionCheckDone || navigator.onLine === false) return;
  if (document.visibilityState === 'hidden') return;
  if (connectionCheckTimer !== undefined) {
    window.clearTimeout(connectionCheckTimer);
  }
  connectionCheckTimer = window.setTimeout(() => {
    connectionCheckTimer = undefined;
    if (!connectionCheckDone && navigator.onLine !== false && document.visibilityState !== 'hidden') {
      void testConnection();
    }
  }, delayMs);
}

if (isBrowser) {
  // Firestore natively manages online/offline network recovery via BrowserConnectivityMonitor;
  // avoid manual disableNetwork/enableNetwork calls that race with its stream restarts.
  if (document.readyState === 'complete') {
    scheduleConnectionCheck(1200);
  } else {
    window.addEventListener('load', () => scheduleConnectionCheck(1200), { once: true });
  }

  window.addEventListener('online', () => {
    scheduleConnectionCheck(2000);
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') {
      scheduleConnectionCheck(1500);
    }
  });
}
