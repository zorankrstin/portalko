import fs from "fs";
import path from "path";
import crypto from "crypto";
import net from "net";
import * as webpushModule from "web-push";
import type { PushSubscription } from "web-push";

const webpush = ((webpushModule as any).default || webpushModule) as typeof webpushModule;

const SUPERADMIN_EMAIL = "zoran.krstin@gmail.com";
const VERIFICATION_ADMIN_URL = "/admin?tab=users&filter=verification";

const ALLOWED_PUSH_HOST_SUFFIXES = [
  "fcm.googleapis.com",
  "android.googleapis.com",
  "updates.push.services.mozilla.com",
  "push.services.mozilla.com",
  "push.apple.com",
  "notify.windows.com",
  "push.samsungcloud.com",
  "webpush.edge.microsoft.com",
];

const DATA_DIR = path.resolve(process.cwd(), "data");
const SUBSCRIPTIONS_FILE = path.resolve(DATA_DIR, "push-subscriptions.json");

export interface StoredPushSubscription {
  id: string;
  userId: string;
  userEmail: string;
  deviceLabel: string;
  subscription: PushSubscription;
  createdAt: string;
  updatedAt: string;
}

interface VerifiedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
}

let vapidConfiguredForKeys = "";
let subscriptionsLoaded = false;
const subscriptionsMap = new Map<string, StoredPushSubscription>();
const recentVerificationPushes = new Map<string, number>();
let pushWindowStart = 0;
let pushWindowCount = 0;

function getVapidConfig(): { configured: boolean; publicKey: string | null; privateKey: string | null; subject: string } {
  const publicKey = (process.env.VAPID_PUBLIC_KEY || "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY || "").trim();
  const subject = (process.env.VAPID_SUBJECT || `mailto:${SUPERADMIN_EMAIL}`).trim();
  const configured = Boolean(publicKey && privateKey);
  if (configured) {
    const keyFingerprint = `${publicKey}:${privateKey}:${subject}`;
    if (vapidConfiguredForKeys !== keyFingerprint) {
      webpush.setVapidDetails(subject, publicKey, privateKey);
      vapidConfiguredForKeys = keyFingerprint;
    }
  }
  return {
    configured,
    publicKey: configured ? publicKey : null,
    privateKey: configured ? privateKey : null,
    subject,
  };
}

export function getPublicVapidInfo(): { configured: boolean; publicKey: string | null } {
  const cfg = getVapidConfig();
  return {
    configured: cfg.configured,
    publicKey: cfg.publicKey,
  };
}

function hashEndpoint(endpoint: string): string {
  return crypto.createHash("sha256").update(endpoint).digest("hex").slice(0, 32);
}

function isAllowedPushHost(hostname: string): boolean {
  const normalized = hostname.toLowerCase().trim();
  if (!normalized || net.isIP(normalized) !== 0) return false;
  if (normalized === "localhost" || normalized.endsWith(".local")) return false;
  return ALLOWED_PUSH_HOST_SUFFIXES.some(
    (suffix) => normalized === suffix || normalized.endsWith(`.${suffix}`)
  );
}

export function validatePushSubscription(raw: any): PushSubscription | null {
  if (!raw || typeof raw !== "object") return null;
  const endpoint = typeof raw.endpoint === "string" ? raw.endpoint.trim() : "";
  if (!endpoint || endpoint.length > 2048) return null;

  let parsed: URL;
  try {
    parsed = new URL(endpoint);
  } catch {
    return null;
  }

  if (parsed.protocol !== "https:" || parsed.username || parsed.password) {
    return null;
  }
  if (!isAllowedPushHost(parsed.hostname)) {
    return null;
  }

  const p256dh = typeof raw.keys?.p256dh === "string" ? raw.keys.p256dh.trim() : "";
  const auth = typeof raw.keys?.auth === "string" ? raw.keys.auth.trim() : "";
  const b64UrlRe = /^[A-Za-z0-9\-_+=]+$/;

  if (p256dh.length < 20 || p256dh.length > 256 || !b64UrlRe.test(p256dh)) {
    return null;
  }
  if (auth.length < 10 || auth.length > 128 || !b64UrlRe.test(auth)) {
    return null;
  }

  return {
    endpoint: parsed.toString(),
    keys: {
      p256dh,
      auth,
    },
  };
}

function ensureSubscriptionsLoaded(): void {
  if (subscriptionsLoaded) return;
  subscriptionsLoaded = true;
  if (!SUBSCRIPTIONS_FILE.startsWith(DATA_DIR + path.sep)) return;
  try {
    if (fs.existsSync(SUBSCRIPTIONS_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(SUBSCRIPTIONS_FILE, "utf8"));
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          const validSub = validatePushSubscription(item?.subscription);
          if (validSub && typeof item?.id === "string") {
            subscriptionsMap.set(item.id, {
              id: item.id,
              userId: String(item.userId || ""),
              userEmail: String(item.userEmail || ""),
              deviceLabel: String(item.deviceLabel || "").slice(0, 180),
              subscription: validSub,
              createdAt: String(item.createdAt || new Date().toISOString()),
              updatedAt: String(item.updatedAt || new Date().toISOString()),
            });
          }
        }
      }
    }
  } catch {
    // Start with empty store if unreadable
  }
}

