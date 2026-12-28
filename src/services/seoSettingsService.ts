import { useState, useEffect } from 'react';
import {
  doc,
  setDoc,
  updateDoc,
  deleteField,
  onSnapshot,
} from 'firebase/firestore';
import { db, handleFirestoreError, OperationType } from '../lib/firebase';
import { slugify } from '../utils/urlUtils';

export interface PageSeoConfig {
  pageId: string;
  path: string;
  pageName: string;
  h1: string;
  h2: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords?: string;
  ogImage?: string;
  canonicalUrl?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface TagSeoConfig {
  slug: string;
  tagName: string;
  h1: string;
  h2: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords?: string;
  ogImage?: string;
  canonicalUrl?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface WeatherCitySeoConfig {
  slug: string;
  cityName: string;
  region?: string;
  h1: string;
  h2: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords?: string;
  ogImage?: string;
  canonicalUrl?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export interface NewsSourceSeoConfig {
  slug: string;
  sourceName: string;
  feedId?: string;
  h1: string;
  h2: string;
  metaTitle: string;
  metaDescription: string;
  metaKeywords?: string;
  ogImage?: string;
  canonicalUrl?: string;
  updatedAt?: string;
  updatedBy?: string;
}

export type PageSeoMap = Record<string, PageSeoConfig>;
export type TagSeoMap = Record<string, TagSeoConfig>;
export type WeatherCitySeoMap = Record<string, WeatherCitySeoConfig>;
export type NewsSourceSeoMap = Record<string, NewsSourceSeoConfig>;

export const DEFAULT_PAGE_SEO: PageSeoMap = {
  main: {
    pageId: 'main',
    path: '/',
    pageName: 'Vse objave (Prva stran)',
    h1: 'Portalko – Slovenski portal za novice, male oglase in dogodke',
    h2: 'Zadnje novice, brezplačni mali oglasi, prihajajoči dogodki in ugodnosti v Sloveniji',
    metaTitle: 'Portalko – Slovenski portal za novice, male oglase in dogodke',
    metaDescription: 'Portalko je osrednji slovenski spletni portal za novice, brezplačne male oglase, lokalne dogodke, ugodnosti in popuste ter skupnost po vsej Sloveniji.',
    metaKeywords: 'Portalko, slovenski portal, novice, mali oglasi, dogodki, akcije, popusti, Ljubljana, Maribor, Slovenija',
    ogImage: '/favicon.png',
  },
  news: {
    pageId: 'news',
    path: '/novice',
    pageName: 'Novice',
    h1: 'Aktualne novice v Sloveniji',
    h2: 'Sveže novice iz osrednjih slovenskih medijev in preverjenih RSS virov v živo po kategorijah',
    metaTitle: 'Aktualne novice v Sloveniji – RSS viri v živo | Portalko',
    metaDescription: 'Zadnje novice iz osrednjih slovenskih medijev in RSS virov v živo. Preverite aktualna dogajanja v Sloveniji in po svetu na portalu Portalko.',
    metaKeywords: 'novice, novice v živo, RSS viri, Slovenija, svet, politika, gospodarstvo, šport, kultura',
    ogImage: '/favicon.png',
  },
  'news-source': {
    pageId: 'news-source',
    path: '/novice/rtv-slovenija',
    pageName: 'Predloga za RSS vire (/novice/...)',
    h1: 'Novice {{source}}',
    h2: 'Najnovejše novice in aktualne objave iz vira {{source}} v živo na enem mestu.',
    metaTitle: 'Novice {{source}} – Aktualne objave v živo | Portalko',
    metaDescription: 'Preberite najnovejše novice in prispevke iz vira {{source}} v živo na slovenskem portalu Portalko.',
    metaKeywords: 'novice {{source}}, {{source}}, RSS novice, aktualne novice, Slovenija, Portalko',
    ogImage: '/favicon.png',
  },
  weather: {
    pageId: 'weather',
    path: '/vreme',
    pageName: 'Vreme v Sloveniji',
    h1: 'Vreme v Sloveniji – Trenutne razmere in 4-dnevna napoved',
    h2: 'Preverite aktualno vreme, temperature, padavine, veter in vremenska opozorila za slovenske kraje v živo',
    metaTitle: 'Vreme Slovenija – Napoved po krajih v živo | Portalko',
    metaDescription: 'Aktualna vremenska napoved za Slovenijo v živo. Preverite temperature, padavine, veter, UV indeks in 4-dnevno napoved za Ljubljano, Maribor, Celje, Koper in druge kraje.',
    metaKeywords: 'vreme, vreme Slovenija, vremenska napoved, vreme danes, vreme jutri, ARSO, Open-Meteo, Ljubljana, Maribor, Celje, Koper, Portalko',
    ogImage: '/favicon.png',
  },
  'weather-city': {
    pageId: 'weather-city',
    path: '/vreme/ljubljana',
    pageName: 'Predloga za kraje (/vreme/...)',
    h1: 'Vreme {{city}}',
    h2: 'Aktualne temperature, verjetnost padavin, veter, vlažnost in 4-dnevna vremenska napoved za {{forCity}} ({{region}}).',
    metaTitle: 'Vreme {{city}} – Danes in 4-dnevna napoved | Portalko',
    metaDescription: 'Preverite trenutno vreme {{inCity}}: temperatura, občutek mraza, padavine, veter, UV indeks in 4-dnevna napoved za {{forCity}} v regiji {{region}}.',
    metaKeywords: 'vreme {{city}}, vreme {{inCity}}, vremenska napoved {{city}}, {{city}} danes, {{city}} jutri, {{region}}, Slovenija, Portalko',
    ogImage: '/favicon.png',
  },
  ads: {
    pageId: 'ads',
    path: '/mali-oglasi',
    pageName: 'Mali oglasi',
    h1: 'Mali oglasi v Sloveniji',
    h2: 'Brezplačni mali oglasi v Sloveniji – poiščite ali objavite rabljene in nove predmete, nepremičnine, vozila ter opremo',
    metaTitle: 'Mali oglasi Slovenija – Brezplačni spletni oglasi | Portalko',
    metaDescription: 'Brezplačni mali oglasi v Sloveniji. Poiščite rabljena in nova vozila, nepremičnine, elektroniko, dom in storitve po slovenskih regijah.',
    metaKeywords: 'mali oglasi, brezplačni mali oglasi, avtomobili, nepremičnine, rabljena vozila, elektronika, storitve, Slovenija',
    ogImage: '/favicon.png',
  },
  events: {
    pageId: 'events',
    path: '/dogodki',
    pageName: 'Dogodki in prireditve',
    h1: 'Dogodki in prireditve v Sloveniji',
    h2: 'Koledar prireditev, koncerti, festivali, športni in kulturni dogodki po vsej Sloveniji',
    metaTitle: 'Dogodki in prireditve v Sloveniji – Koledar dogodkov | Portalko',
    metaDescription: 'Koledar prireditev, koncertov, festivalov, športnih in kulturnih dogodkov po celotni Sloveniji na enem mestu na portalu Portalko.',
    metaKeywords: 'dogodki, prireditve, koledar dogodkov, koncerti, festivali, kultura, šport, gledališče, Slovenija',
    ogImage: '/favicon.png',
  },
  deals: {
    pageId: 'deals',
    path: '/akcije',
    pageName: 'Akcije in popusti',
    h1: 'Akcije, popusti in ugodnosti v Sloveniji',
    h2: 'Preverjene akcije, promocijske kode, ugodnosti in popusti v slovenskih trgovinah ter na spletu',
    metaTitle: 'Akcije, popusti in ugodnosti v Sloveniji | Portalko',
    metaDescription: 'Preverjene akcije, promocijske kode, ugodnosti in popusti v slovenskih trgovinah ter na spletu. Prihranite z vsakodnevnimi popusti na Portalko.',
    metaKeywords: 'akcije, popusti, ugodnosti, kuponi, promocijske kode, ceneje, ugodni nakupi, trgovine, Slovenija',
    ogImage: '/favicon.png',
  },
  blog: {
    pageId: 'blog',
    path: '/blog',
    pageName: 'Blog in zgodbe',
    h1: 'Blog & Zgodbe slovenske skupnosti',
    h2: 'Poglobljeni zapisi, potopisi, praktični vodniki za dom ter izkušnje slovenskih ustvarjalcev in strokovnjakov',
    metaTitle: 'Blog & Zgodbe slovenske skupnosti | Portalko',
    metaDescription: 'Avtorske zgodbe, potopisi, lokalni vodiči in razmišljanja članov slovenske spletne skupnosti na uradnem blogu portala Portalko.',
    metaKeywords: 'blog, zgodbe, potopisi, vodniki, slovenska skupnost, mnenja, nasveti, Portalko blog',
    ogImage: '/favicon.png',
  },
  directory: {
    pageId: 'directory',
    path: '/imenik',
    pageName: 'Imenik',
    h1: 'Slovenski spletni imenik podjetij in znamk',
    h2: 'Preverjen izbor slovenskih podjetij, trgovin, storitev in blagovnih znamk po kategorijah in regijah',
    metaTitle: 'Slovenski spletni imenik podjetij in znamk | Portalko',
    metaDescription: 'Odkrijte preverjena slovenska podjetja, spletne trgovine, obrti, storitve in blagovne znamke v slovenskem spletnem imeniku Portalko.',
    metaKeywords: 'imenik, slovenski imenik, poslovni imenik, podjetja Slovenija, spletne trgovine, storitve, obrti, blagovne znamke, Portalko imenik',
    ogImage: '/favicon.png',
  },
  tag: {
    pageId: 'tag',
    path: '/oznaka',
    pageName: 'Oznake (#oznaka)',
    h1: '#{{tag}}',
    h2: 'Vse objave iz kategorij Mali oglasi, Dogodki, Blog, Akcije in Imenik, označene z oznako #{{tag}}.',
    metaTitle: 'Oznaka #{{tag}} – Objave | Portalko',
    metaDescription: 'Vse objave, zgodbe, dogodki, mali oglasi in vnosi v imenik z oznako #{{tag}} na slovenskem portalu Portalko.',
    metaKeywords: '{{tag}}, #{{tag}}, oznaka, novice, mali oglasi, dogodki, blog, akcije, imenik, Portalko',
    ogImage: '/favicon.png',
  },
  saved: {
    pageId: 'saved',
    path: '/shranjeno',
    pageName: 'Shranjene objave',
    h1: 'Shranjene objave',
    h2: 'Vse vaše zaznamovane novice, mali oglasi, dogodki in blog zapisi na enem mestu',
    metaTitle: 'Shranjene objave in zaznamki | Portalko',
    metaDescription: 'Vaše shranjene novice, mali oglasi, dogodki in ugodnosti na enem mestu za hiter in enostaven dostop na slovenskem portalu Portalko.',
    metaKeywords: 'shranjene objave, zaznamki, priljubljene novice, shranjeni oglasi, Portalko',
    ogImage: '/favicon.png',
  },
  about: {
    pageId: 'about',
    path: '/o-nas',
    pageName: 'O portalu Portalko',
    h1: 'O portalu Portalko',
    h2: 'Spoznajte osrednji slovenski spletni portal za novice, male oglase, lokalne dogodke in ugodnosti',
    metaTitle: 'O portalu Portalko – Slovenski portal za novice, male oglase in dogodke | Portalko',
    metaDescription: 'Spoznajte portal Portalko, osrednjo slovensko skupnost za novice, male oglase, lokalne prireditve in ugodnosti.',
    metaKeywords: 'o nas, o portalu, uredništvo, poslanstvo, skupnost, Portalko',
    ogImage: '/favicon.png',
  },
  terms: {
    pageId: 'terms',
    path: '/pogoji-uporabe',
    pageName: 'Pogoji uporabe',
    h1: 'Pogoji uporabe portala',
    h2: 'Splošni pogoji, pravila uporabe in pravne informacije za obiskovalce in registrirane uporabnike',
    metaTitle: 'Pogoji uporabe portala | Portalko',
    metaDescription: 'Pogoji uporabe in pravna pravila za uporabnike spletnega portala Portalko.',
    metaKeywords: 'pogoji uporabe, splošni pogoji, pravila, pravno obvestilo, Portalko',
    ogImage: '/favicon.png',
  },
  privacy: {
    pageId: 'privacy',
    path: '/zasebnost',
    pageName: 'Politika zasebnosti',
    h1: 'Politika zasebnosti in varstvo osebnih podatkov',
    h2: 'Informacije o obdelavi, varovanju in hrambi osebnih podatkov uporabnikov na portalu Portalko',
    metaTitle: 'Politika zasebnosti | Portalko',
    metaDescription: 'Informacije o varstvu osebnih podatkov in zasebnosti na portalu Portalko.',
    metaKeywords: 'politika zasebnosti, GDPR, varstvo osebnih podatkov, piškotki, Portalko',
    ogImage: '/favicon.png',
  },
  contact: {
    pageId: 'contact',
    path: '/kontakt',
    pageName: 'Kontakt',
    h1: 'Kontakt in uredništvo',
    h2: 'Stopite v stik z nami za vprašanja, predloge, oglaševanje in tehnično podporo',
    metaTitle: 'Kontakt | Portalko',
    metaDescription: 'Stopite v stik z uredništvom in podporo portala Portalko.',
    metaKeywords: 'kontakt, uredništvo, podpora, oglaševanje, sporočilo, e-pošta, Portalko',
    ogImage: '/favicon.png',
  },
  rules: {
    pageId: 'rules',
    path: '/pravila-objavljanja',
    pageName: 'Pravila objavljanja',
    h1: 'Pravila objavljanja vsebin',
    h2: 'Smernice in etična pravila za varno objavljanje malih oglasov, dogodkov in prispevkov',
    metaTitle: 'Pravila objavljanja vsebin | Portalko',
    metaDescription: 'Smernice in pravila za varno objavljanje malih oglasov, dogodkov in prispevkov na portalu Portalko.',
    metaKeywords: 'pravila objavljanja, varno objavljanje, moderiranje vsebin, smernice za male oglase, Portalko',
    ogImage: '/favicon.png',
  },
};

const LOCAL_STORAGE_KEY = 'portalko_page_seo_cache';
const TAG_LOCAL_STORAGE_KEY = 'portalko_tag_seo_cache';
const WEATHER_LOCAL_STORAGE_KEY = 'portalko_weather_seo_cache';
const NEWS_SOURCES_LOCAL_STORAGE_KEY = 'portalko_news_source_seo_cache';

// In-memory cache for synchronous reads
let cachedPageSeo: PageSeoMap = (() => {
  try {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(LOCAL_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        return { ...DEFAULT_PAGE_SEO, ...parsed };
      }
    }
  } catch {
    // Ignore storage parse error
  }
  return { ...DEFAULT_PAGE_SEO };
})();

let cachedTagSeo: TagSeoMap = (() => {
  try {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(TAG_LOCAL_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore storage parse error
  }
  return {};
})();

let cachedWeatherSeo: WeatherCitySeoMap = (() => {
  try {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(WEATHER_LOCAL_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore storage parse error
  }
  return {};
})();

let cachedNewsSourceSeo: NewsSourceSeoMap = (() => {
  try {
    if (typeof window !== 'undefined') {
      const stored = localStorage.getItem(NEWS_SOURCES_LOCAL_STORAGE_KEY);
      if (stored) {
        const parsed = JSON.parse(stored);
        if (parsed && typeof parsed === 'object') {
          return parsed;
        }
      }
    }
  } catch {
    // Ignore storage parse error
  }
  return {};
})();

const SEO_DOC_REF = () => doc(db, 'settings', 'seo');

function applyTagPlaceholders(template: string, tagLabel: string): string {
  if (!template) return '';
  return template.replace(/\{\{\s*tag\s*\}\}|\{\s*tag\s*\}/gi, tagLabel);
}

/**
 * Resolves effective SEO metadata for a specific tag (/oznaka/:slug or /oznaka),
 * merging per-tag overrides over the global `tag` template (`settings/seo -> pages.tag`).
 */
export function resolveTagSeoConfig(
  rawTag: string,
  pageSeoMap?: PageSeoMap,
  tagSeoMap?: TagSeoMap
): TagSeoConfig & { isCustomOverride: boolean } {
  const cleanTag = String(rawTag || '').replace(/^#+/, '').trim();
  const tagSlug = slugify(cleanTag);
  const template = pageSeoMap?.tag || cachedPageSeo.tag || DEFAULT_PAGE_SEO.tag;
  const activeTagMap = tagSeoMap || cachedTagSeo;
  const custom = tagSlug ? activeTagMap?.[tagSlug] : undefined;

  const displayName = (custom?.tagName || cleanTag).trim();

  if (!cleanTag) {
    return {
      slug: '',
      tagName: '',
      h1: 'Oznake na portalu Portalko',
      h2: 'Brskajte po priljubljenih oznakah iz kategorij Mali oglasi, Dogodki, Blog, Akcije in Imenik.',
      metaTitle: 'Oznake | Portalko',
      metaDescription: 'Brskajte po označenih objavah, dogodkih, malih oglasih in podjetjih na slovenskem portalu Portalko.',
      metaKeywords: 'oznake, teme, mali oglasi, dogodki, blog, akcije, imenik, Portalko',
      ogImage: template.ogImage || '/favicon.png',
      canonicalUrl: template.canonicalUrl,
      isCustomOverride: false,
    };
  }

  const defaultH1 = applyTagPlaceholders(template.h1 || '#{{tag}}', displayName);
  const defaultH2 = applyTagPlaceholders(
    template.h2 || 'Vse objave iz kategorij Mali oglasi, Dogodki, Blog, Akcije in Imenik, označene z oznako #{{tag}}.',
    displayName
  );
  const defaultMetaTitle = applyTagPlaceholders(
    template.metaTitle || 'Oznaka #{{tag}} – Objave | Portalko',
    displayName
  );
  const defaultMetaDesc = applyTagPlaceholders(
    template.metaDescription || 'Vse objave, zgodbe, dogodki, mali oglasi in vnosi v imenik z oznako #{{tag}} na slovenskem portalu Portalko.',
    displayName
  );
  const defaultKeywords = applyTagPlaceholders(
    template.metaKeywords || '{{tag}}, #{{tag}}, oznaka, Portalko',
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
    ogImage: custom?.ogImage?.trim() || template.ogImage || '/favicon.png',
    canonicalUrl: custom?.canonicalUrl?.trim() || undefined,
    updatedAt: custom?.updatedAt,
    updatedBy: custom?.updatedBy,
    isCustomOverride: Boolean(custom),
  };
}

/**
 * Returns current SEO config synchronously from cache or default.
 */
export function getPageSeoConfig(pageId: string): PageSeoConfig {
  const custom = cachedPageSeo[pageId];
  const def = DEFAULT_PAGE_SEO[pageId] || DEFAULT_PAGE_SEO.main;
  if (!custom) return def;
  return {
    ...def,
    ...custom,
    h1: custom.h1 || def.h1,
    h2: custom.h2 || def.h2,
    metaTitle: custom.metaTitle || def.metaTitle,
    metaDescription: custom.metaDescription || def.metaDescription,
  };
}

function applyWeatherPlaceholders(
  template: string,
  cityName: string,
  region: string,
  inPhrase?: string,
  forPhrase?: string
): string {
  if (!template) return '';
  return template
    .replace(/\{\{\s*inCity\s*\}\}|\{\s*inCity\s*\}/gi, inPhrase || `v ${cityName}`)
    .replace(/\{\{\s*forCity\s*\}\}|\{\s*forCity\s*\}/gi, forPhrase || cityName)
    .replace(/\{\{\s*city\s*\}\}|\{\s*city\s*\}/gi, cityName)
    .replace(/\{\{\s*region\s*\}\}|\{\s*region\s*\}/gi, region || 'Slovenija');
}

/**
 * Resolves effective SEO metadata for a specific weather town page (/vreme/:citySlug),
 * merging per-city overrides (`settings/seo -> weather.<slug>`) over the global
 * `weather-city` template (`settings/seo -> pages.weather-city`).
 */
export function resolveWeatherCitySeoConfig(
  city: { slug: string; name: string; region?: string; inPhrase?: string; forPhrase?: string },
  pageSeoMap?: PageSeoMap,
  weatherSeoMap?: WeatherCitySeoMap
): WeatherCitySeoConfig & { isCustomOverride: boolean } {
  const citySlug = slugify(city.slug || city.name);
  const template =
    pageSeoMap?.['weather-city'] || DEFAULT_PAGE_SEO['weather-city'];
  const custom = citySlug ? weatherSeoMap?.[citySlug] : undefined;
  const cityName = (custom?.cityName || city.name).trim();
  const region = (custom?.region || city.region || 'Slovenija').trim();
  const inPhrase = city.inPhrase || `v ${cityName}`;
  const forPhrase = city.forPhrase || cityName;

  const defaultH1 = applyWeatherPlaceholders(template.h1, cityName, region, inPhrase, forPhrase);
  const defaultH2 = applyWeatherPlaceholders(template.h2, cityName, region, inPhrase, forPhrase);
  const defaultMetaTitle = applyWeatherPlaceholders(template.metaTitle, cityName, region, inPhrase, forPhrase);
  const defaultMetaDesc = applyWeatherPlaceholders(template.metaDescription, cityName, region, inPhrase, forPhrase);
  const defaultKeywords = applyWeatherPlaceholders(
    template.metaKeywords || 'vreme {{city}}, vremenska napoved {{city}}, Slovenija, Portalko',
    cityName,
    region,
    inPhrase,
    forPhrase
  );

  return {
    slug: citySlug,
    cityName,
    region,
    h1: custom?.h1?.trim() ? custom.h1.trim() : defaultH1,
    h2: custom?.h2?.trim() ? custom.h2.trim() : defaultH2,
    metaTitle: custom?.metaTitle?.trim() ? custom.metaTitle.trim() : defaultMetaTitle,
    metaDescription: custom?.metaDescription?.trim() ? custom.metaDescription.trim() : defaultMetaDesc,
    metaKeywords: custom?.metaKeywords?.trim() ? custom.metaKeywords.trim() : defaultKeywords,
    ogImage: custom?.ogImage?.trim() || template.ogImage || '/favicon.png',
    canonicalUrl: custom?.canonicalUrl?.trim() || undefined,
    updatedAt: custom?.updatedAt,
    updatedBy: custom?.updatedBy,
    isCustomOverride: Boolean(custom),
  };
}

function applyNewsSourcePlaceholders(template: string, sourceName: string): string {
  if (!template) return '';
  return template.replace(/\{\{\s*source\s*\}\}|\{\s*source\s*\}/gi, sourceName);
}

/**
 * Resolves effective SEO metadata for a specific RSS news source page (/novice/:sourceSlug),
 * merging per-source overrides (`settings/seo -> newsSources.<slug>`) over the global
 * `news-source` template (`settings/seo -> pages['news-source']`).
 */
export function resolveNewsSourceSeoConfig(
  source: { slug: string; name: string; id?: string },
  pageSeoMap?: PageSeoMap,
  newsSourceSeoMap?: NewsSourceSeoMap
): NewsSourceSeoConfig & { isCustomOverride: boolean } {
  const sourceSlug = slugify(source.slug || source.name || source.id || '');
  const template =
    pageSeoMap?.['news-source'] || cachedPageSeo['news-source'] || DEFAULT_PAGE_SEO['news-source'];
  const activeMap = newsSourceSeoMap || cachedNewsSourceSeo;
  const custom = sourceSlug ? activeMap?.[sourceSlug] : undefined;
  const sourceName = (custom?.sourceName || source.name).trim();

  const defaultH1 = applyNewsSourcePlaceholders(template.h1 || 'Novice {{source}}', sourceName);
  const defaultH2 = applyNewsSourcePlaceholders(
    template.h2 || 'Najnovejše novice in aktualne objave iz vira {{source}} v živo na enem mestu.',
    sourceName
  );
  const defaultMetaTitle = applyNewsSourcePlaceholders(
    template.metaTitle || 'Novice {{source}} – Aktualne objave v živo | Portalko',
    sourceName
  );
  const defaultMetaDesc = applyNewsSourcePlaceholders(
    template.metaDescription || 'Preberite najnovejše novice in prispevke iz vira {{source}} v živo na slovenskem portalu Portalko.',
    sourceName
  );
  const defaultKeywords = applyNewsSourcePlaceholders(
    template.metaKeywords || 'novice {{source}}, {{source}}, RSS novice, Slovenija, Portalko',
    sourceName
  );

  return {
    slug: sourceSlug,
    sourceName,
    feedId: custom?.feedId || source.id,
    h1: custom?.h1?.trim() ? custom.h1.trim() : defaultH1,
    h2: custom?.h2?.trim() ? custom.h2.trim() : defaultH2,
    metaTitle: custom?.metaTitle?.trim() ? custom.metaTitle.trim() : defaultMetaTitle,
    metaDescription: custom?.metaDescription?.trim() ? custom.metaDescription.trim() : defaultMetaDesc,
    metaKeywords: custom?.metaKeywords?.trim() ? custom.metaKeywords.trim() : defaultKeywords,
    ogImage: custom?.ogImage?.trim() || template.ogImage || '/favicon.png',
    canonicalUrl: custom?.canonicalUrl?.trim() || undefined,
    updatedAt: custom?.updatedAt,
    updatedBy: custom?.updatedBy,
    isCustomOverride: Boolean(custom),
  };
}

// Shared Firestore listener across all components to avoid duplicate onSnapshot subscriptions
type SeoSnapshotPayload = {
  pages: PageSeoMap;
  tags: TagSeoMap;
  weather: WeatherCitySeoMap;
  newsSources: NewsSourceSeoMap;
};
const seoListeners = new Set<(payload: SeoSnapshotPayload) => void>();
let sharedSeoUnsub: (() => void) | null = null;

function notifySeoListeners() {
  const payload: SeoSnapshotPayload = {
    pages: cachedPageSeo,
    tags: cachedTagSeo,
    weather: cachedWeatherSeo,
    newsSources: cachedNewsSourceSeo,
  };
  seoListeners.forEach((cb) => cb(payload));
}

function ensureSharedSeoSubscription() {
  if (sharedSeoUnsub) return;
  try {
    sharedSeoUnsub = onSnapshot(
      SEO_DOC_REF(),
      (snap) => {
        if (snap.exists()) {
          const data = snap.data() || {};
          const remotePages: PageSeoMap = data?.pages || {};
          const remoteTags: TagSeoMap = data?.tags && typeof data.tags === 'object' ? data.tags : {};
          const remoteWeather: WeatherCitySeoMap =
            data?.weather && typeof data.weather === 'object' ? data.weather : {};
          const remoteNewsSources: NewsSourceSeoMap =
            data?.newsSources && typeof data.newsSources === 'object' ? data.newsSources : {};

          const mergedPages: PageSeoMap = {};
          Object.keys(DEFAULT_PAGE_SEO).forEach((key) => {
            mergedPages[key] = {
              ...DEFAULT_PAGE_SEO[key],
              ...(remotePages[key] || {}),
            };
          });

          cachedPageSeo = mergedPages;
          cachedTagSeo = remoteTags;
          cachedWeatherSeo = remoteWeather;
          cachedNewsSourceSeo = remoteNewsSources;

          try {
            if (typeof window !== 'undefined') {
              localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(mergedPages));
              localStorage.setItem(TAG_LOCAL_STORAGE_KEY, JSON.stringify(remoteTags));
              localStorage.setItem(WEATHER_LOCAL_STORAGE_KEY, JSON.stringify(remoteWeather));
              localStorage.setItem(NEWS_SOURCES_LOCAL_STORAGE_KEY, JSON.stringify(remoteNewsSources));
            }
          } catch {}

          notifySeoListeners();
        } else {
          notifySeoListeners();
        }
      },
      (error) => {
        console.warn('subscribeToPageSeoSettings error, falling back to cache:', error);
        notifySeoListeners();
      }
    );
  } catch (err) {
    console.warn('Failed to subscribe to SEO settings:', err);
    notifySeoListeners();
  }
}

/**
 * Real-time listener for page SEO settings across the entire application.
 */
export function subscribeToPageSeoSettings(callback: (seoMap: PageSeoMap) => void): () => void {
  const wrapper = (payload: SeoSnapshotPayload) => callback(payload.pages);
  seoListeners.add(wrapper);
  ensureSharedSeoSubscription();
  callback(cachedPageSeo);

  return () => {
    seoListeners.delete(wrapper);
    if (seoListeners.size === 0 && sharedSeoUnsub) {
      sharedSeoUnsub();
      sharedSeoUnsub = null;
    }
  };
}

/**
 * Real-time listener for per-tag SEO overrides across the entire application.
 */
export function subscribeToTagSeoSettings(callback: (tagMap: TagSeoMap) => void): () => void {
  const wrapper = (payload: SeoSnapshotPayload) => callback(payload.tags);
  seoListeners.add(wrapper);
  ensureSharedSeoSubscription();
  callback(cachedTagSeo);

  return () => {
    seoListeners.delete(wrapper);
    if (seoListeners.size === 0 && sharedSeoUnsub) {
      sharedSeoUnsub();
      sharedSeoUnsub = null;
    }
  };
}

/**
 * Saves SEO settings for a specific page to Firestore.
 */
export async function savePageSeoConfig(
  pageId: string,
  config: Partial<PageSeoConfig>,
  userEmail?: string
): Promise<void> {
  const current = getPageSeoConfig(pageId);
  const updated: PageSeoConfig = {
    ...current,
    ...config,
    updatedAt: new Date().toISOString(),
    updatedBy: userEmail || 'Administrator',
  };

  const newMap: PageSeoMap = {
    ...cachedPageSeo,
    [pageId]: updated,
  };

  cachedPageSeo = newMap;
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(newMap));
    }
  } catch {}
  notifySeoListeners();

  try {
    await setDoc(
      SEO_DOC_REF(),
      {
        pages: newMap,
        updatedAt: new Date().toISOString(),
        updatedBy: userEmail || 'Administrator',
      },
      { merge: true }
    );
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/seo');
    throw error;
  }
}

/**
 * Resets a single page's SEO settings to default.
 */
export async function resetPageSeoToDefault(pageId: string, userEmail?: string): Promise<void> {
  const def = DEFAULT_PAGE_SEO[pageId];
  if (!def) return;
  await savePageSeoConfig(pageId, def, userEmail);
}

/**
 * Saves custom SEO settings for a specific tag (/oznaka/:slug) into Firestore settings/seo.
 */
export async function saveTagSeoConfig(
  rawTagOrSlug: string,
  config: Partial<TagSeoConfig>,
  userEmail?: string
): Promise<TagSeoConfig> {
  const cleanTag = String(config.tagName || rawTagOrSlug || '').replace(/^#+/, '').trim();
  const tagSlug = slugify(rawTagOrSlug || cleanTag);
  if (!tagSlug) {
    throw new Error('Neveljavna oznaka za shranjevanje SEO nastavitev.');
  }

  const base = resolveTagSeoConfig(cleanTag || tagSlug, cachedPageSeo, cachedTagSeo);
  const updated: TagSeoConfig = {
    slug: tagSlug,
    tagName: cleanTag || base.tagName || tagSlug,
    h1: (config.h1 ?? base.h1).trim(),
    h2: (config.h2 ?? base.h2).trim(),
    metaTitle: (config.metaTitle ?? base.metaTitle).trim(),
    metaDescription: (config.metaDescription ?? base.metaDescription).trim(),
    metaKeywords: (config.metaKeywords ?? base.metaKeywords ?? '').trim(),
    ogImage: (config.ogImage ?? base.ogImage ?? '/favicon.png').trim() || '/favicon.png',
    ...(config.canonicalUrl?.trim() ? { canonicalUrl: config.canonicalUrl.trim() } : {}),
    updatedAt: new Date().toISOString(),
    updatedBy: userEmail || 'Administrator',
  };

  const newTagMap: TagSeoMap = {
    ...cachedTagSeo,
    [tagSlug]: updated,
  };

  cachedTagSeo = newTagMap;
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(TAG_LOCAL_STORAGE_KEY, JSON.stringify(newTagMap));
    }
  } catch {}
  notifySeoListeners();

