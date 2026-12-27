import { useEffect, useState } from 'react';
import {
  Rss,
  Copy,
  Check,
  ExternalLink,
  BookOpen,
  Store,
  CalendarDays,
  Percent,
  Network,
  Newspaper,
  Layers,
  Clock,
  SlidersHorizontal,
} from 'lucide-react';
import { PORTAL_RSS_FEEDS, type SiteRssFeedType } from '../utils/rssFeedGenerator';
import { updatePageSeo } from '../utils/seoUtils';

interface FeedStatusItem {
  id: SiteRssFeedType;
  title: string;
  shortTitle: string;
  description: string;
  path: string;
  altPath: string;
  channelLink: string;
  url: string;
  canonicalUrl: string;
  itemCount?: number;
  lastUpdated?: string | null;
}

const FEED_ICONS: Record<SiteRssFeedType, typeof Rss> = {
  all: Layers,
  blog: BookOpen,
  ads: Store,
  events: CalendarDays,
  deals: Percent,
  directory: Network,
  news: Newspaper,
};

function formatLastUpdated(iso?: string | null): string {
  if (!iso) return '';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return '';
  try {
    return new Intl.DateTimeFormat('sl-SI', {
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    }).format(date);
  } catch {
    return date.toLocaleDateString('sl-SI');
  }
}

