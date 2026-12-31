import React, { useState, useEffect, useMemo } from 'react';
import { 
  ArrowLeft, Crown, Shield, UserCheck, CheckCircle2, 
  MapPin, Calendar, Tag, Store, BookOpen, Share2, 
  Clock, ExternalLink, Sparkles, MessageSquare, AlertCircle,
  Eye, ThumbsUp, Users, Network
} from 'lucide-react';
import { AuthorProfileTarget, PostDetailTarget, ViewMode } from '../../types';
import { useAuth } from '../../contexts/AuthContext';
import { SocialLinksDisplay } from './SocialLinksDisplay';
import { ShareMenu } from '../ShareMenu';
import { ReportButton } from '../ReportButton';
import { AdminEditPostButton } from '../common/AdminEditPostButton';
import { 
  subscribeToPosts, 
  subscribeToAds, 
  subscribeToEvents, 
  subscribeToAuthorFollowerCount,
  normalizeAuthorFollowKey,
  FirestorePost, 
  FirestoreAd, 
  FirestoreEvent 
} from '../../services/firestoreService';
import { INITIAL_BLOG_POSTS, INITIAL_ADS, INITIAL_EVENTS } from '../../data/mockFeedData';
import { INITIAL_DEALS, HERO_BENTO_DEALS } from '../../data/mockDealsData';
import { updatePageSeo } from '../../utils/seoUtils';
import { buildPostUrl, slugify } from '../../utils/urlUtils';
import { getExternalSourceUrl } from '../../utils/postModeUtils';
import { getPlainTextSnippet } from '../../utils/textUtils';
import { UserAvatar } from '../common/UserAvatar';
import { isDummyAvatar, isUserUploadedAvatar, isCustomUploadedAvatar, resolveUserUploadedAvatar } from '../../utils/avatarUtils';
import { resolveEventDisplayDate } from '../../utils/dateUtils';
import { VerifiedBadge } from '../common/VerifiedBadge';
import { isUserVerified } from '../../utils/userVerificationUtils';
import { FollowAuthorButton } from '../common/FollowAuthorButton';
import { SocialNetworkGraph } from './SocialNetworkGraph';
import { getFeedCardAnimationClass } from '../../utils/animationUtils';
import { ResilientEmbedImage } from '../common/EmbedThumbnailPlaceholder';
import { getActiveFallbackImage } from '../../services/portalSettingsService';
import {
  filterRealStoredImages,
  resolvePostExternalUrlCandidate,
  useResolvedExternalEmbedState,
} from '../../services/externalEmbedService';
import { subscribeToAllPostMetrics, type PostMetricEntry } from '../../services/postMetricsService';
import {
  subscribeToAuthorStats,
  getOutboundMetricsForItem,
  syncAuthorStatsHighWaterMark,
  getCachedAuthorStats,
  type AuthorStatsData,
} from '../../services/authorStatsService';

export interface PublicAuthorProfileProps {
  targetAuthor: AuthorProfileTarget;
  onBack: () => void;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onViewChange: (view: ViewMode) => void;
  onAuthorClick?: (author: AuthorProfileTarget) => void;
}

export interface AuthorItemCardData {
  id: string;
  type: 'post' | 'ad' | 'event' | 'deal';
  title: string;
  description: string;
  category?: string;
  imageUrl?: string;
  externalUrl?: string;
  dealLink?: string;
  ticketUrl?: string;
  embedCode?: string;
  isExternalEmbed?: boolean;
  postEntryType?: 'original' | 'url' | 'embed';
  sourceName?: string;
  sourceDomain?: string;
  sourceFavicon?: string;
  price?: string;
  location?: string;
  date?: string;
  readTime?: string;
  likesCount?: number;
  lovesCount?: number;
  viewsCount?: number;
  interestedCount?: number | string;
}

