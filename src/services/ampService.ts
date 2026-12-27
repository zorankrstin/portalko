/**
 * Accelerated Mobile Pages (AMP) Service for Portalko
 * Generates compliant AMP HTML markup, Schema.org NewsArticle & BlogPosting metadata,
 * AMP boilerplate styling, and manages canonical <-> AMP discovery links.
 */

import { slugify, buildPostUrl } from '../utils/urlUtils';

export interface AmpArticleData {
  id: string;
  type: 'news' | 'blog' | 'post';
  title: string;
  subtitle?: string;
  content: string;
  description?: string;
  authorName?: string;
  authorRole?: string;
  authorAvatar?: string;
  category?: string;
  categoryName?: string;
  subcategory?: string;
  subcategoryName?: string;
  image?: string;
  imageUrl?: string;
  publishedAt?: string;
  updatedAt?: string;
  location?: string;
  region?: string;
  tags?: string[];
  canonicalUrl?: string;
  collectionName?: 'posts' | 'ads' | 'events' | 'directory';
}

/**
 * Checks if the current page was requested in AMP mode (?amp=1 or /amp/ path).
 */
export function isAmpRequested(pathname?: string, search?: string): boolean {
  const hasArgs = pathname !== undefined || search !== undefined;
  if (!hasArgs && typeof window === 'undefined') return false;
  const currentPath = pathname ?? (typeof window !== 'undefined' ? window.location.pathname : '/');
  const currentSearch = search ?? (typeof window !== 'undefined' ? window.location.search : '');

  if (currentPath.startsWith('/amp/') || currentPath === '/amp') {
    return true;
  }

  const params = new URLSearchParams(currentSearch);
  const ampVal = (params.get('amp') || '').toLowerCase();
  return ampVal === '1' || ampVal === 'true';
}

/**
 * Computes reading time in minutes based on Slovenian reading speed (~200 words/min).
 */
export function estimateReadingTime(text: string): number {
  if (!text) return 1;
  const words = text.trim().split(/\s+/).length;
  const minutes = Math.ceil(words / 200);
  return Math.max(1, minutes);
}

/**
 * Strips any ?amp=1 / &amp=1 / /amp prefix so canonical URLs never point to AMP variants.
 */
export function stripAmpFromUrl(rawUrl: string): string {
  if (!rawUrl) return rawUrl;
  try {
    const hasProtocol = /^https?:\/\//i.test(rawUrl);
    const u = new URL(rawUrl, 'https://portalko.net');
    if (u.pathname.startsWith('/amp/')) {
      u.pathname = u.pathname.replace(/^\/amp/, '') || '/';
    } else if (u.pathname === '/amp') {
      u.pathname = '/';
    }
    u.searchParams.delete('amp');
    u.hash = '';
    if (hasProtocol) {
      return u.pathname === '/' ? `${u.origin}/` : (u.toString().replace(/\/$/, '') || u.toString());
    }
    const qs = u.searchParams.toString();
    return `${u.pathname}${qs ? `?${qs}` : ''}`;
  } catch {
    return rawUrl
      .replace(/([?&])amp=(?:1|true)(&|$)/gi, (_m, p1, p2) => (p2 === '&' ? p1 : ''))
      .replace(/[?&]$/, '');
  }
}

/**
 * Builds the discoverable AMP URL for a news article or blog post.
 */
export function buildAmpUrl(item: {
  id: string;
  type?: string;
  title?: string;
  category?: string;
  categoryName?: string;
  subcategory?: string;
  subcategoryName?: string;
}, baseUrl?: string): string {
  const origin = baseUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://portalko.net');
  const postUrl = buildPostUrl({
    type: (item.type === 'news' ? 'news' : 'blog') as any,
    id: item.id,
    title: item.title,
    category: item.category,
    categoryName: item.categoryName,
    subcategory: item.subcategory,
    subcategoryName: item.subcategoryName,
  });

  return `${origin}${postUrl}${postUrl.includes('?') ? '&' : '?'}amp=1`;
}