function persistSubscriptions(): void {
  if (!SUBSCRIPTIONS_FILE.startsWith(DATA_DIR + path.sep)) return;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true, mode: 0o700 });
    }
    const serialized = JSON.stringify(Array.from(subscriptionsMap.values()), null, 2);
    const tmpPath = path.resolve(DATA_DIR, `push-subscriptions.${process.pid}.tmp`);
    if (tmpPath.startsWith(DATA_DIR + path.sep)) {
      fs.writeFileSync(tmpPath, serialized, { encoding: "utf8", mode: 0o600 });
      fs.renameSync(tmpPath, SUBSCRIPTIONS_FILE);
    }
  } catch (err) {
    console.warn("[Push] Failed to persist subscriptions:", err instanceof Error ? err.message : err);
  }
}

function getFirebaseWebApiKey(): string | null {
  try {
    const configPath = path.resolve(process.cwd(), "firebase-applet-config.json");
    if (!fs.existsSync(configPath)) return null;
    const cfg = JSON.parse(fs.readFileSync(configPath, "utf8"));
    return typeof cfg?.apiKey === "string" && cfg.apiKey.trim() ? cfg.apiKey.trim() : null;
  } catch {
    return null;
  }
}

export async function verifyFirebaseBearerToken(authHeader?: string): Promise<VerifiedFirebaseUser | null> {
  if (!authHeader || typeof authHeader !== "string") return null;
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match) return null;
  const idToken = match[1].trim();
  if (!idToken || idToken.length > 8192) return null;

  const apiKey = getFirebaseWebApiKey();
  if (!apiKey) return null;

  try {
    const response = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ idToken }),
      }
    );
    if (!response.ok) return null;
    const data: any = await response.json();
    const user = data?.users?.[0];
    if (!user?.localId) return null;
    return {
      uid: String(user.localId),
      email: String(user.email || "").toLowerCase().trim(),
      emailVerified: Boolean(user.emailVerified),
    };
  } catch {
    return null;
  }
}

export async function isVerifiedSuperAdmin(
  firebaseUser: VerifiedFirebaseUser,
  getFirestoreDb: () => Promise<any | null>
): Promise<boolean> {
  if (firebaseUser.email === SUPERADMIN_EMAIL) return true;
  try {
    const db = await getFirestoreDb();
    if (!db) return false;
    const { doc, getDoc, collection, query, where, getDocs } = await import("firebase/firestore");

    const byUid = await getDoc(doc(db, "users", firebaseUser.uid));
    if (byUid.exists() && byUid.data()?.role === "superadmin") {
      return true;
    }

    if (firebaseUser.email) {
      const q = query(collection(db, "users"), where("email", "==", firebaseUser.email));
      const snap = await getDocs(q);
      if (snap.docs.some((d) => d.data()?.role === "superadmin")) {
        return true;
      }
    }
  } catch {
    return false;
  }
  return false;
}

export function upsertSuperAdminSubscription(params: {
  userId: string;
  userEmail: string;
  deviceLabel: string;
  subscription: PushSubscription;
}): { id: string; totalDevices: number } {
  ensureSubscriptionsLoaded();
  const id = hashEndpoint(params.subscription.endpoint);
  const now = new Date().toISOString();
  const existing = subscriptionsMap.get(id);
  subscriptionsMap.set(id, {
    id,
    userId: params.userId,
    userEmail: params.userEmail,
    deviceLabel: params.deviceLabel.slice(0, 180),
    subscription: params.subscription,
    createdAt: existing?.createdAt || now,
    updatedAt: now,
  });
  persistSubscriptions();
  return { id, totalDevices: subscriptionsMap.size };
}

export function removeSuperAdminSubscription(endpoint: string, ownerEmail: string): boolean {
  ensureSubscriptionsLoaded();
  const id = hashEndpoint(endpoint);
  const existing = subscriptionsMap.get(id);
  if (!existing) return false;
  if (existing.userEmail && ownerEmail && existing.userEmail !== ownerEmail) {
    return false;
  }
  const deleted = subscriptionsMap.delete(id);
  if (deleted) persistSubscriptions();
  return deleted;
}

