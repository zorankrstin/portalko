import React, { useEffect, useMemo, useState } from 'react';
import { ExternalLink, Megaphone, Sparkles, Star, Handshake } from 'lucide-react';
import {
  subscribeToSidebarAds,
  isSidebarAdCurrentlyVisible,
  extractDomainLabel,
  recordSidebarAdClick,
  toInternalRelativePath,
  sanitizeSidebarAdUrl,
  sanitizeSidebarAdImageUrl,
} from '../../services/sidebarAdService';
import { scrollToPageTop } from '../../utils/scrollUtils';
import type { SidebarAd, SidebarAdBadgeLabel } from '../../types';

export interface SidebarSmallAdBadgeProps {
  label: SidebarAdBadgeLabel;
}

export function SidebarSmallAdBadge({ label }: SidebarSmallAdBadgeProps) {
  const styles: Record<SidebarAdBadgeLabel, string> = {
    PROMO: 'bg-amber-500 text-amber-950 ring-1 ring-amber-400/80 dark:bg-amber-400 dark:text-amber-950',
    NOVO: 'bg-emerald-600 text-white ring-1 ring-emerald-500/80 dark:bg-emerald-500 dark:text-emerald-950',
    PARTNER: 'bg-indigo-600 text-white ring-1 ring-indigo-500/80 dark:bg-indigo-400 dark:text-indigo-950',
    OGLAS: 'bg-primary text-on-primary ring-1 ring-primary/80',
  };

  return (
    <span
      className={`inline-flex items-center rounded-md uppercase tracking-wider font-black select-none text-[9px] px-1.5 py-0.5 shadow-xs ${styles[label] || styles.OGLAS}`}
    >
      {label}
    </span>
  );
}

export function SidebarSmallAdCard({
  ad,
  preview = false,
}: {
  ad: SidebarAd;
  preview?: boolean;
}) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeImage = useMemo(() => sanitizeSidebarAdImageUrl(ad.imageUrl), [ad.imageUrl]);
  const safeUrl = useMemo(() => sanitizeSidebarAdUrl(ad.targetUrl) || '/', [ad.targetUrl]);
  const isExternal = ad.linkType === 'external';
  const domainLabel = useMemo(() => extractDomainLabel(safeUrl), [safeUrl]);

  useEffect(() => {
    setImgFailed(false);
  }, [safeImage]);

  const handleClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
    if (preview) {
      e.preventDefault();
      return;
    }

    recordSidebarAdClick(ad.id).catch(() => {});

    if (isExternal) {
      return; // Native target="_blank" rel="noopener noreferrer sponsored" opens in a new browser window
    }

    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) {
      return;
    }

    e.preventDefault();
    const internalPath = toInternalRelativePath(safeUrl);
    if (typeof window !== 'undefined') {
      window.history.pushState({}, '', internalPath);
      window.dispatchEvent(new PopStateEvent('popstate'));
      scrollToPageTop();
    }
  };

  const renderFallbackIcon = () => {
    switch (ad.label) {
      case 'PROMO':
        return <Sparkles className="w-5 h-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />;
      case 'NOVO':
        return <Star className="w-5 h-5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />;
      case 'PARTNER':
        return <Handshake className="w-5 h-5 text-indigo-600 dark:text-indigo-400" aria-hidden="true" />;
      default:
        return <Megaphone className="w-5 h-5 text-primary" aria-hidden="true" />;
    }
  };

  const href = isExternal ? safeUrl : toInternalRelativePath(safeUrl);

  return (
    <a
      href={href}
      target={isExternal ? '_blank' : undefined}
      rel={isExternal ? 'noopener noreferrer sponsored' : undefined}
      onClick={handleClick}
      title={isExternal ? `Odpri oglas v novem oknu: ${ad.title}` : `Odpri: ${ad.title}`}
      className="group flex items-start gap-2.5 p-2 rounded-xl bg-primary/5 hover:bg-primary/10 border border-primary/15 hover:border-primary/35 transition-colors cursor-pointer"
    >
      <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-surface-container border border-surface-container/60 flex items-center justify-center">
        {safeImage && !imgFailed ? (
          <img
            src={safeImage}
            alt={ad.title}
            width={56}
            height={56}
            loading="lazy"
            decoding="async"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
          />
        ) : (
          renderFallbackIcon()
        )}
      </div>

      <div className="min-w-0 flex-1 flex flex-col gap-1">
        <div className="flex items-center gap-1.5 flex-wrap">
          <SidebarSmallAdBadge label={ad.label} />
          <span className="font-label-caps text-[10px] font-semibold text-outline truncate max-w-[140px]">
            {domainLabel}
          </span>
          {isExternal && (
            <ExternalLink className="w-2.5 h-2.5 text-outline group-hover:text-primary shrink-0" aria-hidden="true" />
          )}
        </div>
        <h4 className="font-label-md text-xs font-bold text-on-surface group-hover:text-primary transition-colors line-clamp-2 leading-snug">
          {ad.title}
        </h4>
        {ad.description && (
          <p className="font-body-sm text-[11px] text-on-surface-variant line-clamp-2 leading-snug">
            {ad.description}
          </p>
        )}
        {ad.metaText && (
          <span className="text-[11px] font-bold text-primary truncate">
            {ad.metaText}
          </span>
        )}
      </div>
    </a>
  );
}

export interface SidebarSmallAdsProps {
  maxItems?: number;
}

export function SidebarSmallAds({ maxItems = 6 }: SidebarSmallAdsProps) {
  const [ads, setAds] = useState<SidebarAd[]>([]);

  useEffect(() => {
    const unsub = subscribeToSidebarAds((loaded) => setAds(loaded));
    return () => unsub();
  }, []);

  const visibleAds = useMemo(() => {
    return ads
      .filter((ad) => isSidebarAdCurrentlyVisible(ad))
      .sort((a, b) => (a.order || 0) - (b.order || 0))
      .slice(0, maxItems);
  }, [ads, maxItems]);

  if (visibleAds.length === 0) return null;

  return (
    <section
      aria-label="Mali oglasi"
      className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-primary/25 ring-1 ring-primary/10 flex flex-col gap-space-sm"
    >
      <div className="flex items-center justify-between pb-1.5 border-b border-primary/15">
        <div className="flex items-center gap-2 min-w-0">
          <Megaphone className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
          <h3 className="font-headline-sm text-sm font-bold text-on-surface truncate">
            Izpostavljeni oglasi
          </h3>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {visibleAds.map((ad) => (
          <SidebarSmallAdCard key={`sidebar-small-ad-${ad.id}`} ad={ad} />
        ))}
      </div>
    </section>
  );
}