function escapeAmpHtmlText(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function escapeAmpHtmlAttr(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeAmpResourceUrl(rawUrl: string | undefined, origin: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  const lower = trimmed.toLowerCase();
  if (lower.startsWith('data:') || lower.startsWith('blob:') || lower.startsWith('javascript:') || lower.startsWith('vbscript:')) {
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

/**
 * Strips HTML tags and unsafe attributes for clean AMP plain-text excerpts.
 */
export function cleanPlainText(html: string): string {
  if (!html) return '';
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim();
}

/**
 * Transforms standard HTML content into strictly AMP-compliant markup:
 * - Removes disallowed tags (<script>, <style>, <iframe>, <video>, <audio>, <form>, <svg>, etc.)
 * - Replaces valid <img> with <amp-img layout="responsive" ...></amp-img>, stripping data:/invalid images
 * - Strips disallowed HTML attributes (style, on*, width, height, align, loading, srcset, etc.)
 * - Validates <a href> and <a target>
 */
export function sanitizeContentForAmp(rawHtml: string, origin = 'https://portalko.net'): string {
  if (!rawHtml) return '';

  let html = String(rawHtml);

  // Remove disallowed paired block tags completely
  html = html.replace(/<(script|style|iframe|video|audio|object|embed|applet|form|select|textarea|button|svg|noscript|head|title|frameset)\b[\s\S]*?<\/\1>/gi, '');

  // Remove disallowed self-closing / void / stray tags
  html = html.replace(/<\/?(?:script|style|iframe|video|audio|source|track|object|embed|applet|param|form|input|select|option|textarea|button|svg|noscript|meta|link|base|head|title|html|body|frame|frameset|picture|map|area|font|center)\b[^>]*>/gi, '');

  // Replace <img> tags that have a valid HTTP(S) or root-relative src with <amp-img>, strip invalid/data: images
  html = html.replace(/<img\b([^>]*?)\/?>/gi, (_match, attrs) => {
    const srcMatch = String(attrs || '').match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rawSrc = srcMatch ? (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3] ?? '') : '';
    const safeSrc = normalizeAmpResourceUrl(rawSrc, origin);
    if (!safeSrc) {
      return '';
    }
    const altMatch = String(attrs || '').match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const altText = altMatch ? cleanPlainText(altMatch[1] ?? altMatch[2] ?? '') : 'Portalko vsebina';
    return `<amp-img src="${escapeAmpHtmlAttr(safeSrc)}" width="800" height="500" layout="responsive" alt="${escapeAmpHtmlAttr(altText || 'Portalko vsebina')}"></amp-img>`;
  });

  // Strip AMP-disallowed attributes from non-amp-img HTML tags
  html = html.replace(/<((?!\/|amp-img\b)[a-z][a-z0-9:-]*)\b([^>]*)>/gi, (_match, tagName: string, rawAttrs: string) => {
    const tagLower = tagName.toLowerCase();
    let attrs = String(rawAttrs || '');

    // Remove disallowed attributes (inline styles, event handlers, legacy layout attrs, loading hints, editor attrs)
    attrs = attrs.replace(
      /\s+(?:style|on[a-z]+|width|height|align|valign|bgcolor|background|border|cellpadding|cellspacing|frame|rules|loading|decoding|fetchpriority|srcset|sizes|contenteditable|spellcheck|draggable|xmlns(?::[a-z0-9_-]+)?|xml:[a-z0-9_-]+|data-mce-[a-z0-9_-]+|data-pm-[a-z0-9_-]+)\s*=\s*(?:"[\s\S]*?"|'[\s\S]*?'|[^\s>]+)/gi,
      ''
    );

    if (tagLower === 'a') {
      // Disallow javascript:/vbscript:/data: in href
      attrs = attrs.replace(
        /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
        (_hm, h1, h2, h3) => {
          const hrefVal = String(h1 ?? h2 ?? h3 ?? '').trim();
          if (/^(?:javascript|vbscript|data):/i.test(hrefVal)) {
            return 'href="#"';
          }
          return `href="${escapeAmpHtmlAttr(hrefVal)}"`;
        }
      );

      // AMP only permits target="_blank" or target="_top" on <a>
      attrs = attrs.replace(
        /\s+target\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
        (_tm, t1, t2, t3) => {
          const tVal = String(t1 ?? t2 ?? t3 ?? '').trim().toLowerCase();
          if (tVal === '_blank' || tVal === '_top') {
            return ` target="${tVal}"`;
          }
          return '';
        }
      );
    }

    return `<${tagName}${attrs}>`;
  });

  return html;
}

const AMP_BOILERPLATE_HEAD = `    <!-- AMP Runtime JS -->
    <script async src="https://cdn.ampproject.org/v0.js"></script>

    <!-- AMP Boilerplate CSS (Strictly Required by AMP Specification) -->
    <style amp-boilerplate>body{-webkit-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-moz-animation:-amp-start 8s steps(1,end) 0s 1 normal both;-ms-animation:-amp-start 8s steps(1,end) 0s 1 normal both;animation:-amp-start 8s steps(1,end) 0s 1 normal both}@-webkit-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-moz-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-ms-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@-o-keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}@keyframes -amp-start{from{visibility:hidden}to{visibility:visible}}</style>
    <noscript><style amp-boilerplate>body{-webkit-animation:none;-moz-animation:none;-ms-animation:none;animation:none}</style></noscript>`;

const AMP_CUSTOM_CSS = `    <style amp-custom>
      :root {
        --primary: #1a2e4c;
        --primary-light: #2c4974;
        --accent: #d97706;
        --bg: #f8fafc;
        --surface: #ffffff;
        --text: #0f172a;
        --text-muted: #64748b;
        --border: #e2e8f0;
        --amp-gold: #f59e0b;
      }
      body {
        margin: 0;
        padding: 0;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, Helvetica, Arial, sans-serif;
        background-color: var(--bg);
        color: var(--text);
        line-height: 1.6;
        -webkit-font-smoothing: antialiased;
      }
      header.amp-header {
        background-color: var(--primary);
        color: #ffffff;
        padding: 12px 16px;
        display: flex;
        align-items: center;
        justify-content: space-between;
        box-shadow: 0 2px 4px rgba(0,0,0,0.1);
        position: sticky;
        top: 0;
        z-index: 100;
      }
      .amp-logo {
        display: flex;
        align-items: center;
        gap: 8px;
        text-decoration: none;
        color: #ffffff;
        font-weight: 800;
        font-size: 18px;
        letter-spacing: -0.5px;
      }
      .amp-badge {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        background: rgba(245, 158, 11, 0.2);
        color: var(--amp-gold);
        border: 1px solid rgba(245, 158, 11, 0.4);
        padding: 4px 8px;
        border-radius: 9999px;
        font-size: 11px;
        font-weight: 700;
        letter-spacing: 0.5px;
      }
      main.amp-container {
        max-width: 680px;
        margin: 0 auto;
        padding: 16px;
      }
      article.amp-article {
        background: var(--surface);
        border-radius: 12px;
        border: 1px solid var(--border);
        overflow: hidden;
        padding: 20px;
        box-shadow: 0 1px 3px rgba(0,0,0,0.05);
      }
      .amp-meta-bar {
        display: flex;
        align-items: center;
        justify-content: space-between;
        font-size: 12px;
        color: var(--text-muted);
        margin-bottom: 12px;
        font-weight: 600;
      }
      .amp-category {
        color: var(--primary-light);
        text-transform: uppercase;
        letter-spacing: 0.5px;
      }
      h1.amp-title {
        font-size: 24px;
        line-height: 1.3;
        font-weight: 800;
        color: var(--text);
        margin: 0 0 12px 0;
      }
      .amp-subtitle {
        font-size: 15px;
        line-height: 1.5;
        color: var(--text-muted);
        margin-bottom: 16px;
        font-weight: 400;
      }
      .amp-author-card {
        display: flex;
        align-items: center;
        gap: 12px;
        padding: 12px 0;
        border-top: 1px solid var(--border);
        border-bottom: 1px solid var(--border);
        margin-bottom: 16px;
      }
      .amp-author-avatar {
        width: 40px;
        height: 40px;
        border-radius: 50%;
        object-fit: cover;
        background: #cbd5e1;
      }
      .amp-author-info {
        font-size: 13px;
      }
      .amp-author-name {
        font-weight: 700;
        color: var(--text);
      }
      .amp-reading-time {
        font-size: 11px;
        color: var(--text-muted);
      }
      .amp-lead-image {
        margin: 0 -20px 20px -20px;
      }
      .amp-body {
        font-size: 16px;
        line-height: 1.7;
        color: #334155;
      }
      .amp-body p {
        margin-bottom: 1.25em;
      }
      .amp-body h2 {
        font-size: 20px;
        font-weight: 700;
        margin: 24px 0 12px 0;
        color: var(--text);
      }
      .amp-body h3 {
        font-size: 17px;
        font-weight: 700;
        margin: 20px 0 8px 0;
        color: var(--text);
      }
      .amp-body h4 {
        font-size: 15px;
        font-weight: 700;
        margin: 16px 0 6px 0;
        color: var(--text);
      }
      .amp-body blockquote {
        margin: 16px 0;
        padding: 12px 16px;
        background: #f1f5f9;
        border-left: 4px solid var(--primary-light);
        font-style: italic;
        color: #475569;
      }
      .amp-body .tableWrapper {
        overflow-x: auto;
        margin: 16px 0;
      }
      .amp-body table {
        width: 100%;
        border-collapse: collapse;
        font-size: 14px;
      }
      .amp-body th,
      .amp-body td {
        border: 1px solid var(--border);
        padding: 8px 10px;
        text-align: left;
        vertical-align: top;
      }
      .amp-body th {
        background: #f1f5f9;
        font-weight: 700;
        color: var(--text);
      }
      .amp-tags {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
        margin-top: 24px;
        padding-top: 16px;
        border-top: 1px solid var(--border);
      }
      .amp-tag {
        font-size: 11px;
        background: #f1f5f9;
        color: #475569;
        padding: 4px 8px;
        border-radius: 6px;
        text-decoration: none;
      }
      .amp-full-link {
        display: block;
        text-align: center;
        background: var(--primary);
        color: #ffffff;
        font-weight: 700;
        font-size: 14px;
        padding: 14px;
        border-radius: 10px;
        text-decoration: none;
        margin-top: 24px;
        box-shadow: 0 2px 4px rgba(0,0,0,0.1);
      }
      footer.amp-footer {
        text-align: center;
        font-size: 12px;
        color: var(--text-muted);
        padding: 24px 16px;
      }
    </style>`;

/**
 * Generates a fully compliant, standalone AMP HTML document string for a news article or blog post.
 * Suitable for Google Mobile Search indexing, headless scrapers, and the AMP validator.
 */
export function generateAmpHtml(article: AmpArticleData, baseUrl?: string): string {
  const origin = baseUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://portalko.net');
  const rawCanonical = article.canonicalUrl || `${origin}${buildPostUrl({
    type: article.type,
    id: article.id,
    title: article.title,
    category: article.category,
    categoryName: article.categoryName,
    subcategory: article.subcategory,
    subcategoryName: article.subcategoryName,
  })}`;
  const canonicalUrl = stripAmpFromUrl(rawCanonical) || `${origin}/`;

  const plainTitle = cleanPlainText(article.title) || 'Objava';
  const plainSubtitle = article.subtitle ? cleanPlainText(article.subtitle) : '';
  const cleanDescription = (
    cleanPlainText(article.description || plainSubtitle || article.content) || plainTitle
  ).slice(0, 160);

  const rawPrimaryCandidate = article.image || article.imageUrl || '';
  const normalizedPrimary = normalizeAmpResourceUrl(rawPrimaryCandidate, origin);
  const ogProxyImage =
    !normalizedPrimary && rawPrimaryCandidate.trim().startsWith('data:image/') && article.id
      ? `${origin}/api/og-image/${article.collectionName || 'posts'}/${encodeURIComponent(article.id)}`
      : null;
  const primaryImage = normalizedPrimary || ogProxyImage || `${origin}/favicon.png`;
  const hasLeadImage = Boolean(
    (normalizedPrimary || ogProxyImage) && !primaryImage.toLowerCase().endsWith('/favicon.png')
  );

  const safeAuthorAvatar = normalizeAmpResourceUrl(article.authorAvatar, origin) || `${origin}/favicon.png`;
  const authorName = cleanPlainText(article.authorName || '') || 'Uredništvo Portalko.net';
  const categoryLabel = cleanPlainText(article.categoryName || '') || (article.type === 'news' ? 'Novice' : 'Blog');
  const subcategoryClean = cleanPlainText(article.subcategoryName || '');
  const subcategoryLabel = subcategoryClean ? ` • ${subcategoryClean}` : '';

  const normalizeIso = (val: unknown): string | undefined => {
    if (!val) return undefined;
    if (val instanceof Date) return Number.isNaN(val.getTime()) ? undefined : val.toISOString();
    if (typeof val === 'string' && /^\d{10,13}$/.test(val.trim())) {
      const n = Number(val.trim());
      const d = new Date(val.trim().length <= 10 ? n * 1000 : n);
      return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
    }
    const d = new Date(val as string | number);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  };
  const isoPublished = normalizeIso(article.publishedAt) || new Date().toISOString();
  const isoModified = normalizeIso(article.updatedAt) || isoPublished;
  const readingTime = estimateReadingTime(cleanPlainText(article.content));

  const schemaType = 'NewsArticle';

  const schemaJsonLd = {
    '@context': 'https://schema.org',
    '@type': schemaType,
    mainEntityOfPage: {
      '@type': 'WebPage',
      '@id': canonicalUrl,
    },
    headline: plainTitle,
    description: cleanDescription,
    image: [primaryImage],
    datePublished: isoPublished,
    dateModified: isoModified,
    author: {
      '@type': 'Person',
      name: authorName,
    },
    publisher: {
      '@type': 'Organization',
      name: 'Portalko',
      logo: {
        '@type': 'ImageObject',
        url: `${origin}/favicon.png`,
      },
    },
    inLanguage: 'sl-SI',
  };

  const safeJsonLd = JSON.stringify(schemaJsonLd, null, 2).replace(/<\//g, '\\u003c/');
  const sanitizedBody = sanitizeContentForAmp(article.content || '', origin) || `<p>${escapeAmpHtmlText(cleanDescription)}</p>`;

  const safeTitle = escapeAmpHtmlText(plainTitle);
  const safeTitleAttr = escapeAmpHtmlAttr(plainTitle);
  const safeCat = escapeAmpHtmlText(`${categoryLabel}${subcategoryLabel}`);
  const safeAuthor = escapeAmpHtmlText(authorName);
  const safeAuthorAttr = escapeAmpHtmlAttr(authorName);
  const safeLocation = article.location ? `${escapeAmpHtmlText(cleanPlainText(article.location))} • ` : '';
  const safeDateLabel = escapeAmpHtmlText(new Date(isoPublished).toLocaleDateString('sl-SI'));

  return `<!doctype html>
<html ⚡ lang="sl">
  <head>
    <meta charset="utf-8">
    <title>${safeTitle} – ${escapeAmpHtmlText(categoryLabel)} | Portalko AMP</title>
    <link rel="canonical" href="${escapeAmpHtmlAttr(canonicalUrl)}">
    <meta name="viewport" content="width=device-width,minimum-scale=1,initial-scale=1">
    <meta name="description" content="${escapeAmpHtmlAttr(cleanDescription)}">
    <meta name="robots" content="index, follow">
    <meta name="theme-color" content="#1a2e4c">

    <!-- Schema.org JSON-LD Structured Data for Google AMP -->
    <script type="application/ld+json">
${safeJsonLd}
    </script>

${AMP_BOILERPLATE_HEAD}

    <!-- Custom AMP Stylesheet -->
${AMP_CUSTOM_CSS}
  </head>
  <body>
    <header class="amp-header">
      <a href="${escapeAmpHtmlAttr(canonicalUrl)}" class="amp-logo">
        <span>⚡ Portalko</span>
      </a>
      <span class="amp-badge">⚡ AMP Hitro</span>
    </header>

    <main class="amp-container">
      <article class="amp-article">
        <div class="amp-meta-bar">
          <span class="amp-category">${safeCat}</span>
          <span class="amp-reading-time">⏱️ ${readingTime} min branja</span>
        </div>

        <h1 class="amp-title">${safeTitle}</h1>

        ${plainSubtitle ? `<div class="amp-subtitle">${escapeAmpHtmlText(plainSubtitle)}</div>` : ''}

        <div class="amp-author-card">
          <amp-img 
            src="${escapeAmpHtmlAttr(safeAuthorAvatar)}" 
            width="40" 
            height="40" 
            class="amp-author-avatar" 
            alt="${safeAuthorAttr}">
          </amp-img>
          <div class="amp-author-info">
            <div class="amp-author-name">${safeAuthor}</div>
            <div class="amp-reading-time">${safeLocation}${safeDateLabel}</div>
          </div>
        </div>

        ${hasLeadImage ? `
        <div class="amp-lead-image">
          <amp-img 
            src="${escapeAmpHtmlAttr(primaryImage)}" 
            width="800" 
            height="450" 
            layout="responsive" 
            alt="${safeTitleAttr}">
          </amp-img>
        </div>
        ` : ''}

        <div class="amp-body">
          ${sanitizedBody}
        </div>

        ${article.tags && article.tags.length > 0 ? `
        <div class="amp-tags">
          ${article.tags
            .map((t) => cleanPlainText(t).replace(/^#/, ''))
            .filter(Boolean)
            .map((t) => `<span class="amp-tag">#${escapeAmpHtmlText(t)}</span>`)
            .join('')}
        </div>
        ` : ''}

        <a href="${escapeAmpHtmlAttr(canonicalUrl)}" class="amp-full-link">
          Odpri polno spletno različico s komentarji in orodji ➔
        </a>
      </article>
    </main>

    <footer class="amp-footer">
      <p>© ${new Date().getFullYear()} Portalko.net – Slovenski spletni portal</p>
      <p>Accelerated Mobile Pages (AMP) različica za optimalno hitrost branja</p>
    </footer>
  </body>
</html>`;
}

/**
 * Generates a valid standalone AMP HTML page from resolved SEO/OG metadata
 * for any route requested with ?amp=1 or /amp/ when full article body is unavailable.
 */
export function generateAmpHtmlFromResolvedMeta(
  meta: {
    title: string;
    description: string;
    canonicalUrl: string;
    image?: string;
    author?: string;
    publishedTime?: string;
    modifiedTime?: string;
    section?: string;
    ogType?: 'website' | 'article';
  },
  baseUrl?: string
): string {
  const origin = baseUrl || (typeof window !== 'undefined' ? window.location.origin : 'https://portalko.net');
  const canonicalUrl = stripAmpFromUrl(meta.canonicalUrl || `${origin}/`) || `${origin}/`;
  const cleanTitle = cleanPlainText(meta.title) || 'Portalko';
  const cleanDesc = cleanPlainText(meta.description) || cleanTitle;
  const safeImg = normalizeAmpResourceUrl(meta.image, origin) || `${origin}/favicon.png`;
  const hasLeadImage = !safeImg.toLowerCase().endsWith('/favicon.png');
  const authorName = cleanPlainText(meta.author || '') || 'Uredništvo Portalko.net';
  const sectionLabel = cleanPlainText(meta.section || '') || 'Portalko';

  const isoPublishedMeta = (() => {
    if (!meta.publishedTime) return undefined;
    const d = new Date(meta.publishedTime);
    return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
  })();
  const isoModifiedMeta = (() => {
    if (!meta.modifiedTime) return isoPublishedMeta;
    const d = new Date(meta.modifiedTime);
    return Number.isNaN(d.getTime()) ? isoPublishedMeta : d.toISOString();
  })();

  const schemaJsonLd =
    meta.ogType === 'article'
      ? {
          '@context': 'https://schema.org',
          '@type': 'NewsArticle',
          mainEntityOfPage: { '@type': 'WebPage', '@id': canonicalUrl },
          headline: cleanTitle,
          description: cleanDesc,
          image: [safeImg],
          ...(isoPublishedMeta ? { datePublished: isoPublishedMeta } : {}),
          ...(isoModifiedMeta ? { dateModified: isoModifiedMeta } : {}),
          author: { '@type': 'Person', name: authorName },
          publisher: {
            '@type': 'Organization',
            name: 'Portalko',
            logo: { '@type': 'ImageObject', url: `${origin}/favicon.png` },
          },
          inLanguage: 'sl-SI',
        }
      : {
          '@context': 'https://schema.org',
          '@type': 'WebPage',
          url: canonicalUrl,
          name: cleanTitle,
          description: cleanDesc,
          inLanguage: 'sl-SI',
        };

  const safeJsonLd = JSON.stringify(schemaJsonLd, null, 2).replace(/<\//g, '\\u003c/');

  return `<!doctype html>
<html ⚡ lang="sl">
  <head>
    <meta charset="utf-8">
    <title>${escapeAmpHtmlText(cleanTitle)}</title>
    <link rel="canonical" href="${escapeAmpHtmlAttr(canonicalUrl)}">
    <meta name="viewport" content="width=device-width,minimum-scale=1,initial-scale=1">
    <meta name="description" content="${escapeAmpHtmlAttr(cleanDesc)}">
    <meta name="robots" content="index, follow">
    <meta name="theme-color" content="#1a2e4c">

    <script type="application/ld+json">
${safeJsonLd}
    </script>

${AMP_BOILERPLATE_HEAD}

${AMP_CUSTOM_CSS}
  </head>
  <body>
    <header class="amp-header">
      <a href="${escapeAmpHtmlAttr(canonicalUrl)}" class="amp-logo">
        <span>⚡ Portalko</span>
      </a>
      <span class="amp-badge">⚡ AMP</span>
    </header>

    <main class="amp-container">
      <article class="amp-article">
        <div class="amp-meta-bar">
          <span class="amp-category">${escapeAmpHtmlText(sectionLabel)}</span>
        </div>

        <h1 class="amp-title">${escapeAmpHtmlText(cleanTitle)}</h1>

        ${hasLeadImage ? `
        <div class="amp-lead-image">
          <amp-img
            src="${escapeAmpHtmlAttr(safeImg)}"
            width="800"
            height="450"
            layout="responsive"
            alt="${escapeAmpHtmlAttr(cleanTitle)}">
          </amp-img>
        </div>
        ` : ''}

        <div class="amp-body">
          <p>${escapeAmpHtmlText(cleanDesc)}</p>
        </div>

        <a href="${escapeAmpHtmlAttr(canonicalUrl)}" class="amp-full-link">
          Odpri polno spletno različico na Portalko.net ➔
        </a>
      </article>
    </main>

    <footer class="amp-footer">
      <p>© ${new Date().getFullYear()} Portalko.net – Slovenski spletni portal</p>
    </footer>
  </body>
</html>`;
}