  try {
    await setDoc(
      SEO_DOC_REF(),
      {
        tags: newTagMap,
        updatedAt: new Date().toISOString(),
        updatedBy: userEmail || 'Administrator',
      },
      { merge: true }
    );
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/seo');
    throw error;
  }
}

/**
 * Deletes a custom per-tag SEO override so the tag falls back to the global tag template.
 */
export async function deleteTagSeoConfig(rawTagOrSlug: string, userEmail?: string): Promise<void> {
  const tagSlug = slugify(rawTagOrSlug);
  if (!tagSlug) return;

  const newTagMap: TagSeoMap = { ...cachedTagSeo };
  delete newTagMap[tagSlug];
  cachedTagSeo = newTagMap;

  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(TAG_LOCAL_STORAGE_KEY, JSON.stringify(newTagMap));
    }
  } catch {}
  notifySeoListeners();

  try {
    await updateDoc(SEO_DOC_REF(), {
      [`tags.${tagSlug}`]: deleteField(),
      updatedAt: new Date().toISOString(),
      updatedBy: userEmail || 'Administrator',
    });
  } catch {
    try {
      await setDoc(
        SEO_DOC_REF(),
        {
          tags: newTagMap,
          updatedAt: new Date().toISOString(),
          updatedBy: userEmail || 'Administrator',
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/seo');
      throw error;
    }
  }
}

/**
 * React hook to access and manage page SEO settings.
 */
export function usePageSeo(pageId?: string) {
  const [seoMap, setSeoMap] = useState<PageSeoMap>(cachedPageSeo);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = subscribeToPageSeoSettings((map) => {
      setSeoMap(map);
      setLoading(false);
    });
    return unsub;
  }, []);

  const currentSeo = pageId ? (seoMap[pageId] || DEFAULT_PAGE_SEO[pageId] || DEFAULT_PAGE_SEO.main) : undefined;

  const saveSeo = async (targetPageId: string, data: Partial<PageSeoConfig>, userEmail?: string) => {
    await savePageSeoConfig(targetPageId, data, userEmail);
  };

  const resetSeo = async (targetPageId: string, userEmail?: string) => {
    await resetPageSeoToDefault(targetPageId, userEmail);
  };

  return {
    seoMap,
    currentSeo,
    loading,
    saveSeo,
    resetSeo,
  };
}

