import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider } from 'firebase/auth';
import { getFirestore, initializeFirestore, enableNetwork, doc, getDocFromServer, setLogLevel } from 'firebase/firestore';
import { getStorage } from 'firebase/storage';
import firebaseProjectConfig from '../../firebase-applet-config.json';

// Silence internal Firestore SDK diagnostic logs
try {
  setLogLevel('silent');
} catch {}

// Filter benign internal Firestore SDK stream disconnect messages from triggering application error overlays
if (typeof window !== 'undefined' && window.console && window.console.error) {
  const origConsoleError = window.console.error;
  window.console.error = function (...args: any[]) {
    const fullText = args.map(a => (typeof a === 'string' ? a : (a instanceof Error ? a.message : ''))).join(' ');
    if (
      fullText.includes('Disconnecting idle stream') ||
      fullText.includes('Timed out waiting for new targets') ||
      (fullText.includes('@firebase/firestore') && fullText.includes('CANCELLED'))
    ) {
      // Benign Firestore internal connection cleanup when all listeners unmount
      return;
    }
    origConsoleError.apply(window.console, args);
  };
}

const env = typeof import.meta !== 'undefined' && import.meta.env ? import.meta.env : (typeof process !== 'undefined' ? process.env : {});

const firebaseConfig = {
  ...firebaseProjectConfig,
  projectId: env.VITE_FIREBASE_PROJECT_ID || firebaseProjectConfig.projectId,
  appId: env.VITE_FIREBASE_APP_ID || firebaseProjectConfig.appId,
  apiKey: env.VITE_FIREBASE_API_KEY || (firebaseProjectConfig as any).apiKey || "",
  authDomain: env.VITE_FIREBASE_AUTH_DOMAIN || firebaseProjectConfig.authDomain,
  firestoreDatabaseId: env.VITE_FIREBASE_DATABASE_ID || firebaseProjectConfig.firestoreDatabaseId,
  storageBucket: env.VITE_FIREBASE_STORAGE_BUCKET || firebaseProjectConfig.storageBucket,
  messagingSenderId: env.VITE_FIREBASE_MESSAGING_SENDER_ID || firebaseProjectConfig.messagingSenderId,
};

// Initialize Firebase App
export const app = !getApps().length ? initializeApp(firebaseConfig) : getApp();

/* CRITICAL: The app will break without specifying firestoreDatabaseId */
export const db = (() => {
  try {
    return initializeFirestore(app, typeof window !== 'undefined'
      ? { experimentalForceLongPolling: true }
      : { experimentalAutoDetectLongPolling: true },
    firebaseConfig.firestoreDatabaseId);
  } catch (err) {
    return getFirestore(app, firebaseConfig.firestoreDatabaseId);
  }
})();
export const firestore = db;
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
export const storage = (() => {
  const bucket = firebaseConfig.storageBucket;
  const instance = !bucket
    ? getStorage(app)
    : getStorage(app, bucket.startsWith('gs://') ? bucket : `gs://${bucket}`);
  try {
    instance.maxUploadRetryTime = 12_000;
    instance.maxOperationRetryTime = 10_000;
  } catch {}
  return instance;
})();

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

export function isQuotaExceededError(error: unknown): boolean {
  const errStr = error instanceof Error ? error.message : String(error);
  return (
    errStr.includes('Quota limit exceeded') || 
    errStr.includes('Quota exceeded') ||
    errStr.includes('free tier database') ||
    errStr.includes('resource-exhausted') ||
    errStr.includes('RESOURCE_EXHAUSTED')
  );
}

export function handleFirestoreError(error: unknown, operationType: OperationType, path: string | null) {
  const errStr = error instanceof Error ? error.message : String(error);
  const isQuota = isQuotaExceededError(error);

  const errInfo: FirestoreErrorInfo = {
    error: errStr,
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo: auth.currentUser?.providerData?.map(provider => ({
        providerId: provider.providerId,
        email: provider.email,
      })) || []
    },
    operationType,
    path
  };

  if (isQuota) {
    console.warn(`[Firestore Quota] Read limit reached on '${path}'. Serving cached local data.`);
    return;
  }

  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function verifyFirestoreRestReachable(): Promise<boolean> {
  if (!firebaseConfig.projectId || !firebaseConfig.apiKey || !firebaseConfig.firestoreDatabaseId) {
    return false;
  }
  try {
    const url = `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(firebaseConfig.projectId)}/databases/${encodeURIComponent(firebaseConfig.firestoreDatabaseId)}/documents/test/connection?key=${encodeURIComponent(firebaseConfig.apiKey)}`;
    const res = await fetch(url, { method: 'GET' });
    return res.ok;
  } catch {
    return false;
  }
}

// CRITICAL: Validate connection to Firestore on boot
export async function testConnection() {
  if (!firebaseConfig.projectId || !firebaseConfig.apiKey || !firebaseConfig.firestoreDatabaseId) {
    console.error("Please check your Firebase configuration.");
    return;
  }

  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return;
  }

  const testDocRef = doc(db, 'test', 'connection');
  try {
    await getDocFromServer(testDocRef);
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      try {
        await enableNetwork(db).catch(() => {});
        await new Promise((resolve) => setTimeout(resolve, 1200));
        await getDocFromServer(testDocRef);
        return;
      } catch (retryError) {
        const restReachable = await verifyFirestoreRestReachable();
        if (!restReachable && (typeof navigator === 'undefined' || navigator.onLine !== false)) {
          console.error("Please check your Firebase configuration.");
        }
      }
    }
  }
}

if (typeof window !== 'undefined') {
  void testConnection();
}