function AuthorItemThumbnail({ item }: { item: AuthorItemCardData }) {
  const portalBrokenFallback = getActiveFallbackImage(false);
  const realStoredImages = filterRealStoredImages([item.imageUrl], portalBrokenFallback);
  const hasStoredImage = realStoredImages.length > 0;
  const candidateUrl = useMemo(
    () =>
      resolvePostExternalUrlCandidate(
        {
          externalUrl: item.externalUrl,
          embedCode: item.embedCode,
          description: item.description,
        },
        {
          includeSocialEmbeds: true,
          skipRichTextLinks: item.type === 'post' || item.type === 'event',
        }
      ),
    [item.externalUrl, item.embedCode, item.description, item.type]
  );
  const { data: extMeta, isLoading } = useResolvedExternalEmbedState(
    candidateUrl,
    !candidateUrl || hasStoredImage
  );

  const imgSrc = realStoredImages[0] || extMeta?.imageUrl || extMeta?.images?.[0] || '';
  if (!imgSrc && !candidateUrl && !item.embedCode) {
    return (
      <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl bg-surface-container-low flex items-center justify-center text-primary shrink-0 border border-surface-container">
        {item.type === 'ad' && <Store className="w-8 h-8 text-emerald-500" />}
        {item.type === 'event' && <Calendar className="w-8 h-8 text-sky-500" />}
        {item.type === 'deal' && <Tag className="w-8 h-8 text-amber-500" />}
        {item.type === 'post' && <BookOpen className="w-8 h-8 text-purple-500" />}
      </div>
    );
  }

  return (
    <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden shrink-0 border border-surface-container bg-surface-container">
      <ResilientEmbedImage
        src={imgSrc}
        fallbackSrcs={[...realStoredImages.slice(1), ...(extMeta?.images || [])]}
        alt={item.title}
        className="w-full h-full object-cover group-hover:scale-102 transition-transform"
        showLoadingShimmer={true}
        isMetadataLoading={isLoading && !hasStoredImage}
        placeholderProps={{
          postType: item.type === 'post' ? 'blog' : item.type,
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

export function PublicAuthorProfile({ targetAuthor, onBack, onNavigatePost, onViewChange, onAuthorClick }: PublicAuthorProfileProps) {
  const { users, currentUser } = useAuth();
  const [activeTypeFilter, setActiveTypeFilter] = useState<'all' | 'post' | 'ad' | 'event' | 'deal'>('all');
  const [activeSection, setActiveSection] = useState<'posts' | 'network'>('posts');

  // Real-time Firestore items
  const [firestorePosts, setFirestorePosts] = useState<FirestorePost[]>([]);
  const [firestoreAds, setFirestoreAds] = useState<FirestoreAd[]>([]);
  const [firestoreEvents, setFirestoreEvents] = useState<FirestoreEvent[]>([]);

  useEffect(() => {
    const unsubP = subscribeToPosts(setFirestorePosts);
    const unsubA = subscribeToAds(setFirestoreAds);
    const unsubE = subscribeToEvents(setFirestoreEvents);
    return () => {
      unsubP();
      unsubA();
      unsubE();
    };
  }, []);

  // Match with known user record if available
  const matchedUser = useMemo(() => {
    if (!targetAuthor) return null;
    const authorNameLower = (targetAuthor.name || '').trim().toLowerCase();
    const authorSlug = slugify(targetAuthor.name);
    const cleanAuthorSlug = authorSlug.replace(/-/g, '');

    // 1. If targetAuthor has an id, find the exact matching user (including alternateIds / googleId)
    if (targetAuthor.id) {
      if (
        currentUser &&
        (currentUser.id === targetAuthor.id ||
          currentUser.googleId === targetAuthor.id ||
          currentUser.alternateIds?.includes(targetAuthor.id))
      ) {
        return currentUser;
      }
      const exactUser = users.find(
        (u) =>
          u.id === targetAuthor.id ||
          u.googleId === targetAuthor.id ||
          (u.alternateIds && u.alternateIds.includes(targetAuthor.id!))
      );
      if (exactUser) return exactUser;
    }

    // 2. If targetAuthor has an email, find by exact email
    if ((targetAuthor as any).email) {
      const emailLower = (targetAuthor as any).email.toLowerCase().trim();
      if (currentUser && currentUser.email?.toLowerCase().trim() === emailLower) return currentUser;
      const exactByEmail = users.find(u => u.email && u.email.toLowerCase().trim() === emailLower);
      if (exactByEmail) return exactByEmail;
    }

    // 3. Fallback to name search only when no id was provided
    const matches = users.filter(u => 
      (u.name && u.name.trim().toLowerCase() === authorNameLower) ||
      (authorNameLower.includes('portalko') && u.name.toLowerCase().includes('portalko'))
    );

    if (matches.length === 1) {
      return matches[0];
    } else if (matches.length > 1) {
      // If multiple accounts share this name, do not arbitrarily merge avatars; pick the matching ID if any, or first created
      if (currentUser && matches.some(m => m.id === currentUser.id && targetAuthor.id === currentUser.id)) {
        return currentUser;
      }
      return matches[0];
    }

    return null;
  }, [users, currentUser, targetAuthor]);

  // Helper to determine if an avatar URL is just a generic letters/dicebear fallback
  const isGenericAvatar = (url?: string | null) => {
    if (!url) return true;
    return url.includes('dicebear.com') || url.includes('ui-avatars.com');
  };

  // Common matcher for this author across names, slugs, ids and usernames
  const targetNameRaw = targetAuthor.name ? targetAuthor.name.trim() : '';
  const targetNameLower = targetNameRaw.toLowerCase();
  const targetSlug = slugify(targetNameRaw);
  const cleanTargetSlug = targetSlug.replace(/-/g, '');
  const effectiveTargetId = targetAuthor.id || matchedUser?.id;

  const isMatchingAuthor = (itemAuthorName?: string | null, itemAuthorId?: string | null) => {
    if (effectiveTargetId && itemAuthorId && itemAuthorId === effectiveTargetId) return true;
    if (matchedUser?.id && itemAuthorId && itemAuthorId === matchedUser.id) return true;
    if (!itemAuthorName && !itemAuthorId) return false;

    if (itemAuthorName) {
      const itemLower = itemAuthorName.trim().toLowerCase();
      const itemSlug = slugify(itemAuthorName);
      if (targetNameLower && itemLower === targetNameLower) return true;
      if (targetSlug && itemSlug === targetSlug) return true;
      if (targetNameLower && itemLower.replace(/[-_.]/g, ' ') === targetNameLower.replace(/[-_.]/g, ' ')) return true;
      if (itemSlug.replace(/-/g, '') === cleanTargetSlug) return true;
      if (matchedUser?.name && (itemLower === matchedUser.name.toLowerCase().trim() || itemSlug === slugify(matchedUser.name))) return true;
      if (targetNameLower.includes('portalko') && itemLower.includes('portalko')) return true;
      if ((targetNameLower.includes('špas') || targetNameLower.includes('spas')) && (itemLower.includes('špas') || itemLower.includes('spas'))) return true;
    }

    if (itemAuthorId && targetSlug) {
      if (slugify(itemAuthorId) === targetSlug) return true;
      const cleanAuthorId = itemAuthorId.replace(/^(author|partner|user|organizer)-/, '');
      if (slugify(cleanAuthorId) === targetSlug || slugify(cleanAuthorId).replace(/-/g, '') === cleanTargetSlug) return true;
    }

    return false;
  };

  // Find real author metadata (avatar, proper capitalized name, role) from matching posts
  const realAuthorMetadata = useMemo(() => {
    // Check events
    for (const e of firestoreEvents) {
      const evAuthorName = e.authorName || (e as any).organizer;
      const evAuthorId = e.authorId || (e as any).organizerId;
      if (isMatchingAuthor(evAuthorName, evAuthorId)) {
        const authorUser = users.find(u => (e.authorId && u.id === e.authorId) || (u.name && isMatchingAuthor(u.name, u.id)));
        const avatar = resolveUserUploadedAvatar(e.authorAvatar, e.authorId, evAuthorName, users, currentUser);

        return {
          name: evAuthorName,
          avatar,
          role: e.authorRole || authorUser?.role || 'Organizator',
          id: evAuthorId,
        };
      }
    }

    // Check posts
    for (const p of firestorePosts) {
      if (isMatchingAuthor(p.authorName, p.authorId)) {
        const authorUser = users.find(u => u.id === p.authorId || (u.name && isMatchingAuthor(u.name, u.id)));
        const avatar = resolveUserUploadedAvatar(p.authorAvatar, p.authorId, p.authorName, users, currentUser);
        return {
          name: p.authorName,
          avatar,
          role: p.authorRole || authorUser?.role,
          id: p.authorId,
        };
      }
    }
    // Check ads
    for (const a of firestoreAds) {
      if (isMatchingAuthor(a.authorName, a.authorId)) {
        const authorUser = users.find(u => u.id === a.authorId || (u.name && isMatchingAuthor(u.name, u.id)));
        const avatar = resolveUserUploadedAvatar(a.authorAvatar, a.authorId, a.authorName, users, currentUser);
        return {
          name: a.authorName,
          avatar,
          role: a.authorRole || authorUser?.role,
          id: a.authorId,
        };
      }
    }
    // Check mock deals
    for (const d of [...HERO_BENTO_DEALS, ...INITIAL_DEALS]) {
      if (isMatchingAuthor(d.partner, d.partnerId)) {
        return {
          name: d.partner,
          avatar: d.partnerAvatar,
          role: d.partnerRole || 'Partner',
          id: d.partnerId,
        };
      }
    }
    // Check mock blogs
    for (const b of INITIAL_BLOG_POSTS) {
      if (isMatchingAuthor(b.author, b.authorId)) {
        return {
          name: b.author,
          avatar: b.authorAvatar,
          role: b.authorRole || 'Avtor',
          id: b.authorId,
        };
      }
    }
    // Check mock ads
    for (const ad of INITIAL_ADS) {
      if (isMatchingAuthor(ad.author, ad.authorId)) {
        return {
          name: ad.author,
          avatar: ad.authorAvatar,
          role: 'Prodajalec',
          id: ad.authorId,
        };
      }
    }
    // Check mock events
    for (const ev of INITIAL_EVENTS) {
      if (isMatchingAuthor(ev.organizer, ev.organizerId)) {
        return {
          name: ev.organizer,
          avatar: ev.authorAvatar,
          role: 'Organizator',
          id: ev.organizerId,
        };
      }
    }

    return null;
  }, [firestorePosts, firestoreAds, firestoreEvents, targetAuthor, matchedUser, users, currentUser]);

  // Aggregate author's items
  const authorItems = useMemo<AuthorItemCardData[]>(() => {
    const itemsMap = new Map<string, AuthorItemCardData>();
    const excludedIds = new Set<string>();
    const excludedTitleSlugs = new Set<string>();

    const isHiddenStatus = (status?: string) => {
      const s = (status || '').toLowerCase().trim();
      return s === 'osnutek' || s === 'draft' || s === 'pending' || s === 'rejected' || s === 'archived';
    };

    const normalizeCleanId = (id?: string) =>
      String(id || '')
        .toLowerCase()
        .trim()
        .replace(/^(event|ad|deal|blog|post|news)-/, '');

    const hasExistingItem = (type: AuthorItemCardData['type'], id?: string, title?: string) => {
      if (id && itemsMap.has(`${type}-${id}`)) return true;
      const cleanId = normalizeCleanId(id);
      const titleSlug = title ? slugify(title) : '';
      const idSlug = id ? slugify(id) : '';

      for (const existing of itemsMap.values()) {
        const isSameCollectionGroup =
          existing.type === type ||
          ((existing.type === 'post' || existing.type === 'deal') && (type === 'post' || type === 'deal'));
        if (!isSameCollectionGroup) continue;
        if (id && existing.id === id) return true;
        if (cleanId && normalizeCleanId(existing.id) === cleanId) return true;
        const existingTitleSlug = slugify(existing.title);
        if (existingTitleSlug) {
          if (titleSlug && existingTitleSlug === titleSlug) return true;
          if (idSlug && existingTitleSlug === idSlug) return true;
        }
      }
      return false;
    };

    // 1. Firestore Posts / Deals
    firestorePosts.forEach(p => {
      if (isHiddenStatus(p.status)) {
        excludedIds.add(p.id);
        excludedIds.add(normalizeCleanId(p.id));
        if (p.title) excludedTitleSlugs.add(slugify(p.title));
        return;
      }
      if (isMatchingAuthor(p.authorName, p.authorId)) {
        const itemType = (p.category === 'deal' || p.category === 'ugodnosti' || p.categoryName === 'Ugodnosti' || p.categoryName === 'Ugodnost') ? 'deal' : 'post';
        if (hasExistingItem(itemType, p.id, p.title)) return;
        itemsMap.set(`${itemType}-${p.id}`, {
          id: p.id,
          type: itemType,
          title: p.title,
          description: p.content,
          category: p.categoryName || p.category,
          imageUrl: filterRealStoredImages([p.imageUrl, ...(p.images || []), ...(p.imageUrls || [])])[0],
          externalUrl: resolvePostExternalUrlCandidate(p, {
            includeSocialEmbeds: true,
            skipRichTextLinks: itemType === 'post',
          }),
          dealLink: p.dealLink,
          embedCode: p.embedCode,
          isExternalEmbed: p.isExternalEmbed,
          postEntryType: p.postEntryType,
          sourceName: p.sourceName,
          sourceDomain: p.sourceDomain,
          sourceFavicon: p.sourceFavicon,
          price: p.price,
          location: p.location,
          date: p.createdAt ? new Date(p.createdAt).toLocaleDateString('sl-SI') : undefined,
          likesCount: p.likesCount || 0,
          lovesCount: (p as any).lovesCount || 0,
          viewsCount: p.viewsCount || 0,
        });
      }
    });

    // 2. Firestore Ads
    firestoreAds.forEach(a => {
      if (isHiddenStatus((a as any).status)) {
        excludedIds.add(a.id);
        excludedIds.add(normalizeCleanId(a.id));
        if (a.title) excludedTitleSlugs.add(slugify(a.title));
        return;
      }
      if (isMatchingAuthor(a.authorName, a.authorId)) {
        if (hasExistingItem('ad', a.id, a.title)) return;
        itemsMap.set(`ad-${a.id}`, {
          id: a.id,
          type: 'ad',
          title: a.title,
          description: a.description,
          category: a.categoryName || a.category,
          imageUrl: filterRealStoredImages([a.imageUrl, ...((a as any).images || [])])[0],
          externalUrl: resolvePostExternalUrlCandidate(a, { includeSocialEmbeds: true }),
          embedCode: a.embedCode,
          isExternalEmbed: a.isExternalEmbed,
          postEntryType: a.postEntryType,
          sourceName: a.sourceName,
          sourceDomain: a.sourceDomain,
          sourceFavicon: a.sourceFavicon,
          price: a.price,
          location: a.location,
          date: a.createdAt ? new Date(a.createdAt).toLocaleDateString('sl-SI') : undefined,
          likesCount: a.likesCount || 0,
          lovesCount: (a as any).lovesCount || 0,
          viewsCount: a.viewsCount || 0,
        });
      }
    });

    // 3. Firestore Events
    firestoreEvents.forEach(e => {
      if (isHiddenStatus((e as any).status)) {
        excludedIds.add(e.id);
        excludedIds.add(normalizeCleanId(e.id));
        if (e.title) excludedTitleSlugs.add(slugify(e.title));
        return;
      }
      const evAuthorName = e.authorName || (e as any).organizer;
      const evAuthorId = e.authorId || (e as any).organizerId;
      if (isMatchingAuthor(evAuthorName, evAuthorId)) {
        if (hasExistingItem('event', e.id, e.title)) return;
        const resolvedDate = resolveEventDisplayDate(e);
        itemsMap.set(`event-${e.id}`, {
          id: e.id,
          type: 'event',
          title: e.title,
          description: e.description,
          category: e.categoryName || e.category,
          imageUrl: filterRealStoredImages([e.imageUrl, ...((e as any).images || [])])[0],
          externalUrl: resolvePostExternalUrlCandidate(e, {
            includeSocialEmbeds: true,
            skipRichTextLinks: true,
          }),
          ticketUrl: e.ticketUrl,
          embedCode: e.embedCode,
          isExternalEmbed: e.isExternalEmbed,
          postEntryType: e.postEntryType,
          sourceName: (e as any).sourceName,
          sourceDomain: (e as any).sourceDomain,
          sourceFavicon: (e as any).sourceFavicon,
          price: e.price,
          location: resolvedDate.location || e.location,
          date: resolvedDate.dateInfo.fullDate || e.eventDate || (e.createdAt ? new Date(e.createdAt).toLocaleDateString('sl-SI') : undefined),
          likesCount: e.likesCount || 0,
          lovesCount: (e as any).lovesCount || 0,
          viewsCount: e.viewsCount || 0,
          interestedCount: e.interestedCount,
        });
      }
    });

    // 4. Mock Blogs
    INITIAL_BLOG_POSTS.forEach(b => {
      if (isMatchingAuthor(b.author, b.authorId) && !hasExistingItem('post', b.id, b.title)) {
        itemsMap.set(`post-${b.id}`, {
          id: b.id,
          type: 'post',
          title: b.title,
          description: b.description || '',
          category: b.tags?.[0] || 'Zgodba',
          imageUrl: b.image,
          location: b.location,
          date: b.date,
          readTime: b.readTime,
          likesCount: parseInt(b.likesCount) || 0,
          viewsCount: parseInt(b.viewsCount) || 0,
        });
      }
    });

    // 5. Mock Ads
    INITIAL_ADS.forEach(ad => {
      if (isMatchingAuthor(ad.author, ad.authorId) && !hasExistingItem('ad', ad.id, ad.title)) {
        itemsMap.set(`ad-${ad.id}`, {
          id: ad.id,
          type: 'ad',
          title: ad.title,
          description: ad.description,
          category: ad.category,
          imageUrl: ad.image,
          price: ad.price,
          location: ad.location,
          date: ad.date,
          likesCount: parseInt(String((ad as any).likesCount || 0)) || 0,
          viewsCount: ad.views || 0,
        });
      }
    });

    // 6. Mock Events
    INITIAL_EVENTS.forEach(ev => {
      if (isMatchingAuthor(ev.organizer, ev.organizerId) && !hasExistingItem('event', ev.id, ev.title)) {
        itemsMap.set(`event-${ev.id}`, {
          id: ev.id,
          type: 'event',
          title: ev.title,
          description: ev.description,
          category: ev.category,
          imageUrl: ev.image,
          price: ev.price,
          location: ev.location,
          date: ev.date,
          likesCount: parseInt(String((ev as any).likesCount || 0)) || 0,
          interestedCount: ev.interestedCount,
        });
      }
    });

    // 7. Mock Deals
    [...HERO_BENTO_DEALS, ...INITIAL_DEALS].forEach(d => {
      if (isMatchingAuthor(d.partner, d.partnerId) && !hasExistingItem('deal', d.id, d.title)) {
        itemsMap.set(`deal-${d.id}`, {
          id: d.id,
          type: 'deal',
          title: d.title,
          description: d.description,
          category: d.categoryName || d.category,
          imageUrl: d.image,
          price: d.discount || d.newPrice,
          location: d.region,
          date: d.date,
          viewsCount: (d as any).views || 0,
          likesCount: d.votes || (d as any).likesCount || 0,
        });
      }
    });

    // 8. If navigated from a specific post target and it's not yet in map (and not unpublished/excluded), add fallback card
    if (targetAuthor.fromPostTarget) {
      const t = targetAuthor.fromPostTarget;
      const normalizedType: AuthorItemCardData['type'] =
        t.type === 'ad' ? 'ad' : t.type === 'event' ? 'event' : t.type === 'deal' ? 'deal' : 'post';
      const targetTitle = t.initialData?.title;
      const targetTitleSlug = targetTitle ? slugify(targetTitle) : t.titleSlug ? slugify(t.titleSlug) : '';
      const targetCleanId = normalizeCleanId(t.id);

      const isExcluded =
        excludedIds.has(t.id) ||
        excludedIds.has(targetCleanId) ||
        (targetTitleSlug ? excludedTitleSlugs.has(targetTitleSlug) : false) ||
        excludedTitleSlugs.has(slugify(t.id));

      const alreadyIncluded = hasExistingItem(normalizedType, t.id, targetTitle || t.titleSlug);

      if (!isExcluded && !alreadyIncluded && targetTitle) {
        itemsMap.set(`${normalizedType}-${t.id}`, {
          id: t.id,
          type: normalizedType,
          title: targetTitle,
          description: t.initialData?.description || t.initialData?.content || '',
          category: t.initialData?.category,
          imageUrl: t.initialData?.image || t.initialData?.imageUrl,
          price: t.initialData?.price || t.initialData?.discount,
          location: t.initialData?.location || t.initialData?.region,
          likesCount: (t.initialData as any)?.likesCount || 0,
        });
      }
    }

    return Array.from(itemsMap.values());
  }, [firestorePosts, firestoreAds, firestoreEvents, targetAuthor, matchedUser]);

  // Consolidated author profile details
  const authorProfile = useMemo(() => {
    const rawName = targetAuthor.name || 'Avtor';
    const name = matchedUser?.name || realAuthorMetadata?.name || (
      rawName.includes(' ') 
        ? rawName.split(' ').map(w => w.charAt(0).toUpperCase() + w.slice(1)).join(' ')
        : rawName.charAt(0).toUpperCase() + rawName.slice(1)
    );

    // Pick best real avatar, strictly prioritizing user-uploaded profile photos over dummy images
    const avatar = resolveUserUploadedAvatar(
      targetAuthor.avatar || realAuthorMetadata?.avatar || matchedUser?.avatar,
      effectiveTargetId,
      name,
      users,
      currentUser
    );

    const role = matchedUser?.role || (
      targetAuthor.role?.toLowerCase().includes('superadmin') ? 'superadmin' :
      targetAuthor.role?.toLowerCase().includes('admin') ? 'admin' :
      targetAuthor.role?.toLowerCase().includes('partner') ? 'partner' :
      realAuthorMetadata?.role?.toLowerCase().includes('partner') ? 'partner' :
      targetAuthor.role?.toLowerCase().includes('preverjen') ? 'verified' : 'registered'
    );
    const roleTitle = targetAuthor.role || realAuthorMetadata?.role || (
      role === 'superadmin' ? 'Superadmin Portalko' :
      role === 'admin' ? 'Administrator' :
      role === 'moderator' ? 'Moderator Portalko' :
      role === 'partner' ? 'Partner Portalko' :
      role === 'verified' ? 'Preverjen uporabnik' : 'Član skupnosti'
    );
    const username = matchedUser?.username || `@${slugify(name).replace(/-/g, '_')}`;
    const bio = matchedUser?.bio || targetAuthor.bio || 'Aktiven član in soustvarjalec vsebin na platformi Portalko.net.';
    const socialLinks = matchedUser?.socialLinks || [];

    return {
      name,
      avatar,
      role,
      roleTitle,
      username,
      bio,
      socialLinks,
    };
  }, [matchedUser, targetAuthor, realAuthorMetadata, authorItems]);

  // Update dynamic SEO & Person Schema.org for author profile
  useEffect(() => {
    if (!authorProfile.name) return;
    const authorSlug = slugify(authorProfile.name);
    const authorUrl = authorSlug
      ? `${window.location.origin}/avtor/${authorSlug}`
      : `${window.location.origin}/profil`;
    updatePageSeo({
      title: `${authorProfile.name} – Profil avtorja | Portalko.net`,
      description: `Oglejte si profil avtorja ${authorProfile.name} (${authorProfile.username}), objavljene članke, male oglase, dogodke in ugodnosti na slovenskem portalu Portalko.net.`,
      url: authorUrl,
      canonicalUrl: authorUrl,
      image: authorProfile.avatar,
      type: 'profile',
      robots: authorSlug ? 'index, follow' : 'noindex, nofollow',
      jsonLd: {
        '@context': 'https://schema.org',
        '@type': 'ProfilePage',
        name: `${authorProfile.name} – Profil avtorja`,
        url: authorUrl,
        mainEntity: {
          '@type': 'Person',
          name: authorProfile.name,
          alternateName: authorProfile.username,
          description: authorProfile.bio,
          image: authorProfile.avatar,
          jobTitle: authorProfile.roleTitle,
        },
      },
    });
  }, [authorProfile]);

  const followAuthorId = effectiveTargetId || realAuthorMetadata?.id;
  const authorFollowKey = useMemo(
    () => normalizeAuthorFollowKey(followAuthorId, authorProfile.name),
    [followAuthorId, authorProfile.name]
  );
  const [followerCount, setFollowerCount] = useState(0);

  useEffect(() => {
    if (!authorFollowKey) return;
    const unsub = subscribeToAuthorFollowerCount(authorFollowKey, setFollowerCount);
    return () => unsub();
  }, [authorFollowKey]);

  // Categorized counts & engagement totals
  const isAuthorVerified = isUserVerified({
    role: authorProfile.role,
    name: authorProfile.name,
    userId: followAuthorId,
    users,
  });

  const postsCount = authorItems.filter(i => i.type === 'post').length;
  const adsCount = authorItems.filter(i => i.type === 'ad').length;
  const eventsCount = authorItems.filter(i => i.type === 'event').length;
  const dealsCount = authorItems.filter(i => i.type === 'deal').length;
  const [postMetricsMap, setPostMetricsMap] = useState<Record<string, PostMetricEntry>>({});
  const [authorStats, setAuthorStats] = useState<AuthorStatsData>(() => getCachedAuthorStats(authorFollowKey));

  useEffect(() => {
    return subscribeToAllPostMetrics(setPostMetricsMap);
  }, []);

  useEffect(() => {
    if (!authorFollowKey) return;
    return subscribeToAuthorStats(authorFollowKey, setAuthorStats);
  }, [authorFollowKey]);

  const { itemTotalViewsById, itemTotalClicksById } = useMemo(() => {
    const viewsMap: Record<string, number> = {};
    const clicksMap: Record<string, number> = {};
    for (const item of authorItems) {
      const outbound = getOutboundMetricsForItem(item, postMetricsMap);
      const internalViews = item.viewsCount || 0;
      viewsMap[item.id] = outbound.isExternal
        ? internalViews + outbound.impressionsCount + outbound.clicksCount
        : outbound.impressionsCount + Math.max(internalViews, outbound.clicksCount);
      clicksMap[item.id] = outbound.isExternal
        ? internalViews + outbound.clicksCount
        : Math.max(internalViews, outbound.clicksCount);
    }
    return { itemTotalViewsById: viewsMap, itemTotalClicksById: clicksMap };
  }, [authorItems, postMetricsMap]);

  const liveTotalViews = useMemo(() => {
    return authorItems.reduce((acc, item) => acc + (itemTotalViewsById[item.id] ?? item.viewsCount ?? 0), 0);
  }, [authorItems, itemTotalViewsById]);
  const liveTotalClicks = useMemo(() => {
    return authorItems.reduce((acc, item) => acc + (itemTotalClicksById[item.id] ?? item.viewsCount ?? 0), 0);
  }, [authorItems, itemTotalClicksById]);
  const liveTotalLikes = useMemo(() => {
    return authorItems.reduce((acc, item) => acc + (item.likesCount || 0) + (item.lovesCount || 0), 0);
  }, [authorItems]);

  const totalPostsDisplay = Math.max(authorStats.totalPosts, authorItems.length + authorStats.deletedPosts);
  const totalViews = Math.max(authorStats.totalViews, liveTotalViews + authorStats.deletedViews);
  const totalClicks = Math.max(authorStats.totalClicks, liveTotalClicks + authorStats.deletedClicks);
  const totalLikes = Math.max(authorStats.totalLikes, liveTotalLikes + authorStats.deletedLikes);

  useEffect(() => {
    if (!authorFollowKey || authorItems.length === 0) return;
    if (
      totalPostsDisplay <= authorStats.totalPosts &&
      totalViews <= authorStats.totalViews &&
      totalClicks <= authorStats.totalClicks &&
      totalLikes <= authorStats.totalLikes
    ) {
      return;
    }
    const timer = setTimeout(() => {
      syncAuthorStatsHighWaterMark(authorFollowKey, {
        totalPosts: totalPostsDisplay,
        totalViews,
        totalClicks,
        totalLikes,
      });
    }, 1000);
    return () => clearTimeout(timer);
  }, [authorFollowKey, authorItems.length, totalPostsDisplay, totalViews, totalClicks, totalLikes, authorStats.totalPosts, authorStats.totalViews, authorStats.totalClicks, authorStats.totalLikes]);

  const filteredItems = useMemo(() => {
    if (activeTypeFilter === 'all') return authorItems;
    return authorItems.filter(i => i.type === activeTypeFilter);
  }, [authorItems, activeTypeFilter]);

  const handleCardClick = (item: AuthorItemCardData) => {
    if (onNavigatePost) {
      onNavigatePost({
        type: item.type === 'ad' ? 'ad' : item.type === 'event' ? 'event' : item.type === 'deal' ? 'deal' : 'blog',
        id: item.id,
      });
    } else {
      onViewChange(
        item.type === 'ad' ? 'ads' :
        item.type === 'event' ? 'events' :
        item.type === 'deal' ? 'deals' : 'blog'
      );
    }
  };

  return (
    <div className="flex flex-col gap-space-md animate-in fade-in duration-200">
      {/* Author Profile Header Card */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-md sm:p-6 shadow-sm border border-surface-container/50 relative overflow-hidden flex flex-col gap-6">
        <div className="absolute top-0 right-0 w-72 h-72 bg-primary/8 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20"></div>

        <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-start justify-between relative z-10">
          <div className="flex flex-col sm:flex-row gap-5 items-start sm:items-center flex-1 min-w-0">
            <div className="relative shrink-0">
              <UserAvatar
                src={authorProfile.avatar}
                name={authorProfile.name}
                userId={effectiveTargetId}
                role={authorProfile.role}
                size="2xl"
                className="w-24 h-24 sm:w-28 sm:h-28 shadow-md ring-4 ring-surface-container-lowest border border-surface-container/50 bg-surface-container-low"
              />
            </div>

          <div className="flex-1 min-w-0">
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <h1 className="font-headline-lg text-2xl sm:text-3xl font-black text-on-surface flex items-center gap-2">
                  <span>{authorProfile.name}</span>
                  {isAuthorVerified && (
                    <VerifiedBadge size="md" title="Preverjen račun (Verified)" />
                  )}
                </h1>
              </div>

              <p className="font-body-md text-on-surface-variant text-xs sm:text-sm mt-1 max-w-2xl leading-relaxed">
                {authorProfile.bio}
              </p>

              {/* Social links */}
              {authorProfile.socialLinks.length > 0 && (
                <div className="mt-1">
                  <SocialLinksDisplay 
                    socialLinks={authorProfile.socialLinks} 
                    canEdit={false} 
                  />
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Action buttons (Follow, Share & Report) */}
        <div className="flex items-center gap-2 flex-wrap justify-end self-end sm:self-start shrink-0">
            <FollowAuthorButton
              authorId={followAuthorId}
              authorName={authorProfile.name}
              authorAvatar={authorProfile.avatar}
              showFollowerCount={false}
            />
            <ShareMenu
              title={`Profil avtorja ${authorProfile.name} na Portalko.net`}
              url={window.location.href}
              showLabel={false}
              className="p-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer border border-surface-container/60 shadow-2xs"
            />
            <ReportButton
              targetId={targetAuthor.id || targetAuthor.name}
              targetType="post"
              targetTitle={`Profil uporabnika: ${authorProfile.name}`}
              targetAuthor={authorProfile.name}
              showLabel={false}
              className="p-2 rounded-xl bg-surface-container-low hover:bg-error/10 text-outline hover:text-error transition-colors cursor-pointer border border-surface-container/60 shadow-2xs"
            />
          </div>
        </div>

        {/* Stats Row */}
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 pt-4 border-t border-surface-container/60 relative z-10">
          <div className="p-3 rounded-xl bg-surface-container-low/60 border border-surface-container/50 flex flex-col items-center text-center">
            <span className="font-headline-sm text-xl font-black text-on-surface">{totalPostsDisplay}</span>
            <span className="text-[11px] font-semibold text-outline uppercase tracking-wider mt-0.5">Vseh objav</span>
          </div>
          <div className="p-3 rounded-xl bg-surface-container-low/60 border border-surface-container/50 flex flex-col items-center text-center">
            <span className="font-headline-sm text-xl font-black text-primary">{followerCount}</span>
            <span className="text-[11px] font-semibold text-outline uppercase tracking-wider mt-0.5">Sledilcev</span>
          </div>
          <div className="p-3 rounded-xl bg-surface-container-low/60 border border-surface-container/50 flex flex-col items-center text-center">
            <span className="font-headline-sm text-xl font-black text-emerald-600 dark:text-emerald-400">{totalViews}</span>
            <span className="text-[11px] font-semibold text-outline uppercase tracking-wider mt-0.5">Ogledov objav</span>
          </div>
          <div className="p-3 rounded-xl bg-surface-container-low/60 border border-surface-container/50 flex flex-col items-center text-center">
            <span className="font-headline-sm text-xl font-black text-sky-600 dark:text-sky-400">{totalClicks}</span>
            <span className="text-[11px] font-semibold text-outline uppercase tracking-wider mt-0.5">Klikov</span>
          </div>
          <div className="col-span-2 sm:col-span-1 p-3 rounded-xl bg-surface-container-low/60 border border-surface-container/50 flex flex-col items-center text-center">
            <span className="font-headline-sm text-xl font-black text-amber-600 dark:text-amber-400">{totalLikes}</span>
            <span className="text-[11px] font-semibold text-outline uppercase tracking-wider mt-0.5">Všečkov</span>
          </div>
        </div>
      </div>

      {/* Author Profile Section Switcher: Objave vs Socialno omrežje */}
      <div className="flex items-center gap-2 border-b border-surface-container px-1">
        <button
          type="button"
          onClick={() => setActiveSection('posts')}
          className={`px-4 py-2.5 font-label-md text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
            activeSection === 'posts'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <BookOpen className="w-4 h-4" />
          <span>Objave ({authorItems.length})</span>
        </button>
        <button
          type="button"
          onClick={() => setActiveSection('network')}
          className={`px-4 py-2.5 font-label-md text-sm font-semibold border-b-2 transition-colors flex items-center gap-2 cursor-pointer ${
            activeSection === 'network'
              ? 'border-primary text-primary'
              : 'border-transparent text-on-surface-variant hover:text-on-surface'
          }`}
        >
          <Network className="w-4 h-4" />
          <span>Omrežje povezav</span>
        </button>
      </div>

      {activeSection === 'network' ? (
        <SocialNetworkGraph
          rootUserId={followAuthorId}
          rootUserName={authorProfile.name}
          rootUserAvatar={authorProfile.avatar}
          rootUserRole={authorProfile.role}
          onAuthorClick={onAuthorClick}
        />
      ) : (
      /* Author Published Content Section */
      <div className="flex flex-col gap-3">
        {/* Filter Tabs */}
        <div className="flex items-center justify-between flex-wrap gap-2 border-b border-surface-container pb-2 px-1">
          <div className="flex items-center gap-1.5 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveTypeFilter('all')}
              className={`px-3 py-1.5 rounded-xl font-label-md text-xs font-bold transition-colors cursor-pointer ${
                activeTypeFilter === 'all'
                  ? 'bg-primary text-on-primary shadow-xs'
                  : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
              }`}
            >
              Vse objave ({authorItems.length})
            </button>
            {adsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTypeFilter('ad')}
                className={`px-3 py-1.5 rounded-xl font-label-md text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTypeFilter === 'ad'
                    ? 'bg-emerald-600 text-white shadow-xs'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                <Store className="w-3.5 h-3.5" />
                <span>Mali oglasi ({adsCount})</span>
              </button>
            )}
            {eventsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTypeFilter('event')}
                className={`px-3 py-1.5 rounded-xl font-label-md text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTypeFilter === 'event'
                    ? 'bg-sky-600 text-white shadow-xs'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                <Calendar className="w-3.5 h-3.5" />
                <span>Dogodki ({eventsCount})</span>
              </button>
            )}
            {dealsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTypeFilter('deal')}
                className={`px-3 py-1.5 rounded-xl font-label-md text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTypeFilter === 'deal'
                    ? 'bg-amber-600 text-white shadow-xs'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                <Tag className="w-3.5 h-3.5" />
                <span>Ugodnosti ({dealsCount})</span>
              </button>
            )}
            {postsCount > 0 && (
              <button
                type="button"
                onClick={() => setActiveTypeFilter('post')}
                className={`px-3 py-1.5 rounded-xl font-label-md text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 ${
                  activeTypeFilter === 'post'
                    ? 'bg-purple-600 text-white shadow-xs'
                    : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container'
                }`}
              >
                <BookOpen className="w-3.5 h-3.5" />
                <span>Članki ({postsCount})</span>
              </button>
            )}
          </div>
        </div>

        {/* Content List / Grid */}
        {filteredItems.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 text-center flex flex-col items-center justify-center gap-3 border border-surface-container/50">
            <BookOpen className="w-10 h-10 text-outline/40" />
            <div>
              <h3 className="font-bold text-on-surface text-base">Ni najdenih objav v tej kategoriji</h3>
              <p className="text-on-surface-variant text-xs mt-1 max-w-sm">
                Avtor {authorProfile.name} v izbrani kategoriji nima objavljenih vsebin.
              </p>
            </div>
            {activeTypeFilter !== 'all' && (
              <button
                type="button"
                onClick={() => setActiveTypeFilter('all')}
                className="mt-2 px-4 py-2 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface font-bold text-xs transition-colors cursor-pointer"
              >
                Prikaži vse objave
              </button>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            {filteredItems.map((item, idx) => {
              const postType = item.type === 'ad' ? 'ad' : item.type === 'event' ? 'event' : item.type === 'deal' ? 'deal' : 'blog';
              const externalTargetUrl = getExternalSourceUrl({
                postEntryType: item.postEntryType,
                embedCode: item.embedCode,
                isExternalEmbed: item.isExternalEmbed,
                externalUrl: item.externalUrl,
                sourceName: item.sourceName,
                sourceDomain: item.sourceDomain,
              });
              const itemUrl = buildPostUrl({
                type: postType,
                id: item.id,
                title: item.title,
                category: item.category,
              });
              return (
              <div
                key={`author-item-${item.type}-${item.id}-${idx}`}
                className={getFeedCardAnimationClass(idx)}
              >
                <article
                  className="bg-surface-container-lowest rounded-2xl p-4 border border-surface-container/60 shadow-2xs hover:shadow-md hover:scale-[1.01] hover:border-primary/40 transition-all duration-300 ease-out flex flex-col sm:flex-row gap-4 justify-between group"
                >
                <div className="flex items-start gap-3.5 flex-1 min-w-0">
                  <a
                    href={externalTargetUrl || itemUrl}
                    target={externalTargetUrl ? '_blank' : undefined}
                    rel={externalTargetUrl ? 'noopener noreferrer' : undefined}
                    onClick={
                      externalTargetUrl
                        ? undefined
                        : (e) => {
                            e.preventDefault();
                            handleCardClick(item);
                          }
                    }
                    aria-label={getPlainTextSnippet(item.title)}
                    className="shrink-0"
                  >
                    <AuthorItemThumbnail item={item} />
                  </a>

                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-2 flex-wrap mb-1">
                      <span className={`text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded-md ${
                        item.type === 'ad' ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400' :
                        item.type === 'event' ? 'bg-sky-500/10 text-sky-700 dark:text-sky-400' :
                        item.type === 'deal' ? 'bg-amber-500/10 text-amber-700 dark:text-amber-400' :
                        'bg-purple-500/10 text-purple-700 dark:text-purple-400'
                      }`}>
                        {item.type === 'ad' ? 'Mali oglas' :
                         item.type === 'event' ? 'Dogodek' :
                         item.type === 'deal' ? 'Ugodnost' : 'Članek'}
                      </span>

                      {item.category && (
                        <span className="text-[11px] text-outline">
                          • {item.category}
                        </span>
                      )}

                      {item.price && (
                        <span className="text-xs font-bold text-secondary ml-auto sm:ml-0">
                          {item.price}
                        </span>
                      )}
                    </div>

                    <h3 className="font-headline-sm text-sm sm:text-base font-bold text-on-surface group-hover:text-primary transition-colors line-clamp-1">
                      <a
                        href={externalTargetUrl || itemUrl}
                        target={externalTargetUrl ? '_blank' : undefined}
                        rel={externalTargetUrl ? 'noopener noreferrer' : undefined}
                        onClick={
                          externalTargetUrl
                            ? undefined
                            : (e) => {
                                e.preventDefault();
                                handleCardClick(item);
                              }
                        }
                        className="hover:underline focus:outline-none focus-visible:underline"
                      >
                        {getPlainTextSnippet(item.title)}
                      </a>
                    </h3>

                    <p className="text-xs text-on-surface-variant line-clamp-2 mt-1 leading-relaxed">
                      {getPlainTextSnippet(item.description)}
                    </p>

                    <div className="flex flex-wrap items-center gap-3 text-[11px] text-outline mt-2.5">
                      {item.location && (
                        <span className="flex items-center gap-1">
                          <MapPin className="w-3 h-3 text-primary" aria-hidden="true" />
                          <span>{item.location}</span>
                        </span>
                      )}
                      {item.date && (
                        <span className="flex items-center gap-1">
                          <Clock className="w-3 h-3 text-primary" aria-hidden="true" />
                          <span>{item.date}</span>
                        </span>
                      )}
                      {item.readTime && (
                        <span className="flex items-center gap-1">
                          <BookOpen className="w-3 h-3 text-primary" aria-hidden="true" />
                          <span>{item.readTime}</span>
                        </span>
                      )}
                      {typeof itemTotalViewsById[item.id] === 'number' && (
                        <span className="flex items-center gap-1 text-on-surface-variant font-medium" title="Število ogledov objave (skupaj z zunanjimi prikazi in kliki)">
                          <Eye className="w-3 h-3 text-secondary" aria-hidden="true" />
                          <span>{itemTotalViewsById[item.id]} {itemTotalViewsById[item.id] === 1 ? 'ogled' : itemTotalViewsById[item.id] === 2 ? 'ogleda' : 'ogledov'}</span>
                        </span>
                      )}
                      {item.likesCount !== undefined && (
                        <span className="flex items-center gap-1 text-on-surface-variant font-medium" title="Število všečkov objave">
                          <ThumbsUp className="w-3 h-3 text-primary" aria-hidden="true" />
                          <span>{(Number(item.likesCount) || 0) + (Number(item.lovesCount) || 0)}</span>
                        </span>
                      )}
                      {item.type === 'event' && item.interestedCount !== undefined && item.interestedCount !== null && (
                        <span className="flex items-center gap-1 text-sky-600 dark:text-sky-400 font-medium" title="Zainteresirani obiskovalci">
                          <Users className="w-3 h-3" aria-hidden="true" />
                          <span>{item.interestedCount} zainteresiranih</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                <div className="self-end sm:self-center shrink-0 flex items-center gap-2">
                  <AdminEditPostButton
                    id={item.id}
                    type={item.type === 'ad' ? 'ad' : item.type === 'event' ? 'event' : item.type === 'deal' ? 'deal' : 'post'}
                    showLabel={true}
                    className="px-2.5 py-1.5 rounded-lg bg-primary/10 hover:bg-primary/20 text-primary text-xs font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer disabled:opacity-50"
                    fallbackItem={{
                      id: item.id,
                      title: item.title,
                      content: item.description,
                      price: item.price,
                      location: item.location,
                      authorName: authorProfile.name,
                      categoryName: item.category,
                      imageUrl: item.imageUrl,
                    }}
                  />
                  <a
                    href={externalTargetUrl || itemUrl}
                    target={externalTargetUrl ? '_blank' : undefined}
                    rel={externalTargetUrl ? 'noopener noreferrer' : undefined}
                    onClick={
                      externalTargetUrl
                        ? undefined
                        : (e) => {
                            e.preventDefault();
                            handleCardClick(item);
                          }
                    }
                    className="inline-flex items-center gap-1 text-xs font-bold text-primary group-hover:translate-x-0.5 transition-transform hover:underline"
                  >
                    {externalTargetUrl ? 'Odpri vir ↗' : 'Odpri objavo →'}
                  </a>
                </div>
              </article>
              </div>
              );
            })}
          </div>
        )}
      </div>
      )}
    </div>
  );
}
