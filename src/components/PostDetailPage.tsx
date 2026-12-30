import React, { useState, useEffect, useMemo } from 'react';
import { 
  ArrowLeft, Share2, Copy, Check, ExternalLink, Calendar, MapPin, 
  ThumbsUp, Tag, ShieldCheck, User, Clock, MessageSquare, 
  Phone, Send, Heart, AlertTriangle, Sparkles, CheckCircle2, 
  CalendarPlus, Bookmark, Eye, ChevronRight, ChevronLeft, Store, ArrowRight,
  Edit3, Trash2, Search, X, BookOpen, Maximize2, Minimize2, ZoomIn, Images, Ticket, CalendarDays,
  Zap, Smartphone, Code, Paperclip, FileText, Download
} from 'lucide-react';
import DOMPurify from 'dompurify';
import { PostDetailTarget, ViewMode, AuthorProfileTarget, PostDetailType } from '../types';
import { BookmarkButton } from './BookmarkButton';
import { ShareMenu } from './ShareMenu';
import { ShareCounter } from './common/ShareCounter';
import { ReportButton } from './ReportButton';
import { LikeButton } from './LikeButton';
import { buildAmpUrl, isAmpRequested, AmpArticleData, generateAmpHtml } from '../services/ampService';
import { AmpArticleView } from './amp/AmpArticleView';
import { useLikes } from '../contexts/LikeContext';
import { useShares } from '../contexts/ShareContext';
import { useAuth } from '../contexts/AuthContext';
import { useNotifications } from '../contexts/NotificationContext';
import { sendTargetAuthorNotification } from '../services/fcmService';
import { INITIAL_DEALS, HERO_BENTO_DEALS, DealItem } from '../data/mockDealsData';
import { INITIAL_EVENTS, INITIAL_ADS, INITIAL_BLOG_POSTS, MockEventItem, MockAdItem, MockBlogItem } from '../data/mockFeedData';
import { 
  subscribeToPosts, 
  subscribeToEvents, 
  subscribeToAds, 
  fetchDocumentById,
  FirestorePost, 
  FirestoreEvent, 
  FirestoreAd,
  deletePostInFirestore,
  deleteAdInFirestore,
  deleteEventInFirestore,
  recordItemViewInFirestore,
  subscribeToItemViews,
  subscribeToPostComments,
  addCommentToFirestore,
  deleteCommentFromFirestore
} from '../services/firestoreService';
import { EditPostModal, EditablePostItem } from './posts/EditPostModal';
import { ShareModal } from './common/ShareModal';
import { CommentSection } from './common/CommentSection';
import { scrollToPageTop, scrollToSidebarsTop } from '../utils/scrollUtils';
import { parseEventDateInfo, resolveEventDisplayDate } from '../utils/dateUtils';
import { getCleanHtml, formatViewsCount, getPlainTextSnippet } from '../utils/textUtils';
import { parseSocialEmbed } from '../utils/embedUtils';
import { getActiveFallbackImage, handleImageFallbackError } from '../services/portalSettingsService';
import { buildSearchQuery, SearchCategory } from '../utils/searchUtils';
import { updatePageSeo } from '../utils/seoUtils';
import {
  OgCollectionName,
  cleanServerHtmlText,
  guessImageMimeTypeFromUrl,
  normalizeHttpOrOriginImageUrl,
  resolveBestOgImageUrl,
  resolveFirstIso8601,
  buildNewsArticleJsonLd,
  composePostJsonLd,
} from '../services/ogMetaGeneratorService';
import { buildPostUrl, buildTagUrl, navigateApp, slugify, isCurrentPathValidForPost } from '../utils/urlUtils';
import { getExternalSourceUrl } from '../utils/postModeUtils';
import { parseTags } from '../utils/tagUtils';
import { useEventFilter } from '../contexts/EventFilterContext';
import { DEFAULT_CATEGORIES } from '../services/categoryService';
import { UserAvatar } from './common/UserAvatar';
import { isDummyAvatar, resolveUserUploadedAvatar } from '../utils/avatarUtils';
import { VerifiedBadge } from './common/VerifiedBadge';
import { FollowAuthorButton } from './common/FollowAuthorButton';
import { ExternalSourceDetailEmbed } from './common/ExternalSourceEmbedCard';
import { EmbedContentRenderer } from './common/EmbedContentRenderer';
import { ResilientEmbedImage } from './common/EmbedThumbnailPlaceholder';
import {
  filterRealStoredImages,
  getDirectVideoThumbnailUrl,
  isDummyOrFallbackImageUrl,
  isGenericExternalUrl,
  resolvePostExternalUrlCandidate,
  useResolvedExternalEmbedState,
} from '../services/externalEmbedService';
import { EventReminderButton } from './events/EventReminderButton';
import { normalizeDateToYmd } from '../utils/eventFilterUtils';
import { isUserVerified } from '../utils/userVerificationUtils';
import { formatBytesSlovenian } from '../utils/imageUtils';

// Mapping of mock blog post IDs to their actual categories
const MOCK_BLOG_CATEGORY_MAP: Record<string, { id: string; name: string }> = {
  'blog-1': { id: 'blog-turizem-izleti', name: 'Turizem & Izleti' },
  'blog-2': { id: 'blog-dom-vrt', name: 'Dom & Vrt' },
  'blog-3': { id: 'blog-zdravje-sport', name: 'Zdravje & Šport' },
  'blog-4': { id: 'blog-kulinarika-recepti', name: 'Kulinarika & Recepti' },
  'blog-5': { id: 'blog-turizem-izleti', name: 'Turizem & Izleti' },
  'blog-6': { id: 'blog-dom-vrt', name: 'Dom & Vrt' },
  'blog-7': { id: 'blog-finance-podjetnistvo', name: 'Finance & Posel' },
  'blog-8': { id: 'blog-turizem-izleti', name: 'Turizem & Izleti' },
  'blog-9': { id: 'blog-zdravje-sport', name: 'Zdravje & Šport' },
  'blog-10': { id: 'blog-dom-vrt', name: 'Dom & Vrt' },
  'blog-11': { id: 'blog-kulinarika-recepti', name: 'Kulinarika & Recepti' },
  'blog-12': { id: 'blog-turizem-izleti', name: 'Turizem & Izleti' },
  'blog-13': { id: 'blog-turizem-izleti', name: 'Turizem & Izleti' },
  'blog-14': { id: 'blog-tehnologija-inovacije', name: 'Tehnologija & Inovacije' },
  'blog-15': { id: 'blog-turizem-izleti', name: 'Turizem & Izleti' },
  'blog-16': { id: 'blog-finance-podjetnistvo', name: 'Finance & Posel' },
  'blog-17': { id: 'blog-dom-vrt', name: 'Dom & Vrt' },
  'blog-18': { id: 'blog-zdravje-sport', name: 'Zdravje & Šport' },
  'blog-19': { id: 'blog-dom-vrt', name: 'Dom & Vrt' },
  'blog-20': { id: 'blog-kulinarika-recepti', name: 'Kulinarika & Recepti' },
};

export function resolveBlogCategory(post: {
  id?: string;
  category?: string;
  categoryName?: string;
  tags?: string[];
  title?: string;
  description?: string;
}): { id: string; name: string } {
  // 1. Explicit valid categoryName
  if (post.categoryName && !['Blog & Članki', 'blog', 'post', 'Splošno'].includes(post.categoryName)) {
    return { id: post.category || 'blog-general', name: post.categoryName };
  }
  // 2. Explicit valid category id
  if (post.category && !['blog', 'post', 'general', 'splosno'].includes(post.category)) {
    const found = DEFAULT_CATEGORIES.find(c => c.id === post.category || c.name.toLowerCase() === post.category?.toLowerCase());
    if (found) return { id: found.id, name: found.name };
  }

  // 3. Known mock mapping
  const cleanId = post.id ? post.id.replace(/-p\d+$/, '') : '';
  if (cleanId && MOCK_BLOG_CATEGORY_MAP[cleanId]) {
    return MOCK_BLOG_CATEGORY_MAP[cleanId];
  }

  // 4. Inferred by tags and content keywords
  const tags = (post.tags || []).join(' ').toLowerCase();
  const text = `${post.title || ''} ${post.description || ''}`.toLowerCase();
  const combined = `${tags} ${text}`;

  if (combined.match(/turizem|izlet|soča|morje|biseri|hribi|planin|potep|bovec|istra|pokljuka|kopanje|parenzana/)) {
    return { id: 'blog-turizem-izleti', name: 'Turizem & Izleti' };
  }
  if (combined.match(/kulinarik|recept|kruh|drož|vina|kava|barista|hrana|kosil|peka|gibanic|bograč/)) {
    return { id: 'blog-kulinarika-recepti', name: 'Kulinarika & Recepti' };
  }
  if (combined.match(/dom|vrt|ogrevan|toplotn|mizar|les|rastlin|balkon|zelišč|gradnj|izolacij|pohištv|minimaliz/)) {
    return { id: 'blog-dom-vrt', name: 'Dom & Vrt' };
  }
  if (combined.match(/šport|kolesar|plezan|ferat|tek|maraton|trening|zdravj|adrenalin/)) {
    return { id: 'blog-zdravje-sport', name: 'Zdravje & Šport' };
  }
  if (combined.match(/tehnologij|aplikacij|programir|pametn|iot|gadget|ai|varnost|računal/)) {
    return { id: 'blog-tehnologija-inovacije', name: 'Tehnologija & Inovacije' };
  }
  if (combined.match(/financ|posel|podjet|trgovin|varčevan|etf|investic|denar|dobiček|ecommerce/)) {
    return { id: 'blog-finance-podjetnistvo', name: 'Finance & Posel' };
  }

  return { id: 'blog-splosno', name: 'Zgodbe & Blog' };
}

interface PostDetailPageProps {
  target: PostDetailTarget;
  onBack: () => void;
  onNavigatePost: (target: PostDetailTarget) => void;
  onViewChange: (view: ViewMode) => void;
  onTagClick?: (tag: string) => void;
  searchQuery?: string;
  onSearchChange?: (q: string) => void;
  onAuthorClick?: (author: AuthorProfileTarget) => void;
  onTitleLoaded?: (title: string, meta?: { categoryName?: string; subcategoryName?: string; cleanUrl?: string }) => void;
}

interface PostComment {
  id: string;
  author: string;
  authorAvatar?: string;
  authorRole?: string;
  date: string;
  content: string;
  upvotes?: number;
  downvotes?: number;
  score?: number;
  userVote?: 'up' | 'down' | null;
}

function DetailCardThumbnail({
  image,
  externalUrl,
  title,
  postType,
  sourceDomain,
  sourceName,
}: {
  image?: string;
  externalUrl?: string;
  title: string;
  postType: 'ad' | 'deal' | 'event' | 'blog';
  sourceDomain?: string;
  sourceName?: string;
}) {
  const hasRealImage = Boolean(image && !isDummyOrFallbackImageUrl(image));
  const { data: resolvedMeta, isLoading } = useResolvedExternalEmbedState(
    externalUrl,
    !externalUrl || hasRealImage
  );
  const resolvedSrc =
    (hasRealImage ? image?.trim() : '') ||
    resolvedMeta?.imageUrl ||
    getDirectVideoThumbnailUrl(externalUrl) ||
    '';

  return (
    <ResilientEmbedImage
      src={resolvedSrc}
      fallbackSrcs={resolvedMeta?.images}
      alt={title}
      showLoadingShimmer={true}
      isMetadataLoading={isLoading && !hasRealImage}
      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
      loading="lazy"
      placeholderProps={{
        postType,
        title,
        sourceDomain: sourceDomain || resolvedMeta?.domain,
        sourceName: sourceName || resolvedMeta?.siteName,
        sourceFavicon: resolvedMeta?.faviconUrl,
        externalUrl,
        variant: 'card',
      }}
    />
  );
}

