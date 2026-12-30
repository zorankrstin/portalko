import { PostEntryType } from '../types';
import { isIframeOrHtmlVertical } from './embedUtils';

/**
 * Checks whether raw text looks like a supported social media URL or HTML embed snippet.
 */
export function isSocialEmbedInput(raw: string): boolean {
  const input = (raw || '').trim();
  if (!input) return false;
  const lower = input.toLowerCase();

  if (lower.includes('<iframe') || lower.includes('<blockquote')) {
    return true;
  }

  return (
    /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/|live\/)|youtu\.be\/)[a-zA-Z0-9_-]{11}/i.test(input) ||
    /(?:twitter\.com|x\.com)\/[^/\s]+\/status\/[0-9]+/i.test(input) ||
    /instagram\.com\/(?:[a-zA-Z0-9._]+\/)?(?:p|reel|reels|tv)\/[a-zA-Z0-9_-]+/i.test(input) ||
    /(?:tiktok\.com\/@[^/?#\s]+\/(?:video|photo)\/[0-9]+|(?:vm|vt)\.tiktok\.com\/[a-zA-Z0-9]+)/i.test(input) ||
    /(?:facebook\.com\/[^\s]+|fb\.watch\/[^\s]+)/i.test(input)
  );
}

/**
 * Checks whether raw text is a standalone HTTP(S) or www. URL.
 */
