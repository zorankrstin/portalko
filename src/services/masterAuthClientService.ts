import { onAuthStateChanged } from 'firebase/auth';
import { auth } from '../lib/firebase';

export interface MasterPasswordStatusResponse {
  configured: boolean;
  source: 'env' | 'setup' | 'none' | 'env_required';
  updatedAt?: string;
  minLength: number;
}

function waitForAuthReady(timeoutMs = 1500): Promise<void> {
  if (auth.currentUser) return Promise.resolve();
  return new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        unsub();
        resolve();
      }
    }, timeoutMs);
    const unsub = onAuthStateChanged(auth, () => {
      if (!settled) {
        settled = true;
        clearTimeout(timer);
        unsub();
        resolve();
      }
    });
  });
}

async function getBearerHeaders(forceRefresh = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    if (!auth.currentUser) {
      await waitForAuthReady();
    }
    if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken(forceRefresh);
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    }
  } catch {
    // Let server return 401 cleanly
  }
  return headers;
}

export async function fetchMasterPasswordStatus(): Promise<{
  ok: boolean;
  status?: MasterPasswordStatusResponse;
  requiresFirebaseAuth?: boolean;
  error?: string;
}> {
  try {
    let headers = await getBearerHeaders(false);
    if (!headers.Authorization) {
      return { ok: false, requiresFirebaseAuth: true };
    }
    let res = await fetch('/api/auth/master-password/status', {
      method: 'GET',
      headers,
      cache: 'no-store',
    });
    if (res.status === 401 && auth.currentUser) {
      headers = await getBearerHeaders(true);
      if (headers.Authorization) {
        res = await fetch('/api/auth/master-password/status', {
          method: 'GET',
          headers,
          cache: 'no-store',
        });
      }
    }
    if (res.status === 401) {
      return { ok: false, requiresFirebaseAuth: true };
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { ok: false, error: data?.error || 'Stanja ni bilo mogoče preveriti.' };
    }
    return {
      ok: true,
      status: {
        configured: Boolean(data?.configured),
        source:
          data?.source === 'env' || data?.source === 'setup' || data?.source === 'env_required'
            ? data.source
            : 'none',
        updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : undefined,
        minLength: typeof data?.minLength === 'number' ? data.minLength : 10,
      },
    };
  } catch {
    return { ok: false, error: 'Povezava s strežnikom ni uspela.' };
  }
}

export async function setupSuperAdminMasterPassword(newPassword: string): Promise<{
  success: boolean;
  error?: string;
}> {
  try {
    const headers = await getBearerHeaders();
    if (!headers.Authorization) {
      return { success: false, error: 'Za nastavitev glavnega gesla se prijavite s svojim Google/Firebase računom superadmina.' };
    }
    const res = await fetch('/api/auth/master-password/setup', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({ newPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || 'Glavnega gesla ni bilo mogoče nastaviti.' };
    }
    return { success: true };
  } catch {
    return { success: false, error: 'Povezava s strežnikom ni uspela.' };
  }
}

export async function changeSuperAdminMasterPassword(
  newPassword: string,
  currentMasterPassword?: string
): Promise<{ success: boolean; error?: string }> {
  try {
    const headers = await getBearerHeaders();
    if (!headers.Authorization) {
      return { success: false, error: 'Za spremembo glavnega gesla se prijavite s svojim Google/Firebase računom superadmina.' };
    }
    const res = await fetch('/api/auth/master-password/change', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({ newPassword, currentMasterPassword }),
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      return { success: false, error: data?.error || 'Glavnega gesla ni bilo mogoče posodobiti.' };
    }
    return { success: true };
  } catch {
    return { success: false, error: 'Povezava s strežnikom ni uspela.' };
  }
}

export async function verifySuperAdminMasterPasswordForAccount(
  email: string,
  password: string
): Promise<{ ok: boolean; rateLimited?: boolean; banned?: boolean; error?: string }> {
  try {
    const headers = await getBearerHeaders();
    const res = await fetch('/api/auth/master-password/verify', {
      method: 'POST',
      headers,
      cache: 'no-store',
      body: JSON.stringify({ email, password }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.status === 429) {
      return {
        ok: false,
        rateLimited: true,
        error: data?.error || 'Preveč neuspešnih poskusov prijave. Poskusite znova čez nekaj minut.',
      };
    }
    if (res.status === 403 && data?.banned) {
      return {
        ok: false,
        banned: true,
        error: data?.error || 'Vaš račun je začasno onemogočen (blokiran). Obrnite se na skrbnika.',
      };
    }
    if (!res.ok || !data?.ok) {
      return { ok: false, error: data?.error };
    }
    return { ok: true };
  } catch {
    return { ok: false };
  }
}
