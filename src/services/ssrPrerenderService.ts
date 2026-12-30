import { slugify, buildPostUrl, buildTagUrl, buildWeatherUrl, buildNewsUrl } from '../utils/urlUtils';
import { isLiveSitemapDoc } from '../utils/sitemapGenerator';
import { PORTAL_RSS_FEEDS } from '../utils/rssFeedGenerator';
import { SLOVENIAN_WEATHER_CITIES, getWeatherCitiesByRegion } from '../data/weatherCities';
import { normalizeRssNewsSources } from '../data/rssNewsSources';
import { formatDailyUpdatedLabel } from '../utils/dateUtils';
import {
  OgCollectionName,
  CachedOgDoc,
  OgLookupDeps,
  ResolvedOgMetadata,
  cleanServerHtmlText,
  escapeHtmlAttr,
  findBestOgDocMatch,
  normalizeHttpOrOriginImageUrl,
  resolveBestOgImageUrl,
  resolveOgMetadataFromLookup,
  resolveServerTagSeo,
  resolveServerWeatherSeo,
  resolveServerNewsSourceSeo,
  extractExternalUrlCandidateFromDoc,
  guessImageMimeTypeFromUrl,
  resolveFirstIso8601,
  buildNewsArticleJsonLd,
  composePostJsonLd,
} from './ogMetaGeneratorService';

export interface PrerenderedPublicPageResult {
  isPublicRoute: boolean;
  meta: ResolvedOgMetadata;
  bodyHtml: string;
}

const PRIVATE_ROOT_SEGMENTS = new Set([
  'admin',
  'nadzorna-plosca',
  'profil',
  'profile',
  'shranjeno',
  'zaznamki',
  'saved',
  'verify-email',
  'potrdi-racun',
  'potrditev-racuna',
  'confirm-email',
  'reset-password',
  'ponastavi-geslo',
]);

export function isPublicPrerenderRoute(pathname: string): boolean {
  const clean = (pathname || '/').replace(/^\/+|\/+$/g, '').toLowerCase();
  if (!clean) return true;
  const firstSeg = clean.split('/')[0] || '';
  return !PRIVATE_ROOT_SEGMENTS.has(firstSeg);
}

