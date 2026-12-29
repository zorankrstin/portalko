import { collection, addDoc, getDocs, query, where } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';

export interface PushStatus {
  supported: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
  serverConfigured: boolean;
  vapidPublicKey: string | null;
  requiresHttps: boolean;
  isStandalonePwa: boolean;
}

const SW_PATH = '/firebase-messaging-sw.js';
const VERIFICATION_ADMIN_URL = '/admin?tab=users&filter=verification';
const SUPERADMIN_FALLBACK_EMAIL = 'zoran.krstin@gmail.com';

function urlBase64ToUint8Array(base64String: string): Uint8Array {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = window.atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; i += 1) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export function isPushNotificationApiSupported(): boolean {
  if (typeof window === 'undefined') return false;
  return 'Notification' in window && 'serviceWorker' in navigator;
}

export function isWebPushSupported(): boolean {
  return isPushNotificationApiSupported() && 'PushManager' in window;
}

export function isStandalonePwaInstalled(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches === true ||
    (window.navigator as any)?.standalone === true
  );
}

export async function updateAppIconBadge(count: number): Promise<void> {
  if (typeof navigator === 'undefined') return;
  try {
    let safeCount = Number.isFinite(count) ? Math.max(0, Math.min(Math.floor(count), 99)) : 0;
    if (safeCount === 0 && 'serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration('/');
      if (reg && typeof reg.getNotifications === 'function') {
        const active = await reg.getNotifications();
        if (active.length > 0) {
          safeCount = Math.min(active.length, 99);
        }
      }
    }
    if (safeCount > 0 && typeof (navigator as any).setAppBadge === 'function') {
      await (navigator as any).setAppBadge(safeCount);
    } else if (safeCount === 0 && typeof (navigator as any).clearAppBadge === 'function') {
      await (navigator as any).clearAppBadge();
    }
  } catch {
    // Badging API is optional across browsers/launchers
  }
}

async function getAuthHeaders(): Promise<Record<string, string>> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  try {
    if (auth.currentUser) {
      const idToken = await auth.currentUser.getIdToken();
      if (idToken) {
        headers.Authorization = `Bearer ${idToken}`;
      }
    }
  } catch {
    // Leave unauthenticated header absent
  }
  return headers;
}

export async function registerPushServiceWorker(): Promise<ServiceWorkerRegistration | null> {
  if (typeof navigator === 'undefined' || !('serviceWorker' in navigator)) return null;
  try {
    const registration = await navigator.serviceWorker.register(SW_PATH, { scope: '/' });
    return registration;
  } catch (err) {
    console.warn('[Push] Service worker registration failed:', err);
    return null;
  }
}

export async function fetchVapidPublicKey(): Promise<{ configured: boolean; publicKey: string | null }> {
  try {
    const res = await fetch('/api/push/vapid-public-key', {
      method: 'GET',
      credentials: 'same-origin',
    });
    if (!res.ok) return { configured: false, publicKey: null };
    const data = await res.json();
    return {
      configured: Boolean(data?.configured && data?.publicKey),
      publicKey: typeof data?.publicKey === 'string' && data.publicKey.trim() ? data.publicKey.trim() : null,
    };
  } catch {
    return { configured: false, publicKey: null };
  }
}

export async function getSuperAdminPushStatus(): Promise<PushStatus> {
  const supported = isPushNotificationApiSupported();
  const permission: NotificationPermission = supported ? Notification.permission : 'denied';
  const requiresHttps =
    typeof window !== 'undefined' &&
    window.location.protocol !== 'https:' &&
    window.location.hostname !== 'localhost' &&
    window.location.hostname !== '127.0.0.1';

  if (!supported) {
    return {
      supported: false,
      permission: 'denied',
      subscribed: false,
      serverConfigured: false,
      vapidPublicKey: null,
      requiresHttps,
      isStandalonePwa: isStandalonePwaInstalled(),
    };
  }

  const vapid = await fetchVapidPublicKey();
  let subscribed = false;

  if (isWebPushSupported()) {
    try {
      const reg = await navigator.serviceWorker.getRegistration('/');
      const sub = await reg?.pushManager?.getSubscription();
      subscribed = Boolean(sub);
    } catch {
      subscribed = false;
    }
  }

  return {
    supported: true,
    permission,
    subscribed,
    serverConfigured: vapid.configured,
    vapidPublicKey: vapid.publicKey,
    requiresHttps,
    isStandalonePwa: isStandalonePwaInstalled(),
  };
}

