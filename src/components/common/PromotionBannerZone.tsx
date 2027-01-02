import { useEffect, useState, useRef } from 'react';
import { ExternalLink, Sparkles, Megaphone, X, Play } from 'lucide-react';
import { PromotionBanner, BannerPosition } from '../../types';
import {
  subscribeToBanners,
  filterActiveBannersForPosition,
  recordBannerClick,
  recordBannerImpression
} from '../../services/bannerService';

interface PromotionBannerZoneProps {
  position: BannerPosition;
  className?: string;
  limit?: number;
  showSponsoredLabel?: boolean;
  viewportVisibility?: 'all' | 'mobile-only' | 'desktop-only';
}

function useIsDesktop(minWidthPx = 1024): boolean {
  const [isDesktop, setIsDesktop] = useState<boolean>(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return true;
    }
    return window.matchMedia(`(min-width: ${minWidthPx}px)`).matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
      return;
    }
    const mql = window.matchMedia(`(min-width: ${minWidthPx}px)`);
    const onChange = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    setIsDesktop(mql.matches);
    if (typeof mql.addEventListener === 'function') {
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    }
    mql.addListener(onChange);
    return () => mql.removeListener(onChange);
  }, [minWidthPx]);

  return isDesktop;
}

function getDismissStorageKey(position: BannerPosition, bannerId: string): string {
  return `portalko_dismissed_banner_${position}_${bannerId}`;
}

function isBannerDismissed(position: BannerPosition, bannerId: string): boolean {
  try {
    return sessionStorage.getItem(getDismissStorageKey(position, bannerId)) === '1';
  } catch {
    return false;
  }
}

function markBannerDismissed(position: BannerPosition, bannerId: string): void {
  try {
    sessionStorage.setItem(getDismissStorageKey(position, bannerId), '1');
  } catch {
    // Ignore storage errors
  }
}

/**
 * Dedicated sub-component for third-party HTML/JS banner code.
 * Ensures `<script>` elements in third-party snippets actually execute and render correctly.
 */
function CodeBannerEmbed({
  code,
  className = '',
  isVideoSlot = false,
  isCompactFloating = false
}: {
  code: string;
  className?: string;
  isVideoSlot?: boolean;
  isCompactFloating?: boolean;
}) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !code) return;

    container.innerHTML = code;

    const scripts = container.querySelectorAll('script');
    scripts.forEach((oldScript) => {
      const newScript = document.createElement('script');
      Array.from(oldScript.attributes).forEach((attr) => {
        newScript.setAttribute(attr.name, attr.value);
      });
      if (oldScript.innerHTML) {
        newScript.innerHTML = oldScript.innerHTML;
      }
      if (oldScript.parentNode) {
        oldScript.parentNode.replaceChild(newScript, oldScript);
      }
    });

    return () => {
      container.innerHTML = '';
    };
  }, [code]);

  return (
    <div
      ref={containerRef}
      className={`third-party-banner-container w-full max-w-full min-w-0 flex justify-center items-center rounded-xl [&_img]:max-w-full [&_iframe]:max-w-full [&_video]:max-w-full ${
        isVideoSlot
          ? 'overflow-hidden [&_iframe]:w-full [&_iframe]:aspect-video [&_iframe]:h-auto [&_iframe]:rounded-xl [&_video]:w-full [&_video]:h-auto [&_video]:max-h-[420px] [&_video]:rounded-xl'
          : isCompactFloating
          ? 'overflow-hidden max-h-[82px] [&_iframe]:max-h-[82px] [&_img]:max-h-[76px] [&_img]:w-auto'
          : 'overflow-visible'
      } ${className}`}
    />
  );
}

