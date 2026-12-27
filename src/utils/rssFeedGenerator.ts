/**
 * Dynamic RSS 2.0 XML Feed Generator for Portalko (portalko.net)
 * Produces standards-compliant RSS 2.0 XML with Atom self-links, Dublin Core
 * authorship, Content:Encoded full HTML bodies, and Media RSS / Enclosure tags
 * across all portal sections (combined feed, blog, news, classifieds, events,
 * deals/discounts, and web directory).
 */

import { buildPostUrl, slugify } from './urlUtils';
import { isLiveSitemapDoc, SITE_URL } from './sitemapGenerator';

export type SiteRssFeedType = 'all' | 'blog' | 'news' | 'ads' | 'events' | 'deals' | 'directory';
export type SiteRssItemType = 'blog' | 'news' | 'ad' | 'event' | 'deal' | 'directory';

export interface PortalRssFeedDefinition {
  id: SiteRssFeedType;
  title: string;
  shortTitle: string;
  description: string;
  path: string;
  altPath: string;
  channelLink: string;
}

export const PORTAL_RSS_FEEDS: PortalRssFeedDefinition[] = [
  {
    id: 'all',
    title: 'Portalko – Vse objave',
    shortTitle: 'Vse objave',
    description: 'Najnovejše objave z vseh rubrik portala Portalko.net: blog, novice, mali oglasi, dogodki, akcije in imenik.',
    path: '/rss.xml',
    altPath: '/feed.xml',
    channelLink: SITE_URL,
  },
  {
    id: 'blog',
    title: 'Portalko – Blog in zgodbe skupnosti',
    shortTitle: 'Blog',
    description: 'Najnovejši avtorski blog zapisi, potopisi, vodiči in razmišljanja skupnosti na portalu Portalko.net.',
    path: '/blog/rss.xml',
    altPath: '/blog/feed',
    channelLink: `${SITE_URL}/blog`,
  },
  {
    id: 'ads',
    title: 'Portalko – Mali oglasi',
    shortTitle: 'Mali oglasi',
    description: 'Sveži mali oglasi za vozila, nepremičnine, elektroniko, dom in storitve po vsej Sloveniji.',
    path: '/mali-oglasi/rss.xml',
    altPath: '/mali-oglasi/feed',
    channelLink: `${SITE_URL}/mali-oglasi`,
  },
  {
    id: 'events',
    title: 'Portalko – Dogodki in prireditve',
    shortTitle: 'Dogodki',
    description: 'Aktualni koncerti, festivali, delavnice, športni in kulturni dogodki po Sloveniji.',
    path: '/dogodki/rss.xml',
    altPath: '/dogodki/feed',
    channelLink: `${SITE_URL}/dogodki`,
  },
  {
    id: 'deals',
    title: 'Portalko – Akcije in ugodnosti',
    shortTitle: 'Akcije & ugodnosti',
    description: 'Preverjene akcije, popusti, kuponi in posebne ponudbe slovenskih trgovcev in ponudnikov.',
    path: '/akcije/rss.xml',
    altPath: '/akcije/feed',
    channelLink: `${SITE_URL}/akcije`,
  },
  {
    id: 'directory',
    title: 'Portalko – Spletni imenik',
    shortTitle: 'Imenik',
    description: 'Novo dodana slovenska podjetja, spletne trgovine, obrti in uporabne spletne strani v imeniku Portalko.',
    path: '/imenik/rss.xml',
    altPath: '/imenik/feed',
    channelLink: `${SITE_URL}/imenik`,
  },
  {
    id: 'news',
    title: 'Portalko – Aktualne novice',
    shortTitle: 'Novice',
    description: 'Uredniške novice in aktualni prispevki objavljeni neposredno na portalu Portalko.net.',
    path: '/novice/rss.xml',
    altPath: '/novice/feed',
    channelLink: `${SITE_URL}/novice`,
  },
];

export const PORTAL_RSS_FEED_MAP: Record<SiteRssFeedType, PortalRssFeedDefinition> =
  PORTAL_RSS_FEEDS.reduce((acc, item) => {
    acc[item.id] = item;
    return acc;
  }, {} as Record<SiteRssFeedType, PortalRssFeedDefinition>);

