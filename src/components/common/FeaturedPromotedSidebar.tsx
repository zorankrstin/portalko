import React, { useEffect, useMemo, useState } from 'react';
import { Sparkles, MapPin } from 'lucide-react';
import {
  subscribeToPosts,
  subscribeToAds,
  subscribeToEvents,
  FirestorePost,
  FirestoreAd,
  FirestoreEvent,
} from '../../services/firestoreService';
import {
  isPromotionCurrentlyActive,
  comparePromotedItems,
} from '../../services/promotionService';
import { DEFAULT_CATEGORIES } from '../../services/categoryService';
import { PromotedBadge } from './PromotedBadge';
import { ResilientEmbedImage } from './EmbedThumbnailPlaceholder';
import { getActiveFallbackImage } from '../../services/portalSettingsService';
import {
  filterRealStoredImages,
  resolvePostExternalUrlCandidate,
  useResolvedExternalEmbedState,
} from '../../services/externalEmbedService';
import { getPlainTextSnippet } from '../../utils/textUtils';
import { buildPostUrl, slugify } from '../../utils/urlUtils';
import { getExternalSourceUrl } from '../../utils/postModeUtils';
import { scrollToPageTop } from '../../utils/scrollUtils';
import type { PostDetailTarget, PromotionBadgeType, PromotionConfig } from '../../types';

type PromotedSidebarItemType = 'ad' | 'event' | 'deal' | 'blog';

interface PromotedSidebarItem {
  id: string;
  itemType: PromotedSidebarItemType;
  title: string;
  badgeType: PromotionBadgeType;
  category?: string;
  categoryName: string;
  subcategory?: string;
  subcategoryName?: string;
  priceLabel?: string;
  location?: string;
  imageUrl?: string;
  images?: string[];
  externalUrl?: string;
  embedCode?: string;
  sourceDomain?: string;
  sourceName?: string;
  sourceFavicon?: string;
  promotion?: PromotionConfig;
  createdAt?: string;
  rawData: FirestorePost | FirestoreAd | FirestoreEvent;
}

function resolveCategoryLabel(
  itemType: PromotedSidebarItemType,
  category?: string,
  categoryName?: string
): string {
  const candidate = (categoryName || category || '').trim();
  if (candidate) {
    const matched = DEFAULT_CATEGORIES.find(
      (c) => c.id.toLowerCase() === candidate.toLowerCase()
    );
    if (matched) return matched.name;
    const lower = candidate.toLowerCase();
    if (lower !== 'ad' && lower !== 'ads' && lower !== 'oglasi' && lower !== 'deal' && lower !== 'event' && lower !== 'blog' && lower !== 'post') {
      return candidate;
    }
  }
  switch (itemType) {
    case 'ad': return 'Mali oglas';
    case 'event': return 'Dogodek';
    case 'deal': return 'Akcija';
    default: return 'Objava';
  }
}

function isDealPost(p: FirestorePost): boolean {
  return (
    p.category === 'deal' ||
    p.category === 'ugodnosti' ||
    Boolean(p.category?.startsWith('deal')) ||
    p.categoryName === 'Ugodnosti' ||
    p.categoryName === 'Ugodnost' ||
    p.categoryName === 'Akcije' ||
    p.categoryName === 'Akcija' ||
    p.id.startsWith('deal-') ||
    p.id.startsWith('hero-bento-')
  );
}

function FeaturedItemThumb({ item }: { item: PromotedSidebarItem }) {
  const portalBrokenFallback = getActiveFallbackImage(false);
  const realStoredImages = useMemo(
    () =>
      filterRealStoredImages(
        [item.imageUrl, ...(item.images || [])],
        portalBrokenFallback
      ),
    [item.imageUrl, item.images, portalBrokenFallback]
  );
  const hasStoredImage = realStoredImages.length > 0;
  const candidateUrl = useMemo(
    () => resolvePostExternalUrlCandidate(item.rawData as any),
    [item.rawData]
  );
  const { data: extMeta, isLoading } = useResolvedExternalEmbedState(
    candidateUrl,
    !candidateUrl || hasStoredImage
  );

  const thumbSrc =
    realStoredImages[0] || extMeta?.imageUrl || extMeta?.images?.[0] || '';
  if (!thumbSrc && !candidateUrl && !item.embedCode) return null;

  return (
    <div className="w-14 h-14 rounded-lg overflow-hidden shrink-0 bg-surface-container border border-surface-container/60">
      <ResilientEmbedImage
        src={thumbSrc}
        fallbackSrcs={[...realStoredImages.slice(1), ...(extMeta?.images || [])]}
        alt={item.title}
        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
        loading="lazy"
        showLoadingShimmer={true}
        isMetadataLoading={isLoading && !hasStoredImage}
        placeholderProps={{
          postType: item.itemType,
          title: item.title,
          sourceDomain: item.sourceDomain || extMeta?.domain,
          sourceName: item.sourceName || extMeta?.siteName,
          sourceFavicon: item.sourceFavicon || extMeta?.faviconUrl,
          externalUrl: item.externalUrl || candidateUrl,
          variant: 'embed',
        }}
      />
    </div>
  );
}

