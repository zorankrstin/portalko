import { doc, getDoc, onSnapshot, runTransaction } from 'firebase/firestore';
import { db } from '../lib/firebase';
import { computeCanonicalShareKey, normalizeAuthorFollowKey, normalizeShareTargetType, ShareTargetType } from './firestoreService';
import { getExternalSourceUrl } from '../utils/postModeUtils';
import type { PostMetricEntry } from './postMetricsService';

export interface AuthorStatsData {
  id: string;
  totalPosts: number;
  totalViews: number;
  totalLikes: number;
  deletedPosts: number;
  deletedViews: number;
  deletedLikes: number;
  updatedAt?: string;
}

const EMPTY_STATS = (id: string): AuthorStatsData => ({
  id,
  totalPosts: 0,
  totalViews: 0,
  totalLikes: 0,
  deletedPosts: 0,
  deletedViews: 0,
  deletedLikes: 0,
});

const STORAGE_CACHE_KEY = 'portalko_author_stats_v1';

function readCache(): Record<string, AuthorStatsData> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(STORAGE_CACHE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === 'object') return parsed;
    }
  } catch {
    // ignore storage errors
  }
  return {};
}

function writeCacheEntry(key: string, data: AuthorStatsData): void {
  if (typeof window === 'undefined') return;
  try {
    const all = readCache();
    all[key] = data;
    window.localStorage.setItem(STORAGE_CACHE_KEY, JSON.stringify(all));
  } catch {
    // ignore quota errors
  }
}

function sanitizeInt(val: unknown): number {
  const n = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(n) || n < 0) return 0;
  return Math.floor(n);
}

function isValidStatsKey(key: string): boolean {
  return /^[a-zA-Z0-9_-]{1,128}$/.test(key);
}

export function getCachedAuthorStats(authorKey: string): AuthorStatsData {
  if (!authorKey) return EMPTY_STATS('');
  return readCache()[authorKey] || EMPTY_STATS(authorKey);
}

export function subscribeToAuthorStats(
  authorKey: string,
  onUpdate: (stats: AuthorStatsData) => void
): () => void {
  if (!authorKey || !isValidStatsKey(authorKey)) {
    onUpdate(EMPTY_STATS(''));
    return () => {};
  }

  onUpdate(getCachedAuthorStats(authorKey));

  const ref = doc(db, 'author_stats', authorKey);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onUpdate(getCachedAuthorStats(authorKey));
        return;
      }
      const d = snap.data();
      const next: AuthorStatsData = {
        id: authorKey,
        totalPosts: sanitizeInt(d?.totalPosts),
        totalViews: sanitizeInt(d?.totalViews),
        totalLikes: sanitizeInt(d?.totalLikes),
        deletedPosts: sanitizeInt(d?.deletedPosts),
        deletedViews: sanitizeInt(d?.deletedViews),
        deletedLikes: sanitizeInt(d?.deletedLikes),
        updatedAt: typeof d?.updatedAt === 'string' ? d.updatedAt : undefined,
      };
      writeCacheEntry(authorKey, next);
      onUpdate(next);
    },
    (err) => {
      console.warn('[authorStatsService] Listener error:', err);
    }
  );
}

export function getOutboundMetricsViewsForItem(
  item: {
    id: string;
    type: 'post' | 'ad' | 'event' | 'deal' | 'blog' | 'news';
    postEntryType?: string;
    embedCode?: string;
    isExternalEmbed?: boolean;
    externalUrl?: string;
    dealLink?: string;
    ticketUrl?: string;
    sourceDomain?: string;
    sourceName?: string;
  },
  metricsMap: Record<string, PostMetricEntry>
): number {
  const externalUrl = getExternalSourceUrl({
    postEntryType: item.postEntryType as any,
    embedCode: item.embedCode,
    isExternalEmbed: item.isExternalEmbed,
    externalUrl: item.externalUrl,
    dealLink: item.dealLink,
    link: item.ticketUrl,
    sourceDomain: item.sourceDomain,
    sourceName: item.sourceName,
  });

  const metricType: ShareTargetType = normalizeShareTargetType(item.type === 'post' ? 'blog' : item.type);
  const key = computeCanonicalShareKey({
    id: item.id,
    type: metricType,
    url: externalUrl || undefined,
  });
  const entry = metricsMap[key];
  if (!entry) return 0;
  return sanitizeInt(entry.impressionsCount) + sanitizeInt(entry.clicksCount);
}

