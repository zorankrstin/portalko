import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Percent, 
  Search, 
  ChevronDown, 
  CheckCircle2, 
  ShieldCheck, 
  PlusCircle, 
  Copy, 
  Check, 
  ExternalLink, 
  Clock, 
  ArrowRight, 
  Zap, 
  Award, 
  Truck, 
  Star, 
  ThumbsUp, 
  X, 
  Tag, 
  SlidersHorizontal, 
  Timer,
  Sparkles,
  MapPin,
  UploadCloud,
  Image as ImageIcon,
  Link as LinkIcon,
  Share2,
  Loader2,
  Trash2,
  AlertTriangle,
  Lock,
  Shield,
  UserCheck
} from 'lucide-react';
import { RichTextEditor, RichTextEditorRef } from './RichTextEditor';
import {
  uploadImageFileToStorage,
  uploadDataUrlIfPresent,
  replaceDataUrlsInHtmlWithStorage,
  MAX_STORAGE_FILE_BYTES,
} from '../services/storageService';
import { UserAvatar } from './common/UserAvatar';
import { isDummyAvatar } from '../utils/avatarUtils';
import { formatBytesSlovenian } from '../utils/imageUtils';
import { parseSocialEmbed } from '../utils/embedUtils';
import { 
  DealItem, 
  HERO_BENTO_DEALS, 
  INITIAL_DEALS 
} from '../data/mockDealsData';
import { BookmarkButton } from './BookmarkButton';
import { ShareMenu } from './ShareMenu';
import { ReportButton } from './ReportButton';
import { AdminEditPostButton } from './common/AdminEditPostButton';
import { OutboundMetricsCounter } from './common/OutboundMetricsCounter';
import { useOutboundCardMetrics } from '../services/postMetricsService';
import { LikeButton } from './LikeButton';
import { LoginModal } from './LoginModal';
import { useAuth } from '../contexts/AuthContext';
import {
  subscribeToPosts,
  subscribeToAds,
  subscribeToEvents,
  createPostInFirestore,
  FirestorePost,
  FirestoreAd,
  FirestoreEvent,
} from '../services/firestoreService';
import { PostDetailTarget } from '../types';
import { matchesSearchAndCategory } from '../utils/searchUtils';
import { getFeedCardAnimationClass } from '../utils/animationUtils';
import { slugify, buildPostUrl, buildTagUrl, navigateApp } from '../utils/urlUtils';
import { parseTags } from '../utils/tagUtils';
import { getPlainTextSnippet } from '../utils/textUtils';
import { getExternalSourceUrl, inferPostEntryType } from '../utils/postModeUtils';
import { PostModeMedia } from './posts/PostModeMedia';
import { useCategories } from '../hooks/useCategories';
import { SLOVENIA_REGIONS, POPULAR_SLOVENIA_TOWNS } from '../services/categoryService';
import { PromotedBadge } from './common/PromotedBadge';
import { UserDisplayName } from './common/UserDisplayName';
import { isItemPromotedInSection, comparePromotedItems } from '../services/promotionService';
import { PromotionConfig, PromotionBadgeType } from '../types';
import { FirestorePostCard } from './posts/FirestorePostCard';
import { AdPost } from './posts/AdPost';
import { EventPost } from './posts/EventPost';
import { resolveEventDisplayDate, formatSlovenianDate } from '../utils/dateUtils';
import { DealsCategoryLocationFilter } from './deals/DealsCategoryLocationFilter';
import { SectionCategoriesStickyBar } from './common/SectionCategoriesStickyBar';
import { canUserPostContentType } from '../utils/permissionUtils';
import { usePageSeo } from '../services/seoSettingsService';
import { ExternalEmbedFetcherBox } from './common/ExternalEmbedFetcherBox';
import { ExternalSourceInline } from './common/ExternalSourceEmbedCard';
import { ResilientEmbedImage } from './common/EmbedThumbnailPlaceholder';
import { QuickComposeBar } from './common/QuickComposeBar';
import { ComposeModal } from './ComposeModal';
import {
  extractDomainFromUrl,
  fetchExternalEmbedUrl,
  filterRealStoredImages,
  resolvePostExternalUrlCandidate,
  useResolvedExternalEmbedState,
  type ExternalEmbedMetadata,
} from '../services/externalEmbedService';

interface DealsFeedProps {
  onViewChange: (view: 'main') => void;
  searchQuery?: string;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
  selectedCategory?: string;
  onSelectCategory?: (categoryId: string) => void;
}