export interface SiteRssItem {
  id: string;
  title: string;
  link: string;
  guid: string;
  description: string;
  contentHtml?: string;
  pubDate: string;
  timestampMs: number;
  author: string;
  category: string;
  categories?: string[];
  imageUrl?: string;
  itemType: SiteRssItemType;
}

export interface GenerateSiteRssOptions {
  feedType?: SiteRssFeedType;
  selfUrl?: string;
  channelTitle?: string;
  channelDescription?: string;
  channelLink?: string;
  lastBuildDate?: string;
  maxItems?: number;
}

/**
 * Strips illegal XML 1.0 control characters and escapes special XML entities.
 */
export function escapeXml(unsafe: string): string {
  if (!unsafe) return '';
  const cleaned = String(unsafe).replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return cleaned.replace(/[<>&'"]/g, (c) => {
    switch (c) {
      case '<': return '&lt;';
      case '>': return '&gt;';
      case '&': return '&amp;';
      case '\'': return '&apos;';
      case '"': return '&quot;';
      default: return c;
    }
  });
}

/**
 * Safely wraps HTML content inside a CDATA block, splitting any embedded `]]>` sequences
 * and stripping illegal XML control characters.
 */
function wrapCdata(content: string): string {
  const cleaned = (content || '').replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '');
  return `<![CDATA[${cleaned.replace(/\]\]>/g, ']]]]><![CDATA[>')}]]>`;
}

/**
 * Converts Firestore Timestamp, ISO string, or epoch number to a valid RFC 822 UTC date string.
 */
export function toRfc822Date(value: any): { rfc822: string; timestampMs: number } {
  let date: Date | null = null;

  if (value) {
    if (value instanceof Date) {
      date = value;
    } else if (typeof value === 'object' && typeof value.toDate === 'function') {
      date = value.toDate();
    } else if (typeof value === 'object' && typeof value.seconds === 'number') {
      date = new Date(value.seconds * 1000);
    } else if (typeof value === 'object' && typeof value._seconds === 'number') {
      date = new Date(value._seconds * 1000);
    } else if (typeof value === 'number' || typeof value === 'string') {
      const parsed = new Date(value);
      if (!isNaN(parsed.getTime())) {
        date = parsed;
      }
    }
  }

  if (!date || isNaN(date.getTime())) {
    date = new Date();
  }

  return {
    rfc822: date.toUTCString(),
    timestampMs: date.getTime(),
  };
}

