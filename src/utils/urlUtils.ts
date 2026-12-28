import { ViewMode, PostDetailTarget, PostDetailType, AuthorProfileTarget } from '../types';

/**
 * Transliterates and converts any string into a clean, URL-friendly SEO slug.
 * Handles Slovenian characters (č, š, ž, ć, đ) and cleans punctuation/symbols.
 */
export function slugify(text?: string | null): string {
  if (!text) return '';
  let str = text.toString();
  try {
    str = decodeURIComponent(str);
  } catch {}
  return str
    .toLowerCase()
    .trim()
    // Transliterate Slovenian & Central European characters
    .replace(/č/g, 'c')
    .replace(/ć/g, 'c')
    .replace(/đ/g, 'd')
    .replace(/š/g, 's')
    .replace(/ž/g, 'z')
    .replace(/ä/g, 'a')
    .replace(/ö/g, 'o')
    .replace(/ü/g, 'u')
    .replace(/ß/g, 'ss')
    // Replace dots with hyphens (e.g. portalko.net -> portalko-net)
    .replace(/\./g, '-')
    // Remove non-alphanumeric chars (keep spaces and hyphens)
    .replace(/[^\w\s-]/g, '')
    // Replace whitespace or underscores with single hyphen
    .replace(/[\s_]+/g, '-')
    // Replace multiple consecutive hyphens with a single one
    .replace(/-+/g, '-')
    // Strip hyphens from beginning and end
    .replace(/^-+|-+$/g, '');
}

/**
 * Map of sections to their primary Slovenian URL slugs
 */
export const SECTION_TO_SLUG: Record<string, string> = {
  main: 'domov',
  news: 'novice',
  ads: 'mali-oglasi',
  ad: 'mali-oglasi',
  events: 'dogodki',
  event: 'dogodki',
  deals: 'akcije',
  deal: 'akcije',
  blog: 'blog',
  post: 'blog',
  weather: 'vreme',
  'rss-feeds': 'rss-viri',
  saved: 'shranjeno',
  directory: 'imenik',
  tag: 'oznaka',
  admin: 'admin',
  profile: 'profil',
};

/**
 * Mapping of ViewMode / section to URL hash or slug
 */
export const VIEW_HASH_MAP: Record<string, string> = {
  ...SECTION_TO_SLUG,
  'post-detail': '',
};

/**
 * Map of URL slugs to their ViewMode
 */
export const SLUG_TO_VIEW: Record<string, ViewMode> = {
  '': 'main',
  domov: 'main',
  novice: 'news',
  news: 'news',
  'mali-oglasi': 'ads',
  oglasi: 'ads',
  ads: 'ads',
  dogodki: 'events',
  prireditve: 'events',
  events: 'events',
  akcije: 'deals',
  akcija: 'deals',
  ugodnosti: 'deals',
  popusti: 'deals',
  kuponi: 'deals',
  deals: 'deals',
  blog: 'blog',
  clanki: 'blog',
  vreme: 'weather',
  weather: 'weather',
  'rss-viri': 'rss-feeds',
  'rss-feeds': 'rss-feeds',
  shranjeno: 'saved',
  zaznamki: 'saved',
  saved: 'saved',
  imenik: 'directory',
  directory: 'directory',
  oznaka: 'tag',
  oznake: 'tag',
  tag: 'tag',
  tags: 'tag',
  admin: 'admin',
  'nadzorna-plosca': 'admin',
  profil: 'profile',
  profile: 'profile',
};

/**
 * Converts post type to standard URL section slug
 */
export function getSectionFromType(type?: PostDetailType | string): string {
  if (type === 'ad') return 'mali-oglasi';
  if (type === 'event') return 'dogodki';
  if (type === 'deal') return 'akcije';
  return 'blog';
}

/**
 * Resolves post type from section or category slug
 */
export function getTypeFromSection(sectionSlug: string): PostDetailType {
  const clean = sectionSlug.toLowerCase().trim();
  if (clean === 'mali-oglasi' || clean === 'oglasi' || clean === 'ads' || clean === 'ad') return 'ad';
  if (clean === 'dogodki' || clean === 'prireditve' || clean === 'events' || clean === 'event') return 'event';
  if (clean === 'akcije' || clean === 'akcija' || clean === 'ugodnosti' || clean === 'popusti' || clean === 'kuponi' || clean === 'deals' || clean === 'deal') return 'deal';
  return 'blog';
}

