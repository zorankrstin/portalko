import React, { useState, useEffect, useMemo, useRef } from 'react';
import { ShareMenu } from "./ShareMenu";
import { BookmarkButton } from "./BookmarkButton";
import { ReportButton } from "./ReportButton";
import { LikeButton } from "./LikeButton";
import { AdminEditPostButton } from "./common/AdminEditPostButton";
import { OutboundMetricsCounter } from "./common/OutboundMetricsCounter";
import { useOutboundCardMetrics } from "../services/postMetricsService";
import { Search, ChevronDown, PlusCircle, Star, Phone, MapPin, Building2, Car, Sparkles, ShoppingBag, Tag, Layers, Globe, Filter, X } from 'lucide-react';
import { matchesSearchAndCategory } from '../utils/searchUtils';
import { subscribeToAds, subscribeToPosts, subscribeToEvents, FirestoreAd, FirestorePost, FirestoreEvent } from '../services/firestoreService';
import { ComposeModal } from './ComposeModal';
import { INITIAL_ADS, MockAdItem } from '../data/mockFeedData';
import { PostDetailTarget } from '../types';
import { useCategories } from '../hooks/useCategories';
import { SLOVENIA_REGIONS, POPULAR_SLOVENIA_TOWNS } from '../services/categoryService';
import { PromotedBadge } from './common/PromotedBadge';
import { isItemPromotedInSection, comparePromotedItems } from '../services/promotionService';
import { FirestorePostCard } from './posts/FirestorePostCard';
import { EventPost } from './posts/EventPost';
import { resolveEventDisplayDate } from '../utils/dateUtils';
import { AdsCategoryLocationFilter, AdsCategoriesStickyBar } from './ads/AdsCategoryLocationFilter';
import { slugify, buildTagUrl, navigateApp } from '../utils/urlUtils';
import { parseTags } from '../utils/tagUtils';
import { getPlainTextSnippet } from '../utils/textUtils';
import { UserAvatar } from './common/UserAvatar';
import { resolveUserUploadedAvatar } from '../utils/avatarUtils';
import { useAuth } from '../contexts/AuthContext';
import { VerifiedBadge } from './common/VerifiedBadge';
import { isUserVerified } from '../utils/userVerificationUtils';
import { usePageSeo } from '../services/seoSettingsService';
import { getFeedCardAnimationClass } from '../utils/animationUtils';
import { ExternalLink } from 'lucide-react';
import { ExternalSourceInline } from './common/ExternalSourceEmbedCard';
import { QuickComposeBar } from './common/QuickComposeBar';
import { ResilientEmbedImage } from './common/EmbedThumbnailPlaceholder';
import { getActiveFallbackImage } from '../services/portalSettingsService';
import {
  extractDomainFromUrl,
  filterRealStoredImages,
  normalizeExternalUrl,
  resolvePostExternalUrlCandidate,
  useResolvedExternalEmbedState,
} from '../services/externalEmbedService';
import { getExternalSourceUrl, inferPostEntryType } from '../utils/postModeUtils';
import { PostModeMedia } from './posts/PostModeMedia';