/**
 * React hook to access and manage per-tag (/oznaka/:slug) SEO settings.
 */
export function useTagSeo(rawTag?: string) {
  const [seoMap, setSeoMap] = useState<PageSeoMap>(cachedPageSeo);
  const [tagSeoMap, setTagSeoMap] = useState<TagSeoMap>(cachedTagSeo);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubPages = subscribeToPageSeoSettings((pages) => {
      setSeoMap(pages);
      setLoading(false);
    });
    const unsubTags = subscribeToTagSeoSettings((tags) => {
      setTagSeoMap(tags);
      setLoading(false);
    });
    return () => {
      unsubPages();
      unsubTags();
    };
  }, []);

  const resolvedTagSeo = resolveTagSeoConfig(rawTag || '', seoMap, tagSeoMap);

  return {
    tagSeoMap,
    resolvedTagSeo,
    loading,
    saveTagSeo: saveTagSeoConfig,
    deleteTagSeo: deleteTagSeoConfig,
  };
}

/**
 * Real-time listener for per-city weather SEO overrides (/vreme/:citySlug).
 */
export function subscribeToWeatherSeoSettings(
  callback: (weatherMap: WeatherCitySeoMap) => void
): () => void {
  const wrapper = (payload: SeoSnapshotPayload) => callback(payload.weather);
  seoListeners.add(wrapper);
  ensureSharedSeoSubscription();
  callback(cachedWeatherSeo);

  return () => {
    seoListeners.delete(wrapper);
    if (seoListeners.size === 0 && sharedSeoUnsub) {
      sharedSeoUnsub();
      sharedSeoUnsub = null;
    }
  };
}