function stripHtmlToPlainText(raw: string): string {
  if (!raw) return '';
  return raw
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<\/?[^>]+(>|$)/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#8211;/g, '–')
    .replace(/&#8212;/g, '—')
    .replace(/&#39;/g, "'")
    .replace(/&#34;/g, '"')
    .replace(/\s+/g, ' ')
    .trim();
}

function truncateAtWordBoundary(text: string, maxLength = 360): string {
  if (!text || text.length <= maxLength) return text;
  const sliced = text.slice(0, maxLength);
  const lastSpace = sliced.lastIndexOf(' ');
  const base = lastSpace > maxLength * 0.6 ? sliced.slice(0, lastSpace) : sliced;
  return `${base.trim()}…`;
}

/**
 * Cleans HTML body for RSS `<content:encoded>`: removes scripts, inline base64 data URIs
 * (which break external RSS aggregators), dangerous event handlers, and optionally prepends a cover image.
 */
function sanitizeHtmlForFeed(rawHtml: string, coverImageUrl?: string, title?: string): string {
  let html = (rawHtml || '').trim();
  html = html
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<object[\s\S]*?<\/object>/gi, '')
    .replace(/<embed[\s\S]*?>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*(?:"[\s\S]*?"|'[\s\S]*?'|[^\s>]+)/gi, '')
    .replace(/<img[^>]+src=["']data:[^"']*["'][^>]*>/gi, '')
    .trim();

  if (html && !/<(p|h[1-6]|div|ul|ol|blockquote|figure)\b/i.test(html)) {
    const paragraphs = html
      .split(/\n{2,}/)
      .map(p => p.trim())
      .filter(Boolean)
      .map(p => `<p>${escapeXml(p).replace(/\n/g, '<br />')}</p>`);
    html = paragraphs.join('\n');
  }

  if (coverImageUrl && !html.includes(coverImageUrl)) {
    const alt = escapeXml(title || 'Portalko');
    const safeImg = coverImageUrl.replace(/"/g, '%22').replace(/[\r\n<>]/g, '');
    html = `<figure><img src="${safeImg}" alt="${alt}" /></figure>\n${html}`;
  }

  return html;
}

function resolveHttpImageUrl(docData: any): string | undefined {
  const candidates: unknown[] = [
    docData?.imageUrl,
    docData?.logoUrl,
    docData?.coverImage,
    docData?.thumbnail,
    ...(Array.isArray(docData?.images) ? docData.images : []),
    ...(Array.isArray(docData?.imageUrls) ? docData.imageUrls : []),
  ];

  for (const cand of candidates) {
    if (typeof cand === 'string') {
      const trimmed = cand.trim();
      if (trimmed.startsWith('https://') || trimmed.startsWith('http://')) {
        return trimmed;
      }
    }
  }
  return undefined;
}

function guessImageMimeType(url: string): string {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  return 'image/jpeg';
}

function collectCategories(docData: any, fallbackLabel: string): { primary: string; all: string[] } {
  const primary =
    String(docData?.categoryName || docData?.category || fallbackLabel).trim() || fallbackLabel;
  const set = new Set<string>([primary]);
  if (docData?.subcategoryName || docData?.subcategory) {
    const sub = String(docData.subcategoryName || docData.subcategory).trim();
    if (sub) set.add(sub);
  }
  if (Array.isArray(docData?.tags)) {
    for (const t of docData.tags) {
      if (typeof t === 'string') {
        const clean = t.replace(/^#+/, '').trim();
        if (clean) set.add(clean);
      }
    }
  }
  return { primary, all: Array.from(set) };
}

function formatPriceLabel(rawPrice: unknown): string {
  if (rawPrice === undefined || rawPrice === null || rawPrice === '') return '';
  const str = String(rawPrice).trim();
  if (!str) return '';
  return /€|eur|po dogovoru|brezplačno/i.test(str) ? str : `${str} €`;
}

/**
 * Determines whether a Firestore `posts` document is a published blog post, news item, or deal.
 */
export function formatFirestoreDocToRssItem(
  docData: any,
  docId: string,
  feedFilter: SiteRssFeedType = 'all'
): SiteRssItem | null {
  if (!docData || !docData.title || !isLiveSitemapDoc(docData)) return null;

  const rawType = typeof docData.type === 'string' ? docData.type.toLowerCase().trim() : '';
  const catLower = String(docData.category || '').toLowerCase();
  const catNameLower = String(docData.categoryName || '').toLowerCase();

  if (rawType === 'ad' || rawType === 'event') {
    return null;
  }

  const isDeal =
    rawType === 'deal' ||
    catLower === 'deal' ||
    catLower.startsWith('deal') ||
    /ugodnost|akcij|popust|trgovin|hrana/i.test(catNameLower) ||
    Boolean(docData.discount) ||
    Boolean(docData.promoCode);

  const itemType: 'blog' | 'news' | 'deal' = isDeal
    ? 'deal'
    : rawType === 'news'
    ? 'news'
    : 'blog';

  if (feedFilter === 'blog' && itemType !== 'blog') return null;
  if (feedFilter === 'news' && itemType !== 'news') return null;
  if (feedFilter === 'deals' && itemType !== 'deal') return null;
  if (feedFilter === 'ads' || feedFilter === 'events' || feedFilter === 'directory') return null;

  const cleanPath = buildPostUrl({
    type: itemType,
    id: docId,
    title: docData.title,
    category: docData.category,
    categoryName: docData.categoryName,
    subcategory: docData.subcategory,
    subcategoryName: docData.subcategoryName,
  });

  const link = `${SITE_URL}${cleanPath}`;
  const title = stripHtmlToPlainText(String(docData.title));
  if (!title) return null;

  const rawBody = String(docData.richContent || docData.content || docData.description || docData.subtitle || '');
  const cleanSubtitle = typeof docData.subtitle === 'string' ? stripHtmlToPlainText(docData.subtitle) : '';
  const cleanBodyText = stripHtmlToPlainText(rawBody);

  const metaParts: string[] = [];
  if (itemType === 'deal') {
    if (docData.discount) metaParts.push(`Popust: ${String(docData.discount).trim()}`);
    if (docData.price) metaParts.push(`Cena: ${formatPriceLabel(docData.price)}`);
    if (docData.promoCode) metaParts.push(`Koda: ${String(docData.promoCode).trim()}`);
    if (docData.partner || docData.store) metaParts.push(`Ponudnik: ${String(docData.partner || docData.store).trim()}`);
  }

  const summaryBase = cleanSubtitle
    ? `${cleanSubtitle}${/[.!?…]$/.test(cleanSubtitle) ? '' : '.'}${cleanBodyText ? ` ${cleanBodyText}` : ''}`
    : cleanBodyText;
  const metaPrefix = metaParts.length > 0 ? `${metaParts.join(' • ')}. ` : '';
  const summary = truncateAtWordBoundary(`${metaPrefix}${summaryBase || title}`, 360);

  const imageUrl = resolveHttpImageUrl(docData);
  const metaHtml =
    metaParts.length > 0
      ? `<p><strong>${metaParts.map(p => escapeXml(p)).join(' • ')}</strong></p>\n`
      : '';
  const contentHtml = sanitizeHtmlForFeed(
    `${metaHtml}${rawBody || `<p>${escapeXml(summary)}</p>`}`,
    imageUrl,
    title
  );

  const dateSource = docData.publishedAt || docData.createdAt || docData.updatedAt;
  const { rfc822, timestampMs } = toRfc822Date(dateSource);
  const fallbackCat = itemType === 'deal' ? 'Akcije in ugodnosti' : itemType === 'news' ? 'Novice' : 'Blog';
  const cats = collectCategories(docData, fallbackCat);

  return {
    id: docId,
    title,
    link,
    guid: link,
    description: summary,
    contentHtml,
    pubDate: rfc822,
    timestampMs,
    author: String(docData.authorName || docData.partner || 'Portalko').trim() || 'Portalko',
    category: cats.primary,
    categories: cats.all,
    imageUrl,
    itemType,
  };
}

/**
 * Formats a live Firestore classified ad (`ads`) document into an RSS item.
 */
export function formatAdDocToRssItem(docData: any, docId: string): SiteRssItem | null {
  if (!docData || !docData.title || !isLiveSitemapDoc(docData)) return null;

  const title = stripHtmlToPlainText(String(docData.title));
  if (!title) return null;

  const cleanPath = buildPostUrl({
    type: 'ad',
    id: docId,
    title: docData.title,
    category: docData.category,
    categoryName: docData.categoryName,
    subcategory: docData.subcategory,
    subcategoryName: docData.subcategoryName,
  });
  const link = `${SITE_URL}${cleanPath}`;

  const metaParts: string[] = [];
  const priceLabel = formatPriceLabel(docData.price);
  if (priceLabel) metaParts.push(`Cena: ${priceLabel}`);
  if (docData.location || docData.city) metaParts.push(`Lokacija: ${String(docData.location || docData.city).trim()}`);
  if (docData.condition) metaParts.push(`Stanje: ${String(docData.condition).trim()}`);

  const rawBody = String(docData.richContent || docData.description || docData.content || '');
  const cleanBody = stripHtmlToPlainText(rawBody);
  const metaPrefix = metaParts.length > 0 ? `${metaParts.join(' • ')}. ` : '';
  const summary = truncateAtWordBoundary(`${metaPrefix}${cleanBody || title}`, 360);

  const imageUrl = resolveHttpImageUrl(docData);
  const metaHtml =
    metaParts.length > 0
      ? `<p><strong>${metaParts.map(p => escapeXml(p)).join(' • ')}</strong></p>\n`
      : '';
  const contentHtml = sanitizeHtmlForFeed(
    `${metaHtml}${rawBody || `<p>${escapeXml(summary)}</p>`}`,
    imageUrl,
    title
  );

  const dateSource = docData.publishedAt || docData.createdAt || docData.updatedAt;
  const { rfc822, timestampMs } = toRfc822Date(dateSource);
  const cats = collectCategories(docData, 'Mali oglasi');

  return {
    id: docId,
    title,
    link,
    guid: link,
    description: summary,
    contentHtml,
    pubDate: rfc822,
    timestampMs,
    author: String(docData.authorName || docData.sellerName || 'Portalko uporabnik').trim() || 'Portalko uporabnik',
    category: cats.primary,
    categories: cats.all,
    imageUrl,
    itemType: 'ad',
  };
}

/**
 * Formats a live Firestore event (`events`) document into an RSS item.
 */
export function formatEventDocToRssItem(docData: any, docId: string): SiteRssItem | null {
  if (!docData || !docData.title || !isLiveSitemapDoc(docData)) return null;

  const title = stripHtmlToPlainText(String(docData.title));
  if (!title) return null;

  const cleanPath = buildPostUrl({
    type: 'event',
    id: docId,
    title: docData.title,
    category: docData.category,
    categoryName: docData.categoryName,
    subcategory: docData.subcategory,
    subcategoryName: docData.subcategoryName,
  });
  const link = `${SITE_URL}${cleanPath}`;

  const metaParts: string[] = [];
  if (docData.eventDate) metaParts.push(`Datum: ${String(docData.eventDate).trim()}`);
  if (docData.eventTime) metaParts.push(`Ura: ${String(docData.eventTime).trim()}`);
  if (docData.location || docData.venue || docData.city) {
    metaParts.push(`Lokacija: ${String(docData.venue || docData.location || docData.city).trim()}`);
  }
  const priceLabel = formatPriceLabel(docData.price);
  if (priceLabel) metaParts.push(`Vstopnina: ${priceLabel}`);

  const rawBody = String(docData.richContent || docData.description || docData.content || '');
  const cleanBody = stripHtmlToPlainText(rawBody);
  const metaPrefix = metaParts.length > 0 ? `${metaParts.join(' • ')}. ` : '';
  const summary = truncateAtWordBoundary(`${metaPrefix}${cleanBody || title}`, 360);

  const imageUrl = resolveHttpImageUrl(docData);
  const metaHtml =
    metaParts.length > 0
      ? `<p><strong>${metaParts.map(p => escapeXml(p)).join(' • ')}</strong></p>\n`
      : '';
  const contentHtml = sanitizeHtmlForFeed(
    `${metaHtml}${rawBody || `<p>${escapeXml(summary)}</p>`}`,
    imageUrl,
    title
  );

  const dateSource = docData.publishedAt || docData.createdAt || docData.updatedAt || docData.eventDate;
  const { rfc822, timestampMs } = toRfc822Date(dateSource);
  const cats = collectCategories(docData, 'Dogodki');

  return {
    id: docId,
    title,
    link,
    guid: link,
    description: summary,
    contentHtml,
    pubDate: rfc822,
    timestampMs,
    author: String(docData.organizer || docData.authorName || 'Portalko').trim() || 'Portalko',
    category: cats.primary,
    categories: cats.all,
    imageUrl,
    itemType: 'event',
  };
}

/**
 * Formats a live Firestore directory listing (`directory_entries`) into an RSS item.
 */
export function formatDirectoryDocToRssItem(docData: any, docId: string): SiteRssItem | null {
  if (!docData || !isLiveSitemapDoc(docData)) return null;
  if (docData.isSuggestion === true && docData.status !== 'published') return null;

  const title = stripHtmlToPlainText(String(docData.name || docData.title || '').trim());
  if (!title) return null;

  const slug = slugify(docData.slug || title) || docId;
  const link = `${SITE_URL}/imenik/${slug}`;

  const metaParts: string[] = [];
  if (docData.location || docData.city) metaParts.push(`Kraj: ${String(docData.location || docData.city).trim()}`);
  if (docData.address) metaParts.push(`Naslov: ${String(docData.address).trim()}`);
  if (docData.domain || docData.url) metaParts.push(`Splet: ${String(docData.domain || docData.url).trim()}`);

  const rawBody = String(docData.richContent || docData.description || '');
  const cleanBody = stripHtmlToPlainText(rawBody);
  const metaPrefix = metaParts.length > 0 ? `${metaParts.join(' • ')}. ` : '';
  const summary = truncateAtWordBoundary(`${metaPrefix}${cleanBody || title}`, 360);

  const imageUrl = resolveHttpImageUrl(docData);
  const metaHtml =
    metaParts.length > 0
      ? `<p><strong>${metaParts.map(p => escapeXml(p)).join(' • ')}</strong></p>\n`
      : '';
  const contentHtml = sanitizeHtmlForFeed(
    `${metaHtml}${rawBody || `<p>${escapeXml(summary)}</p>`}`,
    imageUrl,
    title
  );

  const dateSource = docData.updatedAt || docData.createdAt || docData.publishedAt;
  const { rfc822, timestampMs } = toRfc822Date(dateSource);
  const cats = collectCategories(docData, 'Imenik');

  return {
    id: docId,
    title,
    link,
    guid: link,
    description: summary,
    contentHtml,
    pubDate: rfc822,
    timestampMs,
    author: String(docData.authorName || title || 'Portalko Imenik').trim() || 'Portalko Imenik',
    category: cats.primary,
    categories: cats.all,
    imageUrl,
    itemType: 'directory',
  };
}

/**
 * Generates a full W3C-compliant RSS 2.0 XML document from normalized RSS items.
 */
export function generateSiteRssXml(
  rawItems: SiteRssItem[],
  options: GenerateSiteRssOptions = {}
): string {
  const {
    feedType = 'all',
    maxItems = 60,
  } = options;

  const def = PORTAL_RSS_FEED_MAP[feedType] || PORTAL_RSS_FEED_MAP.all;
  const selfUrl = options.selfUrl || `${SITE_URL}${def.path}`;
  const channelTitle = options.channelTitle || def.title;
  const channelDescription = options.channelDescription || def.description;
  const channelLink = options.channelLink || def.channelLink;

  // Sort newest-first and deduplicate by link/guid
  const seenGuids = new Set<string>();
  const sortedItems = [...rawItems]
    .sort((a, b) => b.timestampMs - a.timestampMs)
    .filter((item) => {
      if (seenGuids.has(item.guid)) return false;
      seenGuids.add(item.guid);
      return true;
    })
    .slice(0, maxItems);

  const newestTimestamp = sortedItems.length > 0 ? sortedItems[0].timestampMs : Date.now();
  const buildDate = options.lastBuildDate || new Date(newestTimestamp).toUTCString();

  const itemsXml = sortedItems
    .map((item) => {
      const catTags = (item.categories && item.categories.length > 0 ? item.categories : [item.category])
        .map((cat) => `      <category>${escapeXml(cat)}</category>`)
        .join('\n');

      const mediaBlock = item.imageUrl
        ? `\n      <enclosure url="${escapeXml(item.imageUrl)}" length="0" type="${guessImageMimeType(item.imageUrl)}" />\n      <media:content url="${escapeXml(item.imageUrl)}" medium="image" />\n      <media:thumbnail url="${escapeXml(item.imageUrl)}" />`
        : '';

      const contentBlock = item.contentHtml
        ? `\n      <content:encoded>${wrapCdata(item.contentHtml)}</content:encoded>`
        : '';

      return `    <item>
      <title>${escapeXml(item.title)}</title>
      <link>${escapeXml(item.link)}</link>
      <guid isPermaLink="true">${escapeXml(item.guid)}</guid>
      <pubDate>${escapeXml(item.pubDate)}</pubDate>
      <dc:creator>${escapeXml(item.author)}</dc:creator>
${catTags}
      <description>${escapeXml(item.description)}</description>${contentBlock}${mediaBlock}
    </item>`;
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0"
     xmlns:atom="http://www.w3.org/2005/Atom"
     xmlns:content="http://purl.org/rss/1.0/modules/content/"
     xmlns:dc="http://purl.org/dc/elements/1.1/"
     xmlns:media="http://search.yahoo.com/mrss/">
  <channel>
    <title>${escapeXml(channelTitle)}</title>
    <link>${escapeXml(channelLink)}</link>
    <description>${escapeXml(channelDescription)}</description>
    <language>sl-SI</language>
    <copyright>Copyright ${new Date().getFullYear()} Portalko.net</copyright>
    <ttl>15</ttl>
    <generator>Portalko Dynamic RSS Engine</generator>
    <lastBuildDate>${escapeXml(buildDate)}</lastBuildDate>
    <pubDate>${escapeXml(buildDate)}</pubDate>
    <atom:link href="${escapeXml(selfUrl)}" rel="self" type="application/rss+xml" />
    <image>
      <url>${escapeXml(`${SITE_URL}/favicon.png`)}</url>
      <title>${escapeXml(channelTitle)}</title>
      <link>${escapeXml(channelLink)}</link>
    </image>
${itemsXml}
  </channel>
</rss>`;
}