function MaliOglasiFeedAdCard({
  ad,
  isPromoted,
  badgeType,
  users,
  onTagClick,
}: {
  ad: FirestoreAd;
  isPromoted: boolean;
  badgeType: any;
  users: any[];
  onTagClick?: (tag: string) => void;
}) {
  const cleanTitle = getPlainTextSnippet(ad.title);
  const candidateExternalUrl = useMemo(() => resolvePostExternalUrlCandidate(ad), [ad]);
  const portalBrokenFallback = getActiveFallbackImage(false);
  const realStoredImages = useMemo(
    () => filterRealStoredImages([ad.imageUrl, ...((ad as any).images || [])], portalBrokenFallback),
    [ad.imageUrl, (ad as any).images, portalBrokenFallback]
  );
  const hasStoredImage = realStoredImages.length > 0;
  const { data: resolvedExt, isLoading: isExternalMetaLoading } = useResolvedExternalEmbedState(
    candidateExternalUrl,
    !candidateExternalUrl || hasStoredImage
  );

  const displayImage = realStoredImages[0] || resolvedExt?.imageUrl || resolvedExt?.images?.[0] || '';
  const cleanDescription =
    getPlainTextSnippet(ad.description) ||
    (resolvedExt?.description ? getPlainTextSnippet(resolvedExt.description) : '');
  const displayPrice =
    (!ad.price || ad.price === 'Po dogovoru') && resolvedExt?.price
      ? resolvedExt.price
      : ad.price;
  const effectiveExternalUrl = ad.externalUrl || candidateExternalUrl || resolvedExt?.url;
  const effectiveIsExternal = Boolean(ad.isExternalEmbed || effectiveExternalUrl);
  const effectiveSourceName = ad.sourceName || resolvedExt?.siteName;
  const effectiveSourceDomain = ad.sourceDomain || resolvedExt?.domain;
  const effectiveSourceFavicon = ad.sourceFavicon || resolvedExt?.faviconUrl;

  const shouldShowMediaSlot = Boolean(displayImage || effectiveIsExternal || ad.embedCode);
  const externalTargetUrl = getExternalSourceUrl({
    postEntryType: ad.postEntryType,
    embedCode: ad.embedCode,
    isExternalEmbed: effectiveIsExternal,
    externalUrl: effectiveExternalUrl,
    sourceName: effectiveSourceName,
    sourceDomain: effectiveSourceDomain,
  });

  const authorAvatar = resolveUserUploadedAvatar(ad.authorAvatar, ad.authorId, ad.authorName, users);
  const isAuthorVerified = isUserVerified({
    role: ad.authorRole,
    userId: ad.authorId,
    name: ad.authorName,
    users,
  });

  const entryMode = inferPostEntryType({
    postEntryType: ad.postEntryType,
    embedCode: ad.embedCode,
    isExternalEmbed: effectiveIsExternal,
    externalUrl: effectiveExternalUrl,
    sourceDomain: effectiveSourceDomain,
    sourceName: effectiveSourceName,
  });
  const isEmbedMode = entryMode === 'embed' && Boolean(ad.embedCode?.trim());
  const displayAuthor = ad.authorName || 'Uporabnik';
  const displayCategory = ad.categoryName || ad.category || 'Mali oglas';
  const displayLocation = ad.location || ad.region || '';
  const {
    ref: cardRef,
    impressionsCount,
    clicksCount,
    recordClick: recordOutboundClick,
  } = useOutboundCardMetrics({
    id: ad.id,
    type: 'ad',
    url: externalTargetUrl || undefined,
    enabled: Boolean(ad.id),
  });

  const handleOpenAd = (e: React.MouseEvent) => {
    recordOutboundClick();
    if (externalTargetUrl) {
      return;
    }
    e.preventDefault();
    window.location.hash = `ad-${ad.id}`;
  };

  return (
    <article
      ref={cardRef}
      className={`px-3 sm:px-4 py-3.5 hover:bg-surface-container-low/50 transition-colors flex items-start gap-3 min-w-0 ${
        isPromoted ? 'bg-amber-50/35' : 'bg-white'
      }`}
    >
      <a
        href={`/avtor/${slugify(displayAuthor)}`}
        data-author-name={displayAuthor}
        data-author-id={ad.authorId}
        data-author-avatar={authorAvatar || ''}
        data-author-role={ad.authorRole || 'uporabnik'}
        data-post-id={ad.id}
        data-post-type="ad"
        data-post-title={ad.title}
        data-post-image={displayImage || ad.imageUrl}
        data-post-category={displayCategory}
        data-post-price={displayPrice}
        data-post-location={displayLocation}
        className="w-10 h-10 rounded-full overflow-hidden shrink-0 hover:opacity-85 transition-opacity mt-0.5 block"
        title={`Ogled profila: ${displayAuthor}`}
      >
        <UserAvatar
          src={authorAvatar}
          name={displayAuthor}
          userId={ad.authorId}
          role={ad.authorRole}
          size="md"
          className="w-10 h-10"
        />
      </a>

      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap text-[13px] leading-tight min-w-0">
            <a
              href={`/avtor/${slugify(displayAuthor)}`}
              data-author-name={displayAuthor}
              data-author-id={ad.authorId}
              data-author-avatar={authorAvatar || ''}
              data-author-role={ad.authorRole || 'uporabnik'}
              data-post-id={ad.id}
              data-post-type="ad"
              data-post-title={ad.title}
              data-post-image={displayImage || ad.imageUrl}
              data-post-category={displayCategory}
              data-post-price={displayPrice}
              data-post-location={displayLocation}
              className="font-bold text-on-surface hover:underline truncate inline-flex items-center gap-1"
              title={`Ogled profila: ${displayAuthor}`}
            >
              <span>{displayAuthor}</span>
              {isAuthorVerified && <VerifiedBadge size="xs" />}
            </a>
            <span className="text-outline-variant" aria-hidden="true">·</span>
            <span className="text-on-surface-variant whitespace-nowrap">{displayCategory}</span>
            {displayLocation && (
              <>
                <span className="text-outline-variant" aria-hidden="true">·</span>
                <span className="text-on-surface-variant inline-flex items-center gap-0.5 whitespace-nowrap">
                  <MapPin className="w-3 h-3 text-outline shrink-0" />
                  {displayLocation}
                </span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isPromoted && <PromotedBadge type={badgeType} size="sm" />}
            <AdminEditPostButton
              id={ad.id}
              type="ad"
              fallbackItem={{
                id: ad.id,
                title: cleanTitle,
                content: cleanDescription,
                price: displayPrice,
                location: displayLocation,
                authorName: displayAuthor,
                authorId: ad.authorId,
                category: ad.category,
                categoryName: displayCategory,
                subcategory: ad.subcategory,
                subcategoryName: ad.subcategoryName,
                imageUrl: displayImage || undefined,
                externalUrl: effectiveExternalUrl,
                isExternalEmbed: effectiveIsExternal,
              }}
            />
            <ReportButton
              targetId={ad.id}
              targetType="ad"
              targetTitle={cleanTitle}
              targetAuthor={displayAuthor}
            />
          </div>
        </div>

        {isEmbedMode ? (
          <div className="flex flex-col gap-2">
            <a
              href={externalTargetUrl || `#ad-${ad.id}`}
              target={externalTargetUrl ? "_blank" : undefined}
              rel={externalTargetUrl ? "noopener noreferrer" : undefined}
              onClick={handleOpenAd}
              className="block group/rss"
              title={externalTargetUrl ? "Odpri izvirni oglas v novem zavihku" : undefined}
            >
              <h3 className="text-[15px] font-semibold text-on-surface leading-snug group-hover/rss:text-primary transition-colors line-clamp-2">
                {cleanTitle}
              </h3>
              {cleanDescription && (
                <p className="text-[13px] text-on-surface-variant line-clamp-2 leading-snug mt-0.5">
                  {cleanDescription}
                </p>
              )}
            </a>
            <PostModeMedia
              entryType={entryMode}
              postType="ad"
              title={cleanTitle}
              description={cleanDescription}
              embedCode={ad.embedCode}
              externalUrl={effectiveExternalUrl}
              sourceName={effectiveSourceName}
              sourceDomain={effectiveSourceDomain}
              sourceFavicon={effectiveSourceFavicon}
              imageUrl={displayImage || undefined}
              fallbackImages={[...realStoredImages.slice(1), ...(resolvedExt?.images || [])]}
              isExternalEmbed={effectiveIsExternal}
              onImageClick={externalTargetUrl ? undefined : () => { recordOutboundClick(); window.location.hash = `ad-${ad.id}`; }}
            />
          </div>
        ) : (
          <a
            href={externalTargetUrl || `#ad-${ad.id}`}
            target={externalTargetUrl ? "_blank" : undefined}
            rel={externalTargetUrl ? "noopener noreferrer" : undefined}
            onClick={handleOpenAd}
            className="group/rss flex flex-col sm:flex-row gap-3 items-start rounded-2xl border border-outline-variant/80 overflow-hidden bg-white hover:bg-surface-container-low/40 transition-colors"
            title={externalTargetUrl ? "Odpri izvirni oglas v novem zavihku" : "Odpri samostojno stran tega oglasa"}
          >
            {shouldShowMediaSlot && (
              <div className="w-full sm:w-40 sm:shrink-0 bg-surface-container-low overflow-hidden flex items-center justify-center sm:self-stretch">
                <ResilientEmbedImage
                  alt={cleanTitle}
                  className="w-full h-auto block"
                  src={displayImage}
                  fallbackSrcs={[...realStoredImages.slice(1), ...(resolvedExt?.images || [])]}
                  showLoadingShimmer={true}
                  isMetadataLoading={isExternalMetaLoading && !hasStoredImage}
                  placeholderProps={{
                    postType: 'ad',
                    title: cleanTitle,
                    sourceDomain: effectiveSourceDomain,
                    sourceName: effectiveSourceName,
                    sourceFavicon: effectiveSourceFavicon,
                    externalUrl: effectiveExternalUrl,
                    variant: 'card',
                  }}
                />
              </div>
            )}
            <div className="flex-1 min-w-0 p-3 flex flex-col justify-between gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-on-surface leading-snug group-hover/rss:text-primary transition-colors line-clamp-2">
                  {cleanTitle}
                </h3>
                <span className="text-[14px] font-bold text-primary whitespace-nowrap shrink-0">
                  {displayPrice || 'Po dogovoru'}
                </span>
              </div>
              {cleanDescription && (
                <p className="text-[13px] text-on-surface-variant line-clamp-2 leading-snug">
                  {cleanDescription}
                </p>
              )}
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-primary mt-0.5">
                {externalTargetUrl ? (
                  <>
                    <span>Preberi na viru</span>
                    <ExternalLink className="w-3 h-3" aria-hidden="true" />
                  </>
                ) : (
                  <span>Podrobnosti</span>
                )}
              </span>
            </div>
          </a>
        )}

        {parseTags(ad.tags).length > 0 && (
          <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
            {parseTags(ad.tags).slice(0, 4).map((tag, tagIdx) => (
              <a
                key={`${tag}-${tagIdx}`}
                href={buildTagUrl(tag)}
                onClick={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  if (onTagClick) {
                    onTagClick(tag);
                  } else {
                    navigateApp(buildTagUrl(tag));
                  }
                }}
                className="text-[12px] text-primary hover:underline whitespace-nowrap cursor-pointer"
                title={`Prikaži vse objave z oznako #${tag}`}
              >
                #{tag}
              </a>
            ))}
          </div>
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5 flex-nowrap">
          <div className="flex items-center gap-1 min-w-0">
            <LikeButton
              id={ad.id}
              targetType="ad"
              initialLikesCount={(ad as any).likesCount || 0}
              initialLikedBy={(ad as any).likedBy}
              itemTitle={cleanTitle}
              authorId={ad.authorId}
              targetUrl={externalTargetUrl || undefined}
              showCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              className="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-rose-500 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <ShareMenu
              title={cleanTitle}
              description={cleanDescription || ad.description}
              type="ad"
              id={ad.id}
              url={externalTargetUrl || undefined}
              imageUrl={displayImage || ad.imageUrl}
              category={displayCategory}
              author={displayAuthor}
              price={displayPrice}
              location={displayLocation}
              showCount={true}
              inlineCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              buttonClassName="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <BookmarkButton
              id={ad.id}
              iconClassName="w-3.5 h-3.5"
              className="h-7 w-7 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
              data={{
                id: ad.id,
                type: 'ad',
                category: 'ads',
                categoryName: displayCategory,
                subcategory: ad.subcategory,
                subcategoryName: ad.subcategoryName,
                title: cleanTitle,
                description: cleanDescription,
                location: displayLocation,
                price: displayPrice,
                image: displayImage || undefined,
                imageUrl: displayImage || undefined,
                author: displayAuthor,
                authorName: displayAuthor,
                authorId: ad.authorId,
                authorAvatar: ad.authorAvatar,
                authorRole: ad.authorRole,
                externalUrl: effectiveExternalUrl,
                isExternalEmbed: effectiveIsExternal,
                sourceName: effectiveSourceName,
                sourceDomain: effectiveSourceDomain,
                sourceFavicon: effectiveSourceFavicon,
              }}
            />
          </div>
          {ad.id && (
            <OutboundMetricsCounter
              impressionsCount={impressionsCount}
              clicksCount={clicksCount}
              isExternalLink={Boolean(externalTargetUrl)}
            />
          )}
        </div>
      </div>
    </article>
  );
}

interface MaliOglasiFeedProps {
  onViewChange: (view: 'main') => void;
  searchQuery?: string;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
  selectedCategory?: string;
  onSelectCategory?: (categoryId: string) => void;
}

export function MaliOglasiFeed({
  onViewChange,
  searchQuery = '',
  onNavigatePost,
  onTagClick,
  selectedCategory: controlledSelectedCategory,
  onSelectCategory: controlledOnSelectCategory,
}: MaliOglasiFeedProps) {
  const { users } = useAuth();
  const { currentSeo } = usePageSeo('ads');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [firestoreAds, setFirestoreAds] = useState<FirestoreAd[]>([]);
  const [firestorePosts, setFirestorePosts] = useState<FirestorePost[]>([]);
  const [firestoreEvents, setFirestoreEvents] = useState<FirestoreEvent[]>([]);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const adsListRef = useRef<HTMLDivElement>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);
  
  // Filtering states
  const [internalSelectedCategory, setInternalSelectedCategory] = useState<string>('all');
  const selectedCategory = controlledSelectedCategory ?? internalSelectedCategory;
  const setSelectedCategory = (catId: string) => {
    setInternalSelectedCategory(catId);
    controlledOnSelectCategory?.(catId);
  };
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const [selectedTertiaryCategory, setSelectedTertiaryCategory] = useState<string>('all');
  const [selectedRegion, setSelectedRegion] = useState<string>('all');
  const [sortOption, setSortOption] = useState<string>('newest');
  const [selectedSeller, setSelectedSeller] = useState<string>('all');

  // Load dynamic categories for ads
  const { categories } = useCategories('ads');

  // Deduplicated list of Slovenian towns for the filter dropdown
  const popularTownsList = useMemo(() => {
    const set = new Set<string>();
    POPULAR_SLOVENIA_TOWNS.forEach(t => set.add(t.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'sl'));
  }, []);

  useEffect(() => {
    const unsubAds = subscribeToAds((ads) => {
      setFirestoreAds(ads);
    });
    const unsubPosts = subscribeToPosts((posts) => {
      setFirestorePosts(posts);
    });
    const unsubEvents = subscribeToEvents((events) => {
      setFirestoreEvents(events);
    });
    return () => {
      unsubAds();
      unsubPosts();
      unsubEvents();
    };
  }, []);

  // Find currently active category object
  const activeCategoryObj = useMemo(() => {
    if (selectedCategory === 'all') return null;
    return categories.find(c => c.id === selectedCategory) || null;
  }, [categories, selectedCategory]);

  // All available subcategories (when 'all' is selected, show all unique subcategories across all ad categories)
  const availableSubcategories = useMemo(() => {
    if (activeCategoryObj) {
      return activeCategoryObj.subcategories || [];
    }
    const allSubs: { id: string; name: string; description?: string }[] = [];
    const seen = new Set<string>();
    for (const cat of categories) {
      for (const sub of (cat.subcategories || [])) {
        const key = sub.name.toLowerCase().trim();
        if (!seen.has(sub.id) && !seen.has(key)) {
          seen.add(sub.id);
          seen.add(key);
          allSubs.push(sub);
        }
      }
    }
    return allSubs;
  }, [activeCategoryObj, categories]);

  // Selected subcategory object for name-based matching
  const selectedSubcatObj = useMemo(() => {
    if (selectedSubcategory === 'all') return null;
    for (const cat of categories) {
      const found = (cat.subcategories || []).find(s => 
        s.id === selectedSubcategory || 
        s.name.toLowerCase().trim() === selectedSubcategory.toLowerCase().trim()
      );
      if (found) return found;
    }
    return null;
  }, [categories, selectedSubcategory]);

  // Handle category pill change
  // Handle category pill change
  const handleCategorySelect = (catId: string) => {
    setSelectedCategory(catId);
    setSelectedSubcategory('all');
    setSelectedTertiaryCategory('all');
    setPage(1);
  };

  // Category counts based on real user ads
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: firestoreAds.length };
    for (const cat of categories) {
      counts[cat.id] = firestoreAds.filter(ad => {
        const cLower = cat.name.toLowerCase().trim();
        const aCat = (ad.category || '').toLowerCase().trim();
        const aCatName = (ad.categoryName || '').toLowerCase().trim();
        return ad.category === cat.id || aCat === cLower || aCatName === cLower || aCat.includes(cLower) || aCatName.includes(cLower);
      }).length;
    }
    return counts;
  }, [firestoreAds, categories]);

  // Filter Firestore ads
  const filteredFirestore = useMemo(() => {
    return firestoreAds.filter(ad => {
      const textToMatch = `${getPlainTextSnippet(ad.title)} ${getPlainTextSnippet(ad.description)} ${ad.authorName || ''} ${ad.price || ''} ${ad.category} ${ad.categoryName || ''} ${ad.subcategory || ''} ${ad.subcategoryName || ''} ${ad.location || ''} ${ad.region || ''} ${(ad.tags || []).join(' ')}`;
      const matchesSearch = matchesSearchAndCategory(textToMatch, 'ads', searchQuery);
      
      const aCatLower = (ad.category || '').toLowerCase().trim();
      const aCatNameLower = (ad.categoryName || '').toLowerCase().trim();

      // Category match
      const matchesCat = selectedCategory === 'all' || 
        ad.category === selectedCategory ||
        aCatLower === selectedCategory.toLowerCase().trim() ||
        aCatNameLower === selectedCategory.toLowerCase().trim() ||
        (activeCategoryObj && (
          aCatLower === activeCategoryObj.name.toLowerCase().trim() ||
          aCatNameLower === activeCategoryObj.name.toLowerCase().trim() ||
          aCatLower.includes(activeCategoryObj.name.toLowerCase().trim()) ||
          aCatNameLower.includes(activeCategoryObj.name.toLowerCase().trim())
        ));

      const aSubLower = (ad.subcategory || '').toLowerCase().trim();
      const aSubNameLower = (ad.subcategoryName || '').toLowerCase().trim();
      const targetSubLower = selectedSubcategory.toLowerCase().trim();

      // Subcategory match
      const matchesSubcat = selectedSubcategory === 'all' || 
        ad.subcategory === selectedSubcategory ||
        aSubLower === targetSubLower ||
        aSubNameLower === targetSubLower ||
        (selectedSubcatObj && (
          aSubLower === selectedSubcatObj.name.toLowerCase().trim() ||
          aSubLower === selectedSubcatObj.id.toLowerCase().trim() ||
          aSubNameLower === selectedSubcatObj.name.toLowerCase().trim() ||
          aSubNameLower === selectedSubcatObj.id.toLowerCase().trim()
        ));

      // 3rd Level Category / Make / Brand / Model matching (e.g. Fiat, VW, Apple, etc.)
      let matchesTertiary = true;
      if (selectedTertiaryCategory !== 'all') {
        const target = selectedTertiaryCategory.toLowerCase().trim();
        const adTitle = (ad.title || '').toLowerCase();
        const adDesc = (ad.description || '').toLowerCase();
        const adMake = ((ad as any).make || '').toLowerCase();
        const adBrand = ((ad as any).brand || '').toLowerCase();
        const adThird = ((ad as any).thirdLevelCategory || (ad as any).subSubcategory || '').toLowerCase();
        const adTags = Array.isArray(ad.tags) ? (ad.tags as string[]).map(t => String(t).toLowerCase()).join(' ') : String(ad.tags || '').toLowerCase();

        matchesTertiary = 
          adMake === target ||
          adBrand === target ||
          adThird === target ||
          adTitle.includes(target) ||
          adDesc.includes(target) ||
          adTags.includes(target);

        // Aliases check for common brands (e.g. VW for Volkswagen, iPhone for Apple)
        if (!matchesTertiary) {
          if (target === 'volkswagen' && (adTitle.includes('vw') || adDesc.includes('vw'))) matchesTertiary = true;
          if (target === 'mercedes-benz' && (adTitle.includes('mercedes') || adDesc.includes('mercedes') || adTitle.includes('benz') || adDesc.includes('benz'))) matchesTertiary = true;
          if (target === 'škoda' && (adTitle.includes('skoda') || adDesc.includes('skoda'))) matchesTertiary = true;
          if (target.includes('apple') && (adTitle.includes('iphone') || adDesc.includes('iphone') || adTitle.includes('ipad') || adDesc.includes('ipad') || adTitle.includes('macbook') || adDesc.includes('macbook'))) matchesTertiary = true;
          if (target === 'alfa romeo' && (adTitle.includes('alfa') || adDesc.includes('alfa'))) matchesTertiary = true;
        }
      }

      // Region & City/Location matching
      let matchesReg = false;
      if (selectedRegion === 'all') {
        matchesReg = true;
      } else {
        const target = selectedRegion.toLowerCase().trim();
        const adLoc = (ad.location || '').toLowerCase().trim();
        const adReg = (ad.region || '').toLowerCase().trim();

        if (target.startsWith('city-')) {
          const cleanCity = target.replace('city-', '').trim().toLowerCase();
          if (adLoc.includes(cleanCity) || adReg.includes(cleanCity)) {
            matchesReg = true;
          }
        } else {
          // 1. Direct match on ad.region or ad.location
          if (adReg.includes(target) || adLoc.includes(target)) {
            matchesReg = true;
          } else {
            // 2. Check if selectedRegion is a region ID (e.g. 'osrednjeslovenska', 'podravska', etc.)
            const regObj = SLOVENIA_REGIONS.find(r => r.id === selectedRegion);
            if (regObj) {
              if (
                adReg.includes(regObj.id) ||
                adReg.includes(regObj.name.toLowerCase()) ||
                adReg.includes(regObj.shortName.toLowerCase())
              ) {
                matchesReg = true;
              } else {
                // Check if ad location contains ANY town/city from this region
                for (const city of regObj.cities) {
                  const cLower = city.toLowerCase();
                  if (adLoc.includes(cLower) || adReg.includes(cLower)) {
                    matchesReg = true;
                    break;
                  }
                }
              }
            }
          }
        }
      }

      // Seller filter match
      const matchesSeller = selectedSeller === 'all' || 
        (ad.authorName && ad.authorName.toLowerCase().trim() === selectedSeller.toLowerCase().trim()) ||
        (ad.authorName && ad.authorName.toLowerCase().includes(selectedSeller.toLowerCase().trim()));

      return matchesSearch && matchesCat && matchesSubcat && matchesTertiary && matchesReg && matchesSeller;
    });
  }, [firestoreAds, searchQuery, selectedCategory, activeCategoryObj, selectedSubcategory, selectedSubcatObj, selectedTertiaryCategory, selectedRegion, selectedSeller]);

  // Unified items (native ads + cross-feed promoted posts/events pinned to 'ads')
  type UnifiedAd =
    | { type: 'firestore'; data: FirestoreAd }
    | { type: 'promo_post'; data: FirestorePost }
    | { type: 'promo_event'; data: FirestoreEvent };

  const allAds: UnifiedAd[] = useMemo(() => {
    const items: UnifiedAd[] = filteredFirestore.map(a => ({ type: 'firestore' as const, data: a }));
    const seenIds = new Set(filteredFirestore.map(a => a.id));

    firestorePosts.forEach(post => {
      if (post.status === 'osnutek' || post.status === 'rejected') return;
      if (seenIds.has(post.id)) return;
      if (isItemPromotedInSection(post, 'ads')) {
        seenIds.add(post.id);
        items.push({ type: 'promo_post', data: post });
      }
    });

    firestoreEvents.forEach(ev => {
      if (ev.status === 'rejected') return;
      if (seenIds.has(ev.id)) return;
      if (isItemPromotedInSection(ev, 'ads')) {
        seenIds.add(ev.id);
        items.push({ type: 'promo_event', data: ev });
      }
    });

    return items;
  }, [filteredFirestore, firestorePosts, firestoreEvents]);

  // Helper to check promotion status
  const checkAdPromoted = (item: UnifiedAd): boolean => {
    if (item.type === 'promo_post' || item.type === 'promo_event') {
      return true;
    }
    const ad = item.data;
    if (ad.promotion) {
      return isItemPromotedInSection(ad, 'ads', selectedCategory, selectedSubcategory);
    }
    if (ad.isPromoted) {
      if (ad.promotedUntil) {
        return new Date(ad.promotedUntil).getTime() > Date.now();
      }
      return true;
    }
    return false;
  };

  // Sorting: ALWAYS put actively promoted (PROMO / OGLAS) items at the very top of the feed
  const sortedAds = useMemo(() => {
    const copy = [...allAds];
    copy.sort((a, b) => {
      const aPromoted = checkAdPromoted(a);
      const bPromoted = checkAdPromoted(b);

      if (aPromoted && !bPromoted) return -1;
      if (!aPromoted && bPromoted) return 1;
      if (aPromoted && bPromoted) {
        const promoCmp = comparePromotedItems(a.data as any, b.data as any);
        if (promoCmp !== 0) return promoCmp;
      }

      // If both or neither are promoted, sort according to selected option
      if (sortOption === 'price-asc') {
        const priceA = parseFloat((String((a.data as any).price || '')).replace(/[^0-9.]/g, '')) || 0;
        const priceB = parseFloat((String((b.data as any).price || '')).replace(/[^0-9.]/g, '')) || 0;
        return priceA - priceB;
      } else if (sortOption === 'price-desc') {
        const priceA = parseFloat((String((a.data as any).price || '')).replace(/[^0-9.]/g, '')) || 0;
        const priceB = parseFloat((String((b.data as any).price || '')).replace(/[^0-9.]/g, '')) || 0;
        return priceB - priceA;
      }
      return 0;
    });
    return copy;
  }, [allAds, sortOption, selectedCategory, selectedSubcategory]);

  const PAGE_SIZE = 10;
  const currentLimit = page * PAGE_SIZE;
  const visibleAds = sortedAds.slice(0, currentLimit);
  const hasMore = currentLimit < sortedAds.length;

  const handleLoadMore = () => {
    setIsLoading(true);
    setTimeout(() => {
      setPage(prev => prev + 1);
      setIsLoading(false);
    }, 450);
  };

  const handleResetFilters = () => {
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setSelectedTertiaryCategory('all');
    setSelectedRegion('all');
    setSortOption('newest');
    setSelectedSeller('all');
    setPage(1);
  };

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="px-3 sm:px-4 py-3.5 bg-white border-b border-outline-variant/80 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5 flex-1 min-w-[220px]">
          <h1 className="text-[20px] font-bold text-on-surface tracking-tight flex items-center gap-2">
            <ShoppingBag className="w-5 h-5 text-primary shrink-0" />
            <span>{currentSeo?.h1 || 'Mali oglasi'}</span>
          </h1>
          <h2 className="text-[13px] text-on-surface-variant">
            {currentSeo?.h2 || 'Objavite oglas ročno, s povezavo (URL) ali prek videa'}
          </h2>
        </div>
        <button 
          onClick={() => setIsComposeOpen(true)}
          className="flex-shrink-0 whitespace-nowrap px-4 py-2 rounded-full bg-primary hover:bg-primary-container text-white text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" />
          <span>Objavi oglas</span>
        </button>
      </div>

      {/* X-style 3-mode quick composer for Mali oglasi */}
      <QuickComposeBar defaultType="ad" placeholder="Objavite mali oglas, prilepite povezavo oglasa ali video…" />

      {/* Sticky Categories Bar directly below CategoryTabsBar */}
      <AdsCategoriesStickyBar
        categories={categories}
        categoryCounts={categoryCounts}
        selectedCategory={selectedCategory}
        onSelectCategory={(catId) => {
          setSelectedCategory(catId);
          setSelectedSubcategory('all');
          setSelectedTertiaryCategory('all');
          setPage(1);
        }}
        totalResultsCount={filteredFirestore.length}
        scrollTargetRef={adsListRef}
        bottomStickyRef={filterBarRef}
      />

      {/* Secondary & Tertiary Dropdown Filters Component */}
      <AdsCategoryLocationFilter
        categories={categories}
        categoryCounts={categoryCounts}
        selectedCategory={selectedCategory}
        onSelectCategory={(catId) => {
          setSelectedCategory(catId);
          setPage(1);
        }}
        selectedSubcategory={selectedSubcategory}
        onSelectSubcategory={(subId) => {
          setSelectedSubcategory(subId);
          setSelectedTertiaryCategory('all');
          setPage(1);
        }}
        selectedTertiaryCategory={selectedTertiaryCategory}
        onSelectTertiaryCategory={(tertiary) => {
          setSelectedTertiaryCategory(tertiary);
          setPage(1);
        }}
        selectedRegion={selectedRegion}
        onSelectRegion={(reg) => {
          setSelectedRegion(reg);
          setPage(1);
        }}
        sortOption={sortOption}
        onSelectSortOption={(sort) => {
          setSortOption(sort);
          setPage(1);
        }}
        totalResultsCount={filteredFirestore.length}
        onResetFilters={handleResetFilters}
        searchQuery={searchQuery}
        hideCategoriesBar={true}
        sticky={true}
        containerRef={filterBarRef}
      />

      {/* Ads List */}
      <div
        ref={adsListRef}
        className="flex flex-col divide-y divide-outline-variant/75 border-y border-outline-variant/75"
      >
        {visibleAds.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 text-center text-outline border border-surface-container/50">
            Ni najdenih oglasov za izbrane kriterije (kategorija, podkategorija ali regija).
          </div>
        ) : (
          visibleAds.map((item, idx) => {
            if (item.type === 'promo_post') {
              return (
                <div key={`promo-post-in-ads-${item.data.id}-${idx}`} className={getFeedCardAnimationClass(idx, PAGE_SIZE)}>
                  <FirestorePostCard
                    post={item.data}
                    feedSection="ads"
                    onNavigatePost={onNavigatePost}
                    onTagClick={onTagClick}
                  />
                </div>
              );
            }

            if (item.type === 'promo_event') {
              const ev = item.data;
              const resolvedDate = resolveEventDisplayDate(ev);
              const rawName = (ev.authorName || (ev as any).organizer || '').trim() || 'Organizator';
              const resolvedAvatar = resolveUserUploadedAvatar(ev.authorAvatar, ev.authorId, rawName, users);
              return (
                <div key={`promo-event-in-ads-${ev.id}-${idx}`} className={getFeedCardAnimationClass(idx, PAGE_SIZE)}>
                  <EventPost
                    id={ev.id}
                    title={ev.title}
                    organizer={rawName}
                    authorName={rawName}
                    authorId={ev.authorId}
                    authorAvatar={resolvedAvatar}
                    authorRole={ev.authorRole}
                    category={ev.category}
                    categoryName={ev.categoryName || ev.category || 'Dogodek'}
                    location={resolvedDate.location || ev.location || ev.region || 'Slovenija'}
                    region={ev.region}
                    date={resolvedDate.dateInfo.fullDate}
                    eventTime={resolvedDate.eventTime || ev.eventTime}
                    eventDates={ev.eventDates}
                    eventSchedule={ev.eventSchedule}
                    month={resolvedDate.dateInfo.month}
                    day={resolvedDate.dateInfo.day}
                    price={ev.price || 'Vstop prost'}
                    ticketUrl={ev.ticketUrl}
                    description={ev.description}
                    image={ev.imageUrl}
                    interestedCount={ev.interestedCount}
                    likesCount={ev.likesCount || 0}
                    tags={ev.tags}
                    isPromoted={true}
                    promotionBadgeType={ev.promotionBadgeType || ev.promotion?.badgeType || 'PROMO'}
                    embedCode={(ev as any).embedCode}
                    externalUrl={(ev as any).externalUrl}
                    isExternalEmbed={(ev as any).isExternalEmbed}
                    onNavigatePost={onNavigatePost}
                    onTagClick={onTagClick}
                  />
                </div>
              );
            }

            const ad = item.data;
            const isPromoted = checkAdPromoted(item);
            const badgeType = ad.promotionBadgeType || ad.promotion?.badgeType || 'PROMO';

            return (
              <div key={`fs-ad-${ad.id}-${idx}`} className={getFeedCardAnimationClass(idx, PAGE_SIZE)}>
                <MaliOglasiFeedAdCard
                  ad={ad}
                  isPromoted={isPromoted}
                  badgeType={badgeType}
                  users={users}
                  onTagClick={onTagClick}
                />
              </div>
            );
          })
        )}
      </div>

      {/* Load More Button */}
      {visibleAds.length > 0 && hasMore && (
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
            <span>{isLoading ? 'Nalaganje oglasov...' : 'Naloži še oglasov'}</span>
          </button>
          <span className="font-body-sm text-xs text-outline">
            Prikazano {visibleAds.length} od {sortedAds.length} oglasov
          </span>
        </div>
      )}

      <ComposeModal 
        isOpen={isComposeOpen} 
        onClose={() => setIsComposeOpen(false)} 
        initialType="ad" 
      />
    </div>
  );
}