export function getSuperAdminDeviceCount(): number {
  ensureSubscriptionsLoaded();
  return subscriptionsMap.size;
}

function checkRateLimit(): boolean {
  const now = Date.now();
  if (now - pushWindowStart > 60_000) {
    pushWindowStart = now;
    pushWindowCount = 0;
  }
  if (pushWindowCount >= 15) return false;
  pushWindowCount += 1;
  return true;
}

export function shouldSendVerificationPush(userId: string, requestedAt: string): boolean {
  const now = Date.now();
  for (const [k, ts] of recentVerificationPushes.entries()) {
    if (now - ts > 15 * 60_000) {
      recentVerificationPushes.delete(k);
    }
  }
  const key = `${userId}:${requestedAt || "latest"}`;
  const lastSent = recentVerificationPushes.get(key);
  if (lastSent && now - lastSent < 10 * 60_000) {
    return false;
  }
  if (!checkRateLimit()) return false;
  recentVerificationPushes.set(key, now);
  return true;
}

export async function dispatchPushToSuperAdmins(payload: {
  title: string;
  body: string;
  tag: string;
  url?: string;
  type?: string;
  badgeCount?: number;
}): Promise<{ configured: boolean; sentCount: number; failedCount: number; removedCount: number }> {
  const vapid = getVapidConfig();
  if (!vapid.configured) {
    return { configured: false, sentCount: 0, failedCount: 0, removedCount: 0 };
  }

  ensureSubscriptionsLoaded();
  const entries = Array.from(subscriptionsMap.values());
  if (entries.length === 0) {
    return { configured: true, sentCount: 0, failedCount: 0, removedCount: 0 };
  }

  const serializedPayload = JSON.stringify({
    source: "portalko-web-push",
    title: payload.title.slice(0, 140),
    body: payload.body.slice(0, 320),
    tag: payload.tag.slice(0, 80),
    data: {
      url: payload.url || VERIFICATION_ADMIN_URL,
      type: payload.type || "verification",
      badgeCount: typeof payload.badgeCount === "number" ? payload.badgeCount : 1,
    },
  });

  let sentCount = 0;
  let failedCount = 0;
  let removedCount = 0;

  await Promise.allSettled(
    entries.map(async (entry) => {
      try {
        await webpush.sendNotification(entry.subscription, serializedPayload, {
          TTL: 60 * 60 * 24,
          urgency: "high",
        });
        sentCount += 1;
      } catch (err: any) {
        const statusCode = Number(err?.statusCode);
        if (statusCode === 404 || statusCode === 410) {
          subscriptionsMap.delete(entry.id);
          removedCount += 1;
        } else {
          failedCount += 1;
        }
      }
    })
  );

  if (removedCount > 0) {
    persistSubscriptions();
  }

  return { configured: true, sentCount, failedCount, removedCount };
}

export async function countPendingVerificationUsers(getFirestoreDb: () => Promise<any | null>): Promise<number> {
  try {
    const db = await getFirestoreDb();
    if (!db) return 1;
    const { collection, query, where, getDocs } = await import("firebase/firestore");
    const snap = await getDocs(query(collection(db, "users"), where("verificationRequested", "==", true)));
    return snap.size;
  } catch {
    return 1;
  }
}

export async function verifyUserRequestedVerificationInFirestore(
  userId: string,
  getFirestoreDb: () => Promise<any | null>
): Promise<{ valid: boolean; name?: string; email?: string; note?: string; requestedAt?: string }> {
  if (!userId || userId.length > 128 || !/^[a-zA-Z0-9_\-@.]+$/.test(userId)) {
    return { valid: false };
  }
  try {
    const db = await getFirestoreDb();
    if (!db) return { valid: false };
    const { doc, getDoc } = await import("firebase/firestore");
    const snap = await getDoc(doc(db, "users", userId));
    if (!snap.exists()) return { valid: false };
    const data = snap.data() as any;
    if (data?.verificationRequested !== true) return { valid: false };
    return {
      valid: true,
      name: typeof data?.name === "string" ? data.name : "",
      email: typeof data?.email === "string" ? data.email : "",
      note: typeof data?.verificationNote === "string" ? data.verificationNote : "",
      requestedAt: typeof data?.verificationRequestedAt === "string" ? data.verificationRequestedAt : "",
    };
  } catch {
    return { valid: false };
  }
}
