import React, { useState, useEffect, lazy, Suspense } from "react";
import { ShareMenu } from "../ShareMenu";
import { BookmarkButton } from "../BookmarkButton";
import { ReportButton } from "../ReportButton";
import { LikeButton } from "../LikeButton";
import { Heart, MessageCircle, Edit3, Check, Ban, ArrowRight, ExternalLink, Trash2, Loader2, BookOpen, Clock, Camera, Paperclip, Eye, MapPin } from 'lucide-react';
import { FirestorePost, deletePostInFirestore, deleteAdInFirestore, deleteEventInFirestore } from "../../services/firestoreService";
import { useAuth } from "../../contexts/AuthContext";
import { AdPost } from "./AdPost";
import { DealPost } from "./DealPost";
import { EventPost } from "./EventPost";
import { PostModeMedia } from "./PostModeMedia";
import { getExternalSourceUrl, inferPostEntryType } from "../../utils/postModeUtils";
import type { EditablePostItem } from "./EditPostModal";

const EditPostModal = lazy(() => import("./EditPostModal").then(m => ({ default: m.EditPostModal })));
import { PromotedBadge } from "../common/PromotedBadge";
import { UserDisplayName } from "../common/UserDisplayName";
import { UserAvatar } from "../common/UserAvatar";
import { resolveUserUploadedAvatar } from "../../utils/avatarUtils";
import { isItemPromotedInSection } from "../../services/promotionService";
import { parseEventDateInfo, resolveEventDisplayDate, formatSlovenianDate } from "../../utils/dateUtils";
import { getPlainTextSnippet, formatViewsCount } from "../../utils/textUtils";
import { handleImageFallbackError, getActiveFallbackImage } from "../../services/portalSettingsService";
import { buildPostUrl, buildTagUrl, navigateApp, slugify } from "../../utils/urlUtils";
import { parseTags } from "../../utils/tagUtils";
import { ResilientEmbedImage } from "../common/EmbedThumbnailPlaceholder";
import { EmbedSourceBadge } from "../common/ExternalSourceEmbedCard";
import {
  filterRealStoredImages,
  getDirectVideoThumbnailUrl,
  resolvePostExternalUrlCandidate,
  useResolvedExternalEmbedState,
} from "../../services/externalEmbedService";
import { OutboundMetricsCounter } from "../common/OutboundMetricsCounter";
import { useOutboundCardMetrics } from "../../services/postMetricsService";
import type { PostDetailTarget, PromotionTargetSection } from "../../types";

export interface FirestorePostCardProps {
  post: FirestorePost;
  feedSection?: PromotionTargetSection;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
}