export function DealsFeed({
  onViewChange,
  searchQuery = '',
  onNavigatePost,
  onTagClick,
  selectedCategory: controlledSelectedCategory,
  onSelectCategory: controlledOnSelectCategory,
}: DealsFeedProps) {
  const { currentUser } = useAuth();
  const { currentSeo } = usePageSeo('deals');
  
  // State
  const [localSearch, setLocalSearch] = useState('');
  const [selectedStatus, setSelectedStatus] = useState<string>('all');
  const [internalSelectedCategory, setInternalSelectedCategory] = useState<string>('all');
  const selectedCategory = controlledSelectedCategory ?? internalSelectedCategory;
  const setSelectedCategory = (catId: string) => {
    setInternalSelectedCategory(catId);
    controlledOnSelectCategory?.(catId);
  };
  const [selectedSubcategory, setSelectedSubcategory] = useState<string>('all');
  const [selectedTertiaryCategory, setSelectedTertiaryCategory] = useState<string>('all');
  const [selectedRegion, setSelectedRegion] = useState<string>('all');
  const [selectedType, setSelectedType] = useState<string>('all');
  const [sortOption, setSortOption] = useState<string>('newest');
  const dealsListRef = useRef<HTMLDivElement>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);
  const [page, setPage] = useState(1);
  const [isLoadingMore, setIsLoadingMore] = useState(false);

  // Dynamic categories
  const { categories } = useCategories('deals');
  
  // Interactive state
  const [copiedCodeId, setCopiedCodeId] = useState<string | null>(null);
  const [userDeals, setUserDeals] = useState<DealItem[]>([]);
  const [votesMap, setVotesMap] = useState<Record<string, number>>({});
  const [votedSet, setVotedSet] = useState<Set<string>>(new Set());

  // Modal State
  const [isSubmitModalOpen, setIsSubmitModalOpen] = useState(false);
  const [showAuthWarning, setShowAuthWarning] = useState<null | 'guest' | 'registered'>(null);
  const [isLoginModalOpen, setIsLoginModalOpen] = useState(false);
  const [isUnifiedComposeOpen, setIsUnifiedComposeOpen] = useState(false);
  const canUserPostDeals = canUserPostContentType(currentUser?.role, 'deal', currentUser);

  const handleOpenSubmitDeal = () => {
    if (!currentUser || currentUser.role === 'guest') {
      setShowAuthWarning('guest');
      return;
    }
    if (!canUserPostDeals) {
      setShowAuthWarning('registered');
      return;
    }
    setIsUnifiedComposeOpen(true);
  };

  const [modalForm, setModalForm] = useState({
    store: '',
    title: '',
    subtitle: '',
    description: '',
    category: 'tehnika' as 'tehnika' | 'prehrana' | 'turizem' | 'sport' | 'dom' | 'avto',
    locationType: 'online' as 'online' | 'physical',
    region: 'all',
    location: '',
    code: '',
    discount: '-20%',
    oldPrice: '',
    newPrice: '',
    startDate: '',
    expirationDate: '',
    link: '',
    tagsString: '',
    date: 'Velja do konca meseca',
    image: '',
    images: [] as string[],
    embedCode: '',
    isExternalEmbed: false,
    externalUrl: '',
    sourceName: '',
    sourceDomain: '',
    sourceFavicon: '',
    fetchedAt: '',
  });
  const [photoMode, setPhotoMode] = useState<'upload' | 'url'>('upload');
  const pendingPhotoFilesRef = useRef<Map<string, File>>(new Map());
  const uploadedPhotoUrlsRef = useRef<Map<string, string>>(new Map());
  const [urlPhotoInput, setUrlPhotoInput] = useState('');
  const editorRef = useRef<RichTextEditorRef>(null);
  const [isSubmittingDeal, setIsSubmittingDeal] = useState(false);
  const [dealUploadProgress, setDealUploadProgress] = useState('');
  const [photoUploadPercentMap, setPhotoUploadPercentMap] = useState<Record<string, number>>({});
  const [dealUploadProgressState, setDealUploadProgressState] = useState<{
    overallPercent: number;
    uploadedCount: number;
    totalCount: number;
    transferredBytes: number;
    totalBytes: number;
    stageLabel: string;
    phase: 'uploading' | 'saving' | 'done';
  } | null>(null);
  const [submitErrorMsg, setSubmitErrorMsg] = useState('');
  const [submitSuccess, setSubmitSuccess] = useState(false);
  const [isQuickFetchingEmbedUrl, setIsQuickFetchingEmbedUrl] = useState(false);
  const [quickFetchEmbedError, setQuickFetchEmbedError] = useState('');

  const applyFetchedExternalDealMeta = (meta: ExternalEmbedMetadata) => {
    const htmlDesc = meta.description
      ? `<p>${meta.description.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`
      : '';
    if (htmlDesc) {
      editorRef.current?.setContent(htmlDesc);
    }
    setModalForm(prev => {
      const existingImages = new Set(prev.images);
      const newFetchedImages = (meta.images || []).filter(u => !existingImages.has(u)).slice(0, 4);
      const mergedImages = [...newFetchedImages, ...prev.images];
      return {
        ...prev,
        isExternalEmbed: true,
        externalUrl: meta.url,
        sourceName: meta.siteName,
        sourceDomain: meta.domain,
        sourceFavicon: meta.faviconUrl,
        fetchedAt: meta.fetchedAt,
        store: prev.store.trim() || meta.siteName || meta.domain,
        title: meta.partial ? (prev.title.trim() ? prev.title : meta.title) : (meta.title || prev.title),
        description: htmlDesc || prev.description,
        newPrice: meta.price || prev.newPrice,
        oldPrice: meta.oldPrice || prev.oldPrice,
        discount: meta.discount || prev.discount,
        link: meta.url || prev.link,
        tagsString: prev.tagsString.trim() || (meta.tags ? meta.tags.join(', ') : ''),
        image: mergedImages[0] || prev.image,
        images: mergedImages,
      };
    });
  };

  const handleQuickFetchDealFromEmbedCode = async () => {
    const raw = modalForm.embedCode.trim();
    if (!raw || isQuickFetchingEmbedUrl) return;
    setIsQuickFetchingEmbedUrl(true);
    setQuickFetchEmbedError('');
    try {
      const meta = await fetchExternalEmbedUrl(raw);
      applyFetchedExternalDealMeta(meta);
      if (meta.partial && meta.warning) {
        setQuickFetchEmbedError(meta.warning);
      }
    } catch (err: any) {
      setQuickFetchEmbedError(err?.message || 'Podatkov in fotografij s povezave ni bilo mogoče samodejno pridobiti.');
    } finally {
      setIsQuickFetchingEmbedUrl(false);
    }
  };

  // Cross-feed promoted posts/ads/events targeted at Akcije ('deals')
  const [otherFirestorePosts, setOtherFirestorePosts] = useState<FirestorePost[]>([]);
  const [otherFirestoreAds, setOtherFirestoreAds] = useState<FirestoreAd[]>([]);
  const [otherFirestoreEvents, setOtherFirestoreEvents] = useState<FirestoreEvent[]>([]);

  // Subscribe to Firestore for real community deals & cross-feed promotions
  useEffect(() => {
    const isDealDoc = (p: FirestorePost) =>
      p.category === 'deal' ||
      p.category === 'ugodnosti' ||
      p.category?.startsWith('deal') ||
      p.categoryName === 'Ugodnosti' ||
      p.categoryName === 'Ugodnost' ||
      p.id.startsWith('deal-') ||
      p.id.startsWith('hero-bento-');

    const unsubPosts = subscribeToPosts((posts) => {
      const dealPosts = posts
        .filter(isDealDoc)
        .map(p => ({
          id: p.id,
          title: p.title.replace(/^\[Ugodnost\]\s*/i, ''),
          partner: p.authorName || 'Član skupnosti',
          partnerRole: p.authorRole || 'Uporabniški predlog',
          partnerInitial: (p.authorName || 'Č')[0].toUpperCase(),
          partnerLogoBg: 'bg-primary text-on-primary',
          partnerAvatar: (p.authorAvatar && !isDummyAvatar(p.authorAvatar)) ? p.authorAvatar : undefined,
          category: (p.category === 'deal' ? 'tehnika' : (p.category || 'tehnika')) as any,
          categoryName: (p.categoryName && p.categoryName !== 'Ugodnosti' && p.categoryName !== 'Ugodnost') ? p.categoryName : (p.subcategoryName || ''),
          subcategory: p.subcategory || '',
          subcategoryName: p.subcategoryName || '',
          region: p.region || p.location || 'Vsa Slovenija',
          location: p.location || undefined,
          discount: p.discount || p.price || 'Ugodnost',
          oldPrice: p.oldPrice,
          newPrice: p.newPrice,
          startDate: p.startDate,
          expirationDate: p.expirationDate,
          dealType: (p.promoCode && p.promoCode.trim()) ? ('code' as const) : ('sale' as const),
          dealTypeName: (p.promoCode && p.promoCode.trim()) ? 'Koda za popust' : 'Letak & Akcija',
          date: p.expirationDate ? `Velja do ${p.expirationDate}` : 'Pravkar objavljeno',
          description: p.content,
          code: (p.promoCode && p.promoCode.trim()) ? p.promoCode.trim() : undefined,
          link: p.dealLink || p.externalUrl || '#',
          votes: (p.likesCount || 0) + 1,
          verifiedText: 'Članski predlog',
          statusTag: 'today' as const,
          image: filterRealStoredImages([p.imageUrl, ...(p.images || []), ...(p.imageUrls || [])])[0] || '',
          _hasStoredImage: filterRealStoredImages([p.imageUrl, ...(p.images || []), ...(p.imageUrls || [])]).length > 0,
          images: filterRealStoredImages([p.imageUrl, ...(p.images || []), ...(p.imageUrls || [])]),
          embedCode: p.embedCode,
          isExternalEmbed: p.isExternalEmbed,
          externalUrl: p.externalUrl || (p.isExternalEmbed ? p.dealLink : undefined),
          sourceName: p.sourceName,
          sourceDomain: p.sourceDomain,
          sourceFavicon: p.sourceFavicon,
          fetchedAt: p.fetchedAt,
          tags: parseTags(p.tags),
          isPromoted: p.isPromoted,
          promotedUntil: p.promotedUntil,
          promotionBadgeType: p.promotionBadgeType,
          promotion: p.promotion,
        }));
      setUserDeals(dealPosts);
      setOtherFirestorePosts(posts.filter(p => !isDealDoc(p)));
    });

    const unsubAds = subscribeToAds((ads) => setOtherFirestoreAds(ads));
    const unsubEvents = subscribeToEvents((events) => setOtherFirestoreEvents(events));

    return () => {
      unsubPosts();
      unsubAds();
      unsubEvents();
    };
  }, []);

  const handleCopy = (code: string, id: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCodeId(id);
    setTimeout(() => {
      setCopiedCodeId(null);
    }, 2000);
  };

  const handleVote = (id: string, initialVotes: number) => {
    if (votedSet.has(id)) return;
    setVotedSet(prev => new Set(prev).add(id));
    setVotesMap(prev => ({
      ...prev,
      [id]: (prev[id] ?? initialVotes) + 1,
    }));
  };

  // Active Category Object
  const activeCategoryObj = useMemo(() => {
    if (selectedCategory === 'all') return null;
    return categories.find(c => c.id === selectedCategory) || null;
  }, [categories, selectedCategory]);

  // All available subcategories (when 'all' is selected, show all unique subcategories across all deals categories)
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

  const handleCategorySelect = (catId: string) => {
    setSelectedCategory(catId);
    setSelectedSubcategory('all');
    setSelectedTertiaryCategory('all');
    setPage(1);
  };

  const handleResetFilters = () => {
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setSelectedTertiaryCategory('all');
    setSelectedRegion('all');
    setSelectedStatus('all');
    setSelectedType('all');
    setSortOption('newest');
    setLocalSearch('');
    setPage(1);
  };

  // Only user-submitted deals (no mock data)
  const combinedDeals = useMemo(() => {
    return userDeals;
  }, [userDeals]);

  // Dynamic category counts based on real deals
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = {
      all: combinedDeals.length,
    };
    for (const cat of categories) {
      const cName = cat.name.toLowerCase().trim();
      const cId = cat.id.toLowerCase().trim();
      counts[cat.id] = combinedDeals.filter(d => {
        const dCat = (d.category || '').toLowerCase().trim();
        const dCatName = (d.categoryName || '').toLowerCase().trim();
        return d.category === cat.id || 
          dCat === cId || 
          dCat === cName || 
          dCatName.includes(cName) || 
          cName.includes(dCat);
      }).length;
    }
    return counts;
  }, [combinedDeals, categories]);

  // Filter deals
  const filteredDeals = useMemo(() => {
    return combinedDeals.filter(deal => {
      const dealTagsText = Array.isArray((deal as any).tags) ? (deal as any).tags.join(' ') : String((deal as any).tags || '');
      const textToMatch = `${getPlainTextSnippet(deal.title)} ${deal.partner} ${getPlainTextSnippet(deal.description)} ${deal.categoryName} ${(deal as any).subcategoryName || ''} ${deal.location || ''} ${deal.region} ${deal.code || ''} ${dealTagsText}`;
      
      // 1. App-level searchQuery filter (category + terms)
      if (searchQuery && !matchesSearchAndCategory(textToMatch, 'deals', searchQuery)) {
        return false;
      }

      // 2. Local deals search input filter
      if (localSearch.trim()) {
        const lowerText = textToMatch.toLowerCase();
        const terms = localSearch.trim().toLowerCase().split(/\s+/).filter(Boolean);
        if (!terms.every(t => lowerText.includes(t))) return false;
      }

      // 3. Status filter
      if (selectedStatus === 'expiring' && deal.statusTag !== 'expiring') return false;
      if (selectedStatus === 'today' && deal.statusTag !== 'today') return false;
      if (selectedStatus === 'exclusive' && deal.statusTag !== 'exclusive') return false;
      if (selectedStatus === 'shipping' && deal.statusTag !== 'shipping') return false;

      // 4. Category filter
      if (selectedCategory !== 'all') {
        const dCat = (deal.category || '').toLowerCase().trim();
        const dCatName = (deal.categoryName || '').toLowerCase().trim();
        const targetCat = selectedCategory.toLowerCase().trim();
        const matchesCat = deal.category === selectedCategory ||
          dCat === targetCat ||
          dCatName === targetCat ||
          (activeCategoryObj && (
            dCat === activeCategoryObj.name.toLowerCase().trim() ||
            dCat === activeCategoryObj.id.toLowerCase().trim() ||
            dCatName.includes(activeCategoryObj.name.toLowerCase().trim()) ||
            activeCategoryObj.name.toLowerCase().trim().includes(dCat)
          ));
        if (!matchesCat) return false;
      }

      // 5. Subcategory filter
      if (selectedSubcategory !== 'all') {
        const subId = ((deal as any).subcategory || '').toLowerCase().trim();
        const subName = ((deal as any).subcategoryName || '').toLowerCase().trim();
        const targetSub = selectedSubcategory.toLowerCase().trim();
        const matchesSub = subId === targetSub ||
          subName === targetSub ||
          (selectedSubcatObj && (
            subId === selectedSubcatObj.id.toLowerCase().trim() ||
            subId === selectedSubcatObj.name.toLowerCase().trim() ||
            subName === selectedSubcatObj.id.toLowerCase().trim() ||
            subName === selectedSubcatObj.name.toLowerCase().trim()
          ));
        if (!matchesSub) return false;
      }

      // 5b. Tertiary Category / Store / Brand / Type filter (e.g. Spar, Big Bang, Apple, Terme Olimia)
      if (selectedTertiaryCategory !== 'all') {
        const target = selectedTertiaryCategory.toLowerCase().trim();
        const dealTitle = (deal.title || '').toLowerCase();
        const dealPartner = (deal.partner || '').toLowerCase();
        const dealDesc = (deal.description || '').toLowerCase();
        const dealTags = parseTags((deal as any).tags).join(' ').toLowerCase();
        const dealThird = ((deal as any).thirdLevelCategory || (deal as any).store || '').toLowerCase();

        const matchesTertiary = 
          dealPartner.includes(target) ||
          dealTitle.includes(target) ||
          dealDesc.includes(target) ||
          dealTags.includes(target) ||
          dealThird.includes(target) ||
          (target === 'spar & interspar' && (dealTitle.includes('spar') || dealPartner.includes('spar') || dealDesc.includes('spar'))) ||
          (target === 'lesnina xxxl' && (dealTitle.includes('lesnina') || dealPartner.includes('lesnina') || dealDesc.includes('lesnina'))) ||
          (target === 'dm drogerie markt' && (dealTitle.includes('dm') || dealPartner.includes('dm') || dealDesc.includes('dm'))) ||
          (target.includes('apple') && (dealTitle.includes('apple') || dealTitle.includes('iphone') || dealTitle.includes('macbook')));

        if (!matchesTertiary) return false;
      }

      // 6. Region & Location filter
      // Note: The location filter is not applicable for all deal types!
      // Online discount codes ('code') and web-wide deals are available across all of Slovenia.
      if (selectedRegion !== 'all') {
        const target = selectedRegion.toLowerCase().trim();
        const dealReg = (deal.region || '').toLowerCase().trim();
        const dealLoc = ((deal as any).location || '').toLowerCase().trim();
        const isOnlineDeal = deal.dealType === 'code' || 
                             dealReg.includes('splet') || 
                             dealReg.includes('vsa slo') || 
                             (!dealLoc && (!deal.region || deal.region === 'Vsa Slovenija / Splet' || deal.region === 'Vsa Slovenija'));

        // If the deal is an online discount code or nationwide web deal,
        // the location filter is not applicable to it, so it remains accessible.
        // Physical deals with a specified region/town are matched against the location filter:
        if (!isOnlineDeal) {
          if (target.startsWith('city-')) {
            const cleanCity = target.replace('city-', '').trim().toLowerCase();
            const matchesCity = dealReg.includes(cleanCity) || dealLoc.includes(cleanCity);
            if (!matchesCity) return false;
          } else {
            const regObj = SLOVENIA_REGIONS.find(r => r.id === selectedRegion);
            let matches = dealReg.includes(target) || dealLoc.includes(target);
            if (!matches && regObj) {
              matches = dealReg.includes(regObj.id) || 
                        dealReg.includes(regObj.name.toLowerCase()) || 
                        regObj.cities.some(c => dealReg.includes(c.toLowerCase()) || dealLoc.includes(c.toLowerCase()));
            }
            if (!matches) return false;
          }
        }
      }

      // 7. Deal type filter
      if (selectedType !== 'all') {
        if (selectedType === 'code' && deal.dealType !== 'code') return false;
        if (selectedType === 'flyer' && deal.dealType !== 'flyer' && deal.dealType !== 'sale') return false;
        if (selectedType === 'sale' && deal.dealType !== 'sale' && deal.dealType !== 'flyer') return false;
        if (selectedType === 'coupon' && deal.dealType !== 'coupon') return false;
        if (selectedType === 'bogo' && deal.dealType !== 'bogo') return false;
      }

      return true;
    }).sort((a, b) => {
      // Helper to check promotion status
      const checkDealPromoted = (deal: any): boolean => {
        if (deal.promotion) {
          return isItemPromotedInSection(deal, 'deals', selectedCategory, selectedSubcategory);
        }
        if (deal.isPromoted) {
          if (deal.promotedUntil) {
            return new Date(deal.promotedUntil).getTime() > Date.now();
          }
          return true;
        }
        return false;
      };

      const aPromoted = checkDealPromoted(a);
      const bPromoted = checkDealPromoted(b);

      if (aPromoted && !bPromoted) return -1;
      if (!aPromoted && bPromoted) return 1;
      if (aPromoted && bPromoted) {
        const promoCmp = comparePromotedItems(a as any, b as any);
        if (promoCmp !== 0) return promoCmp;
      }

      if (sortOption === 'highest_discount') {
        const numA = parseInt(a.discount.replace(/[^0-9]/g, '')) || 0;
        const numB = parseInt(b.discount.replace(/[^0-9]/g, '')) || 0;
        return numB - numA;
      }
      if (sortOption === 'popular') {
        const votesA = votesMap[a.id] ?? a.votes;
        const votesB = votesMap[b.id] ?? b.votes;
        return votesB - votesA;
      }
      if (sortOption === 'expiring') {
        if (a.statusTag === 'expiring' && b.statusTag !== 'expiring') return -1;
        if (a.statusTag !== 'expiring' && b.statusTag === 'expiring') return 1;
      }
      return 0; // default / newest order
    });
  }, [combinedDeals, searchQuery, localSearch, selectedStatus, selectedCategory, selectedSubcategory, selectedTertiaryCategory, activeCategoryObj, selectedRegion, selectedType, sortOption, votesMap]);

  // Unified items: cross-feed promoted posts/ads/events targeted to Akcije ('deals') appear on top
  type UnifiedDealFeedItem =
    | { type: 'deal'; data: DealItem }
    | { type: 'promo_post'; data: FirestorePost }
    | { type: 'promo_ad'; data: FirestoreAd }
    | { type: 'promo_event'; data: FirestoreEvent };

  const unifiedFeedItems: UnifiedDealFeedItem[] = useMemo(() => {
    const dealIds = new Set(filteredDeals.map(d => d.id));
    const crossFeedPromoted: Array<{
      item: UnifiedDealFeedItem;
      promoRef: { promotion?: PromotionConfig; createdAt?: string };
    }> = [];

    otherFirestorePosts.forEach(p => {
      if (p.status === 'osnutek' || p.status === 'rejected') return;
      if (dealIds.has(p.id)) return;
      if (isItemPromotedInSection(p, 'deals')) {
        dealIds.add(p.id);
        crossFeedPromoted.push({
          item: { type: 'promo_post', data: p },
          promoRef: p,
        });
      }
    });

    otherFirestoreAds.forEach(ad => {
      if (ad.status === 'rejected' || ad.status === 'sold' || ad.status === 'closed') return;
      if (dealIds.has(ad.id)) return;
      if (isItemPromotedInSection(ad, 'deals')) {
        dealIds.add(ad.id);
        crossFeedPromoted.push({
          item: { type: 'promo_ad', data: ad },
          promoRef: ad,
        });
      }
    });

    otherFirestoreEvents.forEach(ev => {
      if (ev.status === 'rejected') return;
      if (dealIds.has(ev.id)) return;
      if (isItemPromotedInSection(ev, 'deals')) {
        dealIds.add(ev.id);
        crossFeedPromoted.push({
          item: { type: 'promo_event', data: ev },
          promoRef: ev,
        });
      }
    });

    crossFeedPromoted.sort((a, b) => comparePromotedItems(a.promoRef, b.promoRef));

    const nativePromoted: UnifiedDealFeedItem[] = [];
    const nativeRegular: UnifiedDealFeedItem[] = [];

    filteredDeals.forEach(d => {
      const isProm = (d as any).promotion
        ? isItemPromotedInSection(d as any, 'deals', selectedCategory, selectedSubcategory)
        : Boolean((d as any).isPromoted && (!(d as any).promotedUntil || new Date((d as any).promotedUntil).getTime() > Date.now()));
      if (isProm) {
        nativePromoted.push({ type: 'deal', data: d });
      } else {
        nativeRegular.push({ type: 'deal', data: d });
      }
    });

    return [
      ...crossFeedPromoted.map(x => x.item),
      ...nativePromoted,
      ...nativeRegular,
    ];
  }, [filteredDeals, otherFirestorePosts, otherFirestoreAds, otherFirestoreEvents, selectedCategory, selectedSubcategory]);

  // Pagination (10 items per page)
  const PAGE_SIZE = 10;
  const currentLimit = page * PAGE_SIZE;
  const visibleFeedItems = unifiedFeedItems.slice(0, currentLimit);
  const visibleDeals = filteredDeals.slice(0, currentLimit);
  const hasMore = currentLimit < unifiedFeedItems.length;

  const handleLoadMore = () => {
    setIsLoadingMore(true);
    setTimeout(() => {
      setPage(prev => prev + 1);
      setIsLoadingMore(false);
    }, 400);
  };

  const revokeDealPhotoUrls = (urls?: string[]) => {
    const targets = urls || Array.from(pendingPhotoFilesRef.current.keys());
    targets.forEach((url) => {
      if (url.startsWith('blob:')) {
        try {
          URL.revokeObjectURL(url);
        } catch {
          // ignore
        }
        pendingPhotoFilesRef.current.delete(url);
        uploadedPhotoUrlsRef.current.delete(url);
      }
    });
  };

  useEffect(() => {
    return () => {
      revokeDealPhotoUrls();
    };
  }, []);

  // Multi-photo upload and management handlers (blob previews uploaded to Firebase Storage on submit)
  const handleMultiPhotoUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const newPreviewUrls: string[] = [];
    const oversizedNames: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (!file.type.startsWith('image/')) continue;
      if (file.size > MAX_STORAGE_FILE_BYTES) {
        oversizedNames.push(file.name);
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      pendingPhotoFilesRef.current.set(previewUrl, file);
      newPreviewUrls.push(previewUrl);
    }

    if (oversizedNames.length > 0) {
      setSubmitErrorMsg(
        `Naslednje slike presegajo omejitev ${Math.round(MAX_STORAGE_FILE_BYTES / (1024 * 1024))} MB: ${oversizedNames.join(', ')}`
      );
    }
    if (newPreviewUrls.length > 0) {
      setModalForm(prev => {
        const merged = [...prev.images, ...newPreviewUrls];
        return {
          ...prev,
          images: merged,
          image: prev.image || merged[0] || '',
        };
      });
    }
    e.target.value = '';
  };

  const handleAddPhotoUrl = () => {
    const trimmed = urlPhotoInput.trim();
    if (!trimmed) return;
    let finalUrl = trimmed;
    if (!/^[a-z][a-z0-9+.-]*:/i.test(trimmed)) {
      finalUrl = `https://${trimmed}`;
    }
    setModalForm(prev => {
      const merged = [...prev.images, finalUrl];
      return {
        ...prev,
        images: merged,
        image: prev.image || finalUrl,
      };
    });
    setUrlPhotoInput('');
  };

  const handleRemovePhoto = (idxToRemove: number) => {
    setModalForm(prev => {
      const targetUrl = prev.images[idxToRemove];
      if (targetUrl) revokeDealPhotoUrls([targetUrl]);
      const updated = prev.images.filter((_, idx) => idx !== idxToRemove);
      return {
        ...prev,
        images: updated,
        image: updated[0] || '',
      };
    });
  };

  const handleSetPrimaryPhoto = (idxToPrimary: number) => {
    setModalForm(prev => {
      if (idxToPrimary <= 0 || idxToPrimary >= prev.images.length) return prev;
      const target = prev.images[idxToPrimary];
      const remaining = prev.images.filter((_, idx) => idx !== idxToPrimary);
      const reordered = [target, ...remaining];
      return {
        ...prev,
        images: reordered,
        image: target,
      };
    });
  };

  // Submit modal handler
  const handleModalSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!modalForm.title || !modalForm.store) return;
    if (!canUserPostDeals) {
      setShowAuthWarning(!currentUser || currentUser.role === 'guest' ? 'guest' : 'registered');
      return;
    }

    setIsSubmittingDeal(true);
    setSubmitErrorMsg('');
    setDealUploadProgress('');
    setPhotoUploadPercentMap({});
    setDealUploadProgressState(null);

    try {
      const authorId = currentUser?.id || 'user';
      const rawImgs = modalForm.images.length > 0 ? modalForm.images : (modalForm.image ? [modalForm.image] : []);

      // Upload queued local images & any Base64 strings to Firebase Storage
      const resolvedImages: string[] = [];
      const pendingFiles = rawImgs.filter(u => pendingPhotoFilesRef.current.has(u) && !uploadedPhotoUrlsRef.current.has(u));
      const pendingDataUrls = rawImgs.filter(u => !pendingPhotoFilesRef.current.has(u) && !uploadedPhotoUrlsRef.current.has(u) && u.startsWith('data:'));
      const totalUploadCount = pendingFiles.length + pendingDataUrls.length;
      const totalUploadBytes = pendingFiles.reduce((sum, u) => sum + (pendingPhotoFilesRef.current.get(u)?.size || 0), 0);

      let completedBytes = 0;
      let completedCount = 0;
      let uploadedCount = 0;

      const updateDealProgress = (
        currentItemBytes: number,
        pct: number,
        stageLabel: string,
        phase: 'uploading' | 'saving' | 'done' = 'uploading'
      ) => {
        const currentTransferred = Math.round(currentItemBytes * (pct / 100));
        const transferredBytes = Math.min(totalUploadBytes, completedBytes + currentTransferred);
        let overallPercent = 0;
        if (totalUploadBytes > 0) {
          overallPercent = Math.min(100, Math.round((transferredBytes / totalUploadBytes) * 100));
        } else if (totalUploadCount > 0) {
          overallPercent = Math.min(100, Math.round(((completedCount + pct / 100) / totalUploadCount) * 100));
        } else {
          overallPercent = pct;
        }
        setDealUploadProgressState({
          overallPercent,
          uploadedCount: Math.min(totalUploadCount, completedCount + (phase === 'uploading' && pct < 100 ? 1 : 0)),
          totalCount: totalUploadCount,
          transferredBytes,
          totalBytes: totalUploadBytes,
          stageLabel,
          phase,
        });
      };

      if (totalUploadCount > 0) {
        updateDealProgress(0, 0, 'Pripravljam prenos slik v Firebase Storage...', 'uploading');
      }

      for (const imgEntry of rawImgs) {
        if (uploadedPhotoUrlsRef.current.has(imgEntry)) {
          resolvedImages.push(uploadedPhotoUrlsRef.current.get(imgEntry)!);
        } else if (pendingPhotoFilesRef.current.has(imgEntry)) {
          uploadedCount++;
          const file = pendingPhotoFilesRef.current.get(imgEntry)!;
          const stageLabel = `Nalagam fotografijo ${uploadedCount} od ${pendingFiles.length}: ${file.name}`;
          setDealUploadProgress(`Nalagam fotografijo ${uploadedCount} od ${pendingFiles.length} v Firebase Storage...`);
          setPhotoUploadPercentMap(prev => ({ ...prev, [imgEntry]: 0 }));
          updateDealProgress(file.size, 0, stageLabel, 'uploading');

          const uploadedUrl = await uploadImageFileToStorage(file, 'posts/deals', authorId, (pct) => {
            setPhotoUploadPercentMap(prev => ({ ...prev, [imgEntry]: pct }));
            updateDealProgress(file.size, pct, stageLabel, 'uploading');
          });

          completedBytes += file.size;
          completedCount++;
          setPhotoUploadPercentMap(prev => ({ ...prev, [imgEntry]: 100 }));
          uploadedPhotoUrlsRef.current.set(imgEntry, uploadedUrl);
          resolvedImages.push(uploadedUrl);
        } else if (imgEntry.startsWith('data:')) {
          uploadedCount++;
          const stageLabel = `Nalagam fotografijo ${uploadedCount} od ${totalUploadCount} v Firebase Storage...`;
          setDealUploadProgress('Nalagam fotografijo v Firebase Storage...');
          setPhotoUploadPercentMap(prev => ({ ...prev, [imgEntry]: 0 }));
          updateDealProgress(0, 0, stageLabel, 'uploading');
          const uploadedUrl = await uploadDataUrlIfPresent(imgEntry, 'posts/deals', authorId, (pct) => {
            setPhotoUploadPercentMap(prev => ({ ...prev, [imgEntry]: pct }));
            updateDealProgress(0, pct, stageLabel, 'uploading');
          });
          completedCount++;
          setPhotoUploadPercentMap(prev => ({ ...prev, [imgEntry]: 100 }));
          if (uploadedUrl) {
            uploadedPhotoUrlsRef.current.set(imgEntry, uploadedUrl);
            resolvedImages.push(uploadedUrl);
          }
        } else {
          resolvedImages.push(imgEntry);
        }
      }

      let cleanDescription = modalForm.description || '';
      if (cleanDescription.includes('data:')) {
        setDealUploadProgress('Nalagam vdelane slike iz opisa v Firebase Storage...');
        setDealUploadProgressState(prev => ({
          overallPercent: prev ? Math.max(prev.overallPercent, 90) : 50,
          uploadedCount: totalUploadCount,
          totalCount: totalUploadCount,
          transferredBytes: totalUploadBytes,
          totalBytes: totalUploadBytes,
          stageLabel: 'Nalagam vdelane slike iz opisa v Firebase Storage...',
          phase: 'uploading',
        }));
        cleanDescription = await replaceDataUrlsInHtmlWithStorage(cleanDescription, 'posts/deals', authorId, (pct) => {
          setDealUploadProgressState({
            overallPercent: totalUploadCount > 0 ? Math.max(90, 90 + Math.round(pct * 0.1)) : pct,
            uploadedCount: totalUploadCount,
            totalCount: totalUploadCount,
            transferredBytes: totalUploadBytes,
            totalBytes: totalUploadBytes,
            stageLabel: `Nalagam vdelane slike iz opisa v Firebase Storage (${pct}%)...`,
            phase: 'uploading',
          });
        });
      }

      setDealUploadProgress('Shranjujem ugodnost v Firestore...');
      setDealUploadProgressState(prev => ({
        overallPercent: 100,
        uploadedCount: totalUploadCount,
        totalCount: totalUploadCount,
        transferredBytes: totalUploadBytes,
        totalBytes: totalUploadBytes,
        stageLabel: 'Prenos v Firebase Storage zaključen ✓ Shranjujem ugodnost v Firestore...',
        phase: 'saving',
      }));

      const detectedExternalUrl = resolvePostExternalUrlCandidate({
        externalUrl: modalForm.externalUrl,
        dealLink: modalForm.link,
        embedCode: modalForm.embedCode,
        description: cleanDescription,
      });

      let finalExternalEmbed = Boolean(modalForm.isExternalEmbed || detectedExternalUrl);
      let finalExternalUrl = (modalForm.externalUrl || detectedExternalUrl || modalForm.link || '').trim() || undefined;
      if (finalExternalUrl === '#') finalExternalUrl = undefined;
      let finalSourceName = modalForm.sourceName?.trim() || undefined;
      let finalSourceDomain = modalForm.sourceDomain?.trim() || (finalExternalUrl ? extractDomainFromUrl(finalExternalUrl) : undefined);
      let finalSourceFavicon = modalForm.sourceFavicon?.trim() || undefined;
      let finalFetchedAt = modalForm.fetchedAt || undefined;

      const cleanedResolvedImages = filterRealStoredImages(resolvedImages);
      if (cleanedResolvedImages.length === 0 && finalExternalUrl) {
        try {
          const autoMeta = await fetchExternalEmbedUrl(finalExternalUrl);
          const autoImages = filterRealStoredImages([autoMeta.imageUrl, ...(autoMeta.images || [])]);
          cleanedResolvedImages.push(...autoImages.slice(0, 4));
          finalExternalEmbed = true;
          finalExternalUrl = autoMeta.url || finalExternalUrl;
          finalSourceName = finalSourceName || autoMeta.siteName;
          finalSourceDomain = finalSourceDomain || autoMeta.domain;
          finalSourceFavicon = finalSourceFavicon || autoMeta.faviconUrl;
          finalFetchedAt = finalFetchedAt || autoMeta.fetchedAt;
        } catch {
          // Non-blocking: card will retry client-side if external fetch fails now
        }
      }

      const primaryImg = cleanedResolvedImages[0] || undefined;
      const allImages = cleanedResolvedImages.length > 0 ? cleanedResolvedImages : undefined;

      // Optional location & region resolution
      const chosenRegObj = SLOVENIA_REGIONS.find(r => r.id === modalForm.region);
      const regionBaseName = modalForm.locationType === 'online' || modalForm.region === 'all'
        ? 'Vsa Slovenija / Splet'
        : (chosenRegObj ? `${chosenRegObj.name} regija` : modalForm.region);
      const locationName = modalForm.locationType === 'physical' && modalForm.location.trim()
        ? modalForm.location.trim()
        : undefined;
      const finalRegion = locationName
        ? `${locationName}${regionBaseName !== 'Vsa Slovenija / Splet' ? ` (${regionBaseName})` : ''}`
        : regionBaseName;

      const newDeal: DealItem = {
        id: `user-deal-${Date.now()}`,
        title: modalForm.title.replace(/^\[Ugodnost\]\s*/i, '').trim(),
        subtitle: modalForm.subtitle.trim() || undefined,
        partner: modalForm.store,
        partnerRole: 'Uporabniški predlog',
        partnerInitial: modalForm.store.substring(0, 2).toUpperCase(),
        partnerLogoBg: 'bg-primary text-on-primary',
        partnerAvatar: (currentUser?.avatar && !isDummyAvatar(currentUser.avatar)) ? currentUser.avatar : undefined,
        category: modalForm.category,
        categoryName: modalForm.category === 'tehnika' ? 'Tehnika & Elektronika' :
                      modalForm.category === 'prehrana' ? 'Prehrana & Trgovine' :
                      modalForm.category === 'turizem' ? 'Turizem & Doživetja' :
                      modalForm.category === 'sport' ? 'Moda & Šport' :
                      modalForm.category === 'dom' ? 'Dom & Vrt' : 'Avto & Mobilnost',
        region: finalRegion,
        location: locationName,
        discount: modalForm.discount || '-20%',
        oldPrice: modalForm.oldPrice || undefined,
        newPrice: modalForm.newPrice || undefined,
        startDate: modalForm.startDate || undefined,
        expirationDate: modalForm.expirationDate || undefined,
        dealType: modalForm.code ? 'code' : 'sale',
        dealTypeName: modalForm.code ? 'Koda za popust' : 'Letak & Akcija',
        date: modalForm.expirationDate ? `Velja do ${modalForm.expirationDate}` : (modalForm.date || 'Velja do konca meseca'),
        description: cleanDescription || 'Ugodnost, ki jo je predlagal član skupnosti Portal.si.',
        code: modalForm.code ? modalForm.code.toUpperCase() : undefined,
        link: modalForm.link || finalExternalUrl || '#',
        votes: 1,
        verifiedText: 'Novo dodano',
        statusTag: 'today',
        image: primaryImg || '',
        images: allImages,
        embedCode: modalForm.embedCode ? modalForm.embedCode.trim() : undefined,
        isExternalEmbed: finalExternalEmbed ? true : undefined,
        externalUrl: finalExternalEmbed ? finalExternalUrl : undefined,
        sourceName: finalExternalEmbed ? finalSourceName : undefined,
        sourceDomain: finalExternalEmbed ? finalSourceDomain : undefined,
        sourceFavicon: finalExternalEmbed ? finalSourceFavicon : undefined,
        fetchedAt: finalExternalEmbed ? finalFetchedAt : undefined,
      };

      // Prepend locally
      setUserDeals(prev => [newDeal, ...prev]);

      // Persist to Firestore with compact Storage URLs
      if (currentUser) {
        await createPostInFirestore({
          title: modalForm.title.replace(/^\[Ugodnost\]\s*/i, '').trim(),
          subtitle: modalForm.subtitle.trim() || undefined,
          content: cleanDescription || `${modalForm.title.replace(/^\[Ugodnost\]\s*/i, '').trim()}. Trgovec: ${modalForm.store}. Koda: ${modalForm.code || 'Brez kode'}`,
          category: 'deal',
          categoryName: modalForm.category ? (
            modalForm.category === 'tehnika' ? 'Tehnika & Elektronika' :
            modalForm.category === 'prehrana' ? 'Prehrana & Trgovine' :
            modalForm.category === 'turizem' ? 'Turizem & Doživetja' :
            modalForm.category === 'sport' ? 'Moda & Šport' :
            modalForm.category === 'dom' ? 'Dom & Vrt' : 'Avto & Mobilnost'
          ) : '',
          authorId: currentUser.id,
          authorName: currentUser.name,
          authorRole: currentUser.role,
          authorAvatar: currentUser.avatar,
          price: modalForm.newPrice || modalForm.discount,
          oldPrice: modalForm.oldPrice || undefined,
          newPrice: modalForm.newPrice || undefined,
          startDate: modalForm.startDate || undefined,
          expirationDate: modalForm.expirationDate || undefined,
          discount: modalForm.discount || undefined,
          promoCode: modalForm.code ? modalForm.code.toUpperCase() : undefined,
          dealLink: modalForm.link || (finalExternalEmbed ? finalExternalUrl : undefined),
          region: finalRegion,
          location: locationName,
          embedCode: modalForm.embedCode ? modalForm.embedCode.trim() : undefined,
          isExternalEmbed: finalExternalEmbed ? true : undefined,
          externalUrl: finalExternalEmbed ? finalExternalUrl : undefined,
          sourceName: finalExternalEmbed ? finalSourceName : undefined,
          sourceDomain: finalExternalEmbed ? finalSourceDomain : undefined,
          sourceFavicon: finalExternalEmbed ? finalSourceFavicon : undefined,
          fetchedAt: finalExternalEmbed ? finalFetchedAt : undefined,
          tags: modalForm.tagsString.split(',').map(t => t.replace(/^#/, '').trim()).filter(Boolean).length > 0 
            ? modalForm.tagsString.split(',').map(t => t.replace(/^#/, '').trim()).filter(Boolean) 
            : undefined,
          likesCount: 1,
          commentsCount: 0,
          imageUrl: primaryImg,
          images: allImages,
        });
      }

      revokeDealPhotoUrls();
      setDealUploadProgressState(prev =>
        prev
          ? {
              ...prev,
              overallPercent: 100,
              transferredBytes: prev.totalBytes,
              stageLabel: 'Ugodnost in slike so uspešno shranjene ✓',
              phase: 'done',
            }
          : null
      );
      setSubmitSuccess(true);
      setTimeout(() => {
        setSubmitSuccess(false);
        setDealUploadProgressState(null);
        setPhotoUploadPercentMap({});
        setIsSubmitModalOpen(false);
        setModalForm({
          store: '',
          title: '',
          subtitle: '',
          description: '',
          category: 'tehnika',
          locationType: 'online',
          region: 'all',
          location: '',
          code: '',
          discount: '-20%',
          oldPrice: '',
          newPrice: '',
          startDate: '',
          expirationDate: '',
          link: '',
          tagsString: '',
          date: 'Velja do konca meseca',
          image: '',
          images: [],
          embedCode: '',
          isExternalEmbed: false,
          externalUrl: '',
          sourceName: '',
          sourceDomain: '',
          sourceFavicon: '',
          fetchedAt: '',
        });
      }, 1500);
    } catch (err: any) {
      console.error('Could not save deal to Firestore:', err);
      setDealUploadProgressState(null);
      setPhotoUploadPercentMap({});
      setSubmitErrorMsg(err?.message || 'Prišlo je do napake pri nalaganju slik ali shranjevanju ugodnosti.');
    } finally {
      setDealUploadProgress('');
      setIsSubmittingDeal(false);
    }
  };

  return (
    <div className="flex flex-col">
      
      {/* 1. STANDARD X-LIKE HEADER */}
      <div className="px-3 sm:px-4 py-3.5 bg-white border-b border-outline-variant/80 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5 flex-1 min-w-[220px]">
          <h1 className="text-[20px] font-bold text-on-surface tracking-tight flex items-center gap-2">
            <Percent className="w-5 h-5 text-secondary shrink-0" />
            <span>{currentSeo?.h1 || 'Akcije in ugodnosti'}</span>
          </h1>
          <h2 className="text-[13px] text-on-surface-variant">
            {currentSeo?.h2 || 'Popusti, kuponi in ugodnosti — ročno, s povezavo (URL) ali videom'}
          </h2>
        </div>
        <button 
          onClick={handleOpenSubmitDeal}
          id="btn-submit-deal"
          className="flex-shrink-0 whitespace-nowrap px-4 py-2 rounded-full bg-secondary hover:bg-secondary/90 text-white text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
        >
          <PlusCircle className="w-4 h-4" aria-hidden="true" />
          <span>Dodaj akcijo</span>
        </button>
      </div>

      {/* X-style 3-mode quick composer for Akcije */}
      <QuickComposeBar defaultType="deal" placeholder="Delite akcijo, prilepite povezavo trgovine ali video…" />

      {isUnifiedComposeOpen && (
        <ComposeModal
          isOpen={isUnifiedComposeOpen}
          onClose={() => setIsUnifiedComposeOpen(false)}
          initialType="deal"
        />
      )}

      {/* Sticky Categories Bar directly below CategoryTabsBar */}
      <SectionCategoriesStickyBar
        section="deals"
        allLabel="Vse ugodnosti"
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={(catId) => {
          setSelectedCategory(catId);
          setSelectedSubcategory('all');
          setSelectedTertiaryCategory('all');
          setPage(1);
        }}
        scrollTargetRef={dealsListRef}
        bottomStickyRef={filterBarRef}
      />

      {/* 2. STICKY DROPDOWN FILTERS MODULE */}
      <DealsCategoryLocationFilter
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
        selectedType={selectedType}
        onSelectType={(type) => {
          setSelectedType(type);
          setPage(1);
        }}
        sortOption={sortOption}
        onSelectSortOption={(sort) => {
          setSortOption(sort);
          setPage(1);
        }}
        totalResultsCount={filteredDeals.length}
        onResetFilters={handleResetFilters}
        searchQuery={searchQuery || localSearch}
        hideCategoriesBar={true}
        sticky={true}
        containerRef={filterBarRef}
      />

      {/* 3. FEED OF DEALS WITH PHOTOS */}
      <div className="flex flex-col gap-3.5">
        <div className="flex items-center justify-between pt-1">
          <h2 className="font-headline-sm text-base sm:text-lg font-bold text-on-surface flex items-center gap-2">
            <span>Aktualne ugodnosti &amp; kuponi</span>
            <span className="font-label-md text-xs px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-normal">
              {filteredDeals.length}
            </span>
          </h2>
          <div className="flex items-center gap-2">
            <button 
              onClick={() => { setSelectedStatus('all'); setSelectedCategory('all'); setSelectedRegion('all'); setSelectedType('all'); setLocalSearch(''); }}
              className="text-xs text-outline hover:text-primary transition-colors cursor-pointer flex items-center gap-1"
            >
              <SlidersHorizontal className="w-3.5 h-3.5" />
              <span>Ponastavi filtre</span>
            </button>
          </div>
        </div>

        {/* List of Deals with Full Uncropped Photos (+ Cross-feed promoted posts on top) */}
        <div
          ref={dealsListRef}
          className="flex flex-col divide-y divide-outline-variant/75 border-y border-outline-variant/75"
        >
        {visibleFeedItems.length === 0 ? (
          <div className="py-10 px-4 text-center text-outline flex flex-col items-center gap-2">
            <Percent className="w-8 h-8 text-outline/50" />
            <p className="font-headline-sm text-base font-bold text-on-surface">Ni najdenih ugodnosti</p>
            <p className="font-body-sm text-xs text-outline max-w-sm">
              Za izbrane filtre ali iskalni niz trenutno ni zadetkov med popusti. Poskusite ponastaviti filtre.
            </p>
            <button 
              onClick={() => { setSelectedStatus('all'); setSelectedCategory('all'); setSelectedRegion('all'); setSelectedType('all'); setLocalSearch(''); }}
              className="mt-2 px-4 py-2 bg-primary text-on-primary text-xs font-bold rounded-xl cursor-pointer"
            >
              Prikaži vse ugodnosti
            </button>
          </div>
        ) : (
          visibleFeedItems.map((item, idx) => {
            if (item.type === 'promo_post') {
              return (
                <div key={`promo-post-in-deals-${item.data.id}-${idx}`} className={getFeedCardAnimationClass(idx, PAGE_SIZE)}>
                  <FirestorePostCard
                    post={item.data}
                    feedSection="deals"
                    onNavigatePost={onNavigatePost}
                    onTagClick={onTagClick}
                  />
                </div>
              );
            }
            if (item.type === 'promo_ad') {
              const ad = item.data;
              return (
                <div key={`promo-ad-in-deals-${ad.id}-${idx}`} className={getFeedCardAnimationClass(idx, PAGE_SIZE)}>
                  <AdPost
                    id={ad.id}
                    title={ad.title}
                    price={ad.price}
                    author={ad.authorName}
                    authorId={ad.authorId}
                    authorAvatar={ad.authorAvatar}
                    authorRole={ad.authorRole}
                    authorInitials={(ad.authorName || 'A').slice(0, 2).toUpperCase()}
                    location={ad.location || 'Slovenija'}
                    date={formatSlovenianDate(ad.createdAt) || (ad as any).date || 'Ravno objavljeno'}
                    description={ad.description}
                    categoryName={ad.categoryName || ad.category || 'Mali oglas'}
                    category="oglasi"
                    image={ad.imageUrl}
                    likesCount={ad.likesCount || 0}
                    tags={ad.tags}
                    isPromoted={true}
                    promotionBadgeType={ad.promotionBadgeType || ad.promotion?.badgeType || 'PROMO'}
                    isExternalEmbed={ad.isExternalEmbed}
                    externalUrl={ad.externalUrl}
                    embedCode={ad.embedCode}
                    sourceName={ad.sourceName}
                    sourceDomain={ad.sourceDomain}
                    sourceFavicon={ad.sourceFavicon}
                    fetchedAt={ad.fetchedAt}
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
              return (
                <div key={`promo-event-in-deals-${ev.id}-${idx}`} className={getFeedCardAnimationClass(idx, PAGE_SIZE)}>
                  <EventPost
                    id={ev.id}
                    title={ev.title}
                    organizer={rawName}
                    authorName={rawName}
                    authorId={ev.authorId}
                    authorAvatar={ev.authorAvatar}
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

            const deal = item.data;
            return (
              <DealFeedCard
                key={`deal-${deal.id}-${idx}`}
                deal={deal}
                idx={idx}
                pageSize={PAGE_SIZE}
                currentVotes={votesMap[deal.id] ?? deal.votes}
                isCopied={copiedCodeId === deal.id}
                selectedCategory={selectedCategory}
                selectedSubcategory={selectedSubcategory}
                onCopyCode={handleCopy}
                onNavigatePost={onNavigatePost}
                onTagClick={onTagClick}
              />
            );
          })
        )}
        </div>
      </div>

      {/* 4. PAGINATION */}
      {visibleFeedItems.length > 0 && hasMore && (
        <div className="p-4 rounded-2xl bg-surface-container-low flex flex-col sm:flex-row items-center justify-between gap-4 border border-surface-container/60 shadow-xs">
          <div className="font-body-sm text-xs text-on-surface-variant text-center sm:text-left">
            Prikazanih <strong>{visibleFeedItems.length}</strong> od <strong>{unifiedFeedItems.length}</strong> ugodnosti
          </div>
          <button 
            onClick={handleLoadMore}
            disabled={isLoadingMore}
            className="w-full sm:w-auto px-5 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container text-primary font-label-lg text-xs font-bold shadow-xs transition-all flex items-center justify-center gap-2 cursor-pointer border border-surface-container" 
            type="button"
          >
            {isLoadingMore ? (
              <div className="w-3.5 h-3.5 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
            ) : (
              <ChevronDown className="w-3.5 h-3.5" />
            )}
            <span>{isLoadingMore ? 'Nalaganje...' : 'Naloži naslednje ugodnosti'}</span>
          </button>
        </div>
      )}

      {visibleFeedItems.length > 0 && !hasMore && (
        <div className="text-center py-4 font-body-sm text-xs text-outline border-t border-surface-container-low">
          Prikazane so vse ugodnosti ({unifiedFeedItems.length} ponudb).
        </div>
      )}

      {/* 5. MODAL: PREDLAGAJ ALI OBJAVI UGODNOST */}
      {isSubmitModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-3 sm:p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deals-submit-modal-title"
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl bg-surface-container-lowest p-5 sm:p-6 shadow-2xl space-y-4 border border-surface-container animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between border-b border-surface-container-low pb-3">
              <h2 id="deals-submit-modal-title" className="font-headline-sm text-base sm:text-lg font-bold text-on-surface flex items-center gap-2">
                <PlusCircle className="w-5 h-5 text-primary" aria-hidden="true" />
                <span>Predlagaj ali objavi ugodnost</span>
              </h2>
              <button 
                onClick={() => setIsSubmitModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-surface-container text-outline hover:text-on-surface transition-colors cursor-pointer"
                type="button"
                aria-label="Zapri okno"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <p className="font-body-sm text-xs text-on-surface-variant">
              Ste opazili izjemen popust v slovenskih trgovinah ali imate kodo za popust? Delite jo s skupnostjo Portal.si!
            </p>

            {submitErrorMsg && (
              <div className="p-3 bg-error/10 border border-error/20 rounded-xl text-error text-xs flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 shrink-0" />
                <span>{submitErrorMsg}</span>
              </div>
            )}

            {submitSuccess ? (
              <div className="p-4 bg-secondary/10 border border-secondary/20 rounded-xl text-center text-xs text-secondary font-bold space-y-1">
                <CheckCircle2 className="w-6 h-6 mx-auto mb-1" />
                <p>Hvala! Ugodnost je bila uspešno dodana in objavljena.</p>
              </div>
            ) : (
              <form onSubmit={handleModalSubmit} className="space-y-3 text-xs">
                <ExternalEmbedFetcherBox
                  modeLabel="deal"
                  externalUrl={modalForm.externalUrl}
                  sourceName={modalForm.sourceName}
                  sourceDomain={modalForm.sourceDomain}
                  sourceFavicon={modalForm.sourceFavicon}
                  isExternalEmbed={modalForm.isExternalEmbed}
                  onFetched={applyFetchedExternalDealMeta}
                  onClearExternal={() => {
                    setModalForm(prev => ({
                      ...prev,
                      isExternalEmbed: false,
                      externalUrl: '',
                      sourceName: '',
                      sourceDomain: '',
                      sourceFavicon: '',
                      fetchedAt: '',
                    }));
                  }}
                />

                <div>
                  <label htmlFor="deal-modal-store" className="block font-label-md text-on-surface font-semibold mb-1">
                    Naziv trgovca ali spletne strani *
                  </label>
                  <input 
                    id="deal-modal-store"
                    type="text" 
                    value={modalForm.store}
                    onChange={(e) => setModalForm({ ...modalForm, store: e.target.value })}
                    placeholder="npr. Big Bang, Mercator, Spar, mimovrste..." 
                    required 
                    className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-body-sm text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                  />
                </div>

                <div>
                  <label htmlFor="deal-modal-title" className="block font-label-md text-on-surface font-semibold mb-1">
                    Naslov ponudbe ali opis ugodnosti *
                  </label>
                  <input 
                    id="deal-modal-title"
                    type="text" 
                    value={modalForm.title}
                    onChange={(e) => setModalForm({ ...modalForm, title: e.target.value })}
                    placeholder="npr. -25% na male gospodinjske aparate" 
                    required 
                    className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-body-sm text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="deal-modal-subtitle" className="block font-label-md text-on-surface font-semibold">
                      Podnaslov (H2)
                    </label>
                    <span className="text-[11px] text-outline font-normal">Izbirno</span>
                  </div>
                  <input 
                    id="deal-modal-subtitle"
                    type="text" 
                    value={modalForm.subtitle}
                    onChange={(e) => setModalForm({ ...modalForm, subtitle: e.target.value })}
                    placeholder="Vnesite podnaslov ugodnosti (izbirno)..." 
                    className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-body-sm text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="deal-modal-category" className="block font-label-md text-on-surface font-semibold mb-1">Kategorija</label>
                    <select 
                      id="deal-modal-category"
                      aria-label="Kategorija ugodnosti"
                      value={modalForm.category}
                      onChange={(e) => setModalForm({ ...modalForm, category: e.target.value as any })}
                      className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-body-sm text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                    >
                      <option value="tehnika">Tehnika &amp; Elektronika</option>
                      <option value="prehrana">Prehrana &amp; Trgovine</option>
                      <option value="turizem">Turizem &amp; Doživetja</option>
                      <option value="sport">Moda &amp; Šport</option>
                      <option value="dom">Dom &amp; Vrt</option>
                      <option value="avto">Avto &amp; Mobilnost</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="deal-modal-discount" className="block font-label-md text-on-surface font-semibold mb-1">Višina popusta / Opis</label>
                    <input 
                      id="deal-modal-discount"
                      type="text" 
                      value={modalForm.discount}
                      onChange={(e) => setModalForm({ ...modalForm, discount: e.target.value })}
                      placeholder="npr. -20% ali 1+1 gratis" 
                      className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-body-sm text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                    />
                  </div>
                </div>

                {/* Old Price & New Price */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-surface-container-low/70 border border-surface-container">
                  <div>
                    <label htmlFor="deal-modal-old-price" className="block font-label-md text-outline font-semibold mb-1">
                      <span className="line-through">Stara cena</span> (redna)
                    </label>
                    <input 
                      id="deal-modal-old-price"
                      type="text" 
                      value={modalForm.oldPrice}
                      onChange={(e) => {
                        const oldP = e.target.value;
                        const newP = modalForm.newPrice;
                        const cleanedO = parseFloat(oldP.replace(/[^0-9.,]/g, '').replace(',', '.'));
                        const cleanedN = parseFloat(newP.replace(/[^0-9.,]/g, '').replace(',', '.'));
                        let autoDisc = modalForm.discount;
                        if (!isNaN(cleanedO) && !isNaN(cleanedN) && cleanedO > 0 && cleanedN > 0 && cleanedO > cleanedN) {
                          autoDisc = `-${Math.round(((cleanedO - cleanedN) / cleanedO) * 100)}%`;
                        }
                        setModalForm({ ...modalForm, oldPrice: oldP, discount: autoDisc });
                      }}
                      placeholder="npr. 99,99 €" 
                      className="w-full bg-surface-container-lowest px-3 py-2 rounded-xl font-body-sm text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                    />
                  </div>
                  <div>
                    <label htmlFor="deal-modal-new-price" className="block font-label-md text-secondary font-semibold mb-1">
                      Nova cena (akcijska)
                    </label>
                    <input 
                      id="deal-modal-new-price"
                      type="text" 
                      value={modalForm.newPrice}
                      onChange={(e) => {
                        const newP = e.target.value;
                        const oldP = modalForm.oldPrice;
                        const cleanedO = parseFloat(oldP.replace(/[^0-9.,]/g, '').replace(',', '.'));
                        const cleanedN = parseFloat(newP.replace(/[^0-9.,]/g, '').replace(',', '.'));
                        let autoDisc = modalForm.discount;
                        if (!isNaN(cleanedO) && !isNaN(cleanedN) && cleanedO > 0 && cleanedN > 0 && cleanedO > cleanedN) {
                          autoDisc = `-${Math.round(((cleanedO - cleanedN) / cleanedO) * 100)}%`;
                        }
                        setModalForm({ ...modalForm, newPrice: newP, discount: autoDisc });
                      }}
                      placeholder="npr. 69,99 € (neobvezno)" 
                      className="w-full bg-surface-container-lowest px-3 py-2 rounded-xl font-body-sm font-bold text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                    />
                  </div>
                </div>

                {/* Dates: Datum začetka akcije & Datum poteka akcije */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 p-3 rounded-xl bg-surface-container-low/70 border border-surface-container">
                  <div>
                    <label htmlFor="deal-modal-start-date" className="block font-label-md text-on-surface-variant font-semibold mb-1">
                      Datum začetka akcije (Start date)
                    </label>
                    <input 
                      id="deal-modal-start-date"
                      type="date" 
                      value={modalForm.startDate}
                      onChange={(e) => setModalForm({ 
                        ...modalForm, 
                        startDate: e.target.value,
                      })}
                      className="w-full bg-surface-container-lowest px-3 py-2 rounded-xl font-body-sm text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="deal-modal-expiration-date" className="block font-label-md text-on-surface-variant font-semibold mb-1">
                      Datum poteka akcije (Expiration date)
                    </label>
                    <input 
                      id="deal-modal-expiration-date"
                      type="date" 
                      value={modalForm.expirationDate}
                      onChange={(e) => setModalForm({ 
                        ...modalForm, 
                        expirationDate: e.target.value,
                        date: e.target.value ? `Velja do ${new Date(e.target.value).toLocaleDateString('sl-SI')}` : modalForm.date
                      })}
                      className="w-full bg-surface-container-lowest px-3 py-2 rounded-xl font-body-sm text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container text-xs"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div>
                    <label htmlFor="deal-modal-code" className="block font-label-md text-on-surface font-semibold mb-1">
                      Koda za popust (če obstaja)
                    </label>
                    <input 
                      id="deal-modal-code"
                      type="text" 
                      value={modalForm.code}
                      onChange={(e) => setModalForm({ ...modalForm, code: e.target.value.toUpperCase() })}
                      placeholder="npr. POMLAD25" 
                      className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-mono uppercase font-bold text-primary focus:outline-none focus:bg-surface-container border border-surface-container"
                    />
                  </div>
                  <div>
                    <label htmlFor="deal-modal-link" className="block font-label-md text-on-surface font-semibold mb-1">
                      Povezava do trgovine
                    </label>
                    <input 
                      id="deal-modal-link"
                      type="url" 
                      value={modalForm.link}
                      onChange={(e) => setModalForm({ ...modalForm, link: e.target.value })}
                      placeholder="https://trgovina.si/akcija" 
                      className="w-full bg-surface-container-low px-3 py-2 rounded-xl font-body-sm text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                    />
                  </div>
                </div>

                {/* Lokacija ugodnosti (neobvezno) */}
                <div className="flex flex-col gap-2.5 p-3 rounded-xl bg-surface-container-low/70 border border-surface-container">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-secondary" />
                      <span className="font-label-md text-on-surface font-semibold text-xs">
                        Lokacija ugodnosti (neobvezno)
                      </span>
                    </div>
                    <span className="text-[10px] text-outline px-1.5 py-0.5 rounded bg-surface-container font-medium">
                      Neobvezno
                    </span>
                  </div>

                  {/* Toggle: Spletna ugodnost vs Fizična poslovalnica */}
                  <div className="inline-flex rounded-lg p-0.5 bg-surface-container text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => {
                        setModalForm(prev => ({ ...prev, locationType: 'online', region: 'all', location: '' }));
                      }}
                      className={`flex-1 px-2.5 py-1.5 rounded-md transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        modalForm.locationType === 'online'
                          ? 'bg-secondary text-on-secondary shadow-xs font-bold'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <span>🌐 Spletna ugodnost / Koda (brez lokacije)</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setModalForm(prev => ({ ...prev, locationType: 'physical' }));
                      }}
                      className={`flex-1 px-2.5 py-1.5 rounded-md transition-all cursor-pointer flex items-center justify-center gap-1.5 ${
                        modalForm.locationType === 'physical'
                          ? 'bg-secondary text-on-secondary shadow-xs font-bold'
                          : 'text-on-surface-variant hover:text-on-surface'
                      }`}
                    >
                      <span>📍 Fizična trgovina / Poslovalnica</span>
                    </button>
                  </div>

                  {modalForm.locationType === 'online' ? (
                    <p className="text-[11px] text-outline italic">
                      🌐 Ugodnost velja za spletne nakupe ali celotno Slovenijo. Lokacija je neobvezna in ni potrebna.
                    </p>
                  ) : (
                    <div className="space-y-2 pt-1">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        <div>
                          <label htmlFor="deal-modal-region" className="block font-label-md text-on-surface-variant font-semibold mb-1">
                            Regija (neobvezno)
                          </label>
                          <select
                            id="deal-modal-region"
                            aria-label="Regija ugodnosti"
                            value={modalForm.region}
                            onChange={(e) => setModalForm(prev => ({ ...prev, region: e.target.value }))}
                            className="w-full bg-surface-container-lowest px-3 py-2 rounded-xl font-body-sm text-xs text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                          >
                            <option value="all">📍 Vsa Slovenija (vse poslovalnice)</option>
                            {SLOVENIA_REGIONS.map(reg => (
                              <option key={reg.id} value={reg.id}>
                                {reg.name} ({reg.shortName})
                              </option>
                            ))}
                          </select>
                        </div>

                        <div>
                          <label htmlFor="deal-modal-location" className="block font-label-md text-on-surface-variant font-semibold mb-1">
                            Kraj / Poslovalnica (neobvezno)
                          </label>
                          <input
                            id="deal-modal-location"
                            type="text"
                            list="deal-cities-datalist"
                            value={modalForm.location}
                            onChange={(e) => setModalForm(prev => ({ ...prev, location: e.target.value }))}
                            placeholder="npr. Ljubljana BTC, Maribor Europark ali prazno..."
                            className="w-full bg-surface-container-lowest px-3 py-2 rounded-xl font-body-sm text-xs text-on-surface focus:outline-none focus:bg-surface-container border border-surface-container"
                          />
                          <datalist id="deal-cities-datalist">
                            {POPULAR_SLOVENIA_TOWNS.map(town => (
                              <option key={town} value={town} />
                            ))}
                          </datalist>
                        </div>
                      </div>

                      {/* Quick City suggestion chips */}
                      <div className="flex items-center gap-1 flex-wrap pt-0.5">
                        <span className="text-[10px] text-outline font-medium">Predlagana mesta:</span>
                        {['Ljubljana', 'Maribor', 'Celje', 'Kranj', 'Koper', 'Novo mesto'].map(city => (
                          <button
                            key={city}
                            type="button"
                            onClick={() => setModalForm(prev => ({ ...prev, location: city }))}
                            className={`text-[10px] px-2 py-0.5 rounded-md transition-colors cursor-pointer ${
                              modalForm.location.trim().toLowerCase() === city.toLowerCase()
                                ? 'bg-secondary text-on-secondary font-bold shadow-xs'
                                : 'bg-surface-container hover:bg-surface-container-high text-on-surface'
                            }`}
                          >
                            {city}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>

                {/* Fotografije ugodnosti (ena ali več) */}
                <div className="flex flex-col gap-2.5 p-3.5 rounded-xl bg-surface-container-low/70 border border-surface-container">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-primary" />
                      <span className="font-semibold text-on-surface text-xs">
                        Fotografije ponudbe / izdelka (ena ali več)
                      </span>
                      {modalForm.images.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded-md bg-primary/10 text-primary font-bold text-[10px]">
                          {modalForm.images.length} {modalForm.images.length === 1 ? 'slika' : 'slik'}
                        </span>
                      )}
                    </div>
                    <div className="flex items-center gap-1 bg-surface-container p-0.5 rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() => setPhotoMode('upload')}
                        className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                          photoMode === 'upload' 
                            ? 'bg-surface-container-lowest text-primary shadow-xs font-bold' 
                            : 'text-outline hover:text-on-surface'
                        }`}
                      >
                        Naloži z naprave
                      </button>
                      <button
                        type="button"
                        onClick={() => setPhotoMode('url')}
                        className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                          photoMode === 'url' 
                            ? 'bg-surface-container-lowest text-primary shadow-xs font-bold' 
                            : 'text-outline hover:text-on-surface'
                        }`}
                      >
                        Spletna povezava
                      </button>
                    </div>
                  </div>

                  {photoMode === 'upload' ? (
                    <div className="flex flex-col gap-2">
                      <label className="border-2 border-dashed border-surface-container-high hover:border-primary/60 rounded-xl p-3.5 text-center cursor-pointer transition-colors bg-surface-container-lowest/50 hover:bg-surface-container-lowest flex flex-col items-center justify-center gap-1 group">
                        <UploadCloud className="w-6 h-6 text-primary group-hover:scale-110 transition-transform mb-0.5" />
                        <span className="text-xs font-semibold text-on-surface">
                          Kliknite za izbiro ene ali več fotografij
                        </span>
                        <span className="text-[10px] text-outline">
                          Podprte oblike: JPG, PNG, WEBP, GIF (do 25 MB). Nalaganje v Firebase Storage ob oddaji.
                        </span>
                        <input 
                          type="file" 
                          multiple 
                          accept="image/*"
                          className="hidden"
                          onChange={handleMultiPhotoUpload}
                        />
                      </label>
                      {dealUploadProgressState ? (
                        <div className="p-2.5 rounded-xl bg-surface-container-lowest border border-primary/25 flex flex-col gap-1.5">
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="font-semibold flex items-center gap-1.5 min-w-0">
                              {dealUploadProgressState.phase === 'done' ? (
                                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                              ) : (
                                <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                              )}
                              <span className="truncate text-on-surface">{dealUploadProgressState.stageLabel}</span>
                            </span>
                            <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                              {dealUploadProgressState.totalBytes > 0 && (
                                <span className="text-outline">
                                  {formatBytesSlovenian(dealUploadProgressState.transferredBytes)} / {formatBytesSlovenian(dealUploadProgressState.totalBytes)}
                                </span>
                              )}
                              <span className={`font-bold ${dealUploadProgressState.phase === 'done' ? 'text-emerald-600' : 'text-primary'}`}>
                                {dealUploadProgressState.overallPercent}%
                              </span>
                            </div>
                          </div>
                          <div
                            role="progressbar"
                            aria-valuemin={0}
                            aria-valuemax={100}
                            aria-valuenow={dealUploadProgressState.overallPercent}
                            aria-label="Napredek nalaganja fotografij v Firebase Storage"
                            className="w-full h-2 bg-surface-container rounded-full overflow-hidden"
                          >
                            <div
                              className={`h-full rounded-full transition-all duration-150 ease-out ${
                                dealUploadProgressState.phase === 'done' ? 'bg-emerald-500' : 'bg-primary'
                              }`}
                              style={{ width: `${Math.max(3, dealUploadProgressState.overallPercent)}%` }}
                            />
                          </div>
                        </div>
                      ) : dealUploadProgress ? (
                        <div className="flex items-center gap-2 text-xs text-primary font-medium p-2 bg-primary/10 rounded-lg">
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          <span>{dealUploadProgress}</span>
                        </div>
                      ) : null}
                    </div>
                  ) : (
                    <div className="flex gap-2">
                      <input 
                        type="url" 
                        value={urlPhotoInput}
                        onChange={(e) => setUrlPhotoInput(e.target.value)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleAddPhotoUrl();
                          }
                        }}
                        aria-label="Spletni naslov slike"
                        placeholder="https://... prilepite spletni naslov slike"
                        className="flex-1 bg-surface-container-lowest px-3 py-2 rounded-xl font-body-sm text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-primary border border-surface-container"
                      />
                      <button
                        type="button"
                        onClick={handleAddPhotoUrl}
                        className="px-3.5 py-2 bg-surface-container hover:bg-surface-container-high rounded-xl text-xs font-bold text-on-surface transition-colors cursor-pointer"
                      >
                        Dodaj sliko
                      </button>
                    </div>
                  )}

                  {/* Predogled galerije naloženih slik */}
                  {modalForm.images.length > 0 && (
                    <div className="flex flex-col gap-1.5 mt-1 pt-2 border-t border-surface-container/60">
                      <div className="flex items-center justify-between text-[11px] text-outline">
                        <span>Zvezdica označi glavno naslovno sliko ponudbe:</span>
                        <span className="font-semibold text-on-surface-variant">Naloženo: {modalForm.images.length}</span>
                      </div>
                      <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-5 gap-2">
                        {modalForm.images.map((imgUrl, idx) => {
                          const itemPct = photoUploadPercentMap[imgUrl];
                          const isUploadingThisPhoto = typeof itemPct === 'number' && itemPct < 100 && isSubmittingDeal;
                          const isUploadedThisPhoto = uploadedPhotoUrlsRef.current.has(imgUrl) || itemPct === 100;
                          return (
                          <div 
                            key={idx} 
                            className={`relative rounded-xl overflow-hidden aspect-video border group ${
                              idx === 0 ? 'border-primary ring-2 ring-primary/40 shadow-xs' : 'border-surface-container'
                            }`}
                          >
                            {imgUrl && (
                              <img src={imgUrl} alt={`Fotografija ${idx + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                            )}
                            {idx === 0 && (
                              <span className="absolute top-1 left-1 bg-primary text-on-primary text-[9px] font-bold px-1.5 py-0.5 rounded shadow-xs flex items-center gap-0.5">
                                <Star className="w-2.5 h-2.5 fill-current" aria-hidden="true" />
                                <span>Glavna</span>
                              </span>
                            )}
                            {isUploadedThisPhoto && (
                              <span className="absolute bottom-1 left-1 bg-emerald-600/90 text-white text-[9px] font-bold px-1.5 py-0.5 rounded shadow-xs">
                                Storage ✓
                              </span>
                            )}
                            {isUploadingThisPhoto && (
                              <div className="absolute inset-0 bg-black/60 flex flex-col items-center justify-center p-1.5 gap-1 z-10">
                                <span className="text-[11px] font-mono font-bold text-white bg-black/50 px-1.5 py-0.5 rounded">
                                  {itemPct}%
                                </span>
                                <div className="w-full h-1.5 bg-white/25 rounded-full overflow-hidden">
                                  <div
                                    className="h-full bg-primary rounded-full transition-all duration-150"
                                    style={{ width: `${Math.max(5, itemPct)}%` }}
                                  />
                                </div>
                              </div>
                            )}
                            <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity flex items-center justify-center gap-1.5">
                              {idx !== 0 && (
                                <button
                                  type="button"
                                  onClick={() => handleSetPrimaryPhoto(idx)}
                                  className="p-1 rounded-md bg-surface-container-lowest/90 hover:bg-surface-container-lowest text-primary text-[10px] font-bold cursor-pointer transition-colors shadow-xs"
                                  title="Nastavi kot glavno naslovno sliko"
                                  aria-label={`Nastavi fotografijo ${idx + 1} kot glavno naslovno sliko`}
                                >
                                  <Star className="w-3.5 h-3.5" aria-hidden="true" />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => handleRemovePhoto(idx)}
                                className="p-1 rounded-md bg-error/90 hover:bg-error text-white text-[10px] font-bold cursor-pointer transition-colors shadow-xs"
                                title="Odstrani to fotografijo"
                                aria-label={`Odstrani fotografijo ${idx + 1}`}
                              >
                                <X className="w-3.5 h-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          </div>
                          );
                        })}
                      </div>
                    </div>
                  )}
                </div>

                {/* Podrobnejši opis ugodnosti z obogatenim urejevalnikom (Rich Text Editor) */}
                <div className="flex flex-col gap-1.5">
                  <div className="flex items-center justify-between">
                    <label className="block font-label-md text-on-surface font-semibold">
                      Podrobnejši opis ugodnosti *
                    </label>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => editorRef.current?.openLinkDialog()}
                        className="px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-primary font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer border border-primary/20"
                        title="Vstavi spletno povezavo (URL link) v opis"
                      >
                        <LinkIcon className="w-3.5 h-3.5 text-primary" />
                        <span>Dodaj povezavo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => editorRef.current?.openEmbedDialog()}
                        className="px-2.5 py-1 rounded-lg bg-secondary/10 hover:bg-secondary/20 text-secondary font-bold text-xs flex items-center gap-1.5 transition-colors cursor-pointer border border-secondary/25"
                        title="Vdelaj objavo z družbenih omrežij (YouTube, X, Instagram, Facebook, TikTok) ali video"
                      >
                        <Share2 className="w-3.5 h-3.5 text-secondary" />
                        <span>Vdelaj objavo</span>
                      </button>
                    </div>
                  </div>

                  <RichTextEditor
                    ref={editorRef}
                    placeholder="Podrobno opišite pogoje ugodnosti, kje in kako jo unovčiti, povezave ali dodatna navodila..."
                    initialContent={modalForm.description}
                    onChange={(html) => setModalForm(prev => ({ ...prev, description: html }))}
                    minHeight="min-h-[140px]"
                  />
                </div>

                {/* Oznake (Tagi) */}
                <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-surface-container-low/60 border border-surface-container">
                  <div className="flex items-center justify-between">
                    <label htmlFor="deal-modal-tags" className="text-xs font-semibold text-outline flex items-center gap-1.5">
                      <Tag className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                      <span>Oznake (Tagi) - ločene z vejico</span>
                    </label>
                    <span className="text-[10px] text-outline font-medium">npr. kupon, popust, tehnika, akcija</span>
                  </div>
                  <input 
                    id="deal-modal-tags"
                    type="text" 
                    value={modalForm.tagsString}
                    onChange={(e) => setModalForm({ ...modalForm, tagsString: e.target.value })}
                    placeholder="npr. popusti, kupon, slovenija, prihranek"
                    className="w-full bg-surface-container-lowest px-3 py-2 rounded-xl font-body-sm text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary border border-surface-container transition-colors" 
                  />
                  {/* Live preview badges */}
                  {modalForm.tagsString.split(',').map(t => t.replace(/^#/, '').trim()).filter(Boolean).length > 0 && (
                    <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-surface-container/40">
                      <span className="text-[10px] text-outline font-semibold">Predogled oznak:</span>
                      {modalForm.tagsString.split(',').map(t => t.replace(/^#/, '').trim()).filter(Boolean).map((tag, idx) => (
                        <span
                          key={`deal-tag-pill-${idx}`}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20 text-[11px] font-semibold"
                        >
                          #{tag}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                {/* Vdelana vsebina (Embed koda / povezava z omrežij) */}
                <div className="flex flex-col gap-1.5 p-3 rounded-xl bg-surface-container-low/50 border border-surface-container">
                  <label htmlFor="deal-modal-embed" className="flex items-center justify-between font-label-md text-outline font-semibold">
                    <span className="flex items-center gap-1.5 text-on-surface">
                      <Share2 className="w-3.5 h-3.5 text-secondary" aria-hidden="true" />
                      <span>Vdelana objava z družbenih omrežij ali video (neobvezno)</span>
                    </span>
                    <span className="text-[10px] text-outline font-normal">YouTube, Shorts, Reels, TikTok ali &lt;iframe&gt;</span>
                  </label>
                  <input 
                    id="deal-modal-embed"
                    type="text" 
                    value={modalForm.embedCode}
                    onChange={(e) => setModalForm({ ...modalForm, embedCode: e.target.value })}
                    placeholder="Prilepite povezavo (npr. YouTube video/Shorts, Instagram Reel, TikTok ali iframe kodo)"
                    className="w-full bg-surface-container-lowest px-3 py-2 rounded-xl font-body-sm text-xs text-on-surface focus:outline-none focus:ring-1 focus:ring-secondary border border-surface-container font-mono"
                  />
                  {modalForm.embedCode && parseSocialEmbed(modalForm.embedCode.trim()) && (
                    <div className="flex items-center gap-2 pt-1 flex-wrap text-xs">
                      <span className="font-bold text-[11px] text-primary">
                        ✓ {parseSocialEmbed(modalForm.embedCode.trim())?.platformName}
                      </span>
                      {parseSocialEmbed(modalForm.embedCode.trim())?.isVertical ? (
                        <span className="px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-700 dark:text-amber-400 font-bold text-[10px]">
                          📱 Navpični prikaz (9:16)
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded-full bg-blue-500/15 text-blue-700 dark:text-blue-400 font-bold text-[10px]">
                          📺 Vodoravni prikaz (16:9)
                        </span>
                      )}
                      {parseSocialEmbed(modalForm.embedCode.trim())?.platform === 'generic' && (
                        <button
                          type="button"
                          onClick={handleQuickFetchDealFromEmbedCode}
                          disabled={isQuickFetchingEmbedUrl}
                          className="ml-auto px-2.5 py-1 rounded-lg bg-primary text-on-primary text-[11px] font-bold hover:bg-primary-container transition-colors flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          {isQuickFetchingEmbedUrl ? (
                            <Loader2 className="w-3 h-3 animate-spin" />
                          ) : (
                            <Sparkles className="w-3 h-3" />
                          )}
                          <span>{isQuickFetchingEmbedUrl ? 'Pridobivam...' : 'Pridobi fotografijo in podatke'}</span>
                        </button>
                      )}
                    </div>
                  )}
                  {quickFetchEmbedError && (
                    <p className="text-[11px] text-error font-medium">{quickFetchEmbedError}</p>
                  )}
                </div>

                {dealUploadProgressState && (
                  <div className="px-3 py-2.5 rounded-xl bg-primary/5 border border-primary/25 flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-semibold text-on-surface flex items-center gap-1.5 min-w-0">
                        {dealUploadProgressState.phase === 'done' ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                        ) : (
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                        )}
                        <span className="truncate">{dealUploadProgressState.stageLabel}</span>
                      </span>
                      <span className={`font-mono font-bold shrink-0 ${dealUploadProgressState.phase === 'done' ? 'text-emerald-600' : 'text-primary'}`}>
                        {dealUploadProgressState.overallPercent}%
                      </span>
                    </div>
                    <div
                      role="progressbar"
                      aria-valuemin={0}
                      aria-valuemax={100}
                      aria-valuenow={dealUploadProgressState.overallPercent}
                      aria-label="Napredek nalaganja ugodnosti"
                      className="w-full h-2 bg-surface-container rounded-full overflow-hidden"
                    >
                      <div
                        className={`h-full rounded-full transition-all duration-150 ease-out ${
                          dealUploadProgressState.phase === 'done' ? 'bg-emerald-500' : 'bg-primary'
                        }`}
                        style={{ width: `${Math.max(3, dealUploadProgressState.overallPercent)}%` }}
                      />
                    </div>
                  </div>
                )}

                <div className="pt-2 flex justify-end gap-2">
                  <button 
                    onClick={() => setIsSubmitModalOpen(false)}
                    className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md transition-colors cursor-pointer"
                    type="button"
                  >
                    Prekliči
                  </button>
                  <button 
                    type="submit"
                    disabled={isSubmittingDeal}
                    className="px-5 py-2 rounded-xl bg-primary text-on-primary font-label-md font-semibold hover:bg-primary-container transition-colors cursor-pointer shadow-xs flex items-center gap-2 disabled:opacity-50"
                  >
                    {isSubmittingDeal ? (
                      <>
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        <span>
                          {dealUploadProgressState
                            ? `Nalagam... ${dealUploadProgressState.overallPercent}%`
                            : (dealUploadProgress || 'Shranjevanje...')}
                        </span>
                      </>
                    ) : (
                      <span>Objavi ugodnost</span>
                    )}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Role permission notice modal for guests / registered users */}
      {showAuthWarning && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="deals-auth-warning-title"
            className="w-full max-w-md rounded-2xl bg-surface-container-lowest p-6 shadow-2xl border border-surface-container space-y-4 animate-in fade-in zoom-in-95 duration-200"
          >
            <div className="flex items-start gap-3">
              <div className="p-2.5 rounded-xl bg-amber-500/10 text-amber-600 shrink-0">
                <AlertTriangle className="w-6 h-6" aria-hidden="true" />
              </div>
              <div className="space-y-1">
                <h2 id="deals-auth-warning-title" className="font-headline-sm text-base font-bold text-on-surface">
                  {showAuthWarning === 'guest' ? 'Prijava je obvezna' : 'Zahteva preverjen profil'}
                </h2>
                <p className="font-body-sm text-xs text-on-surface-variant leading-relaxed">
                  {showAuthWarning === 'guest' ? (
                    'Za objavljanje akcij in ugodnosti morate biti prijavljeni s preverjenim uporabniškim računom ali skrbniško vlogo.'
                  ) : (
                    'Objavljanje ugodnosti in akcij je omogočeno preverjenim uporabnikom (Verified), moderatorjem ter skrbnikom. Kot registrirani uporabnik lahko brezplačno objavljate male oglase.'
                  )}
                </p>
              </div>
            </div>

            <div className="pt-2 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setShowAuthWarning(null)}
                className="px-4 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-xs transition-colors cursor-pointer"
              >
                Zapri
              </button>
              {showAuthWarning === 'guest' ? (
                <button
                  type="button"
                  onClick={() => {
                    setShowAuthWarning(null);
                    setIsLoginModalOpen(true);
                  }}
                  className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-md text-xs font-bold transition-colors cursor-pointer"
                >
                  Prijava / Registracija
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setShowAuthWarning(null);
                    onViewChange('main');
                  }}
                  className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-md text-xs font-bold transition-colors cursor-pointer"
                >
                  Na prvo stran
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      <LoginModal
        isOpen={isLoginModalOpen}
        onClose={() => setIsLoginModalOpen(false)}
        initialMode="login"
      />
    </div>
  );
}

interface DealFeedCardProps {
  deal: DealItem;
  idx: number;
  pageSize: number;
  currentVotes: number;
  isCopied: boolean;
  selectedCategory: string;
  selectedSubcategory: string;
  onCopyCode: (code: string, id: string) => void;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
}

function DealFeedCard({
  deal,
  idx,
  pageSize,
  currentVotes,
  isCopied,
  selectedCategory,
  selectedSubcategory,
  onCopyCode,
  onNavigatePost,
  onTagClick,
}: DealFeedCardProps) {
  const candidateExternalUrl = useMemo(
    () => resolvePostExternalUrlCandidate(deal as any, { includeSocialEmbeds: true }),
    [deal]
  );
  const realStoredImages = useMemo(
    () => filterRealStoredImages([deal.image, ...((deal as any).images || [])]),
    [deal.image, (deal as any).images]
  );
  const hasStoredImage = realStoredImages.length > 0;
  const { data: resolvedExternalMeta, isLoading: isExternalMetaLoading } = useResolvedExternalEmbedState(
    candidateExternalUrl,
    !candidateExternalUrl || hasStoredImage
  );

  const dealImg =
    realStoredImages[0] ||
    resolvedExternalMeta?.imageUrl ||
    resolvedExternalMeta?.images?.[0] ||
    '';

  const effectiveExternalUrl = deal.externalUrl || candidateExternalUrl || undefined;
  const effectiveIsExternalEmbed = Boolean(deal.isExternalEmbed || candidateExternalUrl);
  const effectiveSourceName = deal.sourceName || resolvedExternalMeta?.siteName;
  const effectiveSourceDomain = deal.sourceDomain || resolvedExternalMeta?.domain;
  const effectiveSourceFavicon = deal.sourceFavicon || resolvedExternalMeta?.faviconUrl;
  const effectiveNewPrice = deal.newPrice || (!deal.oldPrice ? resolvedExternalMeta?.price : undefined);
  const effectiveLink = deal.link && deal.link !== '#' ? deal.link : (effectiveExternalUrl || '#');

  const cleanTitle = getPlainTextSnippet(deal.title);
  const cleanDescription = getPlainTextSnippet(
    deal.description || resolvedExternalMeta?.description || ''
  );
  const isPromoted = Boolean(
    (deal as any).promotion
      ? isItemPromotedInSection(
          deal as any,
          'deals',
          selectedCategory,
          selectedSubcategory
        )
      : (deal as any).isPromoted &&
          (!(deal as any).promotedUntil ||
            new Date((deal as any).promotedUntil).getTime() > Date.now())
  );
  const promoBadgeType: PromotionBadgeType =
    (deal as any).promotionBadgeType || (deal as any).promotion?.badgeType || 'PROMO';

  const dealUrl = buildPostUrl({
    type: 'deal',
    id: deal.id,
    title: cleanTitle,
    category: deal.category,
    categoryName: deal.categoryName,
    subcategory: (deal as any).subcategory,
    subcategoryName: (deal as any).subcategoryName,
  });

  const externalTargetUrl = getExternalSourceUrl({
    postEntryType: (deal as any).postEntryType,
    embedCode: deal.embedCode,
    isExternalEmbed: effectiveIsExternalEmbed,
    externalUrl: effectiveExternalUrl,
    dealLink: effectiveLink,
    sourceName: effectiveSourceName,
    sourceDomain: effectiveSourceDomain,
  });

  const handleOpenDeal = (e?: React.MouseEvent) => {
    if (externalTargetUrl) {
      return;
    }
    if (e) e.preventDefault();
    const resolvedImages =
      Array.isArray((deal as any).images) && (deal as any).images.length > 0
        ? (deal as any).images
        : resolvedExternalMeta?.images && resolvedExternalMeta.images.length > 0
        ? resolvedExternalMeta.images
        : dealImg
        ? [dealImg]
        : [];

    if (onNavigatePost) {
      onNavigatePost({
        type: 'deal',
        id: deal.id,
        titleSlug: slugify(cleanTitle),
        categorySlug: slugify(deal.categoryName || deal.category || 'akcije'),
        subcategorySlug:
          (deal as any).subcategoryName || (deal as any).subcategory
            ? slugify((deal as any).subcategoryName || (deal as any).subcategory)
            : undefined,
        initialData: {
          id: deal.id,
          title: cleanTitle,
          category: deal.category || 'akcije',
          categoryName: deal.categoryName || 'Akcije',
          subcategory: (deal as any).subcategory,
          subcategoryName: (deal as any).subcategoryName,
          partner: deal.partner,
          author: deal.partner,
          authorName: deal.partner,
          authorAvatar: deal.partnerAvatar,
          authorRole: deal.partnerRole || 'Trgovec',
          image: dealImg,
          images: resolvedImages,
          discount: deal.discount,
          newPrice: effectiveNewPrice,
          oldPrice: deal.oldPrice,
          price: effectiveNewPrice || deal.discount || deal.oldPrice,
          code: deal.code,
          link: effectiveLink,
          expires: (deal as any).expires,
          location: deal.location,
          region: deal.region,
          description: deal.description || cleanDescription,
          verified: (deal as any).verified,
          tags:
            parseTags((deal as any).tags).length > 0
              ? parseTags((deal as any).tags)
              : undefined,
          isPromoted,
          likesCount: (deal as any).likesCount || (deal as any).votes || 0,
          dealType: deal.dealType,
          embedCode: deal.embedCode,
          isExternalEmbed: effectiveIsExternalEmbed,
          externalUrl: effectiveExternalUrl,
          sourceName: effectiveSourceName,
          sourceDomain: effectiveSourceDomain,
          sourceFavicon: effectiveSourceFavicon,
          fetchedAt: deal.fetchedAt || resolvedExternalMeta?.fetchedAt,
        },
      });
    } else {
      window.location.hash = `deal-${deal.id}`;
    }
  };

  const entryMode = inferPostEntryType({
    postEntryType: (deal as any).postEntryType,
    embedCode: deal.embedCode,
    isExternalEmbed: effectiveIsExternalEmbed,
    externalUrl: effectiveExternalUrl,
    sourceDomain: effectiveSourceDomain,
    sourceName: effectiveSourceName,
  });
  const isEmbedMode = entryMode === 'embed' && Boolean(deal.embedCode?.trim());
  const displayCategory = deal.categoryName || deal.category || 'Akcija';
  const displayLocation = deal.location || deal.region || '';
  const shouldShowMediaSlot = Boolean(dealImg || effectiveIsExternalEmbed || deal.embedCode);
  const dealTargetUrl = externalTargetUrl || dealUrl;

  const {
    ref: cardRef,
    impressionsCount,
    clicksCount,
    recordClick: recordOutboundClick,
  } = useOutboundCardMetrics({
    id: deal.id,
    type: 'deal',
    url: externalTargetUrl || undefined,
    enabled: Boolean(deal.id),
  });

  const handleOpenDealTracked = (e?: React.MouseEvent) => {
    if (!externalTargetUrl) {
      recordOutboundClick();
    }
    handleOpenDeal(e);
  };

  return (
    <div className={getFeedCardAnimationClass(idx, pageSize)}>
      <article
        ref={cardRef}
        className={`px-3 sm:px-4 py-3.5 hover:bg-surface-container-low/50 transition-colors flex items-start gap-3 min-w-0 ${
          isPromoted ? 'bg-amber-50/35' : 'bg-white'
        }`}
      >
        <a
          href={`/avtor/${slugify(deal.partner)}`}
          data-author-name={deal.partner}
          data-author-id={deal.partnerId || (deal as any).authorId}
          data-author-avatar={deal.partnerAvatar || ''}
          data-author-role={deal.partnerRole || 'partner'}
          data-post-id={deal.id}
          data-post-type="deal"
          data-post-title={cleanTitle}
          data-post-image={dealImg}
          data-post-category={displayCategory}
          data-post-price={effectiveNewPrice || deal.discount || deal.oldPrice}
          data-post-location={deal.region}
          className="w-10 h-10 rounded-full overflow-hidden shrink-0 hover:opacity-85 transition-opacity mt-0.5 block"
          title={`Ogled profila partnerja: ${deal.partner}`}
        >
          <UserAvatar
            src={deal.partnerAvatar}
            name={deal.partner}
            userId={deal.partnerId || (deal as any).authorId}
            role={deal.partnerRole}
            size="md"
            className="w-10 h-10"
          />
        </a>

        <div className="flex-1 min-w-0 flex flex-col gap-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap text-[13px] leading-tight min-w-0">
              <a
                href={`/avtor/${slugify(deal.partner)}`}
                data-author-name={deal.partner}
                data-author-id={deal.partnerId || (deal as any).authorId}
                data-author-avatar={deal.partnerAvatar || ''}
                data-author-role={deal.partnerRole || 'partner'}
                data-post-id={deal.id}
                data-post-type="deal"
                data-post-title={cleanTitle}
                data-post-image={dealImg}
                data-post-category={displayCategory}
                data-post-price={effectiveNewPrice || deal.discount || deal.oldPrice}
                data-post-location={deal.region}
                className="font-bold text-on-surface hover:underline truncate"
                title={`Ogled profila partnerja: ${deal.partner}`}
              >
                <UserDisplayName name={deal.partner} role={deal.partnerRole} />
              </a>
              <span className="text-outline-variant" aria-hidden="true">·</span>
              <span className="text-on-surface-variant whitespace-nowrap">{displayCategory}</span>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              {isPromoted && <PromotedBadge type={promoBadgeType} size="sm" />}
              <AdminEditPostButton
                id={deal.id}
                type="deal"
                fallbackItem={{
                  id: deal.id,
                  title: cleanTitle,
                  content: cleanDescription,
                  discount: deal.discount,
                  oldPrice: deal.oldPrice,
                  newPrice: effectiveNewPrice,
                  expirationDate: deal.expirationDate,
                  promoCode: deal.code,
                  dealLink: effectiveLink,
                  location: deal.region,
                  authorName: deal.partner,
                  authorId: deal.partnerId || (deal as any).authorId,
                  categoryName: deal.categoryName,
                  imageUrl: dealImg || undefined,
                }}
              />
              <ReportButton
                targetId={deal.id}
                targetType="deal"
                targetTitle={cleanTitle}
                targetAuthor={deal.partner}
                targetUrl={effectiveLink}
              />
            </div>
          </div>

          {isEmbedMode ? (
            <div className="flex flex-col gap-2">
              <a
                href={dealTargetUrl}
                target={externalTargetUrl ? "_blank" : undefined}
                rel={externalTargetUrl ? "noopener noreferrer" : undefined}
                onClick={externalTargetUrl ? recordOutboundClick : handleOpenDealTracked}
                className="block group/rss"
                title={externalTargetUrl ? "Odpri izvirno ugodnost v novem zavihku" : undefined}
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
                postType="deal"
                title={cleanTitle}
                description={cleanDescription}
                embedCode={deal.embedCode}
                externalUrl={effectiveExternalUrl || effectiveLink}
                sourceName={effectiveSourceName}
                sourceDomain={effectiveSourceDomain}
                sourceFavicon={effectiveSourceFavicon}
                imageUrl={dealImg || undefined}
                fallbackImages={[...realStoredImages.slice(1), ...(resolvedExternalMeta?.images || [])]}
                isExternalEmbed={effectiveIsExternalEmbed}
                dealLink={effectiveLink}
                onImageClick={externalTargetUrl ? undefined : () => handleOpenDealTracked()}
              />
            </div>
          ) : (
            <a
              href={dealTargetUrl}
              target={externalTargetUrl ? "_blank" : undefined}
              rel={externalTargetUrl ? "noopener noreferrer" : undefined}
              onClick={externalTargetUrl ? recordOutboundClick : handleOpenDealTracked}
              className="group/rss flex flex-col sm:flex-row gap-3 items-start rounded-2xl border border-outline-variant/80 overflow-hidden bg-white hover:bg-surface-container-low/40 transition-colors"
              title={externalTargetUrl ? "Odpri izvirno ugodnost v novem zavihku" : "Odpri samostojno stran te ugodnosti"}
            >
              {shouldShowMediaSlot && (
                <div className="w-full sm:w-40 sm:shrink-0 bg-surface-container-low overflow-hidden flex items-center justify-center sm:self-stretch">
                  <ResilientEmbedImage
                    src={dealImg}
                    fallbackSrcs={[...realStoredImages.slice(1), ...(resolvedExternalMeta?.images || [])]}
                    alt={cleanTitle}
                    className="w-full h-auto block"
                    loading="lazy"
                    showLoadingShimmer={true}
                    isMetadataLoading={isExternalMetaLoading && !hasStoredImage}
                    placeholderProps={{
                      postType: 'deal',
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
                  {(effectiveNewPrice || deal.discount) && (
                    <div className="flex items-baseline gap-1.5 whitespace-nowrap shrink-0">
                      <span className="text-[14px] font-bold text-primary">
                        {effectiveNewPrice || deal.discount}
                      </span>
                      {deal.oldPrice && effectiveNewPrice && (
                        <span className="text-[12px] line-through text-outline">
                          {deal.oldPrice}
                        </span>
                      )}
                    </div>
                  )}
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
                    <span>{deal.dealType === 'flyer' ? 'Prelistaj letak' : 'Uveljavi popust'}</span>
                  )}
                </span>
              </div>
            </a>
          )}

          {((deal.code && deal.code.trim()) || parseTags((deal as any).tags).length > 0) && (
            <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
              {deal.code && deal.code.trim() && (
                <button
                  type="button"
                  onClick={() => onCopyCode(deal.code!.trim(), deal.id)}
                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-outline-variant/80 text-[12px] text-on-surface-variant hover:text-primary hover:border-primary/40 transition-colors cursor-pointer"
                  title="Kopiraj promocijsko kodo"
                >
                  <span className="font-mono font-semibold text-primary">{deal.code.trim()}</span>
                  {isCopied ? <Check className="w-3 h-3 text-secondary" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                  {isCopied && <span className="text-[11px] font-medium text-secondary">Kopirano</span>}
                </button>
              )}
              {parseTags((deal as any).tags).slice(0, 4).map((tag, tagIdx) => (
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
                id={deal.id}
                targetType="deal"
                initialLikesCount={(deal as any).likesCount || (deal as any).votes || 0}
                initialLikedBy={(deal as any).likedBy}
                itemTitle={cleanTitle}
                authorId={(deal as any).authorId}
                targetUrl={externalTargetUrl || undefined}
                showCount={true}
                iconClassName="w-3.5 h-3.5"
                countClassName="text-[12px] font-medium leading-none tabular-nums"
                className="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
              />
              <ShareMenu
                id={deal.id}
                type="deal"
                title={cleanTitle}
                description={cleanDescription}
                url={externalTargetUrl || `${window.location.origin}${dealUrl}`}
                imageUrl={dealImg}
                category={displayCategory}
                author={deal.partner}
                discount={deal.discount}
                price={effectiveNewPrice || deal.discount || deal.oldPrice}
                location={displayLocation}
                showCount={true}
                inlineCount={true}
                iconClassName="w-3.5 h-3.5"
                countClassName="text-[12px] font-medium leading-none tabular-nums"
                buttonClassName="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
              />
              <BookmarkButton
                id={deal.id}
                iconClassName="w-3.5 h-3.5"
                className="h-7 w-7 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
                data={{
                  type: 'deal',
                  category: 'deals',
                  title: cleanTitle,
                  price: effectiveNewPrice || deal.discount,
                  discount: deal.discount,
                  oldPrice: deal.oldPrice,
                  newPrice: effectiveNewPrice,
                  expirationDate: deal.expirationDate,
                  author: deal.partner,
                  authorName: deal.partner,
                  partner: deal.partner,
                  authorId: deal.partnerId || (deal as any).authorId,
                  authorRole: deal.partnerRole,
                  authorAvatar: deal.partnerAvatar || '',
                  date: deal.date,
                  description: cleanDescription,
                  image: dealImg,
                  code: deal.code,
                  link: effectiveLink,
                  votesCount: currentVotes,
                  categoryName: deal.categoryName,
                  region: deal.region,
                  verifiedText: deal.verifiedText,
                }}
              />
            </div>
            {deal.id && (
              <OutboundMetricsCounter
                impressionsCount={impressionsCount}
                clicksCount={clicksCount}
                isExternalLink={Boolean(externalTargetUrl)}
              />
            )}
          </div>
        </div>
      </article>
    </div>
  );
}