/**
 * Saves custom SEO settings for a specific weather town page (/vreme/:citySlug) into Firestore settings/seo.
 */
export async function saveWeatherCitySeoConfig(
  city: { slug: string; name: string; region?: string; inPhrase?: string; forPhrase?: string },
  config: Partial<WeatherCitySeoConfig>,
  userEmail?: string
): Promise<WeatherCitySeoConfig> {
  const citySlug = slugify(city.slug || city.name);
  if (!citySlug) {
    throw new Error('Neveljaven kraj za shranjevanje SEO nastavitev.');
  }

  const base = resolveWeatherCitySeoConfig(city, cachedPageSeo, cachedWeatherSeo);
  const updated: WeatherCitySeoConfig = {
    slug: citySlug,
    cityName: (config.cityName ?? base.cityName ?? city.name).trim(),
    region: (config.region ?? base.region ?? city.region ?? 'Slovenija').trim(),
    h1: (config.h1 ?? base.h1).trim(),
    h2: (config.h2 ?? base.h2).trim(),
    metaTitle: (config.metaTitle ?? base.metaTitle).trim(),
    metaDescription: (config.metaDescription ?? base.metaDescription).trim(),
    metaKeywords: (config.metaKeywords ?? base.metaKeywords ?? '').trim(),
    ogImage: (config.ogImage ?? base.ogImage ?? '/favicon.png').trim() || '/favicon.png',
    ...(config.canonicalUrl?.trim() ? { canonicalUrl: config.canonicalUrl.trim() } : {}),
    updatedAt: new Date().toISOString(),
    updatedBy: userEmail || 'Administrator',
  };

  const newWeatherMap: WeatherCitySeoMap = {
    ...cachedWeatherSeo,
    [citySlug]: updated,
  };

  cachedWeatherSeo = newWeatherMap;
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(WEATHER_LOCAL_STORAGE_KEY, JSON.stringify(newWeatherMap));
    }
  } catch {}
  notifySeoListeners();

  try {
    await setDoc(
      SEO_DOC_REF(),
      {
        weather: newWeatherMap,
        updatedAt: new Date().toISOString(),
        updatedBy: userEmail || 'Administrator',
      },
      { merge: true }
    );
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/seo');
    throw error;
  }
}

