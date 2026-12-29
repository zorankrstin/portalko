import {
  collection,
  doc,
  setDoc,
  updateDoc,
  deleteDoc,
  onSnapshot,
  query,
  limit,
  increment,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import type { SidebarAd, SidebarAdBadgeLabel, SidebarAdLinkType } from '../types';

const SIDEBAR_ADS_COLLECTION = 'sidebar_ads';
const LOCAL_STORAGE_CACHE_KEY = 'portalko_sidebar_small_ads_cache_v1';
const VALID_LABELS: SidebarAdBadgeLabel[] = ['OGLAS', 'PROMO', 'NOVO', 'PARTNER'];
const SAFE_DATA_IMAGE_RE = /^data:image\/(jpeg|jpg|png|webp|gif|avif);base64,/i;
const BARE_DOMAIN_RE = /^[a-zA-Z0-9-]+(\.[a-zA-Z0-9-]+)+(\/.*)?$/;

export const INTERNAL_PORTAL_PRESETS: Array<{ label: string; path: string }> = [
  { label: 'Naslovnica', path: '/' },
  { label: 'Novice', path: '/novice' },
  { label: 'Mali oglasi', path: '/mali-oglasi' },
  { label: 'Dogodki', path: '/dogodki' },
  { label: 'Akcije & Ugodnosti', path: '/akcije' },
  { label: 'Blog', path: '/blog' },
  { label: 'Spletni imenik', path: '/imenik' },
  { label: 'Vreme', path: '/vreme' },
];

export function isInternalPortalkoUrl(rawUrl: string): boolean {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed) return true;
  if (trimmed.startsWith('/')) return true;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    if (host === 'portalko.net' || host === 'www.portalko.net' || host === 'portalko.si' || host === 'www.portalko.si') {
      return true;
    }
    if (typeof window !== 'undefined' && parsed.origin === window.location.origin) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

export function sanitizeSidebarAdUrl(rawUrl: string): string | null {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.length > 1000) return null;
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) {
    return trimmed;
  }
  const candidate = trimmed.startsWith('//')
    ? `https:${trimmed}`
    : !/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed) && BARE_DOMAIN_RE.test(trimmed)
      ? `https://${trimmed}`
      : trimmed;
  if (candidate.length > 1000) return null;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

export function sanitizeSidebarAdImageUrl(rawImageUrl?: string): string {
  const trimmed = (rawImageUrl || '').trim();
  if (!trimmed) return '';
  if (trimmed.length > 350_000) return '';
  if (trimmed.startsWith('/') && !trimmed.startsWith('//')) return trimmed;
  if (SAFE_DATA_IMAGE_RE.test(trimmed)) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    return '';
  }
  return '';
}

export function extractDomainLabel(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (!trimmed || trimmed.startsWith('/')) return 'portalko.net';
  try {
    const parsed = new URL(trimmed);
    return parsed.hostname.replace(/^www\./i, '');
  } catch {
    return 'portalko.net';
  }
}

export function toInternalRelativePath(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    return `${parsed.pathname || '/'}${parsed.search}${parsed.hash}`;
  } catch {
    return '/';
  }
}

