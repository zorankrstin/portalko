import { slugify, buildPostUrl, buildTagUrl, buildWeatherUrl, buildNewsUrl } from '../utils/urlUtils';
import {
  SLOVENIAN_WEATHER_CITIES,
  findWeatherCityBySlug,
} from '../data/weatherCities';
import {
  RssNewsSourceInfo,
  findRssSourceBySlug,
} from '../data/rssNewsSources';
import {
  AmpArticleData,
  generateAmpHtml,
  generateAmpHtmlFromResolvedMeta,
  stripAmpFromUrl,
} from './ampService';

export type OgCollectionName = 'posts' | 'ads' | 'events' | 'directory';

/**
 * Normalizes Firestore Timestamp, plain { seconds, nanoseconds } / { _seconds, _nanoseconds },
 * Date instances, Unix epoch seconds/ms, or date strings into an exact ISO 8601 UTC timestamp.
 */
export function toIso8601Timestamp(val: unknown): string | undefined {
  if (val === null || val === undefined || val === '') return undefined;

  if (val instanceof Date) {
    return Number.isNaN(val.getTime()) ? undefined : val.toISOString();
  }

  if (typeof (val as { toDate?: () => Date })?.toDate === 'function') {
    try {
      const d = (val as { toDate: () => Date }).toDate();
      return d instanceof Date && !Number.isNaN(d.getTime()) ? d.toISOString() : undefined;
    } catch {
      return undefined;
    }
  }

  if (typeof val === 'object') {
    const obj = val as Record<string, unknown>;
    const rawSec =
      typeof obj.seconds === 'number'
        ? obj.seconds
        : typeof obj._seconds === 'number'
          ? obj._seconds
          : undefined;
    if (rawSec !== undefined && Number.isFinite(rawSec)) {
      const rawNs =
        typeof obj.nanoseconds === 'number'
          ? obj.nanoseconds
          : typeof obj._nanoseconds === 'number'
            ? obj._nanoseconds
            : 0;
      const d = new Date(rawSec * 1000 + Math.floor((Number.isFinite(rawNs) ? rawNs : 0) / 1e6));
      return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
    }
    return undefined;
  }

  if (typeof val === 'number') {
    if (!Number.isFinite(val) || val <= 0) return undefined;
    const ms = Math.abs(val) < 1e12 ? val * 1000 : val;
    const d = new Date(ms);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }

  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (!trimmed) return undefined;
    if (/^\d{10,13}$/.test(trimmed)) {
      const num = Number(trimmed);
      const ms = trimmed.length <= 10 ? num * 1000 : num;
      const d = new Date(ms);
      return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
    }
    const d = new Date(trimmed);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  }

  return undefined;
}

/**
 * Returns the first valid ISO 8601 timestamp found among candidate values.
 */
export function resolveFirstIso8601(...values: unknown[]): string | undefined {
  for (const val of values) {
    const iso = toIso8601Timestamp(val);
    if (iso) return iso;
  }
  return undefined;
}

export interface NewsArticleJsonLdInput {
  url: string;
  headline: string;
  description?: string;
  image?: string | string[];
  authorName?: string;
  datePublished?: string;
  dateModified?: string;
  origin: string;
  section?: string;
  keywords?: string[];
  idSuffix?: string;
}

/**
 * Builds a complete Schema.org NewsArticle JSON-LD node with headline, author name,
 * and exact ISO 8601 datePublished / dateModified timestamps.
 */