export function PromotionBannerZone({
  position,
  className = '',
  limit,
  showSponsoredLabel = true,
  viewportVisibility = 'all'
}: PromotionBannerZoneProps) {
  const isDesktop = useIsDesktop(1024);

  const isFloatingDesktop = position === 'floating_desktop';
  const isFloatingMobile = position === 'floating_mobile';
  const isFloating = isFloatingDesktop || isFloatingMobile;
  const isVideoAd = position === 'video_ad';
  const isLeaderboard = position === 'top_leaderboard' || position === 'footer_banner';

  const effectiveViewport = isFloatingDesktop
    ? 'desktop-only'
    : isFloatingMobile
    ? 'mobile-only'
    : viewportVisibility;

  const shouldRenderForViewport =
    effectiveViewport === 'all' ||
    (effectiveViewport === 'desktop-only' && isDesktop) ||
    (effectiveViewport === 'mobile-only' && !isDesktop);

  const [activeBanners, setActiveBanners] = useState<PromotionBanner[]>([]);
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => new Set());
  const recordedImpressions = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!shouldRenderForViewport) {
      setActiveBanners([]);
      return;
    }

    const effectiveLimit = limit ?? (isFloating ? 1 : undefined);
    const unsub = subscribeToBanners((allBanners) => {
      const filtered = filterActiveBannersForPosition(allBanners, position);
      const visible = isFloating
        ? filtered.filter((b) => !isBannerDismissed(position, b.id))
        : filtered;
      setActiveBanners(effectiveLimit ? visible.slice(0, effectiveLimit) : visible);
    });

    return () => unsub();
  }, [position, limit, shouldRenderForViewport, isFloating]);

  const visibleBanners = isFloating
    ? activeBanners.filter((b) => !dismissedIds.has(b.id) && !isBannerDismissed(position, b.id))
    : activeBanners;

  // Record impressions once per session for visible active banners
  useEffect(() => {
    if (!shouldRenderForViewport) return;
    visibleBanners.forEach((b) => {
      if (!recordedImpressions.current.has(b.id)) {
        recordedImpressions.current.add(b.id);
        recordBannerImpression(b.id);
      }
    });
  }, [visibleBanners, shouldRenderForViewport]);

  const handleDismiss = (bannerId: string) => {
    markBannerDismissed(position, bannerId);
    setDismissedIds((prev) => {
      const next = new Set(prev);
      next.add(bannerId);
      return next;
    });
  };

  if (!shouldRenderForViewport || visibleBanners.length === 0) {
    return null;
  }

  const isRightSidebar = position === 'right_sidebar';

  const renderBannerCard = (banner: PromotionBanner) => {
    // 3rd-party HTML / JS / Video code banner
    if (banner.type === 'code' && banner.customCode) {
      if (isFloatingMobile) {
        return (
          <div
            key={banner.id}
            className="relative pointer-events-auto w-full max-w-[468px] bg-white/95 backdrop-blur-md rounded-2xl border border-outline-variant/80 shadow-[0_8px_24px_-4px_rgba(19,27,46,0.18)] px-2 pt-1.5 pb-1.5"
          >
            <div className="flex items-center justify-between gap-2 pb-1 mb-1 border-b border-surface-container-low">
              <span className="inline-flex items-center gap-1 text-[9px] font-bold uppercase tracking-wider text-outline">
                <Megaphone className="w-2.5 h-2.5 text-primary" aria-hidden="true" />
                <span>Oglas</span>
              </span>
              <button
                type="button"
                onClick={() => handleDismiss(banner.id)}
                aria-label="Zapri oglas"
                title="Zapri oglas"
                className="p-0.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <CodeBannerEmbed code={banner.customCode} isCompactFloating />
          </div>
        );
      }

      if (isFloatingDesktop) {
        return (
          <div
            key={banner.id}
            className="relative pointer-events-auto w-full bg-white/95 backdrop-blur-md rounded-2xl border border-outline-variant/80 shadow-[0_12px_32px_-6px_rgba(19,27,46,0.2)] p-2.5"
          >
            <div className="flex items-center justify-between gap-2 pb-1.5 mb-2 border-b border-surface-container-low">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-outline">
                <Megaphone className="w-3 h-3 text-primary" aria-hidden="true" />
                <span>Oglasno sporočilo</span>
              </span>
              <button
                type="button"
                onClick={() => handleDismiss(banner.id)}
                aria-label="Zapri oglas"
                title="Zapri oglas"
                className="p-1 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            <CodeBannerEmbed code={banner.customCode} />
          </div>
        );
      }

      return (
        <div
          key={banner.id}
          className={`bg-surface-container-lowest rounded-2xl flex flex-col items-center justify-center overflow-visible w-full transition-all duration-200 ${
            isRightSidebar
              ? 'p-2.5 sm:p-3 border border-outline-variant/65 ring-1 ring-primary/10 shadow-[0_4px_14px_-3px_rgba(19,27,46,0.08),0_2px_6px_-2px_rgba(0,97,148,0.06)] hover:shadow-[0_8px_20px_-4px_rgba(19,27,46,0.12)] hover:border-primary/35'
              : 'p-2.5 sm:p-3 border border-surface-container/70 shadow-xs hover:shadow-sm'
          }`}
        >
          {showSponsoredLabel && (
            <div className="flex items-center justify-between px-1.5 pb-1.5 border-b border-surface-container-low mb-2 text-[10px] text-outline font-semibold uppercase tracking-wider w-full">
              <span className="flex items-center gap-1">
                {isVideoAd ? (
                  <Play className="w-3 h-3 text-primary fill-primary/15" aria-hidden="true" />
                ) : (
                  <Megaphone className="w-3 h-3 text-primary" aria-hidden="true" />
                )}
                <span>{isVideoAd ? 'Video oglas' : 'Oglasno sporočilo'}</span>
              </span>
              <span className="text-[10px] text-outline font-medium">Sponzorirano</span>
            </div>
          )}
          <CodeBannerEmbed code={banner.customCode} isVideoSlot={isVideoAd} />
        </div>
      );
    }

    // Image banner rendering
    if (banner.type === 'image' && banner.imageUrl) {
      const isMainContainer = position === 'main_container' || position === 'below_content';
      const isLeftSidebar = position === 'left_sidebar';

      const wrappedImageLink = (inner: React.ReactNode) =>
        banner.targetUrl ? (
          <a
            href={banner.targetUrl}
            target={banner.openInNewTab ? '_blank' : '_self'}
            rel="noopener noreferrer"
            onClick={() => recordBannerClick(banner.id)}
            className="block cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50 rounded-xl"
            title={banner.title}
          >
            {inner}
          </a>
        ) : (
          <div>{inner}</div>
        );

      if (isFloatingMobile) {
        return (
          <div
            key={banner.id}
            className="relative pointer-events-auto w-full max-w-[468px] bg-white/95 backdrop-blur-md rounded-2xl border border-outline-variant/80 shadow-[0_8px_24px_-4px_rgba(19,27,46,0.18)] p-1.5"
          >
            <button
              type="button"
              onClick={() => handleDismiss(banner.id)}
              aria-label="Zapri oglas"
              title="Zapri oglas"
              className="absolute -top-2.5 right-2 z-20 w-6 h-6 rounded-full bg-on-surface text-white flex items-center justify-center shadow-md hover:bg-error transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
            {wrappedImageLink(
              <div className="flex items-center gap-2.5 rounded-xl overflow-hidden pr-1">
                <img
                  src={banner.imageUrl.trim()}
                  alt={banner.altText || banner.title}
                  className="w-16 h-14 object-cover rounded-lg shrink-0"
                  loading="lazy"
                  decoding="async"
                />
                <div className="min-w-0 flex-1 py-0.5">
                  <span className="inline-block text-[9px] font-bold uppercase tracking-wider text-primary leading-none mb-0.5">
                    Oglas
                  </span>
                  <h4 className="text-xs font-bold text-on-surface line-clamp-1 leading-snug">
                    {banner.title}
                  </h4>
                  {banner.caption && (
                    <p className="text-[11px] text-outline line-clamp-1 leading-tight">
                      {banner.caption}
                    </p>
                  )}
                </div>
                {banner.targetUrl && (
                  <ExternalLink className="w-3.5 h-3.5 text-outline shrink-0 mr-1" aria-hidden="true" />
                )}
              </div>
            )}
          </div>
        );
      }

      if (isFloatingDesktop) {
        return (
          <div
            key={banner.id}
            className="relative pointer-events-auto w-full bg-white/95 backdrop-blur-md rounded-2xl border border-outline-variant/80 shadow-[0_12px_32px_-6px_rgba(19,27,46,0.2)] p-2"
          >
            <div className="flex items-center justify-between gap-2 px-1 pb-1.5 mb-1.5 border-b border-surface-container-low">
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-outline">
                <Sparkles className="w-2.5 h-2.5 text-primary" aria-hidden="true" />
                <span>Oglasno sporočilo</span>
              </span>
              <button
                type="button"
                onClick={() => handleDismiss(banner.id)}
                aria-label="Zapri oglas"
                title="Zapri oglas"
                className="p-0.5 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
              >
                <X className="w-3.5 h-3.5" aria-hidden="true" />
              </button>
            </div>
            {wrappedImageLink(
              <div className="group relative overflow-hidden rounded-xl h-36 bg-surface-container-low">
                <img
                  src={banner.imageUrl.trim()}
                  alt={banner.altText || banner.title}
                  className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                  loading="lazy"
                  decoding="async"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/20 to-transparent pointer-events-none" />
                <div className="absolute bottom-0 left-0 right-0 p-2.5 text-white">
                  <h4 className="font-bold text-xs leading-tight line-clamp-2">{banner.title}</h4>
                  {banner.caption && (
                    <p className="text-[11px] text-slate-200 line-clamp-1 mt-0.5">{banner.caption}</p>
                  )}
                </div>
              </div>
            )}
          </div>
        );
      }

      const content = (
        <div
          className={`group relative overflow-hidden rounded-2xl bg-surface-container-lowest transition-all duration-300 ${
            isMainContainer || isLeaderboard || isVideoAd ? 'w-full' : ''
          } ${
            isRightSidebar
              ? 'p-1.5 border border-outline-variant/65 ring-1 ring-primary/10 shadow-[0_4px_14px_-3px_rgba(19,27,46,0.08),0_2px_6px_-2px_rgba(0,97,148,0.06)] hover:shadow-[0_8px_20px_-4px_rgba(19,27,46,0.12)] hover:border-primary/35'
              : 'border border-surface-container/70 shadow-xs hover:shadow-md'
          }`}
        >
          <div
            className={`relative overflow-hidden w-full ${isRightSidebar ? 'rounded-xl' : ''} ${
              isVideoAd
                ? 'aspect-video max-h-[380px]'
                : isLeaderboard
                ? 'h-24 sm:h-28 md:h-32'
                : isMainContainer
                ? 'h-36 sm:h-44 md:h-52'
                : isLeftSidebar
                ? 'h-32'
                : 'h-[250px] min-h-[250px]'
            }`}
          >
            {banner.imageUrl?.trim() && (
              <img
                src={banner.imageUrl.trim()}
                alt={banner.altText || banner.title}
                className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                loading="lazy"
                decoding="async"
                onError={(e) => {
                  (e.target as HTMLElement).style.display = 'none';
                }}
              />
            )}

            <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none" />

            {isVideoAd && (
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none z-10">
                <div className="w-14 h-14 rounded-full bg-black/55 backdrop-blur-md border border-white/30 flex items-center justify-center text-white shadow-lg group-hover:scale-110 transition-transform">
                  <Play className="w-6 h-6 fill-white ml-0.5" aria-hidden="true" />
                </div>
              </div>
            )}

            {showSponsoredLabel && (
              <div className="absolute top-2.5 left-2.5 z-10">
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-black/60 backdrop-blur-md text-amber-300 border border-amber-300/30 shadow-xs">
                  <Sparkles className="w-2.5 h-2.5" aria-hidden="true" />
                  <span>{isVideoAd ? 'Video oglas' : 'Promocija'}</span>
                </span>
              </div>
            )}

            {banner.targetUrl && (
              <div className="absolute top-2.5 right-2.5 z-10 opacity-75 group-hover:opacity-100 transition-opacity">
                <div className="w-7 h-7 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center text-white text-xs border border-white/20 shadow-xs">
                  <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
                </div>
              </div>
            )}

            <div className="absolute bottom-0 left-0 right-0 p-3 sm:p-4 text-white z-10 flex flex-col gap-0.5">
              <h4 className="font-bold text-sm sm:text-base leading-tight drop-shadow-sm group-hover:text-primary-container transition-colors line-clamp-2">
                {banner.title}
              </h4>
              {banner.caption && (
                <p className="text-xs text-slate-200 line-clamp-1 sm:line-clamp-2 drop-shadow-xs opacity-90">
                  {banner.caption}
                </p>
              )}
            </div>
          </div>
        </div>
      );

      if (banner.targetUrl) {
        return (
          <a
            key={banner.id}
            href={banner.targetUrl}
            target={banner.openInNewTab ? '_blank' : '_self'}
            rel="noopener noreferrer"
            onClick={() => recordBannerClick(banner.id)}
            className="block cursor-pointer focus:outline-none focus:ring-2 focus:ring-primary/50 rounded-2xl"
            title={banner.title}
          >
            {content}
          </a>
        );
      }

      return <div key={banner.id}>{content}</div>;
    }

    return null;
  };

  if (isFloatingDesktop) {
    return (
      <aside
        aria-label="Promocijski oglas"
        data-zone-position={position}
        className={`promotion-banner-zone fixed bottom-4 left-4 z-30 w-[300px] max-w-[calc(100vw-2rem)] pointer-events-none ${className}`}
      >
        {visibleBanners.map(renderBannerCard)}
      </aside>
    );
  }

  if (isFloatingMobile) {
    return (
      <aside
        aria-label="Promocijski oglas"
        data-zone-position={position}
        className={`promotion-banner-zone lg:hidden fixed bottom-[60px] sm:bottom-[64px] left-2 right-2 sm:left-4 sm:right-4 z-30 flex justify-center pointer-events-none ${className}`}
      >
        {visibleBanners.map(renderBannerCard)}
      </aside>
    );
  }

  return (
    <div
      className={`promotion-banner-zone flex flex-col gap-3.5 w-full ${className}`}
      data-zone-position={position}
    >
      {visibleBanners.map(renderBannerCard)}
    </div>
  );
}