export async function syncAuthorStatsHighWaterMark(
  authorKey: string,
  candidate: {
    totalPosts: number;
    totalViews: number;
    totalLikes: number;
  }
): Promise<void> {
  if (!authorKey || !isValidStatsKey(authorKey)) return;

  const targetPosts = sanitizeInt(candidate.totalPosts);
  const targetViews = sanitizeInt(candidate.totalViews);
  const targetLikes = sanitizeInt(candidate.totalLikes);

  const ref = doc(db, 'author_stats', authorKey);
  try {
    const saved = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const nowIso = new Date().toISOString();
      if (!snap.exists()) {
        const initial: AuthorStatsData = {
          id: authorKey,
          totalPosts: targetPosts,
          totalViews: targetViews,
          totalLikes: targetLikes,
          deletedPosts: 0,
          deletedViews: 0,
          deletedLikes: 0,
          updatedAt: nowIso,
        };
        tx.set(ref, initial);
        return initial;
      }

      const d = snap.data();
      const prevPosts = sanitizeInt(d?.totalPosts);
      const prevViews = sanitizeInt(d?.totalViews);
      const prevLikes = sanitizeInt(d?.totalLikes);
      const deletedPosts = sanitizeInt(d?.deletedPosts);
      const deletedViews = sanitizeInt(d?.deletedViews);
      const deletedLikes = sanitizeInt(d?.deletedLikes);

      const nextPosts = Math.max(prevPosts, targetPosts);
      const nextViews = Math.max(prevViews, targetViews);
      const nextLikes = Math.max(prevLikes, targetLikes);

      // Skip no-op write
      if (nextPosts === prevPosts && nextViews === prevViews && nextLikes === prevLikes) {
        return {
          id: authorKey,
          totalPosts: prevPosts,
          totalViews: prevViews,
          totalLikes: prevLikes,
          deletedPosts,
          deletedViews,
          deletedLikes,
        };
      }

      const updated: AuthorStatsData = {
        id: authorKey,
        totalPosts: nextPosts,
        totalViews: nextViews,
        totalLikes: nextLikes,
        deletedPosts,
        deletedViews,
        deletedLikes,
        updatedAt: nowIso,
      };
      tx.update(ref, updated as any);
      return updated;
    });
    writeCacheEntry(authorKey, saved);
  } catch (err) {
    console.warn('[authorStatsService] Failed to sync high-water mark:', err);
  }
}

export async function bankDeletedDocumentStats(params: {
  collection: 'posts' | 'ads' | 'events';
  docId: string;
  data: Record<string, any> | undefined;
}): Promise<void> {
  const { collection, docId, data } = params;
  if (!data) return;

  // Do not count drafts, pending, rejected, or archived items that were never publicly visible
  const status = String(data.status || '').toLowerCase().trim();
  if (status === 'osnutek' || status === 'draft' || status === 'pending' || status === 'rejected' || status === 'archived') {
    return;
  }

  const authorId = (data.authorId || data.organizerId || data.partnerId || '') as string;
  const authorName = (data.authorName || data.organizer || data.partner || '') as string;
  const authorKey = normalizeAuthorFollowKey(authorId, authorName);
  if (!authorKey || !isValidStatsKey(authorKey)) return;

  const isDeal =
    collection === 'posts' &&
    (data.category === 'deal' ||
      data.category === 'ugodnosti' ||
      data.categoryName === 'Ugodnosti' ||
      data.categoryName === 'Ugodnost');
  const metricType: ShareTargetType =
    collection === 'ads'
      ? 'ad'
      : collection === 'events'
      ? 'event'
      : isDeal
      ? 'deal'
      : 'blog';

  let outboundViews = 0;
  try {
    const externalUrl = getExternalSourceUrl({
      postEntryType: data.postEntryType,
      embedCode: data.embedCode,
      isExternalEmbed: data.isExternalEmbed,
      externalUrl: data.externalUrl,
      dealLink: data.dealLink,
      link: data.ticketUrl,
      sourceDomain: data.sourceDomain,
      sourceName: data.sourceName,
    });
    const metricKey = computeCanonicalShareKey({
      id: docId,
      type: metricType,
      url: externalUrl || undefined,
    });
    const metricSnap = await getDoc(doc(db, 'post_metrics', metricKey));
    if (metricSnap.exists()) {
      const m = metricSnap.data();
      outboundViews = sanitizeInt(m?.impressionsCount) + sanitizeInt(m?.clicksCount);
    }
  } catch {
    // ignore optional metric read error
  }

  const addedViews = sanitizeInt(data.viewsCount) + outboundViews;
  const addedLikes = sanitizeInt(data.likesCount) + sanitizeInt(data.lovesCount);

  const ref = doc(db, 'author_stats', authorKey);
  try {
    const saved = await runTransaction(db, async (tx) => {
      const snap = await tx.get(ref);
      const nowIso = new Date().toISOString();
      if (!snap.exists()) {
        const initial: AuthorStatsData = {
          id: authorKey,
          totalPosts: 1,
          totalViews: addedViews,
          totalLikes: addedLikes,
          deletedPosts: 1,
          deletedViews: addedViews,
          deletedLikes: addedLikes,
          updatedAt: nowIso,
        };
        tx.set(ref, initial);
        return initial;
      }

      const d = snap.data();
      const prevTotalPosts = sanitizeInt(d?.totalPosts);
      const prevTotalViews = sanitizeInt(d?.totalViews);
      const prevTotalLikes = sanitizeInt(d?.totalLikes);
      const nextDeletedPosts = sanitizeInt(d?.deletedPosts) + 1;
      const nextDeletedViews = sanitizeInt(d?.deletedViews) + addedViews;
      const nextDeletedLikes = sanitizeInt(d?.deletedLikes) + addedLikes;

      const updated: AuthorStatsData = {
        id: authorKey,
        totalPosts: Math.max(prevTotalPosts, nextDeletedPosts),
        totalViews: Math.max(prevTotalViews, nextDeletedViews),
        totalLikes: Math.max(prevTotalLikes, nextDeletedLikes),
        deletedPosts: nextDeletedPosts,
        deletedViews: nextDeletedViews,
        deletedLikes: nextDeletedLikes,
        updatedAt: nowIso,
      };
      tx.update(ref, updated as any);
      return updated;
    });
    writeCacheEntry(authorKey, saved);
  } catch (err) {
    console.warn('[authorStatsService] Failed to bank deleted item stats:', err);
  }
}