export function buildNewsArticleJsonLd(input: NewsArticleJsonLdInput): Record<string, any> {
  const safeUrl = input.url.trim();
  const safeOrigin = input.origin.replace(/\/+$/, '');
  const cleanHeadline = cleanServerHtmlText(input.headline || 'Portalko objava', 160);
  const cleanDesc = input.description ? cleanServerHtmlText(input.description, 220) : cleanHeadline;
  const rawAuthor = input.authorName ? cleanServerHtmlText(input.authorName, 80) : '';
  const safeAuthorName =
    rawAuthor && rawAuthor.toLowerCase() !== 'avtor' ? rawAuthor : 'Uredništvo Portalko.net';
  const images = (Array.isArray(input.image) ? input.image : [input.image || `${safeOrigin}/favicon.png`])
    .filter((img): img is string => typeof img === 'string' && img.trim().length > 0);
  const publishedIso = toIso8601Timestamp(input.datePublished);
  const modifiedIso = toIso8601Timestamp(input.dateModified) || publishedIso;
  const keywords = Array.isArray(input.keywords)
    ? input.keywords
        .map((k) => cleanServerHtmlText(String(k).replace(/^#/, ''), 60))
        .filter(Boolean)
    : [];

  const node: Record<string, any> = {
    '@type': 'NewsArticle',
    '@id': `${safeUrl}${input.idSuffix ?? ''}`,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': safeUrl,
    },
    url: safeUrl,
    headline: cleanHeadline,
    description: cleanDesc,
    image: images.length > 0 ? images : [`${safeOrigin}/favicon.png`],
    ...(publishedIso ? { datePublished: publishedIso } : {}),
    ...(modifiedIso ? { dateModified: modifiedIso } : {}),
    author: {
      '@type': 'Person',
      name: safeAuthorName,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Portalko',
      logo: {
        '@type': 'ImageObject',
        url: `${safeOrigin}/favicon.png`,
      },
    },
    inLanguage: 'sl-SI',
  };

  if (input.section && input.section.trim()) {
    node.articleSection = cleanServerHtmlText(input.section, 60);
  }
  if (keywords.length > 0) {
    node.keywords = keywords.join(', ');
  }

  return node;
}

/**
 * Emits a standalone NewsArticle JSON-LD object, or wraps NewsArticle alongside a
 * rich entity node (Event, Product, Offer) in a Schema.org @graph array.
 */
export function composePostJsonLd(
  newsArticleNode: Record<string, any>,
  additionalNode?: Record<string, any>
): Record<string, any> {
  if (!additionalNode) {
    return {
      '@context': 'https://schema.org',
      ...newsArticleNode,
    };
  }
  const cleanArticle = { ...newsArticleNode };
  delete cleanArticle['@context'];
  const cleanAdditional = { ...additionalNode };
  delete cleanAdditional['@context'];
  return {
    '@context': 'https://schema.org',
    '@graph': [cleanArticle, cleanAdditional],
  };
}

export interface CachedOgDoc {
  id: string;
  data: Record<string, any>;
}

export interface ResolvedOgMetadata {
  title: string;
  description: string;
  keywords?: string;
  ogType: 'website' | 'article';
  canonicalUrl: string;
  ampHtmlUrl?: string;
  image: string;
  imageAlt: string;
  imageWidth?: number;
  imageHeight?: number;
  imageType?: string;
  author?: string;
  publishedTime?: string;
  modifiedTime?: string;
  section?: string;
  isFeaturedImage: boolean;
  robots?: string;
  geoPlacename?: string;
  geoPosition?: string;
  jsonLd?: Record<string, any>;
}

export interface ServerPageSeoEntry {
  h1?: string;
  h2?: string;
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
  ogImage?: string;
  canonicalUrl?: string;
}

export interface ServerTagSeoEntry {
  slug?: string;
  tagName?: string;
  h1?: string;
  h2?: string;
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
  ogImage?: string;
  canonicalUrl?: string;
}

export interface ServerWeatherSeoEntry {
  slug?: string;
  cityName?: string;
  region?: string;
  h1?: string;
  h2?: string;
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
  ogImage?: string;
  canonicalUrl?: string;
}

export interface ServerNewsSourceSeoEntry {
  slug?: string;
  sourceName?: string;
  feedId?: string;
  h1?: string;
  h2?: string;
  metaTitle?: string;
  metaDescription?: string;
  metaKeywords?: string;
  ogImage?: string;
  canonicalUrl?: string;
}

export interface ServerRssFeedEntry {
  id: string;
  url: string;
  name: string;
  active: boolean;
}

export interface ServerDirectoryCategoryEntry {
  id: string;
  name?: string;
  slug?: string;
}

export interface OgLookupDeps {
  siteUrl: string;
  portalFallbackImage?: string;
  pageSeoMap?: Record<string, ServerPageSeoEntry>;
  tagSeoMap?: Record<string, ServerTagSeoEntry>;
  weatherSeoMap?: Record<string, ServerWeatherSeoEntry>;
  newsSourceSeoMap?: Record<string, ServerNewsSourceSeoEntry>;
  rssFeeds?: ServerRssFeedEntry[];
  directoryCategories?: ServerDirectoryCategoryEntry[];
  getCollectionDocs: (colName: OgCollectionName) => Promise<CachedOgDoc[]>;
  rehydrateShardedDoc?: (
    colName: OgCollectionName,
    docId: string,
    data: Record<string, any>
  ) => Promise<Record<string, any>>;
  resolveExternalEmbedImage?: (externalUrl: string) => Promise<string | null>;
}

function applyServerTagPlaceholders(template: string, tagLabel: string): string {
  if (!template) return '';
  return template.replace(/\{\{\s*tag\s*\}\}|\{\s*tag\s*\}/gi, tagLabel);
}

export function resolveServerTagSeo(
  rawTag: string,
  pageSeoMap?: Record<string, ServerPageSeoEntry>,
  tagSeoMap?: Record<string, ServerTagSeoEntry>
): {
  slug: string;
  tagName: string;
  h1: string;
  h2: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  ogImage?: string;
  canonicalUrl?: string;
} {
  const cleanTag = String(rawTag || '').replace(/^#+/, '').trim();
  const tagSlug = slugify(cleanTag);
  const template = pageSeoMap?.tag;
  const custom = tagSlug ? tagSeoMap?.[tagSlug] : undefined;
  const displayName = (custom?.tagName || cleanTag).trim();

  if (!cleanTag) {
    return {
      slug: '',
      tagName: '',
      h1: 'Oznake na portalu Portalko',
      h2: 'Brskajte po priljubljenih oznakah iz kategorij Mali oglasi, Dogodki, Blog, Akcije in Imenik.',
      metaTitle: 'Oznake | Portalko',
      metaDescription:
        'Brskajte po označenih objavah, dogodkih, malih oglasih in podjetjih na slovenskem portalu Portalko.',
      metaKeywords: 'oznake, teme, mali oglasi, dogodki, blog, akcije, imenik, Portalko',
      ogImage: template?.ogImage?.trim() || undefined,
      canonicalUrl: template?.canonicalUrl?.trim() || undefined,
    };
  }

  const defaultH1 = applyServerTagPlaceholders(template?.h1?.trim() || '#{{tag}}', displayName);
  const defaultH2 = applyServerTagPlaceholders(
    template?.h2?.trim() ||
      'Vse objave iz kategorij Mali oglasi, Dogodki, Blog, Akcije in Imenik, označene z oznako #{{tag}}.',
    displayName
  );
  const defaultMetaTitle = applyServerTagPlaceholders(
    template?.metaTitle?.trim() || 'Oznaka #{{tag}} – Objave | Portalko',
    displayName
  );
  const defaultMetaDesc = applyServerTagPlaceholders(
    template?.metaDescription?.trim() ||
      'Vse objave, zgodbe, dogodki, mali oglasi in vnosi v imenik z oznako #{{tag}} na slovenskem portalu Portalko.',
    displayName
  );
  const defaultKeywords = applyServerTagPlaceholders(
    template?.metaKeywords?.trim() || '{{tag}}, #{{tag}}, oznaka, Portalko',
    displayName
  );

  return {
    slug: tagSlug,
    tagName: displayName,
    h1: custom?.h1?.trim() ? custom.h1.trim() : defaultH1,
    h2: custom?.h2?.trim() ? custom.h2.trim() : defaultH2,
    metaTitle: custom?.metaTitle?.trim() ? custom.metaTitle.trim() : defaultMetaTitle,
    metaDescription: custom?.metaDescription?.trim() ? custom.metaDescription.trim() : defaultMetaDesc,
    metaKeywords: custom?.metaKeywords?.trim() ? custom.metaKeywords.trim() : defaultKeywords,
    ogImage: custom?.ogImage?.trim() || template?.ogImage?.trim() || undefined,
    canonicalUrl: custom?.canonicalUrl?.trim() || undefined,
  };
}

function applyServerWeatherPlaceholders(
  template: string,
  cityName: string,
  region: string,
  inPhrase: string,
  forPhrase: string
): string {
  if (!template) return '';
  return template
    .replace(/\{\{\s*inCity\s*\}\}|\{\s*inCity\s*\}/gi, inPhrase)
    .replace(/\{\{\s*forCity\s*\}\}|\{\s*forCity\s*\}/gi, forPhrase)
    .replace(/\{\{\s*city\s*\}\}|\{\s*city\s*\}/gi, cityName)
    .replace(/\{\{\s*region\s*\}\}|\{\s*region\s*\}/gi, region || 'Slovenija');
}

export function resolveServerWeatherSeo(
  citySlugOrEmpty: string,
  pageSeoMap?: Record<string, ServerPageSeoEntry>,
  weatherSeoMap?: Record<string, ServerWeatherSeoEntry>
): {
  city?: typeof SLOVENIAN_WEATHER_CITIES[number];
  h1: string;
  h2: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  ogImage?: string;
  canonicalUrl?: string;
} {
  const matchedCity = citySlugOrEmpty ? findWeatherCityBySlug(citySlugOrEmpty) : undefined;
  if (!matchedCity) {
    const base = pageSeoMap?.weather;
    return {
      h1: base?.h1?.trim() || 'Vreme v Sloveniji – Trenutne razmere in 4-dnevna napoved',
      h2:
        base?.h2?.trim() ||
        'Preverite aktualno vreme, temperature, padavine, veter in vremenska opozorila za slovenske kraje v živo',
      metaTitle: base?.metaTitle?.trim() || 'Vreme Slovenija – Napoved po krajih v živo | Portalko',
      metaDescription:
        base?.metaDescription?.trim() ||
        'Aktualna vremenska napoved za Slovenijo v živo. Preverite temperature, padavine, veter, UV indeks in 4-dnevno napoved za Ljubljano, Maribor, Celje, Koper in druge kraje.',
      metaKeywords:
        base?.metaKeywords?.trim() ||
        'vreme, vreme Slovenija, vremenska napoved, vreme danes, vreme jutri, ARSO, Ljubljana, Maribor, Celje, Koper, Portalko',
      ogImage: base?.ogImage?.trim() || undefined,
      canonicalUrl: base?.canonicalUrl?.trim() || undefined,
    };
  }

  const template = pageSeoMap?.['weather-city'];
  const custom = weatherSeoMap?.[matchedCity.slug];
  const cityName = (custom?.cityName || matchedCity.name).trim();
  const region = (custom?.region || matchedCity.region).trim();

  return {
    city: matchedCity,
    h1:
      custom?.h1?.trim() ||
      applyServerWeatherPlaceholders(
        template?.h1?.trim() || 'Vreme {{city}}',
        cityName,
        region,
        matchedCity.inPhrase,
        matchedCity.forPhrase
      ),
    h2:
      custom?.h2?.trim() ||
      applyServerWeatherPlaceholders(
        template?.h2?.trim() ||
          'Aktualne temperature, verjetnost padavin, veter, vlažnost in 4-dnevna vremenska napoved za {{forCity}} ({{region}}).',
        cityName,
        region,
        matchedCity.inPhrase,
        matchedCity.forPhrase
      ),
    metaTitle:
      custom?.metaTitle?.trim() ||
      applyServerWeatherPlaceholders(
        template?.metaTitle?.trim() || 'Vreme {{city}} – Danes in 4-dnevna napoved | Portalko',
        cityName,
        region,
        matchedCity.inPhrase,
        matchedCity.forPhrase
      ),
    metaDescription:
      custom?.metaDescription?.trim() ||
      applyServerWeatherPlaceholders(
        template?.metaDescription?.trim() ||
          'Preverite trenutno vreme {{inCity}}: temperatura, občutek mraza, padavine, veter, UV indeks in 4-dnevna napoved za {{forCity}} v regiji {{region}}.',
        cityName,
        region,
        matchedCity.inPhrase,
        matchedCity.forPhrase
      ),
    metaKeywords:
      custom?.metaKeywords?.trim() ||
      applyServerWeatherPlaceholders(
        template?.metaKeywords?.trim() ||
          'vreme {{city}}, vreme {{inCity}}, vremenska napoved {{city}}, {{city}} danes, {{city}} jutri, {{region}}, Slovenija, Portalko',
        cityName,
        region,
        matchedCity.inPhrase,
        matchedCity.forPhrase
      ),
    ogImage: custom?.ogImage?.trim() || template?.ogImage?.trim() || undefined,
    canonicalUrl: custom?.canonicalUrl?.trim() || undefined,
  };
}

function applyServerNewsSourcePlaceholders(template: string, sourceName: string): string {
  if (!template) return '';
  return template.replace(/\{\{\s*source\s*\}\}|\{\s*source\s*\}/gi, sourceName);
}

export function resolveServerNewsSourceSeo(
  sourceSlugOrEmpty: string,
  pageSeoMap?: Record<string, ServerPageSeoEntry>,
  newsSourceSeoMap?: Record<string, ServerNewsSourceSeoEntry>,
  rssFeeds?: ServerRssFeedEntry[]
): {
  source?: RssNewsSourceInfo;
  h1: string;
  h2: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords: string;
  ogImage?: string;
  canonicalUrl?: string;
} {
  const matchedSource = sourceSlugOrEmpty ? findRssSourceBySlug(sourceSlugOrEmpty, rssFeeds) : undefined;
  if (!matchedSource) {
    const base = pageSeoMap?.news;
    return {
      h1: base?.h1?.trim() || 'Aktualne novice v Sloveniji',
      h2:
        base?.h2?.trim() ||
        'Sveže novice iz osrednjih slovenskih medijev in preverjenih RSS virov v živo po kategorijah',
      metaTitle: base?.metaTitle?.trim() || 'Aktualne novice v Sloveniji – RSS viri v živo | Portalko',
      metaDescription:
        base?.metaDescription?.trim() ||
        'Zadnje novice iz osrednjih slovenskih medijev in RSS virov v živo. Preverite aktualna dogajanja v Sloveniji in po svetu na portalu Portalko.',
      metaKeywords:
        base?.metaKeywords?.trim() ||
        'novice, novice v živo, RSS viri, Slovenija, svet, politika, gospodarstvo, šport, kultura',
      ogImage: base?.ogImage?.trim() || undefined,
      canonicalUrl: base?.canonicalUrl?.trim() || undefined,
    };
  }

  const template = pageSeoMap?.['news-source'];
  const custom = newsSourceSeoMap?.[matchedSource.slug];
  const sourceName = (custom?.sourceName || matchedSource.name).trim();

  return {
    source: matchedSource,
    h1:
      custom?.h1?.trim() ||
      applyServerNewsSourcePlaceholders(template?.h1?.trim() || 'Novice {{source}}', sourceName),
    h2:
      custom?.h2?.trim() ||
      applyServerNewsSourcePlaceholders(
        template?.h2?.trim() ||
          'Najnovejše novice in aktualne objave iz vira {{source}} v živo na enem mestu.',
        sourceName
      ),
    metaTitle:
      custom?.metaTitle?.trim() ||
      applyServerNewsSourcePlaceholders(
        template?.metaTitle?.trim() || 'Novice {{source}} – Aktualne objave v živo | Portalko',
        sourceName
      ),
    metaDescription:
      custom?.metaDescription?.trim() ||
      applyServerNewsSourcePlaceholders(
        template?.metaDescription?.trim() ||
          'Preberite najnovejše novice in prispevke iz vira {{source}} v živo na slovenskem portalu Portalko.',
        sourceName
      ),
    metaKeywords:
      custom?.metaKeywords?.trim() ||
      applyServerNewsSourcePlaceholders(
        template?.metaKeywords?.trim() ||
          'novice {{source}}, {{source}}, RSS novice, aktualne novice, Slovenija, Portalko',
        sourceName
      ),
    ogImage: custom?.ogImage?.trim() || template?.ogImage?.trim() || undefined,
    canonicalUrl: custom?.canonicalUrl?.trim() || undefined,
  };
}

const SOCIAL_PREVIEW_CRAWLER_REGEX =
  /(facebookexternalhit|facebot|facebookcatalog|meta-externalagent|meta-externalfetcher|twitterbot|linkedinbot|whatsapp|viber|telegrambot|discordbot|slackbot|pinterest|skypeuripreview|redditbot|snapchat|applebot|embedly|vkshare)/i;

const SEARCH_ENGINE_CRAWLER_REGEX =
  /(googlebot|google-inspectiontool|googleother|google-read-aloud|storebot-google|google-amphtml|apis-google|feedfetcher-google|adsbot-google|mediapartners-google|bingbot|msnbot|slurp|duckduckbot|yandexbot|seznambot|baiduspider|ia_archiver|sogou|exabot|oai-searchbot|chatgpt-user|perplexitybot|perplexity-user|claude-searchbot|claude-user|mistralai-user|yeti|qwantify|mojeekbot)/i;

/**
 * Detects social media preview scrapers (Facebook, Meta, X, WhatsApp, LinkedIn, etc.)
 * that do not execute client-side JavaScript and require server pre-rendered OpenGraph HTML.
 */
export function isSocialPreviewCrawler(userAgent?: string | null): boolean {
  if (!userAgent || typeof userAgent !== 'string') return false;
  return SOCIAL_PREVIEW_CRAWLER_REGEX.test(userAgent);
}

/**
 * Detects both social media scrapers and search engine crawlers (Googlebot, Bingbot, etc.).
 */
export function isSearchOrSocialCrawler(userAgent?: string | null): boolean {
  if (!userAgent || typeof userAgent !== 'string') return false;
  return SOCIAL_PREVIEW_CRAWLER_REGEX.test(userAgent) || SEARCH_ENGINE_CRAWLER_REGEX.test(userAgent);
}

export function escapeHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function cleanServerHtmlText(raw: string, maxLen = 200): string {
  if (!raw) return '';
  const decoded = String(raw)
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/(p|div|h1|h2|h3|h4|h5|h6|li|tr|td|th|blockquote|br)[^>]*>/gi, ' ')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&ndash;/gi, '–')
    .replace(/&mdash;/gi, '—')
    .replace(/&hellip;/gi, '...')
    .replace(/\s+/g, ' ')
    .trim();

  if (maxLen > 0 && decoded.length > maxLen) {
    const sliced = decoded.slice(0, maxLen - 3);
    const lastSpace = sliced.lastIndexOf(' ');
    return `${(lastSpace > 40 ? sliced.slice(0, lastSpace) : sliced).trim()}...`;
  }
  return decoded;
}

export function normalizeHttpOrOriginImageUrl(src: string, origin: string): string | null {
  const trimmed = (src || '').trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return null;
  }
  if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
    return trimmed;
  }
  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }
  if (trimmed.startsWith('/')) {
    return `${origin}${trimmed}`;
  }
  return null;
}

