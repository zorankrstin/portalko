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