export function RssFeedsPage() {
  const origin = typeof window !== 'undefined' ? window.location.origin : 'https://portalko.net';
  const [feeds, setFeeds] = useState<FeedStatusItem[]>(() =>
    PORTAL_RSS_FEEDS.map((def) => ({
      ...def,
      url: `${origin}${def.path}`,
      canonicalUrl: `https://portalko.net${def.path}`,
    }))
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [limit, setLimit] = useState<number>(30);
  const [categoryFilter, setCategoryFilter] = useState<string>('');
  const [customFeedId, setCustomFeedId] = useState<SiteRssFeedType>('all');

  useEffect(() => {
    updatePageSeo({
      title: 'RSS viri portala Portalko – Naročite se na objave | Portalko',
      description:
        'Spremljajte najnovejše blog objave, male oglase, dogodke, akcije in vnose v spletni imenik portala Portalko.net prek standardnih RSS 2.0 virov.',
      keywords:
        'RSS, RSS viri, RSS feed, Portalko RSS, XML feed, Feedly, Inoreader, novice, mali oglasi, dogodki, akcije',
      canonicalUrl: `${origin}/rss-viri`,
    });
  }, [origin]);

  useEffect(() => {
    let cancelled = false;
    const loadFeeds = async () => {
      try {
        const res = await fetch('/api/rss/feeds');
        if (!res.ok) throw new Error('Failed to load RSS feed stats');
        const data = await res.json();
        if (!cancelled && Array.isArray(data?.feeds) && data.feeds.length > 0) {
          setFeeds(data.feeds);
        }
      } catch {
        // Keep static catalog defaults when stats endpoint is unavailable
      } finally {
        if (!cancelled) setIsLoading(false);
      }
    };
    loadFeeds();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleCopy = async (id: string, url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      const input = document.createElement('input');
      input.value = url;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopiedId(id);
      window.setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    }
  };

  const selectedCustomDef = feeds.find((f) => f.id === customFeedId) || feeds[0];
  const customQueryParams = new URLSearchParams();
  if (limit !== 60) customQueryParams.set('limit', String(limit));
  if (categoryFilter.trim()) customQueryParams.set('category', categoryFilter.trim());
  const customQueryStr = customQueryParams.toString();
  const customFeedUrl = `${origin}${selectedCustomDef.path}${customQueryStr ? `?${customQueryStr}` : ''}`;

  return (
    <div className="flex flex-col gap-space-md w-full">
      {/* Header card */}
      <section className="bg-surface-container-lowest rounded-2xl border border-surface-container/60 p-5 sm:p-6 shadow-xs">
        <div className="flex items-start gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-primary/10 text-primary flex items-center justify-center shrink-0">
            <Rss className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <h1 className="font-headline-lg text-2xl sm:text-3xl font-extrabold text-on-surface tracking-tight leading-tight">
              RSS viri Portalko
            </h1>
            <p className="text-sm sm:text-base text-on-surface-variant mt-1.5 leading-relaxed">
              Naročite se na samodejno posodobljene RSS 2.0 vire za vse rubrike portala. Združljivi so z vsemi bralniki (Feedly, Inoreader, NetNewsWire, Thunderbird) in zunanjimi agregatorji.
            </p>
          </div>
        </div>
      </section>

      {/* Feeds grid */}
      <section aria-label="Seznam RSS virov" className="grid grid-cols-1 md:grid-cols-2 gap-space-md">
        {feeds.map((feed) => {
          const Icon = FEED_ICONS[feed.id] || Rss;
          const isCopied = copiedId === feed.id;
          const updatedLabel = formatLastUpdated(feed.lastUpdated);

          return (
            <article
              key={feed.id}
              className="bg-surface-container-lowest rounded-2xl border border-surface-container/60 p-5 flex flex-col gap-3 shadow-xs hover:border-primary/40 transition-colors"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-9 h-9 rounded-xl bg-surface-container-low text-primary flex items-center justify-center shrink-0">
                    <Icon className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div className="min-w-0">
                    <h2 className="font-headline-sm text-base font-bold text-on-surface truncate">
                      {feed.shortTitle}
                    </h2>
                    <div className="flex items-center gap-2 text-xs text-outline">
                      {typeof feed.itemCount === 'number' ? (
                        <span>
                          {feed.itemCount}{' '}
                          {feed.itemCount === 1 ? 'objava' : feed.itemCount === 2 ? 'objavi' : feed.itemCount === 3 || feed.itemCount === 4 ? 'objave' : 'objav'}
                        </span>
                      ) : isLoading ? (
                        <span>Nalaganje…</span>
                      ) : null}
                      {updatedLabel && (
                        <>
                          <span aria-hidden="true">•</span>
                          <span className="inline-flex items-center gap-1 truncate">
                            <Clock className="w-3 h-3 shrink-0" aria-hidden="true" />
                            {updatedLabel}
                          </span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
              </div>

              <p className="text-sm text-on-surface-variant leading-relaxed flex-1">
                {feed.description}
              </p>

              <div className="rounded-xl bg-surface-container-low px-3 py-2 text-xs font-mono text-on-surface truncate border border-surface-container/60">
                {feed.url}
              </div>

              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => handleCopy(feed.id, feed.url)}
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer flex-1"
                >
                  {isCopied ? (
                    <>
                      <Check className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Kopirano</span>
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Kopiraj povezavo</span>
                    </>
                  )}
                </button>
                <a
                  href={feed.path}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container-low text-on-surface text-xs font-semibold hover:bg-surface-container transition-colors border border-surface-container/60"
                >
                  <span>Odpri XML</span>
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </a>
              </div>
            </article>
          );
        })}
      </section>

      {/* Custom filter builder */}
      <section className="bg-surface-container-lowest rounded-2xl border border-surface-container/60 p-5 sm:p-6 flex flex-col gap-4 shadow-xs">
        <div className="flex items-center gap-2">
          <SlidersHorizontal className="w-4 h-4 text-primary" aria-hidden="true" />
          <h2 className="font-headline-sm text-base font-bold text-on-surface">
            Prilagojen RSS vir (filter in število objav)
          </h2>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="flex flex-col gap-1">
            <label htmlFor="rss-custom-feed" className="text-xs font-semibold text-on-surface-variant">
              Rubrika
            </label>
            <select
              id="rss-custom-feed"
              value={customFeedId}
              onChange={(e) => setCustomFeedId(e.target.value as SiteRssFeedType)}
              className="px-3 py-2 rounded-xl bg-surface-container-low border border-surface-container text-sm text-on-surface focus:outline-none focus:border-primary"
            >
              {feeds.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.shortTitle}
                </option>
              ))}
            </select>
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="rss-custom-category" className="text-xs font-semibold text-on-surface-variant">
              Kategorija ali oznaka (neobvezno)
            </label>
            <input
              id="rss-custom-category"
              type="text"
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value)}
              placeholder="npr. Turizem, Ljubljana…"
              className="px-3 py-2 rounded-xl bg-surface-container-low border border-surface-container text-sm text-on-surface focus:outline-none focus:border-primary"
            />
          </div>

          <div className="flex flex-col gap-1">
            <label htmlFor="rss-custom-limit" className="text-xs font-semibold text-on-surface-variant">
              Največ objav ({limit})
            </label>
            <input
              id="rss-custom-limit"
              type="range"
              min={5}
              max={100}
              step={5}
              value={limit}
              onChange={(e) => setLimit(Number(e.target.value))}
              className="mt-2 accent-primary"
            />
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2">
          <div className="flex-1 min-w-0 rounded-xl bg-surface-container-low px-3.5 py-2.5 text-xs font-mono text-on-surface truncate border border-surface-container/60">
            {customFeedUrl}
          </div>
          <button
            type="button"
            onClick={() => handleCopy('custom', customFeedUrl)}
            className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-primary text-on-primary text-xs font-bold hover:opacity-90 transition-opacity cursor-pointer shrink-0"
          >
            {copiedId === 'custom' ? (
              <>
                <Check className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Kopirano</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                <span>Kopiraj URL</span>
              </>
            )}
          </button>
        </div>
      </section>

      {/* Brief usage guide */}
      <section className="bg-surface-container-low rounded-2xl border border-surface-container p-5 text-sm text-on-surface-variant leading-relaxed">
        <h2 className="font-headline-sm text-sm font-bold text-on-surface mb-2">
          Kako uporabljati RSS vire?
        </h2>
        <p>
          Kliknite <strong>Kopiraj povezavo</strong> pri izbrani rubriki in jo prilepite v svoj RSS bralnik ali sistem za samodejno objavljanje. Vsi viri se posodabljajo sproti takoj po objavi ali spremembi vsebine na portalu ter vključujejo polno vsebino, kategorije, avtorja in slike.
        </p>
      </section>
    </div>
  );
}
