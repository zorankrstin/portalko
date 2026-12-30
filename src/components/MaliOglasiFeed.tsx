import React, { useState, useEffect, useMemo } from 'react';
import { ShareMenu } from "./ShareMenu";
import { BookmarkButton } from "./BookmarkButton";
import { ReportButton } from "./ReportButton";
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
import { AdsCategoryLocationFilter } from './ads/AdsCategoryLocationFilter';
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
import { getExternalSourceUrl } from '../utils/postModeUtils';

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

  return (
    <article
      className={`px-3 sm:px-4 py-3.5 transition-colors hover:bg-surface-container-low/45 flex flex-col gap-3 min-w-0 ${
        isPromoted ? 'bg-amber-50/40' : 'bg-white'
      }`}
    >
      {/* 1. ROW: Profile image, user name (+ subtle meta) on top-left; actions on top-right */}
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0 flex-1">
          <a
            href={`/avtor/${slugify(ad.authorName || 'Uporabnik')}`}
            data-author-name={ad.authorName || 'Uporabnik'}
            data-author-id={ad.authorId}
            data-author-avatar={authorAvatar || ''}
            data-author-role={ad.authorRole || 'uporabnik'}
            data-post-id={ad.id}
            data-post-type="ad"
            data-post-title={ad.title}
            data-post-image={displayImage || ad.imageUrl}
            data-post-category={ad.categoryName || ad.category}
            data-post-price={displayPrice}
            data-post-location={ad.location || ad.region}
            className="shrink-0 group/avatar focus:outline-none"
            title={`Ogled profila: ${ad.authorName || 'Uporabnik'}`}
          >
            <UserAvatar
              src={authorAvatar}
              name={ad.authorName || 'Uporabnik'}
              userId={ad.authorId}
              role={ad.authorRole}
              size="md"
              className="w-10 h-10 sm:w-11 sm:h-11 ring-2 ring-primary/10 group-hover/avatar:ring-primary/40 shadow-xs transition-all"
            />
          </a>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 flex-wrap">
              <a
                href={`/avtor/${slugify(ad.authorName || 'Uporabnik')}`}
                data-author-name={ad.authorName || 'Uporabnik'}
                data-author-id={ad.authorId}
                data-author-avatar={authorAvatar || ''}
                data-author-role={ad.authorRole || 'uporabnik'}
                data-post-id={ad.id}
                data-post-type="ad"
                data-post-title={ad.title}
                data-post-image={displayImage || ad.imageUrl}
                data-post-category={ad.categoryName || ad.category}
                data-post-price={displayPrice}
                data-post-location={ad.location || ad.region}
                className="font-label-md text-xs font-bold text-on-surface hover:text-primary hover:underline break-words leading-snug transition-colors"
                title={`Ogled profila: ${ad.authorName || 'Uporabnik'}`}
              >
                {ad.authorName || 'Uporabnik'}
              </a>
              {isAuthorVerified && <VerifiedBadge size="xs" />}
            </div>
            <div className="flex flex-wrap items-center gap-1.5 font-body-sm text-xs text-outline mt-0.5">
              <span className="text-primary font-semibold">{ad.categoryName || ad.category || 'Mali oglas'}</span>
              {ad.subcategoryName && (
                <>
                  <span>•</span>
                  <span>{ad.subcategoryName}</span>
                </>
              )}
              <span>•</span>
              <span className="inline-flex items-center gap-0.5">
                <MapPin className="w-3 h-3 text-primary shrink-0" />
                {ad.location || ad.region || 'Slovenija'}
              </span>
              {(effectiveIsExternal || effectiveExternalUrl) && (
                <>
                  <span>•</span>
                  <ExternalSourceInline
                    isExternalEmbed={effectiveIsExternal}
                    externalUrl={effectiveExternalUrl}
                    sourceName={effectiveSourceName}
                    sourceDomain={effectiveSourceDomain}
                    sourceFavicon={effectiveSourceFavicon}
                  />
                </>
              )}
            </div>
          </div>
        </div>

        <div className="flex flex-col-reverse sm:flex-row items-end sm:items-center gap-1 shrink-0">
          {isPromoted && (
            <div className="sm:mr-1">
              <PromotedBadge type={badgeType} size="sm" />
            </div>
          )}
          <div className="flex items-center gap-1 shrink-0">
            <BookmarkButton
            id={ad.id}
            data={{
              id: ad.id,
              type: 'ad',
              category: 'ads',
              categoryName: ad.categoryName || ad.category,
              subcategory: ad.subcategory,
              subcategoryName: ad.subcategoryName,
              title: cleanTitle,
              description: cleanDescription,
              location: ad.location || ad.region,
              price: displayPrice,
              image: displayImage || undefined,
              imageUrl: displayImage || undefined,
              author: ad.authorName,
              authorName: ad.authorName,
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
          <ShareMenu
            title={cleanTitle}
            description={cleanDescription}
            type="ad"
            id={ad.id}
            imageUrl={displayImage || undefined}
            category={ad.categoryName || ad.category}
            author={ad.authorName}
            price={displayPrice}
            location={ad.location || ad.region}
          />
            <ReportButton
              targetId={ad.id}
              targetType="ad"
              targetTitle={cleanTitle}
              targetAuthor={ad.authorName}
            />
          </div>
        </div>
      </div>

      {/* 2. ROW: Featured photo (left) alongside H2 title, post text & tags (right) */}
      <div className={`flex ${shouldShowMediaSlot ? 'flex-col sm:flex-row sm:items-start gap-3.5 sm:gap-4' : 'flex-col gap-3'}`}>
        {shouldShowMediaSlot && (
          <a
            href={externalTargetUrl || `#ad-${ad.id}`}
            target={externalTargetUrl ? "_blank" : undefined}
            rel={externalTargetUrl ? "noopener noreferrer" : undefined}
            onClick={
              externalTargetUrl
                ? undefined
                : (e) => {
                    e.preventDefault();
                    window.location.hash = `ad-${ad.id}`;
                  }
            }
            className="w-fit max-w-full sm:max-w-[176px] md:max-w-[200px] bg-surface-container-low/70 border border-surface-container rounded-xl p-1 shrink-0 relative flex items-center justify-center overflow-hidden cursor-pointer group"
            title={externalTargetUrl ? "Odpri izvirni oglas v novem zavihku" : "Odpri samostojno stran tega oglasa"}
          >
            <ResilientEmbedImage
              alt={cleanTitle}
              className="block max-w-full max-h-[220px] sm:max-h-[180px] w-auto h-auto object-contain rounded-lg transition-transform duration-300 group-hover:scale-[1.015]"
              placeholderClassName="w-40 min-h-[120px] rounded-lg"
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
          </a>
        )}
        <div className="flex flex-col gap-2.5 flex-1 min-w-0">
          <h2 className="font-headline-sm text-headline-sm font-normal text-on-surface leading-tight hover:text-primary transition-colors">
            <a
              href={externalTargetUrl || `#ad-${ad.id}`}
              target={externalTargetUrl ? "_blank" : undefined}
              rel={externalTargetUrl ? "noopener noreferrer" : undefined}
              onClick={
                externalTargetUrl
                  ? undefined
                  : (e) => {
                      e.preventDefault();
                      window.location.hash = `ad-${ad.id}`;
                    }
              }
              title={externalTargetUrl ? "Odpri izvirni oglas v novem zavihku" : undefined}
            >
              {cleanTitle}
            </a>
          </h2>
          <p className="font-body-sm text-body-sm text-on-surface-variant line-clamp-3">
            {cleanDescription}
          </p>
          {parseTags(ad.tags).length > 0 && (
            <div className="flex flex-wrap gap-1.5">
              {parseTags(ad.tags).slice(0, 6).map((tag, tagIdx) => (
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
                  className="font-label-md text-label-md font-medium text-primary/90 hover:text-on-primary bg-primary/8 hover:bg-primary px-2 py-0.5 rounded-md border border-primary/15 transition-colors cursor-pointer"
                  title={`Prikaži vse objave z oznako #${tag}`}
                >
                  #{tag}
                </a>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* FOOTER: Price & actions */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-surface-container-low">
        <span className="font-headline-sm text-headline-sm font-black text-primary">
          {displayPrice || 'Po dogovoru'}
        </span>
        <div className="flex items-center gap-2 flex-wrap">
          <ShareMenu
            title={ad.title}
            description={cleanDescription || ad.description}
            type="ad"
            id={ad.id}
            imageUrl={displayImage || ad.imageUrl}
            showLabel={true}
            buttonClassName="px-2.5 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface font-label-md text-xs font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer border border-surface-container"
          />
          {externalTargetUrl ? (
            <a
              href={externalTargetUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5"
              title={`Odpri izvirni oglas na ${effectiveSourceDomain || extractDomainFromUrl(externalTargetUrl)}`}
            >
              <span>Odpri vir</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          ) : (
            <>
              {effectiveExternalUrl && (
                <a
                  href={normalizeExternalUrl(effectiveExternalUrl)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-primary font-label-md text-xs font-semibold transition-colors inline-flex items-center gap-1.5 border border-primary/25"
                  title={`Odpri izvirni oglas na ${effectiveSourceDomain || extractDomainFromUrl(effectiveExternalUrl)}`}
                >
                  <span>Odpri vir</span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
              <button
                onClick={() => {
                  window.location.hash = `ad-${ad.id}`;
                }}
                className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-md text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
              >
                {effectiveExternalUrl ? <Search className="w-3.5 h-3.5" /> : <Phone className="w-3.5 h-3.5" />}
                <span>{effectiveExternalUrl ? 'Podrobnosti' : 'Kontakt'}</span>
              </button>
            </>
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
}

export function MaliOglasiFeed({ onViewChange, searchQuery = '', onNavigatePost, onTagClick }: MaliOglasiFeedProps) {
  const { users } = useAuth();
  const { currentSeo } = usePageSeo('ads');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [firestoreAds, setFirestoreAds] = useState<FirestoreAd[]>([]);
  const [firestorePosts, setFirestorePosts] = useState<FirestorePost[]>([]);
  const [firestoreEvents, setFirestoreEvents] = useState<FirestoreEvent[]>([]);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  
  // Filtering states
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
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

      {/* Dedicated Category Badges and Dropdown Filter Component */}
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
      />

      {/* Ads List */}
      <div className="flex flex-col divide-y divide-outline-variant/75 border-y border-outline-variant/75">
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
