import { useEffect, useRef, useState, useCallback } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { computeCanonicalShareKey, normalizeShareTargetType, ShareTargetType } from './firestoreService';

export interface PostMetricEntry {
  impressionsCount: number;
  clicksCount: number;
}

const METRICS_CACHE_KEY = 'portalko_post_metrics_v1';
const SEEN_IMPRESSIONS_SESSION_KEY = 'portalko_seen_impressions_v1';
const IMPRESSION_DWELL_MS = 800;
const IMPRESSION_FLUSH_MS = 3000;

type MetricsMap = Record<string, PostMetricEntry>;
type Listener = (map: MetricsMap) => void;

let cachedMetrics: MetricsMap | null = null;
let sharedUnsubscribe: (() => void) | null = null;
const listeners = new Set<Listener>();

// Pending batched impression writes to protect Firestore quota
const pendingImpressionQueue = new Map<string, { targetId: string; targetType: ShareTargetType }>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
let seenKeysSession: Set<string> | null = null;

function loadCachedMetrics(): MetricsMap {
  if (cachedMetrics) return cachedMetrics;
  try {
    const raw = localStorage.getItem(METRICS_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        cachedMetrics = parsed;
        return cachedMetrics!;
      }
    }
  } catch {
    // ignore storage errors
  }
  cachedMetrics = {};
  return cachedMetrics;
}

function saveCachedMetrics(map: MetricsMap): void {
  try {
    localStorage.setItem(METRICS_CACHE_KEY, JSON.stringify(map));
  } catch {
    // ignore storage quota errors
  }
}

function getSeenImpressionsSet(): Set<string> {
  if (seenKeysSession) return seenKeysSession;
  try {
    const raw = sessionStorage.getItem(SEEN_IMPRESSIONS_SESSION_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        seenKeysSession = new Set(parsed.filter((v) => typeof v === 'string'));
        return seenKeysSession;
      }
    }
  } catch {
    // ignore storage errors
  }
  seenKeysSession = new Set();
  return seenKeysSession;
}

function markImpressionSeenInSession(key: string): void {
  const seen = getSeenImpressionsSet();
  seen.add(key);
  try {
    // Bound stored keys in sessionStorage
    const arr = Array.from(seen).slice(-500);
    sessionStorage.setItem(SEEN_IMPRESSIONS_SESSION_KEY, JSON.stringify(arr));
  } catch {
    // ignore storage errors
  }
}

function notifyListeners(): void {
  const current = loadCachedMetrics();
  listeners.forEach((cb) => cb(current));
}

export function subscribeToAllPostMetrics(onUpdate: Listener): () => void {
  onUpdate(loadCachedMetrics());
  listeners.add(onUpdate);
  ensureSubscription();
  return () => {
    listeners.delete(onUpdate);
  };
}

function ensureSubscription(): void {
  if (sharedUnsubscribe) return;
  try {
    sharedUnsubscribe = onSnapshot(
      collection(db, 'post_metrics'),
      (snapshot) => {
        const nextMap: MetricsMap = { ...loadCachedMetrics() };
        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data();
          const impressionsCount =
            typeof data?.impressionsCount === 'number' && data.impressionsCount >= 0
              ? Math.floor(data.impressionsCount)
              : 0;
          const clicksCount =
            typeof data?.clicksCount === 'number' && data.clicksCount >= 0
              ? Math.floor(data.clicksCount)
              : 0;
          const existing = nextMap[docSnap.id];
          // Keep max so optimistic local increments do not flicker backward before server ack
          nextMap[docSnap.id] = {
            impressionsCount: Math.max(existing?.impressionsCount ?? 0, impressionsCount),
            clicksCount: Math.max(existing?.clicksCount ?? 0, clicksCount),
          };
        });
        cachedMetrics = nextMap;
        saveCachedMetrics(nextMap);
        notifyListeners();
      },
      () => {
        // Offline / transient read failure: keep local cache
      }
    );
  } catch {
    // ignore init errors
  }
}

function subscribeToPostMetrics(cb: Listener): () => void {
  listeners.add(cb);
  cb(loadCachedMetrics());
  ensureSubscription();
  return () => {
    listeners.delete(cb);
    if (listeners.size === 0 && sharedUnsubscribe) {
      sharedUnsubscribe();
      sharedUnsubscribe = null;
    }
  };
}

function applyOptimisticDelta(key: string, field: 'impressionsCount' | 'clicksCount'): void {
  const map = { ...loadCachedMetrics() };
  const prev = map[key] || { impressionsCount: 0, clicksCount: 0 };
  map[key] = {
    ...prev,
    [field]: prev[field] + 1,
  };
  cachedMetrics = map;
  saveCachedMetrics(map);
  notifyListeners();
}