export function extractFirstInlineImageSrc(htmlSources: Array<string | undefined>): string | null {
  for (const rawHtml of htmlSources) {
    if (!rawHtml || typeof rawHtml !== 'string') continue;
    const imgMatches = rawHtml.matchAll(/<img[^>]+src=["']([^"']+)["']/gi);
    for (const m of imgMatches) {
      const candidate = (m[1] || '').trim();
      if (candidate) return candidate;
    }
  }
  return null;
}

export function extractFirstYouTubeThumbnail(sources: Array<string | undefined>): string | null {
  const ytRegex =
    /(?:youtube\.com\/(?:embed\/|watch\?v=|shorts\/)|youtube-nocookie\.com\/embed\/|youtu\.be\/)([a-zA-Z0-9_-]{11})/i;
  for (const src of sources) {
    if (!src || typeof src !== 'string') continue;
    const match = src.match(ytRegex);
    if (match && match[1]) {
      return `https://i.ytimg.com/vi/${match[1]}/hqdefault.jpg`;
    }
  }
  return null;
}

export function extractFirstDataImageUri(data: Record<string, any> | null | undefined): string | null {
  if (!data) return null;
  const attachmentImage = Array.isArray(data.attachments)
    ? data.attachments.find((a: any) => typeof a?.url === 'string' && a.url.trim().startsWith('data:image/'))?.url
    : undefined;

  const coverCandidates = [
    data.imageUrl,
    data.featuredImage,
    data.coverImage,
    data.heroImage,
    data.photoUrl,
    data.bannerUrl,
    data.thumbnailUrl,
    data.logoUrl,
    data.image,
    data.thumbnail,
    attachmentImage,
    ...(Array.isArray(data.images) ? data.images : []),
    ...(Array.isArray(data.imageUrls) ? data.imageUrls : []),
  ];

  for (const c of coverCandidates) {
    if (typeof c === 'string' && c.trim().startsWith('data:image/')) {
      return c.trim();
    }
  }

  const inlineSrc = extractFirstInlineImageSrc([data.content, data.richContent, data.description]);
  if (inlineSrc && inlineSrc.startsWith('data:image/')) {
    return inlineSrc;
  }
  return null;
}

export function guessImageMimeTypeFromUrl(url: string): string | undefined {
  const lower = (url || '').split('?')[0].toLowerCase();
  if (lower.endsWith('.png')) return 'image/png';
  if (lower.endsWith('.webp')) return 'image/webp';
  if (lower.endsWith('.gif')) return 'image/gif';
  if (lower.endsWith('.jpg') || lower.endsWith('.jpeg')) return 'image/jpeg';
  return undefined;
}

function isDummyOrFallbackOgImage(url: string): boolean {
  const lower = url.toLowerCase();
  return (
    lower.endsWith('/favicon.png') ||
    lower.endsWith('/favicon.ico') ||
    lower.includes('via.placeholder.com') ||
    lower.includes('placeholder.com/') ||
    lower.includes('dummyimage.com') ||
    lower.includes('photo-1588872657578-7efd1f1555ed') ||
    lower.includes('photo-1607082348824-0a96f2a4b9da') ||
    lower.includes('photo-1552519507-da3b142c6e3d') ||
    lower.includes('photo-1568605117036-5fe5e7bab0b7') ||
    lower.includes('photo-1506744038136-46273834b3fb') ||
    lower.includes('photo-1501281668745-f7f57925c3b4')
  );
}

export function resolveBestOgImageUrl(
  colName: OgCollectionName,
  docId: string,
  data: Record<string, any> | null | undefined,
  origin: string
): string | null {
  if (!data) return null;

  const attachmentImage = Array.isArray(data.attachments)
    ? data.attachments.find(
        (a: any) =>
          typeof a?.url === 'string' &&
          (String(a?.contentType || '').startsWith('image/') || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(a.url))
      )?.url
    : undefined;

  const coverCandidates = [
    data.imageUrl,
    data.featuredImage,
    data.coverImage,
    data.heroImage,
    data.photoUrl,
    data.bannerUrl,
    data.thumbnailUrl,
    data.logoUrl,
    ...(Array.isArray(data.images) ? data.images : []),
    ...(Array.isArray(data.imageUrls) ? data.imageUrls : []),
    data.image,
    data.thumbnail,
    attachmentImage,
  ];

  let foundDataUri = false;
  for (const cand of coverCandidates) {
    if (typeof cand !== 'string' || !cand.trim()) continue;
    const trimmed = cand.trim();
    if (trimmed.startsWith('data:image/')) {
      foundDataUri = true;
      continue;
    }
    const normalized = normalizeHttpOrOriginImageUrl(trimmed, origin);
    if (normalized && !isDummyOrFallbackOgImage(normalized)) {
      return normalized;
    }
  }

  // 2. First inline <img> inside HTML content / richContent / description
  const inlineSrc = extractFirstInlineImageSrc([data.content, data.richContent, data.description]);
  if (inlineSrc) {
    if (inlineSrc.startsWith('data:image/')) {
      foundDataUri = true;
    } else {
      const normalized = normalizeHttpOrOriginImageUrl(inlineSrc, origin);
      if (normalized && !isDummyOrFallbackOgImage(normalized)) {
        return normalized;
      }
    }
  }

  // 3. YouTube embed / video link thumbnail
  const ytThumb = extractFirstYouTubeThumbnail([
    data.content,
    data.richContent,
    data.description,
    data.embedCode,
    data.videoUrl,
    data.url,
  ]);
  if (ytThumb) {
    return ytThumb;
  }

  // 4. Serve base64 data:image/... via binary /api/og-image proxy so Facebook accepts it
  if (foundDataUri) {
    return `${origin}/api/og-image/${colName}/${encodeURIComponent(docId)}`;
  }

  return null;
}

