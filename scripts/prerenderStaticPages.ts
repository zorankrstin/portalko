/**
 * Build-time Static Prerendering Script for Public Portalko Pages
 * Reads built dist/index.html and writes prerendered HTML files to dist/<route>/index.html
 * for public pages, categories, articles, ads, events, Imenik entries, and top tags.
 * Keeps dist/index.html clean as the SPA fallback for Netlify / Node dynamic serving.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { initializeApp, getApps, getApp } from 'firebase/app';
import { getFirestore, collection, getDocs, doc, getDoc } from 'firebase/firestore';
import { SITE_URL, isLiveSitemapDoc } from '../src/utils/sitemapGenerator';
import { buildPostUrl, buildTagUrl, buildWeatherUrl, slugify } from '../src/utils/urlUtils';
import { SLOVENIAN_WEATHER_CITIES } from '../src/data/weatherCities';
import {
  CachedOgDoc,
  OgCollectionName,
  OgLookupDeps,
  ServerPageSeoEntry,
  ServerTagSeoEntry,
  ServerWeatherSeoEntry,
  injectOgTagsIntoSpaHtml,
} from '../src/services/ogMetaGeneratorService';
import {
  isPublicPrerenderRoute,
  resolvePrerenderedPublicPage,
} from '../src/services/ssrPrerenderService';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');
const distIndexPath = path.join(distDir, 'index.html');

const MAX_STATIC_PRERENDER_ROUTES = 500;
const FIRESTORE_FETCH_TIMEOUT_MS = 7000;

async function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<T>((resolve) => {
        timer = setTimeout(() => resolve(fallback), timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isDealDoc(data: Record<string, any>): boolean {
  const cat = String(data.category || '').toLowerCase();
  const catName = String(data.categoryName || '').toLowerCase();
  return (
    cat === 'deal' ||
    cat === 'ugodnosti' ||
    cat.startsWith('deal') ||
    catName.includes('ugodnost') ||
    catName.includes('akcij') ||
    catName.includes('popust') ||
    Boolean(data.dealLink || data.discount || data.promoCode)
  );
}

function resolveSafeDistOutputFile(routePath: string): string | null {
  const clean = routePath.replace(/^\/+|\/+$/g, '');
  if (!clean) return null; // Never overwrite dist/index.html
  if (clean.includes('..') || clean.includes('?') || clean.includes('#')) return null;

  const segments = clean
    .split('/')
    .map((seg) => {
      try {
        return decodeURIComponent(seg).trim();
      } catch {
        return seg.trim();
      }
    })
    .filter(Boolean);

  if (segments.length === 0) return null;
  if (segments.some((s) => s === '.' || s === '..' || /[<>:"|?*\0]/.test(s))) {
    return null;
  }

  const targetDir = path.resolve(distDir, ...segments);
  if (!targetDir.startsWith(distDir + path.sep)) {
    return null;
  }
  return path.join(targetDir, 'index.html');
}

async function runStaticPrerender() {
  if (!fs.existsSync(distIndexPath)) {
    console.warn('dist/index.html not found; skipping static prerendering.');
    return;
  }

  const templateHtml = fs.readFileSync(distIndexPath, 'utf8');
  let db: any = null;

  try {
    const configPath = path.join(rootDir, 'firebase-applet-config.json');
    if (fs.existsSync(configPath)) {
      const cfg = JSON.parse(fs.readFileSync(configPath, 'utf8'));
      const app = getApps().length > 0 ? getApp() : initializeApp(cfg);
      db = getFirestore(app, cfg.firestoreDatabaseId);
    }
  } catch (err: any) {
    console.warn('Could not initialize Firebase for static prerendering:', err?.message || err);
  }

  const fetchCollection = async (fsColName: string): Promise<CachedOgDoc[]> => {
    if (!db) return [];
    try {
      const snap = await withTimeout(
        getDocs(collection(db, fsColName)),
        FIRESTORE_FETCH_TIMEOUT_MS,
        null as any
      );
      if (!snap?.docs) return [];
      return snap.docs.map((d: any) => ({ id: d.id, data: d.data() || {} }));
    } catch (err: any) {
      console.warn(`Prerender collection fetch skipped (${fsColName}):`, err?.message || err);
      return [];
    }
  };

  const [postDocs, adDocs, eventDocs, dirDocs, dirCatDocs, portalSettingsSnap, seoSettingsSnap] = await Promise.all([
    fetchCollection('posts'),
    fetchCollection('ads'),
    fetchCollection('events'),
    fetchCollection('directory_entries'),
    fetchCollection('directory_categories'),
    db
      ? withTimeout(getDoc(doc(db, 'settings', 'portal')), 4000, null as any).catch(() => null)
      : Promise.resolve(null),
    db
      ? withTimeout(getDoc(doc(db, 'settings', 'seo')), 4000, null as any).catch(() => null)
      : Promise.resolve(null),
  ]);

  const directoryCategories = dirCatDocs.map((d) => ({
    id: d.id,
    name: typeof d.data?.name === 'string' ? d.data.name : undefined,
    slug: typeof d.data?.slug === 'string' ? d.data.slug : undefined,
  }));

  const portalData = portalSettingsSnap?.exists?.() ? (portalSettingsSnap.data() as any) : null;
  const portalFallbackImage =
    portalData?.useFallbackForMissingImages && typeof portalData?.fallbackImageUrl === 'string'
      ? portalData.fallbackImageUrl.trim()
      : '';

  const seoData = seoSettingsSnap?.exists?.() ? (seoSettingsSnap.data() as any) : null;
  const pageSeoMap: Record<string, ServerPageSeoEntry> | undefined =
    seoData?.pages && typeof seoData.pages === 'object' ? seoData.pages : undefined;
  const tagSeoMap: Record<string, ServerTagSeoEntry> | undefined =
    seoData?.tags && typeof seoData.tags === 'object' ? seoData.tags : undefined;
  const weatherSeoMap: Record<string, ServerWeatherSeoEntry> | undefined =
    seoData?.weather && typeof seoData.weather === 'object' ? seoData.weather : undefined;

  const collectionsMap: Record<OgCollectionName, CachedOgDoc[]> = {
    posts: postDocs,
    ads: adDocs,
    events: eventDocs,
    directory: dirDocs,
  };

  const rehydratedCache = new Map<string, Record<string, any>>();
  const rehydrateShardedDoc = async (
    colName: OgCollectionName,
    docId: string,
    data: Record<string, any>
  ): Promise<Record<string, any>> => {
    if (!db || !data?.hasChunkedContent || colName === 'directory') return data;
    const cacheKey = `${colName}:${docId}`;
    const existing = rehydratedCache.get(cacheKey);
    if (existing) return existing;
    try {
      const snap = await withTimeout(
        getDocs(collection(db, colName, docId, 'chunks')),
        3500,
        null as any
      );
      if (!snap?.docs || snap.docs.length === 0) return data;
      const joined = snap.docs
        .map((c: any) => c.data() as { index?: number; data?: string })
        .sort((a: any, b: any) => (a.index ?? 0) - (b.index ?? 0))
        .map((c: any) => String(c.data || ''))
        .join('');
      if (!joined) return data;
      const merged = { ...data, ...JSON.parse(joined) };
      rehydratedCache.set(cacheKey, merged);
      return merged;
    } catch {
      return data;
    }
  };

  const deps: OgLookupDeps = {
    siteUrl: SITE_URL,
    portalFallbackImage,
    pageSeoMap,
    tagSeoMap,
    weatherSeoMap,
    directoryCategories,
    getCollectionDocs: async (colName) => collectionsMap[colName] || [],
    rehydrateShardedDoc,
  };

  const routeSet = new Set<string>([
    '/novice',
    '/novice/slovenija',
    '/novice/svet',
    '/novice/gospodarstvo',
    '/novice/sport',
    '/novice/kultura',
    '/novice/tehnologija',
    '/vreme',
    ...SLOVENIAN_WEATHER_CITIES.map((c) => buildWeatherUrl(c.slug)),
    '/mali-oglasi',
    '/dogodki',
    '/akcije',
    '/blog',
    '/imenik',
    '/oznaka',
    '/o-nas',
    '/pogoji-uporabe',
    '/zasebnost',
    '/kontakt',
    '/pravila-objavljanja',
  ]);

  const tagCounts = new Map<string, number>();
  const collectTags = (tags: unknown) => {
    if (!Array.isArray(tags)) return;
    for (const raw of tags) {
      const clean = String(raw || '').replace(/^#/, '').trim();
      if (!clean) continue;
      const tSlug = slugify(clean);
      if (tSlug) {
        tagCounts.set(tSlug, (tagCounts.get(tSlug) || 0) + 1);
      }
    }
  };

  for (const item of postDocs) {
    const d = item.data || {};
    if (!isLiveSitemapDoc(d)) continue;
    collectTags(d.tags);
    const type = isDealDoc(d) ? 'deal' : d.category === 'news' ? 'news' : 'blog';
    const urlPath = buildPostUrl({
      type,
      id: item.id,
      title: d.title || d.name || item.id,
      category: d.category,
      categoryName: d.categoryName,
      subcategory: d.subcategory,
      subcategoryName: d.subcategoryName,
    });
    if (!urlPath.includes('?')) routeSet.add(urlPath);
  }

  for (const item of adDocs) {
    const d = item.data || {};
    if (!isLiveSitemapDoc(d)) continue;
    collectTags(d.tags);
    const urlPath = buildPostUrl({
      type: 'ad',
      id: item.id,
      title: d.title || d.name || item.id,
      category: d.category,
      categoryName: d.categoryName,
      subcategory: d.subcategory,
      subcategoryName: d.subcategoryName,
    });
    if (!urlPath.includes('?')) routeSet.add(urlPath);
  }

  for (const item of eventDocs) {
    const d = item.data || {};
    if (!isLiveSitemapDoc(d)) continue;
    collectTags(d.tags);
    const urlPath = buildPostUrl({
      type: 'event',
      id: item.id,
      title: d.title || d.name || item.id,
      category: d.category,
      categoryName: d.categoryName,
      subcategory: d.subcategory,
      subcategoryName: d.subcategoryName,
    });
    if (!urlPath.includes('?')) routeSet.add(urlPath);
  }

  for (const item of dirDocs) {
    const d = item.data || {};
    if (!isLiveSitemapDoc(d)) continue;
    if (d.isSuggestion === true && d.status !== 'published') continue;
    collectTags(d.tags);
    const dirSlug = slugify(d.slug || d.name || d.title) || item.id;
    routeSet.add(`/imenik/${encodeURIComponent(dirSlug)}`);
  }

  const topTags = Array.from(tagCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 50);
  for (const [tagSlug] of topTags) {
    const tagPath = buildTagUrl(tagSlug);
    if (!tagPath.includes('?')) routeSet.add(tagPath);
  }
  if (tagSeoMap) {
    for (const customTagSlug of Object.keys(tagSeoMap)) {
      const cleanSlug = slugify(customTagSlug);
      if (!cleanSlug) continue;
      const tagPath = buildTagUrl(cleanSlug);
      if (!tagPath.includes('?')) routeSet.add(tagPath);
    }
  }

  const routesToRender = Array.from(routeSet)
    .filter((r) => isPublicPrerenderRoute(r) && !r.includes('?'))
    .slice(0, MAX_STATIC_PRERENDER_ROUTES);

  let writtenCount = 0;
  const BATCH_SIZE = 12;

  for (let i = 0; i < routesToRender.length; i += BATCH_SIZE) {
    const batch = routesToRender.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async (routePath) => {
        const outFile = resolveSafeDistOutputFile(routePath);
        if (!outFile) return;

        try {
          const result = await resolvePrerenderedPublicPage(routePath, SITE_URL, deps);
          if (!result.isPublicRoute || !result.bodyHtml) return;
          const html = injectOgTagsIntoSpaHtml(templateHtml, result.meta, undefined, result.bodyHtml);
          fs.mkdirSync(path.dirname(outFile), { recursive: true });
          fs.writeFileSync(outFile, html, 'utf8');
          writtenCount += 1;
        } catch (err: any) {
          console.warn(`Skipped static prerender for ${routePath}:`, err?.message || err);
        }
      })
    );
  }

  console.log(
    `Static prerendering complete: wrote ${writtenCount} public HTML pages into dist/ ` +
      `(posts=${postDocs.length}, ads=${adDocs.length}, events=${eventDocs.length}, directory=${dirDocs.length}).`
  );
}

runStaticPrerender()
  .then(() => process.exit(0))
  .catch((err) => {
    console.warn('Static prerendering finished with warning:', err?.message || err);
    process.exit(0);
  });