function getLocalTodayYmd(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function isSidebarAdCurrentlyVisible(ad: SidebarAd): boolean {
  if (!ad || !ad.isActive) return false;
  const todayStr = getLocalTodayYmd();
  if (ad.startDate && ad.startDate.trim() && ad.startDate.slice(0, 10) > todayStr) {
    return false;
  }
  if (ad.endDate && ad.endDate.trim() && ad.endDate.slice(0, 10) < todayStr) {
    return false;
  }
  return true;
}

function readCachedSidebarAds(): SidebarAd[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(LOCAL_STORAGE_CACHE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

let cachedSidebarAds: SidebarAd[] = readCachedSidebarAds();
const sidebarAdsSubscribers = new Set<(ads: SidebarAd[]) => void>();

function notifySidebarAdsSubscribers(ads: SidebarAd[]): void {
  const sorted = [...ads].sort((a, b) => (a.order || 0) - (b.order || 0));
  cachedSidebarAds = sorted;
  writeCachedSidebarAds(sorted);
  sidebarAdsSubscribers.forEach((cb) => {
    try {
      cb(sorted);
    } catch {
      // Ignore listener errors
    }
  });
}

function writeCachedSidebarAds(ads: SidebarAd[]): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(LOCAL_STORAGE_CACHE_KEY, JSON.stringify(ads));
  } catch {
    // Ignore storage quota errors
  }
}

function normalizeSidebarAd(docId: string, data: any): SidebarAd {
  const safeTarget = sanitizeSidebarAdUrl(data?.targetUrl || '') || '/';
  const linkType: SidebarAdLinkType =
    data?.linkType === 'external' || data?.linkType === 'internal'
      ? data.linkType
      : isInternalPortalkoUrl(safeTarget)
        ? 'internal'
        : 'external';
  const label: SidebarAdBadgeLabel = VALID_LABELS.includes(data?.label) ? data.label : 'OGLAS';

  return {
    id: docId,
    title: String(data?.title || '').slice(0, 120),
    description: String(data?.description || '').slice(0, 280),
    imageUrl: sanitizeSidebarAdImageUrl(data?.imageUrl),
    targetUrl: safeTarget,
    linkType,
    label,
    metaText: String(data?.metaText || '').slice(0, 80),
    isActive: Boolean(data?.isActive),
    order: typeof data?.order === 'number' && Number.isFinite(data.order) ? data.order : 1,
    startDate: typeof data?.startDate === 'string' ? data.startDate.slice(0, 32) : '',
    endDate: typeof data?.endDate === 'string' ? data.endDate.slice(0, 32) : '',
    clicksCount: typeof data?.clicksCount === 'number' && Number.isFinite(data.clicksCount) ? Math.max(0, Math.floor(data.clicksCount)) : 0,
    createdAt: typeof data?.createdAt === 'string' ? data.createdAt : new Date().toISOString(),
    updatedAt: typeof data?.updatedAt === 'string' ? data.updatedAt : undefined,
    createdBy: typeof data?.createdBy === 'string' ? data.createdBy.slice(0, 128) : undefined,
    createdById: typeof data?.createdById === 'string' ? data.createdById.slice(0, 128) : undefined,
  };
}

export function subscribeToSidebarAds(
  onUpdate: (ads: SidebarAd[]) => void
): () => void {
  sidebarAdsSubscribers.add(onUpdate);
  if (cachedSidebarAds.length > 0) {
    onUpdate(cachedSidebarAds);
  }

  let firestoreUnsub: (() => void) | null = null;
  try {
    const q = query(
      collection(db, SIDEBAR_ADS_COLLECTION),
      limit(50)
    );

    firestoreUnsub = onSnapshot(
      q,
      (snapshot) => {
        const list = snapshot.docs
          .map((d) => normalizeSidebarAd(d.id, d.data()))
          .sort((a, b) => (a.order || 0) - (b.order || 0));
        notifySidebarAdsSubscribers(list);
      },
      (err) => {
        console.warn('[SidebarAds] onSnapshot notice:', err?.message || err);
        onUpdate(cachedSidebarAds);
      }
    );
  } catch (err) {
    console.warn('[SidebarAds] subscription init error:', err);
  }

  return () => {
    sidebarAdsSubscribers.delete(onUpdate);
    if (firestoreUnsub) firestoreUnsub();
  };
}

export async function saveSidebarAd(
  input: Omit<SidebarAd, 'id' | 'clicksCount' | 'createdAt' | 'updatedAt'> & {
    id?: string;
    clicksCount?: number;
    createdAt?: string;
  }
): Promise<SidebarAd> {
  const safeTarget = sanitizeSidebarAdUrl(input.targetUrl);
  if (!safeTarget) {
    throw new Error('Ciljna povezava mora začeti z https://, http:// ali / (notranja pot).');
  }

  const cleanTitle = (input.title || '').trim().slice(0, 120);
  if (!cleanTitle) {
    throw new Error('Naslov oglasa je obvezen.');
  }

  const cleanId = input.id && /^[a-zA-Z0-9_\-]+$/.test(input.id)
    ? input.id
    : `sbad-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  const now = new Date().toISOString();
  const payload: SidebarAd = {
    id: cleanId,
    title: cleanTitle,
    description: (input.description || '').trim().slice(0, 280),
    imageUrl: sanitizeSidebarAdImageUrl(input.imageUrl),
    targetUrl: safeTarget,
    linkType: input.linkType === 'external' ? 'external' : 'internal',
    label: VALID_LABELS.includes(input.label) ? input.label : 'OGLAS',
    metaText: (input.metaText || '').trim().slice(0, 80),
    isActive: Boolean(input.isActive),
    order: Number.isFinite(Number(input.order)) ? Math.max(0, Math.min(10000, Math.floor(Number(input.order)))) : 1,
    startDate: (input.startDate || '').trim().slice(0, 32),
    endDate: (input.endDate || '').trim().slice(0, 32),
    clicksCount: typeof input.clicksCount === 'number' && Number.isFinite(input.clicksCount) ? Math.max(0, Math.floor(input.clicksCount)) : 0,
    createdAt: input.createdAt || now,
    updatedAt: now,
    createdBy: (input.createdBy || 'Administrator').slice(0, 128),
    createdById: (input.createdById || '').slice(0, 128),
  };

  try {
    const docRef = doc(db, SIDEBAR_ADS_COLLECTION, cleanId);
    await setDoc(docRef, payload);
    const exists = cachedSidebarAds.some((a) => a.id === cleanId);
    const nextList = exists
      ? cachedSidebarAds.map((a) => (a.id === cleanId ? payload : a))
      : [...cachedSidebarAds, payload];
    notifySidebarAdsSubscribers(nextList);
    return payload;
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, `${SIDEBAR_ADS_COLLECTION}/${cleanId}`);
    throw err;
  }
}

export async function toggleSidebarAdStatus(adId: string, nextActive: boolean): Promise<void> {
  const now = new Date().toISOString();
  try {
    const docRef = doc(db, SIDEBAR_ADS_COLLECTION, adId);
    await updateDoc(docRef, {
      isActive: Boolean(nextActive),
      updatedAt: now,
    });
    notifySidebarAdsSubscribers(
      cachedSidebarAds.map((a) =>
        a.id === adId ? { ...a, isActive: Boolean(nextActive), updatedAt: now } : a
      )
    );
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${SIDEBAR_ADS_COLLECTION}/${adId}`);
    throw err;
  }
}

export async function deleteSidebarAd(adId: string): Promise<void> {
  try {
    const docRef = doc(db, SIDEBAR_ADS_COLLECTION, adId);
    await deleteDoc(docRef);
    notifySidebarAdsSubscribers(cachedSidebarAds.filter((a) => a.id !== adId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `${SIDEBAR_ADS_COLLECTION}/${adId}`);
    throw err;
  }
}

export async function recordSidebarAdClick(adId: string): Promise<void> {
  if (!adId || !/^[a-zA-Z0-9_\-]+$/.test(adId)) return;
  try {
    const docRef = doc(db, SIDEBAR_ADS_COLLECTION, adId);
    await updateDoc(docRef, {
      clicksCount: increment(1),
    });
  } catch {
    // Non-blocking analytics increment
  }
}
