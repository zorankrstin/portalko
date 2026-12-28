import { slugify } from '../utils/urlUtils';

export interface RssNewsSourceInfo {
  id: string;
  url: string;
  name: string;
  slug: string;
  active: boolean;
}

export const DEFAULT_RSS_NEWS_SOURCES: RssNewsSourceInfo[] = [
  { id: 'rtvslo', url: 'https://img.rtvslo.si/feeds/00.xml', name: 'RTV Slovenija', slug: 'rtv-slovenija', active: true },
  { id: '24ur', url: 'https://www.24ur.com/rss', name: '24ur.com', slug: '24ur-com', active: true },
  { id: 'delo', url: 'https://www.delo.si/rss', name: 'Delo.si', slug: 'delo-si', active: true },
  { id: 'n1info', url: 'https://n1info.si/feed/', name: 'N1 Slovenija', slug: 'n1-slovenija', active: true },
  { id: 'siol', url: 'https://siol.net/feeds/latest', name: 'Siol.net', slug: 'siol-net', active: true },
  { id: 'slovenskenovice', url: 'https://slovenskenovice.delo.si/rss', name: 'Slovenske novice', slug: 'slovenske-novice', active: true },
  { id: 'maribor24', url: 'https://maribor24.si/feed/', name: 'Maribor24', slug: 'maribor24', active: true },
];

export function getRssSourceSlug(source: { name?: string; id?: string; slug?: string }): string {
  if (source.slug && source.slug.trim()) return slugify(source.slug);
  return slugify(source.name || source.id || '');
}

export function normalizeRssNewsSources(
  feeds?: Array<{ id: string; url: string; name: string; active: boolean }>
): RssNewsSourceInfo[] {
  const raw = Array.isArray(feeds) && feeds.length > 0 ? feeds : DEFAULT_RSS_NEWS_SOURCES;
  const seen = new Set<string>();
  const result: RssNewsSourceInfo[] = [];
  for (const f of raw) {
    if (!f || !f.name) continue;
    const slug = getRssSourceSlug(f);
    if (!slug || seen.has(slug)) continue;
    seen.add(slug);
    result.push({
      id: f.id,
      url: f.url,
      name: f.name,
      slug,
      active: Boolean(f.active),
    });
  }
  return result.length > 0 ? result : DEFAULT_RSS_NEWS_SOURCES;
}

export function findRssSourceBySlug(
  rawSlug?: string | null,
  feeds?: Array<{ id: string; url: string; name: string; active: boolean }>
): RssNewsSourceInfo | undefined {
  const target = slugify(rawSlug || '');
  if (!target) return undefined;
  const list = normalizeRssNewsSources(feeds);
  return (
    list.find((s) => s.slug === target) ||
    list.find((s) => slugify(s.id) === target)
  );
}
