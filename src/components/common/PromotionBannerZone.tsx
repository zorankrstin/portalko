import React, { useEffect, useState, useRef } from 'react';
import { ExternalLink, Sparkles, Megaphone } from 'lucide-react';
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

/**
 * Dedicated sub-component for third-party HTML/JS banner code.
 * Ensures `<script>` elements in third-party snippets actually execute and render correctly.
 */
function CodeBannerEmbed({ code, className = '' }: { code: string; className?: string }) {
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const container = containerRef.current;
    if (!container || !code) return;

    // Reset container HTML
    container.innerHTML = code;

    // Extract all script tags to dynamically execute them
    const scripts = container.querySelectorAll('script');
    scripts.forEach((oldScript) => {
      const newScript = document.createElement('script');
      // Copy attributes
      Array.from(oldScript.attributes).forEach((attr) => {
        newScript.setAttribute(attr.name, attr.value);
      });
      // Copy inline script contents
      if (oldScript.innerHTML) {
        newScript.innerHTML = oldScript.innerHTML;
      }
      // Replace old non-executing script with the live script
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
      className={`third-party-banner-container w-full max-w-full min-w-0 flex justify-center items-center overflow-visible rounded-xl [&_img]:max-w-full [&_iframe]:max-w-full ${className}`}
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
  const shouldRenderForViewport =
    viewportVisibility === 'all' ||
    (viewportVisibility === 'desktop-only' && isDesktop) ||
    (viewportVisibility === 'mobile-only' && !isDesktop);

  const [activeBanners, setActiveBanners] = useState<PromotionBanner[]>([]);
  const recordedImpressions = useRef<Set<string>>(new Set());

  useEffect(() => {
    if (!shouldRenderForViewport) {
      setActiveBanners([]);
      return;
    }

    const unsub = subscribeToBanners((allBanners) => {
      const filtered = filterActiveBannersForPosition(allBanners, position);
      setActiveBanners(limit ? filtered.slice(0, limit) : filtered);
    });

    return () => unsub();
  }, [position, limit, shouldRenderForViewport]);

  // Record impressions once per session for active banners
  useEffect(() => {
    if (!shouldRenderForViewport) return;
    activeBanners.forEach((b) => {
      if (!recordedImpressions.current.has(b.id)) {
        recordedImpressions.current.add(b.id);
        recordBannerImpression(b.id);
      }
    });
  }, [activeBanners, shouldRenderForViewport]);

  if (!shouldRenderForViewport || activeBanners.length === 0) {
    return null;
  }

  const isRightSidebar = position === 'right_sidebar';

  return (
    <div
      className={`promotion-banner-zone flex flex-col gap-3.5 w-full ${className}`}
      data-zone-position={position}
    >
      {activeBanners.map((banner) => {
        if (banner.type === 'code' && banner.customCode) {
          return (
            <div
              key={banner.id}
              className={`bg-surface-container-lowest rounded-2xl flex flex-col items-center justify-center overflow-visible w-full transition-all duration-200 ${
                isRightSidebar
                  ? 'p-2.5 sm:p-3 border border-outline-variant/65 ring-1 ring-primary/10 shadow-[0_4px_14px_-3px_rgba(19,27,46,0.08),0_2px_6px_-2px_rgba(0,97,148,0.06)] hover:shadow-[0_8px_20px_-4px_rgba(19,27,46,0.12)] hover:border-primary/35'
                  : 'p-2 sm:p-2.5 border border-surface-container/60 shadow-xs hover:shadow-sm'
              }`}
            >
              {showSponsoredLabel && (
                <div className="flex items-center justify-between px-1.5 pb-1.5 border-b border-surface-container-low mb-2 text-[10px] text-outline font-semibold uppercase tracking-wider w-full">
                  <span className="flex items-center gap-1">
                    <Megaphone className="w-3 h-3 text-primary" aria-hidden="true" />
                    <span>Oglasno sporočilo</span>
                  </span>
                  <span className="text-[10px] text-outline font-medium">Sponzorirano</span>
                </div>
              )}
              <CodeBannerEmbed code={banner.customCode} />
            </div>
          );
        }

        // Image banner rendering
        if (banner.type === 'image' && banner.imageUrl) {
          const isMainContainer = position === 'main_container';
          const isLeftSidebar = position === 'left_sidebar';

          const content = (
            <div
              className={`group relative overflow-hidden rounded-2xl bg-surface-container-lowest transition-all duration-300 ${
                isMainContainer ? 'w-full' : ''
              } ${
                isRightSidebar
                  ? 'p-1.5 border border-outline-variant/65 ring-1 ring-primary/10 shadow-[0_4px_14px_-3px_rgba(19,27,46,0.08),0_2px_6px_-2px_rgba(0,97,148,0.06)] hover:shadow-[0_8px_20px_-4px_rgba(19,27,46,0.12)] hover:border-primary/35'
                  : 'border border-surface-container/70 shadow-xs hover:shadow-md'
              }`}
            >
              {/* Image Container */}
              <div
                className={`relative overflow-hidden w-full ${
                  isRightSidebar ? 'rounded-xl' : ''
                } ${
                  isMainContainer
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
                      // Graceful fallback to styled background if broken
                      (e.target as HTMLElement).style.display = 'none';
                    }}
                  />
                )}

                {/* Subtle gradient overlay */}
                <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/25 to-transparent pointer-events-none" />

                {/* Badge top-left */}
                {showSponsoredLabel && (
                  <div className="absolute top-2.5 left-2.5 z-10">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold tracking-wider uppercase bg-black/60 backdrop-blur-md text-amber-300 border border-amber-300/30 shadow-xs">
                      <Sparkles className="w-2.5 h-2.5" />
                      <span>Promocija</span>
                    </span>
                  </div>
                )}

                {/* Link icon top-right if targetUrl provided */}
                {banner.targetUrl && (
                  <div className="absolute top-2.5 right-2.5 z-10 opacity-75 group-hover:opacity-100 transition-opacity">
                    <div className="w-7 h-7 rounded-full bg-black/50 backdrop-blur-md flex items-center justify-center text-white text-xs border border-white/20 shadow-xs">
                      <ExternalLink className="w-3.5 h-3.5" />
                    </div>
                  </div>
                )}

                {/* Overlay Text & Caption */}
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
      })}
    </div>
  );
}