export async function subscribeSuperAdminDevice(userId?: string): Promise<{
  success: boolean;
  permission: NotificationPermission;
  subscribed: boolean;
  serverConfigured: boolean;
  error?: string;
}> {
  if (!isPushNotificationApiSupported()) {
    return {
      success: false,
      permission: 'denied',
      subscribed: false,
      serverConfigured: false,
      error: 'Vaš brskalnik ne podpira potisnih obvestil.',
    };
  }

  let permission: NotificationPermission = Notification.permission;
  if (permission === 'default') {
    permission = await Notification.requestPermission();
  }

  if (permission !== 'granted') {
    return {
      success: false,
      permission,
      subscribed: false,
      serverConfigured: false,
      error: 'Dovoljenje za obvestila je blokirano. Omogočite ga v nastavitvah brskalnika.',
    };
  }

  const registration = await registerPushServiceWorker();
  const vapid = await fetchVapidPublicKey();

  if (!vapid.configured || !vapid.publicKey || !registration || !isWebPushSupported()) {
    // Still succeeds for foreground/in-app browser notifications
    return {
      success: true,
      permission: 'granted',
      subscribed: false,
      serverConfigured: vapid.configured,
    };
  }

  try {
    let subscription = await registration.pushManager.getSubscription();
    if (!subscription) {
      subscription = await registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(vapid.publicKey) as BufferSource,
      });
    }

    const headers = await getAuthHeaders();
    const res = await fetch('/api/push/subscribe', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        subscription: subscription.toJSON(),
        userId: userId || '',
        deviceLabel: typeof navigator !== 'undefined' ? navigator.userAgent.slice(0, 180) : '',
      }),
    });

    if (!res.ok) {
      const errData = await res.json().catch(() => ({}));
      return {
        success: true,
        permission: 'granted',
        subscribed: false,
        serverConfigured: true,
        error: errData?.error || 'Naprava je dovolila obvestila, vendar shranjevanje za ozadje ni uspelo. Prijavite se z Google/Firebase računom superadmina.',
      };
    }

    return {
      success: true,
      permission: 'granted',
      subscribed: true,
      serverConfigured: true,
    };
  } catch (err: any) {
    console.warn('[Push] subscribeSuperAdminDevice error:', err);
    return {
      success: false,
      permission: 'granted',
      subscribed: false,
      serverConfigured: vapid.configured,
      error: err?.message || 'Naročnina na potisna obvestila ni uspela.',
    };
  }
}

export async function unsubscribeSuperAdminDevice(): Promise<{ success: boolean; error?: string }> {
  if (!isWebPushSupported()) {
    return { success: true };
  }
  try {
    const reg = await navigator.serviceWorker.getRegistration('/');
    const sub = await reg?.pushManager?.getSubscription();
    if (!sub) return { success: true };

    const endpoint = sub.endpoint;
    const headers = await getAuthHeaders();
    await fetch('/api/push/unsubscribe', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({ endpoint }),
    }).catch(() => {});

    await sub.unsubscribe();
    return { success: true };
  } catch (err: any) {
    return { success: false, error: err?.message || 'Odjava od potisnih obvestil ni uspela.' };
  }
}

