import { useState, useEffect } from 'react';
import { Rss, Search, ChevronDown, RefreshCw, ExternalLink, ShieldCheck, Clock, AlertCircle } from 'lucide-react';
import { RssPost } from './posts/RssPost';
import { NewsFeedSkeletonList } from './posts/RssPostSkeleton';
import { matchesSearchAndCategory } from '../utils/searchUtils';
import { 
  fetchRealRssNewsWithRetry, 
  getCachedRssNews, 
  getAdminRssFeeds, 
  RealNewsItem, 
  RssFeedConfig 
} from '../services/rssService';
import { usePageSeo, useNewsSourceSeo, resolveNewsSourceSeoConfig } from '../services/seoSettingsService';
import { getRssSourceSlug, findRssSourceBySlug } from '../data/rssNewsSources';
import { buildNewsUrl, slugify } from '../utils/urlUtils';
import { updatePageSeo } from '../utils/seoUtils';
import { formatDailyUpdatedLabel } from '../utils/dateUtils';
import { getFeedCardAnimationClass } from '../utils/animationUtils';
import { PromotedCrossFeedSection } from './common/PromotedCrossFeedSection';
import type { PostDetailTarget } from '../types';

interface NewsFeedProps {
  onViewChange: (view: 'main') => void;
  searchQuery?: string;
  sourceSlug?: string;
  onSelectSource?: (sourceSlug?: string) => void;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
}