export function extractExternalUrlCandidateFromDoc(
  colName: OgCollectionName,
  data: Record<string, any> | null | undefined
): string | null {
  if (!data || (colName !== 'ads' && colName !== 'posts' && colName !== 'events')) return null;

  const isPublicNonPortalUrl = (raw?: string): string | null => {
    if (!raw || typeof raw !== 'string') return null;
    const trimmed = raw
      .replace(/&amp;/gi, '&')
      .replace(/[),.;!?]+$/, '')
      .trim();
    if (!/^https?:\/\//i.test(trimmed)) return null;
    try {
      const parsed = new URL(trimmed);
      const host = parsed.hostname.toLowerCase();
      const pathLower = parsed.pathname.toLowerCase();
      if (
        host.includes('portalko.net') ||
        host.includes('firebasestorage.googleapis.com') ||
        host.includes('storage.googleapis.com') ||
        host.includes('i.ytimg.com') ||
        host.includes('img.youtube.com') ||
        /\.(?:jpe?g|png|webp|gif|svg|avif|ico|bmp|pdf|mp4|webm|css|js)$/i.test(pathLower)
      ) {
        return null;
      }
      return parsed.toString();
    } catch {
      return null;
    }
  };

  const explicit = [data.externalUrl, data.dealLink, data.link, data.ticketUrl, data.sourceUrl, data.originalUrl]
    .map((v) => isPublicNonPortalUrl(v))
    .find(Boolean);
  if (explicit) return explicit;

  const embedRaw = typeof data.embedCode === 'string' ? data.embedCode.trim() : '';
  if (embedRaw) {
    if (!embedRaw.includes('<') && /^https?:\/\/[^\s]+$/i.test(embedRaw)) {
      const direct = isPublicNonPortalUrl(embedRaw);
      if (direct) return direct;
    }

    const igMatch = embedRaw.match(/data-instgrm-permalink=["']([^"']+)["']/i);
    if (igMatch?.[1]) {
      const valid = isPublicNonPortalUrl(igMatch[1]);
      if (valid) return valid;
    }

    const citeMatch = embedRaw.match(/\bcite=["']([^"']+)["']/i);
    if (citeMatch?.[1]) {
      const valid = isPublicNonPortalUrl(citeMatch[1]);
      if (valid) return valid;
    }

    const iframeSrcMatch = embedRaw.match(/<iframe[^>]+src=["']([^"']+)["']/i);
    if (iframeSrcMatch?.[1]) {
      const fbHref = iframeSrcMatch[1].match(/[?&]href=([^&]+)/i);
      if (fbHref?.[1]) {
        try {
          const decoded = decodeURIComponent(fbHref[1]);
          const valid = isPublicNonPortalUrl(decoded);
          if (valid) return valid;
        } catch {
          // ignore decode error
        }
      }
      const valid = isPublicNonPortalUrl(iframeSrcMatch[1]);
      if (valid) return valid;
    }

    const hrefMatches = Array.from(embedRaw.matchAll(/<a[^>]+href=["']([^"']+)["']/gi));
    for (let i = hrefMatches.length - 1; i >= 0; i--) {
      const valid = isPublicNonPortalUrl(hrefMatches[i]?.[1]);
      if (valid) return valid;
    }
  }

  const isDealPost =
    colName === 'posts' &&
    (data.category === 'deal' ||
      data.category === 'ugodnosti' ||
      String(data.category || '').startsWith('deal') ||
      data.categoryName === 'Ugodnosti' ||
      data.categoryName === 'Ugodnost' ||
      Boolean(data.dealLink || data.discount || data.promoCode || data.price));

  const allowRichTextScan =
    colName === 'ads' || isDealPost || Boolean(data.isExternalEmbed);

  // Fallback: extract external URL from rich-text/HTML description, content, or richContent
  if (allowRichTextScan) {
    const textSources = [data.description, data.content, data.richContent];
    for (const src of textSources) {
      if (typeof src !== 'string' || !src.trim()) continue;
      for (const match of src.matchAll(/<a\b[^>]+href=["']([^"']+)["']/gi)) {
        const valid = isPublicNonPortalUrl(match[1]);
        if (valid) return valid;
      }
      const stripped = src.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ');
      for (const match of stripped.matchAll(/\bhttps?:\/\/[^\s<>"')]+/gi)) {
        const valid = isPublicNonPortalUrl(match[0]);
        if (valid) return valid;
      }
    }
  }

  return null;
}

export function findBestOgDocMatch(
  docs: CachedOgDoc[],
  rawTarget: string,
  targetSlug: string
): CachedOgDoc | null {
  if (!docs || docs.length === 0 || (!rawTarget && !targetSlug)) return null;

  const cleanTarget = rawTarget.trim();
  const cleanTargetLower = cleanTarget.toLowerCase();
  const strippedTargetId = cleanTargetLower.replace(/^(event|ad|deal|blog|post|dir)-/i, '');

  const isPublishedDoc = (d: CachedOgDoc) => {
    const st = typeof d.data?.status === 'string' ? d.data.status.toLowerCase().trim() : '';
    return !st || st === 'published' || st === 'active' || st === 'approved';
  };

  const scoreMatch = (d: CachedOgDoc): number => {
    const data = d.data || {};
    const docIdLower = d.id.toLowerCase();
    const docIdStripped = docIdLower.replace(/^(event|ad|deal|blog|post|dir)-/i, '');

    if (d.id === cleanTarget || docIdLower === cleanTargetLower || docIdStripped === strippedTargetId) {
      return isPublishedDoc(d) ? 100 : 50;
    }

    if (targetSlug) {
      const customSlug = slugify(data.slug);
      const titleSlug = slugify(data.title || data.name);
      if (customSlug && customSlug === targetSlug) {
        return isPublishedDoc(d) ? 95 : 45;
      }
      if (titleSlug && titleSlug === targetSlug) {
        return isPublishedDoc(d) ? 90 : 40;
      }
      // Partial slug tolerance for long slugs truncated by messengers
      if (titleSlug && targetSlug.length >= 12 && (titleSlug.startsWith(targetSlug) || targetSlug.startsWith(titleSlug))) {
        return isPublishedDoc(d) ? 75 : 35;
      }
    }

    return 0;
  };

  let bestDoc: CachedOgDoc | null = null;
  let bestScore = 0;

  for (const docItem of docs) {
    const score = scoreMatch(docItem);
    if (score > bestScore) {
      bestScore = score;
      bestDoc = docItem;
      if (score === 100) break;
    }
  }

  return bestDoc;
}

export async function resolveOgMetadataFromLookup(
  rawRequestUrl: string,
  origin: string,
  deps: OgLookupDeps
): Promise<ResolvedOgMetadata> {
  const defaultTitle = 'Portalko – Slovenski portal za novice, male oglase in dogodke';
  const defaultDesc =
    'Portalko je osrednji slovenski spletni portal za novice, brezplačne male oglase, lokalne dogodke, ugodnosti in popuste ter skupnost po vsej Sloveniji.';
  const portalFallback =
    (deps.portalFallbackImage && normalizeHttpOrOriginImageUrl(deps.portalFallbackImage, origin)) ||
    `${origin}/favicon.png`;

  const parsedUrl = new URL(rawRequestUrl || '/', origin);

  let effectivePath = parsedUrl.pathname || '/';
  let effectiveSearch = parsedUrl.searchParams;

  const spaRouteParam = parsedUrl.searchParams.get('spa_route');
  if (spaRouteParam) {
    try {
      const spaParsed = new URL(decodeURIComponent(spaRouteParam), origin);
      effectivePath = spaParsed.pathname || '/';
      effectiveSearch = spaParsed.searchParams;
    } catch {
      effectivePath = decodeURIComponent(spaRouteParam);
    }
  }

  if (effectivePath.startsWith('/amp/')) {
    effectivePath = effectivePath.replace(/^\/amp/, '') || '/';
  } else if (effectivePath === '/amp') {
    effectivePath = '/';
  }

  const pathname = effectivePath.replace(/\/+$/, '') || '/';
  const canonicalUrl = `${origin}${pathname === '/' ? '/' : pathname}`;
  const segments = pathname
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s).trim();
      } catch {
        return s.trim();
      }
    });

  // 1. Directory (?imenik=... or /imenik/:slug)
  const imenikParam = effectiveSearch.get('imenik')?.trim();
  if (imenikParam || (segments[0]?.toLowerCase() === 'imenik' && segments.length >= 2)) {
    const targetRaw = imenikParam || segments[segments.length - 1];
    const targetSlug = slugify(targetRaw);
    const dirDocs = await deps.getCollectionDocs('directory');
    const matched = findBestOgDocMatch(dirDocs, targetRaw, targetSlug);
    if (matched) {
      const d = matched.data || {};
      const loc = (d.location || '').trim();
      const seoTitle = d.seoTitle?.trim()
        ? cleanServerHtmlText(d.seoTitle, 120)
        : `${d.name || 'Imenik'}${loc ? ` (${loc})` : ''}${d.categoryName ? ` – ${d.categoryName}` : ''} | Imenik Portalko`;
      const plainSummary = cleanServerHtmlText(d.richContent || d.description || '', 165);
      const seoDesc = d.metaDescription?.trim()
        ? cleanServerHtmlText(d.metaDescription, 180)
        : plainSummary || `Preverite podjetje ${d.name || ''} v slovenskem spletnem imeniku Portalko.`;
      const customOgImg = d.ogImage?.trim()
        ? normalizeHttpOrOriginImageUrl(d.ogImage, origin)
        : null;
      const featuredImg = customOgImg || resolveBestOgImageUrl('directory', matched.id, d, origin);
      const resolvedDirSlug = slugify(d.slug || d.name || d.title) || matched.id;
      const dirCanonical = d.canonicalUrl?.trim()
        ? d.canonicalUrl.trim()
        : `${origin}/imenik/${encodeURIComponent(resolvedDirSlug)}`;
      const keywordsList = [
        d.focusKeyword?.trim(),
        d.name,
        d.categoryName,
        loc || 'Slovenija',
        ...(Array.isArray(d.tags) ? d.tags : []),
      ].filter(Boolean) as string[];
      const dirKeywords = d.metaKeywords?.trim()
        ? cleanServerHtmlText(d.metaKeywords, 320)
        : Array.from(new Set(keywordsList)).join(', ');

      const dirJsonLd: Record<string, any> = {
        '@context': 'https://schema.org',
        '@type': 'LocalBusiness',
        '@id': `${dirCanonical}#business`,
        mainEntityOfPage: dirCanonical,
        inLanguage: 'sl',
        name: d.name || seoTitle,
        url: d.url || dirCanonical,
        description: seoDesc,
        image: featuredImg || portalFallback,
        ...(d.phone ? { telephone: String(d.phone).trim() } : {}),
        ...(d.email ? { email: String(d.email).trim() } : {}),
        ...(d.workingHours ? { openingHours: String(d.workingHours).trim() } : {}),
        ...(d.priceRange ? { priceRange: String(d.priceRange).trim() } : {}),
        ...(d.foundingYear ? { foundingDate: String(d.foundingYear).trim() } : {}),
        ...(dirKeywords ? { keywords: dirKeywords } : {}),
        address: {
          '@type': 'PostalAddress',
          ...(d.address ? { streetAddress: String(d.address).trim() } : {}),
          addressLocality: loc || 'Slovenija',
          addressCountry: 'SI',
        },
        areaServed: {
          '@type': 'Place',
          name: d.geoAreaServed?.trim() || loc || 'Slovenija',
        },
        ...(d.url ? { sameAs: [d.url] } : {}),
      };

      return {
        title: seoTitle,
        description: seoDesc,
        ...(dirKeywords ? { keywords: dirKeywords } : {}),
        ogType: 'article',
        canonicalUrl: dirCanonical,
        image: featuredImg || portalFallback,
        imageAlt: d.name || seoTitle,
        imageWidth: featuredImg ? 1200 : undefined,
        imageHeight: featuredImg ? 630 : undefined,
        imageType: featuredImg ? guessImageMimeTypeFromUrl(featuredImg) : 'image/png',
        section: d.categoryName || 'Imenik',
        isFeaturedImage: Boolean(featuredImg),
        robots: 'index, follow',
        jsonLd: dirJsonLd,
      };
    }
  }

  // 2. Direct ID query lookup (?post=, ?id=) or /share/:type/:slug OR multi-segment content URLs
  const queryIdTarget = (effectiveSearch.get('post') || effectiveSearch.get('id') || '').trim();
  const isShareProxyPath = segments[0]?.toLowerCase() === 'share' && segments.length >= 2;
  const shouldLookupPost = Boolean(queryIdTarget) || isShareProxyPath || segments.length >= 2;

  if (shouldLookupPost) {
    const section = isShareProxyPath
      ? (segments[1] || '').toLowerCase()
      : (segments[0] || '').toLowerCase();
    const lastSegment = queryIdTarget || segments[segments.length - 1] || '';
    const lastSlug = slugify(lastSegment);

    const isKnownListingTwoSeg =
      !queryIdTarget &&
      !isShareProxyPath &&
      segments.length === 2 &&
      (section === 'novice' || section === 'news') &&
      (['slovenija', 'svet', 'gospodarstvo', 'sport', 'kultura', 'tehnologija'].includes(lastSegment.toLowerCase()) ||
        Boolean(findRssSourceBySlug(lastSegment, deps.rssFeeds)));

    if (
      !isKnownListingTwoSeg &&
      !['oznaka', 'oznake', 'tag', 'tags', 'avtor', 'profil', 'profile'].includes(section)
    ) {
      const collectionOrder: OgCollectionName[] =
        section === 'mali-oglasi' || section === 'oglasi' || section === 'ads' || section === 'ad'
          ? ['ads', 'posts']
          : section === 'dogodki' || section === 'prireditve' || section === 'events' || section === 'event'
          ? ['events', 'posts']
          : section === 'imenik' || section === 'directory'
          ? ['directory', 'posts']
          : ['posts', 'ads', 'events', 'directory'];

      for (const colName of collectionOrder) {
        const docs = await deps.getCollectionDocs(colName);
        const matched = findBestOgDocMatch(docs, lastSegment, lastSlug);
        if (matched) {
          let data = matched.data || {};
          if (
            data.hasChunkedContent &&
            deps.rehydrateShardedDoc &&
            !resolveBestOgImageUrl(colName, matched.id, data, origin)
          ) {
            data = await deps.rehydrateShardedDoc(colName, matched.id, data);
          }

          const rawItemTitle =
            cleanServerHtmlText(data.seoTitle || data.title || data.name || '', 120) || 'Objava';
          const catLabel = cleanServerHtmlText(data.categoryName || '', 40);
          const fullTitle = data.seoTitle?.trim()
            ? cleanServerHtmlText(data.seoTitle, 120)
            : catLabel && !rawItemTitle.toLowerCase().includes(catLabel.toLowerCase())
            ? `${rawItemTitle} – ${catLabel} | Portalko`
            : `${rawItemTitle} | Portalko`;

          const highlightParts: string[] = [];
          if (data.price) highlightParts.push(`Cena: ${data.price}`);
          if (data.discount) highlightParts.push(`Popust: ${data.discount}`);
          if (data.location || data.city) highlightParts.push(String(data.location || data.city));

          const rawBodySummary = cleanServerHtmlText(
            data.metaDescription ||
              data.seoMetaDescription ||
              data.subtitle ||
              data.description ||
              data.content ||
              data.richContent ||
              '',
            180
          );

          let fullDesc = rawBodySummary;
          if (!data.metaDescription && !data.seoMetaDescription && highlightParts.length > 0) {
            const prefix = highlightParts.join(' • ');
            fullDesc = fullDesc ? cleanServerHtmlText(`${prefix} — ${fullDesc}`, 185) : prefix;
          }
          if (!fullDesc) {
            fullDesc = `Preberite objavo ${rawItemTitle} na slovenskem portalu Portalko.`;
          }

          let featuredImg = resolveBestOgImageUrl(colName, matched.id, data, origin);
          if (!featuredImg && deps.resolveExternalEmbedImage) {
            const extCandidateUrl = extractExternalUrlCandidateFromDoc(colName, data);
            if (extCandidateUrl) {
              try {
                const resolvedExt = await deps.resolveExternalEmbedImage(extCandidateUrl);
                if (resolvedExt) {
                  featuredImg = normalizeHttpOrOriginImageUrl(resolvedExt, origin);
                }
              } catch {
                // Ignore external lookup errors during OG resolution
              }
            }
          }
          const authorName = cleanServerHtmlText(
            data.authorName || data.author || data.organizer || data.partner || '',
            80
          );

          const publishedTime = resolveFirstIso8601(
            data.publishedAt,
            data.createdAt,
            data.timestamp,
            data.date,
            data.updatedAt
          );
          const modifiedTime =
            resolveFirstIso8601(data.updatedAt, data.modifiedAt, data.editedAt) || publishedTime;

          const catLower = String(data.category || '').toLowerCase();
          const catNameLower = String(data.categoryName || '').toLowerCase();
          const isDealPost =
            colName === 'posts' &&
            (data.type === 'deal' ||
              catLower === 'deal' ||
              catLower === 'ugodnosti' ||
              catLower.startsWith('deal') ||
              catNameLower.includes('ugodnost') ||
              catNameLower.includes('akcij') ||
              catNameLower.includes('popust') ||
              catNameLower.includes('trgovin') ||
              Boolean(data.dealLink || data.discount || data.promoCode || data.price));

          const resolvedItemType =
            colName === 'ads'
              ? 'ad'
              : colName === 'events'
              ? 'event'
              : isDealPost
              ? 'deal'
              : data.category === 'news' || data.type === 'news'
              ? 'news'
              : 'blog';

          const canonicalPostPath = buildPostUrl({
            type: resolvedItemType,
            id: matched.id,
            title: data.title || data.name || matched.id,
            category: data.category,
            categoryName: data.categoryName,
            subcategory: data.subcategory,
            subcategoryName: data.subcategoryName,
          });
          const resolvedCanonical = `${origin}${canonicalPostPath}`;

          const isArticleForAmp = colName === 'posts' && !isDealPost;
          const ampHtmlUrl = isArticleForAmp
            ? `${resolvedCanonical}${resolvedCanonical.includes('?') ? '&' : '?'}amp=1`
            : undefined;

          return {
            title: fullTitle,
            description: fullDesc,
            ogType: 'article',
            canonicalUrl: resolvedCanonical,
            ...(ampHtmlUrl ? { ampHtmlUrl } : {}),
            image: featuredImg || portalFallback,
            imageAlt: rawItemTitle,
            imageWidth: featuredImg ? 1200 : undefined,
            imageHeight: featuredImg ? 630 : undefined,
            imageType: featuredImg ? guessImageMimeTypeFromUrl(featuredImg) : 'image/png',
            author: authorName || undefined,
            publishedTime,
            modifiedTime,
            section: catLabel || undefined,
            isFeaturedImage: Boolean(featuredImg),
            robots: 'index, follow',
          };
        }
      }
    }
  }

  // 3. Static section & category metadata fallback (synced with Admin SEO settings)
  const PATH_TO_SEO_PAGE_ID: Record<string, string> = {
    '/': 'main',
    '/novice': 'news',
    '/vreme': 'weather',
    '/mali-oglasi': 'ads',
    '/dogodki': 'events',
    '/akcije': 'deals',
    '/blog': 'blog',
    '/imenik': 'directory',
    '/shranjeno': 'saved',
    '/o-nas': 'about',
    '/pogoji-uporabe': 'terms',
    '/zasebnost': 'privacy',
    '/kontakt': 'contact',
    '/pravila-objavljanja': 'rules',
  };

  let title = defaultTitle;
  let description = defaultDesc;
  let keywords: string | undefined;
  let resolvedCanonical = canonicalUrl;
  let resolvedImage = portalFallback;
  let isFeaturedImage = false;
  let geoPlacename: string | undefined;
  let geoPosition: string | undefined;

  const imenikCatParam = pathname === '/imenik' ? (effectiveSearch.get('kategorija') || '').trim() : '';

  if (pathname === '/novice') {
    title = 'Aktualne novice v Sloveniji – RSS viri v živo | Portalko';
    description =
      'Zadnje novice iz osrednjih slovenskih medijev in RSS virov v živo. Preverite aktualna dogajanja v Sloveniji in po svetu na portalu Portalko.';
  } else if (pathname === '/mali-oglasi') {
    title = 'Mali oglasi Slovenija – Brezplačni spletni oglasi | Portalko';
    description =
      'Brezplačni mali oglasi v Sloveniji. Poiščite rabljena in nova vozila, nepremičnine, elektroniko, dom in storitve po slovenskih regijah.';
  } else if (pathname === '/dogodki') {
    title = 'Dogodki in prireditve v Sloveniji – Koledar dogodkov | Portalko';
    description =
      'Koledar prireditev, koncertov, festivalov, športnih in kulturnih dogodkov po celotni Sloveniji na enem mestu na portalu Portalko.';
  } else if (pathname === '/akcije') {
    title = 'Akcije, popusti in ugodnosti v Sloveniji | Portalko';
    description =
      'Preverjene akcije, promocijske kode, ugodnosti in popusti v slovenskih trgovinah ter na spletu. Prihranite z vsakodnevnimi popusti na Portalko.';
  } else if (pathname === '/blog') {
    title = 'Blog & Zgodbe slovenske skupnosti | Portalko';
    description =
      'Avtorske zgodbe, potopisi, lokalni vodiči in razmišljanja članov slovenske spletne skupnosti na uradnem blogu portala Portalko.';
  } else if (pathname === '/imenik') {
    if (imenikCatParam) {
      const targetSlug = slugify(imenikCatParam);
      let resolvedCatId = imenikCatParam;
      let resolvedCatName = imenikCatParam.replace(/^cat-/i, '').replace(/-/g, ' ');
      const matchedCat = (deps.directoryCategories || []).find(
        (c) => c.id === imenikCatParam || (c.name && slugify(c.name) === targetSlug) || (c.slug && slugify(c.slug) === targetSlug)
      );
      if (matchedCat) {
        resolvedCatId = matchedCat.id;
        resolvedCatName = matchedCat.name || resolvedCatName;
      } else {
        const dirDocs = await deps.getCollectionDocs('directory');
        const matchedEntry = dirDocs.find(
          (docItem) =>
            docItem.data?.categoryId === imenikCatParam ||
            (docItem.data?.categoryName && slugify(docItem.data.categoryName) === targetSlug)
        );
        if (matchedEntry?.data?.categoryName) {
          resolvedCatId = matchedEntry.data.categoryId || imenikCatParam;
          resolvedCatName = String(matchedEntry.data.categoryName).trim();
        }
      }
      const cleanCatName = cleanServerHtmlText(resolvedCatName, 80) || 'Kategorija';
      title = `${cleanCatName} – Imenik Portalko`;
      description = `Preverjen izbor slovenskih podjetij, trgovin in storitev v kategoriji ${cleanCatName} v slovenskem spletnem imeniku Portalko.`;
      keywords = `${cleanCatName}, imenik, slovenski imenik, podjetja Slovenija, Portalko imenik`;
      resolvedCanonical = `${origin}/imenik?kategorija=${encodeURIComponent(resolvedCatId)}`;
    } else {
      title = 'Slovenski spletni imenik podjetij in znamk | Portalko';
      description =
        'Odkrijte preverjena slovenska podjetja, spletne trgovine, obrti, storitve in blagovne znamke v slovenskem spletnem imeniku Portalko.';
      keywords =
        'imenik, slovenski imenik, poslovni imenik, podjetja Slovenija, spletne trgovine, storitve, obrti, blagovne znamke, Portalko imenik';
    }
  } else if (pathname === '/shranjeno') {
    title = 'Shranjene objave in zaznamki | Portalko';
    description =
      'Vaše shranjene novice, mali oglasi, dogodki in ugodnosti na enem mestu za hiter in enostaven dostop na slovenskem portalu Portalko.';
  } else if (pathname === '/o-nas') {
    title = 'O portalu Portalko – Slovenski portal za novice, male oglase in dogodke | Portalko';
    description =
      'Spoznajte portal Portalko, osrednjo slovensko skupnost za novice, male oglase, lokalne prireditve in ugodnosti.';
  } else if (pathname === '/pogoji-uporabe') {
    title = 'Pogoji uporabe portala | Portalko';
    description = 'Pogoji uporabe in pravna pravila za uporabnike spletnega portala Portalko.';
  } else if (pathname === '/zasebnost') {
    title = 'Politika zasebnosti | Portalko';
    description = 'Informacije o varstvu osebnih podatkov in zasebnosti na portalu Portalko.';
  } else if (pathname === '/kontakt') {
    title = 'Kontakt | Portalko';
    description = 'Stopite v stik z uredništvom in podporo portala Portalko.';
  } else if (pathname === '/pravila-objavljanja') {
    title = 'Pravila objavljanja vsebin | Portalko';
    description = 'Smernice in pravila za varno objavljanje malih oglasov, dogodkov in prispevkov na portalu Portalko.';
  } else if (pathname === '/rss-viri' || pathname === '/rss-feeds') {
    title = 'RSS viri portala Portalko | Portalko';
    description =
      'Naročite se na RSS 2.0 vire za vse rubrike portala Portalko.net: blog, mali oglasi, dogodki, akcije in ugodnosti, imenik in novice.';
    keywords =
      'RSS, RSS viri, RSS feed, Portalko RSS, XML feed, mali oglasi RSS, dogodki RSS, blog RSS, akcije RSS';
    resolvedCanonical = `${origin}/rss-viri`;
  } else if (pathname === '/vreme' || pathname === '/weather') {
    const resolvedWeather = resolveServerWeatherSeo('', deps.pageSeoMap, deps.weatherSeoMap);
    title = cleanServerHtmlText(resolvedWeather.metaTitle, 140);
    description = cleanServerHtmlText(resolvedWeather.metaDescription, 220);
    keywords = cleanServerHtmlText(resolvedWeather.metaKeywords, 260);
    resolvedCanonical = resolvedWeather.canonicalUrl || `${origin}/vreme`;
    geoPlacename = 'Slovenija';
    geoPosition = '46.1512;14.9955';
    if (resolvedWeather.ogImage) {
      const normalizedWeatherImg = normalizeHttpOrOriginImageUrl(resolvedWeather.ogImage, origin);
      if (normalizedWeatherImg) {
        resolvedImage = normalizedWeatherImg;
        isFeaturedImage = !isDummyOrFallbackOgImage(normalizedWeatherImg);
      }
    }
  } else if (pathname === '/oznaka' || pathname === '/oznake' || pathname === '/tag' || pathname === '/tags') {
    const resolvedTag = resolveServerTagSeo('', deps.pageSeoMap, deps.tagSeoMap);
    title = cleanServerHtmlText(resolvedTag.metaTitle, 140);
    description = cleanServerHtmlText(resolvedTag.metaDescription, 220);
    keywords = cleanServerHtmlText(resolvedTag.metaKeywords, 260);
    resolvedCanonical = resolvedTag.canonicalUrl || `${origin}/oznaka`;
    if (resolvedTag.ogImage) {
      const normalizedTagImg = normalizeHttpOrOriginImageUrl(resolvedTag.ogImage, origin);
      if (normalizedTagImg) {
        resolvedImage = normalizedTagImg;
        isFeaturedImage = !isDummyOrFallbackOgImage(normalizedTagImg);
      }
    }
  } else if (segments.length >= 2) {
    const section = segments[0].toLowerCase();
    const lastSegment = segments[segments.length - 1];
    const humanTitle = lastSegment
      .split('-')
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
      .join(' ');

    if (section === 'vreme' || section === 'weather') {
      const resolvedWeather = resolveServerWeatherSeo(lastSegment, deps.pageSeoMap, deps.weatherSeoMap);
      title = cleanServerHtmlText(resolvedWeather.metaTitle, 140);
      description = cleanServerHtmlText(resolvedWeather.metaDescription, 220);
      keywords = cleanServerHtmlText(resolvedWeather.metaKeywords, 260);
      resolvedCanonical =
        resolvedWeather.canonicalUrl ||
        `${origin}${buildWeatherUrl(resolvedWeather.city?.slug)}`;
      geoPlacename = resolvedWeather.city
        ? `${resolvedWeather.city.name}, ${resolvedWeather.city.region}, Slovenija`
        : 'Slovenija';
      geoPosition = resolvedWeather.city
        ? `${resolvedWeather.city.lat.toFixed(4)};${resolvedWeather.city.lon.toFixed(4)}`
        : '46.1512;14.9955';
      if (resolvedWeather.ogImage) {
        const normalizedWeatherImg = normalizeHttpOrOriginImageUrl(resolvedWeather.ogImage, origin);
        if (normalizedWeatherImg) {
          resolvedImage = normalizedWeatherImg;
          isFeaturedImage = !isDummyOrFallbackOgImage(normalizedWeatherImg);
        }
      }
    } else if (section === 'novice' || section === 'news') {
      const resolvedNewsSource = resolveServerNewsSourceSeo(
        lastSegment,
        deps.pageSeoMap,
        deps.newsSourceSeoMap,
        deps.rssFeeds
      );
      title = cleanServerHtmlText(resolvedNewsSource.metaTitle, 140);
      description = cleanServerHtmlText(resolvedNewsSource.metaDescription, 220);
      keywords = cleanServerHtmlText(resolvedNewsSource.metaKeywords, 260);
      resolvedCanonical =
        resolvedNewsSource.canonicalUrl ||
        `${origin}${buildNewsUrl(resolvedNewsSource.source?.slug)}`;
      if (resolvedNewsSource.ogImage) {
        const normalizedNewsImg = normalizeHttpOrOriginImageUrl(resolvedNewsSource.ogImage, origin);
        if (normalizedNewsImg) {
          resolvedImage = normalizedNewsImg;
          isFeaturedImage = !isDummyOrFallbackOgImage(normalizedNewsImg);
        }
      }
    } else if (section === 'oznaka' || section === 'oznake' || section === 'tag' || section === 'tags') {
      const resolvedTag = resolveServerTagSeo(humanTitle, deps.pageSeoMap, deps.tagSeoMap);
      title = cleanServerHtmlText(resolvedTag.metaTitle, 140);
      description = cleanServerHtmlText(resolvedTag.metaDescription, 220);
      if (resolvedTag.metaKeywords) {
        keywords = cleanServerHtmlText(resolvedTag.metaKeywords, 260);
      }
      resolvedCanonical = resolvedTag.canonicalUrl || `${origin}${buildTagUrl(resolvedTag.slug || humanTitle)}`;
      if (resolvedTag.ogImage) {
        const normalizedTagImg = normalizeHttpOrOriginImageUrl(resolvedTag.ogImage, origin);
        if (normalizedTagImg) {
          resolvedImage = normalizedTagImg;
          isFeaturedImage = !isDummyOrFallbackOgImage(normalizedTagImg);
        }
      }
    } else if (section === 'avtor') {
      const authorSlug = slugify(lastSegment) || lastSegment.toLowerCase();
      title = `Profil uporabnika: ${humanTitle} | Portalko`;
      description = `Oglejte si profil, objave, male oglase, dogodke in aktivnosti uporabnika ${humanTitle} na slovenskem portalu Portalko.`;
      resolvedCanonical = `${origin}/avtor/${authorSlug}`;
    } else if (
      segments.length >= 3 ||
      (section !== 'novice' &&
        segments.length === 2 &&
        !['slovenija', 'svet', 'gospodarstvo', 'sport', 'kultura', 'tehnologija'].includes(segments[1].toLowerCase()))
    ) {
      title = `${humanTitle} | Portalko`;
      if (section === 'dogodki') {
        description = `Podrobnosti, datum, lokacija in program za dogodek ${humanTitle} v Sloveniji na portalu Portalko.`;
      } else if (section === 'mali-oglasi') {
        description = `Oglejte si oglas ${humanTitle}, fotografije, ceno in kontakt prodajalca na malih oglasih Portalko.`;
      } else if (section === 'akcije') {
        description = `Preverite ugodnost, popust, ceno in promocijsko kodo za ${humanTitle} na portalu Portalko.`;
      } else if (section === 'imenik' || section === 'directory') {
        title = `${humanTitle} | Imenik Portalko`;
        description = `Preverite predstavitev, kontaktne podatke, ocene in uradno spletno stran podjetja ${humanTitle} v slovenskem spletnem imeniku Portalko.`;
      } else {
        description = `Preberite podrobnosti objave ${humanTitle} na slovenskem portalu Portalko.`;
      }
    } else {
      const sectionName =
        section === 'mali-oglasi'
          ? 'Mali oglasi'
          : section === 'dogodki'
          ? 'Dogodki'
          : section === 'akcije'
          ? 'Akcije'
          : section === 'blog'
          ? 'Blog'
          : 'Novice';
      title = `${humanTitle} – ${sectionName} | Portalko`;
      description = `Pregled aktualnih objav v kategoriji ${humanTitle} na portalu Portalko v rubriki ${sectionName}.`;
    }
  }

  // Apply Admin Dashboard SEO overrides from settings/seo when configured
  const seoPageId = imenikCatParam ? undefined : PATH_TO_SEO_PAGE_ID[pathname];
  const adminPageSeo = seoPageId ? deps.pageSeoMap?.[seoPageId] : undefined;
  if (adminPageSeo) {
    if (adminPageSeo.metaTitle?.trim()) {
      title = cleanServerHtmlText(adminPageSeo.metaTitle, 140);
    }
    if (adminPageSeo.metaDescription?.trim()) {
      description = cleanServerHtmlText(adminPageSeo.metaDescription, 220);
    }
    if (adminPageSeo.metaKeywords?.trim()) {
      keywords = cleanServerHtmlText(adminPageSeo.metaKeywords, 260);
    }
    if (adminPageSeo.canonicalUrl?.trim()) {
      resolvedCanonical = adminPageSeo.canonicalUrl.trim();
    }
    if (adminPageSeo.ogImage?.trim()) {
      const normalizedAdminImg = normalizeHttpOrOriginImageUrl(adminPageSeo.ogImage, origin);
      if (normalizedAdminImg) {
        resolvedImage = normalizedAdminImg;
        isFeaturedImage = !isDummyOrFallbackOgImage(normalizedAdminImg);
      }
    }
  }

  const firstSegLower = (segments[0] || '').toLowerCase();
  const isPrivateRobotsRoute = [
    'admin',
    'nadzorna-plosca',
    'shranjeno',
    'zaznamki',
    'saved',
    'profil',
    'profile',
    'verify-email',
    'potrdi-racun',
    'potrditev-racuna',
    'confirm-email',
    'reset-password',
    'ponastavi-geslo',
  ].includes(firstSegLower);

  return {
    title,
    description,
    ...(keywords ? { keywords } : {}),
    ogType: 'website',
    canonicalUrl: resolvedCanonical,
    image: resolvedImage,
    imageAlt: title,
    imageType: guessImageMimeTypeFromUrl(resolvedImage) || 'image/png',
    isFeaturedImage,
    robots: isPrivateRobotsRoute ? 'noindex, nofollow' : 'index, follow',
    ...(geoPlacename ? { geoPlacename } : {}),
    ...(geoPosition ? { geoPosition } : {}),
  };
}