/**
 * Deletes a custom per-city weather SEO override so the town page falls back to the weather-city template.
 */
export async function deleteWeatherCitySeoConfig(
  citySlugOrName: string,
  userEmail?: string
): Promise<void> {
  const citySlug = slugify(citySlugOrName);
  if (!citySlug) return;

  const newWeatherMap: WeatherCitySeoMap = { ...cachedWeatherSeo };
  delete newWeatherMap[citySlug];
  cachedWeatherSeo = newWeatherMap;

  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(WEATHER_LOCAL_STORAGE_KEY, JSON.stringify(newWeatherMap));
    }
  } catch {}
  notifySeoListeners();

  try {
    await updateDoc(SEO_DOC_REF(), {
      [`weather.${citySlug}`]: deleteField(),
      updatedAt: new Date().toISOString(),
      updatedBy: userEmail || 'Administrator',
    });
  } catch {
    try {
      await setDoc(
        SEO_DOC_REF(),
        {
          weather: newWeatherMap,
          updatedAt: new Date().toISOString(),
          updatedBy: userEmail || 'Administrator',
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/seo');
      throw error;
    }
  }
}

/**
 * React hook to access and manage per-city weather (/vreme/:citySlug) SEO settings.
 */
export function useWeatherCitySeo() {
  const [seoMap, setSeoMap] = useState<PageSeoMap>(cachedPageSeo);
  const [weatherSeoMap, setWeatherSeoMap] = useState<WeatherCitySeoMap>(cachedWeatherSeo);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubPages = subscribeToPageSeoSettings((pages) => {
      setSeoMap(pages);
      setLoading(false);
    });
    const unsubWeather = subscribeToWeatherSeoSettings((weather) => {
      setWeatherSeoMap(weather);
      setLoading(false);
    });
    return () => {
      unsubPages();
      unsubWeather();
    };
  }, []);

  return {
    seoMap,
    weatherSeoMap,
    loading,
    saveWeatherSeo: saveWeatherCitySeoConfig,
    deleteWeatherSeo: deleteWeatherCitySeoConfig,
  };
}