export function PostDetailPage({ 
  target, 
  onBack, 
  onNavigatePost, 
  onViewChange, 
  onTagClick,
  searchQuery, 
  onSearchChange,
  onAuthorClick,
  onTitleLoaded
}: PostDetailPageProps) {
  const { currentUser, users } = useAuth();
  const { addNotification } = useNotifications();
  const { filterByEventCategory, filterByEventLocation } = useEventFilter();

  // In-page search state
  const [inPageSearchText, setInPageSearchText] = useState('');

  const targetCategory: SearchCategory = 
    target.type === 'deal' ? 'deals' :
    target.type === 'event' ? 'events' :
    target.type === 'ad' ? 'ads' : 'blog';

  const targetViewMode: ViewMode = 
    target.type === 'deal' ? 'deals' :
    target.type === 'event' ? 'events' :
    target.type === 'ad' ? 'ads' : 'blog';

  const handleExecuteSearch = (queryText: string, category: SearchCategory = targetCategory) => {
    const trimmed = queryText.trim();
    if (!trimmed) return;
    const fullQuery = buildSearchQuery(category, trimmed);
    onSearchChange?.(fullQuery);
    const destinationView: ViewMode = category !== 'all' ? (category as ViewMode) : targetViewMode;
    onViewChange(destinationView);
    scrollToPageTop();
    scrollToSidebarsTop();
  };

  const handleTagClick = (tag: string) => {
    const cleanTag = tag.replace(/^#+/, '').trim();
    if (!cleanTag) return;
    if (onTagClick) {
      onTagClick(cleanTag);
    } else {
      navigateApp(buildTagUrl(cleanTag));
    }
    scrollToPageTop();
    scrollToSidebarsTop();
  };

  const quickKeywords = target.type === 'ad'
    ? ['Avtomobili', 'Nepremičnine', 'Elektronika', 'Šport', 'Dom in vrt']
    : target.type === 'event'
    ? ['Koncerti', 'Festival', 'Ljubljana', 'Maribor', 'Kultura']
    : target.type === 'deal'
    ? ['Kuponi', 'Popusti', 'Brezplačna dostava', 'Trgovine']
    : ['Turizem', 'Kulinarika', 'Gradnja', 'Finance', 'Slovenija'];

  // Live Firestore subscriptions
  const [firestorePosts, setFirestorePosts] = useState<FirestorePost[]>([]);
  const [firestoreEvents, setFirestoreEvents] = useState<FirestoreEvent[]>([]);
  const [firestoreAds, setFirestoreAds] = useState<FirestoreAd[]>([]);

  // Direct item fetch state for fast deep-linking & guaranteed ID lookup
  const [directItem, setDirectItem] = useState<{ type: PostDetailType; data: any } | null>(null);
  const [isDirectLoading, setIsDirectLoading] = useState<boolean>(!target.initialData);

  useEffect(() => {
    let isCancelled = false;
    if (target.initialData) {
      setIsDirectLoading(false);
    } else {
      setIsDirectLoading(true);
    }
    setDirectItem(null);

    async function loadItem() {
      try {
        const res = await fetchDocumentById(target.id, target.type);
        if (!isCancelled && res) {
          if (res.data && (res.data.title || res.data.content || res.data.description)) {
            setDirectItem(res as { type: PostDetailType; data: any });
          }
        }
      } catch (err) {
        console.warn('Error fetching item directly:', err);
      } finally {
        if (!isCancelled) {
          setIsDirectLoading(false);
        }
      }
    }

    loadItem();

    return () => {
      isCancelled = true;
    };
  }, [target.id, target.type, target.initialData]);

  // Local interactive states
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [showPhone, setShowPhone] = useState(false);
  const [isRsvpActive, setIsRsvpActive] = useState(false);
  const [rsvpCount, setRsvpCount] = useState<number>(0);
  const [votes, setVotes] = useState<number>(0);
  const [hasVoted, setHasVoted] = useState(false);
  const [blogLikes, setBlogLikes] = useState<number>(0);
  const [hasBlogLiked, setHasBlogLiked] = useState(false);
  const { getLikesCount, isLiked, toggleLike } = useLikes();
  const { incrementShareCount } = useShares();

  // Carousel & Lightbox state
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const [imageFitMode, setImageFitMode] = useState<'contain' | 'cover'>('contain');
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [isShareButtonAnimating, setIsShareButtonAnimating] = useState(false);
  const [isAmpActive, setIsAmpActive] = useState<boolean>(() => {
    return typeof window !== 'undefined' && isAmpRequested();
  });
  const [isAmpModalOpen, setIsAmpModalOpen] = useState(false);
  const [copiedAmpModalUrl, setCopiedAmpModalUrl] = useState(false);
  const [copiedAmpModalHtml, setCopiedAmpModalHtml] = useState(false);

  // Comments state
  const [comments, setComments] = useState<PostComment[]>([]);
  const [newCommentText, setNewCommentText] = useState('');
  const [isSubmittingComment, setIsSubmittingComment] = useState(false);

  // Edit / Delete post modal state
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  // Real-time views counter state and live Firestore subscription
  const [realtimeViews, setRealtimeViews] = useState<number | null>(null);

  const [hasPostsLoaded, setHasPostsLoaded] = useState(false);
  const [hasEventsLoaded, setHasEventsLoaded] = useState(false);
  const [hasAdsLoaded, setHasAdsLoaded] = useState(false);

  useEffect(() => {
    const unsubPosts = subscribeToPosts((posts) => {
      setFirestorePosts(posts);
      setHasPostsLoaded(true);
    });
    const unsubEvents = subscribeToEvents((events) => {
      setFirestoreEvents(events);
      setHasEventsLoaded(true);
    });
    const unsubAds = subscribeToAds((ads) => {
      setFirestoreAds(ads);
      setHasAdsLoaded(true);
    });
    return () => {
      unsubPosts();
      unsubEvents();
      unsubAds();
    };
  }, []);

  // Ensure page and both sidebars scroll to top when opening or switching posts
  useEffect(() => {
    scrollToPageTop();
    scrollToSidebarsTop();
  }, [target.type, target.id]);

  // Resolve base item data
  const rawItemData = useMemo(() => {
    const { type, id, initialData } = target;

    // Helper to format event object
    const formatEventData = (fs: FirestoreEvent | any) => {
      const resolvedDate = resolveEventDisplayDate(fs);
      return {
        id: fs.id,
        type: 'event' as const,
        title: fs.title,
        subtitle: fs.subtitle,
        description: fs.description || fs.content || fs.title,
        location: resolvedDate.location || fs.location || fs.region || 'Slovenija',
        date: resolvedDate.dateInfo.fullDate,
        eventDate: resolvedDate.dateYmd || fs.eventDate,
        eventTime: resolvedDate.eventTime || fs.eventTime,
        eventDates: fs.eventDates,
        eventTimes: fs.eventTimes,
        eventSchedule: fs.eventSchedule,
        ticketUrl: fs.ticketUrl,
        embedCode: fs.embedCode,
        embedOrientation: fs.embedOrientation,
        month: resolvedDate.dateInfo.month,
        day: resolvedDate.dateInfo.day,
        price: fs.price || 'Vstop prost',
        organizer: fs.authorName || fs.organizer || '',
        authorName: fs.authorName || fs.organizer || '',
        authorId: fs.authorId,
        authorAvatar: fs.authorAvatar,
        authorRole: fs.authorRole || 'Organizator',
        status: fs.status,
        tags: fs.tags,
        category: fs.category || 'event',
        categoryName: fs.categoryName || fs.category || 'Dogodek v živo',
        subcategory: fs.subcategory,
        subcategoryName: fs.subcategoryName,
        thirdLevelCategory: fs.thirdLevelCategory,
        image: fs.imageUrl || fs.image || (fs.images && fs.images[0]) || '',
        images: (fs.images && fs.images.length > 0)
          ? fs.images
          : (fs.imageUrls && fs.imageUrls.length > 0)
          ? fs.imageUrls
          : (fs.imageUrl ? [fs.imageUrl] : []),
        attachments: fs.attachments,
        interestedCount: fs.interestedCount || 42,
        likesCount: fs.likesCount || 0,
        likedBy: Array.isArray(fs.likedBy) ? fs.likedBy : undefined,
        viewsCount: fs.viewsCount ?? 0,
        sharesCount: fs.sharesCount ?? 0,
        isExternalEmbed: Boolean(fs.isExternalEmbed || resolvePostExternalUrlCandidate(fs, { includeSocialEmbeds: true, skipRichTextLinks: true })),
        externalUrl: fs.externalUrl || resolvePostExternalUrlCandidate(fs, { includeSocialEmbeds: true, skipRichTextLinks: true }),
        sourceName: fs.sourceName,
        sourceDomain: fs.sourceDomain,
        sourceFavicon: fs.sourceFavicon,
        fetchedAt: fs.fetchedAt,
      };
    };

    // Helper to format deal object
    const formatDealData = (fs: FirestorePost | any) => {
      const storedImgs: string[] = Array.isArray(fs.images) && fs.images.length > 0
        ? fs.images.filter((u: any) => typeof u === 'string' && u.trim())
        : Array.isArray(fs.imageUrls) && fs.imageUrls.length > 0
        ? fs.imageUrls.filter((u: any) => typeof u === 'string' && u.trim())
        : fs.imageUrl
        ? [fs.imageUrl]
        : fs.image
        ? [fs.image]
        : [];
      const detectedExternalUrl = resolvePostExternalUrlCandidate(fs);
      return {
        id: fs.id,
        type: 'deal' as const,
        title: (fs.title || '').replace(/^\[Ugodnost\]\s*/i, '').trim(),
        subtitle: fs.subtitle,
        description: fs.content || fs.description || fs.title,
        discount: fs.discount || fs.price || 'Ugodnost',
        oldPrice: fs.oldPrice,
        newPrice: fs.newPrice,
        startDate: fs.startDate,
        expirationDate: fs.expirationDate,
        partner: fs.authorName || fs.partner || 'Portalko partner',
        authorName: fs.authorName || fs.partner || 'Portalko partner',
        authorId: fs.authorId,
        status: fs.status,
        partnerRole: fs.authorRole || 'Partner',
        partnerAvatar: fs.authorAvatar,
        tags: fs.tags,
        category: fs.category || 'deal',
        categoryName: fs.categoryName || 'Ugodnosti & Popusti',
        subcategory: fs.subcategory,
        subcategoryName: fs.subcategoryName,
        thirdLevelCategory: fs.thirdLevelCategory || (fs as any).make,
        date: fs.expirationDate ? `Velja do ${fs.expirationDate}` : (fs.createdAt ? new Date(fs.createdAt).toLocaleDateString('sl-SI') : 'Danes'),
        image: storedImgs[0] || '',
        images: storedImgs.length > 0 ? storedImgs : undefined,
        attachments: fs.attachments,
        region: fs.location || fs.region || 'Vsa Slovenija',
        votes: fs.likesCount ?? (fs as any).votes ?? 0,
        likesCount: fs.likesCount ?? (fs as any).votes ?? 0,
        likedBy: Array.isArray(fs.likedBy) ? fs.likedBy : undefined,
        viewsCount: fs.viewsCount ?? 0,
        sharesCount: fs.sharesCount ?? 0,
        code: (fs.promoCode && fs.promoCode.trim()) ? fs.promoCode.trim() : (fs.code ? fs.code.trim() : undefined),
        link: fs.dealLink || fs.externalUrl || detectedExternalUrl || fs.link || 'https://www.portalko.net',
        embedCode: fs.embedCode,
        embedOrientation: fs.embedOrientation,
        isExternalEmbed: Boolean(fs.isExternalEmbed || detectedExternalUrl),
        externalUrl: fs.externalUrl || detectedExternalUrl,
        sourceName: fs.sourceName,
        sourceDomain: fs.sourceDomain,
        sourceFavicon: fs.sourceFavicon,
        fetchedAt: fs.fetchedAt,
      };
    };

    // Helper to format ad object
    const formatAdData = (fs: FirestoreAd) => {
      const storedImgs: string[] = Array.isArray((fs as any).images) && (fs as any).images.length > 0
        ? (fs as any).images.filter((u: any) => typeof u === 'string' && u.trim())
        : Array.isArray((fs as any).imageUrls) && (fs as any).imageUrls.length > 0
        ? (fs as any).imageUrls.filter((u: any) => typeof u === 'string' && u.trim())
        : fs.imageUrl
        ? [fs.imageUrl]
        : [];
      const detectedExternalUrl = resolvePostExternalUrlCandidate(fs);
      return {
        id: fs.id,
        type: 'ad' as const,
        title: fs.title,
        subtitle: fs.subtitle,
        description: fs.description,
        price: fs.price,
        location: fs.location,
        date: fs.createdAt ? new Date(fs.createdAt).toLocaleDateString('sl-SI') : 'Danes',
        author: fs.authorName,
        authorName: fs.authorName,
        authorId: fs.authorId,
        status: fs.status,
        tags: fs.tags,
        category: fs.category || 'ad',
        categoryName: fs.categoryName || fs.category || 'Mali oglas',
        subcategory: fs.subcategory,
        subcategoryName: fs.subcategoryName,
        thirdLevelCategory: fs.thirdLevelCategory || (fs as any).make,
        image: storedImgs[0] || '',
        images: storedImgs.length > 0 ? storedImgs : undefined,
        attachments: fs.attachments,
        authorInitials: (fs.authorName || 'O').slice(0, 2).toUpperCase(),
        likesCount: fs.likesCount || 0,
        likedBy: Array.isArray(fs.likedBy) ? fs.likedBy : undefined,
        viewsCount: fs.viewsCount ?? 0,
        sharesCount: fs.sharesCount ?? 0,
        embedCode: fs.embedCode,
        embedOrientation: fs.embedOrientation,
        isExternalEmbed: Boolean(fs.isExternalEmbed || detectedExternalUrl),
        externalUrl: fs.externalUrl || detectedExternalUrl,
        sourceName: fs.sourceName,
        sourceDomain: fs.sourceDomain,
        sourceFavicon: fs.sourceFavicon,
        fetchedAt: fs.fetchedAt,
      };
    };

    // Helper to format blog object
    const formatBlogData = (fs: FirestorePost) => {
      const catLower = (fs.category || '').toLowerCase();
      const catNameLower = (fs.categoryName || '').toLowerCase();
      const isActuallyDeal = catLower === 'deal' || 
                             catLower === 'ugodnosti' || 
                             catLower.startsWith('deal') || 
                             catNameLower.includes('ugodnost') || 
                             catNameLower.includes('akcij') ||
                             catNameLower.includes('popust') ||
                             catNameLower.includes('trgovin') ||
                             catNameLower.includes('tehnik') ||
                             catNameLower.includes('moda') ||
                             catNameLower.includes('wellness') ||
                             catNameLower.includes('storitv') ||
                             fs.type === 'deal' ||
                             fs.id === 'ldy5f0a2hzqtibpfau6g' ||
                             slugify(fs.title) === 'znizane-cene-v-egiptu' ||
                             Boolean(fs.discount) ||
                             Boolean(fs.promoCode) ||
                             Boolean(fs.dealLink) ||
                             Boolean(fs.price && fs.category !== 'ad' && fs.category !== 'event') ||
                             fs.id.startsWith('deal-') ||
                             fs.id.startsWith('hero-bento-') ||
                             target.type === 'deal';

      if (isActuallyDeal) {
        return formatDealData(fs);
      }

      const resolvedCat = resolveBlogCategory({
        id: fs.id,
        category: fs.category,
        categoryName: fs.categoryName,
        title: fs.title,
        description: fs.content,
        tags: fs.tags,
      });
      return {
        id: fs.id,
        type: 'blog' as const,
        title: fs.title,
        subtitle: fs.subtitle,
        description: fs.content,
        content: fs.content,
        author: fs.authorName,
        authorName: fs.authorName,
        authorId: fs.authorId,
        status: fs.status,
        authorRole: fs.authorRole || 'Član skupnosti',
        authorAvatar: fs.authorAvatar,
        embedCode: fs.embedCode,
        embedOrientation: fs.embedOrientation,
        image: fs.imageUrl || (fs as any).image || (fs.images && fs.images[0]),
        images: (fs.images && fs.images.length > 0) ? fs.images : (fs.imageUrls || (fs.imageUrl ? [fs.imageUrl] : undefined)),
        attachments: fs.attachments,
        category: fs.category,
        categoryName: resolvedCat.name,
        categoryId: resolvedCat.id,
        subcategory: fs.subcategory,
        subcategoryName: fs.subcategoryName,
        thirdLevelCategory: fs.thirdLevelCategory || (fs as any).make,
        location: fs.location || 'Slovenija',
        readTime: '4 min branja',
        photoCount: fs.imageUrl ? '1 fotografija' : undefined,
        likesCount: fs.likesCount || 0,
        likedBy: Array.isArray(fs.likedBy) ? fs.likedBy : undefined,
        commentsCount: fs.commentsCount || 0,
        viewsCount: fs.viewsCount ?? 0,
        sharesCount: fs.sharesCount ?? 0,
        tags: (fs.tags && fs.tags.length > 0) ? fs.tags : undefined,
        isExternalEmbed: Boolean(fs.isExternalEmbed || resolvePostExternalUrlCandidate(fs, { includeSocialEmbeds: true, skipRichTextLinks: true })),
        externalUrl: fs.externalUrl || resolvePostExternalUrlCandidate(fs, { includeSocialEmbeds: true, skipRichTextLinks: true }),
        sourceName: fs.sourceName,
        sourceDomain: fs.sourceDomain,
        sourceFavicon: fs.sourceFavicon,
        fetchedAt: fs.fetchedAt,
      };
    };

    const idMatches = (docId?: string, searchId?: string) => {
      if (!docId || !searchId) return false;
      const d = docId.toLowerCase().trim();
      const s = searchId.toLowerCase().trim();
      if (d === s) return true;
      const cleanD = d.replace(/^(event|ad|deal|blog|post)-/, '');
      const cleanS = s.replace(/^(event|ad|deal|blog|post)-/, '');
      return cleanD === cleanS;
    };

    const itemMatches = (item: any, searchId?: string, searchSlug?: string) => {
      if (!item) return false;
      if (!item.title && !item.content && !item.description) return false;
      if (searchId && idMatches(item.id, searchId)) return true;

      const targetSlug = searchSlug || (searchId ? slugify(searchId) : '');
      if (!targetSlug) return false;

      // Check if targetSlug has embedded ID (e.g. title-slug--blog-1 or title-slug-blog-1)
      if (targetSlug.includes('--')) {
        const idPart = targetSlug.split('--')[1];
        if (idMatches(item.id, idPart)) return true;
      }
      if (targetSlug.endsWith(`-${item.id}`)) return true;

      const itemTitleSlug = slugify(item.title || '');
      if (itemTitleSlug) {
        if (itemTitleSlug === targetSlug) return true;
        if (targetSlug.startsWith(itemTitleSlug) || itemTitleSlug.startsWith(targetSlug)) return true;
        if (targetSlug.includes(itemTitleSlug) || itemTitleSlug.includes(targetSlug)) return true;
      }

      // Check title without category or bracket prefixes (e.g. [Ugodnost], [Akcija])
      const cleanItemTitle = (item.title || '').replace(/^\[[^\]]+\]\s*/i, '').trim();
      const cleanItemSlug = slugify(cleanItemTitle);
      if (cleanItemSlug) {
        if (cleanItemSlug === targetSlug) return true;
        if (targetSlug.startsWith(cleanItemSlug) || cleanItemSlug.startsWith(targetSlug)) return true;
        if (targetSlug.includes(cleanItemSlug) || cleanItemSlug.includes(targetSlug)) return true;
      }

      // Fuzzy check: if key slug parts match
      if (item.title && typeof item.title === 'string') {
        const cleanTitle = slugify(item.title);
        const cleanTarget = targetSlug.toLowerCase().trim();
        if (cleanTitle && cleanTarget) {
          if (cleanTitle.includes(cleanTarget) || cleanTarget.includes(cleanTitle)) return true;
        }
      }

      return false;
    };

    const resolveMatchedDoc = () => {
      const pickNewer = (liveDoc: any, directDoc: any) => {
        if (!liveDoc) return directDoc;
        if (!directDoc || directDoc.id !== liveDoc.id) return liveDoc;
        const liveTs = liveDoc.updatedAt ? Date.parse(String(liveDoc.updatedAt)) : 0;
        const directTs = directDoc.updatedAt ? Date.parse(String(directDoc.updatedAt)) : 0;
        if (Number.isFinite(directTs) && directTs > (Number.isFinite(liveTs) ? liveTs : 0)) {
          return directDoc;
        }
        return liveDoc;
      };

      const formatDirect = (d: { type: PostDetailType; data: any }) => {
        if (d.type === 'event') return formatEventData(d.data);
        if (d.type === 'deal') return formatDealData(d.data);
        if (d.type === 'ad') return formatAdData(d.data);
        return formatBlogData(d.data);
      };

      const hasDirect = Boolean(
        directItem &&
          directItem.data &&
          (directItem.data.title || directItem.data.content || directItem.data.description)
      );

      const titleSlug = target.titleSlug;

      if (type === 'deal') {
        // Look in Firestore posts (prefer newer between live snapshot and directItem)
        const fs = firestorePosts.find(p => itemMatches(p, id, titleSlug));
        if (fs) {
          return formatDealData(pickNewer(fs, hasDirect && directItem?.type === 'deal' ? directItem.data : null));
        }

        if (hasDirect && directItem) return formatDirect(directItem);

        // Cross-collection fallback
        const fsEvt = firestoreEvents.find(e => itemMatches(e, id, titleSlug));
        if (fsEvt) return formatDealData(fsEvt as any);

        // Look in Mock Deals
        const allDeals = [...INITIAL_DEALS, ...HERO_BENTO_DEALS];
        const d = allDeals.find(x => itemMatches(x, id, titleSlug));
        if (!d) return null;
        return {
          ...d,
          type: 'deal',
          oldPrice: d.oldPrice,
          newPrice: d.newPrice,
          expirationDate: d.expirationDate,
          category: d.category || 'deal',
          categoryName: d.categoryName || 'Ugodnosti',
          images: d.images || (d.image ? [d.image] : undefined),
        };
      }

      if (type === 'event') {
        // Look in Firestore events (prefer newer between live snapshot and directItem)
        const fs = firestoreEvents.find(e => itemMatches(e, id, titleSlug));
        if (fs) {
          return formatEventData(pickNewer(fs, hasDirect && directItem?.type === 'event' ? directItem.data : null));
        }

        if (hasDirect && directItem) return formatDirect(directItem);

        // Cross-collection fallback: check posts (format as event)
        const fsPost = firestorePosts.find(p => itemMatches(p, id, titleSlug));
        if (fsPost) return formatEventData(fsPost as any);

        // Cross-collection fallback: check ads
        const fsAd = firestoreAds.find(a => itemMatches(a, id, titleSlug));
        if (fsAd) return formatAdData(fsAd);

        // Look in Mock Events
        const e = INITIAL_EVENTS.find(x => itemMatches(x, id, titleSlug));
        if (!e) return null;
        return {
          ...e,
          type: 'event',
          images: e.images || (e.image ? [e.image] : undefined),
        };
      }

      if (type === 'ad') {
        // Look in Firestore ads (prefer newer between live snapshot and directItem)
        const fs = firestoreAds.find(a => itemMatches(a, id, titleSlug));
        if (fs) {
          return formatAdData(pickNewer(fs, hasDirect && directItem?.type === 'ad' ? directItem.data : null));
        }

        if (hasDirect && directItem) return formatDirect(directItem);

        // Cross-collection fallback: check events
        const fsEvt = firestoreEvents.find(e => itemMatches(e, id, titleSlug));
        if (fsEvt) return formatEventData(fsEvt);

        // Cross-collection fallback: check posts
        const fsPost = firestorePosts.find(p => itemMatches(p, id, titleSlug));
        if (fsPost) return formatBlogData(fsPost);

        // Look in Mock Ads
        const a = INITIAL_ADS.find(x => itemMatches(x, id, titleSlug));
        if (!a) return null;
        return {
          ...a,
          type: 'ad',
          images: a.images || (a.image ? [a.image] : undefined),
        };
      }

      if (type === 'blog' || type === 'post') {
        // Look in Firestore posts (prefer newer between live snapshot and directItem)
        const fs = firestorePosts.find(p => itemMatches(p, id, titleSlug));
        if (fs) {
          return formatBlogData(pickNewer(fs, hasDirect && directItem?.type === 'blog' ? directItem.data : null));
        }

        if (hasDirect && directItem) return formatDirect(directItem);

        // Cross-collection fallback: check events
        const fsEvt = firestoreEvents.find(e => itemMatches(e, id, titleSlug));
        if (fsEvt) return formatEventData(fsEvt);

        // Cross-collection fallback: check ads
        const fsAd = firestoreAds.find(a => itemMatches(a, id, titleSlug));
        if (fsAd) return formatAdData(fsAd);

        // Look in Mock Blog Posts
        const baseId = id ? id.replace(/-p\d+$/, '') : '';
        const b = INITIAL_BLOG_POSTS.find(x => itemMatches(x, id, titleSlug) || idMatches(x.id, id) || (baseId && idMatches(x.id, baseId)));
        if (!b) return null;
        const resolvedCat = resolveBlogCategory(b);
        return {
          ...b,
          type: 'blog',
          images: b.images || (b.image ? [b.image] : undefined),
          categoryName: resolvedCat.name,
          categoryId: resolvedCat.id,
        };
      }

      if (hasDirect && directItem) return formatDirect(directItem);
      return null;
    };

    const matchedDoc = resolveMatchedDoc();
    const resolvedTagsFromInitial = parseTags(initialData?.tags);
    const resolvedTagsFromMatched = parseTags((matchedDoc as any)?.tags);
    const mergedTags = resolvedTagsFromMatched.length > 0 ? resolvedTagsFromMatched : resolvedTagsFromInitial;

    const resolvedItem = matchedDoc ? (
      initialData ? {
        ...initialData,
        ...matchedDoc,
        id: matchedDoc.id || initialData.id || target.id,
        description: matchedDoc.description ?? initialData.description,
        content: (matchedDoc as any).content ?? initialData.content,
        tags: mergedTags.length > 0 ? mergedTags : undefined,
        likesCount: (matchedDoc as any).likesCount ?? initialData.likesCount ?? 0,
        votes: (matchedDoc as any).votes ?? initialData.votes ?? (matchedDoc as any).likesCount ?? initialData.likesCount ?? 0,
        image: matchedDoc.image || (matchedDoc as any).imageUrl || (matchedDoc.image === '' ? '' : initialData.image),
        imageUrl: (matchedDoc as any).imageUrl || matchedDoc.image || (matchedDoc.image === '' ? '' : (initialData.imageUrl || initialData.image)),
        images: (matchedDoc.images && matchedDoc.images.length > 0)
          ? matchedDoc.images
          : ((matchedDoc as any).imageUrls && (matchedDoc as any).imageUrls.length > 0)
          ? (matchedDoc as any).imageUrls
          : (matchedDoc.image === '' ? undefined : (matchedDoc.image ? [matchedDoc.image] : (initialData.images && initialData.images.length > 0 ? initialData.images : undefined))),
      } : matchedDoc
    ) : initialData ? {
      ...initialData,
      id: initialData.id || target.id,
      tags: resolvedTagsFromInitial.length > 0 ? resolvedTagsFromInitial : undefined,
      likesCount: initialData.likesCount ?? 0,
      votes: initialData.votes ?? initialData.likesCount ?? 0,
    } : null;

    if (resolvedItem && (resolvedItem.type === 'event' || target.type === 'event')) {
      const resolvedDate = resolveEventDisplayDate(resolvedItem);
      return {
        ...resolvedItem,
        date: resolvedDate.dateInfo.fullDate || resolvedItem.date,
        eventDate: resolvedDate.dateYmd || resolvedItem.eventDate,
        eventTime: resolvedDate.eventTime || resolvedItem.eventTime,
        location: resolvedItem.location || resolvedDate.location,
        month: resolvedDate.dateInfo.month || resolvedItem.month,
        day: resolvedDate.dateInfo.day || resolvedItem.day,
      };
    }

    return resolvedItem;
  }, [target, firestorePosts, firestoreEvents, firestoreAds, directItem]);

  const candidateExternalUrl = useMemo(() => {
    if (!rawItemData) return undefined;
    const rawType = (rawItemData as any).type || target.type;
    const skipRichTextLinks = rawType === 'blog' || rawType === 'post' || rawType === 'event';
    return resolvePostExternalUrlCandidate(rawItemData, { includeSocialEmbeds: true, skipRichTextLinks });
  }, [rawItemData, target.type]);

  const hasStoredRealImage = useMemo(() => {
    if (!rawItemData) return false;
    const portalFallback = getActiveFallbackImage(true, target.type as any);
    const imgs: string[] = [];
    if (Array.isArray((rawItemData as any).images)) imgs.push(...(rawItemData as any).images);
    if (Array.isArray((rawItemData as any).imageUrls)) imgs.push(...(rawItemData as any).imageUrls);
    if (typeof (rawItemData as any).image === 'string') imgs.push((rawItemData as any).image);
    if (typeof (rawItemData as any).imageUrl === 'string') imgs.push((rawItemData as any).imageUrl);
    return filterRealStoredImages(imgs, portalFallback).length > 0;
  }, [rawItemData, target.type]);

  const effectiveItemType = (rawItemData as any)?.type || target.type;
  const skipExternalMetaFetch =
    !candidateExternalUrl ||
    (hasStoredRealImage &&
      (effectiveItemType !== 'ad' && effectiveItemType !== 'deal'
        ? true
        : Boolean((rawItemData as any)?.sourceDomain)));

  const { data: resolvedExternalMeta, isLoading: isExternalMetaLoading } =
    useResolvedExternalEmbedState(candidateExternalUrl, skipExternalMetaFetch);

  const itemData = useMemo(() => {
    if (!rawItemData) return null;
    if (!candidateExternalUrl && !resolvedExternalMeta) return rawItemData;

    const rawAny = rawItemData as any;
    const rawDescPlain = String(rawAny.description || rawAny.content || '')
      .replace(/<[^>]*>/g, '')
      .replace(/&nbsp;/gi, ' ')
      .trim();

    const directVideoThumb = !hasStoredRealImage
      ? getDirectVideoThumbnailUrl(candidateExternalUrl || rawAny.embedCode)
      : undefined;

    const fetchedImages = resolvedExternalMeta?.images?.length
      ? resolvedExternalMeta.images
      : resolvedExternalMeta?.imageUrl
      ? [resolvedExternalMeta.imageUrl]
      : directVideoThumb
      ? [directVideoThumb]
      : [];

    const portalFallback = getActiveFallbackImage(true, target.type as any);
    const realRawImage = filterRealStoredImages([rawAny.image, rawAny.imageUrl], portalFallback)[0];
    const realRawImages = Array.isArray(rawAny.images)
      ? filterRealStoredImages(rawAny.images, portalFallback)
      : undefined;

    const nextImage = hasStoredRealImage
      ? realRawImage || rawAny.image || rawAny.imageUrl
      : fetchedImages[0] || '';

    const nextImages = hasStoredRealImage
      ? realRawImages
      : fetchedImages.length > 0
      ? fetchedImages
      : undefined;

    const nextPrice =
      (!rawAny.price || rawAny.price === 'Po dogovoru') && resolvedExternalMeta?.price
        ? resolvedExternalMeta.price
        : rawAny.price;

    const nextDescription =
      !rawDescPlain && resolvedExternalMeta?.description
        ? `<p>${resolvedExternalMeta.description.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`
        : rawAny.description;

    return {
      ...rawAny,
      image: nextImage,
      imageUrl: nextImage || undefined,
      images: nextImages,
      price: nextPrice,
      description: nextDescription,
      isExternalEmbed: Boolean(rawAny.isExternalEmbed || candidateExternalUrl),
      externalUrl: rawAny.externalUrl || candidateExternalUrl || resolvedExternalMeta?.url,
      sourceName: rawAny.sourceName || resolvedExternalMeta?.siteName,
      sourceDomain: rawAny.sourceDomain || resolvedExternalMeta?.domain,
      sourceFavicon: rawAny.sourceFavicon || resolvedExternalMeta?.faviconUrl,
      fetchedAt: rawAny.fetchedAt || resolvedExternalMeta?.fetchedAt,
    };
  }, [rawItemData, resolvedExternalMeta, candidateExternalUrl, hasStoredRealImage, target.type]);

  useEffect(() => {
    if (!itemData || !itemData.id || !itemData.title) return;
    const realId = itemData.id;
    const realType = itemData.type || target.type;

    let isSubscribed = true;
    setRealtimeViews(null);

    const sessionKey = `viewed_${realType}_${realId}`;
    const alreadyViewed = sessionStorage.getItem(sessionKey);

    if (!alreadyViewed) {
      sessionStorage.setItem(sessionKey, '1');
      recordItemViewInFirestore(realType, realId).then((newCount) => {
        if (isSubscribed && typeof newCount === 'number') {
          setRealtimeViews(newCount);
        }
      }).catch(() => {});
    }

    const unsub = subscribeToItemViews(realType, realId, (count) => {
      if (isSubscribed) {
        setRealtimeViews(count);
      }
    });

    return () => {
      isSubscribed = false;
      unsub();
    };
  }, [itemData?.id, itemData?.type, itemData?.title, target.type]);

  // Calculate resolved post images list for carousel/gallery
  const postImages = useMemo(() => {
    if (!itemData) return [];
    const list: string[] = [];

    const addItems = (val: any) => {
      if (!val) return;
      if (Array.isArray(val)) {
        for (const v of val) {
          if (typeof v === 'string' && v.trim().length > 0) list.push(v.trim());
        }
      } else if (typeof val === 'string' && val.trim().length > 0) {
        const trimmed = val.trim();
        // Base64 data URLs contain commas in their header (data:image/jpeg;base64,...) and must NOT be split!
        if (trimmed.startsWith('data:image/')) {
          list.push(trimmed);
        } else if (trimmed.includes(',') || trimmed.includes('\n')) {
          const parts = trimmed.split(/[\n,]/).map((p) => p.trim()).filter(Boolean);
          list.push(...parts);
        } else {
          list.push(trimmed);
        }
      }
    };

    addItems(itemData.images);
    addItems(itemData.imageUrls);
    addItems(itemData.gallery);
    addItems(itemData.image);
    addItems(itemData.imageUrl);

    const portalFallback = getActiveFallbackImage(true, target.type as any);
    const unique: string[] = [];
    for (const url of list) {
      if (!isDummyOrFallbackImageUrl(url, portalFallback) && !unique.includes(url)) {
        unique.push(url);
      }
    }
    if (unique.length === 0 && !candidateExternalUrl && portalFallback) {
      unique.push(portalFallback);
    }
    return unique;
  }, [itemData, target.type, candidateExternalUrl]);

  // Reset active image on post change
  useEffect(() => {
    setActiveImageIndex(0);
    setIsLightboxOpen(false);
  }, [target.id, target.type]);

  // Carousel navigation handlers
  const handleNextImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (postImages.length <= 1) return;
    setActiveImageIndex((prev) => (prev + 1) % postImages.length);
  };

  const handlePrevImage = (e?: React.MouseEvent) => {
    e?.stopPropagation();
    if (postImages.length <= 1) return;
    setActiveImageIndex((prev) => (prev - 1 + postImages.length) % postImages.length);
  };

  const handleSelectImage = (idx: number, e?: React.MouseEvent) => {
    e?.stopPropagation();
    setActiveImageIndex(idx);
  };

  // Keyboard navigation for Lightbox
  useEffect(() => {
    if (!isLightboxOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLightboxOpen(false);
      } else if (e.key === 'ArrowRight') {
        setActiveImageIndex((prev) => (prev + 1) % postImages.length);
      } else if (e.key === 'ArrowLeft') {
        setActiveImageIndex((prev) => (prev - 1 + postImages.length) % postImages.length);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isLightboxOpen, postImages.length]);

  // Reset interactive post state only when switching to a different post target
  useEffect(() => {
    if (!rawItemData) return;
    setVotes(rawItemData.votes || rawItemData.votesCount || 24);
    setHasVoted(false);
    setShowPhone(false);

    const initialRsvp = typeof rawItemData.interestedCount === 'number'
      ? rawItemData.interestedCount
      : parseInt(String(rawItemData.interestedCount)) || 35;
    setRsvpCount(initialRsvp);
    setIsRsvpActive(false);

    const initialBlogLikes = typeof rawItemData.likesCount === 'number'
      ? rawItemData.likesCount
      : parseInt(String(rawItemData.likesCount)) || 0;
    setBlogLikes(initialBlogLikes);
    setHasBlogLiked(false);

    // Load persisted real user comments for this post if any
    try {
      const storageKey = `portalko_comments_${target.type}_${target.id}`;
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        const filtered = Array.isArray(parsed)
          ? parsed.filter((c: any) => c && c.id !== 'c1' && c.id !== 'c2' && c.author !== 'Matej B.' && c.author !== 'Ana Novak')
          : [];
        setComments(filtered);
      } else {
        setComments([]);
      }
    } catch {
      setComments([]);
    }
  }, [rawItemData?.id, target.id, target.type]);

  // Dynamically compute OpenGraph, Twitter Card, and Schema.org metadata for this post
  const postOgMetadata = useMemo(() => {
    if (!itemData) return null;

    const origin = typeof window !== 'undefined' ? window.location.origin : 'https://portalko.net';
    const resolvedType = (itemData.type || target.type || 'blog') as PostDetailType;
    const ogColName: OgCollectionName =
      resolvedType === 'ad' ? 'ads' : resolvedType === 'event' ? 'events' : 'posts';

    const typeLabel =
      resolvedType === 'ad'
        ? 'Mali oglas'
        : resolvedType === 'event'
        ? 'Dogodek'
        : resolvedType === 'deal'
        ? 'Ugodnost'
        : 'Blog & Zgodba';

    const postAuthorName =
      cleanServerHtmlText(
        itemData.author || itemData.authorName || itemData.partner || itemData.organizer || '',
        80
      ) || 'Avtor';

    const cleanPath = buildPostUrl({
      type: resolvedType,
      id: itemData.id || target.id,
      title: itemData.title,
      category: itemData.category,
      categoryName: itemData.categoryName,
      subcategory: itemData.subcategory,
      subcategoryName: itemData.subcategoryName,
    });

    const currentPathname = typeof window !== 'undefined' ? window.location.pathname : '/';
    const isAlreadyValid = isCurrentPathValidForPost(currentPathname, itemData, resolvedType);
    const effectivePath = cleanPath;
    const fullUrl = `${origin}${cleanPath}`;

    const rawItemTitle = cleanServerHtmlText(itemData.title || 'Objava', 120) || 'Objava';
    const catLabel = cleanServerHtmlText(itemData.categoryName || typeLabel, 40);
    const ogTitle = itemData.seoTitle?.trim()
      ? cleanServerHtmlText(itemData.seoTitle, 120)
      : catLabel && !rawItemTitle.toLowerCase().includes(catLabel.toLowerCase())
      ? `${rawItemTitle} – ${catLabel} | Portalko`
      : `${rawItemTitle} | Portalko`;

    const highlightParts: string[] = [];
    if (itemData.price) highlightParts.push(`Cena: ${itemData.price}`);
    if (itemData.discount) highlightParts.push(`Popust: ${itemData.discount}`);
    if (itemData.location || itemData.region || itemData.city) {
      highlightParts.push(String(itemData.location || itemData.region || itemData.city));
    }

    const explicitMetaDesc = itemData.metaDescription || itemData.seoMetaDescription;
    let ogDescription = cleanServerHtmlText(
      explicitMetaDesc ||
        itemData.subtitle ||
        itemData.description ||
        itemData.content ||
        itemData.richContent ||
        resolvedExternalMeta?.description ||
        '',
      180
    );

    if (!explicitMetaDesc && highlightParts.length > 0) {
      const prefix = highlightParts.join(' • ');
      if (!ogDescription || ogDescription.length < 90) {
        ogDescription = ogDescription
          ? cleanServerHtmlText(`${prefix} — ${ogDescription}`, 185)
          : prefix;
      }
    }

    if (ogDescription.length < 90) {
      if (resolvedType === 'event') {
        ogDescription = `${ogDescription ? `${ogDescription}. ` : ''}Oglejte si podrobnosti dogodka ${rawItemTitle}, datum (${itemData.eventDate || itemData.date || 'kmalu'}), lokacijo (${itemData.location || 'Slovenija'}) in vstopnice na portalu Portalko.`;
      } else if (resolvedType === 'deal') {
        ogDescription = `${ogDescription ? `${ogDescription}. ` : ''}Preverite ugodnost in popust za ${rawItemTitle}${itemData.partner ? ` v trgovini ${itemData.partner}` : ''}. Oglejte si pogoje in prihranite na portalu Portalko.`;
      } else if (resolvedType === 'ad') {
        ogDescription = `${ogDescription ? `${ogDescription}. ` : ''}Preverite mali oglas ${rawItemTitle}, ceno (${itemData.price || 'po dogovoru'}), fotografije in kontakt prodajalca (${itemData.location || 'Slovenija'}) na Portalko.`;
      } else {
        ogDescription = `${ogDescription ? `${ogDescription}. ` : ''}Preberite blog članek ${rawItemTitle}, izkušnje in praktične nasvete slovenske spletne skupnosti na portalu Portalko.`;
      }
    }

    if (ogDescription.length > 180) {
      ogDescription = cleanServerHtmlText(ogDescription, 180);
    }

    // Resolve best OpenGraph featured image (never falls back to site logo unless all real sources fail)
    const docIdStr = String(itemData.id || target.id || '');
    const candidateData = {
      ...itemData,
      image: itemData.image || postImages[0],
      images: postImages.length > 0 ? postImages : itemData.images,
    };

    let resolvedImage = resolveBestOgImageUrl(ogColName, docIdStr, candidateData, origin);
    if (!resolvedImage && (resolvedExternalMeta?.imageUrl || resolvedExternalMeta?.images?.[0])) {
      const extCand = resolvedExternalMeta.imageUrl || resolvedExternalMeta.images?.[0] || '';
      resolvedImage = normalizeHttpOrOriginImageUrl(extCand, origin);
    }
    if (!resolvedImage) {
      const videoThumb = getDirectVideoThumbnailUrl(
        candidateExternalUrl || itemData.embedCode || itemData.videoUrl
      );
      if (videoThumb) {
        resolvedImage = normalizeHttpOrOriginImageUrl(videoThumb, origin);
      }
    }
    if (!resolvedImage) {
      const portalFallback = getActiveFallbackImage(true, resolvedType as any);
      if (portalFallback && !isDummyOrFallbackImageUrl(portalFallback)) {
        resolvedImage = normalizeHttpOrOriginImageUrl(portalFallback, origin);
      }
    }

    const finalOgImage = resolvedImage || `${origin}/favicon.png`;
    const isFeaturedImage = Boolean(resolvedImage) && !finalOgImage.toLowerCase().endsWith('/favicon.png');
    const inferredMime =
      guessImageMimeTypeFromUrl(finalOgImage) ||
      (finalOgImage.includes('/api/og-image/') ? 'image/jpeg' : isFeaturedImage ? undefined : 'image/png');

    const publishedIso = resolveFirstIso8601(
      itemData.publishedAt,
      itemData.createdAt,
      itemData.timestamp,
      itemData.date,
      itemData.updatedAt
    );
    const modifiedIso =
      resolveFirstIso8601(itemData.updatedAt, itemData.modifiedAt, itemData.editedAt) ||
      publishedIso;

    const hasSecondaryEntity =
      resolvedType === 'event' || resolvedType === 'deal' || resolvedType === 'ad';

    const newsArticleNode = buildNewsArticleJsonLd({
      url: fullUrl,
      headline: rawItemTitle,
      description: ogDescription,
      image: finalOgImage,
      authorName: postAuthorName !== 'Avtor' ? postAuthorName : 'Uredništvo Portalko.net',
      datePublished: publishedIso,
      dateModified: modifiedIso,
      origin,
      section: catLabel || undefined,
      keywords: Array.isArray(itemData.tags) ? itemData.tags : undefined,
      idSuffix: hasSecondaryEntity ? '#newsarticle' : '',
    });

    let secondaryEntityNode: Record<string, any> | undefined;
    if (resolvedType === 'event') {
      secondaryEntityNode = {
        '@type': 'Event',
        '@id': `${fullUrl}#event`,
        url: fullUrl,
        name: rawItemTitle,
        description: ogDescription,
        image: [finalOgImage],
        startDate: itemData.eventDate || itemData.date,
        eventStatus: 'https://schema.org/EventScheduled',
        eventAttendanceMode: 'https://schema.org/OfflineEventAttendanceMode',
        location: {
          '@type': 'Place',
          name: itemData.location || 'Slovenija',
          address: {
            '@type': 'PostalAddress',
            addressCountry: 'SI',
            addressLocality: itemData.location || 'Slovenija',
          },
        },
        offers: {
          '@type': 'Offer',
          price: itemData.price ? String(itemData.price).replace(/[^0-9.,]/g, '') || '0' : '0',
          priceCurrency: 'EUR',
          availability: 'https://schema.org/InStock',
        },
        organizer: {
          '@type': 'Organization',
          name: itemData.organizer || postAuthorName || 'Portalko Dogodki',
        },
      };
    } else if (resolvedType === 'deal') {
      secondaryEntityNode = {
        '@type': 'Offer',
        '@id': `${fullUrl}#offer`,
        url: fullUrl,
        name: rawItemTitle,
        description: ogDescription,
        image: finalOgImage,
        price: itemData.price ? String(itemData.price).replace(/[^0-9.,]/g, '') || '0' : '0',
        priceCurrency: 'EUR',
        availability: 'https://schema.org/InStock',
        seller: {
          '@type': 'Organization',
          name: itemData.partner || 'Portalko Partner',
        },
      };
    } else if (resolvedType === 'ad') {
      secondaryEntityNode = {
        '@type': 'Product',
        '@id': `${fullUrl}#product`,
        url: fullUrl,
        name: rawItemTitle,
        description: ogDescription,
        image: [finalOgImage],
        offers: {
          '@type': 'Offer',
          price: itemData.price ? String(itemData.price).replace(/[^0-9.,]/g, '') || '0' : '0',
          priceCurrency: 'EUR',
          itemCondition: 'https://schema.org/UsedCondition',
          availability: 'https://schema.org/InStock',
        },
      };
    }

    const jsonLd = composePostJsonLd(newsArticleNode, secondaryEntityNode);

    const isArticleForAmp = resolvedType === 'news' || resolvedType === 'blog' || resolvedType === 'post';
    const ampHtmlUrl =
      isArticleForAmp && !isAmpActive
        ? `${fullUrl}${fullUrl.includes('?') ? '&' : '?'}amp=1`
        : undefined;

    return {
      resolvedType,
      isAlreadyValid,
      cleanPath,
      effectivePath,
      fullUrl,
      ogTitle,
      rawItemTitle,
      ogDescription,
      image: finalOgImage,
      imageAlt: rawItemTitle,
      imageWidth: isFeaturedImage ? 1200 : undefined,
      imageHeight: isFeaturedImage ? 630 : undefined,
      imageType: inferredMime,
      author: postAuthorName !== 'Avtor' ? postAuthorName : undefined,
      publishedTime: publishedIso,
      modifiedTime: modifiedIso,
      section: catLabel || undefined,
      ampHtmlUrl,
      jsonLd,
    };
  }, [itemData, postImages, resolvedExternalMeta, candidateExternalUrl, target.id, target.type, isAmpActive]);

  // Apply dynamic OpenGraph tags, canonical URL, and JSON-LD to document head
  useEffect(() => {
    if (!itemData || !postOgMetadata) return;

    if (
      (!postOgMetadata.isAlreadyValid && window.location.pathname !== postOgMetadata.cleanPath) ||
      window.location.hash
    ) {
      window.history.replaceState(
        { type: postOgMetadata.resolvedType, id: itemData.id || target.id },
        '',
        postOgMetadata.cleanPath
      );
    }

    onTitleLoaded?.(itemData.title, {
      categoryName: itemData.categoryName || itemData.category,
      subcategoryName: itemData.subcategoryName || itemData.subcategory,
      cleanUrl: postOgMetadata.effectivePath,
    });

    updatePageSeo({
      title: postOgMetadata.ogTitle,
      description: postOgMetadata.ogDescription,
      image: postOgMetadata.image,
      imageAlt: postOgMetadata.imageAlt,
      imageWidth: postOgMetadata.imageWidth,
      imageHeight: postOgMetadata.imageHeight,
      imageType: postOgMetadata.imageType,
      ogType: 'article',
      author: postOgMetadata.author,
      publishedTime: postOgMetadata.publishedTime,
      modifiedTime: postOgMetadata.modifiedTime,
      section: postOgMetadata.section,
      location: itemData.location || itemData.region,
      url: postOgMetadata.fullUrl,
      canonicalUrl: postOgMetadata.fullUrl,
      ampHtmlUrl: postOgMetadata.ampHtmlUrl,
      type:
        postOgMetadata.resolvedType === 'event'
          ? 'event'
          : postOgMetadata.resolvedType === 'deal' || postOgMetadata.resolvedType === 'ad'
          ? 'product'
          : 'article',
      jsonLd: postOgMetadata.jsonLd,
    });
  }, [itemData, postOgMetadata, target.id]);

  // Real-time comments subscription from Firestore (with local fallback)
  useEffect(() => {
    const effectivePostId = itemData?.id || target.id;
    if (!effectivePostId) return;

    let isSubscribed = true;
    const unsub = subscribeToPostComments(effectivePostId, (fsComments) => {
      if (!isSubscribed) return;
      if (fsComments && fsComments.length > 0) {
        const mapped: PostComment[] = fsComments.map((c) => ({
          id: c.id,
          author: c.authorName || 'Gost Portalko',
          authorAvatar: c.authorAvatar || '',
          authorRole: c.authorRole || 'Gost',
          date: c.createdAt 
            ? new Date(c.createdAt).toLocaleDateString('sl-SI', { 
                day: 'numeric', 
                month: 'short', 
                hour: '2-digit', 
                minute: '2-digit' 
              })
            : 'ravnokar',
          content: c.content,
        }));
        setComments(mapped);
        try {
          const storageKey = `portalko_comments_${target.type}_${target.id}`;
          localStorage.setItem(storageKey, JSON.stringify(mapped));
        } catch {
          // ignore
        }
      }
    });

    return () => {
      isSubscribed = false;
      unsub();
    };
  }, [itemData?.id, target.id, target.type]);

  // Handle post upvote
  const handleVote = () => {
    if (!hasVoted) {
      setVotes(v => v + 1);
      setHasVoted(true);
    }
  };

  // Handle RSVP
  const handleRsvp = () => {
    const nextState = !isRsvpActive;
    setIsRsvpActive(nextState);
    setRsvpCount(c => nextState ? c + 1 : c - 1);
  };

  // Handle blog like
  const handleLikeBlog = () => {
    if (!hasBlogLiked) {
      setBlogLikes(l => l + 1);
      setHasBlogLiked(true);
    }
  };

  // Handle copy code
  const handleCopyCode = (code: string) => {
    navigator.clipboard.writeText(code);
    setCopiedCode(true);
    setTimeout(() => setCopiedCode(false), 2200);
  };

  // Handle copy permalink
  const handleCopyLink = () => {
    const url = window.location.href;
    navigator.clipboard.writeText(url);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2200);
  };

  // Handle new comment submission
  const handleSubmitComment = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCommentText.trim()) return;

    setIsSubmittingComment(true);

    const authorName = currentUser?.name || 'Gost Portalko';
    const authorAvatar = (currentUser?.avatar && !isDummyAvatar(currentUser.avatar)) ? currentUser.avatar : '';
    const authorRole = currentUser?.role === 'superadmin' ? 'Superadmin' :
                       currentUser?.role === 'admin' ? 'Administrator' :
                       currentUser?.role === 'verified' ? 'Preverjen uporabnik' :
                       currentUser?.role === 'registered' ? 'Registriran uporabnik' : 'Gost';
    const trimmedContent = newCommentText.trim();
    const effectiveTargetId = itemData?.id || target.id;

    const newComment: PostComment = {
      id: `comment-${Date.now()}`,
      author: authorName,
      authorAvatar,
      authorRole,
      date: 'ravnokar',
      content: trimmedContent,
    };

    setComments(prev => {
      const updated = [...prev, newComment];
      try {
        const storageKey = `portalko_comments_${target.type}_${target.id}`;
        localStorage.setItem(storageKey, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });

    setNewCommentText('');
    setIsSubmittingComment(false);

    // Persist to Firestore in background
    try {
      await addCommentToFirestore({
        targetId: effectiveTargetId,
        targetType: target.type,
        authorId: currentUser?.id,
        authorName,
        authorAvatar,
        authorRole,
        content: trimmedContent,
      });
      addNotification({
        title: 'Komentar objavljen',
        description: 'Vaš komentar je bil uspešno oddan v razpravo.',
        type: 'comment',
        target: {
          type: target.type,
          id: effectiveTargetId,
        },
      });

      // Send real-time browser push notification to the author of the post
      const targetAuthorId = itemData?.authorId || (target as any).authorId;
      if (targetAuthorId && (!currentUser?.id || currentUser.id !== targetAuthorId)) {
        sendTargetAuthorNotification({
          targetAuthorId,
          senderId: currentUser?.id,
          senderName: authorName,
          senderAvatar: authorAvatar,
          type: 'comment',
          postTitle: itemData?.title || (target as any).title || '',
          targetId: effectiveTargetId,
          targetType: target.type as any,
          commentSnippet: trimmedContent.slice(0, 100),
        }).catch((e) => console.warn('[FCM comment notify error]:', e));
      }
    } catch (err) {
      console.warn('Firestore comment sync notice:', err);
    }
  };

  // Handle comment deletion (for author or admin/superadmin)
  const handleDeleteComment = async (commentId: string) => {
    const effectiveTargetId = itemData?.id || target.id;
    setComments(prev => {
      const updated = prev.filter(c => c.id !== commentId);
      try {
        const storageKey = `portalko_comments_${target.type}_${target.id}`;
        localStorage.setItem(storageKey, JSON.stringify(updated));
      } catch {
        // ignore
      }
      return updated;
    });

    try {
      await deleteCommentFromFirestore(commentId, effectiveTargetId, target.type);
    } catch (err) {
      console.warn('Firestore comment delete notice:', err);
    }
  };

  // Handle comment up-voting / down-voting to highlight most helpful contributions
  const handleVoteComment = (commentId: string, voteType: 'up' | 'down') => {
    setComments(prev => prev.map(c => {
      if (c.id !== commentId) return c;
      const currentVote = c.userVote || null;
      const nextVote = currentVote === voteType ? null : voteType;
      let up = c.upvotes || 0;
      let down = c.downvotes || 0;

      if (currentVote === 'up') up = Math.max(0, up - 1);
      if (currentVote === 'down') down = Math.max(0, down - 1);

      if (nextVote === 'up') up++;
      if (nextVote === 'down') down++;

      return {
        ...c,
        upvotes: up,
        downvotes: down,
        score: up - down,
        userVote: nextVote,
      };
    }));
  };

  // Determine 3-4 related articles from the same category as the currently viewed blog post
  const relatedArticles = useMemo(() => {
    if (target.type !== 'blog' && target.type !== 'post') return [];
    if (!itemData) return [];

    const currentId = itemData.id;
    const currentBaseId = currentId.replace(/-p\d+$/, '');
    const currentCat = resolveBlogCategory(itemData);
    const currentTags = (itemData.tags || []).map((t: string) => String(t).toLowerCase());

    interface CandidateArticle {
      id: string;
      title: string;
      description?: string;
      author?: string;
      authorAvatar?: string;
      image?: string;
      externalUrl?: string;
      sourceDomain?: string;
      sourceName?: string;
      sourceFavicon?: string;
      embedCode?: string;
      readTime?: string;
      date?: string;
      categoryName: string;
      categoryId: string;
      score: number;
    }

    const candidates: CandidateArticle[] = [];

    // 1. From Firestore posts
    firestorePosts
      .filter(p => p.category !== 'deal' && p.status !== 'osnutek' && p.status !== 'archived' && p.status !== 'rejected')
      .forEach(p => {
        if (p.id === currentId || p.id === target.id) return;
        const cat = resolveBlogCategory({
          id: p.id,
          category: p.category,
          categoryName: p.categoryName,
          title: p.title,
          description: p.content
        });
        let score = 0;
        if (cat.id === currentCat.id || cat.name.toLowerCase() === currentCat.name.toLowerCase()) {
          score += 30;
        }
        if (p.category === itemData.category) {
          score += 15;
        }
        candidates.push({
          id: p.id,
          title: getPlainTextSnippet(p.title) || p.title,
          description: getPlainTextSnippet(p.content),
          author: p.authorName,
          authorAvatar: p.authorAvatar,
          image: filterRealStoredImages([p.imageUrl, ...(p.images || [])], getActiveFallbackImage(true, 'blog'))[0] || getActiveFallbackImage(true, 'blog') || '',
          externalUrl: resolvePostExternalUrlCandidate(p, { includeSocialEmbeds: true, skipRichTextLinks: true }),
          sourceDomain: (p as any).sourceDomain,
          sourceName: (p as any).sourceName,
          readTime: '4 min branja',
          date: p.createdAt ? new Date(p.createdAt).toLocaleDateString('sl-SI') : 'Nedavno',
          categoryName: cat.name,
          categoryId: cat.id,
          score
        });
      });

    // 2. From Mock Blog Posts
    INITIAL_BLOG_POSTS.forEach(b => {
      if (b.id === currentId || b.id === currentBaseId || b.id === target.id) return;
      if (candidates.some(c => c.id === b.id)) return;

      const cat = resolveBlogCategory(b);
      let score = 0;
      if (cat.id === currentCat.id || cat.name.toLowerCase() === currentCat.name.toLowerCase()) {
        score += 30;
      }
      if (b.tags && currentTags.length > 0) {
        const sharedTags = b.tags.filter(t => currentTags.includes(String(t).toLowerCase()));
        score += sharedTags.length * 5;
      }

      candidates.push({
        id: b.id,
        title: getPlainTextSnippet(b.title) || b.title,
        description: getPlainTextSnippet(b.description),
        author: b.author,
        authorAvatar: b.authorAvatar,
        image: b.image,
        readTime: b.readTime || '5 min branja',
        date: b.date,
        categoryName: cat.name,
        categoryId: cat.id,
        score
      });
    });

    // Strictly prioritize posts from the exact same category
    const sameCategoryCandidates = candidates.filter(
      c => c.categoryId === currentCat.id || c.categoryName.toLowerCase() === currentCat.name.toLowerCase()
    );

    sameCategoryCandidates.sort((a, b) => b.score - a.score);

    if (sameCategoryCandidates.length >= 3) {
      return sameCategoryCandidates.slice(0, 3);
    }

    // If fewer than 3 exact matches, take all of them and backfill with top scored remaining candidates
    const selected = [...sameCategoryCandidates];
    const remaining = candidates
      .filter(c => !selected.some(s => s.id === c.id))
      .sort((a, b) => b.score - a.score);

    for (const item of remaining) {
      if (selected.length >= 3) break;
      selected.push(item);
    }

    return selected.slice(0, 3);
  }, [target.type, target.id, itemData, firestorePosts]);

  // Related 3-4 ads from same category
  const relatedAds = useMemo(() => {
    if (target.type !== 'ad' || !itemData) return [];
    const seenIds = new Set<string>();
    const allAds: any[] = [];

    firestoreAds.forEach(a => {
      if (a.id && !seenIds.has(a.id) && a.status !== 'rejected') {
        seenIds.add(a.id);
        allAds.push({
          id: a.id,
          title: getPlainTextSnippet(a.title) || a.title,
          price: a.price,
          location: a.location,
          image: filterRealStoredImages([a.imageUrl, ...((a as any).images || []), ...(a.imageUrls || [])], getActiveFallbackImage(true, 'ad'))[0] || getActiveFallbackImage(true, 'ad') || '',
          externalUrl: resolvePostExternalUrlCandidate(a),
          sourceDomain: a.sourceDomain,
          sourceName: a.sourceName,
          category: a.category || 'splosno',
          categoryName: a.categoryName || a.category || 'Mali oglas'
        });
      }
    });

    INITIAL_ADS.forEach(a => {
      if (a.id && !seenIds.has(a.id)) {
        seenIds.add(a.id);
        allAds.push(a);
      }
    });

    const currentId = itemData.id;
    const currentCat = (itemData.category || itemData.categoryName || '').toLowerCase();
    const currentSubcat = (itemData.subcategory || itemData.subcategoryName || '').toLowerCase();

    const filtered = allAds.filter(a => a.id !== currentId);
    const sameCat = filtered.filter(a => {
      const aCat = (a.category || a.categoryName || '').toLowerCase();
      const aSub = (a.subcategory || a.subcategoryName || '').toLowerCase();
      return (currentSubcat && (aSub === currentSubcat || aCat.includes(currentSubcat))) ||
             (currentCat && (aCat === currentCat || aCat.includes(currentCat)));
    });

    if (sameCat.length >= 3) return sameCat.slice(0, 3);
    const others = filtered.filter(a => !sameCat.some(s => s.id === a.id));
    return [...sameCat, ...others].slice(0, 3);
  }, [target.type, itemData, firestoreAds]);

  // Related 3-4 events from same category
  const relatedEvents = useMemo(() => {
    if (target.type !== 'event' || !itemData) return [];
    const seenIds = new Set<string>();
    const allEvents: any[] = [];

    firestoreEvents.forEach(e => {
      if (e.id && !seenIds.has(e.id) && e.status !== 'rejected') {
        seenIds.add(e.id);
        const resolvedDate = resolveEventDisplayDate(e);
        allEvents.push({
          id: e.id,
          title: getPlainTextSnippet(e.title) || e.title,
          location: resolvedDate.location || e.location || 'Slovenija',
          city: resolvedDate.location || e.location || 'Slovenija',
          month: resolvedDate.dateInfo.month,
          day: resolvedDate.dateInfo.day,
          time: resolvedDate.eventTime || e.eventTime || '19:00',
          image: filterRealStoredImages([e.imageUrl, ...((e as any).images || []), ...(e.imageUrls || [])], getActiveFallbackImage(true, 'event'))[0] || getActiveFallbackImage(true, 'event') || '',
          externalUrl: resolvePostExternalUrlCandidate(e, { includeSocialEmbeds: true, skipRichTextLinks: true }),
          category: e.category || 'dogodki',
          categoryName: e.categoryName || e.category || 'Dogodek'
        });
      }
    });

    INITIAL_EVENTS.forEach(e => {
      if (e.id && !seenIds.has(e.id)) {
        seenIds.add(e.id);
        allEvents.push(e);
      }
    });

    const currentId = itemData.id;
    const currentCat = (itemData.category || itemData.categoryName || '').toLowerCase();
    const currentSubcat = (itemData.subcategory || itemData.subcategoryName || '').toLowerCase();

    const filtered = allEvents.filter(e => e.id !== currentId);
    const sameCat = filtered.filter(e => {
      const eCat = (e.category || e.categoryName || '').toLowerCase();
      const eSub = (e.subcategory || e.subcategoryName || '').toLowerCase();
      return (currentSubcat && (eSub === currentSubcat || eCat.includes(currentSubcat))) ||
             (currentCat && (eCat === currentCat || eCat.includes(currentCat)));
    });

    if (sameCat.length >= 3) return sameCat.slice(0, 3);
    const others = filtered.filter(a => !sameCat.some(s => s.id === a.id));
    return [...sameCat, ...others].slice(0, 3);
  }, [target.type, itemData, firestoreEvents]);

  // Related 3-4 deals from same category
  const relatedDeals = useMemo(() => {
    if (target.type !== 'deal' || !itemData) return [];
    const seenIds = new Set<string>();
    const allDeals: any[] = [];

    firestorePosts
      .filter(p => (p.category === 'deal' || p.category === 'ugodnosti' || p.id.startsWith('deal-') || p.categoryName === 'Ugodnosti' || p.categoryName === 'Ugodnost') && p.status !== 'rejected')
      .forEach(p => {
        if (p.id && !seenIds.has(p.id)) {
          seenIds.add(p.id);
          allDeals.push({
            id: p.id,
            title: getPlainTextSnippet(p.title) || p.title,
            partner: p.authorName || 'Portalko partner',
            discount: p.price || '-20%',
            image: filterRealStoredImages([p.imageUrl, ...(p.images || []), ...(p.imageUrls || [])], getActiveFallbackImage(true, 'deal'))[0] || getActiveFallbackImage(true, 'deal') || '',
            externalUrl: resolvePostExternalUrlCandidate(p),
            sourceDomain: p.sourceDomain,
            sourceName: p.sourceName,
            category: p.category || 'ugodnosti',
            categoryName: p.categoryName || p.subcategoryName || 'Ugodnosti',
            description: getPlainTextSnippet(p.content)
          });
        }
      });

    [...INITIAL_DEALS, ...HERO_BENTO_DEALS].forEach(d => {
      if (d.id && !seenIds.has(d.id)) {
        seenIds.add(d.id);
        allDeals.push(d);
      }
    });

    const currentId = itemData.id;
    const currentCat = (itemData.category || itemData.categoryName || '').toLowerCase();
    const currentSubcat = (itemData.subcategory || itemData.subcategoryName || '').toLowerCase();

    const filtered = allDeals.filter(d => d.id !== currentId);
    const sameCat = filtered.filter(d => {
      const dCat = (d.category || d.categoryName || '').toLowerCase();
      const dSub = (d.subcategory || d.subcategoryName || '').toLowerCase();
      return (currentSubcat && (dSub === currentSubcat || dCat.includes(currentSubcat))) ||
             (currentCat && (dCat === currentCat || dCat.includes(currentCat)));
    });

    if (sameCat.length >= 3) return sameCat.slice(0, 3);
    const others = filtered.filter(d => !sameCat.some(s => s.id === d.id));
    return [...sameCat, ...others].slice(0, 3);
  }, [target.type, itemData, firestorePosts]);

  // Determine 3-4 other posts from the same author across all categories
  const authorPosts = useMemo(() => {
    if (!itemData) return [];
    const currentId = itemData.id;
    const currentAuthorName = (itemData.author || itemData.authorName || itemData.partner || itemData.organizer || '').trim().toLowerCase();
    const currentAuthorId = (itemData.authorId || '').trim().toLowerCase();

    if (!currentAuthorName && !currentAuthorId) return [];

    interface CandidateAuthorPost {
      id: string;
      type: 'blog' | 'ad' | 'event' | 'deal';
      title: string;
      description?: string;
      author: string;
      authorAvatar?: string;
      authorRole?: string;
      image?: string;
      externalUrl?: string;
      sourceDomain?: string;
      sourceName?: string;
      categoryName: string;
      categoryId?: string;
      price?: string;
      location?: string;
      date?: string;
      readTime?: string;
      eventDay?: string;
      eventMonth?: string;
      eventTime?: string;
    }

    const matchesAuthor = (authId?: string, authName?: string) => {
      if (currentAuthorId && authId && authId.trim().toLowerCase() === currentAuthorId) return true;
      if (currentAuthorName && authName && authName.trim().toLowerCase() === currentAuthorName) return true;
      return false;
    };

    const results: CandidateAuthorPost[] = [];
    const seenIds = new Set<string>([currentId, target.id]);

    // 1. From Firestore posts (Blog and Deals)
    firestorePosts.forEach(p => {
      if (seenIds.has(p.id) || p.status === 'osnutek' || p.status === 'rejected' || p.status === 'archived') return;
      if (matchesAuthor(p.authorId, p.authorName)) {
        seenIds.add(p.id);
        const isDeal = p.category === 'deal' || 
                       p.category === 'ugodnosti' || 
                       p.category?.startsWith('deal') || 
                       p.categoryName === 'Ugodnosti' || 
                       p.categoryName === 'Ugodnost' ||
                       p.id.startsWith('deal-') || 
                       p.id.startsWith('hero-bento-') || 
                       !!p.price;
        
        if (isDeal) {
          results.push({
            id: p.id,
            type: 'deal',
            title: getPlainTextSnippet(p.title) || p.title,
            description: getPlainTextSnippet(p.content),
            author: p.authorName || itemData.author || 'Avtor',
            authorAvatar: p.authorAvatar || itemData.authorAvatar,
            authorRole: p.authorRole || 'Ugodnost',
            image: filterRealStoredImages([p.imageUrl, ...(p.images || [])], getActiveFallbackImage(true, 'deal'))[0] || getActiveFallbackImage(true, 'deal') || '',
            externalUrl: resolvePostExternalUrlCandidate(p),
            sourceDomain: p.sourceDomain,
            sourceName: p.sourceName,
            categoryName: p.categoryName || 'Ugodnosti',
            price: p.price || p.discount || '-20%',
            date: p.expirationDate ? `Do ${p.expirationDate}` : (p.createdAt ? new Date(p.createdAt).toLocaleDateString('sl-SI') : 'Ugodnost'),
          });
        } else {
          const cat = resolveBlogCategory(p);
          results.push({
            id: p.id,
            type: 'blog',
            title: getPlainTextSnippet(p.title) || p.title,
            description: getPlainTextSnippet(p.content),
            author: p.authorName || itemData.author || 'Avtor',
            authorAvatar: p.authorAvatar || itemData.authorAvatar,
            authorRole: p.authorRole || 'Avtor',
            image: filterRealStoredImages([p.imageUrl, ...(p.images || [])], getActiveFallbackImage(true, 'blog'))[0] || getActiveFallbackImage(true, 'blog') || '',
            externalUrl: resolvePostExternalUrlCandidate(p, { includeSocialEmbeds: true, skipRichTextLinks: true }),
            sourceDomain: p.sourceDomain,
            sourceName: p.sourceName,
            categoryName: cat.name,
            categoryId: cat.id,
            readTime: '4 min branja',
            date: p.createdAt ? new Date(p.createdAt).toLocaleDateString('sl-SI') : 'Nedavno',
          });
        }
      }
    });

    // 2. From Firestore ads
    firestoreAds.forEach(a => {
      if (seenIds.has(a.id) || a.status === 'rejected' || a.status === 'closed') return;
      if (matchesAuthor(a.authorId, a.authorName)) {
        seenIds.add(a.id);
        results.push({
          id: a.id,
          type: 'ad',
          title: getPlainTextSnippet(a.title) || a.title,
          description: getPlainTextSnippet(a.description),
          author: a.authorName || itemData.author || 'Avtor',
          authorAvatar: a.authorAvatar || itemData.authorAvatar,
          authorRole: a.authorRole || 'Prodajalec',
          image: filterRealStoredImages([a.imageUrl, ...((a as any).images || []), ...(a.imageUrls || [])], getActiveFallbackImage(true, 'ad'))[0] || getActiveFallbackImage(true, 'ad') || '',
          externalUrl: resolvePostExternalUrlCandidate(a),
          sourceDomain: a.sourceDomain,
          sourceName: a.sourceName,
          categoryName: a.categoryName || a.category || 'Mali oglas',
          price: a.price || 'Po dogovoru',
          location: a.location || 'Slovenija',
          date: a.createdAt ? new Date(a.createdAt).toLocaleDateString('sl-SI') : 'Danes',
        });
      }
    });

    // 3. From Firestore events
    firestoreEvents.forEach(e => {
      if (seenIds.has(e.id) || e.status === 'rejected') return;
      if (matchesAuthor(e.authorId, e.authorName)) {
        seenIds.add(e.id);
        const resolvedDate = resolveEventDisplayDate(e);
        results.push({
          id: e.id,
          type: 'event',
          title: getPlainTextSnippet(e.title) || e.title,
          description: getPlainTextSnippet(e.description),
          author: e.authorName || itemData.author || 'Organizator',
          authorAvatar: e.authorAvatar || itemData.authorAvatar,
          authorRole: e.authorRole || 'Organizator',
          image: filterRealStoredImages([e.imageUrl, ...((e as any).images || []), ...(e.imageUrls || [])], getActiveFallbackImage(true, 'event'))[0] || getActiveFallbackImage(true, 'event') || '',
          externalUrl: resolvePostExternalUrlCandidate(e, { includeSocialEmbeds: true, skipRichTextLinks: true }),
          categoryName: e.categoryName || e.category || 'Dogodek',
          location: resolvedDate.location || e.location || 'Slovenija',
          price: e.price || 'Vstop prost',
          date: resolvedDate.dateInfo.fullDate,
          eventDay: resolvedDate.dateInfo.day,
          eventMonth: resolvedDate.dateInfo.month,
          eventTime: resolvedDate.eventTime || e.eventTime || '19:00',
        });
      }
    });

    // 4. From Mock Data
    INITIAL_BLOG_POSTS.forEach(b => {
      if (seenIds.has(b.id)) return;
      if (matchesAuthor((b as any).authorId, b.author)) {
        seenIds.add(b.id);
        const cat = resolveBlogCategory(b);
        results.push({
          id: b.id,
          type: 'blog',
          title: b.title,
          description: b.description,
          author: b.author,
          authorAvatar: b.authorAvatar,
          authorRole: 'Avtor',
          image: b.image,
          categoryName: cat.name,
          categoryId: cat.id,
          readTime: b.readTime || '5 min branja',
          date: b.date,
        });
      }
    });

    INITIAL_ADS.forEach(a => {
      if (seenIds.has(a.id)) return;
      if (matchesAuthor((a as any).authorId, a.author)) {
        seenIds.add(a.id);
        results.push({
          id: a.id,
          type: 'ad',
          title: a.title,
          description: a.description,
          author: a.author,
          authorAvatar: (a as any).authorAvatar,
          authorRole: 'Prodajalec',
          image: a.image,
          categoryName: a.categoryName || 'Mali oglas',
          price: a.price,
          location: a.location,
          date: a.date,
        });
      }
    });

    INITIAL_EVENTS.forEach(e => {
      if (seenIds.has(e.id)) return;
      if (matchesAuthor((e as any).authorId, e.organizer || (e as any).author)) {
        seenIds.add(e.id);
        results.push({
          id: e.id,
          type: 'event',
          title: e.title,
          description: e.description,
          author: e.organizer,
          authorAvatar: (e as any).authorAvatar,
          authorRole: 'Organizator',
          image: e.image,
          categoryName: e.categoryName || 'Dogodek',
          location: e.location || 'Slovenija',
          price: e.price,
          date: `${e.day} ${e.month}`,
          eventDay: e.day,
          eventMonth: e.month,
          eventTime: (e as any).time || '19:00',
        });
      }
    });

    [...INITIAL_DEALS, ...HERO_BENTO_DEALS].forEach(d => {
      if (seenIds.has(d.id)) return;
      if (matchesAuthor((d as any).authorId, d.partner)) {
        seenIds.add(d.id);
        results.push({
          id: d.id,
          type: 'deal',
          title: d.title,
          description: d.description,
          author: d.partner,
          authorAvatar: d.partnerAvatar,
          authorRole: d.partnerRole || 'Trgovec',
          image: d.image,
          categoryName: d.categoryName || 'Ugodnosti',
          price: d.discount || d.newPrice || '-20%',
          date: d.date,
        });
      }
    });

    return results.slice(0, 3);
  }, [itemData, target.id, firestorePosts, firestoreAds, firestoreEvents]);

  const isTargetCollectionLoaded =
    target.type === 'event' ? hasEventsLoaded :
    target.type === 'deal' ? (hasPostsLoaded || hasEventsLoaded) :
    target.type === 'ad' ? hasAdsLoaded :
    hasPostsLoaded;

  const isPageLoading = (isDirectLoading || !isTargetCollectionLoaded) && !itemData;

  if (isPageLoading) {
    return (
      <main className="lg:col-span-6 flex flex-col items-center justify-center p-16 bg-surface-container-lowest rounded-2xl border border-surface-container/60 shadow-xs min-h-[420px] text-center">
        <div className="w-12 h-12 rounded-full border-3 border-primary/20 border-t-primary animate-spin mb-4" />
        <h2 className="text-base font-bold text-on-surface mb-1">Nalaganje objave...</h2>
        <p className="text-xs text-outline">Pripravljamo podrobnosti objave in fotografije.</p>
      </main>
    );
  }

  if (!itemData) {
    return (
      <main className="lg:col-span-6 flex flex-col items-center justify-center p-12 bg-surface-container-lowest rounded-2xl border border-surface-container text-center">
        <h2 className="text-xl font-bold text-on-surface mb-2">Objava ni bila najdena</h2>
        <p className="text-sm text-outline mb-6">Morda je bila objava odstranjena ali pa povezava ni pravilna.</p>
        <button
          onClick={onBack}
          className="px-4 py-2 bg-primary text-on-primary rounded-xl font-semibold text-sm hover:bg-primary-container transition-colors cursor-pointer"
        >
          Nazaj na pregled
        </button>
      </main>
    );
  }

  // Determine back navigation label
  const backLabel = target.type === 'deal' 
    ? 'Nazaj na Ugodnosti' 
    : target.type === 'event' 
    ? 'Nazaj na Dogodke' 
    : target.type === 'ad'
    ? 'Nazaj na Male oglase'
    : (target.type === 'blog' || target.type === 'post')
    ? 'Nazaj na Blog & Članki'
    : 'Nazaj';

  const feedCategoryName = target.type === 'deal'
    ? 'Ugodnosti & Popusti'
    : target.type === 'event'
    ? 'Dogodki & Koncerti'
    : target.type === 'ad'
    ? 'Mali oglasi'
    : 'Blog & Članki';

  const isAdminOrSuper = currentUser?.role === 'superadmin' || currentUser?.role === 'admin';
  const isAuthor = Boolean(currentUser?.id && itemData.authorId && currentUser.id === itemData.authorId);
  const canManage = isAdminOrSuper || isAuthor;

  const handleDeletePost = async () => {
    if (!window.confirm(`Ali ste prepričani, da želite izbrisati objavo "${itemData.title}"?`)) {
      return;
    }
    setIsDeleting(true);
    try {
      if (target.type === 'ad') {
        await deleteAdInFirestore(itemData.id);
      } else if (target.type === 'event') {
        await deleteEventInFirestore(itemData.id);
      } else {
        await deletePostInFirestore(itemData.id);
      }
      onBack();
    } catch (e) {
      console.error('Napaka pri brisanju objave:', e);
      alert('Prišlo je do napake pri brisanju.');
    } finally {
      setIsDeleting(false);
    }
  };

  const isDealItem = target.type === 'deal' || 
                     itemData.type === 'deal' || 
                     itemData.category === 'deal' || 
                     itemData.category === 'ugodnosti' || 
                     itemData.category?.startsWith('deal') ||
                     itemData.categoryName === 'Ugodnosti' || 
                     itemData.categoryName === 'Ugodnosti & Popusti' || 
                     itemData.id?.startsWith('deal-') || 
                     itemData.id?.startsWith('hero-bento-');

  const resolvedCategory = target.type === 'ad' 
    ? (itemData.category || 'ad') 
    : target.type === 'event' 
      ? (itemData.category || 'event') 
      : isDealItem 
        ? (itemData.category && itemData.category !== 'blog' && itemData.category !== 'post' ? itemData.category : 'deal') 
        : (itemData.category || itemData.categoryId || 'blog');

  const resolvedType = target.type === 'ad' 
    ? 'ad' 
    : target.type === 'event' 
      ? 'event' 
      : isDealItem 
        ? 'deal' 
        : 'post';

  const editableItem: EditablePostItem = {
    id: itemData.id,
    title: itemData.title,
    subtitle: itemData.subtitle,
    content: itemData.description || itemData.content || '',
    category: resolvedCategory,
    categoryName: isDealItem ? (itemData.categoryName || 'Ugodnosti') : itemData.categoryName,
    type: resolvedType,
    status: (itemData.status || 'published') as any,
    imageUrl: itemData.image,
    images: itemData.images,
    attachments: itemData.attachments,
    price: itemData.price || itemData.discount,
    oldPrice: itemData.oldPrice,
    newPrice: itemData.newPrice,
    expirationDate: itemData.expirationDate,
    discount: itemData.discount,
    promoCode: itemData.code,
    dealLink: itemData.link,
    location: itemData.location || itemData.region,
    eventDate: itemData.eventDate || itemData.date,
    eventTime: itemData.eventTime,
    eventDates: itemData.eventDates,
    eventSchedule: itemData.eventSchedule,
    ticketUrl: itemData.ticketUrl,
    embedCode: itemData.embedCode,
    embedOrientation: itemData.embedOrientation,
    isExternalEmbed: (itemData as any).isExternalEmbed,
    externalUrl: (itemData as any).externalUrl,
    sourceName: (itemData as any).sourceName,
    sourceDomain: (itemData as any).sourceDomain,
    sourceFavicon: (itemData as any).sourceFavicon,
    fetchedAt: (itemData as any).fetchedAt,
    tags: itemData.tags,
    authorName: itemData.author || itemData.authorName || itemData.partner || itemData.organizer || 'Avtor',
    authorId: itemData.authorId,
    authorRole: itemData.partnerRole || itemData.authorRole,
    authorAvatar: itemData.partnerAvatar || itemData.authorAvatar,
  };

  const rawAuthorText = (
    itemData.author ||
    itemData.authorName ||
    itemData.partner ||
    itemData.organizer ||
    ''
  ).trim();
  const isPlaceholderAuthor = ['avtor', 'organizator', 'portalko partner', 'partner', 'uporabnik', 'neznan avtor'].includes(
    rawAuthorText.toLowerCase()
  );
  const authorDisplayName = (!isPlaceholderAuthor && rawAuthorText) || 'Avtor';
  const rawAuthorId = itemData.authorId || itemData.partnerId || itemData.organizerId;
  const matchedAuthorUser = users.find(
    u =>
      (rawAuthorId && (u.id === rawAuthorId || u.googleId === rawAuthorId || u.alternateIds?.includes(rawAuthorId))) ||
      (rawAuthorText &&
        !isPlaceholderAuthor &&
        (u.name.trim().toLowerCase() === rawAuthorText.toLowerCase() ||
          slugify(u.name) === slugify(rawAuthorText)))
  );
  const authorId = matchedAuthorUser?.id || rawAuthorId;
  const resolvedAuthorName =
    matchedAuthorUser?.name?.trim() ||
    (!isPlaceholderAuthor ? rawAuthorText : '') ||
    (target.type === 'event' ? 'Organizator' : target.type === 'deal' ? 'Portalko partner' : 'Avtor');
  const authorAvatar = resolveUserUploadedAvatar(
    matchedAuthorUser ? matchedAuthorUser.avatar : (itemData.partnerAvatar || itemData.authorAvatar),
    authorId,
    resolvedAuthorName,
    users,
    currentUser
  );
  const authorRole = itemData.partnerRole || itemData.authorRole || matchedAuthorUser?.role;

  const isAuthorVerified = isUserVerified({
    role: authorRole,
    userId: authorId,
    name: resolvedAuthorName,
    users,
  });

  // Bookmark payload with complete resolved author & item metadata
  const bookmarkData = {
    id: itemData.id,
    type: (target.type === 'blog' || target.type === 'post') ? 'blog' : target.type,
    category: target.type === 'deal' ? 'deals' : target.type === 'event' ? 'events' : target.type === 'ad' ? 'ads' : 'blog',
    categoryName: itemData.categoryName,
    subcategory: itemData.subcategory,
    subcategoryName: itemData.subcategoryName,
    title: itemData.title,
    description: itemData.description || itemData.content,
    price: itemData.price || itemData.discount,
    discount: itemData.discount,
    oldPrice: itemData.oldPrice,
    newPrice: itemData.newPrice,
    location: itemData.location || itemData.region,
    region: itemData.region,
    date: itemData.date || itemData.eventDate,
    eventDate: itemData.eventDate,
    eventTime: itemData.eventTime,
    eventDates: itemData.eventDates,
    eventSchedule: itemData.eventSchedule,
    month: itemData.month,
    day: itemData.day,
    ticketUrl: itemData.ticketUrl,
    image: itemData.image || itemData.imageUrl || (postImages && postImages[0]),
    images: postImages && postImages.length > 0 ? postImages : itemData.images,
    author: resolvedAuthorName,
    authorName: resolvedAuthorName,
    authorId,
    authorRole,
    authorAvatar,
    organizer: target.type === 'event' ? resolvedAuthorName : itemData.organizer,
    partner: target.type === 'deal' ? resolvedAuthorName : itemData.partner,
    tags: itemData.tags,
    embedCode: itemData.embedCode,
    isExternalEmbed: (itemData as any).isExternalEmbed,
    externalUrl: (itemData as any).externalUrl,
    sourceName: (itemData as any).sourceName,
    sourceDomain: (itemData as any).sourceDomain,
    sourceFavicon: (itemData as any).sourceFavicon,
    readTime: itemData.readTime,
    photoCount: itemData.photoCount,
  };

  const rawItemViews = typeof itemData.viewsCount === 'number' 
    ? itemData.viewsCount 
    : (parseInt(String(itemData.viewsCount || '0').replace(/\D/g, ''), 10) || 0);

  const currentViewsCount = typeof realtimeViews === 'number' 
    ? realtimeViews 
    : (rawItemViews > 0 ? rawItemViews : 1);

  const formattedViews = formatViewsCount(currentViewsCount);

  const currentPostId = itemData.id || target.id;
  const initialPostLikes = typeof itemData.likesCount === 'number'
    ? itemData.likesCount
    : (typeof itemData.votes === 'number'
        ? itemData.votes
        : (parseInt(String(itemData.likesCount || itemData.votes || 0).replace(/\D/g, ''), 10) || 0));
  const currentLikesCount = getLikesCount ? getLikesCount(currentPostId, initialPostLikes) : (Number(initialPostLikes) || 0);
  const isPostLiked = isLiked ? isLiked(currentPostId, itemData.likedBy) : false;

  const handleAuthorClick = () => {
    if (onAuthorClick) {
      onAuthorClick({
        id: authorId,
        name: authorDisplayName,
        avatar: authorAvatar,
        role: authorRole,
        fromPostTarget: target
      });
    } else {
      onViewChange('profile');
    }
  };

  // If user requested AMP mode or toggled AMP view for news/blog posts
  const isArticleForAmpView = target.type === 'news' || target.type === 'blog' || target.type === 'post';
  if (isAmpActive && isArticleForAmpView && itemData) {
    const canonicalItemUrl = `${typeof window !== 'undefined' ? window.location.origin : 'https://portalko.net'}${buildPostUrl({
      type: (target.type === 'news' ? 'news' : 'blog') as any,
      id: itemData.id || target.id,
      title: itemData.title,
      category: itemData.category,
      categoryName: itemData.categoryName || feedCategoryName,
      subcategory: itemData.subcategory,
      subcategoryName: itemData.subcategoryName,
    })}`;

    const ampArticleData: AmpArticleData = {
      id: itemData.id || target.id,
      type: (target.type === 'news' ? 'news' : 'blog'),
      title: itemData.title,
      subtitle: itemData.subtitle,
      content: itemData.content || itemData.description || '',
      description: itemData.description,
      authorName: authorDisplayName,
      authorRole: authorRole,
      authorAvatar: authorAvatar,
      category: itemData.category,
      categoryName: itemData.categoryName || feedCategoryName,
      subcategory: itemData.subcategory,
      subcategoryName: itemData.subcategoryName,
      image: itemData.image,
      imageUrl: itemData.imageUrl,
      publishedAt: itemData.createdAt || itemData.date,
      updatedAt: itemData.updatedAt || itemData.createdAt,
      location: itemData.location || itemData.region,
      tags: itemData.tags,
      canonicalUrl: canonicalItemUrl,
    };

    return (
      <AmpArticleView
        article={ampArticleData}
        onExitAmp={() => {
          setIsAmpActive(false);
          if (typeof window !== 'undefined' && window.location.search.includes('amp=')) {
            const cleanSearch = window.location.search.replace(/([?&])amp=[^&]+(&|$)/, '$1').replace(/[?&]$/, '');
            const newUrl = `${window.location.pathname}${cleanSearch}${window.location.hash}`;
            window.history.replaceState(null, '', newUrl);
          }
        }}
        onNavigateAuthor={() => handleAuthorClick()}
      />
    );
  }

  return (
    <div className="flex flex-col gap-space-md animate-in fade-in duration-200">
      {/* In-page Category Search Bar (hidden for single blog posts, news, event posts, and deal/akcije posts) */}
      {target.type !== 'blog' && target.type !== 'post' && target.type !== 'event' && target.type !== 'news' && target.type !== 'deal' &&
       itemData.category !== 'event' && itemData.category !== 'dogodki' && 
       itemData.category !== 'deal' && itemData.category !== 'ugodnosti' && 
       !feedCategoryName?.toLowerCase().includes('dogod') && 
       !feedCategoryName?.toLowerCase().includes('ugodnost') && (
        <div className="bg-surface-container-lowest rounded-2xl p-3 sm:p-4 border border-surface-container/60 shadow-xs flex flex-col gap-2.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
              <Search className="w-3.5 h-3.5 text-primary" />
              <span>Iskanje v kategoriji {feedCategoryName}</span>
            </span>
            <button
              type="button"
              onClick={() => onViewChange(targetViewMode)}
              className="text-[11px] font-semibold text-primary hover:underline cursor-pointer"
            >
              Prikaži vse v kategoriji →
            </button>
          </div>

          <form 
            onSubmit={(e) => {
              e.preventDefault();
              handleExecuteSearch(inPageSearchText);
            }}
            className="flex items-center gap-2"
          >
            <div className="relative flex-1 flex items-center bg-surface-container-low rounded-xl border border-surface-container hover:border-primary/40 focus-within:border-primary focus-within:bg-surface-container-lowest transition-all">
              <Search className="w-4 h-4 text-outline ml-3 shrink-0" />
              <input
                type="text"
                value={inPageSearchText}
                onChange={(e) => setInPageSearchText(e.target.value)}
                aria-label={
                  target.type === 'ad' ? 'Išči med malimi oglasi' :
                  target.type === 'deal' ? 'Išči med ugodnostmi in popusti' :
                  'Išči med novicami in vsebinami'
                }
                placeholder={
                  target.type === 'ad' ? 'Išči med malimi oglasi (znamka, model, cena, kraj)...' :
                  target.type === 'deal' ? 'Išči med ugodnostmi in popusti...' :
                  'Išči med novicami in vsebinami...'
                }
                className="w-full bg-transparent pl-2.5 pr-8 py-2.5 font-body-sm text-xs sm:text-sm text-on-surface placeholder:text-outline focus:outline-none"
              />
              {inPageSearchText && (
                <button
                  type="button"
                  onClick={() => setInPageSearchText('')}
                  className="absolute right-2.5 text-outline hover:text-on-surface p-0.5 rounded-full hover:bg-surface-container-high"
                  aria-label="Počisti vnos"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
            <button
              type="submit"
              className="px-4 py-2.5 bg-primary text-on-primary rounded-xl font-semibold text-xs sm:text-sm hover:bg-primary-container transition-colors shrink-0 flex items-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Search className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
              <span>Išči</span>
            </button>
          </form>

          {/* Quick search keywords */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs">
            <span className="font-medium text-[11px] text-outline shrink-0">Predlogi:</span>
            {quickKeywords.map((kw, i) => (
              <button
                key={i}
                type="button"
                onClick={() => handleExecuteSearch(kw)}
                className="px-2 py-0.5 rounded-md bg-surface-container-low hover:bg-primary/10 hover:text-primary text-on-surface-variant text-[11px] font-medium transition-colors cursor-pointer"
              >
                {kw}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Main Single Post Presentation Card */}
      <article className="bg-surface-container-lowest rounded-2xl overflow-hidden border border-surface-container/60 shadow-sm flex flex-col">
        {/* Post Top Header Area (Above Photo) */}
        <div className="p-4 sm:p-6 md:p-8 flex flex-col gap-6 border-b border-surface-container/60 bg-surface-container-lowest">
          {/* Author / Seller / Partner Block */}
          <div className="p-4 rounded-2xl bg-surface-container-low/70 border border-surface-container flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3 min-w-0">
              {(() => {
                const resolvedPhoto = resolveUserUploadedAvatar(
                  itemData.partnerAvatar || itemData.authorAvatar,
                  itemData.authorId,
                  authorDisplayName,
                  users,
                  currentUser
                );
                return (
                  <button
                    type="button"
                    id="btn-post-detail-author-avatar"
                    onClick={handleAuthorClick}
                    className="cursor-pointer group/avatar shrink-0 focus:outline-none"
                    aria-label={`Ogled profila avtorja: ${authorDisplayName}`}
                    title={`Ogled profila avtorja: ${authorDisplayName}`}
                  >
                    <UserAvatar
                      src={resolvedPhoto}
                      name={authorDisplayName}
                      userId={itemData.authorId}
                      role={itemData.authorRole || itemData.partnerRole}
                      size="lg"
                      className="w-12 h-12 ring-2 ring-primary/20 group-hover/avatar:ring-primary shadow-xs transition-all"
                    />
                  </button>
                );
              })()}
              <div className="min-w-0">
                <div className="font-headline-sm text-base font-bold text-on-surface flex items-center gap-1.5">
                  <button
                    type="button"
                    id="btn-post-detail-author-name"
                    onClick={handleAuthorClick}
                    className="text-left font-bold text-on-surface hover:text-primary hover:underline transition-colors cursor-pointer flex items-center gap-1.5 focus:outline-none truncate"
                    title={`Ogled profila avtorja: ${authorDisplayName}`}
                  >
                    <span className="truncate">{authorDisplayName}</span>
                    {isAuthorVerified && (
                      <VerifiedBadge size="sm" title="Preverjen partner (Verified)" />
                    )}
                  </button>
                </div>
                <button
                  type="button"
                  onClick={handleAuthorClick}
                  className="text-xs text-outline hover:text-primary transition-colors cursor-pointer mt-0.5 text-left"
                >
                  Oglej si profil avtorja
                </button>
              </div>
            </div>

            <FollowAuthorButton
              authorId={authorId}
              authorName={authorDisplayName}
              authorAvatar={authorAvatar}
            />
          </div>

          {/* Post Header: Post Title and Meta Row */}
          <div className="flex flex-col gap-3">
            {/* Post Title: Prominent, high-contrast, clean H1 above description */}
            <div className="flex items-start gap-4">
              <h1 className="font-headline-lg text-2xl sm:text-3xl md:text-4xl font-black text-on-surface leading-tight tracking-tight flex-1">
                {itemData.title}
              </h1>
            </div>

            {/* Subtitle component (H2) positioned below the title */}
            <h2 className="font-headline-sm text-base sm:text-lg md:text-xl font-medium text-on-surface-variant leading-snug">
              {itemData.subtitle && itemData.subtitle.trim()
                ? itemData.subtitle.trim()
                : target.type === 'event'
                ? `Prireditev v kategoriji ${itemData.categoryName || 'Dogodki'}${itemData.location ? ` • ${itemData.location}` : ''}${itemData.date || itemData.eventDate ? ` • ${itemData.date || itemData.eventDate}` : ''}`
                : target.type === 'deal'
                ? `Preverjena ugodnost v kategoriji ${itemData.categoryName || 'Akcije'}${itemData.partner ? ` • ${itemData.partner}` : ''}${itemData.discount ? ` (${itemData.discount})` : ''}`
                : target.type === 'ad'
                ? `Mali oglas v kategoriji ${itemData.categoryName || 'Mali oglasi'}${itemData.location ? ` • ${itemData.location}` : ''}${itemData.price ? ` (${itemData.price})` : ''}`
                : `Zgodbe, nasveti in izkušnje v kategoriji ${itemData.categoryName || 'Blog'}${itemData.location ? ` • ${itemData.location}` : ''}`}
            </h2>

            {/* Post Metadata Row */}
            <div className="flex flex-wrap items-center gap-3 text-xs sm:text-sm text-on-surface-variant pt-0.5">
              {(itemData.location || itemData.region) && (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      if (target.type === 'event') {
                        filterByEventLocation(itemData.location || itemData.region);
                        onViewChange('events');
                      }
                    }}
                    className={`flex items-center gap-1 text-left ${
                      target.type === 'event' ? 'hover:text-primary hover:underline cursor-pointer transition-colors' : ''
                    }`}
                    title={target.type === 'event' ? `Filtriraj dogodke po lokaciji: ${itemData.location || itemData.region}` : undefined}
                  >
                    <MapPin className="w-3.5 h-3.5 text-primary shrink-0" />
                    <span>{itemData.location || itemData.region}</span>
                  </button>
                  <span>•</span>
                </>
              )}
              <span className="flex items-center gap-1">
                <Clock className="w-3.5 h-3.5 text-primary" />
                <span>{itemData.date || itemData.eventDate || 'Objavljeno danes'}</span>
              </span>
              {target.type === 'deal' && itemData.expirationDate && (
                <>
                  <span>•</span>
                  <span className="flex items-center gap-1 text-error font-medium" title="Veljavnost ugodnosti">
                    <Clock className="w-3.5 h-3.5 text-error" />
                    <span>
                      {itemData.expirationDate.includes('-')
                        ? `Do ${new Date(itemData.expirationDate).toLocaleDateString('sl-SI')}`
                        : `Do ${itemData.expirationDate}`}
                    </span>
                  </span>
                </>
              )}
              <span>•</span>
              <span className="flex items-center gap-1.5 bg-surface-container-high px-2.5 py-0.5 rounded-full text-on-surface font-semibold text-xs border border-surface-container" title="Število ogledov objave">
                <Eye className="w-3.5 h-3.5 text-secondary animate-pulse" />
                <span>{formattedViews}</span>
              </span>
              <span>•</span>
              <LikeButton
                id={currentPostId}
                targetType={target.type === 'ad' ? 'ad' : target.type === 'event' ? 'event' : target.type === 'deal' ? 'deal' : 'blog'}
                initialLikesCount={initialPostLikes}
                initialLikedBy={itemData.likedBy}
                variant="minimal"
                showLabel={false}
                showCount={true}
                itemTitle={itemData.title}
                authorId={itemData.authorId || (itemData as any).userId}
                className={`flex items-center gap-1.5 px-2.5 py-0.5 rounded-full font-semibold text-xs border transition-all cursor-pointer select-none active:scale-95 ${
                  isPostLiked 
                    ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/20 shadow-2xs hover:bg-rose-500/15' 
                    : 'bg-surface-container-high text-on-surface border-surface-container hover:bg-surface-container-highest hover:text-rose-500'
                }`}
                iconClassName="w-3.5 h-3.5"
              />
            </div>
          </div>
        </div>

        {/* Post Hero Photo / Pristine Featured Image (Zero elements on photo) */}
        {(postImages.length > 0 || (Boolean(candidateExternalUrl) && isExternalMetaLoading)) && (
          <div className="relative flex flex-col bg-surface-container-low overflow-hidden">
            {/* Pristine Clean Hero Image Box (Full uncropped photo visible) */}
            <div 
              className={`w-full relative overflow-hidden select-none flex items-center justify-center group transition-all duration-300 ${
                imageFitMode === 'contain'
                  ? 'min-h-[220px] sm:min-h-[300px] max-h-[85vh] bg-surface-container-low dark:bg-black/40'
                  : 'h-72 sm:h-96 md:h-[500px] bg-surface-container'
              }`}
            >
              {/* Subtle ambient blurred background glow when in contain mode so full photo is comfortably framed */}
              {imageFitMode === 'contain' && postImages[activeImageIndex] && (
                <div 
                  className="absolute inset-0 bg-cover bg-center blur-2xl opacity-15 dark:opacity-20 scale-105 pointer-events-none"
                  style={{ backgroundImage: `url(${postImages[activeImageIndex]})` }}
                  aria-hidden="true"
                />
              )}

              {/* Main Photo - Keyboard accessible button triggering lightbox, zero nested interactives */}
              <button
                type="button"
                onClick={() => { if (postImages.length > 0) setIsLightboxOpen(true); }}
                title="Kliknite za celozaslonski ogled fotografije"
                aria-label="Odpri celozaslonski ogled fotografije"
                className="w-full h-full flex items-center justify-center cursor-zoom-in focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <ResilientEmbedImage
                  key={`${postImages[activeImageIndex] || activeImageIndex}-${imageFitMode}`}
                  src={postImages[activeImageIndex]}
                  alt={`${itemData.title} – fotografija ${activeImageIndex + 1}`}
                  loading="eager"
                  showLoadingShimmer={true}
                  isMetadataLoading={isExternalMetaLoading && postImages.length === 0}
                  className={`transition-all duration-300 select-none ${
                    imageFitMode === 'contain'
                      ? 'relative z-10 w-full h-auto max-h-[75vh] sm:max-h-[85vh] object-contain mx-auto block drop-shadow-xs group-hover:scale-[1.008]'
                      : 'w-full h-full object-cover group-hover:scale-[1.01]'
                  }`}
                  placeholderClassName={
                    imageFitMode === 'contain' ? 'min-h-[220px] sm:min-h-[300px]' : ''
                  }
                  placeholderProps={{
                    postType: target.type === 'ad' ? 'ad' : target.type === 'deal' ? 'deal' : target.type === 'event' ? 'event' : 'blog',
                    title: itemData.title,
                    sourceDomain: (itemData as any).sourceDomain,
                    sourceName: (itemData as any).sourceName,
                    sourceFavicon: (itemData as any).sourceFavicon,
                    externalUrl: (itemData as any).externalUrl,
                    variant: 'hero',
                  }}
                />
              </button>

              {/* Direct Prev / Next arrows over image when multiple photos exist */}
              {postImages.length > 1 && (
                <>
                  <button
                    type="button"
                    onClick={handlePrevImage}
                    className="absolute left-2 sm:left-4 z-20 p-2 sm:p-2.5 rounded-full bg-black/55 hover:bg-black/85 text-white backdrop-blur-xs border border-white/20 shadow-lg opacity-0 group-hover:opacity-100 transition-all hover:scale-105 active:scale-95 cursor-pointer"
                    title="Prejšnja fotografija"
                    aria-label="Prejšnja fotografija"
                  >
                    <ChevronLeft className="w-5 h-5" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextImage}
                    className="absolute right-2 sm:right-4 z-20 p-2 sm:p-2.5 rounded-full bg-black/55 hover:bg-black/85 text-white backdrop-blur-xs border border-white/20 shadow-lg opacity-0 group-hover:opacity-100 transition-all hover:scale-105 active:scale-95 cursor-pointer"
                    title="Naslednja fotografija"
                    aria-label="Naslednja fotografija"
                  >
                    <ChevronRight className="w-5 h-5" />
                  </button>
                </>
              )}

              {/* Photo Controls Bar (Fit mode toggle & Lightbox trigger) */}
              <div 
                className="absolute top-3 right-3 z-20 flex items-center gap-1.5 opacity-90 group-hover:opacity-100 transition-opacity"
                onClick={(e) => e.stopPropagation()}
              >
                {/* Fit Mode Toggle */}
                <button
                  type="button"
                  onClick={() => setImageFitMode((prev) => prev === 'contain' ? 'cover' : 'contain')}
                  className="px-2.5 py-1.5 rounded-lg bg-black/60 hover:bg-black/85 text-white backdrop-blur-xs border border-white/20 text-xs font-semibold flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                  title={imageFitMode === 'contain' ? 'Prikazana je 100% celotna fotografija (kliknite za zapolnitev okvirja)' : 'Fotografija je prilagojena okvirju (kliknite za celotno neobrezano fotografijo)'}
                >
                  {imageFitMode === 'contain' ? (
                    <>
                      <Minimize2 className="w-3.5 h-3.5 text-primary" />
                      <span className="hidden sm:inline">100% Celotna fotografija</span>
                    </>
                  ) : (
                    <>
                      <Maximize2 className="w-3.5 h-3.5" />
                      <span className="hidden sm:inline">Zapolni okvir (Obrezano)</span>
                    </>
                  )}
                </button>

                {/* Lightbox Zoom Trigger */}
                <button
                  type="button"
                  onClick={() => setIsLightboxOpen(true)}
                  className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg bg-black/60 hover:bg-black/85 text-white backdrop-blur-xs border border-white/20 text-xs font-semibold flex items-center gap-1.5 shadow-md transition-all cursor-pointer"
                  title="Celozaslonski ogled fotografije (100% povečava)"
                >
                  <ZoomIn className="w-3.5 h-3.5" />
                  <span className="hidden sm:inline">Celozaslonsko</span>
                </button>
              </div>

              {/* Multi-photo indicator badge */}
              {postImages.length > 1 && (
                <div 
                  className="absolute top-3 left-3 z-20 px-2.5 py-1 rounded-md bg-black/60 backdrop-blur-xs border border-white/20 text-white text-xs font-semibold shadow-md pointer-events-none"
                >
                  {activeImageIndex + 1} / {postImages.length}
                </div>
              )}
            </div>

            {/* Thumbnail strip underneath the hero when multiple images exist */}
            {postImages.length > 1 && (
              <div className="px-4 py-2.5 bg-surface-container-low border-b border-surface-container/70 flex items-center justify-between gap-3 overflow-x-auto scrollbar-thin">
                <div className="flex items-center gap-1.5 text-xs text-on-surface-variant font-medium shrink-0 mr-1.5">
                  <Images className="w-3.5 h-3.5 text-primary" />
                  <span className="hidden sm:inline">Galerija ({activeImageIndex + 1}/{postImages.length}):</span>
                  <span className="sm:hidden">{activeImageIndex + 1}/{postImages.length}</span>
                </div>
                <div className="flex items-center gap-2 flex-1 overflow-x-auto no-scrollbar">
                  {postImages.map((imgUrl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveImageIndex(idx)}
                      className={`relative shrink-0 w-16 h-12 sm:w-20 sm:h-14 rounded-xl overflow-hidden border-2 transition-all cursor-pointer group ${
                        idx === activeImageIndex
                          ? 'border-primary ring-2 ring-primary/30 shadow-sm scale-102'
                          : 'border-transparent opacity-65 hover:opacity-100 hover:border-surface-container-high'
                      }`}
                      title={`Prikaži sliko ${idx + 1}`}
                      aria-label={`Prikaži sliko ${idx + 1}`}
                    >
                      <ResilientEmbedImage
                        src={imgUrl}
                        alt={`${itemData.title} – miniatura ${idx + 1}`}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        placeholderProps={{
                          postType: target.type === 'ad' ? 'ad' : target.type === 'deal' ? 'deal' : target.type === 'event' ? 'event' : 'blog',
                          sourceDomain: (itemData as any).sourceDomain,
                          sourceName: (itemData as any).sourceName,
                          variant: 'embed',
                        }}
                      />
                      {idx === activeImageIndex && (
                        <div className="absolute inset-0 bg-primary/10 pointer-events-none" />
                      )}
                    </button>
                  ))}
                </div>
                {/* Prev / Next controls in the gallery bar under the photo */}
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={handlePrevImage}
                    className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors cursor-pointer"
                    title="Prejšnja slika"
                    aria-label="Prejšnja slika"
                  >
                    <ChevronLeft className="w-4 h-4" />
                  </button>
                  <button
                    type="button"
                    onClick={handleNextImage}
                    className="p-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-on-surface transition-colors cursor-pointer"
                    title="Naslednja slika"
                    aria-label="Naslednja slika"
                  >
                    <ChevronRight className="w-4 h-4" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Action Buttons: Kopiraj povezavo, Shrani, Deli (positioned below featured photo) */}
        <div className="px-4 py-3 sm:px-6 bg-surface-container-lowest border-b border-surface-container/60 flex items-center justify-between flex-wrap gap-2.5">
          <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
            {/* Kopiraj povezavo */}
            <button
              id="btn-post-copy-link"
              onClick={handleCopyLink}
              className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs sm:text-sm font-semibold text-on-surface-variant hover:text-on-surface transition-colors flex items-center gap-2 cursor-pointer border border-surface-container/60 shadow-2xs"
              title="Kopiraj neposredno povezavo do te objave"
            >
              {copiedLink ? (
                <>
                  <Check className="w-4 h-4 text-secondary" />
                  <span className="text-secondary font-bold">Povezava kopirana!</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4 text-outline" />
                  <span>Kopiraj povezavo</span>
                </>
              )}
            </button>

            {/* Všečkaj objavo */}
            <LikeButton
              id={currentPostId}
              targetType={target.type === 'ad' ? 'ad' : target.type === 'event' ? 'event' : target.type === 'deal' ? 'deal' : 'blog'}
              initialLikesCount={initialPostLikes}
              initialLikedBy={itemData.likedBy}
              variant="pill"
              showLabel={true}
              showCount={true}
              itemTitle={itemData.title}
              authorId={itemData.authorId}
              className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer shadow-2xs border ${
                isPostLiked
                  ? 'bg-rose-500/10 border-rose-500/30 text-rose-600 dark:text-rose-400 hover:bg-rose-500/15'
                  : 'border-surface-container/60 bg-surface-container-low hover:bg-surface-container text-on-surface'
              }`}
            />

            {/* Shrani */}
            <BookmarkButton
              id={itemData.id}
              data={bookmarkData}
              showLabel={true}
              className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs sm:text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer border border-surface-container/60 shadow-2xs"
            />

            {/* Deli objavo + realnočasovni števec delitev poleg gumba */}
            <div className="inline-flex items-center gap-2 shrink-0">
              <button
                type="button"
                id="btn-post-open-share-modal"
                onClick={() => {
                  setIsShareButtonAnimating(false);
                  requestAnimationFrame(() => {
                    setIsShareButtonAnimating(true);
                    setTimeout(() => setIsShareButtonAnimating(false), 540);
                  });
                  void incrementShareCount({
                    id: itemData.id,
                    type: target.type,
                    initialCount: (itemData as any).sharesCount || 0,
                  });
                  setIsShareModalOpen(true);
                }}
                className={`px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-primary text-on-primary hover:bg-primary-container hover:text-on-primary-container text-xs sm:text-sm font-bold transition-all flex items-center gap-2 cursor-pointer shadow-xs hover:scale-102 active:scale-95 ${
                  isShareButtonAnimating ? 'animate-share-bounce' : ''
                }`}
                title="Deli objavo (kopiraj povezavo ali deli na družbena omrežja)"
              >
                <Share2 className={`w-4 h-4 transition-transform duration-200 ${isShareButtonAnimating ? 'scale-125' : ''}`} />
                <span>Deli</span>
              </button>
              <ShareCounter
                id={itemData.id}
                type={target.type}
                initialSharesCount={(itemData as any).sharesCount || 0}
                variant="pill"
                showLabel={true}
              />
            </div>

            {/* AMP (Accelerated Mobile Pages) Button for News & Blog posts */}
            {(target.type === 'news' || target.type === 'blog' || target.type === 'post') && (
              <button
                type="button"
                id="btn-post-open-amp-modal"
                onClick={() => setIsAmpModalOpen(true)}
                className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-amber-500/10 hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30 text-xs sm:text-sm font-bold transition-all flex items-center gap-1.5 cursor-pointer shadow-2xs hover:scale-102 active:scale-95"
                title="Accelerated Mobile Pages (AMP) – Odpri hitro mobilno različico za Google iskalnik ali kopiraj AMP povezavo"
              >
                <Zap className="w-3.5 h-3.5 fill-amber-500 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                <span>AMP</span>
              </button>
            )}

            {/* Event Reminder Button for Events */}
            {target.type === 'event' && (
              <EventReminderButton
                eventId={itemData.id}
                eventTitle={itemData.title}
                eventDate={
                  normalizeDateToYmd(
                    (itemData as any).eventDate ||
                      (Array.isArray((itemData as any).eventDates) ? (itemData as any).eventDates[0] : '') ||
                      itemData.date
                  ) || undefined
                }
                eventTime={(itemData as any).eventTime || (itemData as any).time}
                location={itemData.location}
                description={getPlainTextSnippet(itemData.description || '')}
                className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs sm:text-sm font-semibold text-on-surface transition-colors flex items-center gap-2 cursor-pointer border border-surface-container/60 shadow-2xs"
              />
            )}

            {/* Prijavi */}
            <ReportButton
              targetId={itemData.id}
              targetType={target.type === 'ad' ? 'ad' : target.type === 'event' ? 'event' : target.type === 'deal' ? 'deal' : 'post'}
              targetTitle={itemData.title}
              targetAuthor={itemData.author}
              showLabel={true}
              className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-surface-container-low hover:bg-surface-container hover:text-error text-xs sm:text-sm font-semibold text-outline transition-colors flex items-center gap-2 cursor-pointer border border-surface-container/60 shadow-2xs"
            />
          </div>

          {/* Admin & Author actions: Uredi in Izbriši */}
          {canManage && (
            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={() => setIsEditModalOpen(true)}
                className="px-3 py-1.5 sm:px-3.5 sm:py-2 rounded-xl bg-surface-container-high hover:bg-surface-container text-xs sm:text-sm font-semibold text-on-surface flex items-center gap-1.5 transition-colors cursor-pointer border border-surface-container/60 shadow-2xs"
                title="Uredi objavo"
              >
                <Edit3 className="w-3.5 h-3.5 text-primary" />
                <span>Uredi</span>
              </button>
              <button
                type="button"
                onClick={handleDeletePost}
                disabled={isDeleting}
                className="p-2 rounded-xl text-outline hover:text-error hover:bg-error/10 transition-colors cursor-pointer border border-surface-container/60"
                title="Izbriši objavo"
                aria-label="Izbriši objavo"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </div>

        {/* Post Content Body */}
        <div className="p-4 sm:p-6 md:p-8 flex flex-col gap-6">
          {/* Detailed Description (moved below Action Buttons) */}
          <div className="flex flex-col gap-3">
            <div 
              className="font-body-lg text-sm md:text-base text-on-surface-variant leading-relaxed tiptap"
              dangerouslySetInnerHTML={{ __html: getCleanHtml(itemData.description || itemData.content || 'Ni dodatnega opisa za to objavo.') }}
            />
          </div>


          {target.type === 'deal' && (
            <div className="flex flex-col gap-3">
              <div className="p-4 sm:p-5 rounded-2xl bg-gradient-to-br from-primary/10 via-surface-container-low to-secondary/10 border border-primary/20 flex flex-col sm:flex-row items-center justify-between gap-4">
                {itemData.code && itemData.code.trim() ? (
                  <div className="flex items-center gap-2 bg-surface-container-lowest px-3 py-2 rounded-xl border border-primary/30 shadow-xs">
                    <span className="text-xs text-outline uppercase font-bold">Koda:</span>
                    <span className="font-mono font-bold text-sm text-primary select-all px-2 py-0.5 rounded bg-primary/10">
                      {itemData.code.trim()}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleCopyCode(itemData.code!.trim())}
                      className="p-1.5 rounded-lg text-outline hover:text-primary transition-colors cursor-pointer"
                      title="Kopiraj kodo za popust"
                      aria-label="Kopiraj kodo za popust"
                    >
                      {copiedCode ? <Check className="w-4 h-4 text-secondary" aria-hidden="true" /> : <Copy className="w-4 h-4" aria-hidden="true" />}
                    </button>
                    {copiedCode && <span className="text-xs font-bold text-secondary">Kopirano!</span>}
                  </div>
                ) : (
                  <div className="text-sm font-semibold text-on-surface flex items-center gap-2">
                    <Tag className="w-4 h-4 text-primary" />
                    <span>Ekskluzivna ponudba za obiskovalce portala</span>
                  </div>
                )}

                <a
                  href={itemData.link || 'https://www.google.com'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-md text-sm font-bold inline-flex items-center gap-2 transition-all shadow-sm shrink-0"
                >
                  <span>Uveljavi ugodnost</span>
                  <ExternalLink className="w-4 h-4" />
                </a>
              </div>
            </div>
          )}

          {target.type === 'event' && ((itemData.eventSchedule && itemData.eventSchedule.length > 0) || itemData.ticketUrl) && (
            <div className="flex flex-col gap-3">

              {/* Detailed Schedule & Hours section if repetitive dates or specific schedule slots exist */}
              {itemData.eventSchedule && itemData.eventSchedule.length > 0 && (
                <div className="p-4 rounded-2xl bg-surface-container-low border border-surface-container flex flex-col gap-3">
                  <div className="flex items-center justify-between border-b border-surface-container/60 pb-2">
                    <div className="flex items-center gap-2">
                      <div className="w-8 h-8 rounded-lg bg-primary/15 text-primary flex items-center justify-center">
                        <CalendarDays className="w-4 h-4" />
                      </div>
                      <div>
                        <h3 className="text-xs font-bold text-on-surface">Razpored terminov, ur &amp; lokacij dogodka</h3>
                        <p className="text-[11px] text-outline">
                          {itemData.eventSchedule.length > 1 
                            ? `Ta dogodek ima ${itemData.eventSchedule.length} razpisanih terminov/ponovitev` 
                            : 'Vsi razpisani termini, ure in prizorišča tega dogodka'}
                        </p>
                      </div>
                    </div>
                  </div>

                  {/* Event schedule slots stacked one above the other and sorted chronologically by date */}
                  {(() => {
                    const parseSlotTimestamp = (slot: any): number => {
                      if (!slot || !slot.date) return 0;
                      const str = String(slot.date).trim();
                      const timeStr = (slot.times && slot.times[0]) || slot.time || '';
                      const timeMatch = String(timeStr).match(/(\d{1,2}):(\d{2})/);
                      const hour = timeMatch ? parseInt(timeMatch[1], 10) : 0;
                      const minute = timeMatch ? parseInt(timeMatch[2], 10) : 0;

                      // 1. YYYY-MM-DD
                      const ymdMatch = str.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
                      if (ymdMatch) {
                        const y = parseInt(ymdMatch[1], 10);
                        const m = parseInt(ymdMatch[2], 10) - 1;
                        const d = parseInt(ymdMatch[3], 10);
                        return new Date(y, m, d, hour, minute).getTime();
                      }

                      // 2. DD.MM.YYYY
                      const dmyMatch = str.match(/^(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})/);
                      if (dmyMatch) {
                        const d = parseInt(dmyMatch[1], 10);
                        const m = parseInt(dmyMatch[2], 10) - 1;
                        const y = parseInt(dmyMatch[3], 10);
                        return new Date(y, m, d, hour, minute).getTime();
                      }

                      // 3. Fallback
                      const parsed = new Date(str);
                      return !isNaN(parsed.getTime()) ? parsed.getTime() : 0;
                    };

                    const sortedSlots = [...itemData.eventSchedule].sort((a: any, b: any) => {
                      return parseSlotTimestamp(a) - parseSlotTimestamp(b);
                    });

                    return (
                      <div className="flex flex-col gap-3">
                        {sortedSlots.map((slot: any, idx: number) => {
                          const dateObj = slot.date ? parseEventDateInfo(slot.date) : null;
                          const timesList = slot.times && slot.times.length > 0 
                            ? slot.times 
                            : (slot.time ? slot.time.split(',').map((t: string) => t.trim()).filter(Boolean) : []);
                          const slotLocation = slot.location?.trim() || itemData.location;

                          const slotDateYmd = slot.date ? (slot.date.match(/^\d{4}-\d{2}-\d{2}/) ? slot.date.match(/^\d{4}-\d{2}-\d{2}/)![0] : slot.date) : '';
                          const isNextSlot = Boolean(slotDateYmd && itemData.eventDate && (slotDateYmd === itemData.eventDate || itemData.eventDate.startsWith(slotDateYmd)));
                          const isPastSlot = Boolean(slotDateYmd && itemData.eventDate && slotDateYmd < itemData.eventDate);

                          return (
                            <div key={idx} className={`w-full p-3.5 rounded-xl border flex flex-col gap-2.5 shadow-xs transition-colors ${
                              isNextSlot 
                                ? 'bg-surface-container-lowest border-primary/40 ring-1 ring-primary/20' 
                                : 'bg-surface-container-lowest border-surface-container hover:border-surface-container-high'
                            }`}>
                          <div className="flex items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5 min-w-0">
                              {dateObj && (
                                <div className={`rounded-xl px-2.5 py-1 text-center min-w-[42px] border shrink-0 ${
                                  isNextSlot 
                                    ? 'bg-primary text-on-primary border-primary font-bold shadow-xs' 
                                    : 'bg-primary/10 text-primary border-primary/20'
                                }`}>
                                  <div className={`text-[9px] uppercase ${isNextSlot ? 'text-on-primary/90' : 'text-primary'}`}>{dateObj.month}</div>
                                  <div className={`text-sm font-black leading-none ${isNextSlot ? 'text-on-primary' : 'text-primary'}`}>{dateObj.day}</div>
                                </div>
                              )}
                              <div className="min-w-0">
                                <div className="text-xs font-bold text-on-surface truncate">
                                  {dateObj ? dateObj.fullDate : (slot.date || `Termin ${idx + 1}`)}
                                </div>
                                {slot.label && (
                                  <span className="text-[11px] font-semibold text-secondary block truncate">
                                    {slot.label}
                                  </span>
                                )}
                              </div>
                            </div>
                            {isNextSlot && (
                              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-primary/15 text-primary border border-primary/25 shrink-0 whitespace-nowrap">
                                Naslednji termin
                              </span>
                            )}
                            {isPastSlot && (
                              <span className="px-1.5 py-0.5 rounded text-[10px] text-outline bg-surface-container shrink-0 whitespace-nowrap">
                                Preteklo
                              </span>
                            )}
                          </div>

                          {/* Specific location for this date/show */}
                          {slot.location ? (
                            <div className="flex items-center gap-1.5 text-xs text-on-surface font-medium pt-1">
                              <MapPin className="w-3.5 h-3.5 text-secondary shrink-0" />
                              <span className="font-semibold text-on-surface">{slot.location}</span>
                            </div>
                          ) : itemData.location ? (
                            <div className="flex items-center gap-1.5 text-xs text-outline pt-1">
                              <MapPin className="w-3.5 h-3.5 text-outline shrink-0" aria-hidden="true" />
                              <span>{itemData.location}</span>
                            </div>
                          ) : null}

                          {timesList.length > 0 && (
                            <div className="flex items-center gap-1.5 flex-wrap pt-2 border-t border-surface-container/50">
                              <span className="text-[11px] text-outline flex items-center gap-1">
                                <Clock className="w-3 h-3 text-primary" />
                                <span>{timesList.length > 1 ? 'Ure:' : 'Ura:'}</span>
                              </span>
                              {timesList.map((tm: string, tIdx: number) => (
                                <span 
                                  key={tIdx} 
                                  className="px-2 py-0.5 rounded-md bg-surface-container font-mono text-xs font-bold text-on-surface"
                                >
                                  {tm}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                );
              })()}
                </div>
              )}

              {itemData.ticketUrl && (
                <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-xs">
                      <Ticket className="w-5 h-5" />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-on-surface">Vstopnice so na voljo na spletu</div>
                      <div className="text-[11px] text-on-surface-variant truncate max-w-sm">{itemData.ticketUrl}</div>
                    </div>
                  </div>
                  <a
                    href={itemData.ticketUrl.startsWith('http') ? itemData.ticketUrl : `https://${itemData.ticketUrl}`}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-white font-label-md text-xs font-bold inline-flex items-center gap-2 transition-all shadow-xs shrink-0 cursor-pointer"
                  >
                    <span>Nakup vstopnic</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}
            </div>
          )}

          {target.type === 'ad' && (
            <div className="flex flex-col gap-3">
              {((itemData as any).isExternalEmbed || (itemData as any).externalUrl) && (
                <ExternalSourceDetailEmbed
                  type="ad"
                  title={itemData.title}
                  description={itemData.description}
                  image={itemData.image}
                  price={itemData.price}
                  isExternalEmbed={(itemData as any).isExternalEmbed}
                  externalUrl={(itemData as any).externalUrl}
                  sourceName={(itemData as any).sourceName}
                  sourceDomain={(itemData as any).sourceDomain}
                  sourceFavicon={(itemData as any).sourceFavicon}
                  fetchedAt={(itemData as any).fetchedAt}
                />
              )}

              <div className="p-4 rounded-2xl bg-amber-500/10 border border-amber-500/30 flex items-start gap-3 text-xs text-amber-950 dark:text-amber-200">
                <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <strong className="font-bold">Nasvet za varen nakup:</strong>
                  <p className="mt-0.5 text-on-surface-variant">
                    Pred nakupom priporočamo osebni ogled in preizkus artikla. Nikoli ne nakazujte celotnega zneska vnaprej neznanim osebam brez potrdila ali varnih plačilnih metod.
                  </p>
                </div>
              </div>
            </div>
          )}

          {target.type === 'deal' && ((itemData as any).isExternalEmbed || (itemData as any).externalUrl) && (
            <ExternalSourceDetailEmbed
              type="deal"
              title={itemData.title}
              description={itemData.description}
              image={itemData.image}
              price={itemData.newPrice || itemData.discount || itemData.price}
              isExternalEmbed={(itemData as any).isExternalEmbed}
              externalUrl={(itemData as any).externalUrl || itemData.link}
              sourceName={(itemData as any).sourceName}
              sourceDomain={(itemData as any).sourceDomain}
              sourceFavicon={(itemData as any).sourceFavicon}
              fetchedAt={(itemData as any).fetchedAt}
            />
          )}

          {(target.type === 'blog' || target.type === 'event') && ((itemData as any).isExternalEmbed || (itemData as any).externalUrl) && !itemData.embedCode && (
            <ExternalSourceDetailEmbed
              type={target.type === 'event' ? 'event' : 'blog'}
              title={itemData.title}
              description={itemData.description}
              image={itemData.image}
              isExternalEmbed={(itemData as any).isExternalEmbed}
              externalUrl={(itemData as any).externalUrl}
              sourceName={(itemData as any).sourceName}
              sourceDomain={(itemData as any).sourceDomain}
              sourceFavicon={(itemData as any).sourceFavicon}
              fetchedAt={(itemData as any).fetchedAt}
            />
          )}

          {/* Embedded Social Media, Video, or External Link via EmbedContentRenderer (auto-extracts og:image if no DB image) */}
          {itemData.embedCode && !((target.type === 'ad' || target.type === 'deal') && isGenericExternalUrl(itemData.embedCode)) && (
            <div className="flex flex-col gap-2.5 pt-4 border-t border-surface-container-low">
              <h3 className="font-headline-sm text-sm font-bold text-on-surface flex items-center gap-2">
                <span>Vdelana vsebina / Družbena omrežja</span>
              </h3>
              <EmbedContentRenderer
                embedCode={itemData.embedCode}
                embedOrientation={itemData.embedOrientation}
                dbImage={hasStoredRealImage ? (itemData.image || (Array.isArray(itemData.images) ? itemData.images[0] : '')) : undefined}
                externalUrl={(itemData as any).externalUrl}
                sourceName={(itemData as any).sourceName}
                sourceDomain={(itemData as any).sourceDomain}
                sourceFavicon={(itemData as any).sourceFavicon}
                title={itemData.title}
                preResolvedMeta={resolvedExternalMeta}
                sanitizeHtml={getCleanHtml}
              />
            </div>
          )}

          {/* Attached Files from Firebase Storage */}
          {itemData.attachments && Array.isArray(itemData.attachments) && itemData.attachments.length > 0 && (
            <div className="flex flex-col gap-2.5 pt-4 border-t border-surface-container-low">
              <h3 className="font-headline-sm text-sm font-bold text-on-surface flex items-center gap-2">
                <Paperclip className="w-4 h-4 text-primary" />
                <span>Priložene datoteke ({itemData.attachments.length})</span>
              </h3>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {itemData.attachments.map((att: any, idx: number) => (
                  <a
                    key={`post-att-${idx}-${att.name || idx}`}
                    href={att.url}
                    target={typeof att.url === 'string' && att.url.startsWith('data:') ? undefined : '_blank'}
                    rel="noopener noreferrer"
                    download={att.name}
                    className="flex items-center justify-between gap-3 p-3 rounded-xl bg-surface-container-low hover:bg-surface-container border border-surface-container hover:border-primary/40 transition-colors group"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
                        <FileText className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-on-surface truncate group-hover:text-primary transition-colors">
                          {att.name || 'Priložena datoteka'}
                        </div>
                        {typeof att.size === 'number' && att.size > 0 && (
                          <div className="text-[11px] text-outline">
                            {formatBytesSlovenian(att.size)}
                          </div>
                        )}
                      </div>
                    </div>
                    <div className="flex items-center gap-1 text-xs font-semibold text-primary shrink-0">
                      <Download className="w-4 h-4" />
                      <span className="hidden sm:inline">Prenesi</span>
                    </div>
                  </a>
                ))}
              </div>
            </div>
          )}

          {/* Tags & Metadata - Linkable tags across all categories (mali oglasi, dogodki, blog, akcije) */}
          {(() => {
            const normalizedItemTags = parseTags(itemData.tags);
            if (normalizedItemTags.length === 0) return null;
            return (
              <div className="flex flex-wrap items-center gap-2 pt-4 border-t border-surface-container-low text-xs">
                <span className="text-outline font-semibold flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-primary/80" />
                  <span>Oznake:</span>
                </span>
                {normalizedItemTags.map((cleanTag, idx) => {
                  const tagHref = buildTagUrl(cleanTag);
                  return (
                    <a
                      key={`${cleanTag}-${idx}`}
                      href={tagHref}
                      onClick={(e) => {
                        e.preventDefault();
                        handleTagClick(cleanTag);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-primary/10 text-primary hover:bg-primary hover:text-on-primary border border-primary/15 font-medium transition-colors cursor-pointer inline-flex items-center gap-1"
                      title={`Prikaži vse objave z oznako #${cleanTag}`}
                    >
                      <span>#{cleanTag}</span>
                    </a>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </article>

      {/* Discussion & Comments Section with Up-vote & Down-vote */}
      <CommentSection
        targetId={itemData.id || target.id}
        targetType={target.type}
        targetTitle={itemData.title || ''}
        targetAuthorId={itemData.authorId || (itemData as any).userId}
        allowVoting={true}
        onVoteComment={handleVoteComment}
        onAuthorClick={onAuthorClick}
        onViewChange={onViewChange}
      />

      {/* Suggested & Related Posts Section */}
      {(target.type === 'blog' || target.type === 'post') ? (
        /* Dedicated Related Articles Section for Blog Posts (suggests 3-4 posts from the same category) */
        <section 
          id="related-articles-section"
          className="bg-surface-container-lowest rounded-2xl p-4 sm:p-6 border border-surface-container/60 shadow-sm flex flex-col gap-5"
        >
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2 border-b border-surface-container-low pb-3.5">
            <div className="flex items-start gap-3 min-w-0">
              <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0 mt-0.5">
                <BookOpen className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <span className="text-[11px] font-bold uppercase tracking-wider text-primary block mb-0.5">
                  {itemData.categoryName || resolveBlogCategory(itemData).name}
                </span>
                <h3 className="font-headline-md text-base sm:text-lg font-bold text-on-surface leading-tight">
                  Sorodne objave
                </h3>
                <p className="text-xs text-on-surface-variant mt-0.5">
                  Priporočeni članki iz iste kategorije za nadaljnje branje
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const catName = itemData.categoryName || resolveBlogCategory(itemData).name;
                onSearchChange?.(buildSearchQuery('blog', catName));
                onViewChange('blog');
                scrollToPageTop();
              }}
              className="text-xs text-primary font-bold hover:underline inline-flex items-center gap-1 cursor-pointer self-start sm:self-end shrink-0 whitespace-nowrap"
              title={`Prikaži vse članke v kategoriji ${itemData.categoryName || resolveBlogCategory(itemData).name}`}
            >
              <span>Vsi članki v kategoriji</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {relatedArticles.map((article, idx) => {
              const postUrl = buildPostUrl({
                type: 'blog',
                id: article.id,
                title: article.title,
                categoryName: article.categoryName,
                category: article.categoryId
              });
              const externalTargetUrl = getExternalSourceUrl({
                postEntryType: (article as any).postEntryType,
                embedCode: (article as any).embedCode,
                isExternalEmbed: (article as any).isExternalEmbed,
                externalUrl: (article as any).externalUrl,
                sourceName: (article as any).sourceName,
                sourceDomain: (article as any).sourceDomain,
              });
              const plainTitle = getPlainTextSnippet(article.title);
              const plainDescription = getPlainTextSnippet(article.description);

              return (
                <a
                  key={`rel-art-${article.id}-${idx}`}
                  id={`related-article-${article.id}`}
                  href={externalTargetUrl || postUrl}
                  target={externalTargetUrl ? '_blank' : undefined}
                  rel={externalTargetUrl ? 'noopener noreferrer' : undefined}
                  onClick={
                    externalTargetUrl
                      ? undefined
                      : (e) => {
                          e.preventDefault();
                          scrollToPageTop();
                          onNavigatePost({ type: 'blog', id: article.id });
                        }
                  }
                  className="group flex flex-col bg-surface-container-low/40 hover:bg-surface-container-low rounded-2xl border border-surface-container/70 hover:border-primary/40 transition-all duration-300 ease-out overflow-hidden shadow-2xs hover:shadow-md cursor-pointer"
                  title={externalTargetUrl ? `Odpri izvirni vir: ${plainTitle}` : plainTitle}
                >
                  {/* Thumbnail container */}
                  <div className="relative aspect-16/9 w-full overflow-hidden bg-surface-container">
                    <DetailCardThumbnail
                      image={article.image}
                      externalUrl={(article as any).externalUrl}
                      title={plainTitle}
                      postType="blog"
                      sourceDomain={(article as any).sourceDomain}
                      sourceName={(article as any).sourceName}
                    />
                  </div>

                  {/* Content */}
                  <div className="p-4 flex-1 flex flex-col gap-2 min-w-0">
                    <div className="flex items-center gap-2 text-[11px] font-semibold text-primary min-w-0">
                      <span className="uppercase tracking-wide truncate">{article.categoryName}</span>
                      {article.date && (
                        <>
                          <span className="text-outline" aria-hidden="true">·</span>
                          <span className="text-on-surface-variant font-normal shrink-0">{article.date}</span>
                        </>
                      )}
                    </div>

                    <h4 className="font-bold text-sm sm:text-[15px] text-on-surface line-clamp-2 group-hover:text-primary transition-colors leading-snug">
                      {plainTitle}
                    </h4>

                    {plainDescription && (
                      <p className="text-xs text-on-surface-variant line-clamp-2 leading-relaxed">
                        {plainDescription}
                      </p>
                    )}

                    <div className="mt-auto pt-3 border-t border-surface-container/50 flex items-center justify-between gap-3 text-xs">
                      <div className="flex items-center gap-2 min-w-0 flex-1 overflow-hidden">
                        <UserAvatar
                          src={article.authorAvatar}
                          name={article.author}
                          size="xs"
                          className="w-5 h-5 shrink-0 ring-1 ring-black/5 text-[9px]"
                        />
                        <span className="truncate text-xs font-medium text-on-surface-variant">
                          {article.author || 'Portalko avtor'}
                        </span>
                      </div>
                      <span className="font-bold text-primary text-xs inline-flex items-center gap-1 shrink-0 whitespace-nowrap group-hover:underline">
                        <span>Preberi</span>
                        <ArrowRight className="w-3.5 h-3.5 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        </section>
      ) : (
        /* Related section for Deals, Events, and Ads (suggests 3-4 other posts from the same category) */
        <section 
          id="related-posts-section"
          className="bg-surface-container-lowest rounded-2xl p-4 sm:p-6 border border-surface-container/60 shadow-sm flex flex-col gap-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-surface-container-low pb-3">
            <div className="flex items-center gap-2.5">
              <div className={`p-2 rounded-xl shrink-0 ${
                target.type === 'deal' ? 'bg-amber-500/10 text-amber-600' :
                target.type === 'event' ? 'bg-secondary/10 text-secondary' :
                'bg-primary/10 text-primary'
              }`}>
                {target.type === 'deal' ? <Sparkles className="w-5 h-5" /> :
                 target.type === 'event' ? <Calendar className="w-5 h-5" /> :
                 <Tag className="w-5 h-5" />}
              </div>
              <div>
                <h3 className="font-headline-md text-base sm:text-lg font-bold text-on-surface flex flex-wrap items-center gap-2">
                  <span>
                    {target.type === 'deal'
                      ? 'Sorodne ugodnosti & akcije'
                      : target.type === 'event'
                      ? 'Sorodni dogodki'
                      : 'Sorodni mali oglasi'}
                  </span>
                  {(itemData.categoryName || feedCategoryName) && (
                    <span className={`text-xs font-semibold px-2.5 py-0.5 rounded-full border ${
                      target.type === 'deal' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20' :
                      target.type === 'event' ? 'bg-secondary/10 text-secondary border-secondary/20' :
                      'bg-primary/10 text-primary border-primary/20'
                    }`}>
                      {itemData.categoryName || feedCategoryName}
                    </span>
                  )}
                </h3>
                <p className="text-xs text-on-surface-variant">
                  {target.type === 'deal'
                    ? 'Priporočeni prihranki in ponudbe iz iste kategorije'
                    : target.type === 'event'
                    ? 'Prihajajoči dogodki in prireditve iz iste kategorije'
                    : 'Podobne ponudbe in oglasi iz iste kategorije'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => {
                const targetView = target.type === 'deal' ? 'deals' : target.type === 'event' ? 'events' : 'ads';
                const catName = itemData.categoryName || feedCategoryName;
                if (catName) {
                  onSearchChange?.(buildSearchQuery(target.type as SearchCategory, catName));
                }
                onViewChange(targetView);
                scrollToPageTop();
              }}
              className="text-xs text-primary font-bold hover:underline flex items-center gap-1 cursor-pointer self-start sm:self-auto"
            >
              <span>
                {target.type === 'deal' ? 'Vse ugodnosti' : target.type === 'event' ? 'Vsi dogodki' : 'Vsi mali oglasi'}
              </span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {target.type === 'deal' && relatedDeals.map((deal, idx) => {
              const plainTitle = getPlainTextSnippet(deal.title);
              const dealUrl = buildPostUrl({
                type: 'deal',
                id: deal.id,
                title: plainTitle,
                categoryName: deal.categoryName,
                category: deal.category
              });

              const externalTargetUrl = getExternalSourceUrl({
                postEntryType: (deal as any).postEntryType,
                embedCode: (deal as any).embedCode,
                isExternalEmbed: (deal as any).isExternalEmbed,
                externalUrl: (deal as any).externalUrl,
                dealLink: (deal as any).link || (deal as any).dealLink,
                sourceName: (deal as any).sourceName,
                sourceDomain: (deal as any).sourceDomain,
              });

              return (
                <a
                  key={`rel-deal-${deal.id}-${idx}`}
                  href={externalTargetUrl || dealUrl}
                  target={externalTargetUrl ? '_blank' : undefined}
                  rel={externalTargetUrl ? 'noopener noreferrer' : undefined}
                  onClick={
                    externalTargetUrl
                      ? undefined
                      : (e) => {
                          e.preventDefault();
                          scrollToPageTop();
                          onNavigatePost({ type: 'deal', id: deal.id });
                        }
                  }
                  className="group flex flex-col bg-surface-container-low/50 hover:bg-surface-container-low rounded-2xl border border-surface-container/70 hover:border-amber-500/40 transition-all duration-200 overflow-hidden shadow-2xs hover:shadow-md cursor-pointer"
                  title={externalTargetUrl ? `Odpri izvirno ugodnost: ${plainTitle}` : plainTitle}
                >
                  <div className="relative aspect-16/10 w-full overflow-hidden bg-surface-container">
                    <DetailCardThumbnail
                      image={deal.image}
                      externalUrl={(deal as any).externalUrl}
                      title={plainTitle}
                      postType="deal"
                      sourceDomain={(deal as any).sourceDomain}
                      sourceName={(deal as any).sourceName}
                    />
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col gap-1.5">
                    <h4 className="font-bold text-xs sm:text-sm text-on-surface line-clamp-2 group-hover:text-primary transition-colors leading-snug">
                      {plainTitle}
                    </h4>
                    <div className="mt-auto pt-2 border-t border-surface-container/50 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1 text-[11px] text-outline min-w-0 flex-1 overflow-hidden">
                        <Store className="w-3.5 h-3.5 text-outline shrink-0" />
                        <span className="truncate font-medium">{deal.partner}</span>
                      </div>
                      <span className="font-bold text-primary text-xs inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap group-hover:underline">
                        <span>Odpri</span>
                        <ArrowRight className="w-3 h-3 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </a>
              );
            })}

            {target.type === 'event' && relatedEvents.map((evt, idx) => {
              const plainTitle = getPlainTextSnippet(evt.title);
              const eventUrl = buildPostUrl({
                type: 'event',
                id: evt.id,
                title: plainTitle,
                categoryName: evt.categoryName,
                category: evt.category
              });

              const externalTargetUrl = getExternalSourceUrl({
                postEntryType: (evt as any).postEntryType,
                embedCode: (evt as any).embedCode,
                isExternalEmbed: (evt as any).isExternalEmbed,
                externalUrl: (evt as any).externalUrl,
                link: (evt as any).ticketUrl,
              });

              return (
                <a
                  key={`rel-evt-${evt.id}-${idx}`}
                  href={externalTargetUrl || eventUrl}
                  target={externalTargetUrl ? '_blank' : undefined}
                  rel={externalTargetUrl ? 'noopener noreferrer' : undefined}
                  onClick={
                    externalTargetUrl
                      ? undefined
                      : (e) => {
                          e.preventDefault();
                          scrollToPageTop();
                          onNavigatePost({ type: 'event', id: evt.id });
                        }
                  }
                  className="group flex flex-col bg-surface-container-low/50 hover:bg-surface-container-low rounded-2xl border border-surface-container/70 hover:border-secondary/40 transition-all duration-200 overflow-hidden shadow-2xs hover:shadow-md cursor-pointer"
                  title={externalTargetUrl ? `Odpri izvirni dogodek: ${plainTitle}` : plainTitle}
                >
                  <div className="relative aspect-16/10 w-full overflow-hidden bg-surface-container">
                    <DetailCardThumbnail
                      image={evt.image}
                      externalUrl={(evt as any).externalUrl}
                      title={plainTitle}
                      postType="event"
                    />
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col gap-1.5">
                    <h4 className="font-bold text-xs sm:text-sm text-on-surface line-clamp-2 group-hover:text-primary transition-colors leading-snug">
                      {plainTitle}
                    </h4>
                    <div className="mt-auto pt-2 border-t border-surface-container/50 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1 text-[11px] text-outline min-w-0 flex-1 overflow-hidden">
                        <MapPin className="w-3.5 h-3.5 text-secondary shrink-0" />
                        <span className="truncate">{evt.city || evt.location}</span>
                      </div>
                    </div>
                  </div>
                </a>
              );
            })}

            {target.type === 'ad' && relatedAds.map((ad, idx) => {
              const plainTitle = getPlainTextSnippet(ad.title);
              const adUrl = buildPostUrl({
                type: 'ad',
                id: ad.id,
                title: plainTitle,
                categoryName: ad.categoryName,
                category: ad.category
              });

              const externalTargetUrl = getExternalSourceUrl({
                postEntryType: (ad as any).postEntryType,
                embedCode: (ad as any).embedCode,
                isExternalEmbed: (ad as any).isExternalEmbed,
                externalUrl: (ad as any).externalUrl,
                sourceName: (ad as any).sourceName,
                sourceDomain: (ad as any).sourceDomain,
              });

              return (
                <a
                  key={`rel-ad-${ad.id}-${idx}`}
                  href={externalTargetUrl || adUrl}
                  target={externalTargetUrl ? '_blank' : undefined}
                  rel={externalTargetUrl ? 'noopener noreferrer' : undefined}
                  onClick={
                    externalTargetUrl
                      ? undefined
                      : (e) => {
                          e.preventDefault();
                          scrollToPageTop();
                          onNavigatePost({ type: 'ad', id: ad.id });
                        }
                  }
                  className="group flex flex-col bg-surface-container-low/50 hover:bg-surface-container-low rounded-2xl border border-surface-container/70 hover:border-primary/40 transition-all duration-200 overflow-hidden shadow-2xs hover:shadow-md cursor-pointer"
                  title={externalTargetUrl ? `Odpri izvirni oglas: ${plainTitle}` : plainTitle}
                >
                  <div className="relative aspect-16/10 w-full overflow-hidden bg-surface-container">
                    <DetailCardThumbnail
                      image={ad.image}
                      externalUrl={(ad as any).externalUrl}
                      title={plainTitle}
                      postType="ad"
                      sourceDomain={(ad as any).sourceDomain}
                      sourceName={(ad as any).sourceName}
                    />
                    {ad.price && (
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded-lg bg-emerald-600 text-white text-[10px] font-bold shadow-xs">
                        {ad.price}
                      </span>
                    )}
                    {ad.categoryName && (
                      <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-black/65 backdrop-blur-xs text-white text-[10px] font-medium">
                        {ad.categoryName}
                      </span>
                    )}
                  </div>
                  <div className="p-3.5 flex-1 flex flex-col gap-1.5">
                    <h4 className="font-bold text-xs sm:text-sm text-on-surface line-clamp-2 group-hover:text-primary transition-colors leading-snug">
                      {plainTitle}
                    </h4>
                    <div className="mt-auto pt-2 border-t border-surface-container/50 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1 text-[11px] text-outline min-w-0 flex-1 overflow-hidden">
                        <MapPin className="w-3.5 h-3.5 text-outline shrink-0" />
                        <span className="truncate">{ad.location}</span>
                      </div>
                      <span className="font-bold text-primary text-xs inline-flex items-center gap-0.5 shrink-0 whitespace-nowrap group-hover:underline">
                        <span>Odpri</span>
                        <ArrowRight className="w-3 h-3 shrink-0 group-hover:translate-x-0.5 transition-transform" />
                      </span>
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* From Same Author Section (suggests 3-4 other posts from the same author) */}
      {authorPosts.length > 0 && (
        <section 
          id="author-posts-section"
          className="bg-surface-container-lowest rounded-2xl p-4 sm:p-6 border border-surface-container/60 shadow-sm flex flex-col gap-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-surface-container-low pb-3">
            <div className="flex items-center gap-2.5">
              <div className="p-2 rounded-xl bg-primary/10 text-primary shrink-0">
                <User className="w-5 h-5" />
              </div>
              <div>
                <h3 className="font-headline-md text-base sm:text-lg font-bold text-on-surface flex flex-wrap items-center gap-2">
                  <span>Od istega avtorja</span>
                  <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-primary/10 text-primary border border-primary/20 inline-flex items-center gap-1">
                    <span>{authorDisplayName}</span>
                    {isAuthorVerified && (
                      <VerifiedBadge size="xs" />
                    )}
                  </span>
                </h3>
                <p className="text-xs text-on-surface-variant">
                  Druge objave, novice in prispevki avtorja {authorDisplayName}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-3 flex-wrap self-start sm:self-auto">
              <FollowAuthorButton
                authorId={authorId}
                authorName={authorDisplayName}
                authorAvatar={authorAvatar}
                showFollowerCount={false}
                compact={true}
              />
              <button
                type="button"
                onClick={() => {
                  if (onAuthorClick) {
                    onAuthorClick({
                      id: authorId,
                      name: authorDisplayName,
                      avatar: (authorAvatar && !isDummyAvatar(authorAvatar)) ? authorAvatar : undefined,
                      role: authorRole,
                      fromPostTarget: target
                    });
                  } else {
                    onViewChange('profile');
                  }
                  scrollToPageTop();
                }}
                className="text-xs text-primary font-bold hover:underline flex items-center gap-1 cursor-pointer"
                title={`Prikaži vse objave avtorja ${authorDisplayName}`}
              >
                <span>Vse objave avtorja</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {authorPosts.map((post, idx) => {
              const plainPostTitle = getPlainTextSnippet(post.title);
              const plainPostDescription = getPlainTextSnippet(post.description);
              const postUrl = buildPostUrl({
                type: post.type,
                id: post.id,
                title: plainPostTitle,
                categoryName: post.categoryName,
                category: post.categoryId || post.categoryName
              });

              const externalTargetUrl = getExternalSourceUrl({
                postEntryType: (post as any).postEntryType,
                embedCode: (post as any).embedCode,
                isExternalEmbed: (post as any).isExternalEmbed,
                externalUrl: post.externalUrl,
                sourceName: post.sourceName,
                sourceDomain: post.sourceDomain,
              });

              return (
                <a
                  key={`author-post-${post.id}-${idx}`}
                  id={`author-post-${post.id}`}
                  href={externalTargetUrl || postUrl}
                  target={externalTargetUrl ? '_blank' : undefined}
                  rel={externalTargetUrl ? 'noopener noreferrer' : undefined}
                  onClick={
                    externalTargetUrl
                      ? undefined
                      : (e) => {
                          e.preventDefault();
                          scrollToPageTop();
                          onNavigatePost({ type: post.type, id: post.id });
                        }
                  }
                  className="group flex flex-col bg-surface-container-low/50 hover:bg-surface-container-low rounded-2xl border border-surface-container/70 hover:border-primary/40 transition-all duration-200 overflow-hidden shadow-2xs hover:shadow-md cursor-pointer"
                  title={externalTargetUrl ? `Odpri izvirni vir: ${plainPostTitle}` : plainPostTitle}
                >
                  {/* Thumbnail container */}
                  <div className="relative aspect-16/10 w-full overflow-hidden bg-surface-container">
                    <DetailCardThumbnail
                      image={post.image}
                      externalUrl={post.externalUrl}
                      title={plainPostTitle}
                      postType={post.type}
                      sourceDomain={post.sourceDomain}
                      sourceName={post.sourceName}
                    />
                  </div>

                  {/* Content */}
                  <div className="p-3.5 flex-1 flex flex-col gap-1.5">
                    <h4 className="font-bold text-xs sm:text-sm text-on-surface line-clamp-2 group-hover:text-primary transition-colors leading-snug">
                      {plainPostTitle}
                    </h4>
                    {plainPostDescription && (
                      <p className="text-[11px] text-on-surface-variant line-clamp-2 leading-relaxed">
                        {plainPostDescription}
                      </p>
                    )}

                    <div className="mt-auto pt-2 border-t border-surface-container/50 flex items-center justify-between gap-2 text-xs">
                      <div className="flex items-center gap-1.5 text-on-surface-variant min-w-0 flex-1 overflow-hidden">
                        {post.location ? (
                          <div className="flex items-center gap-1 text-[11px] text-outline min-w-0 w-full">
                            <MapPin className="w-3.5 h-3.5 text-outline shrink-0" />
                            <span className="truncate">{post.location}</span>
                          </div>
                        ) : post.date ? (
                          <span className="text-[11px] text-outline truncate">{post.date}</span>
                        ) : (
                          <span className="text-[11px] text-outline truncate">{authorDisplayName}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </a>
              );
            })}
          </div>
        </section>
      )}

      {/* Fullscreen Photo Gallery Lightbox */}
      {isLightboxOpen && postImages.length > 0 && (
        <div 
          id="post-carousel-lightbox"
          role="dialog"
          aria-modal="true"
          aria-label="Celozaslonski pregledovalnik fotografij"
          className="fixed inset-0 z-50 bg-black/95 backdrop-blur-md flex flex-col justify-between p-4 sm:p-6 select-none animate-in fade-in duration-200"
          onClick={() => setIsLightboxOpen(false)}
        >
          {/* Lightbox Header Bar */}
          <div 
            className="w-full max-w-6xl mx-auto flex items-center justify-between text-white z-10 py-1"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-3 truncate max-w-[80%]">
              <span className="px-2.5 py-1 rounded-lg bg-white/15 text-xs font-bold font-label-caps border border-white/15 shadow-xs">
                {activeImageIndex + 1} / {postImages.length}
              </span>
              <h2 className="text-sm sm:text-base font-semibold truncate text-white/90">
                {itemData.title}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              <a
                href={postImages[activeImageIndex]}
                target="_blank"
                rel="noopener noreferrer"
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer border border-white/15"
                title="Odpri izvirno fotografijo v polni ločljivosti v novem zavihku"
                aria-label="Odpri v novem zavihku"
              >
                <ExternalLink className="w-5 h-5" />
              </a>
              <button
                type="button"
                id="btn-post-lightbox-close"
                onClick={() => setIsLightboxOpen(false)}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer border border-white/15"
                title="Zapri galerijo (Esc)"
                aria-label="Zapri galerijo"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Lightbox Main Image Display & Navigation Arrows */}
          <div 
            className="relative w-full max-w-6xl mx-auto flex-1 flex items-center justify-center my-2 sm:my-4"
            onClick={(e) => e.stopPropagation()}
          >
            {postImages.length > 1 && (
              <button
                type="button"
                id="btn-post-lightbox-prev"
                onClick={handlePrevImage}
                className="absolute left-2 sm:left-4 z-20 p-3 rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/20 shadow-xl transition-all hover:scale-110 active:scale-95 cursor-pointer"
                aria-label="Prejšnja fotografija"
                title="Prejšnja fotografija (Puščica levo)"
              >
                <ChevronLeft className="w-6 h-6" />
              </button>
            )}

            <img
              src={postImages[activeImageIndex]}
              alt={`${itemData.title} – fotografija ${activeImageIndex + 1}`}
              referrerPolicy="no-referrer"
              className="max-h-[80vh] sm:max-h-[85vh] max-w-full w-auto h-auto object-contain rounded-xl shadow-2xl select-none"
            />

            {postImages.length > 1 && (
              <button
                type="button"
                id="btn-post-lightbox-next"
                onClick={handleNextImage}
                className="absolute right-2 sm:right-4 z-20 p-3 rounded-full bg-black/60 hover:bg-black/90 text-white border border-white/20 shadow-xl transition-all hover:scale-110 active:scale-95 cursor-pointer"
                aria-label="Naslednja fotografija"
                title="Naslednja fotografija (Puščica desno)"
              >
                <ChevronRight className="w-6 h-6" />
              </button>
            )}
          </div>

          {/* Lightbox Thumbnail Filmstrip */}
          {postImages.length > 1 && (
            <div 
              className="w-full max-w-4xl mx-auto flex items-center justify-center gap-2 overflow-x-auto py-2 z-10 scrollbar-thin"
              onClick={(e) => e.stopPropagation()}
            >
              {postImages.map((imgUrl, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveImageIndex(idx)}
                  className={`w-14 h-10 sm:w-18 sm:h-12 rounded-lg overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                    idx === activeImageIndex 
                      ? 'border-primary ring-2 ring-primary/40 scale-105 shadow-md' 
                      : 'border-white/20 opacity-50 hover:opacity-90'
                  }`}
                  aria-label={`Prikaži sliko ${idx + 1}`}
                >
                  <img 
                    src={imgUrl} 
                    alt={`Miniatura ${idx + 1}`} 
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover" 
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Admin / Author Edit Modal */}
      {isEditModalOpen && (
        <EditPostModal
          isOpen={isEditModalOpen}
          onClose={() => setIsEditModalOpen(false)}
          item={editableItem}
          onSaved={() => {
            setIsEditModalOpen(false);
            fetchDocumentById(target.id, target.type)
              .then((res) => {
                if (res?.data && (res.data.title || res.data.content || res.data.description)) {
                  setDirectItem(res as { type: PostDetailType; data: any });
                }
              })
              .catch(() => {});
          }}
        />
      )}

      {/* Share Modal */}
      {isShareModalOpen && (
        <ShareModal
          isOpen={isShareModalOpen}
          onClose={() => setIsShareModalOpen(false)}
          id={itemData.id}
          type={target.type}
          title={postOgMetadata?.rawItemTitle || itemData.title}
          description={postOgMetadata?.ogDescription || itemData.description || itemData.content}
          imageUrl={postOgMetadata?.image || itemData.image || (postImages && postImages[0])}
          category={itemData.categoryName || feedCategoryName}
          author={authorDisplayName}
          price={itemData.price || itemData.discount}
          location={itemData.location || itemData.region}
          discount={itemData.discount}
          date={itemData.date || itemData.eventDate}
        />
      )}

      {/* AMP Info & Quick Share Modal */}
      {isAmpModalOpen && (
        <div 
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setIsAmpModalOpen(false)}
        >
          <div 
            role="dialog"
            aria-modal="true"
            aria-labelledby="amp-info-modal-title"
            className="bg-surface-container-lowest rounded-2xl max-w-lg w-full p-5 sm:p-6 shadow-2xl border border-surface-container flex flex-col gap-4"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-surface-container">
              <div className="flex items-center gap-2">
                <span className="p-2 rounded-xl bg-amber-500/10 text-amber-600 border border-amber-500/30">
                  <Zap className="w-5 h-5 fill-amber-500" aria-hidden="true" />
                </span>
                <div>
                  <h2 id="amp-info-modal-title" className="font-bold text-base text-on-surface">Accelerated Mobile Pages (AMP)</h2>
                  <p className="text-xs text-outline">Optimizacija za hitro nalaganje med Googlovimi mobilnimi zadetki</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setIsAmpModalOpen(false)}
                aria-label="Zapri okno"
                className="p-1 rounded-lg hover:bg-surface-container text-outline hover:text-on-surface transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            <div className="p-3.5 bg-amber-500/10 border border-amber-500/20 rounded-xl text-xs text-on-surface flex flex-col gap-2">
              <div className="flex items-center gap-2 font-bold text-amber-800 dark:text-amber-300">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" aria-hidden="true" />
                <span>AMP oznaka je aktivna v HTML glavi (&lt;link rel="amphtml"&gt;)</span>
              </div>
              <p className="text-on-surface-variant text-[11px] leading-relaxed">
                Ta članek je pripravljen za Googlovo mobilno predpomnjenje (AMP Cache). Iskalnik Google mobilnim uporabnikom samodejno ponudi bliskovito hitro različico z značko strele ⚡.
              </p>
            </div>

            <div className="flex flex-col gap-1.5">
              <label htmlFor="amp-direct-url-input" className="text-xs font-semibold text-on-surface">Neposredna AMP povezava:</label>
              <div className="flex items-center gap-2">
                <input 
                  id="amp-direct-url-input"
                  type="text" 
                  readOnly 
                  value={buildAmpUrl({
                    id: itemData.id,
                    type: target.type,
                    title: itemData.title,
                    category: itemData.category,
                    categoryName: itemData.categoryName,
                    subcategory: itemData.subcategory,
                    subcategoryName: itemData.subcategoryName,
                  })}
                  className="flex-1 px-3 py-2 text-xs rounded-xl border border-surface-container bg-surface-container-low text-on-surface font-mono select-all focus:outline-none"
                />
                <button
                  type="button"
                  onClick={async () => {
                    const url = buildAmpUrl({
                      id: itemData.id,
                      type: target.type,
                      title: itemData.title,
                      category: itemData.category,
                      categoryName: itemData.categoryName,
                      subcategory: itemData.subcategory,
                      subcategoryName: itemData.subcategoryName,
                    });
                    await navigator.clipboard.writeText(url);
                    setCopiedAmpModalUrl(true);
                    setTimeout(() => setCopiedAmpModalUrl(false), 2000);
                  }}
                  className="px-3 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold flex items-center gap-1.5 hover:bg-primary-dim transition-colors cursor-pointer shrink-0"
                >
                  {copiedAmpModalUrl ? <Check className="w-3.5 h-3.5" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedAmpModalUrl ? 'Kopirano' : 'Kopiraj'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row items-center gap-2 pt-2 border-t border-surface-container">
              <button
                type="button"
                onClick={() => {
                  setIsAmpModalOpen(false);
                  setIsAmpActive(true);
                }}
                className="w-full sm:flex-1 py-2.5 px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 shadow-sm transition-all cursor-pointer"
              >
                <Zap className="w-4 h-4 fill-slate-950" />
                <span>Ogled AMP mobilne strani</span>
              </button>
              <a
                href={`https://validator.ampproject.org/#url=${encodeURIComponent(buildAmpUrl({
                  id: itemData.id,
                  type: target.type,
                  title: itemData.title,
                  category: itemData.category,
                  categoryName: itemData.categoryName,
                  subcategory: itemData.subcategory,
                  subcategoryName: itemData.subcategoryName,
                }))}`}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:w-auto py-2.5 px-3 rounded-xl bg-surface-container-high hover:bg-surface-container text-on-surface font-semibold text-xs flex items-center justify-center gap-1.5 border border-surface-container/60 transition-colors"
              >
                <span>Google Validator</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