export function isStandaloneUrlInput(raw: string): boolean {
  const input = (raw || '').trim();
  if (!input || /\s/.test(input)) return false;
  return /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(input) || /^www\.[^\s/$.?#].[^\s]*$/i.test(input);
}

/**
 * Automatically detects the ideal posting mode ('original' | 'url' | 'embed') from pasted input.
 */
export function detectPostEntryType(raw: string): PostEntryType {
  const input = (raw || '').trim();
  if (!input) return 'original';
  if (isSocialEmbedInput(input)) return 'embed';
  if (isStandaloneUrlInput(input)) return 'url';
  return 'original';
}

/**
 * Infers the entry mode for existing/legacy Firestore posts that may not have `postEntryType` stored yet.
 */
export function inferPostEntryType(item: {
  postEntryType?: PostEntryType | string;
  embedCode?: string;
  isExternalEmbed?: boolean;
  externalUrl?: string;
  dealLink?: string;
  sourceDomain?: string;
  sourceName?: string;
}): PostEntryType {
  if (item?.postEntryType === 'original' || item?.postEntryType === 'url' || item?.postEntryType === 'embed') {
    return item.postEntryType;
  }

  const embedCode = (item?.embedCode || '').trim();
  if (embedCode && isSocialEmbedInput(embedCode)) {
    return 'embed';
  }

  const extUrl = (item?.externalUrl || '').trim();
  if (item?.isExternalEmbed && extUrl) {
    return 'url';
  }
  if (extUrl && (item?.sourceDomain || item?.sourceName)) {
    return 'url';
  }
  if (embedCode && isStandaloneUrlInput(embedCode)) {
    return 'url';
  }

  return 'original';
}

/**
 * Detects whether a social embed string is likely vertical (9:16 portrait).
 */
export function detectEmbedOrientation(raw: string): 'vertical' | 'horizontal' {
  return isIframeOrHtmlVertical(raw || '') ? 'vertical' : 'horizontal';
}

/**
 * Normalizes and validates an external URL, allowing only http: and https: protocols.
 */
export function sanitizeExternalHttpUrl(raw?: string | null): string | null {
  const input = (raw || '').trim();
  if (!input || /\s/.test(input)) return null;
  const candidate = /^www\./i.test(input) ? `https://${input}` : input;
  try {
    const parsed = new URL(candidate);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    return parsed.href;
  } catch {
    return null;
  }
}

/**
 * Extracts the original human-facing source URL from a social embed URL or HTML snippet.
 */
export function extractUrlFromEmbedSnippet(embedCode?: string | null): string | null {
  const raw = (embedCode || '').trim();
  if (!raw) return null;

  const direct = sanitizeExternalHttpUrl(raw);
  if (direct) {
    const ytMatch = direct.match(/youtube(?:-nocookie)?\.com\/embed\/([a-zA-Z0-9_-]{11})/i);
    if (ytMatch) return `https://www.youtube.com/watch?v=${ytMatch[1]}`;
    return direct;
  }

  // Instagram blockquote permalink
  const igPermalink = raw.match(/data-instgrm-permalink=["']([^"']+)["']/i)?.[1];
  if (igPermalink) {
    const clean = sanitizeExternalHttpUrl(igPermalink.replace(/&amp;/g, '&'));
    if (clean) return clean;
  }

  // TikTok blockquote cite
  const citeAttr = raw.match(/cite=["']([^"']+)["']/i)?.[1];
  if (citeAttr) {
    const clean = sanitizeExternalHttpUrl(citeAttr.replace(/&amp;/g, '&'));
    if (clean) return clean;
  }

  // iframe src (unwrap plugin/embed URLs to the original source URL where possible)
  const iframeSrc = raw.match(/<iframe[^>]+src=["']([^"']+)["']/i)?.[1];
  if (iframeSrc) {
    const decodedSrc = iframeSrc.replace(/&amp;/g, '&');
    const ytMatch = decodedSrc.match(/youtube(?:-nocookie)?\.com\/embed\/([a-zA-Z0-9_-]{11})/i);
    if (ytMatch) return `https://www.youtube.com/watch?v=${ytMatch[1]}`;

    const fbHref = decodedSrc.match(/facebook\.com\/plugins\/[^?]+\?(?:.*&)?href=([^&]+)/i)?.[1];
    if (fbHref) {
      try {
        const cleanFb = sanitizeExternalHttpUrl(decodeURIComponent(fbHref));
        if (cleanFb) return cleanFb;
      } catch {
        // fall through
      }
    }

    const igEmbed = decodedSrc.match(/^(https?:\/\/(?:www\.)?instagram\.com\/(?:p|reel|tv)\/[^/?#]+)\/embed/i)?.[1];
    if (igEmbed) return igEmbed;

    const tiktokEmbed = decodedSrc.match(/tiktok\.com\/embed\/v2\/([0-9]+)/i)?.[1];
    if (tiktokEmbed) return `https://www.tiktok.com/video/${tiktokEmbed}`;

    const cleanSrc = sanitizeExternalHttpUrl(decodedSrc);
    if (cleanSrc) return cleanSrc;
  }

  // Anchor href inside blockquote (e.g., X/Twitter or Facebook status link)
  const hrefMatches = Array.from(raw.matchAll(/<a[^>]+href=["']([^"']+)["']/gi));
  for (let i = hrefMatches.length - 1; i >= 0; i -= 1) {
    const href = hrefMatches[i][1].replace(/&amp;/g, '&');
    const clean = sanitizeExternalHttpUrl(href);
    if (clean && !/widgets\.js|embed\.js/i.test(clean)) {
      return clean;
    }
  }

  return null;
}

/**
 * Returns the original external source URL for non-original posts ('url' or 'embed').
 * Returns null for 'original' posts so they open normally inside the portal.
 */
export function getExternalSourceUrl(item: {
  postEntryType?: PostEntryType | string;
  embedCode?: string;
  isExternalEmbed?: boolean;
  externalUrl?: string;
  dealLink?: string;
  link?: string;
  sourceDomain?: string;
  sourceName?: string;
}): string | null {
  const mode = inferPostEntryType(item);
  if (mode === 'original') return null;

  if (mode === 'url') {
    return (
      sanitizeExternalHttpUrl(item.externalUrl) ||
      (isStandaloneUrlInput(item.embedCode || '') ? sanitizeExternalHttpUrl(item.embedCode) : null) ||
      sanitizeExternalHttpUrl(item.dealLink) ||
      sanitizeExternalHttpUrl(item.link)
    );
  }

  // mode === 'embed'
  return (
    sanitizeExternalHttpUrl(item.externalUrl) ||
    extractUrlFromEmbedSnippet(item.embedCode) ||
    sanitizeExternalHttpUrl(item.dealLink) ||
    sanitizeExternalHttpUrl(item.link)
  );
}

export interface PostEntryTypeMeta {
  id: PostEntryType;
  label: string;
  shortLabel: string;
  description: string;
  placeholder: string;
}

export const POST_ENTRY_TYPES: PostEntryTypeMeta[] = [
  {
    id: 'original',
    label: 'Originalna objava',
    shortLabel: 'Original',
    description: 'Napišite svojo objavo in po želji dodajte slike.',
    placeholder: 'Kaj želite deliti s skupnostjo?',
  },
  {
    id: 'url',
    label: 'Deli povezavo (URL)',
    shortLabel: 'Povezava',
    description: 'Prilepite povezavo za samodejni predogled.',
    placeholder: 'https://primer.si/clanek-ali-oglas',
  },
  {
    id: 'embed',
    label: 'Vdelaj (Social)',
    shortLabel: 'Embed',
    description: 'YouTube, X, Instagram, TikTok, Facebook ali iframe.',
    placeholder: 'Prilepite povezavo (YouTube, X, IG, TikTok, FB) ali iframe kodo…',
  },
];

export function getPostEntryTypeMeta(mode: PostEntryType): PostEntryTypeMeta {
  return POST_ENTRY_TYPES.find((m) => m.id === mode) || POST_ENTRY_TYPES[0];
}