export interface BuildPostUrlOptions {
  type?: PostDetailType;
  id?: string;
  title?: string;
  category?: string;
  categoryName?: string;
  subcategory?: string;
  subcategoryName?: string;
}

/**
 * Builds clean, SEO-optimized URL structure: /category/subcategory/title
 * Example: /mali-oglasi/avto-moto/audi-a4-avant-2-0-tdi
 * Example: /blog/turizem-izleti/potep-po-dolini-soce
 * Example: /dogodki/glasba-koncerti/koncert-big-foot-mama
 * Example: /ugodnosti/sport-prosti-cas/hervis-30-popust
 */
export function buildPostUrl(options: BuildPostUrlOptions): string {
  const type = options.type === 'post' ? 'blog' : (options.type || 'blog');
  const sectionSlug = getSectionFromType(type);

  // Determine subcategory slug:
  // Priority: explicit subcategoryName/subcategory -> categoryName/category -> fallback 'splosno'
  let subcatRaw = options.subcategoryName || options.subcategory;
  if (!subcatRaw || subcatRaw.trim() === '') {
    subcatRaw = options.categoryName || options.category;
  }
  
  // Strip section prefixes (e.g. deals-trgovine-hrana -> trgovine-hrana)
  const cleanedRaw = (subcatRaw || '').replace(/^(deals|ads|events|blog)-/, '');
  let subcategorySlug = slugify(cleanedRaw || '');
  if (!subcategorySlug || subcategorySlug === sectionSlug || subcategorySlug === type) {
    if (options.categoryName || options.category) {
      const catClean = (options.categoryName || options.category || '').replace(/^(deals|ads|events|blog)-/, '');
      subcategorySlug = slugify(catClean);
    }
  }
  if (!subcategorySlug || subcategorySlug === sectionSlug || subcategorySlug === type) {
    // If the subcategory is identical to section name, use meaningful default based on type
    subcategorySlug = type === 'ad' ? 'razno' :
                      type === 'event' ? 'splosno' :
                      type === 'deal' ? 'akcije' : 'zgodbe';
  }

  // Title slug
  const titleText = options.title || options.id || 'objava';
  let titleSlug = slugify(titleText);
  if (!titleSlug) titleSlug = 'objava';

  return `/${sectionSlug}/${subcategorySlug}/${titleSlug}`;
}

/**
 * Checks if the current pathname is already a valid URL representation of the post.
 * If the current path already matches the post's section and title slug, and its category segment
 * matches the post's category or subcategory, we should NOT rewrite/replace the URL.
 * Example: /akcije/trgovine-hrana/subway-italian-bmt is already valid for Subway deal
 * (whose category is Trgovine & Hrana and subcategory is restavracije-dostava).
 */
export function isCurrentPathValidForPost(
  pathname: string,
  item: {
    id?: string;
    title?: string;
    category?: string;
    categoryName?: string;
    subcategory?: string;
    subcategoryName?: string;
  } | null | undefined,
  type: PostDetailType | string
): boolean {
  if (!pathname || pathname === '/' || !item || !item.title) return false;
  const segments = pathname.replace(/^\/+|\/+$/g, '').split('/').map(s => decodeURIComponent(s).toLowerCase().trim());
  if (segments.length < 2) return false;

  const currentSection = segments[0];
  const expectedSection = getSectionFromType(type);
  if (currentSection !== expectedSection) return false;

  const currentTitleSlug = segments[segments.length - 1];
  const expectedTitleSlug = slugify(item.title);
  const cleanId = String(item.id || '').toLowerCase().replace(/^(event|ad|deal|blog|post)-/, '');
  if (currentTitleSlug !== expectedTitleSlug && currentTitleSlug !== String(item.id).toLowerCase() && currentTitleSlug !== cleanId) {
    return false;
  }

  // If 3 or more segments (e.g. /akcije/trgovine-hrana/subway-italian-bmt)
  if (segments.length >= 3) {
    const currentSubcat = segments[1];
    const rawCategory = (item.categoryName || item.category || '').toLowerCase();
    const rawSubcategory = (item.subcategoryName || item.subcategory || '').toLowerCase();
    const cleanCategorySlug = slugify(rawCategory.replace(/^(deals|ads|events|blog)-/, ''));
    const cleanSubcategorySlug = slugify(rawSubcategory.replace(/^(deals|ads|events|blog)-/, ''));

    const validSubcats = [
      slugify(item.subcategoryName),
      slugify(item.subcategory),
      cleanSubcategorySlug,
      slugify(item.categoryName),
      slugify(item.category),
      cleanCategorySlug,
      expectedSection,
    ].filter(Boolean);

    return validSubcats.includes(currentSubcat);
  }

  return true;
}

