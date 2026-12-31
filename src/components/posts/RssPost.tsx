import React from "react";
import { ShareMenu } from "../ShareMenu";
import { BookmarkButton } from "../BookmarkButton";
import { LikeButton } from "../LikeButton";
import { Rss, ExternalLink, Clock } from 'lucide-react';
import { formatSlovenianDate, formatFullSlovenianDateTime } from "../../utils/dateUtils";
import { handleImageFallbackError, getActiveFallbackImage } from "../../services/portalSettingsService";
import { buildNewsUrl, navigateApp } from "../../utils/urlUtils";
import { findRssSourceBySlug, getRssSourceSlug } from "../../data/rssNewsSources";
import { getAdminRssFeeds } from "../../services/rssService";
import { useOutboundCardMetrics } from "../../services/postMetricsService";
import { useExternalLikeCount } from "../../services/likeCountsService";
import { OutboundMetricsCounter } from "../common/OutboundMetricsCounter";

interface RssPostProps {
  id?: string;
  feedId?: string;
  title?: string;
  link?: string;
  description?: string;
  sourceName?: string;
  pubDate?: string;
  thumbnail?: string;
  likesCount?: number;
  lovesCount?: number;
  dislikesCount?: number;
  sharesCount?: number;
}

export const RssPost: React.FC<RssPostProps> = ({ 
  id = "default",
  feedId,
  title = "Cene življenjskih potrebščin v februarju zmernejše, letna inflacija na 1,8 odstotka",
  link = "https://www.rtvslo.si",
  description = "Statistični urad RS (SURS) poroča o umiritvi cen hrane in brezalkoholnih pijač, medtem ko se cene storitev še naprej krepijo s povprečno 3,2-odstotno letno rastjo.",
  sourceName = "RTV Slovenija",
  pubDate = "pred 35 min",
  thumbnail = "https://lh3.googleusercontent.com/aida-public/AB6AXuBwa3x1j5cEF-Q5lqAuTCNRDeCuUWlx07IL-SE9-c3bPNgf9mqKgoqSLqpi74z2tdnR_H1fDvgOsdbWrxsVpt5XBs9keJPGcD-RdiK80jklKPkTFRKen6kXVuTB_aaEDFw2RgOW2jFy3xwfMgT4P_HXw1S06uG0DJ59rQcK_T65fjqdl8nJT0EvOmjASY8u2InfluMhuWH9Z_ZLH2mgKmPNZx4N5kegWcqZdfGFfV67CDd9WIGh7qpl",
  likesCount = 0,
  lovesCount = 0,
  dislikesCount = 0,
  sharesCount = 0,
}) => {
  
  // Format the date to local Slovenian time (Europe/Ljubljana)
  const displayDate = formatSlovenianDate(pubDate);
  const fullDateTime = formatFullSlovenianDateTime(pubDate);

  // Stripping HTML from description
  const cleanDescription = description.replace(/<\/?[^>]+(>|$)/g, "");

  const [imgError, setImgError] = React.useState(false);
  const [resolvedThumbnail, setResolvedThumbnail] = React.useState<string | undefined>(thumbnail);

  React.useEffect(() => {
    if (thumbnail) {
      setResolvedThumbnail(thumbnail);
      return;
    }

    if (!thumbnail && link && (link.includes('maribor24.si') || (sourceName && sourceName.toLowerCase().includes('maribor')))) {
      const cacheKey = `cached_og_${link}`;
      try {
        const stored = sessionStorage.getItem(cacheKey);
        if (stored) {
          setResolvedThumbnail(stored);
          return;
        }
      } catch {}

      let isMounted = true;
      const fetchOg = async () => {
        const endpoints = [
          `/api/rss/image?url=${encodeURIComponent(link)}`,
          `/.netlify/functions/rss-image?url=${encodeURIComponent(link)}`
        ];

        for (const ep of endpoints) {
          try {
            const controller = new AbortController();
            const timer = setTimeout(() => controller.abort(), 4000);
            const res = await fetch(ep, { signal: controller.signal });
            clearTimeout(timer);
            if (res.ok) {
              const data = await res.json();
              if (data && data.image) {
                if (isMounted) {
                  setResolvedThumbnail(data.image);
                  try {
                    sessionStorage.setItem(cacheKey, data.image);
                  } catch {}
                }
                break;
              }
            }
          } catch {}
        }
      };

      fetchOg();
      return () => { isMounted = false; };
    }
  }, [thumbnail, link, sourceName]);

  const sourceInitial = sourceName ? sourceName.substring(0, 3).toUpperCase() : "RSS";

  const domain = React.useMemo(() => {
    try {
      return new URL(link || '').hostname;
    } catch (e) {
      return '';
    }
  }, [link]);
  
  const faviconUrl = domain ? `https://www.google.com/s2/favicons?domain=${domain}&sz=64` : '';

  const sourceUrl = React.useMemo(() => {
    const feeds = getAdminRssFeeds();
    const matched =
      (feedId ? findRssSourceBySlug(feedId, feeds) : undefined) ||
      (sourceName ? findRssSourceBySlug(sourceName, feeds) : undefined);
    const slug = matched?.slug || getRssSourceSlug({ name: sourceName, id: feedId });
    return slug ? buildNewsUrl(slug) : '/novice';
  }, [feedId, sourceName]);

  const handleSourceClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) return;
    e.preventDefault();
    e.stopPropagation();
    navigateApp(sourceUrl);
  };

  const sourceAriaLabel = sourceName ? `Vse novice vira ${sourceName}` : 'Vse novice';

  const {
    ref: cardRef,
    impressionsCount,
    clicksCount,
    recordClick: recordOutboundClick,
  } = useOutboundCardMetrics({
    id,
    type: 'news',
    url: link,
    enabled: Boolean(link && link.startsWith('http')),
  });

  const sharedLikesCount = useExternalLikeCount({
    id,
    type: 'news',
    url: link,
    enabled: Boolean(id),
  });

  return (
    <article ref={cardRef} className="px-3 sm:px-4 py-3.5 bg-white hover:bg-surface-container-low/50 transition-colors flex items-start gap-3">
      <a
        href={sourceUrl}
        onClick={handleSourceClick}
        aria-label={sourceAriaLabel}
        title={sourceAriaLabel}
        className="w-10 h-10 rounded-full bg-surface-container border border-outline-variant/60 flex items-center justify-center font-bold text-[11px] text-on-surface-variant overflow-hidden shrink-0 hover:opacity-85 transition-opacity mt-0.5"
      >
        {!imgError && faviconUrl ? (
          <img src={faviconUrl} alt={sourceName} width={40} height={40} loading="lazy" decoding="async" className="w-full h-full object-cover" onError={() => setImgError(true)} />
        ) : (
          sourceInitial
        )}
      </a>

      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap text-[13px] leading-tight min-w-0">
            <a
              href={sourceUrl}
              onClick={handleSourceClick}
              title={sourceAriaLabel}
              className="font-bold text-on-surface hover:underline truncate"
            >
              {sourceName}
            </a>
            <span className="text-outline-variant" aria-hidden="true">·</span>
            <span className="text-on-surface-variant whitespace-nowrap" title={fullDateTime || displayDate}>{displayDate}</span>
          </div>
        </div>

        <a
          href={link}
          rel="noopener noreferrer"
          target="_blank"
          onClick={recordOutboundClick}
          className="group/rss flex flex-col sm:flex-row gap-3 items-start rounded-2xl border border-outline-variant/80 overflow-hidden bg-white hover:bg-surface-container-low/40 transition-colors"
        >
          {(resolvedThumbnail || getActiveFallbackImage(true, 'news')) && (
            <div className="w-full sm:w-40 sm:shrink-0 bg-surface-container-low overflow-hidden flex items-center justify-center sm:self-stretch">
              <img 
                className="w-full h-auto block" 
                src={resolvedThumbnail || getActiveFallbackImage(true, 'news')!} 
                alt={title} 
                loading="lazy"
                decoding="async"
                onError={handleImageFallbackError} 
              />
            </div>
          )}
          <div className="flex-1 min-w-0 p-3 flex flex-col justify-between gap-1.5">
            <h3 className="text-[15px] font-semibold text-on-surface leading-snug group-hover/rss:text-primary transition-colors line-clamp-2">
              {title}
            </h3>
            {cleanDescription && (
              <p className="text-[13px] text-on-surface-variant line-clamp-2 leading-snug">
                {cleanDescription}
              </p>
            )}
            <span className="inline-flex items-center gap-1 text-[12px] font-medium text-primary mt-0.5">
              <span>Preberi na viru</span>
              <ExternalLink className="w-3 h-3" aria-hidden="true" />
            </span>
          </div>
        </a>

        <div className="flex items-center justify-between gap-2 pt-0.5 flex-nowrap">
          <div className="flex items-center gap-1 min-w-0">
            <LikeButton
              id={id}
              targetType="news"
              targetUrl={link}
              initialLikesCount={Math.max(likesCount, sharedLikesCount)}
              itemTitle={title}
              showCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              className="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-rose-500 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <ShareMenu
              id={id}
              url={link}
              type="news"
              title={title}
              description={description}
              imageUrl={resolvedThumbnail || thumbnail}
              category="Novice"
              author={sourceName}
              date={displayDate}
              showCount={true}
              inlineCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              initialSharesCount={sharesCount}
              buttonClassName="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <BookmarkButton
              id={id}
              iconClassName="w-3.5 h-3.5"
              className="h-7 w-7 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
              data={{ title, link, description, sourceName, pubDate, thumbnail: resolvedThumbnail || thumbnail, type: 'news', category: 'news' }}
            />
          </div>
          {link && link.startsWith('http') && (
            <OutboundMetricsCounter
              impressionsCount={impressionsCount}
              clicksCount={clicksCount}
            />
          )}
        </div>
      </div>
    </article>
  );
};
