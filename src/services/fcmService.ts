import { getMessaging, getToken, onMessage, isSupported, Messaging } from 'firebase/messaging';
import { app, db } from '../lib/firebase';
import { doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, collection, addDoc, onSnapshot, query, where, orderBy, limit } from 'firebase/firestore';

let messagingInstance: Messaging | null = null;
let isMessagingSupportedChecked = false;
let isMessagingSupportedResult = false;

/**
 * Checks if browser supports Firebase Cloud Messaging and Service Workers
 */
export async function isFcmSupported(): Promise<boolean> {
  if (typeof window === 'undefined') return false;
  if (!('Notification' in window) || !('serviceWorker' in navigator)) return false;
  if (!isMessagingSupportedChecked) {
    try {
      isMessagingSupportedResult = await isSupported();
    } catch {
      isMessagingSupportedResult = false;
    }
    isMessagingSupportedChecked = true;
  }
  return isMessagingSupportedResult;
}

/**
 * Gets or initializes the Firebase Messaging instance safely
 */
export async function getFcmMessaging(): Promise<Messaging | null> {
  const supported = await isFcmSupported();
  if (!supported) return null;
  if (!messagingInstance) {
    try {
      messagingInstance = getMessaging(app);
    } catch (err) {
      console.warn('[FCM] getMessaging error:', err);
    }
  }
  return messagingInstance;
}

/**
 * Requests browser push notification permission and registers FCM device token in Firestore
 */
export async function requestFcmToken(userId?: string): Promise<{ token?: string; permission: NotificationPermission; error?: string }> {
  if (typeof window === 'undefined' || !('Notification' in window)) {
    return { permission: 'denied', error: 'Brskalnik ne podpira potisnih sporočil.' };
  }

  try {
    const currentPermission = Notification.permission;
    let permission = currentPermission;
    if (permission === 'default') {
      permission = await Notification.requestPermission();
    }

    if (permission !== 'granted') {
      return { permission, error: 'Dovoljenje za potisna obvestila je bilo zavrnjeno.' };
    }

    const messaging = await getFcmMessaging();
    if (!messaging) {
      return { permission: 'granted', error: 'FCM ni podprt v tem brskalniku.' };
    }

    // Register service worker if not already registered
    let serviceWorkerRegistration: ServiceWorkerRegistration | undefined;
    if ('serviceWorker' in navigator) {
      try {
        serviceWorkerRegistration = await navigator.serviceWorker.register('/firebase-messaging-sw.js', {
          scope: '/',
        });
      } catch (swErr) {
        console.warn('[FCM] SW registration warning:', swErr);
      }
    }

    const token = await getToken(messaging, {
      serviceWorkerRegistration,
    }).catch((tokenErr) => {
      console.warn('[FCM] getToken note:', tokenErr?.message);
      return undefined;
    });

    if (token) {
      // Store locally
      localStorage.setItem('portalko_fcm_token', token);

      // If user is logged in, register device token in Firestore
      if (userId) {
        await saveFcmTokenToUser(userId, token).catch(() => {});
      }
      return { token, permission: 'granted' };
    }

    return { permission: 'granted' };
  } catch (err: any) {
    console.warn('[FCM] requestFcmToken error:', err);
    return { permission: Notification.permission, error: err?.message };
  }
}

/**
 * Saves FCM device token under user's profile in Firestore
 */
export async function saveFcmTokenToUser(userId: string, token: string): Promise<void> {
  if (!userId || !token) return;
  try {
    const tokenDocRef = doc(db, 'users', userId, 'fcmTokens', token.slice(0, 32));
    await setDoc(tokenDocRef, {
      token,
      userId,
      platform: 'web',
      userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : '',
      updatedAt: new Date().toISOString(),
    }, { merge: true });
  } catch (err) {
    console.warn('[FCM] Failed to save token in Firestore:', err);
  }
}

/**
 * Displays a real-time browser system notification directly
 */
export function showBrowserNotification(title: string, options?: NotificationOptions): void {
  if (typeof window === 'undefined' || !('Notification' in window)) return;
  if (Notification.permission !== 'granted') return;

  try {
    const finalOptions: NotificationOptions = {
      icon: '/pwa-192x192.png',
      badge: '/pwa-192x192.png',
      ...options,
    };
    (finalOptions as any).vibrate = [200, 100, 200];

    if ('serviceWorker' in navigator && navigator.serviceWorker.controller) {
      navigator.serviceWorker.ready.then((reg) => {
        reg.showNotification(title, finalOptions);
      }).catch(() => {
        new Notification(title, finalOptions);
      });
    } else {
      new Notification(title, finalOptions);
    }
  } catch (err) {
    console.warn('[FCM] showBrowserNotification error:', err);
  }
}