/**
 * Real-time listener for per-source RSS news SEO overrides (/novice/:sourceSlug).
 */
export function subscribeToNewsSourceSeoSettings(
  callback: (newsSourceMap: NewsSourceSeoMap) => void
): () => void {
  const wrapper = (payload: SeoSnapshotPayload) => callback(payload.newsSources);
  seoListeners.add(wrapper);
  ensureSharedSeoSubscription();
  callback(cachedNewsSourceSeo);

  return () => {
    seoListeners.delete(wrapper);
    if (seoListeners.size === 0 && sharedSeoUnsub) {
      sharedSeoUnsub();
      sharedSeoUnsub = null;
    }
  };
}

/**
 * Saves custom SEO settings for a specific RSS news source page (/novice/:sourceSlug) into Firestore settings/seo.
 */
export async function saveNewsSourceSeoConfig(
  source: { slug: string; name: string; id?: string },
  config: Partial<NewsSourceSeoConfig>,
  userEmail?: string
): Promise<NewsSourceSeoConfig> {
  const sourceSlug = slugify(source.slug || source.name || source.id || '');
  if (!sourceSlug) {
    throw new Error('Neveljaven RSS vir za shranjevanje SEO nastavitev.');
  }

  const base = resolveNewsSourceSeoConfig(source, cachedPageSeo, cachedNewsSourceSeo);
  const updated: NewsSourceSeoConfig = {
    slug: sourceSlug,
    sourceName: (config.sourceName ?? base.sourceName ?? source.name).trim(),
    ...(source.id || config.feedId ? { feedId: config.feedId || source.id } : {}),
    h1: (config.h1 ?? base.h1).trim(),
    h2: (config.h2 ?? base.h2).trim(),
    metaTitle: (config.metaTitle ?? base.metaTitle).trim(),
    metaDescription: (config.metaDescription ?? base.metaDescription).trim(),
    metaKeywords: (config.metaKeywords ?? base.metaKeywords ?? '').trim(),
    ogImage: (config.ogImage ?? base.ogImage ?? '/favicon.png').trim() || '/favicon.png',
    ...(config.canonicalUrl?.trim() ? { canonicalUrl: config.canonicalUrl.trim() } : {}),
    updatedAt: new Date().toISOString(),
    updatedBy: userEmail || 'Administrator',
  };

  const newMap: NewsSourceSeoMap = {
    ...cachedNewsSourceSeo,
    [sourceSlug]: updated,
  };

  cachedNewsSourceSeo = newMap;
  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(NEWS_SOURCES_LOCAL_STORAGE_KEY, JSON.stringify(newMap));
    }
  } catch {}
  notifySeoListeners();

  try {
    await setDoc(
      SEO_DOC_REF(),
      {
        newsSources: newMap,
        updatedAt: new Date().toISOString(),
        updatedBy: userEmail || 'Administrator',
      },
      { merge: true }
    );
    return updated;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'settings/seo');
    throw error;
  }
}