export function NewsFeed({
  onViewChange,
  searchQuery = '',
  sourceSlug,
  onSelectSource,
  onNavigatePost,
  onTagClick,
}: NewsFeedProps) {
  const { currentSeo, seoMap } = usePageSeo('news');
  const { newsSourceSeoMap } = useNewsSourceSeo();
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [rssItems, setRssItems] = useState<RealNewsItem[]>(() => getCachedRssNews());
  const [allConfiguredFeeds, setAllConfiguredFeeds] = useState<RssFeedConfig[]>(() => getAdminRssFeeds());
  const [activeFeeds, setActiveFeeds] = useState<RssFeedConfig[]>(() => getAdminRssFeeds().filter(f => f.active));
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [hasLoaded, setHasLoaded] = useState(() => getCachedRssNews().length > 0);
  const [retryAttempt, setRetryAttempt] = useState<number>(0);
  const [isUsingFallbackCache, setIsUsingFallbackCache] = useState<boolean>(false);

  const loadFeeds = async (force: boolean = false) => {
    try {
      setIsRefreshing(true);
      setRetryAttempt(0);
      const configuredFeeds = getAdminRssFeeds();
      setAllConfiguredFeeds(configuredFeeds);
      setActiveFeeds(configuredFeeds.filter(f => f.active));

      // Automated fast retry mechanism (1 retry with 800ms delay)
      const result = await fetchRealRssNewsWithRetry({
        forceRefresh: force,
        maxRetries: 1,
        retryDelayMs: 800,
        onRetry: (attempt) => {
          setRetryAttempt(attempt);
        }
      });

      if (result.items && result.items.length > 0) {
        setRssItems(result.items);
        setIsUsingFallbackCache(result.isFromCache);
      } else {
        // Fallback to cached version if fetch returned nothing
        const cached = getCachedRssNews();
        if (cached && cached.length > 0) {
          setRssItems(cached);
          setIsUsingFallbackCache(true);
        }
      }
      setHasLoaded(true);
    } catch (err) {
      console.error('Error loading real RSS news:', err);
      // Fall back to cached version on error to guarantee users consistently see content
      const cached = getCachedRssNews();
      if (cached && cached.length > 0) {
        setRssItems(cached);
        setIsUsingFallbackCache(true);
      }
      setHasLoaded(true);
    } finally {
      setIsRefreshing(false);
      setRetryAttempt(0);
    }
  };

  useEffect(() => {
    loadFeeds(false);

    const handleUpdate = () => {
      loadFeeds(true);
    };

    window.addEventListener('rss_feeds_updated', handleUpdate);
    return () => window.removeEventListener('rss_feeds_updated', handleUpdate);
  }, []);

  const activeSource = sourceSlug
    ? findRssSourceBySlug(sourceSlug, allConfiguredFeeds)
    : undefined;
  const selectedSourceKey = activeSource ? activeSource.slug : 'all';

  const resolvedSourceSeo = activeSource
    ? resolveNewsSourceSeoConfig(activeSource, seoMap, newsSourceSeoMap)
    : undefined;

  const pageH1 = resolvedSourceSeo
    ? resolvedSourceSeo.h1
    : (currentSeo?.h1 || 'Aktualne novice v Sloveniji');
  const pageH2 = resolvedSourceSeo
    ? resolvedSourceSeo.h2
    : (currentSeo?.h2 || 'Sveže novice iz osrednjih slovenskih medijev in preverjenih RSS virov v živo po kategorijah');

  // Reset pagination when switching RSS source route
  useEffect(() => {
    setPage(1);
  }, [sourceSlug]);

  const latestNewsFreshnessIso = formatDailyUpdatedLabel(rssItems[0]?.pubDate).iso;

  // Synchronize document SEO metadata, canonical URL, and JSON-LD for /novice and /novice/:sourceSlug
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const origin = window.location.origin;
    if (activeSource && resolvedSourceSeo) {
      const sourcePath = buildNewsUrl(activeSource.slug);
      const sourceUrl = `${origin}${sourcePath}`;
      const effectiveCanonical = resolvedSourceSeo.canonicalUrl || sourceUrl;
      updatePageSeo({
        title: resolvedSourceSeo.metaTitle,
        description: resolvedSourceSeo.metaDescription,
        keywords: resolvedSourceSeo.metaKeywords,
        image: resolvedSourceSeo.ogImage || '/favicon.png',
        url: sourceUrl,
        canonicalUrl: effectiveCanonical,
        type: 'website',
        modifiedTime: latestNewsFreshnessIso,
        robots: 'index, follow',
        jsonLd: {
          '@context': 'https://schema.org',
          '@graph': [
            {
              '@type': 'CollectionPage',
              url: effectiveCanonical,
              name: resolvedSourceSeo.metaTitle,
              description: resolvedSourceSeo.metaDescription,
              dateModified: latestNewsFreshnessIso,
              inLanguage: 'sl-SI',
            },
            {
              '@type': 'BreadcrumbList',
              itemListElement: [
                { '@type': 'ListItem', position: 1, name: 'Domov', item: `${origin}/` },
                { '@type': 'ListItem', position: 2, name: 'Novice', item: `${origin}/novice` },
                { '@type': 'ListItem', position: 3, name: resolvedSourceSeo.sourceName, item: effectiveCanonical },
              ],
            },
          ],
        },
      });
    } else {
      const newsUrl = `${origin}/novice`;
      const effectiveCanonical = currentSeo?.canonicalUrl || newsUrl;
      updatePageSeo({
        title: currentSeo?.metaTitle || 'Aktualne novice v Sloveniji – RSS viri v živo | Portalko',
        description:
          currentSeo?.metaDescription ||
          'Zadnje novice iz osrednjih slovenskih medijev in RSS virov v živo. Preverite aktualna dogajanja v Sloveniji in po svetu na portalu Portalko.',
        keywords: currentSeo?.metaKeywords,
        image: currentSeo?.ogImage || '/favicon.png',
        url: newsUrl,
        canonicalUrl: effectiveCanonical,
        type: 'website',
        modifiedTime: latestNewsFreshnessIso,
        robots: 'index, follow',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          url: effectiveCanonical,
          name: currentSeo?.metaTitle || 'Aktualne novice v Sloveniji – RSS viri v živo | Portalko',
          description:
            currentSeo?.metaDescription ||
            'Zadnje novice iz osrednjih slovenskih medijev in RSS virov v živo. Preverite aktualna dogajanja v Sloveniji in po svetu na portalu Portalko.',
          dateModified: latestNewsFreshnessIso,
          inLanguage: 'sl-SI',
        },
      });
    }
  }, [activeSource, resolvedSourceSeo, currentSeo, latestNewsFreshnessIso]);

  const handleSelectSourcePill = (slug: string) => {
    setPage(1);
    const nextSlug = slug === 'all' ? undefined : slug;
    if (onSelectSource) {
      onSelectSource(nextSlug);
    } else if (typeof window !== 'undefined') {
      const targetUrl = buildNewsUrl(nextSlug);
      window.history.pushState(null, '', targetUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  // Filter items based on active search and active RSS source page
  const filtered = rssItems.filter(item => {
    const textToMatch = `${item.title} ${item.description} ${item.sourceName} ${item.category || ''}`;
    const matchesSearch = matchesSearchAndCategory(textToMatch, 'news', searchQuery);

    if (!matchesSearch) return false;
    if (!activeSource) return true;

    const itemFeedId = (item.feedId || '').toLowerCase();
    const itemSourceSlug = slugify(item.sourceName || '');
    const itemSourceLower = (item.sourceName || '').toLowerCase();
    const targetNameLower = activeSource.name.toLowerCase();

    return (
      (Boolean(itemFeedId) && itemFeedId === activeSource.id.toLowerCase()) ||
      itemSourceSlug === activeSource.slug ||
      itemSourceLower === targetNameLower ||
      itemSourceLower.includes(targetNameLower)
    );
  });

  const PAGE_SIZE = 50;
  const currentLimit = page * PAGE_SIZE;
  const visibleNews = filtered.slice(0, currentLimit);
  const hasMore = currentLimit < filtered.length;

  const handleLoadMore = () => {
    setIsLoading(true);
    setTimeout(() => {
      setPage(prev => prev + 1);
      setIsLoading(false);
    }, 400);
  };

  return (
    <div className="flex flex-col">
      {/* Header section */}
      <div className="px-3 sm:px-4 py-3.5 bg-white/95 backdrop-blur-sm border-b border-outline-variant/60 flex flex-col gap-2.5 animate-feed-item">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex flex-col gap-0.5 flex-1 min-w-[220px]">
            <h1 className="text-[20px] font-bold text-on-surface tracking-tight flex items-center gap-2">
              <Rss className="w-5 h-5 text-primary shrink-0" />
              <span>{pageH1}</span>
            </h1>
            <h2 className="text-[13px] text-on-surface-variant">
              {pageH2}
            </h2>
          </div>
          <button 
            onClick={() => loadFeeds(true)}
            disabled={isRefreshing}
            className="flex-shrink-0 whitespace-nowrap px-3.5 py-1.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-[13px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
            title="Pridobi najnovejše objave iz vseh aktivnih RSS virov"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-primary ${isRefreshing ? 'animate-spin' : ''}`} />
            <span>
              {isRefreshing 
                ? (retryAttempt > 0 ? `Ponovno (${retryAttempt}/2)…` : 'Osvežujem…') 
                : 'Osveži'}
            </span>
          </button>
        </div>
      </div>

      {/* Sticky Active Sources Badges (SEO-friendly crawlable internal links) */}
      <div
        role="navigation"
        aria-label="Viri novic"
        className="relative lg:sticky lg:top-[104px] z-10 bg-white lg:bg-white/95 lg:backdrop-blur-md border-b border-outline-variant/80 px-3 sm:px-4 py-2"
      >
        <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar sm:flex-wrap text-xs text-outline">
          {activeFeeds.length === 0 ? (
            <span className="text-error font-medium">Ni aktivnih virov v nadzorni plošči</span>
          ) : (
            <>
              <a
                href={buildNewsUrl(undefined)}
                aria-current={selectedSourceKey === 'all' ? 'page' : undefined}
                onClick={(e) => {
                  e.preventDefault();
                  handleSelectSourcePill('all');
                }}
                className={`px-2.5 py-1 rounded-full font-medium text-[12px] transition-colors whitespace-nowrap shrink-0 ${
                  selectedSourceKey === 'all'
                    ? 'bg-on-surface text-white font-semibold'
                    : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Vse novice
              </a>
              {activeFeeds.map(feed => {
                const feedSlug = getRssSourceSlug(feed);
                const isCurrent = selectedSourceKey === feedSlug;
                return (
                  <a
                    key={feed.id}
                    href={buildNewsUrl(feedSlug)}
                    aria-current={isCurrent ? 'page' : undefined}
                    onClick={(e) => {
                      e.preventDefault();
                      handleSelectSourcePill(feedSlug);
                    }}
                    className={`px-2.5 py-1 rounded-full font-medium text-[12px] transition-colors whitespace-nowrap shrink-0 ${
                      isCurrent
                        ? 'bg-on-surface text-white font-semibold'
                        : 'bg-surface-container text-on-surface-variant hover:text-on-surface'
                    }`}
                  >
                    {feed.name}
                  </a>
                );
              })}
            </>
          )}
        </div>
      </div>

      {/* Fallback Cache Notification Banner */}
      {isUsingFallbackCache && visibleNews.length > 0 && (
        <div className="bg-amber-500/10 border border-amber-500/20 text-amber-800 dark:text-amber-200 rounded-xl px-4 py-2.5 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <Clock className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" />
            <span>Prikazana je shranjena različica novic (zunanja osvežitev je trenutno upočasnjena).</span>
          </div>
          <button
            onClick={() => loadFeeds(true)}
            disabled={isRefreshing}
            className="font-bold underline hover:no-underline cursor-pointer shrink-0 disabled:opacity-50"
          >
            {isRefreshing ? 'Prenašanje...' : 'Poskusi znova'}
          </button>
        </div>
      )}

      {/* Promoted posts from all categories targeting Novice */}
      <PromotedCrossFeedSection
        feedSection="news"
        onNavigatePost={onNavigatePost}
        onTagClick={onTagClick}
      />

      {/* 50 Real News Cards initially */}
      <div className="flex flex-col divide-y divide-outline-variant/75 border-b border-outline-variant/75">
        {rssItems.length === 0 && (isRefreshing || !hasLoaded) ? (
          <NewsFeedSkeletonList count={5} retryAttempt={retryAttempt} />
        ) : visibleNews.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 text-center text-outline border border-surface-container/50 flex flex-col items-center gap-3 animate-feed-item">
            <Rss className="w-8 h-8 text-outline/50" />
            <p className="font-headline-sm text-base font-bold text-on-surface">Ni najdenih novic</p>
            <p className="font-body-sm text-xs text-outline max-w-sm">
              {searchQuery || selectedSourceKey !== 'all'
                ? 'Za izbrane filtre ali iskalni niz trenutno ni zadetkov v prenesenih RSS novicah. Poskusite z drugim iskanjem ali osvežite vire.'
                : 'Povezava z zunanjimi viri trenutno ni na voljo.'}
            </p>
            <div className="flex items-center gap-2 mt-1">
              <button
                onClick={() => {
                  loadFeeds(true);
                }}
                disabled={isRefreshing}
                className="px-4 py-2 rounded-xl bg-primary text-on-primary font-label-md text-xs font-semibold shadow-xs flex items-center gap-2 cursor-pointer hover:bg-primary/90 transition-all disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshing ? 'animate-spin' : ''}`} />
                <span>
                  {isRefreshing 
                    ? (retryAttempt > 0 ? `Ponovni poskus (${retryAttempt}/2)...` : 'Prenašanje...') 
                    : 'Poskusi znova'}
                </span>
              </button>
              {(searchQuery || selectedSourceKey !== 'all') && (
                <button
                  onClick={() => handleSelectSourcePill('all')}
                  className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-xs font-semibold transition-all cursor-pointer"
                >
                  Prikaži vse novice
                </button>
              )}
            </div>
          </div>
        ) : (
          <>
            {isRefreshing && visibleNews.length > 0 && (
              <div className="p-3 rounded-xl bg-surface-container-low/70 border border-surface-container flex items-center justify-between text-xs text-on-surface-variant animate-pulse shadow-2xs">
                <div className="flex items-center gap-2">
                  <RefreshCw className="w-3.5 h-3.5 text-primary animate-spin" />
                  <span>
                    {retryAttempt > 0 
                      ? `Osveževanje novic... Ponovni poskus (${retryAttempt}/2)` 
                      : 'Pridobivanje novih novic iz RSS virov...'}
                  </span>
                </div>
                <span className="font-label-caps text-[10px] uppercase font-bold text-outline">
                  Posodabljanje
                </span>
              </div>
            )}
            {visibleNews.map((item, idx) => (
              <div
                key={`${selectedSourceKey}-rss-${item.id}-${idx}`}
                className={getFeedCardAnimationClass(idx, PAGE_SIZE)}
              >
                <RssPost
                  id={item.id}
                  feedId={item.feedId}
                  title={item.title}
                  link={item.link}
                  description={item.description}
                  pubDate={item.pubDate}
                  sourceName={item.sourceName}
                  thumbnail={item.thumbnail}
                />
              </div>
            ))}
          </>
        )}
      </div>

      {/* Load More Button */}
      {visibleNews.length > 0 && hasMore && (
        <div className="flex flex-col items-center justify-center gap-2 pt-2 pb-6">
          <button 
            onClick={handleLoadMore}
            disabled={isLoading}
            className="px-6 py-3 rounded-xl bg-surface-container-lowest hover:bg-surface-container-low border border-surface-container text-on-surface font-label-md text-sm font-semibold transition-all shadow-sm flex items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
          >
            {isLoading ? (
              <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
            ) : (
              <ChevronDown className="w-4 h-4 text-primary" />
            )}
            <span>{isLoading ? 'Nalaganje novic...' : `Naloži še ${PAGE_SIZE} novic`}</span>
          </button>
          <span className="font-body-sm text-xs text-outline">
            Prikazano {visibleNews.length} od {filtered.length} novic
          </span>
        </div>
      )}

      {visibleNews.length > 0 && !hasMore && (
        <div className="text-center py-4 font-body-sm text-xs text-outline border-t border-surface-container-low">
          Prikazane so vse pridobljene novice iz aktivnih virov ({filtered.length} novic).
        </div>
      )}
    </div>
  );
}