/**
 * Dispatches an interaction notification record to Firestore for the target author
 * so their active browser sessions immediately receive the alert and trigger a push notification.
 */
export async function sendTargetAuthorNotification(params: {
  targetAuthorId?: string;
  senderId?: string;
  senderName: string;
  senderAvatar?: string;
  type: 'comment' | 'reply' | 'like' | 'interaction' | 'system' | 'deal' | 'event' | 'ad';
  title?: string;
  postTitle?: string;
  targetId: string;
  targetType: 'post' | 'ad' | 'event' | 'deal' | 'blog' | 'news' | string;
  commentSnippet?: string;
}): Promise<void> {
  let { targetAuthorId, senderId, senderName, senderAvatar, type, postTitle, targetId, targetType, commentSnippet } = params;

  // If targetAuthorId is not provided, try to fetch the author from Firestore
  if (!targetAuthorId && targetId) {
    try {
      const colName = targetType === 'event' ? 'events' : targetType === 'ad' ? 'ads' : 'posts';
      const snap = await getDoc(doc(db, colName, targetId));
      if (snap.exists()) {
        const d = snap.data();
        targetAuthorId = d.authorId || d.userId;
        if (!postTitle) {
          postTitle = d.title || d.name;
        }
      }
    } catch {
      // ignore
    }
  }

  // Don't notify if no targetAuthorId or if user likes/comments on their own post
  if (!targetAuthorId || (senderId && senderId === targetAuthorId)) return;

  let title = params.title || '';
  let body = '';

  if (!title) {
    if (type === 'reply') {
      title = `💬 Odgovor od ${senderName}`;
    } else if (type === 'comment') {
      title = `💬 Nov komentar od ${senderName}`;
    } else if (type === 'like' || type === 'interaction') {
      title = `❤️ Všeček od ${senderName}`;
    } else {
      title = `🔔 Obvestilo: ${senderName}`;
    }
  }

  if (type === 'reply') {
    body = postTitle
      ? `${senderName} je odgovoril na vaš komentar pri objavi »${postTitle}«: "${commentSnippet || ''}"`
      : `${senderName} je odgovoril na vaš komentar: "${commentSnippet || ''}"`;
  } else if (type === 'comment') {
    body = postTitle
      ? `${senderName} je komentiral vašo objavo »${postTitle}«: "${commentSnippet || ''}"`
      : `${senderName} je komentiral vašo vsebino: "${commentSnippet || ''}"`;
  } else if (type === 'like' || type === 'interaction') {
    body = postTitle
      ? `${senderName} je všečkal vašo objavo »${postTitle}«.`
      : `${senderName} je všečkal vašo vsebino na Portalko.net.`;
  } else {
    body = postTitle
      ? `Aktivnost ob objavi »${postTitle}«: ${commentSnippet || ''}`
      : (commentSnippet || `Novo obvestilo na Portalko.net.`);
  }

  const notificationData = {
    userId: targetAuthorId,
    senderId: senderId || 'guest',
    senderName,
    senderAvatar: senderAvatar || '',
    type,
    title,
    body,
    targetId,
    targetType,
    postTitle: postTitle || '',
    read: false,
    createdAt: new Date().toISOString(),
    timestamp: Date.now(),
  };

  try {
    // 1. Write to user's real-time notifications subcollection in Firestore
    const notifsCol = collection(db, 'users', targetAuthorId, 'notifications');
    await addDoc(notifsCol, notificationData);
  } catch (err) {
    console.warn('[FCM] Could not write notification to Firestore:', err);
  }
}

/**
 * Listens in real-time for incoming FCM foreground push notifications
 */
export function listenForForegroundFcm(onMessageReceived: (payload: any) => void): () => void {
  let unsubscribe: (() => void) | undefined;
  getFcmMessaging().then((messaging) => {
    if (messaging) {
      unsubscribe = onMessage(messaging, (payload) => {
        console.log('[FCM] Foreground push message received:', payload);
        onMessageReceived(payload);

        // Also trigger native browser notification if user gave permission
        const title = payload.notification?.title || payload.data?.title || 'Novo obvestilo';
        const body = payload.notification?.body || payload.data?.body || '';
        showBrowserNotification(title, { body, data: payload.data });
      });
    }
  });

  return () => {
    if (unsubscribe) unsubscribe();
  };
}

/**
 * Subscribes to real-time notification events in Firestore for the current logged-in user.
 * Loads all notifications from Firestore and listens for newly added documents.
 */