/**
 * Deletes a custom per-source RSS news SEO override so the page falls back to the news-source template.
 */
export async function deleteNewsSourceSeoConfig(
  sourceSlugOrName: string,
  userEmail?: string
): Promise<void> {
  const sourceSlug = slugify(sourceSlugOrName);
  if (!sourceSlug) return;

  const newMap: NewsSourceSeoMap = { ...cachedNewsSourceSeo };
  delete newMap[sourceSlug];
  cachedNewsSourceSeo = newMap;

  try {
    if (typeof window !== 'undefined') {
      localStorage.setItem(NEWS_SOURCES_LOCAL_STORAGE_KEY, JSON.stringify(newMap));
    }
  } catch {}
  notifySeoListeners();

  try {
    await updateDoc(SEO_DOC_REF(), {
      [`newsSources.${sourceSlug}`]: deleteField(),
      updatedAt: new Date().toISOString(),
      updatedBy: userEmail || 'Administrator',
    });
  } catch {
    try {
      await setDoc(
        SEO_DOC_REF(),
        {
          newsSources: newMap,
          updatedAt: new Date().toISOString(),
          updatedBy: userEmail || 'Administrator',
        },
        { merge: true }
      );
    } catch (error) {
      handleFirestoreError(error, OperationType.WRITE, 'settings/seo');
      throw error;
    }
  }
}

/**
 * React hook to access and manage per-source RSS news (/novice/:sourceSlug) SEO settings.
 */
export function useNewsSourceSeo() {
  const [seoMap, setSeoMap] = useState<PageSeoMap>(cachedPageSeo);
  const [newsSourceSeoMap, setNewsSourceSeoMap] = useState<NewsSourceSeoMap>(cachedNewsSourceSeo);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubPages = subscribeToPageSeoSettings((pages) => {
      setSeoMap(pages);
      setLoading(false);
    });
    const unsubNewsSources = subscribeToNewsSourceSeoSettings((map) => {
      setNewsSourceSeoMap(map);
      setLoading(false);
    });
    return () => {
      unsubPages();
      unsubNewsSources();
    };
  }, []);

  return {
    seoMap,
    newsSourceSeoMap,
    loading,
    saveNewsSourceSeo: saveNewsSourceSeoConfig,
    deleteNewsSourceSeo: deleteNewsSourceSeoConfig,
  };
}