async function persistMetricIncrement(
  key: string,
  targetId: string,
  targetType: ShareTargetType,
  field: 'impressionsCount' | 'clicksCount'
): Promise<void> {
  if (!key || !/^[a-zA-Z0-9_-]{1,128}$/.test(key)) return;
  const normType = normalizeShareTargetType(targetType);
  const safeTargetId = (targetId || key).trim().slice(0, 256) || key;
  const docRef = doc(db, 'post_metrics', key);

  try {
    await runTransaction(db, async (tx) => {
      const snap = await tx.get(docRef);
      const nowIso = new Date().toISOString();
      if (!snap.exists()) {
        tx.set(docRef, {
          id: key,
          targetId: safeTargetId,
          targetType: normType,
          impressionsCount: field === 'impressionsCount' ? 1 : 0,
          clicksCount: field === 'clicksCount' ? 1 : 0,
          updatedAt: nowIso,
        });
        return;
      }

      const data = snap.data();
      const prevImpressions =
        typeof data?.impressionsCount === 'number' && data.impressionsCount >= 0
          ? Math.floor(data.impressionsCount)
          : 0;
      const prevClicks =
        typeof data?.clicksCount === 'number' && data.clicksCount >= 0
          ? Math.floor(data.clicksCount)
          : 0;

      tx.update(docRef, {
        impressionsCount: field === 'impressionsCount' ? prevImpressions + 1 : prevImpressions,
        clicksCount: field === 'clicksCount' ? prevClicks + 1 : prevClicks,
        updatedAt: nowIso,
      });
    });
  } catch {
    // Graceful silent fallback so UI never breaks on offline/quota limits
  }
}

function flushImpressionQueue(): void {
  if (flushTimer) {
    clearTimeout(flushTimer);
    flushTimer = null;
  }
  if (pendingImpressionQueue.size === 0) return;
  const entries = Array.from(pendingImpressionQueue.entries());
  pendingImpressionQueue.clear();

  entries.forEach(([key, meta]) => {
    void persistMetricIncrement(key, meta.targetId, meta.targetType, 'impressionsCount');
  });
}

if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushImpressionQueue);
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') {
      flushImpressionQueue();
    }
  });
}

export function queueImpression(params: {
  key: string;
  targetId: string;
  targetType: ShareTargetType;
}): void {
  if (!params.key) return;
  if (getSeenImpressionsSet().has(params.key)) return;

  markImpressionSeenInSession(params.key);
  applyOptimisticDelta(params.key, 'impressionsCount');
  pendingImpressionQueue.set(params.key, {
    targetId: params.targetId,
    targetType: params.targetType,
  });

  if (!flushTimer) {
    flushTimer = setTimeout(flushImpressionQueue, IMPRESSION_FLUSH_MS);
  }
}

export function recordOutboundClick(params: {
  key: string;
  targetId: string;
  targetType: ShareTargetType;
}): void {
  if (!params.key) return;
  applyOptimisticDelta(params.key, 'clicksCount');
  void persistMetricIncrement(params.key, params.targetId, params.targetType, 'clicksCount');
}

export function useOutboundCardMetrics(params: {
  id?: string;
  type: ShareTargetType | string;
  url?: string;
  enabled: boolean;
}) {
  const { id, type, url, enabled } = params;
  const ref = useRef<HTMLElement | null>(null);
  const dwellTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const key = enabled
    ? computeCanonicalShareKey({ id, type, url })
    : '';
  const normType = normalizeShareTargetType(type);
  const targetId = (normType === 'news' && url ? url : (id || url || key)).trim();

  const [metrics, setMetrics] = useState<PostMetricEntry>(() => {
    if (!key) return { impressionsCount: 0, clicksCount: 0 };
    return loadCachedMetrics()[key] || { impressionsCount: 0, clicksCount: 0 };
  });

  useEffect(() => {
    if (!enabled || !key) return;
    return subscribeToPostMetrics((map) => {
      const entry = map[key];
      if (entry) {
        setMetrics((prev) =>
          prev.impressionsCount === entry.impressionsCount &&
          prev.clicksCount === entry.clicksCount
            ? prev
            : entry
        );
      }
    });
  }, [enabled, key]);

  useEffect(() => {
    if (!enabled || !key || typeof IntersectionObserver === 'undefined') return;
    if (getSeenImpressionsSet().has(key)) return;
    const node = ref.current;
    if (!node) return;

    const observer = new IntersectionObserver(
      (entries) => {
        const entry = entries[0];
        if (!entry) return;
        if (entry.isIntersecting && entry.intersectionRatio >= 0.5) {
          if (!dwellTimerRef.current) {
            dwellTimerRef.current = setTimeout(() => {
              dwellTimerRef.current = null;
              queueImpression({ key, targetId, targetType: normType });
              observer.disconnect();
            }, IMPRESSION_DWELL_MS);
          }
        } else if (dwellTimerRef.current) {
          clearTimeout(dwellTimerRef.current);
          dwellTimerRef.current = null;
        }
      },
      { threshold: [0.5] }
    );

    observer.observe(node);
    return () => {
      observer.disconnect();
      if (dwellTimerRef.current) {
        clearTimeout(dwellTimerRef.current);
        dwellTimerRef.current = null;
      }
    };
  }, [enabled, key, targetId, normType]);

  const recordClick = useCallback(() => {
    if (!enabled || !key) return;
    recordOutboundClick({ key, targetId, targetType: normType });
  }, [enabled, key, targetId, normType]);

  return {
    ref,
    impressionsCount: metrics.impressionsCount,
    clicksCount: metrics.clicksCount,
    recordClick,
  };
}