export const FirestorePostCard: React.FC<FirestorePostCardProps> = ({ post, feedSection, onNavigatePost, onTagClick }) => {
  const normalizedTags = parseTags(post.tags);
  const { currentUser, users } = useAuth();
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);

  const effectiveAuthorAvatar = React.useMemo(() => {
    return resolveUserUploadedAvatar(post.authorAvatar, post.authorId, post.authorName, users);
  }, [post.authorAvatar, post.authorId, post.authorName, users]);

  const isDeal = post.category === 'deal' || 
                 post.category === 'ugodnosti' || 
                 post.category?.startsWith('deal') || 
                 post.categoryName === 'Ugodnosti' || 
                 post.categoryName === 'Ugodnost' ||
                 post.id.startsWith('deal-') || 
                 post.id.startsWith('hero-bento-') ||
                 Boolean(post.price && post.category !== 'ad' && post.category !== 'event');

  const isDelegatedCardType = post.category === 'ad' || isDeal || post.category === 'event';
  const portalBrokenFallback = getActiveFallbackImage(false);
  const realStoredImages = React.useMemo(
    () => filterRealStoredImages([post.imageUrl, ...(post.images || []), ...(post.imageUrls || [])], portalBrokenFallback),
    [post.imageUrl, post.images, post.imageUrls, portalBrokenFallback]
  );
  const hasDbImage = realStoredImages.length > 0;
  const sourceEmbedUrl = !isDelegatedCardType
    ? resolvePostExternalUrlCandidate(post, { includeSocialEmbeds: true, skipRichTextLinks: true })
    : undefined;
  const candidateExternalUrl = !hasDbImage ? sourceEmbedUrl : undefined;
  const { data: resolvedEmbedMeta, isLoading: isExternalMetaLoading } = useResolvedExternalEmbedState(
    candidateExternalUrl,
    !candidateExternalUrl || hasDbImage || isDelegatedCardType
  );
  const extractedEmbedImage = (!hasDbImage
    ? (resolvedEmbedMeta?.imageUrl || getDirectVideoThumbnailUrl(post.embedCode || candidateExternalUrl))
    : '') || '';

  const resolveInitialImage = () => {
    if (realStoredImages[0]) return realStoredImages[0];
    if (extractedEmbedImage) return extractedEmbedImage;
    if (!sourceEmbedUrl) {
      return getActiveFallbackImage(true, post.category === 'event' ? 'event' : post.category === 'ad' ? 'ad' : 'blog') || '';
    }
    return '';
  };
  const [imgSrc, setImgSrc] = useState<string>(resolveInitialImage());
  const [hasImgError, setHasImgError] = useState<boolean>(false);

  useEffect(() => {
    setImgSrc(resolveInitialImage());
    setHasImgError(false);
  }, [realStoredImages, extractedEmbedImage, sourceEmbedUrl]);

  const handleImageError = () => {
    const fallback = getActiveFallbackImage(false);
    if (fallback && imgSrc !== fallback) {
      setImgSrc(fallback);
      return;
    }
    setHasImgError(true);
  };

  const isAdminOrSuper = currentUser?.role === 'superadmin' || currentUser?.role === 'admin';
  const isAuthor = currentUser?.id === post.authorId;
  const canEdit = isAdminOrSuper || isAuthor;

  const externalTargetUrl = !isDelegatedCardType
    ? getExternalSourceUrl({
        postEntryType: post.postEntryType,
        embedCode: post.embedCode,
        isExternalEmbed: post.isExternalEmbed,
        externalUrl: post.externalUrl || sourceEmbedUrl,
        dealLink: post.dealLink,
        sourceDomain: post.sourceDomain || resolvedEmbedMeta?.domain,
        sourceName: post.sourceName || resolvedEmbedMeta?.siteName,
      })
    : undefined;

  const {
    ref: cardRef,
    impressionsCount,
    clicksCount,
    recordClick: recordOutboundClick,
  } = useOutboundCardMetrics({
    id: post.id,
    type: 'blog',
    url: externalTargetUrl || undefined,
    enabled: !isDelegatedCardType && Boolean(post.id),
  });

  // Hide post if it is a draft, rejected, or archived, unless viewed by admin or author
  if (post.status === 'osnutek' || post.status === 'rejected' || post.status === 'archived') {
    if (!canEdit) {
      return null;
    }
  }

  const handleDelete = async () => {
    if (!window.confirm(`Ali ste prepričani, da želite izbrisati objavo "${post.title}"?`)) {
      return;
    }
    setIsDeleting(true);
    try {
      if (post.category === 'ad') {
        await deleteAdInFirestore(post.id);
      } else if (post.category === 'event') {
        await deleteEventInFirestore(post.id);
      } else {
        await deletePostInFirestore(post.id);
      }
    } catch (err) {
      console.error('Napaka pri brisanju objave:', err);
      alert('Prišlo je do napake pri brisanju objave.');
    } finally {
      setIsDeleting(false);
    }
  };

  const editableItem: EditablePostItem = {
    id: post.id,
    type: isDeal ? 'deal' : post.category === 'ad' ? 'ad' : post.category === 'event' ? 'event' : 'post',
    title: post.title,
    subtitle: post.subtitle,
    content: post.content,
    category: isDeal ? (post.category && post.category !== 'blog' && post.category !== 'post' ? post.category : 'deal') : post.category,
    categoryName: isDeal ? (post.categoryName || 'Ugodnosti') : post.categoryName,
    authorName: post.authorName,
    authorId: post.authorId,
    authorRole: post.authorRole,
    authorAvatar: post.authorAvatar,
    status: post.status || 'published',
    imageUrl: post.imageUrl,
    images: post.images,
    attachments: post.attachments,
    price: post.price,
    oldPrice: post.oldPrice,
    newPrice: post.newPrice,
    startDate: post.startDate,
    expirationDate: post.expirationDate,
    discount: post.discount,
    promoCode: post.promoCode,
    dealLink: post.dealLink,
    location: post.location,
    eventDate: post.eventDate,
    eventTime: post.eventTime,
    eventDates: post.eventDates,
    eventSchedule: post.eventSchedule,
    ticketUrl: post.ticketUrl,
    embedCode: post.embedCode,
    embedOrientation: post.embedOrientation,
    isExternalEmbed: post.isExternalEmbed,
    externalUrl: post.externalUrl,
    sourceName: post.sourceName,
    sourceDomain: post.sourceDomain,
    sourceFavicon: post.sourceFavicon,
    fetchedAt: post.fetchedAt,
    tags: normalizedTags.length > 0 ? normalizedTags : undefined,
    rejectionReason: post.rejectionReason,
  };

  // Evaluate promotion against the active feed section when provided
  const resolvedPromoSection: PromotionTargetSection =
    feedSection || (isDeal ? 'deals' : post.category === 'ad' ? 'ads' : post.category === 'event' ? 'events' : 'blog');
  const isPostPromoted = Boolean(
    post.promotion
      ? isItemPromotedInSection(post, resolvedPromoSection)
      : (post.isPromoted && (!post.promotedUntil || new Date(post.promotedUntil).getTime() > Date.now()))
  );
  const promoBadge = post.promotionBadgeType || post.promotion?.badgeType || 'PROMO';

  const renderAdminCardActions = () => {
    if (!isAuthor || isAdminOrSuper) return null;
    return (
      <div className="absolute top-2 right-2 z-20 flex items-center gap-1.5 bg-surface-container-lowest/90 backdrop-blur-md px-2 py-1 rounded-xl shadow-md border border-surface-container">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setIsEditModalOpen(true);
          }}
          className="px-2 py-1 rounded-lg text-xs font-semibold bg-primary/10 hover:bg-primary/20 text-primary flex items-center gap-1 transition-colors cursor-pointer"
          title="Uredi objavo (Skrbnik / Avtor)"
          aria-label="Uredi objavo"
        >
          <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
          <span>Uredi</span>
        </button>
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            handleDelete();
          }}
          disabled={isDeleting}
          className="p-1 rounded-lg text-xs font-semibold hover:bg-error/15 text-outline hover:text-error flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50"
          title="Izbriši objavo"
          aria-label="Izbriši objavo"
        >
          {isDeleting ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin text-error" aria-hidden="true" />
          ) : (
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          )}
        </button>
      </div>
    );
  };

  if (post.category === 'ad') {
    return (
      <div className="relative group/card">
        {renderAdminCardActions()}
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5 pointer-events-none">
          {isPostPromoted && !canEdit && <PromotedBadge type={promoBadge} size="sm" />}
        </div>
        <AdPost
          id={post.id}
          title={post.title}
          subtitle={post.subtitle}
          price={post.price || "Po dogovoru"}
          author={post.authorName}
          authorName={post.authorName}
          authorId={post.authorId}
          authorAvatar={effectiveAuthorAvatar || post.authorAvatar}
          authorRole={post.authorRole}
          location="Slovenija"
          date="Ravno objavljeno"
          description={post.content}
          categoryName="Mali oglas"
          category="oglasi"
          image={post.imageUrl}
          likesCount={post.likesCount || 0}
          tags={normalizedTags}
          isPromoted={isPostPromoted}
          promotionBadgeType={promoBadge}
          isExternalEmbed={post.isExternalEmbed}
          postEntryType={post.postEntryType}
          externalUrl={post.externalUrl}
          embedCode={post.embedCode}
          sourceName={post.sourceName}
          sourceDomain={post.sourceDomain}
          sourceFavicon={post.sourceFavicon}
          fetchedAt={post.fetchedAt}
          onNavigatePost={onNavigatePost}
          onTagClick={onTagClick}
        />
        {isEditModalOpen && (
          <Suspense fallback={null}>
            <EditPostModal
              isOpen={isEditModalOpen}
              onClose={() => setIsEditModalOpen(false)}
              item={editableItem}
              onSaved={() => setIsEditModalOpen(false)}
            />
          </Suspense>
        )}
      </div>
    );
  }

  if (isDeal) {
    return (
      <div className="relative group/card">
        {renderAdminCardActions()}
        <DealPost
          id={post.id}
          title={post.title}
          subtitle={post.subtitle}
          discount={post.discount || post.price || "Ugodnost"}
          oldPrice={post.oldPrice}
          newPrice={post.newPrice}
          startDate={post.startDate}
          expirationDate={post.expirationDate}
          author={post.authorName}
          authorName={post.authorName}
          authorId={post.authorId}
          authorRole={post.authorRole || "Partner"}
          authorAvatar={effectiveAuthorAvatar || post.authorAvatar}
          date={post.expirationDate ? `Velja do ${post.expirationDate}` : "Aktualno"}
          description={post.content}
          image={post.imageUrl}
          code={post.promoCode}
          link={post.dealLink}
          categoryName={post.categoryName || "Ugodnosti"}
          category="ugodnosti"
          region={post.location || "Slovenija"}
          verifiedText="Preverjeno"
          votesCount={post.likesCount ?? (post as any).votes ?? 0}
          tags={normalizedTags}
          isPromoted={isPostPromoted}
          promotionBadgeType={promoBadge}
          isExternalEmbed={post.isExternalEmbed}
          postEntryType={post.postEntryType}
          externalUrl={post.externalUrl || post.dealLink}
          embedCode={post.embedCode}
          sourceName={post.sourceName}
          sourceDomain={post.sourceDomain}
          sourceFavicon={post.sourceFavicon}
          fetchedAt={post.fetchedAt}
          onNavigatePost={onNavigatePost}
          onTagClick={onTagClick}
        />
        {isEditModalOpen && (
          <Suspense fallback={null}>
            <EditPostModal
              isOpen={isEditModalOpen}
              onClose={() => setIsEditModalOpen(false)}
              item={editableItem}
              onSaved={() => setIsEditModalOpen(false)}
            />
          </Suspense>
        )}
      </div>
    );
  }

  if (post.category === 'event') {
    const resolvedDate = resolveEventDisplayDate(post);
    return (
      <div className="relative group/card">
        {renderAdminCardActions()}
        <div className="absolute top-2 right-2 z-10 flex items-center gap-1.5 pointer-events-none">
          {isPostPromoted && !canEdit && <PromotedBadge type={promoBadge} size="sm" />}
        </div>
        <EventPost
          id={post.id}
          title={post.title}
          subtitle={post.subtitle}
          organizer={post.authorName}
          authorName={post.authorName}
          authorId={post.authorId}
          authorAvatar={effectiveAuthorAvatar || post.authorAvatar}
          authorRole={post.authorRole}
          categoryName={post.categoryName || "Dogodek"}
          category="dogodki"
          location={resolvedDate.location || post.location || "Slovenija"}
          date={resolvedDate.dateInfo.fullDate}
          eventTime={resolvedDate.eventTime || post.eventTime}
          eventDates={post.eventDates}
          eventSchedule={post.eventSchedule}
          month={resolvedDate.dateInfo.month}
          day={resolvedDate.dateInfo.day}
          price={post.price || "Vstop prost"}
          ticketUrl={post.ticketUrl}
          description={post.content}
          image={post.imageUrl}
          likesCount={post.likesCount || 0}
          tags={normalizedTags}
          isPromoted={isPostPromoted}
          promotionBadgeType={promoBadge}
          embedCode={post.embedCode}
          postEntryType={post.postEntryType}
          externalUrl={post.externalUrl}
          isExternalEmbed={post.isExternalEmbed}
          onNavigatePost={onNavigatePost}
          onTagClick={onTagClick}
        />
        {isEditModalOpen && (
          <Suspense fallback={null}>
            <EditPostModal
              isOpen={isEditModalOpen}
              onClose={() => setIsEditModalOpen(false)}
              item={editableItem}
              onSaved={() => setIsEditModalOpen(false)}
            />
          </Suspense>
        )}
      </div>
    );
  }

  const bookmarkData = {
    type: 'blog',
    category: post.category || 'blog',
    categoryName: post.categoryName,
    subcategory: post.subcategory,
    subcategoryName: post.subcategoryName,
    title: post.title,
    author: post.authorName,
    authorName: post.authorName,
    authorId: post.authorId,
    authorRole: post.authorRole,
    authorAvatar: effectiveAuthorAvatar || post.authorAvatar,
    date: formatSlovenianDate(post.createdAt) || 'Nedavno',
    location: post.location,
    description: post.content,
    image: post.imageUrl || extractedEmbedImage || (imgSrc && !hasImgError ? imgSrc : undefined),
    tags: normalizedTags.length > 0 ? normalizedTags : undefined,
    embedCode: post.embedCode,
    externalUrl: post.externalUrl,
    isExternalEmbed: post.isExternalEmbed,
  };

  const roleLabels: Record<string, string> = {
    superadmin: 'Glavni skrbnik',
    admin: 'Skrbnik',
    verified: 'Preverjen uporabnik',
    registered: 'Registriran',
    guest: 'Gost',
  };

  const isActivelyPromoted = isPostPromoted;
  const badgeType = post.promotionBadgeType || post.promotion?.badgeType || 'PROMO';

  const postUrl = buildPostUrl({
    type: 'blog',
    id: post.id,
    title: post.title,
    category: post.category,
    categoryName: post.categoryName,
    subcategory: post.subcategory,
    subcategoryName: post.subcategoryName,
  });

  const authorUrl = `/avtor/${slugify(post.authorName)}`;

  const handleOpenDetail = (e?: React.MouseEvent) => {
    if (externalTargetUrl) {
      return;
    }
    recordOutboundClick();
    if (e) e.preventDefault();
    if (onNavigatePost) {
      const targetType = isDeal ? 'deal' : post.category === 'event' ? 'event' : post.category === 'ad' ? 'ad' : 'blog';
      onNavigatePost({
        type: targetType,
        id: post.id,
        titleSlug: slugify(post.title),
        categorySlug: slugify(post.categoryName || post.category || (isDeal ? 'akcije' : 'blog')),
        subcategorySlug: post.subcategoryName || post.subcategory ? slugify(post.subcategoryName || post.subcategory) : undefined,
        initialData: {
          id: post.id,
          title: post.title,
          category: post.category,
          categoryName: post.categoryName,
          author: post.authorName,
          authorRole: post.authorRole,
          authorAvatar: post.authorAvatar,
          image: imgSrc || post.imageUrl || '',
          images: post.images || post.imageUrls || (imgSrc ? [imgSrc] : []),
          description: post.content,
          embedCode: post.embedCode,
          embedOrientation: post.embedOrientation,
          date: formatSlovenianDate(post.createdAt) || 'Nedavno',
          likesCount: post.likesCount || 0,
          votes: post.likesCount || 0,
          commentsCount: post.commentsCount || 0,
          viewsCount: post.viewsCount || 0,
          tags: normalizedTags.length > 0 ? normalizedTags : undefined,
        },
      });
    } else {
      window.history.pushState({ type: 'blog', id: post.id }, '', postUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const plainSnippet = getPlainTextSnippet(post.content);
  const wordCount = plainSnippet ? plainSnippet.split(/\s+/).filter(Boolean).length : 0;
  const readMinutes = Math.max(1, Math.round(wordCount / 180));
  const galleryCount = Array.isArray(post.images) && post.images.length > 0
    ? post.images.length
    : Array.isArray(post.imageUrls) && post.imageUrls.length > 0
      ? post.imageUrls.length
      : (imgSrc ? 1 : 0);
  const attachmentsCount = Array.isArray(post.attachments) ? post.attachments.length : 0;

  const entryMode = inferPostEntryType({
    postEntryType: post.postEntryType,
    embedCode: post.embedCode,
    isExternalEmbed: post.isExternalEmbed,
    externalUrl: post.externalUrl || sourceEmbedUrl,
    dealLink: post.dealLink,
    sourceDomain: post.sourceDomain || resolvedEmbedMeta?.domain,
    sourceName: post.sourceName || resolvedEmbedMeta?.siteName,
  });

  const isEmbedMode = entryMode === 'embed' && Boolean(post.embedCode?.trim());
  const previewThumb = imgSrc || (!hasImgError ? realStoredImages[0] : undefined);

  return (
    <article
      ref={cardRef}
      className={`px-3 sm:px-4 py-3.5 transition-colors hover:bg-surface-container-low/50 flex items-start gap-3 relative group/article ${
        isActivelyPromoted ? 'bg-amber-50/35' : 'bg-white'
      }`}
    >
      <a
        href={authorUrl}
        data-author-name={post.authorName}
        data-author-id={post.authorId}
        data-author-avatar={effectiveAuthorAvatar || ''}
        data-author-role={post.authorRole}
        data-post-id={post.id}
        data-post-type={post.category === 'deal' || post.category === 'ugodnosti' ? 'deal' : post.category === 'event' ? 'event' : 'blog'}
        data-post-title={post.title}
        data-post-image={post.imageUrl || (post.images && post.images[0])}
        data-post-category={post.categoryName || post.category}
        data-post-price={post.price || post.discount}
        data-post-location={post.location}
        className="w-10 h-10 rounded-full shrink-0 hover:opacity-85 transition-opacity mt-0.5 focus:outline-none overflow-hidden"
        title={`Ogled profila avtorja: ${post.authorName}`}
      >
        <UserAvatar
          src={effectiveAuthorAvatar}
          name={post.authorName}
          userId={post.authorId}
          role={post.authorRole}
          size="md"
          className="w-10 h-10"
        />
      </a>

      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        {post.status === 'osnutek' && (
          <div className="bg-amber-500/10 border border-amber-500/25 rounded-xl px-3 py-1 text-xs text-amber-800 flex items-center gap-2 font-semibold">
            <span>Osnutek – ta objava še ni javno objavljena</span>
          </div>
        )}
        {post.status === 'rejected' && (
          <div className="bg-error/10 border border-error/20 rounded-xl p-2 text-xs text-error flex items-center gap-2">
            <Ban className="w-3.5 h-3.5 shrink-0" />
            <span>Ta objava je bila zavrnjena {post.rejectionReason && `(Razlog: ${post.rejectionReason})`}</span>
          </div>
        )}

        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap text-[13px] leading-tight min-w-0">
            <a
              href={authorUrl}
              data-author-name={post.authorName}
              data-author-id={post.authorId}
              data-author-avatar={effectiveAuthorAvatar || ''}
              data-author-role={post.authorRole}
              data-post-id={post.id}
              data-post-type={post.category === 'deal' || post.category === 'ugodnosti' ? 'deal' : post.category === 'event' ? 'event' : 'blog'}
              data-post-title={post.title}
              data-post-image={post.imageUrl || (post.images && post.images[0])}
              data-post-category={post.categoryName || post.category}
              data-post-price={post.price || post.discount}
              data-post-location={post.location}
              className="font-bold text-on-surface hover:underline truncate"
              title={`Ogled profila avtorja: ${post.authorName}`}
            >
              <UserDisplayName name={post.authorName} role={post.authorRole} userId={post.authorId} users={users} />
            </a>
            <span className="text-outline-variant" aria-hidden="true">·</span>
            <span className="text-on-surface-variant whitespace-nowrap">{formatSlovenianDate(post.createdAt) || 'Nedavno'}</span>
            {(post.categoryName || post.category) && (
              <>
                <span className="text-outline-variant" aria-hidden="true">·</span>
                <span className="text-on-surface-variant whitespace-nowrap">{post.categoryName || post.category}</span>
              </>
            )}
            {post.location && post.location !== 'Slovenija' && (
              <>
                <span className="text-outline-variant" aria-hidden="true">·</span>
                <span className="text-on-surface-variant inline-flex items-center gap-0.5 whitespace-nowrap">
                  <MapPin className="w-3 h-3 shrink-0" />
                  {post.location}
                </span>
              </>
            )}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isActivelyPromoted && (
              <div className="mr-0.5">
                <PromotedBadge type={badgeType} size="sm" />
              </div>
            )}
            {canEdit && (
              <div className="flex items-center gap-1 mr-0.5">
                <button
                  type="button"
                  onClick={() => setIsEditModalOpen(true)}
                  className="p-1 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors cursor-pointer"
                  title="Uredi objavo"
                  aria-label="Uredi objavo"
                >
                  <Edit3 className="w-3.5 h-3.5" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={handleDelete}
                  disabled={isDeleting}
                  className="p-1 rounded-full hover:bg-error/15 text-outline hover:text-error transition-colors cursor-pointer disabled:opacity-50"
                  title="Izbriši objavo"
                  aria-label="Izbriši objavo"
                >
                  {isDeleting ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin text-error" aria-hidden="true" />
                  ) : (
                    <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
            <ReportButton
              targetId={post.id}
              targetType={post.category === 'deal' ? 'deal' : post.category === 'event' ? 'event' : post.category === 'ad' ? 'ad' : 'post'}
              targetTitle={post.title}
              targetAuthor={post.authorName}
            />
          </div>
        </div>

        {isEmbedMode ? (
          <div className="flex flex-col gap-2">
            <a
              href={externalTargetUrl || postUrl}
              target={externalTargetUrl ? "_blank" : undefined}
              rel={externalTargetUrl ? "noopener noreferrer" : undefined}
              onClick={externalTargetUrl ? recordOutboundClick : handleOpenDetail}
              className="group/rss block"
              title={externalTargetUrl ? "Odpri izvirni vir v novem zavihku" : "Odpri samostojno stran objave"}
            >
              <h3 className="text-[15px] font-semibold text-on-surface leading-snug group-hover/rss:text-primary transition-colors line-clamp-2">
                {post.title}
              </h3>
              {plainSnippet && (
                <p className="text-[13px] text-on-surface-variant line-clamp-2 leading-snug mt-0.5">
                  {plainSnippet}
                </p>
              )}
            </a>
            <PostModeMedia
              entryType={post.postEntryType}
              postType={post.category === 'deal' ? 'deal' : 'blog'}
              title={post.title}
              description={plainSnippet}
              imageUrl={imgSrc}
              fallbackImages={[...realStoredImages.slice(1), ...(resolvedEmbedMeta?.images || [])]}
              embedCode={post.embedCode}
              embedOrientation={post.embedOrientation}
              externalUrl={post.externalUrl || sourceEmbedUrl}
              dealLink={post.dealLink}
              sourceDomain={post.sourceDomain || resolvedEmbedMeta?.domain}
              sourceName={post.sourceName || resolvedEmbedMeta?.siteName}
              sourceFavicon={post.sourceFavicon || resolvedEmbedMeta?.faviconUrl}
              isExternalEmbed={post.isExternalEmbed}
            />
          </div>
        ) : (
          <a
            href={externalTargetUrl || postUrl}
            target={externalTargetUrl ? "_blank" : undefined}
            rel={externalTargetUrl ? "noopener noreferrer" : undefined}
            onClick={externalTargetUrl ? recordOutboundClick : handleOpenDetail}
            className="group/rss flex flex-col sm:flex-row gap-3 items-start rounded-2xl border border-outline-variant/80 overflow-hidden bg-white hover:bg-surface-container-low/40 transition-colors"
            title={externalTargetUrl ? "Odpri izvirni vir v novem zavihku" : "Odpri samostojno stran objave"}
          >
            {previewThumb && (
              <div className="w-full sm:w-40 sm:shrink-0 bg-surface-container-low overflow-hidden flex items-center justify-center sm:self-stretch">
                <ResilientEmbedImage
                  src={previewThumb}
                  fallbackSrcs={[...realStoredImages.slice(1), ...(resolvedEmbedMeta?.images || [])]}
                  alt={post.title}
                  className="w-full h-auto block"
                  loading="lazy"
                  showLoadingShimmer={false}
                  isMetadataLoading={false}
                  onAllImagesFailed={() => setHasImgError(true)}
                  placeholderProps={{
                    postType: post.category === 'deal' ? 'deal' : 'blog',
                    title: post.title,
                    sourceDomain: post.sourceDomain || resolvedEmbedMeta?.domain,
                    sourceName: post.sourceName || resolvedEmbedMeta?.siteName,
                    sourceFavicon: post.sourceFavicon || resolvedEmbedMeta?.faviconUrl,
                    externalUrl: post.externalUrl || sourceEmbedUrl,
                    variant: 'card',
                  }}
                />
              </div>
            )}
            <div className="flex-1 min-w-0 p-3 flex flex-col justify-between gap-1.5">
              <h3 className="text-[15px] font-semibold text-on-surface leading-snug group-hover/rss:text-primary transition-colors line-clamp-2">
                {post.title}
              </h3>
              {(plainSnippet || post.subtitle?.trim()) && (
                <p className="text-[13px] text-on-surface-variant line-clamp-2 leading-snug">
                  {plainSnippet || post.subtitle?.trim()}
                </p>
              )}
              <span className="inline-flex items-center gap-1 text-[12px] font-medium text-primary mt-0.5">
                <span>{externalTargetUrl ? 'Preberi na viru' : 'Preberi članek'}</span>
                {externalTargetUrl ? <ExternalLink className="w-3 h-3" aria-hidden="true" /> : <ArrowRight className="w-3 h-3" aria-hidden="true" />}
              </span>
            </div>
          </a>
        )}

        {normalizedTags.length > 0 && (
          <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
            {normalizedTags.slice(0, 3).map((tag, idx) => (
              <a
                key={`${tag}-${idx}`}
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
                className="text-[12px] text-primary hover:underline whitespace-nowrap"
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
              id={post.id}
              targetType={post.category === 'deal' ? 'deal' : post.category === 'event' ? 'event' : post.category === 'ad' ? 'ad' : 'blog'}
              initialLikesCount={post.likesCount || 0}
              initialLikedBy={(post as any).likedBy}
              itemTitle={post.title}
              authorId={post.authorId}
              targetUrl={externalTargetUrl || undefined}
              showCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              className="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-rose-500 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <ShareMenu
              id={post.id}
              type={post.category === 'deal' ? 'deal' : post.category === 'event' ? 'event' : post.category === 'ad' ? 'ad' : 'blog'}
              title={post.title}
              description={post.content}
              url={`${window.location.origin}${postUrl}`}
              imageUrl={(post as any).image || post.imageUrl || (post.images && post.images[0]) || extractedEmbedImage || (imgSrc && !hasImgError ? imgSrc : undefined)}
              category={post.categoryName || post.category}
              author={post.authorName}
              price={(post as any).price}
              location={(post as any).location || (post as any).region}
              discount={(post as any).discount}
              date={(post as any).date}
              showCount={true}
              inlineCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              initialSharesCount={post.sharesCount || 0}
              buttonClassName="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <BookmarkButton
              id={post.id}
              iconClassName="w-3.5 h-3.5"
              className="h-7 w-7 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
              data={bookmarkData}
            />
          </div>
          {post.id && (
            <OutboundMetricsCounter
              impressionsCount={impressionsCount}
              clicksCount={clicksCount}
              isExternalLink={Boolean(externalTargetUrl)}
            />
          )}
        </div>

        {isEditModalOpen && (
          <Suspense fallback={null}>
            <EditPostModal
              isOpen={isEditModalOpen}
              onClose={() => setIsEditModalOpen(false)}
              item={editableItem}
            />
          </Suspense>
        )}
      </div>
    </article>
  );
};