function upsertHeadMetaTag(
  html: string,
  attrName: 'name' | 'property',
  attrValue: string,
  content: string
): string {
  const safeContent = escapeHtmlAttr(content);
  const tagHtml = `<meta ${attrName}="${attrValue}" content="${safeContent}" />`;
  const escapedAttrVal = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`<meta\\b[^>]*\\b${attrName}=["']${escapedAttrVal}["'][^>]*\\/?>`, 'i');
  if (pattern.test(html)) {
    return html.replace(pattern, tagHtml);
  }
  return html.replace(/(<\/head>)/i, `    ${tagHtml}\n$1`);
}

function removeHeadMetaTag(html: string, attrName: 'name' | 'property', attrValue: string): string {
  const escapedAttrVal = attrValue.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(`\\s*<meta\\b[^>]*\\b${attrName}=["']${escapedAttrVal}["'][^>]*\\/?>`, 'gi');
  return html.replace(pattern, '');
}

function safeJsonLdStringify(data: Record<string, any>): string {
  return JSON.stringify(data).replace(/<\//g, '\\u003c/');
}

/**
 * Injects dynamic OpenGraph, Twitter Card, Schema.org JSON-LD, SEO meta tags,
 * and optional server-side prerendered HTML into the full SPA HTML template.
 */
export function injectOgTagsIntoSpaHtml(
  rawHtml: string,
  meta: ResolvedOgMetadata,
  gaHtml?: string,
  ssrBodyHtml?: string
): string {
  let html = rawHtml;
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeCanonical = escapeHtmlAttr(meta.canonicalUrl);

  if (/<title>[\s\S]*?<\/title>/i.test(html)) {
    html = html.replace(/<title>[\s\S]*?<\/title>/i, `<title>${safeTitle}</title>`);
  } else {
    html = html.replace(/(<\/head>)/i, `    <title>${safeTitle}</title>\n$1`);
  }

  if (/<link\s+[^>]*rel=["']canonical["'][^>]*>/i.test(html)) {
    html = html.replace(/<link\s+[^>]*rel=["']canonical["'][^>]*>/i, `<link rel="canonical" href="${safeCanonical}" />`);
  } else {
    html = html.replace(/(<\/head>)/i, `    <link rel="canonical" href="${safeCanonical}" />\n$1`);
  }

  if (meta.geoPlacename) {
    html = upsertHeadMetaTag(html, 'name', 'geo.placename', meta.geoPlacename);
  }
  if (meta.geoPosition) {
    html = upsertHeadMetaTag(html, 'name', 'geo.position', meta.geoPosition);
    html = upsertHeadMetaTag(html, 'name', 'ICBM', meta.geoPosition.replace(';', ', '));
  }

  if (meta.ampHtmlUrl) {
    const safeAmpUrl = escapeHtmlAttr(meta.ampHtmlUrl);
    if (/<link\s+[^>]*rel=["']amphtml["'][^>]*>/i.test(html)) {
      html = html.replace(/<link\s+[^>]*rel=["']amphtml["'][^>]*>/i, `<link rel="amphtml" href="${safeAmpUrl}" />`);
    } else {
      html = html.replace(/(<\/head>)/i, `    <link rel="amphtml" href="${safeAmpUrl}" />\n$1`);
    }
  } else {
    html = html.replace(/\s*<link\s+[^>]*rel=["']amphtml["'][^>]*>\s*/gi, '\n');
  }

  html = upsertHeadMetaTag(html, 'name', 'robots', meta.robots || 'index, follow');
  html = upsertHeadMetaTag(html, 'name', 'description', meta.description);
  if (meta.keywords) {
    html = upsertHeadMetaTag(html, 'name', 'keywords', meta.keywords);
  }
  html = upsertHeadMetaTag(html, 'property', 'og:title', meta.title);
  html = upsertHeadMetaTag(html, 'property', 'og:description', meta.description);
  html = upsertHeadMetaTag(html, 'property', 'og:url', meta.canonicalUrl);
  html = upsertHeadMetaTag(html, 'property', 'og:type', meta.ogType);
  html = upsertHeadMetaTag(html, 'property', 'og:image', meta.image);
  html = upsertHeadMetaTag(html, 'property', 'og:image:alt', meta.imageAlt);

  if (meta.image.startsWith('https://')) {
    html = upsertHeadMetaTag(html, 'property', 'og:image:secure_url', meta.image);
  } else {
    html = removeHeadMetaTag(html, 'property', 'og:image:secure_url');
  }

  if (meta.imageType) {
    html = upsertHeadMetaTag(html, 'property', 'og:image:type', meta.imageType);
  } else {
    html = removeHeadMetaTag(html, 'property', 'og:image:type');
  }

  if (meta.imageWidth && meta.imageHeight) {
    html = upsertHeadMetaTag(html, 'property', 'og:image:width', String(meta.imageWidth));
    html = upsertHeadMetaTag(html, 'property', 'og:image:height', String(meta.imageHeight));
  } else {
    html = removeHeadMetaTag(html, 'property', 'og:image:width');
    html = removeHeadMetaTag(html, 'property', 'og:image:height');
  }

  if (meta.ogType === 'article' && meta.author) {
    html = upsertHeadMetaTag(html, 'property', 'article:author', meta.author);
  } else {
    html = removeHeadMetaTag(html, 'property', 'article:author');
  }

  if (meta.ogType === 'article' && meta.publishedTime) {
    html = upsertHeadMetaTag(html, 'property', 'article:published_time', meta.publishedTime);
  } else {
    html = removeHeadMetaTag(html, 'property', 'article:published_time');
  }

  const effectiveModified = meta.modifiedTime || meta.publishedTime || '';
  if (meta.ogType === 'article' && effectiveModified) {
    html = upsertHeadMetaTag(
      html,
      'property',
      'article:modified_time',
      effectiveModified
    );
  } else {
    html = removeHeadMetaTag(html, 'property', 'article:modified_time');
  }

  if (effectiveModified) {
    html = upsertHeadMetaTag(html, 'property', 'og:updated_time', effectiveModified);
    html = upsertHeadMetaTag(html, 'name', 'last-modified', effectiveModified);
  }

  html = upsertHeadMetaTag(html, 'name', 'twitter:card', 'summary_large_image');
  html = upsertHeadMetaTag(html, 'name', 'twitter:title', meta.title);
  html = upsertHeadMetaTag(html, 'name', 'twitter:description', meta.description);
  html = upsertHeadMetaTag(html, 'name', 'twitter:url', meta.canonicalUrl);
  html = upsertHeadMetaTag(html, 'name', 'twitter:image', meta.image);

  if (meta.jsonLd) {
    const jsonLdTag = `<script id="seo-dynamic-jsonld" type="application/ld+json">${safeJsonLdStringify(meta.jsonLd)}</script>`;
    const existingDynamicJsonLd = /<script\b[^>]*id=["']seo-dynamic-jsonld["'][^>]*>[\s\S]*?<\/script>/i;
    if (existingDynamicJsonLd.test(html)) {
      html = html.replace(existingDynamicJsonLd, jsonLdTag);
    } else {
      html = html.replace(/(<\/head>)/i, `    ${jsonLdTag}\n$1`);
    }
  }

  if (gaHtml && !html.includes('G-DYZSLZ29C4')) {
    html = html.replace(/(<\/head>)/i, `${gaHtml}\n$1`);
  }

  if (ssrBodyHtml && ssrBodyHtml.trim()) {
    const startMarker = '<!--SSR_ROOT_START-->';
    const endMarker = '<!--SSR_ROOT_END-->';
    if (html.includes(startMarker) && html.includes(endMarker)) {
      const startIdx = html.indexOf(startMarker);
      const endIdx = html.indexOf(endMarker, startIdx + startMarker.length);
      if (startIdx !== -1 && endIdx !== -1) {
        html = `${html.slice(0, startIdx + startMarker.length)}${ssrBodyHtml}${html.slice(endIdx)}`;
      }
    } else if (/<div\s+id=["']root["']\s*>\s*<\/div>/i.test(html)) {
      html = html.replace(
        /<div\s+id=["']root["']\s*>\s*<\/div>/i,
        `<div id="root">${startMarker}${ssrBodyHtml}${endMarker}</div>`
      );
    }
  }

  return html;
}

/**
 * Generates a lightweight, crawler-only pre-rendered HTML5 document with all OpenGraph,
 * Twitter Card, and Schema.org metadata positioned immediately at the top of <head> so
 * Facebook (`facebookexternalhit`), social scrapers, and search bots read the exact
 * article title, featured image, and full semantic content on the very first pass.
 */
export function buildPreRenderedCrawlerHtml(
  meta: ResolvedOgMetadata,
  origin: string,
  bodyHtml?: string
): string {
  const safeTitle = escapeHtmlAttr(meta.title);
  const safeDesc = escapeHtmlAttr(meta.description);
  const safeUrl = escapeHtmlAttr(meta.canonicalUrl);
  const safeImg = escapeHtmlAttr(meta.image);
  const safeImgAlt = escapeHtmlAttr(meta.imageAlt);

  const schemaData: Record<string, any> = meta.jsonLd
    ? meta.jsonLd
    : meta.ogType === 'article'
      ? {
          '@context': 'https://schema.org',
          ...buildNewsArticleJsonLd({
            url: meta.canonicalUrl,
            headline: meta.imageAlt || meta.title,
            description: meta.description,
            image: meta.image,
            authorName: meta.author,
            datePublished: meta.publishedTime,
            dateModified: meta.modifiedTime || meta.publishedTime,
            origin,
            section: meta.section,
          }),
        }
      : {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          url: meta.canonicalUrl,
          name: meta.title,
          description: meta.description,
          primaryImageOfPage: { '@type': 'ImageObject', url: meta.image },
          ...(meta.modifiedTime || meta.publishedTime
            ? { dateModified: meta.modifiedTime || meta.publishedTime }
            : {}),
        };

  const semanticBody =
    bodyHtml && bodyHtml.trim()
      ? `<div id="root">${bodyHtml}</div>`
      : `<main>
      <article>
        <h1>${safeTitle}</h1>
        <p>${safeDesc}</p>
        <img src="${safeImg}" alt="${safeImgAlt}" />
        <p><a href="${safeUrl}">${safeUrl}</a></p>
      </article>
    </main>`;

  return `<!doctype html>
<html lang="sl" prefix="og: https://ogp.me/ns# article: https://ogp.me/ns/article#">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="robots" content="${escapeHtmlAttr(meta.robots || 'index, follow')}" />
    <title>${safeTitle}</title>
    <meta name="description" content="${safeDesc}" />
    ${meta.keywords ? `<meta name="keywords" content="${escapeHtmlAttr(meta.keywords)}" />` : ''}
    <link rel="canonical" href="${safeUrl}" />
    ${meta.ampHtmlUrl ? `<link rel="amphtml" href="${escapeHtmlAttr(meta.ampHtmlUrl)}" />` : ''}
    <meta property="og:site_name" content="Portalko" />
    <meta property="og:locale" content="sl_SI" />
    <meta property="og:type" content="${meta.ogType}" />
    <meta property="og:url" content="${safeUrl}" />
    <meta property="og:title" content="${safeTitle}" />
    <meta property="og:description" content="${safeDesc}" />
    <meta property="og:image" content="${safeImg}" />
    ${meta.image.startsWith('https://') ? `<meta property="og:image:secure_url" content="${safeImg}" />` : ''}
    ${meta.imageType ? `<meta property="og:image:type" content="${escapeHtmlAttr(meta.imageType)}" />` : ''}
    ${meta.imageWidth && meta.imageHeight ? `<meta property="og:image:width" content="${meta.imageWidth}" />\n    <meta property="og:image:height" content="${meta.imageHeight}" />` : ''}
    <meta property="og:image:alt" content="${safeImgAlt}" />
    ${meta.ogType === 'article' && meta.author ? `<meta property="article:author" content="${escapeHtmlAttr(meta.author)}" />` : ''}
    ${meta.ogType === 'article' && meta.publishedTime ? `<meta property="article:published_time" content="${escapeHtmlAttr(meta.publishedTime)}" />` : ''}
    ${meta.ogType === 'article' && (meta.modifiedTime || meta.publishedTime) ? `<meta property="article:modified_time" content="${escapeHtmlAttr(meta.modifiedTime || meta.publishedTime || '')}" />` : ''}
    ${(meta.modifiedTime || meta.publishedTime) ? `<meta property="og:updated_time" content="${escapeHtmlAttr(meta.modifiedTime || meta.publishedTime || '')}" />\n    <meta name="last-modified" content="${escapeHtmlAttr(meta.modifiedTime || meta.publishedTime || '')}" />` : ''}
    ${meta.ogType === 'article' && meta.section ? `<meta property="article:section" content="${escapeHtmlAttr(meta.section)}" />` : ''}
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:url" content="${safeUrl}" />
    <meta name="twitter:title" content="${safeTitle}" />
    <meta name="twitter:description" content="${safeDesc}" />
    <meta name="twitter:image" content="${safeImg}" />
    <script id="seo-dynamic-jsonld" type="application/ld+json">${safeJsonLdStringify(schemaData)}</script>
    <style>
      body{font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;margin:0;background:#f8fafc;color:#0f172a;line-height:1.6}
      a{color:#2563eb;text-decoration:none}a:hover{text-decoration:underline}
      img{max-width:100%;height:auto;border-radius:12px}
      header,footer{background:#fff;border-color:#e2e8f0;padding:12px 16px}
      main{max-width:960px;margin:0 auto;padding:20px 16px}
      article{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:20px;margin-bottom:16px}
      nav{display:flex;flex-wrap:wrap;gap:10px}
      .grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:16px}
    </style>
  </head>
  <body>
    ${semanticBody}
  </body>
</html>`;
}

/**
 * Resolves a full, valid standalone AMP HTML document for any request URL (?amp=1 or /amp/*).
 * Rehydrates sharded Firestore chunks for article content and falls back to resolved metadata
 * when no Firestore document matches so every AMP URL returns strictly valid AMP HTML.
 */
export async function resolveAmpPageHtmlFromLookup(
  rawRequestUrl: string,
  origin: string,
  deps: OgLookupDeps
): Promise<string> {
  const parsedUrl = new URL(rawRequestUrl || '/', origin);
  let effectivePath = parsedUrl.pathname || '/';
  let effectiveSearch = parsedUrl.searchParams;

  const spaRouteParam = parsedUrl.searchParams.get('spa_route');
  if (spaRouteParam) {
    try {
      const spaParsed = new URL(decodeURIComponent(spaRouteParam), origin);
      effectivePath = spaParsed.pathname || '/';
      effectiveSearch = spaParsed.searchParams;
    } catch {
      effectivePath = decodeURIComponent(spaRouteParam);
    }
  }

  if (effectivePath.startsWith('/amp/')) {
    effectivePath = effectivePath.replace(/^\/amp/, '') || '/';
  } else if (effectivePath === '/amp') {
    effectivePath = '/';
  }

  const pathname = effectivePath.replace(/\/+$/, '') || '/';
  const canonicalBase = stripAmpFromUrl(`${origin}${pathname === '/' ? '' : pathname}`) || `${origin}/`;
  const segments = pathname
    .split('/')
    .filter(Boolean)
    .map((s) => {
      try {
        return decodeURIComponent(s).trim();
      } catch {
        return s.trim();
      }
    });

  const queryIdTarget = (effectiveSearch.get('post') || effectiveSearch.get('id') || '').trim();
  const isShareProxyPath = segments[0]?.toLowerCase() === 'share' && segments.length >= 2;
  const shouldLookupPost = Boolean(queryIdTarget) || isShareProxyPath || segments.length >= 2;

  if (shouldLookupPost) {
    const section = isShareProxyPath
      ? (segments[1] || '').toLowerCase()
      : (segments[0] || '').toLowerCase();
    const lastSegment = queryIdTarget || segments[segments.length - 1] || '';
    const lastSlug = slugify(lastSegment);

    const isKnownListingTwoSeg =
      !queryIdTarget &&
      !isShareProxyPath &&
      segments.length === 2 &&
      (section === 'novice' || section === 'news') &&
      (['slovenija', 'svet', 'gospodarstvo', 'sport', 'kultura', 'tehnologija'].includes(lastSegment.toLowerCase()) ||
        Boolean(findRssSourceBySlug(lastSegment, deps.rssFeeds)));

    if (
      !isKnownListingTwoSeg &&
      !['oznaka', 'oznake', 'tag', 'tags', 'avtor', 'profil', 'profile'].includes(section)
    ) {
      const collectionOrder: OgCollectionName[] =
        section === 'mali-oglasi' || section === 'oglasi' || section === 'ads' || section === 'ad'
          ? ['ads', 'posts']
          : section === 'dogodki' || section === 'prireditve' || section === 'events' || section === 'event'
          ? ['events', 'posts']
          : section === 'imenik' || section === 'directory'
          ? ['directory', 'posts']
          : ['posts', 'ads', 'events', 'directory'];

      for (const colName of collectionOrder) {
        const docs = await deps.getCollectionDocs(colName);
        const matched = findBestOgDocMatch(docs, lastSegment, lastSlug);
        if (matched) {
          let data = matched.data || {};
          if (data.hasChunkedContent && deps.rehydrateShardedDoc) {
            data = await deps.rehydrateShardedDoc(colName, matched.id, data);
          }

          let featuredImg = resolveBestOgImageUrl(colName, matched.id, data, origin);
          if (!featuredImg && deps.resolveExternalEmbedImage) {
            const extCandidateUrl = extractExternalUrlCandidateFromDoc(colName, data);
            if (extCandidateUrl) {
              try {
                const resolvedExt = await deps.resolveExternalEmbedImage(extCandidateUrl);
                if (resolvedExt) {
                  featuredImg = normalizeHttpOrOriginImageUrl(resolvedExt, origin);
                }
              } catch {
                // ignore external embed errors
              }
            }
          }

          const catLower = String(data.category || '').toLowerCase();
          const catNameLower = String(data.categoryName || '').toLowerCase();
          const isDealPost =
            colName === 'posts' &&
            (data.type === 'deal' ||
              catLower === 'deal' ||
              catLower === 'ugodnosti' ||
              catLower.startsWith('deal') ||
              catNameLower.includes('ugodnost') ||
              catNameLower.includes('akcij') ||
              catNameLower.includes('popust') ||
              catNameLower.includes('trgovin') ||
              Boolean(data.dealLink || data.discount || data.promoCode || data.price));
          const resolvedItemType =
            colName === 'ads'
              ? 'ad'
              : colName === 'events'
              ? 'event'
              : isDealPost
              ? 'deal'
              : section === 'novice' || data.category === 'news' || data.type === 'news'
              ? 'news'
              : 'blog';
          const canonicalPostPath = buildPostUrl({
            type: resolvedItemType,
            id: matched.id,
            title: data.title || data.name || matched.id,
            category: data.category,
            categoryName: data.categoryName,
            subcategory: data.subcategory,
            subcategoryName: data.subcategoryName,
          });
          const resolvedCanonical = `${origin}${canonicalPostPath}` || canonicalBase;

          const bodyHtml =
            String(data.richContent || data.content || data.description || '').trim() ||
            cleanServerHtmlText(data.subtitle || data.title || data.name || '', 300);

          const publishedAtIso = resolveFirstIso8601(
            data.publishedAt,
            data.createdAt,
            data.timestamp,
            data.date,
            data.updatedAt
          );
          const updatedAtIso =
            resolveFirstIso8601(data.updatedAt, data.modifiedAt, data.editedAt) || publishedAtIso;

          const ampArticle: AmpArticleData = {
            id: matched.id,
            collectionName: colName,
            type:
              section === 'novice' || data.category === 'news'
                ? 'news'
                : 'blog',
            title: cleanServerHtmlText(data.title || data.name || data.seoTitle || 'Objava', 160),
            subtitle: data.subtitle ? cleanServerHtmlText(data.subtitle, 220) : undefined,
            content: bodyHtml,
            description: cleanServerHtmlText(
              data.metaDescription || data.seoMetaDescription || data.subtitle || bodyHtml,
              180
            ),
            authorName: cleanServerHtmlText(
              data.authorName || data.author || data.organizer || data.partner || '',
              80
            ) || 'Uredništvo Portalko.net',
            authorRole: data.authorRole,
            authorAvatar: typeof data.authorAvatar === 'string' ? data.authorAvatar : undefined,
            category: data.category,
            categoryName:
              data.categoryName ||
              (colName === 'ads'
                ? 'Mali oglasi'
                : colName === 'events'
                ? 'Dogodki'
                : colName === 'directory'
                ? 'Imenik'
                : 'Blog'),
            subcategory: data.subcategory,
            subcategoryName: data.subcategoryName,
            image: featuredImg || undefined,
            publishedAt: publishedAtIso,
            updatedAt: updatedAtIso,
            location: data.location || data.city || data.region,
            tags: Array.isArray(data.tags) ? data.tags : undefined,
            canonicalUrl: resolvedCanonical,
          };

          return generateAmpHtml(ampArticle, origin);
        }
      }
    }
  }

  const meta = await resolveOgMetadataFromLookup(rawRequestUrl, origin, deps);
  return generateAmpHtmlFromResolvedMeta(meta, origin);
}