export interface FeaturedPromotedSidebarProps {
  onNavigatePost?: (target: PostDetailTarget) => void;
  maxItems?: number;
}

export function FeaturedPromotedSidebar({
  onNavigatePost,
  maxItems = 5,
}: FeaturedPromotedSidebarProps) {
  const [posts, setPosts] = useState<FirestorePost[]>([]);
  const [ads, setAds] = useState<FirestoreAd[]>([]);
  const [events, setEvents] = useState<FirestoreEvent[]>([]);

  useEffect(() => {
    const unsubPosts = subscribeToPosts((allPosts) => setPosts(allPosts));
    const unsubAds = subscribeToAds((allAds) => setAds(allAds));
    const unsubEvents = subscribeToEvents((allEvents) => setEvents(allEvents));
    return () => {
      unsubPosts();
      unsubAds();
      unsubEvents();
    };
  }, []);

  const promotedItems = useMemo<PromotedSidebarItem[]>(() => {
    const list: PromotedSidebarItem[] = [];
    const seen = new Set<string>();

    posts.forEach((p) => {
      if (p.status === 'osnutek' || p.status === 'rejected' || p.status === 'archived') return;
      if (!isPromotionCurrentlyActive(p.promotion, p.isPromoted, p.promotedUntil)) return;
      if (seen.has(p.id)) return;
      seen.add(p.id);

      const itemType: PromotedSidebarItemType = isDealPost(p)
        ? 'deal'
        : p.category === 'ad'
        ? 'ad'
        : p.category === 'event'
        ? 'event'
        : 'blog';

      list.push({
        id: p.id,
        itemType,
        title: getPlainTextSnippet(p.title) || p.title,
        badgeType: p.promotionBadgeType || p.promotion?.badgeType || 'PROMO',
        category: p.category,
        categoryName: resolveCategoryLabel(itemType, p.category, p.categoryName),
        subcategory: p.subcategory,
        subcategoryName: p.subcategoryName,
        priceLabel: p.newPrice || p.discount || p.price || undefined,
        location: p.location || p.region || undefined,
        imageUrl: p.imageUrl,
        images: p.images || p.imageUrls,
        externalUrl: p.externalUrl || p.dealLink,
        embedCode: p.embedCode,
        sourceDomain: p.sourceDomain,
        sourceName: p.sourceName,
        sourceFavicon: p.sourceFavicon,
        promotion: p.promotion,
        createdAt: p.createdAt,
        rawData: p,
      });
    });

    ads.forEach((a) => {
      if (a.status === 'rejected' || a.status === 'sold' || a.status === 'closed') return;
      if (!isPromotionCurrentlyActive(a.promotion, a.isPromoted, a.promotedUntil)) return;
      if (seen.has(a.id)) return;
      seen.add(a.id);

      list.push({
        id: a.id,
        itemType: 'ad',
        title: getPlainTextSnippet(a.title) || a.title,
        badgeType: a.promotionBadgeType || a.promotion?.badgeType || 'OGLAS',
        category: a.category,
        categoryName: resolveCategoryLabel('ad', a.category, a.categoryName),
        subcategory: a.subcategory,
        subcategoryName: a.subcategoryName,
        priceLabel: a.price || undefined,
        location: a.location || a.region || undefined,
        imageUrl: a.imageUrl,
        images: (a as any).images,
        externalUrl: a.externalUrl,
        embedCode: a.embedCode,
        sourceDomain: a.sourceDomain,
        sourceName: a.sourceName,
        sourceFavicon: a.sourceFavicon,
        promotion: a.promotion,
        createdAt: a.createdAt,
        rawData: a,
      });
    });

    events.forEach((ev) => {
      if (ev.status === 'rejected') return;
      if (!isPromotionCurrentlyActive(ev.promotion, ev.isPromoted, ev.promotedUntil)) return;
      if (seen.has(ev.id)) return;
      seen.add(ev.id);

      list.push({
        id: ev.id,
        itemType: 'event',
        title: getPlainTextSnippet(ev.title) || ev.title,
        badgeType: ev.promotionBadgeType || ev.promotion?.badgeType || 'PROMO',
        category: ev.category,
        categoryName: resolveCategoryLabel('event', ev.category, ev.categoryName),
        subcategory: ev.subcategory,
        subcategoryName: ev.subcategoryName,
        priceLabel: ev.price || undefined,
        location: ev.location || ev.region || undefined,
        imageUrl: ev.imageUrl,
        images: (ev as any).images,
        externalUrl: (ev as any).externalUrl,
        embedCode: (ev as any).embedCode,
        sourceDomain: (ev as any).sourceDomain,
        sourceName: (ev as any).sourceName,
        sourceFavicon: (ev as any).sourceFavicon,
        promotion: ev.promotion,
        createdAt: ev.createdAt,
        rawData: ev,
      });
    });

    list.sort((a, b) => comparePromotedItems(a, b));
    return list.slice(0, maxItems);
  }, [posts, ads, events, maxItems]);

  if (promotedItems.length === 0) return null;

  const handleOpenItem = (item: PromotedSidebarItem, e: React.MouseEvent) => {
    e.preventDefault();
    if (onNavigatePost) {
      onNavigatePost({
        type: item.itemType,
        id: item.id,
        titleSlug: slugify(item.title),
        categorySlug: slugify(item.categoryName || item.category || item.itemType),
        subcategorySlug:
          item.subcategoryName || item.subcategory
            ? slugify(item.subcategoryName || item.subcategory!)
            : undefined,
        initialData: item.rawData,
      });
    } else {
      window.location.hash = `${item.itemType}-${item.id}`;
    }
    scrollToPageTop();
  };

  return (
    <section
      aria-label="Izpostavljene objave"
      className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-amber-500/35 ring-1 ring-amber-500/15 flex flex-col gap-space-sm"
    >
      <div className="flex items-center justify-between pb-1.5 border-b border-amber-500/20">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="w-4 h-4 text-amber-600 dark:text-amber-400 shrink-0" aria-hidden="true" />
          <h3 className="font-headline-sm text-sm font-bold text-on-surface truncate">
            Izpostavljene objave
          </h3>
        </div>
      </div>

      <div className="flex flex-col gap-2">
        {promotedItems.map((item) => {
          const raw = item.rawData as any;
          const externalUrl = getExternalSourceUrl({
            postEntryType: raw?.postEntryType,
            embedCode: item.embedCode,
            isExternalEmbed: raw?.isExternalEmbed,
            externalUrl: item.externalUrl,
            dealLink: raw?.dealLink,
            link: raw?.ticketUrl || raw?.link,
            sourceName: item.sourceName,
            sourceDomain: item.sourceDomain,
          });
          const href = buildPostUrl({
            type: item.itemType,
            id: item.id,
            title: item.title,
            category: item.category,
            categoryName: item.categoryName,
            subcategory: item.subcategory,
            subcategoryName: item.subcategoryName,
          });

          return (
            <a
              key={`featured-sidebar-${item.itemType}-${item.id}`}
              href={externalUrl || href}
              target={externalUrl ? '_blank' : undefined}
              rel={externalUrl ? 'noopener noreferrer' : undefined}
              onClick={externalUrl ? undefined : (e) => handleOpenItem(item, e)}
              title={externalUrl ? `Odpri izvirno objavo: ${item.title}` : `Odpri izpostavljeno objavo: ${item.title}`}
              className="group flex items-start gap-2.5 p-2 rounded-xl bg-amber-500/5 hover:bg-amber-500/10 border border-amber-500/15 hover:border-amber-500/35 transition-colors cursor-pointer"
            >
              <FeaturedItemThumb item={item} />
              <div className="min-w-0 flex-1 flex flex-col gap-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <PromotedBadge type={item.badgeType} size="sm" showIcon={false} />
                  <span className="font-label-caps text-[10px] font-semibold text-outline truncate">
                    {item.categoryName}
                  </span>
                </div>
                <h4 className="font-label-md text-xs font-bold text-on-surface group-hover:text-primary transition-colors line-clamp-2 leading-snug">
                  {item.title}
                </h4>
                {(item.priceLabel || item.location) && (
                  <div className="flex items-center justify-between gap-2 text-[11px] min-w-0">
                    {item.priceLabel ? (
                      <span className="font-bold text-primary truncate">
                        {item.priceLabel}
                      </span>
                    ) : (
                      <span />
                    )}
                    {item.location && (
                      <span className="text-[10px] text-outline flex items-center gap-0.5 truncate shrink-0 max-w-[110px]">
                        <MapPin className="w-2.5 h-2.5 shrink-0" aria-hidden="true" />
                        <span className="truncate">{item.location}</span>
                      </span>
                    )}
                  </div>
                )}
              </div>
            </a>
          );
        })}
      </div>
    </section>
  );
}