export async function sendSuperAdminTestPush(pendingCount = 1): Promise<{
  success: boolean;
  deliveredViaServer: boolean;
  message: string;
}> {
  const title = 'Testno obvestilo za verifikacijo';
  const body = 'Potisna obvestila Portalko za superadmina delujejo na tej napravi.';

  let deliveredViaServer = false;
  try {
    const headers = await getAuthHeaders();
    const res = await fetch('/api/push/test', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({ badgeCount: pendingCount }),
    });
    if (res.ok) {
      const data = await res.json();
      deliveredViaServer = Boolean(data?.sentCount > 0);
    }
  } catch {
    // Fallback to local SW notification below
  }

  if (!deliveredViaServer && isPushNotificationApiSupported() && Notification.permission === 'granted') {
    const reg = (await navigator.serviceWorker.getRegistration('/')) || (await registerPushServiceWorker());
    const uniqueTag = `portalko-verification-test-${Date.now()}`;
    const displayCount = Math.max(pendingCount, 1);
    const options: NotificationOptions = {
      body: pendingCount > 1 ? `${body} (${pendingCount} čakajočih prošenj)` : body,
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      tag: uniqueTag,
      data: { url: VERIFICATION_ADMIN_URL, type: 'verification', badgeCount: displayCount },
    };
    (options as any).renotify = true;
    (options as any).vibrate = [200, 100, 200];

    if (reg) {
      await reg.showNotification(title, options);
    } else {
      new Notification(title, options);
    }
    await updateAppIconBadge(displayCount);
    return {
      success: true,
      deliveredViaServer: false,
      message: 'Testno obvestilo je bilo prikazano prek brskalnika na tej napravi.',
    };
  }

  if (deliveredViaServer) {
    return {
      success: true,
      deliveredViaServer: true,
      message: 'Testno potisno obvestilo je bilo poslano na vse naročene naprave superadmina.',
    };
  }

  return {
    success: false,
    deliveredViaServer: false,
    message: 'Najprej omogočite obvestila v brskalniku.',
  };
}

/**
 * Notifies all superadmin accounts (in-app Firestore notification + server-side Web Push)
 * whenever a user submits a verification request.
 * Never throws so the user's request submission always succeeds smoothly.
 */
export async function notifySuperAdminsOfVerificationRequest(params: {
  userId: string;
  userName?: string;
  userEmail?: string;
  note?: string;
  requestedAt: string;
}): Promise<void> {
  const { userId, userName, userEmail, note, requestedAt } = params;
  if (!userId) return;

  const displayName = (userName || userEmail || 'Uporabnik').trim();
  const safeEmail = (userEmail || '').trim();
  const safeNote = (note || '').trim();
  const title = `Nova prošnja za verifikacijo: ${displayName}`;
  const body = safeNote
    ? `${displayName}${safeEmail ? ` (${safeEmail})` : ''} prosi za verifikacijo: "${safeNote.slice(0, 160)}"`
    : `${displayName}${safeEmail ? ` (${safeEmail})` : ''} prosi za verifikacijo računa.`;

  // 1. Write real-time notification docs for all superadmin users in Firestore
  try {
    const usersCol = collection(db, 'users');
    const [roleSnap, emailSnap] = await Promise.allSettled([
      getDocs(query(usersCol, where('role', '==', 'superadmin'))),
      getDocs(query(usersCol, where('email', '==', SUPERADMIN_FALLBACK_EMAIL))),
    ]);

    const superAdminIds = new Set<string>();
    if (roleSnap.status === 'fulfilled') {
      roleSnap.value.docs.forEach((d) => superAdminIds.add(d.id));
    }
    if (emailSnap.status === 'fulfilled') {
      emailSnap.value.docs.forEach((d) => superAdminIds.add(d.id));
    }

    const writePromises = Array.from(superAdminIds).map((adminId) => {
      if (adminId === userId) return Promise.resolve();
      return addDoc(collection(db, 'users', adminId, 'notifications'), {
        userId: adminId,
        senderId: userId,
        senderName: displayName,
        senderAvatar: '',
        type: 'system',
        subType: 'verification_request',
        title,
        body,
        targetId: userId,
        targetType: 'verification',
        postTitle: displayName,
        url: VERIFICATION_ADMIN_URL,
        read: false,
        createdAt: requestedAt,
        timestamp: Date.now(),
      });
    });

    await Promise.allSettled(writePromises);
  } catch (err) {
    console.warn('[Push] Firestore superadmin notification note:', err);
  }

  // 2. Trigger server-side Web Push for background desktop & Android notifications
  try {
    const headers = await getAuthHeaders();
    await fetch('/api/push/notify-verification', {
      method: 'POST',
      headers,
      credentials: 'same-origin',
      body: JSON.stringify({
        userId,
        userName: displayName,
        userEmail: safeEmail,
        note: safeNote,
        requestedAt,
      }),
    });
  } catch (err) {
    console.warn('[Push] Server Web Push dispatch note:', err);
  }
}
