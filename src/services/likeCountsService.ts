import { useEffect, useMemo, useState } from 'react';
import {
  collection,
  doc,
  onSnapshot,
  runTransaction,
} from 'firebase/firestore';
import { db } from '../lib/firebase';
import { computeCanonicalShareKey, normalizeShareTargetType, ShareTargetType } from './firestoreService';

const STORAGE_CACHE_KEY = 'portalko_like_counts_v1';

let likeCountsCache: Record<string, number> = {};
let hasLoadedCache = false;
let activeFirestoreUnsub: (() => void) | null = null;
let subscriberCount = 0;
const listeners = new Set<(counts: Record<string, number>) => void>();

function readLocalCache(): Record<string, number> {
  if (hasLoadedCache) return likeCountsCache;
  hasLoadedCache = true;
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') {
        const cleaned: Record<string, number> = {};
        for (const [k, v] of Object.entries(parsed)) {
          if (typeof v === 'number' && Number.isFinite(v) && v >= 0) {
            cleaned[k] = Math.floor(v);
          }
        }
        likeCountsCache = cleaned;
      }
    }
  } catch {
    // ignore storage errors
  }
  return likeCountsCache;
}

function writeLocalCache(data: Record<string, number>) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(data));
  } catch {
    // ignore quota errors
  }
}

function notifyListeners() {
  for (const listener of listeners) {
    listener(likeCountsCache);
  }
}

function ensureSharedSubscription() {
  if (activeFirestoreUnsub) return;
  try {
    activeFirestoreUnsub = onSnapshot(
      collection(db, 'like_counts'),
      (snapshot) => {
        const next: Record<string, number> = {};
        snapshot.docs.forEach((docSnap) => {
          const data = docSnap.data();
          if (data && typeof data.likesCount === 'number' && data.likesCount >= 0) {
            next[docSnap.id] = Math.floor(data.likesCount);
          }
        });
        likeCountsCache = next;
        writeLocalCache(next);
        notifyListeners();
      },
      (err) => {
        console.warn('[likeCountsService] Listener error:', err);
      }
    );
  } catch (err) {
    console.warn('[likeCountsService] Failed to attach listener:', err);
  }
}

export function subscribeToExternalLikeCounts(onUpdate: (counts: Record<string, number>) => void): () => void {
  const initial = readLocalCache();
  onUpdate(initial);

  subscriberCount += 1;
  listeners.add(onUpdate);
  ensureSharedSubscription();

  return () => {
    listeners.delete(onUpdate);
    subscriberCount = Math.max(0, subscriberCount - 1);
    if (subscriberCount === 0 && activeFirestoreUnsub) {
      activeFirestoreUnsub();
      activeFirestoreUnsub = null;
    }
  };
}

export function getExternalLikeCountKey(params: {
  id: string;
  type: ShareTargetType | string;
  url?: string;
}): string {
  const normalizedType = normalizeShareTargetType(params.type);
  const rawId = (params.id || '').trim() || 'item';
  return computeCanonicalShareKey({ type: normalizedType, id: rawId, url: params.url });
}

export async function adjustExternalLikeCountInFirestore(params: {
  id: string;
  type: ShareTargetType | string;
  url?: string;
  delta: 1 | -1;
}): Promise<number> {
  const targetType = normalizeShareTargetType(params.type);
  const rawTargetId = ((params.url && targetType === 'news' ? params.url : params.id) || 'item').slice(0, 256);
  const targetKey = getExternalLikeCountKey({ id: params.id, type: targetType, url: params.url });
  const ref = doc(db, 'like_counts', targetKey);

  // Optimistic local update
  const current = readLocalCache()[targetKey] || 0;
  const optimistic = Math.max(0, current + params.delta);
  likeCountsCache = { ...likeCountsCache, [targetKey]: optimistic };
  writeLocalCache(likeCountsCache);
  notifyListeners();

  try {
    const finalCount = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const nowIso = new Date().toISOString();
      if (!snap.exists()) {
        if (params.delta < 0) return 0;
        tx.set(ref, {
          id: targetKey,
          targetId: rawTargetId,
          targetType,
          likesCount: 1,
          updatedAt: nowIso,
        });
        return 1;
      }
      const data = snap.data();
      const prev = typeof data?.likesCount === 'number' ? Math.max(0, Math.floor(data.likesCount)) : 0;
      const next = Math.max(0, prev + params.delta);
      if (next === prev) return prev;
      tx.update(ref, {
        likesCount: next,
        updatedAt: nowIso,
      });
      return next;
    });

    likeCountsCache = { ...likeCountsCache, [targetKey]: finalCount };
    writeLocalCache(likeCountsCache);
    notifyListeners();
    return finalCount;
  } catch (err) {
    console.warn('[likeCountsService] Failed to persist like count:', err);
    return current;
  }
}

export function useExternalLikeCount(params: {
  id: string;
  type: ShareTargetType | string;
  url?: string;
  enabled?: boolean;
}): number {
  const { id, type, url, enabled = true } = params;
  const targetKey = useMemo(() => {
    if (!enabled || !id) return '';
    return getExternalLikeCountKey({ id, type, url });
  }, [enabled, id, type, url]);

  const [count, setCount] = useState<number>(() => {
    if (!enabled || !targetKey) return 0;
    return readLocalCache()[targetKey] || 0;
  });

  useEffect(() => {
    if (!enabled || !targetKey) {
      setCount(0);
      return;
    }
    return subscribeToExternalLikeCounts((all) => {
      setCount(all[targetKey] || 0);
    });
  }, [enabled, targetKey]);

  return count;
}