export function subscribeToUserNotifications(
  userId: string,
  onNotificationsChanged: (notifications: any[]) => void,
  onNewNotification?: (notif: any) => void
): () => void {
  if (!userId) return () => {};

  try {
    const notifsCol = collection(db, 'users', userId, 'notifications');
    const q = query(notifsCol, orderBy('timestamp', 'desc'), limit(50));

    let isInitialLoad = true;
    const unsubscribe = onSnapshot(q, (snapshot) => {
      const items = snapshot.docs.map(docSnap => ({
        id: docSnap.id,
        ...docSnap.data()
      }));

      onNotificationsChanged(items);

      if (isInitialLoad) {
        isInitialLoad = false;
        return;
      }

      snapshot.docChanges().forEach((change) => {
        if (change.type === 'added') {
          const data = change.doc.data();
          const notif = { id: change.doc.id, ...data };
          if (onNewNotification) {
            onNewNotification(notif);
          }

          // Fire native browser push notification
          const isVerificationNotif = data.targetType === 'verification' || data.subType === 'verification_request';
          const targetUrl = isVerificationNotif
            ? '/admin?tab=users&filter=verification'
            : (data.url || `/?post=${data.targetId}&type=${data.targetType}`);
          showBrowserNotification(data.title || 'Portalko.net Novo obvestilo', {
            body: data.body || 'Imate novo interakcijo.',
            tag: isVerificationNotif ? `portalko-verification-${data.targetId}` : `portalko-${data.type}-${data.targetId}`,
            requireInteraction: isVerificationNotif,
            data: {
              url: targetUrl,
              type: isVerificationNotif ? 'verification' : data.type,
              targetId: data.targetId,
              targetType: data.targetType,
            },
          });
        }
      });
    }, (err) => {
      console.warn('[FCM subscribeToUserNotifications] note:', err);
    });

    return unsubscribe;
  } catch (err) {
    console.warn('[FCM] subscribeToUserNotifications init failed:', err);
    return () => {};
  }
}

/**
 * Updates a notification document to read: true in Firestore
 */
export async function markNotificationAsReadInFirestore(userId: string, notificationId: string): Promise<void> {
  try {
    const notifRef = doc(db, 'users', userId, 'notifications', notificationId);
    await updateDoc(notifRef, { read: true });
  } catch (err) {
    console.warn('[FCM] markNotificationAsReadInFirestore error:', err);
  }
}

/**
 * Marks all given notifications as read in Firestore
 */
export async function markAllNotificationsAsReadInFirestore(userId: string, notificationIds: string[]): Promise<void> {
  try {
    const batchPromises = notificationIds.map(id => {
      const notifRef = doc(db, 'users', userId, 'notifications', id);
      return updateDoc(notifRef, { read: true });
    });
    await Promise.allSettled(batchPromises);
  } catch (err) {
    console.warn('[FCM] markAllNotificationsAsReadInFirestore error:', err);
  }
}

/**
 * Deletes a single notification document from Firestore
 */
export async function deleteNotificationFromFirestore(userId: string, notificationId: string): Promise<void> {
  try {
    const notifRef = doc(db, 'users', userId, 'notifications', notificationId);
    await deleteDoc(notifRef);
  } catch (err) {
    console.warn('[FCM] deleteNotificationFromFirestore error:', err);
  }
}

/**
 * Deletes all notifications for the user from Firestore
 */
export async function clearAllNotificationsFromFirestore(userId: string, notificationIds: string[]): Promise<void> {
  try {
    const batchPromises = notificationIds.map(id => {
      const notifRef = doc(db, 'users', userId, 'notifications', id);
      return deleteDoc(notifRef);
    });
    await Promise.allSettled(batchPromises);
  } catch (err) {
    console.warn('[FCM] clearAllNotificationsFromFirestore error:', err);
  }
}

/**
 * Sends a persistent welcome notification to a new user's Firestore subcollection.
 * Can only be written once per user account.
 */
export async function sendWelcomeNotificationForNewUser(user: { id: string; name: string }): Promise<void> {
  if (!user?.id) return;
  try {
    const notifsCol = collection(db, 'users', user.id, 'notifications');
    // Ensure we don't duplicate: check if a welcome notification already exists
    const q = query(notifsCol, limit(20));
    const snap = await getDocs(q);
    const alreadyHasWelcome = snap.docs.some(d => {
      const data = d.data();
      return data.type === 'system' && (data.title?.includes('Dobrodošli') || data.isWelcome);
    });
    if (alreadyHasWelcome) return;

    await addDoc(notifsCol, {
      userId: user.id,
      senderId: 'system',
      senderName: 'Portalko.net',
      senderAvatar: '',
      type: 'system',
      title: `Dobrodošli, ${user.name}!`,
      body: 'Tukaj boste v realnem času prejemali obvestila, ko nekdo odgovori na vašo objavo ali komentar.',
      targetId: '',
      targetType: 'system',
      postTitle: '',
      isWelcome: true,
      read: false,
      createdAt: new Date().toISOString(),
      timestamp: Date.now(),
    });
  } catch (err) {
    console.warn('[FCM] sendWelcomeNotificationForNewUser error:', err);
  }
}