/**
 * Builds a clean category listing URL: /category/subcategory or /category
 */
export function buildCategoryUrl(section: string, subcategory?: string): string {
  const secSlug = slugify(section);
  if (!subcategory) return `/${secSlug}`;
  return `/${secSlug}/${slugify(subcategory)}`;
}

/**
 * Builds a clean tag feed URL: /oznaka/<tag-slug>
 */
export function buildTagUrl(tag: string): string {
  const clean = (tag || '').replace(/^#+/, '').trim();
  if (!clean) return '/oznaka';
  const slug = slugify(clean);
  return `/oznaka/${slug || encodeURIComponent(clean.toLowerCase())}`;
}

/**
 * Builds a clean weather page URL: /vreme or /vreme/<city-slug>
 */
export function buildWeatherUrl(citySlugOrName?: string): string {
  const clean = (citySlugOrName || '').trim();
  if (!clean) return '/vreme';
  const slug = slugify(clean);
  return slug ? `/vreme/${slug}` : '/vreme';
}

/**
 * Builds a clean news source page URL: /novice or /novice/<source-slug>
 */
export function buildNewsUrl(sourceSlugOrName?: string): string {
  const clean = (sourceSlugOrName || '').trim();
  if (!clean || clean.toLowerCase() === 'all') return '/novice';
  const slug = slugify(clean);
  return slug ? `/novice/${slug}` : '/novice';
}

export interface ParsedRouteResult {
  view: ViewMode;
  target?: PostDetailTarget;
  author?: AuthorProfileTarget;
  tag?: string;
  directorySlug?: string;
  weatherCitySlug?: string;
  newsSourceSlug?: string;
  categorySlug?: string;
  subcategorySlug?: string;
  titleSlug?: string;
  isPostDetail: boolean;
  isAmp?: boolean;
}

/**
 * Parses current window.location.pathname and hash to determine view and post target.
 * Supports:
 * - AMP routes: /amp/novice/..., /amp/blog/..., or ?amp=1
 * - 3-level clean paths: /category/subcategory/title
 * - 2-level clean paths: /category/title or /section/subcategory
 * - 1-level paths: /mali-oglasi, /dogodki, /ugodnosti, /blog, /novice, /profil, /admin
 * - Author profiles: /avtor/:authorName or /profil/:authorName
 * - Legacy hash compatibility: #blog-123, #ad-123, #deal-123, #event-123, #profil, #author-...
 */
export function parseUrlPath(pathname: string, hash: string = '', search: string = ''): ParsedRouteResult {
  // Check if AMP mode was requested
  const isAmpSearch = typeof window !== 'undefined' && (
    (search || window.location.search).includes('amp=1') || 
    (search || window.location.search).includes('amp=true')
  );
  let isAmpRoute = isAmpSearch;
  let effectivePathname = pathname || '/';

  if (effectivePathname.startsWith('/amp/') || effectivePathname === '/amp') {
    isAmpRoute = true;
    effectivePathname = effectivePathname.replace(/^\/amp/, '') || '/';
  }

  // 1. First check if there is an explicit legacy hash that takes precedence
  const rawHash = (hash || '').replace(/^#\/?/, '').trim();
  if (rawHash) {
    const lowerHash = rawHash.toLowerCase();

    // Profile hash
    if (lowerHash === 'profil' || lowerHash === 'profile') {
      return { view: 'profile', isPostDetail: false, isAmp: isAmpRoute };
    }
    const authorHashMatch = rawHash.match(/^author-(.+)$/i);
    if (authorHashMatch) {
      const decodedName = decodeURIComponent(authorHashMatch[1]).replace(/_/g, ' ');
      return { 
        view: 'profile', 
        author: { name: decodedName }, 
        isPostDetail: false,
        isAmp: isAmpRoute,
      };
    }

    // Direct post hash e.g. #deal-123, #event-123, #ad-123, #post-123, #blog-123
    const postHashMatch = rawHash.match(/^(deal|event|ad|post|blog)-(.+)$/i);
    if (postHashMatch) {
      let type = postHashMatch[1].toLowerCase() as PostDetailType;
      if (type === 'post') type = 'blog';
      const rawId = postHashMatch[2].split('?')[0].split('&')[0].replace(/\/+$/, '');
      const id = decodeURIComponent(rawId).trim();
      return {
        view: 'post-detail',
        isPostDetail: true,
        target: { type, id },
        isAmp: isAmpRoute,
      };
    }

    // Tag feed hash e.g. #oznaka-izleti or #tag-izleti
    const tagHashMatch = rawHash.match(/^(oznaka|oznake|tag|tags)-(.+)$/i);
    if (tagHashMatch) {
      const decodedTag = decodeURIComponent(tagHashMatch[2]).trim();
      return {
        view: 'tag',
        tag: decodedTag,
        isPostDetail: false,
        isAmp: isAmpRoute,
      };
    }

    // Standard view hash
    if (SLUG_TO_VIEW[lowerHash]) {
      return { view: SLUG_TO_VIEW[lowerHash], isPostDetail: false, isAmp: isAmpRoute };
    }
  }

  // 1b. Query param deep-link for Imenik directory entry (?imenik=slug)
  const effectiveSearchStr = search || (typeof window !== 'undefined' ? window.location.search : '');
  if (effectiveSearchStr) {
    try {
      const sp = new URLSearchParams(effectiveSearchStr);
      const imenikSlug = sp.get('imenik')?.trim();
      if (imenikSlug) {
        return {
          view: 'directory',
          directorySlug: imenikSlug,
          isPostDetail: false,
          isAmp: isAmpRoute,
        };
      }
    } catch {
      // ignore invalid search string
    }
  }

  // 2. Parse clean URL pathname: /category/subcategory/title
  // Remove leading/trailing slashes and split by '/'
  const cleanPath = effectivePathname.replace(/^\/+|\/+$/g, '').trim();
  if (!cleanPath) {
    return { view: 'main', isPostDetail: false, isAmp: isAmpRoute };
  }

  // Never treat RSS/XML feed endpoints as post-detail or directory routes
  const cleanLower = cleanPath.toLowerCase();
  if (
    /(^|\/)(rss|feed)(\.xml)?$/i.test(cleanLower) ||
    cleanLower.endsWith('/rss.xml') ||
    cleanLower.endsWith('/feed.xml')
  ) {
    return { view: 'rss-feeds', isPostDetail: false, isAmp: false };
  }

  const segments = cleanPath.split('/').map(s => decodeURIComponent(s).trim());

  // Check 1-segment routes
  if (segments.length === 1) {
    const seg0 = segments[0].toLowerCase();
    if (['potrdi-racun', 'potrditev-racuna', 'verify-email', 'confirm-email'].includes(seg0)) {
      return { view: 'main', isPostDetail: false };
    }
    if (SLUG_TO_VIEW[seg0]) {
      return { view: SLUG_TO_VIEW[seg0], isPostDetail: false };
    }
  }

  // Check Tag Feed routes: /oznaka/:tagSlug, /oznake/:tagSlug, /tag/:tagSlug, /tags/:tagSlug
  if (segments.length === 2 && ['oznaka', 'oznake', 'tag', 'tags'].includes(segments[0].toLowerCase())) {
    const tagPart = segments[1].trim();
    return {
      view: 'tag',
      tag: tagPart,
      isPostDetail: false,
      isAmp: isAmpRoute,
    };
  }

  // Check Weather town sub-page routes: /vreme/:citySlug or /weather/:citySlug
  if (segments.length === 2 && ['vreme', 'weather'].includes(segments[0].toLowerCase())) {
    const citySlug = slugify(segments[1].trim());
    return {
      view: 'weather',
      weatherCitySlug: citySlug || undefined,
      isPostDetail: false,
      isAmp: isAmpRoute,
    };
  }

  // Check RSS news source sub-page routes: /novice/:sourceSlug or /news/:sourceSlug
  if (segments.length === 2 && ['novice', 'news'].includes(segments[0].toLowerCase())) {
    const sourceSlug = slugify(segments[1].trim());
    return {
      view: 'news',
      newsSourceSlug: sourceSlug || undefined,
      isPostDetail: false,
      isAmp: isAmpRoute,
    };
  }

  // Check Author / Profile routes: /avtor/:name or /profil/:name
  if (segments.length === 2 && (segments[0] === 'avtor' || segments[0] === 'profil' || segments[0] === 'profile')) {
    const seg1Lower = segments[1].toLowerCase().trim();
    if (seg1Lower === 'profil' || seg1Lower === 'profile') {
      return {
        view: 'profile',
        isPostDetail: false,
      };
    }
    const authorName = segments[1].replace(/[-_]/g, ' ');
    return {
      view: 'profile',
      author: { name: authorName },
      isPostDetail: false,
    };
  }

  // Multi-level post detail routes: /section/category/subcategory/title or /section/subcategory/title
  if (segments.length >= 3) {
    const sectionPart = segments[0].toLowerCase();
    const type = getTypeFromSection(sectionPart);

    // The last segment is ALWAYS the post title or ID
    const titlePart = segments[segments.length - 1];

    let categoryPart = sectionPart;
    let subcategoryPart = '';

    if (segments.length >= 4) {
      categoryPart = segments[1].toLowerCase();
      subcategoryPart = segments[2].toLowerCase();
    } else {
      // 3 segments: /section/subcategory/title or /section/category/title
      subcategoryPart = segments[1].toLowerCase();
    }

    return {
      view: 'post-detail',
      isPostDetail: true,
      categorySlug: categoryPart,
      subcategorySlug: subcategoryPart || undefined,
      titleSlug: titlePart,
      isAmp: isAmpRoute,
      target: {
        type,
        id: titlePart, // initial search term (can match id or title slug)
        titleSlug: titlePart,
        categorySlug: categoryPart,
        subcategorySlug: subcategoryPart || undefined,
      }
    };
  }

  // 2-level route: could be /section/subcategory (listing) OR /section/title (single post)
  if (segments.length === 2) {
    const seg0 = segments[0].toLowerCase();
    const seg1 = segments[1];

    if (['potrdi-racun', 'potrditev-racuna', 'verify-email', 'confirm-email'].includes(seg0)) {
      return { view: 'main', isPostDetail: false, isAmp: isAmpRoute };
    }

    if (seg0 === 'imenik' || seg0 === 'directory') {
      return {
        view: 'directory',
        directorySlug: seg1,
        isPostDetail: false,
        isAmp: isAmpRoute,
      };
    }

    if (SLUG_TO_VIEW[seg0]) {
      const type = getTypeFromSection(seg0);
      // Treat as post detail or category filter
      return {
        view: 'post-detail',
        isPostDetail: true,
        categorySlug: seg0,
        titleSlug: seg1,
        isAmp: isAmpRoute,
        target: {
          type,
          id: seg1,
          titleSlug: seg1,
          categorySlug: seg0,
        }
      };
    }
  }

  // Default fallback to main
  return { view: 'main', isPostDetail: false, isAmp: isAmpRoute };
}

/**
 * Dispatches a popstate event to notify components of URL change
 */
export function navigateApp(url: string, replace: boolean = false) {
  if (typeof window === 'undefined') return;
  if (replace) {
    window.history.replaceState(null, '', url);
  } else {
    window.history.pushState(null, '', url);
  }
  // Dispatch a popstate event so standard listeners update immediately
  window.dispatchEvent(new PopStateEvent('popstate'));
}
