// Service Worker for Portalko.net
// Handles both Firebase Cloud Messaging and standard Web Push notifications
// on desktop browsers and Android installed PWAs (including app icon badges).

importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-app-compat.js');
importScripts('https://www.gstatic.com/firebasejs/10.8.0/firebase-messaging-compat.js');

// Config from firebase-applet-config.json
const firebaseConfig = {
  projectId: "thinking-asset-2lcf1",
  appId: "1:365252321801:web:898ea3a9432eed7e6aced8",
  apiKey: typeof atob !== "undefined" ? atob("QUl6YVN5QjM1Z2dUWmV5eUg1MFY5bVJvT0FLY2MzS05GdWdyZGZn") : "",
  authDomain: "thinking-asset-2lcf1.firebaseapp.com",
  firestoreDatabaseId: "ai-studio-portalko-7159d16f-86b5-4482-beb4-819bb59cd9dd",
  storageBucket: "thinking-asset-2lcf1.firebasestorage.app",
  messagingSenderId: "365252321801",
};

function sanitizeTargetUrl(rawUrl) {
  if (typeof rawUrl !== 'string' || !rawUrl.trim()) return '/';
  const trimmed = rawUrl.trim();
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed, self.location.origin);
    if (parsed.origin === self.location.origin) {
      return `${parsed.pathname}${parsed.search}${parsed.hash}`;
    }
  } catch {
    // fallback to root
  }
  return '/';
}

async function syncAppBadgeWithNotifications(explicitCount) {
  if (typeof self.navigator === 'undefined') return;
  try {
    let count = 0;
    if (self.registration && typeof self.registration.getNotifications === 'function') {
      const active = await self.registration.getNotifications();
      count = Array.isArray(active) ? active.length : 0;
    }
    const parsedExplicit = Number(explicitCount);
    if (Number.isFinite(parsedExplicit) && parsedExplicit > count) {
      count = Math.floor(parsedExplicit);
    }
    if (count > 0 && typeof self.navigator.setAppBadge === 'function') {
      await self.navigator.setAppBadge(Math.min(count, 99));
    } else if (count === 0 && typeof self.navigator.clearAppBadge === 'function') {
      await self.navigator.clearAppBadge();
    }
  } catch {
    // Badging API is optional across browsers/launchers
  }
}

async function showPortalNotification(title, body, data, tag) {
  const safeUrl = sanitizeTargetUrl(data?.url || '/');
  const notificationOptions = {
    body: body || 'Imate novo obvestilo na Portalko.net.',
    icon: '/pwa-192x192.png',
    badge: '/pwa-192x192.png',
    data: {
      ...(data || {}),
      url: safeUrl,
    },
    tag: tag || data?.tag || 'portalko-notification',
    renotify: true,
    requireInteraction: data?.type === 'verification',
    vibrate: [200, 100, 200],
    actions: data?.type === 'verification'
      ? [{ action: 'open', title: 'Preglej zahtevek' }]
      : [],
  };

  await self.registration.showNotification(title || 'Portalko.net', notificationOptions);
  await syncAppBadgeWithNotifications(data?.badgeCount);
}

// Standard Web Push handler (VAPID push from /api/push/*)
self.addEventListener('push', (event) => {
  if (!event.data) return;

  let payload = null;
  try {
    payload = event.data.json();
  } catch {
    try {
      payload = { title: 'Portalko.net', body: event.data.text() };
    } catch {
      payload = null;
    }
  }

  if (!payload) return;

  // Skip raw FCM envelopes that firebase.messaging().onBackgroundMessage already handles
  if (payload.from && payload.notification && !payload.source) {
    return;
  }

  const title = payload.title || payload.notification?.title || 'Portalko.net Novo obvestilo';
  const body = payload.body || payload.notification?.body || 'Imate novo obvestilo.';
  const data = payload.data || {};
  const tag = payload.tag || data.tag || 'portalko-push';

  event.waitUntil(showPortalNotification(title, body, data, tag));
});

try {
  firebase.initializeApp(firebaseConfig);
  const messaging = firebase.messaging();

  messaging.onBackgroundMessage((payload) => {
    const title = payload.notification?.title || payload.data?.title || 'Portalko.net Novo obvestilo';
    const body = payload.notification?.body || payload.data?.body || 'Imate novo interakcijo na vaši objavi.';
    return showPortalNotification(title, body, payload.data || {}, payload.data?.tag || 'portalko-interaction');
  });
} catch (e) {
  console.log('[firebase-messaging-sw.js] Init note:', e);
}

self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const clickTargetUrl = sanitizeTargetUrl(event.notification.data?.url || '/');

  event.waitUntil(
    Promise.allSettled([
      syncAppBadgeWithNotifications(),
      clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
        for (const client of windowClients) {
          if (client.url && client.url.startsWith(self.location.origin) && 'focus' in client) {
            if ('navigate' in client && clickTargetUrl) {
              return client.navigate(clickTargetUrl).then((navigated) => navigated?.focus() || client.focus()).catch(() => client.focus());
            }
            return client.focus();
          }
        }
        if (clients.openWindow) {
          return clients.openWindow(clickTargetUrl);
        }
      }),
    ])
  );
});

self.addEventListener('notificationclose', (event) => {
  event.waitUntil(syncAppBadgeWithNotifications());
});