function escapeText(value: string): string {
  return String(value || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

function sanitizeRichHtmlForSsr(rawHtml: string, origin: string): string {
  if (!rawHtml) return '';
  let html = String(rawHtml);

  // Strip dangerous script/object/embed/form blocks
  html = html.replace(/<(script|style|object|embed|applet|noscript|head|title|meta|link|base)\b[\s\S]*?<\/\1>/gi, '');
  html = html.replace(/<\/?(?:script|style|object|embed|applet|param|noscript|meta|link|base|html|body|head|title)\b[^>]*>/gi, '');

  // Strip event handlers (onclick, onload, onerror, etc.)
  html = html.replace(/\s+on[a-z]+\s*=\s*(?:"[\s\S]*?"|'[\s\S]*?'|[^\s>]+)/gi, '');

  // Disallow javascript:/vbscript:/data: in href/src on non-img or replace data: images cleanly
  html = html.replace(/<img\b([^>]*?)\/?>/gi, (_m, attrs) => {
    const srcMatch = String(attrs || '').match(/\bsrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
    const rawSrc = srcMatch ? (srcMatch[1] ?? srcMatch[2] ?? srcMatch[3] ?? '') : '';
    const safeSrc = normalizeHttpOrOriginImageUrl(rawSrc, origin);
    if (!safeSrc) return '';
    const altMatch = String(attrs || '').match(/\balt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
    const alt = altMatch ? cleanServerHtmlText(altMatch[1] ?? altMatch[2] ?? '', 120) : 'Slika objave';
    return `<img src="${escapeHtmlAttr(safeSrc)}" alt="${escapeHtmlAttr(alt)}" loading="lazy" class="rounded-xl max-w-full h-auto my-4" />`;
  });

  html = html.replace(
    /\bhref\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (_m, h1, h2, h3) => {
      const val = String(h1 ?? h2 ?? h3 ?? '').trim();
      if (/^(?:javascript|vbscript|data):/i.test(val)) {
        return 'href="#"';
      }
      return `href="${escapeHtmlAttr(val)}"`;
    }
  );

  return html;
}

function getDocTimestampMs(data: Record<string, any>): number {
  const val = data?.publishedAt || data?.createdAt || data?.updatedAt;
  if (!val) return 0;
  if (typeof val?.toDate === 'function') return val.toDate().getTime() || 0;
  if (typeof val?.seconds === 'number') return val.seconds * 1000;
  if (typeof val === 'number') return val > 1e12 ? val : val * 1000;
  const parsed = Date.parse(String(val));
  return Number.isNaN(parsed) ? 0 : parsed;
}

function formatSlovenianDateShort(val: any): string {
  if (!val) return '';
  try {
    const d =
      typeof val?.toDate === 'function'
        ? val.toDate()
        : typeof val?.seconds === 'number'
        ? new Date(val.seconds * 1000)
        : new Date(val);
    if (Number.isNaN(d.getTime())) return '';
    return d.toLocaleDateString('sl-SI', { day: 'numeric', month: 'long', year: 'numeric' });
  } catch {
    return '';
  }
}

function isDealDocument(colName: OgCollectionName, data: Record<string, any>): boolean {
  if (colName !== 'posts') return false;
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

function buildItemCanonicalPath(colName: OgCollectionName, docId: string, data: Record<string, any>): string {
  if (colName === 'directory') {
    const slug = slugify(data.slug || data.name || data.title) || docId;
    return `/imenik/${encodeURIComponent(slug)}`;
  }
  const type =
    colName === 'ads'
      ? 'ad'
      : colName === 'events'
      ? 'event'
      : isDealDocument(colName, data)
      ? 'deal'
      : data.category === 'news'
      ? 'news'
      : 'blog';

  return buildPostUrl({
    type,
    id: docId,
    title: data.title || data.name || docId,
    category: data.category,
    categoryName: data.categoryName,
    subcategory: data.subcategory,
    subcategoryName: data.subcategoryName,
  });
}

interface PrerenderCardItem {
  id: string;
  colName: OgCollectionName;
  title: string;
  href: string;
  excerpt: string;
  categoryLabel: string;
  dateLabel?: string;
  location?: string;
  price?: string;
  discount?: string;
  author?: string;
  image?: string;
  tags: string[];
  timestampMs: number;
}

function toCardItem(
  colName: OgCollectionName,
  doc: CachedOgDoc,
  origin: string
): PrerenderCardItem | null {
  const data = doc.data || {};
  if (!isLiveSitemapDoc(data)) return null;
  if (colName === 'directory' && data.isSuggestion === true && data.status !== 'published') return null;

  const title = cleanServerHtmlText(data.title || data.name || '', 140);
  if (!title) return null;

  const href = buildItemCanonicalPath(colName, doc.id, data);
  const excerpt = cleanServerHtmlText(
    data.subtitle || data.description || data.content || data.richContent || '',
    180
  );
  const categoryLabel = cleanServerHtmlText(
    data.categoryName ||
      (colName === 'ads'
        ? 'Mali oglasi'
        : colName === 'events'
        ? 'Dogodki'
        : colName === 'directory'
        ? 'Imenik'
        : isDealDocument(colName, data)
        ? 'Akcije'
        : 'Blog'),
    50
  );
  const img = resolveBestOgImageUrl(colName, doc.id, data, origin) || undefined;
  const tags = Array.isArray(data.tags)
    ? data.tags.map((t: unknown) => String(t).replace(/^#/, '').trim()).filter(Boolean).slice(0, 6)
    : [];

  return {
    id: doc.id,
    colName,
    title,
    href,
    excerpt,
    categoryLabel,
    dateLabel: formatSlovenianDateShort(data.eventDate || data.publishedAt || data.createdAt),
    location: cleanServerHtmlText(data.location || data.city || data.region || '', 60) || undefined,
    price: data.price ? cleanServerHtmlText(String(data.price), 40) : undefined,
    discount: data.discount ? cleanServerHtmlText(String(data.discount), 40) : undefined,
    author: cleanServerHtmlText(data.authorName || data.author || data.partner || data.organizer || '', 60) || undefined,
    image: img,
    tags,
    timestampMs: getDocTimestampMs(data),
  };
}

function renderSsrShell(params: {
  origin: string;
  activeSection?: string;
  breadcrumbs: Array<{ label: string; href?: string }>;
  contentHtml: string;
  lastUpdatedIso?: string;
}): string {
  const navItems = [
    { label: 'Domov', href: '/', key: 'main' },
    { label: 'Novice', href: '/novice', key: 'news' },
    { label: 'Vreme', href: '/vreme', key: 'weather' },
    { label: 'Mali oglasi', href: '/mali-oglasi', key: 'ads' },
    { label: 'Dogodki', href: '/dogodki', key: 'events' },
    { label: 'Akcije', href: '/akcije', key: 'deals' },
    { label: 'Blog', href: '/blog', key: 'blog' },
    { label: 'Imenik', href: '/imenik', key: 'directory' },
  ];

  const navLinksHtml = navItems
    .map(
      (item) =>
        `<a href="${item.href}" class="px-3 py-1.5 rounded-lg text-sm font-semibold whitespace-nowrap ${
          params.activeSection === item.key
            ? 'bg-primary text-on-primary'
            : 'text-on-surface-variant hover:text-primary'
        }">${escapeText(item.label)}</a>`
    )
    .join('');

  const breadcrumbsHtml =
    params.breadcrumbs.length > 0
      ? `<nav aria-label="Breadcrumb" class="text-xs text-on-surface-variant mb-4 flex flex-wrap items-center gap-1.5">
          ${params.breadcrumbs
            .map((b, idx) => {
              const sep = idx > 0 ? '<span aria-hidden="true">/</span>' : '';
              return b.href
                ? `${sep}<a href="${escapeHtmlAttr(b.href)}" class="hover:text-primary hover:underline">${escapeText(b.label)}</a>`
                : `${sep}<span class="font-semibold text-on-surface">${escapeText(b.label)}</span>`;
            })
            .join('')}
        </nav>`
      : '';

  return `<div data-ssr-prerender="1" class="min-h-screen bg-surface text-on-surface flex flex-col">
  <header class="border-b border-surface-container bg-surface-container-lowest sticky top-0 z-30">
    <div class="max-w-6xl mx-auto px-4 py-3 flex flex-wrap items-center justify-between gap-3">
      <a href="/" class="flex items-center gap-2 font-extrabold text-lg text-primary">
        <span>Portalko.net</span>
      </a>
      <nav aria-label="Glavna navigacija" class="flex flex-wrap items-center gap-1.5">
        ${navLinksHtml}
      </nav>
    </div>
  </header>
  <main class="flex-1 max-w-5xl w-full mx-auto px-4 py-6">
    ${breadcrumbsHtml}
    ${params.contentHtml}
  </main>
  <footer class="border-t border-surface-container bg-surface-container-lowest mt-12">
    <div class="max-w-6xl mx-auto px-4 py-6 text-xs text-on-surface-variant flex flex-wrap items-center justify-between gap-4">
      <div class="flex flex-col gap-1">
        <p>© ${new Date().getFullYear()} Portalko.net – Slovenski spletni portal za novice, male oglase, dogodke, akcije, blog in imenik podjetij.</p>
        ${(() => {
          const freshness = formatDailyUpdatedLabel(params.lastUpdatedIso);
          return `<p class="text-[11px] text-outline">Nazadnje posodobljeno: <time datetime="${escapeHtmlAttr(freshness.iso)}" itemprop="dateModified">${escapeText(freshness.display)}</time></p>`;
        })()}
      </div>
      <nav aria-label="Noga" class="flex flex-wrap items-center gap-4">
        <a href="/o-nas" class="hover:text-primary hover:underline">O nas</a>
        <a href="/pogoji-uporabe" class="hover:text-primary hover:underline">Pogoji uporabe</a>
        <a href="/zasebnost" class="hover:text-primary hover:underline">Zasebnost</a>
        <a href="/pravila-objavljanja" class="hover:text-primary hover:underline">Pravila objavljanja</a>
        <a href="/kontakt" class="hover:text-primary hover:underline">Kontakt</a>
      </nav>
    </div>
  </footer>
</div>`;
}

function renderFeedGridHtml(items: PrerenderCardItem[]): string {
  if (items.length === 0) {
    return `<p class="text-sm text-on-surface-variant py-6">Trenutno ni objav v tej rubriki.</p>`;
  }

  return `<div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mt-4">
    ${items
      .map((item) => {
        const metaParts = [item.categoryLabel, item.dateLabel, item.location, item.price || item.discount]
          .filter(Boolean)
          .map((m) => escapeText(String(m)));
        return `<article class="bg-surface-container-lowest rounded-2xl border border-surface-container p-4 flex flex-col gap-2.5 shadow-2xs">
          ${
            item.image && !item.image.endsWith('/favicon.png')
              ? `<a href="${escapeHtmlAttr(item.href)}" class="block overflow-hidden rounded-xl aspect-16/10 bg-surface-container">
                  <img src="${escapeHtmlAttr(item.image)}" alt="${escapeHtmlAttr(item.title)}" loading="lazy" class="w-full h-full object-cover" />
                </a>`
              : ''
          }
          <div class="text-[11px] font-semibold text-primary uppercase tracking-wide">${metaParts.join(' · ')}</div>
          <h2 class="text-base font-bold text-on-surface leading-snug">
            <a href="${escapeHtmlAttr(item.href)}" class="hover:text-primary hover:underline">${escapeText(item.title)}</a>
          </h2>
          ${item.excerpt ? `<p class="text-xs text-on-surface-variant leading-relaxed">${escapeText(item.excerpt)}</p>` : ''}
          ${
            item.tags.length > 0
              ? `<div class="flex flex-wrap gap-1.5 pt-1">
                  ${item.tags
                    .slice(0, 4)
                    .map(
                      (t) =>
                        `<a href="${escapeHtmlAttr(buildTagUrl(t))}" class="text-[11px] px-2 py-0.5 rounded-md bg-surface-container-low text-primary">#${escapeText(t)}</a>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </article>`;
      })
      .join('')}
  </div>`;
}

function buildStaticPageHtml(pathname: string, title: string, description: string): string | null {
  const staticPages: Record<string, { heading: string; lead: string; sections: Array<{ h: string; p: string }> }> = {
    '/o-nas': {
      heading: 'O portalu Portalko.net',
      lead: 'Portalko je osrednji slovenski spletni portal, ki na enem mestu povezuje aktualne novice, brezplačne male oglase, koledar dogodkov, preverjene akcije in popuste, avtorski blog ter slovenski spletni imenik podjetij.',
      sections: [
        {
          h: 'Naše poslanstvo',
          p: 'Uporabnikom v Sloveniji želimo ponuditi pregleden, hiter in varen prostor za odkrivanje lokalnih zgodb, ponudb, dogodkov in zaupanja vrednih podjetij brez nepotrebnega balasta.',
        },
        {
          h: 'Rubrike na portalu',
          p: 'Raziščite Novice v živo, Male oglase za vozila, nepremičnine in dom, Dogodke po Sloveniji, Akcije in kupone, Blog skupnosti ter Imenik slovenskih blagovnih znamk.',
        },
      ],
    },
    '/pogoji-uporabe': {
      heading: 'Pogoji uporabe portala Portalko',
      lead: 'Z uporabo spletnega portala Portalko.net se uporabnik strinja s splošnimi pogoji uporabe, pravili odgovornega komuniciranja in varne objave vsebin.',
      sections: [
        {
          h: 'Odgovornost za objavljene vsebine',
          p: 'Za resničnost in zakonitost malih oglasov, dogodkov, komentarjev in predlogov v imeniku odgovarjajo njihovi avtorji. Uredništvo si pridržuje pravico do pregleda in odstranitve spornih objav.',
        },
      ],
    },
    '/zasebnost': {
      heading: 'Politika zasebnosti',
      lead: 'Na portalu Portalko.net spoštujemo vašo zasebnost in varujemo osebne podatke v skladu z veljavno evropsko in slovensko zakonodajo (GDPR / ZVOP-2).',
      sections: [
        {
          h: 'Obdelava podatkov in piškotki',
          p: 'Podatke uporabljamo izključno za delovanje uporabniških računov, objavljanje vsebin, obveščanje in osnovno analitiko obiskanosti, skladno z vašimi nastavitvami soglasja.',
        },
      ],
    },
    '/kontakt': {
      heading: 'Kontakt in uredništvo',
      lead: 'Imate vprašanje, predlog za sodelovanje, prijavo tehnične težave ali želite vpis podjetja v imenik? Stopite v stik z ekipo Portalko.net.',
      sections: [
        {
          h: 'Uredništvo in podpora',
          p: 'Pišite nam prek kontaktnega obrazca na portalu ali na uradni elektronski naslov uredništva portala Portalko.net.',
        },
      ],
    },
    '/pravila-objavljanja': {
      heading: 'Pravila objavljanja vsebin',
      lead: 'Smernice za kakovostno, pregledno in varno objavljanje malih oglasov, prireditev, akcij, blogovskih prispevkov in vnosov v spletni imenik.',
      sections: [
        {
          h: 'Kakovost in verodostojnost objav',
          p: 'Objave morajo imeti jasen slovenski naslov, točen opis, ustrezno kategorijo in ne smejo vsebovati zavajajočih povezav, neželene pošte ali prepovedanih izdelkov.',
        },
      ],
    },
    '/rss-viri': {
      heading: 'RSS viri portala Portalko',
      lead: 'Naročite se na samodejno posodobljene RSS 2.0 vire za vse rubrike portala Portalko.net.',
      sections: PORTAL_RSS_FEEDS.map((f) => ({
        h: f.title,
        p: `${f.description} Vir: ${f.path}`,
      })),
    },
  };

  const entry = staticPages[pathname];
  if (!entry) return null;

  return `<article class="bg-surface-container-lowest rounded-2xl border border-surface-container p-6 sm:p-8 flex flex-col gap-4">
    <h1 class="text-2xl sm:text-3xl font-extrabold text-on-surface">${escapeText(entry.heading || title)}</h1>
    <p class="text-base text-on-surface-variant leading-relaxed">${escapeText(entry.lead || description)}</p>
    ${entry.sections
      .map(
        (s) => `<section class="pt-3 border-t border-surface-container-low">
          <h2 class="text-lg font-bold text-on-surface mb-1">${escapeText(s.h)}</h2>
          <p class="text-sm text-on-surface-variant leading-relaxed">${escapeText(s.p)}</p>
        </section>`
      )
      .join('')}
  </article>`;
}

/**
 * Resolves full SEO metadata, JSON-LD structured data, and semantic prerendered HTML body
 * for any public route on Portalko.net.
 */
export async function resolvePrerenderedPublicPage(
  rawRequestUrl: string,
  origin: string,
  deps: OgLookupDeps
): Promise<PrerenderedPublicPageResult> {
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
  const isPublic = isPublicPrerenderRoute(pathname);
  const meta = await resolveOgMetadataFromLookup(rawRequestUrl, origin, deps);

  if (!isPublic) {
    return {
      isPublicRoute: false,
      meta,
      bodyHtml: '',
    };
  }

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

  // 1. Directory detail (?imenik=... or /imenik/:slug)
  const imenikParam = effectiveSearch.get('imenik')?.trim();
  if (imenikParam || (segments[0]?.toLowerCase() === 'imenik' && segments.length >= 2)) {
    const targetRaw = imenikParam || segments[segments.length - 1];
    const targetSlug = slugify(targetRaw);
    const dirDocs = await deps.getCollectionDocs('directory');
    const matched = findBestOgDocMatch(dirDocs, targetRaw, targetSlug);
    if (matched) {
      const d = matched.data || {};
      const name = cleanServerHtmlText(d.name || d.title || meta.title, 140);
      const displayH1 = cleanServerHtmlText(d.seoH1 || name, 160);
      const displayH2 = cleanServerHtmlText(d.seoH2 || '', 300);
      const loc = cleanServerHtmlText(d.location || '', 60);
      const bodyRaw = String(d.richContent || d.description || '').trim();
      const bodyHtmlContent =
        sanitizeRichHtmlForSsr(bodyRaw, origin) || `<p>${escapeText(meta.description)}</p>`;
      const tags = Array.isArray(d.tags)
        ? d.tags.map((t: unknown) => String(t).replace(/^#/, '').trim()).filter(Boolean)
        : [];
      const customOgImg = d.ogImage?.trim()
        ? normalizeHttpOrOriginImageUrl(d.ogImage, origin)
        : null;
      const featuredImg = customOgImg || resolveBestOgImageUrl('directory', matched.id, d, origin);

      const articleHtml = `<article class="bg-surface-container-lowest rounded-2xl border border-surface-container p-6 sm:p-8 flex flex-col gap-5">
        <header class="flex flex-col gap-3 border-b border-surface-container-low pb-5">
          <div class="text-xs font-bold uppercase tracking-wider text-primary">${escapeText(d.categoryName || 'Imenik')}</div>
          <h1 class="text-2xl sm:text-3xl font-extrabold text-on-surface leading-tight">${escapeText(displayH1)}</h1>
          ${displayH2 ? `<h2 class="text-base font-medium text-on-surface-variant leading-snug">${escapeText(displayH2)}</h2>` : ''}
          ${
            d.url
              ? `<p class="text-sm"><a href="${escapeHtmlAttr(String(d.url))}" target="_blank" rel="noopener noreferrer nofollow" class="text-primary font-semibold hover:underline">${escapeText(String(d.domain || d.url))}</a></p>`
              : ''
          }
          <dl class="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-on-surface-variant pt-2">
            ${d.address ? `<div><dt class="font-semibold">Naslov</dt><dd>${escapeText(String(d.address))}${loc ? `, ${escapeText(loc)}` : ''}</dd></div>` : ''}
            ${d.phone ? `<div><dt class="font-semibold">Telefon</dt><dd>${escapeText(String(d.phone))}</dd></div>` : ''}
            ${d.email ? `<div><dt class="font-semibold">E-pošta</dt><dd>${escapeText(String(d.email))}</dd></div>` : ''}
            ${d.workingHours ? `<div><dt class="font-semibold">Delovni čas</dt><dd>${escapeText(String(d.workingHours))}</dd></div>` : ''}
          </dl>
        </header>
        ${
          featuredImg && !featuredImg.endsWith('/favicon.png')
            ? `<div class="overflow-hidden rounded-xl bg-surface-container-low"><img src="${escapeHtmlAttr(featuredImg)}" alt="${escapeHtmlAttr(name)}" class="w-full max-h-[420px] object-contain" /></div>`
            : ''
        }
        <div class="prose max-w-none text-on-surface leading-relaxed">${bodyHtmlContent}</div>
        ${
          tags.length > 0
            ? `<div class="flex flex-wrap gap-2 pt-4 border-t border-surface-container-low">
                ${tags
                  .map(
                    (t) =>
                      `<a href="${escapeHtmlAttr(buildTagUrl(t))}" class="px-2.5 py-1 rounded-lg bg-surface-container-low text-xs font-semibold text-primary">#${escapeText(t)}</a>`
                  )
                  .join('')}
              </div>`
            : ''
        }
      </article>`;

      return {
        isPublicRoute: true,
        meta,
        bodyHtml: renderSsrShell({
          origin,
          activeSection: 'directory',
          breadcrumbs: [
            { label: 'Domov', href: '/' },
            { label: 'Imenik', href: '/imenik' },
            { label: name },
          ],
          contentHtml: articleHtml,
        }),
      };
    }
  }

  // 2. Detail pages for posts, deals, ads, events (?post=... /share/... or multi-segment URLs)
  const queryIdTarget = (effectiveSearch.get('post') || effectiveSearch.get('id') || '').trim();
  const isShareProxyPath = segments[0]?.toLowerCase() === 'share' && segments.length >= 2;
  const sectionSeg = isShareProxyPath
    ? (segments[1] || '').toLowerCase()
    : (segments[0] || '').toLowerCase();

  const isListingOnlyTwoSeg =
    !queryIdTarget &&
    !isShareProxyPath &&
    segments.length === 2 &&
    ['novice', 'news', 'vreme', 'weather', 'mali-oglasi', 'oglasi', 'dogodki', 'prireditve', 'akcije', 'ugodnosti', 'blog', 'oznaka', 'oznake', 'tag', 'tags', 'avtor'].includes(
      sectionSeg
    );

  // Also check if 2nd segment of 2-seg path actually matches a post before treating as category listing
  const shouldAttemptPostMatch =
    Boolean(queryIdTarget) ||
    isShareProxyPath ||
    segments.length >= 3 ||
    (segments.length === 2 && !['oznaka', 'oznake', 'tag', 'tags', 'avtor', 'novice', 'news', 'vreme', 'weather', 'rss-viri', 'rss-feeds'].includes(sectionSeg));

  if (shouldAttemptPostMatch) {
    const lastSegment = queryIdTarget || segments[segments.length - 1] || '';
    const lastSlug = slugify(lastSegment);
    const collectionOrder: OgCollectionName[] =
      sectionSeg === 'mali-oglasi' || sectionSeg === 'oglasi' || sectionSeg === 'ads' || sectionSeg === 'ad'
        ? ['ads', 'posts']
        : sectionSeg === 'dogodki' || sectionSeg === 'prireditve' || sectionSeg === 'events' || sectionSeg === 'event'
        ? ['events', 'posts']
        : sectionSeg === 'imenik' || sectionSeg === 'directory'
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

        const title = cleanServerHtmlText(data.title || data.name || meta.title, 160);
        const subtitle = data.subtitle ? cleanServerHtmlText(data.subtitle, 240) : '';
        const bodyRaw = String(data.richContent || data.content || data.description || '').trim();
        const sanitizedBody =
          sanitizeRichHtmlForSsr(bodyRaw, origin) || `<p>${escapeText(meta.description)}</p>`;
        const authorName = cleanServerHtmlText(
          data.authorName || data.author || data.partner || data.organizer || 'Uredništvo Portalko.net',
          80
        );
        const dateLabel = formatSlovenianDateShort(data.eventDate || data.publishedAt || data.createdAt);
        const catLabel = cleanServerHtmlText(
          data.categoryName ||
            (colName === 'ads'
              ? 'Mali oglasi'
              : colName === 'events'
              ? 'Dogodki'
              : isDealDocument(colName, data)
              ? 'Akcije'
              : 'Blog'),
          50
        );
        const tags = Array.isArray(data.tags)
          ? data.tags.map((t: unknown) => String(t).replace(/^#/, '').trim()).filter(Boolean)
          : [];

        let featuredImg = resolveBestOgImageUrl(colName, matched.id, data, origin);
        if (!featuredImg && deps.resolveExternalEmbedImage) {
          const extUrl = extractExternalUrlCandidateFromDoc(colName, data);
          if (extUrl) {
            try {
              const extImg = await deps.resolveExternalEmbedImage(extUrl);
              if (extImg) featuredImg = normalizeHttpOrOriginImageUrl(extImg, origin);
            } catch {
              // ignore
            }
          }
        }

        const isDeal = isDealDocument(colName, data);
        const activeSection =
          colName === 'ads'
            ? 'ads'
            : colName === 'events'
            ? 'events'
            : isDeal
            ? 'deals'
            : data.category === 'news'
            ? 'news'
            : 'blog';
        const sectionHref =
          activeSection === 'ads'
            ? '/mali-oglasi'
            : activeSection === 'events'
            ? '/dogodki'
            : activeSection === 'deals'
            ? '/akcije'
            : activeSection === 'news'
            ? '/novice'
            : '/blog';
        const sectionTitle =
          activeSection === 'ads'
            ? 'Mali oglasi'
            : activeSection === 'events'
            ? 'Dogodki'
            : activeSection === 'deals'
            ? 'Akcije'
            : activeSection === 'news'
            ? 'Novice'
            : 'Blog';

        // Related links from same collection for internal crawler discovery
        const relatedCards = docs
          .filter((d) => d.id !== matched.id)
          .map((d) => toCardItem(colName, d, origin))
          .filter((c): c is PrerenderCardItem => Boolean(c))
          .sort((a, b) => b.timestampMs - a.timestampMs)
          .slice(0, 3);

        const publishedIso = resolveFirstIso8601(
          meta.publishedTime,
          data.publishedAt,
          data.createdAt,
          data.timestamp,
          data.date,
          data.updatedAt
        );
        const modifiedIso =
          resolveFirstIso8601(
            meta.modifiedTime,
            data.updatedAt,
            data.modifiedAt,
            data.editedAt
          ) || publishedIso;

        const hasSecondaryEntity = colName === 'events' || colName === 'ads' || isDeal;
        const newsArticleNode = buildNewsArticleJsonLd({
          url: meta.canonicalUrl,
          headline: title,
          description: meta.description,
          image: featuredImg || meta.image,
          authorName,
          datePublished: publishedIso,
          dateModified: modifiedIso,
          origin,
          section: catLabel || undefined,
          keywords: tags,
          idSuffix: hasSecondaryEntity ? '#newsarticle' : '',
        });

        // Preserve Event / Product rich snippets alongside NewsArticle via @graph
        const secondaryEntityNode: Record<string, any> | undefined =
          colName === 'events'
            ? {
                '@type': 'Event',
                '@id': `${meta.canonicalUrl}#event`,
                url: meta.canonicalUrl,
                name: title,
                description: meta.description,
                image: [featuredImg || meta.image],
                ...(data.eventDate ? { startDate: String(data.eventDate) } : {}),
                ...(data.location || data.city
                  ? {
                      location: {
                        '@type': 'Place',
                        name: String(data.location || data.city),
                        address: { '@type': 'PostalAddress', addressCountry: 'SI' },
                      },
                    }
                  : {}),
              }
            : colName === 'ads' || isDeal
            ? {
                '@type': 'Product',
                '@id': `${meta.canonicalUrl}#product`,
                url: meta.canonicalUrl,
                name: title,
                description: meta.description,
                image: [featuredImg || meta.image],
                offers: {
                  '@type': 'Offer',
                  price: data.price ? String(data.price).replace(/[^0-9.,]/g, '') || '0' : '0',
                  priceCurrency: 'EUR',
                  availability: 'https://schema.org/InStock',
                },
              }
            : undefined;

        const itemJsonLd = composePostJsonLd(newsArticleNode, secondaryEntityNode);

        const detailMeta: ResolvedOgMetadata = {
          ...meta,
          ...(publishedIso ? { publishedTime: publishedIso } : {}),
          ...(modifiedIso ? { modifiedTime: modifiedIso } : {}),
          ...(featuredImg
            ? {
                image: featuredImg,
                imageType: guessImageMimeTypeFromUrl(featuredImg) || meta.imageType,
                isFeaturedImage: true,
              }
            : {}),
          jsonLd: meta.jsonLd || itemJsonLd,
        };

        const detailFacts: string[] = [];
        if (authorName) detailFacts.push(`Avtor: ${authorName}`);
        if (dateLabel) detailFacts.push(`Datum: ${dateLabel}`);
        if (data.location || data.city) detailFacts.push(`Lokacija: ${String(data.location || data.city)}`);
        if (data.price) detailFacts.push(`Cena: ${String(data.price)}`);
        if (data.discount) detailFacts.push(`Popust: ${String(data.discount)}`);

        const articleHtml = `<article class="bg-surface-container-lowest rounded-2xl border border-surface-container p-6 sm:p-8 flex flex-col gap-5">
          <header class="flex flex-col gap-3 border-b border-surface-container-low pb-5">
            <div class="text-xs font-bold uppercase tracking-wider text-primary">${escapeText(catLabel)}</div>
            <h1 class="text-2xl sm:text-3xl font-extrabold text-on-surface leading-tight">${escapeText(title)}</h1>
            ${subtitle ? `<p class="text-base text-on-surface-variant leading-relaxed">${escapeText(subtitle)}</p>` : ''}
            ${
              detailFacts.length > 0
                ? `<div class="flex flex-wrap gap-3 text-xs text-on-surface-variant">${detailFacts
                    .map((f) => `<span>${escapeText(f)}</span>`)
                    .join('<span>•</span>')}</div>`
                : ''
            }
          </header>
          ${
            featuredImg && !featuredImg.endsWith('/favicon.png')
              ? `<div class="overflow-hidden rounded-xl bg-surface-container-low"><img src="${escapeHtmlAttr(featuredImg)}" alt="${escapeHtmlAttr(title)}" class="w-full max-h-[480px] object-cover" /></div>`
              : ''
          }
          <div class="prose max-w-none text-on-surface leading-relaxed">${sanitizedBody}</div>
          ${
            tags.length > 0
              ? `<div class="flex flex-wrap gap-2 pt-4 border-t border-surface-container-low">
                  ${tags
                    .map(
                      (t) =>
                        `<a href="${escapeHtmlAttr(buildTagUrl(t))}" class="px-2.5 py-1 rounded-lg bg-surface-container-low text-xs font-semibold text-primary">#${escapeText(t)}</a>`
                    )
                    .join('')}
                </div>`
              : ''
          }
        </article>
        ${
          relatedCards.length > 0
            ? `<section class="mt-8">
                <h2 class="text-lg font-bold text-on-surface mb-2">Sorodne objave</h2>
                ${renderFeedGridHtml(relatedCards)}
              </section>`
            : ''
        }`;

        return {
          isPublicRoute: true,
          meta: detailMeta,
          bodyHtml: renderSsrShell({
            origin,
            activeSection,
            breadcrumbs: [
              { label: 'Domov', href: '/' },
              { label: sectionTitle, href: sectionHref },
              { label: title },
            ],
            contentHtml: articleHtml,
          }),
        };
      }
    }
  }

  // 3. Static informational pages (/o-nas, /pogoji-uporabe, /zasebnost, /kontakt, /pravila-objavljanja)
  const staticBody = buildStaticPageHtml(pathname, meta.title, meta.description);
  if (staticBody) {
    const staticJsonLd = {
      '@context': 'https://schema.org',
      '@type': pathname === '/o-nas' ? 'AboutPage' : pathname === '/kontakt' ? 'ContactPage' : 'WebPage',
      url: meta.canonicalUrl,
      name: meta.title,
      description: meta.description,
      inLanguage: 'sl-SI',
    };
    return {
      isPublicRoute: true,
      meta: { ...meta, jsonLd: meta.jsonLd || staticJsonLd },
      bodyHtml: renderSsrShell({
        origin,
        breadcrumbs: [{ label: 'Domov', href: '/' }, { label: meta.title.split('|')[0].trim() }],
        contentHtml: staticBody,
      }),
    };
  }

  // 3b. Weather overview & town sub-pages (/vreme, /vreme/:citySlug)
  if (sectionSeg === 'vreme' || sectionSeg === 'weather') {
    const citySeg = segments.length >= 2 ? segments[1] : '';
    const resolvedWeather = resolveServerWeatherSeo(citySeg, deps.pageSeoMap, deps.weatherSeoMap);
    const city = resolvedWeather.city;
    const lat = city ? city.lat : 46.1512;
    const lon = city ? city.lon : 14.9955;
    const canonical = city
      ? resolvedWeather.canonicalUrl || `${origin}${buildWeatherUrl(city.slug)}`
      : resolvedWeather.canonicalUrl || `${origin}/vreme`;

    const breadcrumbs: Array<{ label: string; href?: string }> = [
      { label: 'Domov', href: '/' },
      { label: 'Vreme', href: city ? '/vreme' : undefined },
      ...(city ? [{ label: city.name }] : []),
    ];

    const faqItems = city
      ? [
          {
            question: `Kakšno je trenutno vreme ${city.inPhrase}?`,
            answer: `Na portalu Portalko spremljajte trenutno temperaturo, občutek, verjetnost padavin, veter, vlažnost, UV indeks in vremenska opozorila ${city.inPhrase} (${city.region}).`,
          },
          {
            question: `Kakšna je 4-dnevna vremenska napoved za ${city.forPhrase}?`,
            answer: `Za ${city.forPhrase} je na voljo ažurna 4-dnevna napoved z najnižjimi in najvišjimi dnevnimi temperaturami ter verjetnostjo padavin.`,
          },
        ]
      : [
          {
            question: 'Za katere slovenske kraje je na voljo vremenska napoved?',
            answer: `Na portalu Portalko lahko v živo preverite vremensko napoved za ${SLOVENIAN_WEATHER_CITIES.length} slovenskih krajev, vključno z Ljubljano, Mariborom, Celjem, Kranjem, Koprom in Novim Mestom.`,
          },
          {
            question: 'Katere vremenske podatke prikazuje Portalko?',
            answer:
              'Prikazujemo trenutne temperature, občutek temperature, padavine, relativno vlažnost, veter, UV indeks, vremenska opozorila in 4-dnevno napoved.',
          },
        ];

    const placeNode: Record<string, any> = {
      '@type': 'Place',
      name: city ? `${city.name}, Slovenija` : 'Slovenija',
      address: {
        '@type': 'PostalAddress',
        addressCountry: 'SI',
        ...(city ? { addressLocality: city.name, addressRegion: city.region } : {}),
      },
      geo: {
        '@type': 'GeoCoordinates',
        latitude: lat,
        longitude: lon,
      },
    };

    const weatherJsonLd: Record<string, any> = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'WebPage',
          url: canonical,
          name: resolvedWeather.metaTitle,
          description: resolvedWeather.metaDescription,
          inLanguage: 'sl-SI',
          about: placeNode,
          spatialCoverage: placeNode,
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: breadcrumbs.map((b, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: b.label,
            ...(b.href ? { item: `${origin}${b.href}` } : { item: canonical }),
          })),
        },
        {
          '@type': 'FAQPage',
          mainEntity: faqItems.map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: { '@type': 'Answer', text: f.answer },
          })),
        },
      ],
    };

    const regionGroupsHtml = getWeatherCitiesByRegion()
      .map(
        ({ region, cities }) => `
        <div class="p-3 rounded-xl bg-surface-container-low/50 border border-surface-container/50">
          <div class="text-xs font-bold uppercase text-outline mb-2">${escapeText(region)}</div>
          <div class="flex flex-wrap gap-2">
            ${cities
              .map(
                (c) =>
                  `<a href="${escapeText(buildWeatherUrl(c.slug))}" class="px-3 py-1 rounded-lg bg-surface-container-lowest border border-surface-container text-xs font-semibold text-on-surface hover:text-primary">${escapeText(c.name)}</a>`
              )
              .join('')}
          </div>
        </div>`
      )
      .join('');

    const faqHtml = faqItems
      .map(
        (f) =>
          `<article class="py-2.5 border-t border-surface-container-low first:border-t-0">
            <h3 class="text-sm font-bold text-on-surface">${escapeText(f.question)}</h3>
            <p class="text-xs text-on-surface-variant mt-1 leading-relaxed">${escapeText(f.answer)}</p>
          </article>`
      )
      .join('');

    const weatherHtml = `<section class="flex flex-col gap-4">
      <div class="bg-surface-container-lowest rounded-2xl border border-surface-container p-6">
        <h1 class="text-2xl sm:text-3xl font-extrabold text-on-surface">${escapeText(resolvedWeather.h1)}</h1>
        <h2 class="text-sm text-on-surface-variant mt-2 leading-relaxed font-normal">${escapeText(resolvedWeather.h2)}</h2>
      </div>
      <div class="bg-surface-container-lowest rounded-2xl border border-surface-container p-6">
        <h2 class="text-lg font-bold text-on-surface mb-3">Vreme po slovenskih krajih</h2>
        <div class="grid grid-cols-1 md:grid-cols-2 gap-3">${regionGroupsHtml}</div>
      </div>
      <div class="bg-surface-container-lowest rounded-2xl border border-surface-container p-6">
        <h2 class="text-lg font-bold text-on-surface mb-2">Pogosta vprašanja</h2>
        ${faqHtml}
      </div>
    </section>`;

    return {
      isPublicRoute: true,
      meta: {
        ...meta,
        title: resolvedWeather.metaTitle,
        description: resolvedWeather.metaDescription,
        keywords: resolvedWeather.metaKeywords,
        canonicalUrl: canonical,
        geoPlacename: city ? `${city.name}, ${city.region}, Slovenija` : 'Slovenija',
        geoPosition: `${lat.toFixed(4)};${lon.toFixed(4)}`,
        jsonLd: weatherJsonLd,
      },
      bodyHtml: renderSsrShell({
        origin,
        activeSection: 'weather',
        breadcrumbs,
        contentHtml: weatherHtml,
      }),
    };
  }

  // 4. Feed / Archive / Tag / Author / Home pages
  const [postDocs, adDocs, eventDocs, dirDocs] = await Promise.all([
    deps.getCollectionDocs('posts'),
    deps.getCollectionDocs('ads'),
    deps.getCollectionDocs('events'),
    deps.getCollectionDocs('directory'),
  ]);

  const allCards: PrerenderCardItem[] = [
    ...postDocs.map((d) => toCardItem('posts', d, origin)),
    ...adDocs.map((d) => toCardItem('ads', d, origin)),
    ...eventDocs.map((d) => toCardItem('events', d, origin)),
    ...dirDocs.map((d) => toCardItem('directory', d, origin)),
  ]
    .filter((c): c is PrerenderCardItem => Boolean(c))
    .sort((a, b) => b.timestampMs - a.timestampMs);

  const nowMs = Date.now();
  const latestCardMs = allCards.find((c) => c.timestampMs > 0 && c.timestampMs <= nowMs)?.timestampMs || 0;
  const siteLastUpdatedIso = formatDailyUpdatedLabel(latestCardMs > 0 ? latestCardMs : nowMs).iso;

  let activeSection: string = 'main';
  let feedHeading = meta.title.split('|')[0].trim();
  let feedLead = meta.description;
  let filteredCards: PrerenderCardItem[] = [];
  const breadcrumbs: Array<{ label: string; href?: string }> = [{ label: 'Domov', href: pathname === '/' ? undefined : '/' }];

  if (pathname === '/' || pathname === '/domov') {
    activeSection = 'main';
    feedHeading = deps.pageSeoMap?.main?.h1?.trim() || meta.title.split('|')[0].trim();
    filteredCards = allCards.slice(0, 24);
  } else if (sectionSeg === 'oznaka' || sectionSeg === 'oznake' || sectionSeg === 'tag' || sectionSeg === 'tags') {
    const rawTagSeg = segments[1] || '';
    const humanTagSeg = rawTagSeg
      ? rawTagSeg
          .split('-')
          .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
          .join(' ')
      : '';
    const tagSeo = resolveServerTagSeo(humanTagSeg, deps.pageSeoMap, deps.tagSeoMap);
    feedHeading = tagSeo.h1;
    feedLead = tagSeo.h2;
    if (rawTagSeg) {
      const targetTagSlug = slugify(rawTagSeg);
      breadcrumbs.push({ label: `#${tagSeo.tagName || humanTagSeg}` });
      filteredCards = allCards
        .filter((c) => c.tags.some((t) => slugify(t) === targetTagSlug))
        .slice(0, 30);
    } else {
      breadcrumbs.push({ label: 'Oznake' });
      filteredCards = allCards.filter((c) => c.tags.length > 0).slice(0, 30);
    }
  } else if (sectionSeg === 'avtor' && segments[1]) {
    const authorSlug = slugify(segments[1]);
    feedHeading = `Objave avtorja: ${segments[1].replace(/-/g, ' ')}`;
    breadcrumbs.push({ label: feedHeading });
    filteredCards = allCards
      .filter((c) => c.author && slugify(c.author) === authorSlug)
      .slice(0, 30);
  } else if (sectionSeg === 'mali-oglasi' || sectionSeg === 'oglasi') {
    activeSection = 'ads';
    breadcrumbs.push({ label: 'Mali oglasi', href: isListingOnlyTwoSeg ? '/mali-oglasi' : undefined });
    const subSlug = segments[1] ? slugify(segments[1]) : '';
    if (subSlug) breadcrumbs.push({ label: segments[1] });
    filteredCards = allCards
      .filter((c) => c.colName === 'ads' && (!subSlug || slugify(c.categoryLabel).includes(subSlug) || c.href.includes(`/${subSlug}/`)))
      .slice(0, 30);
  } else if (sectionSeg === 'dogodki' || sectionSeg === 'prireditve') {
    activeSection = 'events';
    breadcrumbs.push({ label: 'Dogodki', href: isListingOnlyTwoSeg ? '/dogodki' : undefined });
    const subSlug = segments[1] ? slugify(segments[1]) : '';
    if (subSlug) breadcrumbs.push({ label: segments[1] });
    filteredCards = allCards
      .filter((c) => c.colName === 'events' && (!subSlug || slugify(c.categoryLabel).includes(subSlug) || c.href.includes(`/${subSlug}/`)))
      .slice(0, 30);
  } else if (sectionSeg === 'akcije' || sectionSeg === 'ugodnosti' || sectionSeg === 'popusti') {
    activeSection = 'deals';
    breadcrumbs.push({ label: 'Akcije', href: isListingOnlyTwoSeg ? '/akcije' : undefined });
    const subSlug = segments[1] ? slugify(segments[1]) : '';
    if (subSlug) breadcrumbs.push({ label: segments[1] });
    filteredCards = allCards
      .filter((c) => c.href.startsWith('/akcije/') && (!subSlug || slugify(c.categoryLabel).includes(subSlug) || c.href.includes(`/${subSlug}/`)))
      .slice(0, 30);
  } else if (sectionSeg === 'imenik' || sectionSeg === 'directory') {
    activeSection = 'directory';
    const catParam = (effectiveSearch.get('kategorija') || '').trim();
    if (catParam) {
      const catSlug = slugify(catParam);
      const matchedCat = (deps.directoryCategories || []).find(
        (c) => c.id === catParam || (c.name && slugify(c.name) === catSlug) || (c.slug && slugify(c.slug) === catSlug)
      );
      const dirRawDocs = dirDocs.filter((docItem) => {
        const d = docItem.data || {};
        if (!isLiveSitemapDoc(d)) return false;
        if (d.isSuggestion === true && d.status !== 'published') return false;
        return (
          d.categoryId === catParam ||
          (matchedCat?.id && d.categoryId === matchedCat.id) ||
          (d.categoryName && slugify(d.categoryName) === catSlug) ||
          (matchedCat?.name && d.categoryName && slugify(d.categoryName) === slugify(matchedCat.name))
        );
      });
      const matchingIds = new Set(dirRawDocs.map((d) => d.id));
      const catLabel =
        matchedCat?.name ||
        dirRawDocs.find((d) => d.data?.categoryName)?.data?.categoryName ||
        catParam.replace(/^cat-/i, '').replace(/-/g, ' ');
      feedHeading = `${catLabel} – Imenik`;
      breadcrumbs.push({ label: 'Imenik', href: '/imenik' });
      breadcrumbs.push({ label: catLabel });
      filteredCards = allCards.filter((c) => c.colName === 'directory' && matchingIds.has(c.id)).slice(0, 36);
    } else {
      breadcrumbs.push({ label: 'Imenik' });
      filteredCards = allCards.filter((c) => c.colName === 'directory').slice(0, 36);
    }
  } else if (sectionSeg === 'novice' || sectionSeg === 'news') {
    const sourceSeg = segments.length >= 2 ? segments[1] : '';
    const resolvedNews = resolveServerNewsSourceSeo(
      sourceSeg,
      deps.pageSeoMap,
      deps.newsSourceSeoMap,
      deps.rssFeeds
    );
    const matchedSource = resolvedNews.source;
    const sourcesList = normalizeRssNewsSources(deps.rssFeeds).filter((s) => s.active);
    const canonical = matchedSource
      ? resolvedNews.canonicalUrl || `${origin}${buildNewsUrl(matchedSource.slug)}`
      : resolvedNews.canonicalUrl || `${origin}/novice`;

    const newsBreadcrumbs: Array<{ label: string; href?: string }> = [
      { label: 'Domov', href: '/' },
      { label: 'Novice', href: matchedSource ? '/novice' : undefined },
      ...(matchedSource ? [{ label: matchedSource.name }] : []),
    ];

    const newsUpdatedIso = formatDailyUpdatedLabel(Date.now()).iso;
    const newsJsonLd: Record<string, any> = {
      '@context': 'https://schema.org',
      '@graph': [
        {
          '@type': 'CollectionPage',
          url: canonical,
          name: resolvedNews.metaTitle,
          description: resolvedNews.metaDescription,
          dateModified: newsUpdatedIso,
          inLanguage: 'sl-SI',
        },
        {
          '@type': 'BreadcrumbList',
          itemListElement: newsBreadcrumbs.map((b, idx) => ({
            '@type': 'ListItem',
            position: idx + 1,
            name: b.label,
            item: b.href ? `${origin}${b.href}` : canonical,
          })),
        },
      ],
    };

    const sourcesNavHtml = `<nav aria-label="RSS viri novic" class="flex flex-wrap gap-2 mt-4">
      <a href="/novice" class="px-3 py-1.5 rounded-xl text-xs font-semibold border ${
        !matchedSource
          ? 'bg-primary text-on-primary border-primary'
          : 'bg-surface-container-low text-on-surface-variant border-surface-container hover:text-primary'
      }">Vse novice</a>
      ${sourcesList
        .map(
          (src) =>
            `<a href="${escapeText(buildNewsUrl(src.slug))}" class="px-3 py-1.5 rounded-xl text-xs font-semibold border ${
              matchedSource?.slug === src.slug
                ? 'bg-primary text-on-primary border-primary'
                : 'bg-surface-container-low text-on-surface-variant border-surface-container hover:text-primary'
            }">${escapeText(src.name)}</a>`
        )
        .join('')}
    </nav>`;

    const newsFreshness = formatDailyUpdatedLabel(newsUpdatedIso);
    const newsHtml = `<section class="flex flex-col gap-4">
      <div class="bg-surface-container-lowest rounded-2xl border border-surface-container p-6">
        <h1 class="text-2xl sm:text-3xl font-extrabold text-on-surface">${escapeText(resolvedNews.h1)}</h1>
        <h2 class="text-sm text-on-surface-variant mt-2 leading-relaxed font-normal">${escapeText(resolvedNews.h2)}</h2>
        <p class="text-xs text-outline mt-2">Posodobljeno: <time datetime="${escapeHtmlAttr(newsFreshness.iso)}">${escapeText(newsFreshness.display)}</time></p>
        ${sourcesNavHtml}
      </div>
    </section>`;

    return {
      isPublicRoute: true,
      meta: {
        ...meta,
        title: resolvedNews.metaTitle,
        description: resolvedNews.metaDescription,
        keywords: resolvedNews.metaKeywords,
        canonicalUrl: canonical,
        modifiedTime: newsUpdatedIso,
        jsonLd: newsJsonLd,
      },
      bodyHtml: renderSsrShell({
        origin,
        activeSection: 'news',
        breadcrumbs: newsBreadcrumbs,
        contentHtml: newsHtml,
        lastUpdatedIso: newsUpdatedIso,
      }),
    };
  } else if (sectionSeg === 'blog') {
    activeSection = 'blog';
    breadcrumbs.push({ label: 'Blog', href: isListingOnlyTwoSeg ? '/blog' : undefined });
    const subSlug = segments[1] ? slugify(segments[1]) : '';
    if (subSlug) breadcrumbs.push({ label: segments[1] });
    filteredCards = allCards
      .filter((c) => c.colName === 'posts' && !c.href.startsWith('/akcije/') && (!subSlug || slugify(c.categoryLabel).includes(subSlug) || c.href.includes(`/${subSlug}/`)))
      .slice(0, 30);
  } else {
    filteredCards = allCards.slice(0, 24);
  }

  const collectionJsonLd: Record<string, any> = {
    '@context': 'https://schema.org',
    '@type': pathname === '/' ? 'WebSite' : 'CollectionPage',
    url: meta.canonicalUrl,
    name: meta.title,
    description: meta.description,
    dateModified: siteLastUpdatedIso,
    inLanguage: 'sl-SI',
    ...(filteredCards.length > 0
      ? {
          mainEntity: {
            '@type': 'ItemList',
            numberOfItems: filteredCards.length,
            itemListElement: filteredCards.slice(0, 15).map((item, idx) => ({
              '@type': 'ListItem',
              position: idx + 1,
              url: `${origin}${item.href}`,
              name: item.title,
            })),
          },
        }
      : {}),
  };

  const heroActionsHtml =
    activeSection === 'main'
      ? `<nav aria-label="Rubrike portala" class="flex flex-wrap gap-2 mt-4">
          <a href="/novice" class="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-xs font-semibold">Aktualne novice</a>
          <a href="/mali-oglasi" class="px-3 py-1.5 rounded-lg bg-surface-container-low text-on-surface text-xs font-semibold hover:bg-surface-container">Mali oglasi</a>
          <a href="/dogodki" class="px-3 py-1.5 rounded-lg bg-surface-container-low text-on-surface text-xs font-semibold hover:bg-surface-container">Dogodki</a>
          <a href="/akcije" class="px-3 py-1.5 rounded-lg bg-surface-container-low text-on-surface text-xs font-semibold hover:bg-surface-container">Akcije</a>
          <a href="/blog" class="px-3 py-1.5 rounded-lg bg-surface-container-low text-on-surface text-xs font-semibold hover:bg-surface-container">Blog</a>
          <a href="/imenik" class="px-3 py-1.5 rounded-lg bg-surface-container-low text-on-surface text-xs font-semibold hover:bg-surface-container">Imenik</a>
        </nav>`
      : '';

  const sectionHtml = `<section class="flex flex-col gap-3">
    <div class="bg-surface-container-lowest rounded-2xl border border-surface-container p-6">
      <h1 class="text-2xl sm:text-3xl font-extrabold text-on-surface">${escapeText(feedHeading)}</h1>
      <p class="text-sm text-on-surface-variant mt-2 leading-relaxed">${escapeText(feedLead)}</p>
      ${heroActionsHtml}
    </div>
    ${renderFeedGridHtml(filteredCards)}
  </section>`;

  return {
    isPublicRoute: true,
    meta: {
      ...meta,
      modifiedTime: meta.modifiedTime || siteLastUpdatedIso,
      jsonLd: meta.jsonLd || collectionJsonLd,
    },
    bodyHtml: renderSsrShell({
      origin,
      activeSection,
      breadcrumbs,
      contentHtml: sectionHtml,
      lastUpdatedIso: siteLastUpdatedIso,
    }),
  };
}
