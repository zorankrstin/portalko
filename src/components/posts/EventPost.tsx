import React, { useState, useEffect, useMemo } from "react";
import { ShareMenu } from "../ShareMenu";
import { BookmarkButton } from "../BookmarkButton";
import { ReportButton } from "../ReportButton";
import { AdminEditPostButton } from "../common/AdminEditPostButton";
import { OutboundMetricsCounter } from "../common/OutboundMetricsCounter";
import { useOutboundCardMetrics } from "../../services/postMetricsService";
import { LikeButton } from "../LikeButton";
import { MapPin, Star, Ticket, Clock, ExternalLink, Calendar } from 'lucide-react';
import { PromotedBadge } from "../common/PromotedBadge";
import { PromotionBadgeType, PostDetailTarget, EventScheduleSlot, PostEntryType } from "../../types";
import { getExternalSourceUrl, inferPostEntryType } from "../../utils/postModeUtils";
import { PostModeMedia } from "./PostModeMedia";
import { getPlainTextSnippet } from "../../utils/textUtils";
import { getActiveFallbackImage } from "../../services/portalSettingsService";
import { buildPostUrl, buildTagUrl, navigateApp, slugify } from "../../utils/urlUtils";
import { parseTags } from "../../utils/tagUtils";
import { useEventFilter } from "../../contexts/EventFilterContext";
import { useAuth } from "../../contexts/AuthContext";
import { isDummyAvatar, isUserUploadedAvatar, resolveUserUploadedAvatar, KNOWN_ADMIN_IDS } from "../../utils/avatarUtils";
import { UserAvatar } from "../common/UserAvatar";
import { resolveEventDisplayDate } from "../../utils/dateUtils";
import { VerifiedBadge } from "../common/VerifiedBadge";
import { isUserVerified } from "../../utils/userVerificationUtils";
import { EventReminderButton } from "../events/EventReminderButton";
import { ResilientEmbedImage } from "../common/EmbedThumbnailPlaceholder";
import { EmbedSourceBadge } from "../common/ExternalSourceEmbedCard";
import {
  filterRealStoredImages,
  getDirectVideoThumbnailUrl,
  resolvePostExternalUrlCandidate,
  useResolvedExternalEmbedState,
} from "../../services/externalEmbedService";

export interface EventPostProps {
  id?: string;
  title?: string;
  subtitle?: string;
  organizer?: string;
  author?: string;
  authorName?: string;
  authorId?: string;
  authorAvatar?: string;
  authorRole?: string;
  categoryName?: string;
  category?: string;
  subcategory?: string;
  subcategoryName?: string;
  location?: string;
  region?: string;
  date?: string;
  eventDate?: string;
  time?: string;
  eventTime?: string;
  eventDates?: string[];
  eventSchedule?: EventScheduleSlot[];
  month?: string;
  day?: string;
  price?: string;
  ticketUrl?: string;
  description?: string;
  image?: string;
  images?: string[];
  interestedCount?: string | number;
  likesCount?: number | string;
  lovesCount?: number | string;
  dislikesCount?: number | string;
  tags?: string[] | string;
  isPromoted?: boolean;
  promotionBadgeType?: PromotionBadgeType;
  embedCode?: string;
  externalUrl?: string;
  isExternalEmbed?: boolean;
  postEntryType?: PostEntryType;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
  onAuthorClick?: (author: { name: string; id?: string; avatar?: string; role?: string; fromPostTarget?: PostDetailTarget }) => void;
  onCategoryClick?: (category?: string, categoryName?: string, subcategory?: string, subcategoryName?: string) => void;
  onLocationClick?: (location?: string, region?: string) => void;
  layout?: 'list' | 'grid';
}

export const EventPost: React.FC<EventPostProps> = ({ 
  id = "event",
  title: rawTitle,
  subtitle,
  organizer,
  author,
  authorName,
  authorId,
  authorAvatar,
  authorRole: rawAuthorRole,
  categoryName: rawCategoryName,
  category = "dogodki",
  subcategory,
  subcategoryName,
  location: rawLocation,
  region,
  date: rawDate,
  eventDate,
  time,
  eventTime,
  eventDates,
  eventSchedule,
  month: rawMonth,
  day: rawDay,
  price,
  ticketUrl,
  description: rawDescription,
  image,
  images,
  interestedCount = 86,
  likesCount = 0,
  lovesCount = 0,
  dislikesCount = 0,
  tags,
  isPromoted = false,
  promotionBadgeType = 'PROMO',
  embedCode,
  externalUrl,
  isExternalEmbed,
  postEntryType,
  onNavigatePost,
  onTagClick,
  onAuthorClick,
  onCategoryClick,
  onLocationClick,
  layout = 'list',
}) => {
  const isGrid = layout === 'grid';
  const isDemoEvent = !id || id === 'event';
  const title = rawTitle ?? (isDemoEvent ? "Literarni večer z domačimi avtorji in akustični koncert Dua Sever" : "Dogodek");
  const categoryName = rawCategoryName ?? (isDemoEvent ? "Kultura & Umetnost • Kranj" : "Dogodek");
  const location = rawLocation ?? (isDemoEvent ? "Kranj, Glavni trg 12" : (region || "Slovenija"));
  const date = rawDate ?? eventDate ?? (isDemoEvent ? "Četrtek, 20. marec ob 19:00" : "");
  const month = rawMonth ?? (isDemoEvent ? "MAR" : "DOG");
  const day = rawDay ?? (isDemoEvent ? "20" : "★");
  const description = rawDescription ?? (isDemoEvent ? "Vabljeni v dvorano Mestna knjižnice Kranj na predstavitev novih pesniških zbirk gorenjskih avtorjev." : "");

  const normalizedTags = parseTags(tags);
  const { filterByEventLocation } = useEventFilter();
  const { users, currentUser } = useAuth();

  const rawAuthorCandidateRaw = authorName?.trim() || organizer?.trim() || author?.trim() || '';
  const dummyEventAuthorNames = new Set([
    'mestna knjižnica kranj',
    'luka novak',
    'luka n.',
    'maja z.',
    'janez h.',
    'tomaž b.',
    'organizator',
    'avtor',
    'uporabnik',
    'partner',
    'portalko partner',
    'neznan avtor',
  ]);
  const cleanEventAuthorId =
    !isDemoEvent &&
    authorId &&
    (['u2', 'u3', 'u4'].includes(authorId.trim().toLowerCase()) ||
      authorId.trim().toLowerCase().startsWith('organizer-mestna_knji'))
      ? undefined
      : authorId;
  const rawAuthorCandidate =
    !isDemoEvent && dummyEventAuthorNames.has(rawAuthorCandidateRaw.toLowerCase())
      ? ''
      : rawAuthorCandidateRaw;

  const matchedAuthorUser = useMemo(() => {
    if (!users || users.length === 0) return undefined;
    if (cleanEventAuthorId) {
      const byId = users.find(
        (u) =>
          u.id === cleanEventAuthorId ||
          u.googleId === cleanEventAuthorId ||
          (u.alternateIds && u.alternateIds.includes(cleanEventAuthorId))
      );
      if (byId) return byId;
    }
    if (!rawAuthorCandidate) return undefined;
    return users.find(
      (u) =>
        u.name &&
        (u.name.trim().toLowerCase() === rawAuthorCandidate.toLowerCase() ||
          slugify(u.name) === slugify(rawAuthorCandidate))
    );
  }, [users, cleanEventAuthorId, rawAuthorCandidate]);

  const effectiveAuthorId = matchedAuthorUser?.id || cleanEventAuthorId;
  const effectiveAuthorRole = matchedAuthorUser?.role || rawAuthorRole || 'Organizator';
  const effectiveAuthorDisplayName =
    (cleanEventAuthorId && matchedAuthorUser?.name?.trim()) ||
    matchedAuthorUser?.name?.trim() ||
    rawAuthorCandidate ||
    (isDemoEvent ? 'Mestna knjižnica Kranj' : 'Organizator');

  const effectiveAuthorAvatar = useMemo(() => {
    return resolveUserUploadedAvatar(
      matchedAuthorUser ? matchedAuthorUser.avatar : authorAvatar,
      effectiveAuthorId,
      effectiveAuthorDisplayName,
      users,
      currentUser
    );
  }, [authorAvatar, matchedAuthorUser, effectiveAuthorId, effectiveAuthorDisplayName, users, currentUser]);

  const handleLocationClick = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onLocationClick) {
      onLocationClick(location, region);
    } else {
      filterByEventLocation(location, region);
    }
  };
  const [currentCount, setCurrentCount] = useState<number>(
    typeof interestedCount === 'number' ? interestedCount : parseInt(String(interestedCount)) || 86
  );
  const [isInterested, setIsInterested] = useState(false);

  const postUrl = buildPostUrl({
    type: 'event',
    id,
    title,
    category,
    categoryName,
    subcategory,
    subcategoryName,
  });

  const authorUrl = `/avtor/${slugify(effectiveAuthorDisplayName)}`;

  const effectiveTime = eventTime || time;

  const distinctScheduleLocations = useMemo(() => {
    if (!eventSchedule || !Array.isArray(eventSchedule)) return [];
    const locs = eventSchedule.map(s => s.location?.trim()).filter(Boolean) as string[];
    return Array.from(new Set(locs));
  }, [eventSchedule]);
  const hasMultipleLocations = distinctScheduleLocations.length > 1;

  // Dynamically resolve next earliest upcoming date if multiple dates or schedule exist
  const resolvedDate = useMemo(() => {
    return resolveEventDisplayDate({
      eventDate: eventDate || (eventDates && eventDates[0]) || date,
      date,
      eventDates,
      eventSchedule,
      eventTime: effectiveTime,
      location,
    });
  }, [eventDate, date, eventDates, eventSchedule, effectiveTime, location]);

  const displayDate = resolvedDate.dateInfo.fullDate || date;
  const displayMonth = resolvedDate.dateInfo.month || month || 'DOG';
  const displayDay = resolvedDate.dateInfo.day || day || '★';
  const displayTime = resolvedDate.eventTime || effectiveTime;
  const displayLocation = (hasMultipleLocations ? location : (resolvedDate.location || location)) || 'Slovenija';
  const showDistinctTime = displayTime && !displayDate?.includes(displayTime);

  const externalTargetUrl = getExternalSourceUrl({
    postEntryType,
    embedCode,
    isExternalEmbed,
    externalUrl,
    link: ticketUrl,
  });

  const handleOpenDetail = (e?: React.MouseEvent) => {
    if (externalTargetUrl) {
      return;
    }
    if (e) e.preventDefault();
    if (onNavigatePost) {
      onNavigatePost({
        type: 'event',
        id,
        titleSlug: slugify(title),
        categorySlug: slugify(categoryName || category),
        subcategorySlug: subcategoryName || subcategory ? slugify(subcategoryName || subcategory) : undefined,
        initialData: {
          id,
          title,
          category,
          categoryName,
          subcategory,
          subcategoryName,
          author: effectiveAuthorDisplayName,
          authorName: effectiveAuthorDisplayName,
          organizer: effectiveAuthorDisplayName,
          authorId: effectiveAuthorId,
          authorAvatar: effectiveAuthorAvatar,
          authorRole: effectiveAuthorRole,
          image: imgSrc || image || '',
          images: (images && images.length > 0) ? images : (image ? [image] : (imgSrc ? [imgSrc] : [])),
          location: displayLocation,
          date: displayDate,
          time: displayTime,
          eventTime: displayTime,
          eventDate: resolvedDate.dateYmd,
          eventDates,
          eventSchedule,
          price,
          ticketUrl,
          description,
          tags: normalizedTags.length > 0 ? normalizedTags : undefined,
          likesCount: typeof likesCount === 'number' ? likesCount : (parseInt(String(likesCount).replace(/\D/g, ''), 10) || 0),
          interestedCount,
          embedCode,
          externalUrl: resolvedExternalUrl || externalUrl,
          isExternalEmbed: Boolean(isExternalEmbed || resolvedExternalUrl),
        },
      });
    } else {
      window.history.pushState({ type: 'event', id }, '', postUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const portalBrokenFallback = getActiveFallbackImage(false);
  const realStoredImages = useMemo(
    () => filterRealStoredImages([image, ...(images || [])], portalBrokenFallback),
    [image, images, portalBrokenFallback]
  );
  const hasDbImage = realStoredImages.length > 0;
  const sourceEmbedUrl = useMemo(
    () => resolvePostExternalUrlCandidate(
      { externalUrl, link: ticketUrl, embedCode, description },
      { includeSocialEmbeds: true, skipRichTextLinks: true }
    ),
    [externalUrl, ticketUrl, embedCode, description]
  );
  const resolvedExternalUrl = !hasDbImage ? sourceEmbedUrl : undefined;
  const { data: resolvedEmbedMeta, isLoading: isExternalMetaLoading } = useResolvedExternalEmbedState(
    resolvedExternalUrl,
    !resolvedExternalUrl || hasDbImage
  );
  const extractedImage = (!hasDbImage
    ? (resolvedEmbedMeta?.imageUrl || getDirectVideoThumbnailUrl(embedCode || resolvedExternalUrl))
    : '') || '';

  // Resolve image without forcing any hardcoded stock photo
  const resolveInitialImage = () => {
    if (realStoredImages[0]) return realStoredImages[0];
    if (extractedImage) return extractedImage;
    // Only use fallback if explicitly configured by admin for missing photos
    if (!sourceEmbedUrl) {
      const fallback = getActiveFallbackImage(true);
      return fallback || '';
    }
    return '';
  };

  const [imgSrc, setImgSrc] = useState<string>(resolveInitialImage());
  const [hasError, setHasError] = useState<boolean>(false);

  useEffect(() => {
    setImgSrc(resolveInitialImage());
    setHasError(false);
  }, [realStoredImages, extractedImage, sourceEmbedUrl]);

  const handleInterest = () => {
    setIsInterested(prev => !prev);
    setCurrentCount(prev => isInterested ? prev - 1 : prev + 1);
  };

  const handleImageError = () => {
    // If admin configured a custom fallback for broken links, switch to it
    const fallback = getActiveFallbackImage(false);
    if (fallback && imgSrc !== fallback) {
      setImgSrc(fallback);
      return;
    }
    // Otherwise, gracefully hide the broken image element
    setHasError(true);
  };

  const cleanDescription = getPlainTextSnippet(description);
  const displayPrice = price && price.trim() !== '' ? price : 'Vstop prost';
  const hasVisibleImage = !!imgSrc && !hasError;
  const shouldShowMediaSlot = Boolean(imgSrc || isExternalEmbed || externalUrl || embedCode);

  const bookmarkData = {
    type: 'event',
    category: 'events',
    title,
    organizer: effectiveAuthorDisplayName,
    author: effectiveAuthorDisplayName,
    authorName: effectiveAuthorDisplayName,
    authorId: effectiveAuthorId,
    authorAvatar: effectiveAuthorAvatar,
    authorRole: effectiveAuthorRole,
    categoryName,
    subcategory,
    subcategoryName,
    location: displayLocation,
    region,
    date: displayDate,
    eventDate: resolvedDate.dateYmd || eventDate,
    eventTime: displayTime,
    eventDates,
    eventSchedule,
    month: displayMonth,
    day: displayDay,
    price: displayPrice,
    ticketUrl,
    description: cleanDescription,
    image: hasVisibleImage ? imgSrc : undefined,
    images: realStoredImages.length > 0 ? realStoredImages : undefined,
    tags: normalizedTags.length > 0 ? normalizedTags : undefined,
    embedCode,
    externalUrl: sourceEmbedUrl || externalUrl,
    isExternalEmbed: Boolean(isExternalEmbed || sourceEmbedUrl || externalUrl),
  };

  const isAuthorVerified = isUserVerified({
    role: effectiveAuthorRole,
    userId: effectiveAuthorId,
    name: effectiveAuthorDisplayName,
    users,
  });

  const entryMode = inferPostEntryType({
    postEntryType,
    embedCode,
    isExternalEmbed,
    externalUrl: sourceEmbedUrl || externalUrl,
    sourceDomain: resolvedEmbedMeta?.domain,
    sourceName: resolvedEmbedMeta?.siteName,
  });
  const isEmbedMode = entryMode === 'embed' && Boolean(embedCode?.trim());
  const displayAuthor = effectiveAuthorDisplayName || 'Organizator';
  const displayCategory = categoryName || category || 'Dogodek';
  const eventTargetUrl = externalTargetUrl || postUrl;

  const handleAuthorAnchorClick = (e: React.MouseEvent) => {
    if (onAuthorClick) {
      e.preventDefault();
      onAuthorClick({
        name: displayAuthor,
        id: effectiveAuthorId,
        avatar: effectiveAuthorAvatar,
        role: effectiveAuthorRole,
        fromPostTarget: {
          type: 'event',
          id,
          initialData: {
            title,
            image: imgSrc,
            category: displayCategory,
            location,
          }
        }
      });
    }
  };

  const eventMetaParts: React.ReactNode[] = [];
  if (displayDate) {
    eventMetaParts.push(
      <span key="date" className="text-on-surface-variant whitespace-nowrap inline-flex items-center gap-1">
        <span>{displayDate}</span>
        {showDistinctTime && <span>· {displayTime}</span>}
        {eventDates && eventDates.length > 1 && (
          <span className="text-primary font-medium">(+{eventDates.length - 1})</span>
        )}
      </span>
    );
  }
  eventMetaParts.push(
    <span key="cat" className="text-on-surface-variant whitespace-nowrap">{displayCategory}</span>
  );
  if (hasMultipleLocations) {
    eventMetaParts.push(
      <span key="loc" className="text-on-surface-variant inline-flex items-center gap-0.5 whitespace-nowrap">
        <MapPin className="w-3 h-3 text-outline shrink-0" />
        <span>{distinctScheduleLocations.length} krajev</span>
      </span>
    );
  } else if (location) {
    eventMetaParts.push(
      <button
        key="loc"
        type="button"
        onClick={handleLocationClick}
        className="text-on-surface-variant hover:text-primary hover:underline inline-flex items-center gap-0.5 whitespace-nowrap cursor-pointer"
        title={`Filtriraj dogodke po lokaciji: ${location}`}
      >
        <MapPin className="w-3 h-3 text-outline shrink-0" />
        <span>{location}</span>
      </button>
    );
  }

  const {
    ref: cardRef,
    impressionsCount,
    clicksCount,
    recordClick: recordOutboundClick,
  } = useOutboundCardMetrics({
    id,
    type: 'event',
    url: externalTargetUrl || undefined,
    enabled: !isDemoEvent,
  });

  const handleOpenDetailTracked = (e?: React.MouseEvent) => {
    if (!externalTargetUrl) {
      recordOutboundClick();
    }
    handleOpenDetail(e);
  };

  return (
    <article
      ref={cardRef}
      className={`transition-colors flex items-start gap-3 min-w-0 ${
        isGrid
          ? `h-full rounded-2xl border p-3.5 ${isPromoted ? 'border-amber-500/40 bg-amber-50/30' : 'border-outline-variant/80 bg-white hover:bg-surface-container-low/50'}`
          : `px-3 sm:px-4 py-3.5 ${isPromoted ? 'bg-amber-50/35' : 'bg-white'} hover:bg-surface-container-low/50`
      }`}
    >
      <a
        href={authorUrl}
        onClick={handleAuthorAnchorClick}
        data-author-name={displayAuthor}
        data-author-id={effectiveAuthorId}
        data-author-avatar={effectiveAuthorAvatar || ''}
        data-author-role={effectiveAuthorRole}
        data-post-id={id}
        data-post-type="event"
        data-post-title={title}
        data-post-image={image}
        data-post-category={displayCategory}
        data-post-location={location}
        className="w-10 h-10 rounded-full overflow-hidden shrink-0 hover:opacity-85 transition-opacity mt-0.5 block"
        title={`Ogled profila avtorja: ${displayAuthor}`}
      >
        <UserAvatar
          src={effectiveAuthorAvatar}
          name={displayAuthor}
          userId={effectiveAuthorId}
          role={effectiveAuthorRole}
          size="md"
          className="w-10 h-10"
        />
      </a>

      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap text-[13px] leading-tight min-w-0">
            <a
              href={authorUrl}
              onClick={handleAuthorAnchorClick}
              data-author-name={displayAuthor}
              data-author-id={effectiveAuthorId}
              data-author-avatar={effectiveAuthorAvatar || ''}
              data-author-role={effectiveAuthorRole}
              data-post-id={id}
              data-post-type="event"
              data-post-title={title}
              data-post-image={image}
              data-post-category={displayCategory}
              data-post-location={location}
              className="font-bold text-on-surface hover:underline truncate inline-flex items-center gap-1"
              title={`Ogled profila avtorja: ${displayAuthor}`}
            >
              <span>{displayAuthor}</span>
              {isAuthorVerified && <VerifiedBadge size="xs" />}
            </a>
            {eventMetaParts.map((part, i) => (
              <React.Fragment key={i}>
                <span className="text-outline-variant" aria-hidden="true">·</span>
                {part}
              </React.Fragment>
            ))}
          </div>

          <div className="flex items-center gap-1 shrink-0">
            {isPromoted && <PromotedBadge type={promotionBadgeType} size="sm" />}
            <AdminEditPostButton
              id={id}
              type="event"
              fallbackItem={{
                id,
                title,
                content: description,
                price: displayPrice,
                location: displayLocation,
                eventDate: resolvedDate.dateYmd || eventDate,
                eventTime: displayTime,
                eventDates,
                eventSchedule,
                ticketUrl,
                authorName: effectiveAuthorDisplayName,
                authorId: effectiveAuthorId,
                categoryName,
                imageUrl: hasVisibleImage ? imgSrc : undefined,
                tags: normalizedTags.length > 0 ? normalizedTags : undefined,
                externalUrl: sourceEmbedUrl || externalUrl,
                isExternalEmbed: Boolean(isExternalEmbed || sourceEmbedUrl || externalUrl),
              }}
            />
            <ReportButton
              targetId={id}
              targetType="event"
              targetTitle={title}
              targetAuthor={displayAuthor}
            />
          </div>
        </div>

        {isEmbedMode ? (
          <div className="flex flex-col gap-2">
            <a
              href={eventTargetUrl}
              target={externalTargetUrl ? "_blank" : undefined}
              rel={externalTargetUrl ? "noopener noreferrer" : undefined}
              onClick={externalTargetUrl ? recordOutboundClick : handleOpenDetailTracked}
              className="block group/rss"
              title={externalTargetUrl ? "Odpri izvirni dogodek v novem zavihku" : "Odpri samostojno stran tega dogodka"}
            >
              <h3 className="text-[15px] font-semibold text-on-surface leading-snug group-hover/rss:text-primary transition-colors line-clamp-2">
                {title}
              </h3>
              {cleanDescription && (
                <p className="text-[13px] text-on-surface-variant line-clamp-2 leading-snug mt-0.5">
                  {cleanDescription}
                </p>
              )}
            </a>
            <PostModeMedia
              entryType={entryMode}
              postType="event"
              title={title}
              description={cleanDescription}
              embedCode={embedCode}
              externalUrl={sourceEmbedUrl || externalUrl}
              sourceName={resolvedEmbedMeta?.siteName}
              sourceDomain={resolvedEmbedMeta?.domain}
              sourceFavicon={resolvedEmbedMeta?.faviconUrl}
              imageUrl={hasVisibleImage ? imgSrc : undefined}
              fallbackImages={[...realStoredImages.slice(1), ...(resolvedEmbedMeta?.images || [])]}
              isExternalEmbed={isExternalEmbed}
              onImageClick={externalTargetUrl ? undefined : () => handleOpenDetailTracked()}
            />
          </div>
        ) : (
          <a
            href={eventTargetUrl}
            target={externalTargetUrl ? "_blank" : undefined}
            rel={externalTargetUrl ? "noopener noreferrer" : undefined}
            onClick={externalTargetUrl ? recordOutboundClick : handleOpenDetailTracked}
            className={`group/rss flex ${isGrid ? 'flex-col' : 'flex-col sm:flex-row'} gap-3 items-start rounded-2xl border border-outline-variant/80 overflow-hidden bg-white hover:bg-surface-container-low/40 transition-colors`}
            title={externalTargetUrl ? "Odpri izvirni dogodek v novem zavihku" : "Odpri samostojno stran tega dogodka"}
          >
            {shouldShowMediaSlot && (
              <div className={`${isGrid ? 'w-full' : 'w-full sm:w-40 sm:shrink-0 sm:self-stretch'} bg-surface-container-low overflow-hidden flex items-center justify-center`}>
                <ResilientEmbedImage
                  alt={title}
                  className="w-full h-auto block"
                  src={imgSrc}
                  fallbackSrcs={[...realStoredImages.slice(1), ...(resolvedEmbedMeta?.images || [])]}
                  showLoadingShimmer={true}
                  isMetadataLoading={isExternalMetaLoading && !hasDbImage}
                  onAllImagesFailed={() => setHasError(true)}
                  placeholderProps={{
                    postType: 'event',
                    title,
                    sourceDomain: resolvedEmbedMeta?.domain,
                    sourceName: resolvedEmbedMeta?.siteName,
                    sourceFavicon: resolvedEmbedMeta?.faviconUrl,
                    externalUrl: sourceEmbedUrl || externalUrl || ticketUrl,
                    variant: 'card',
                  }}
                />
              </div>
            )}
            <div className="flex-1 min-w-0 p-3 flex flex-col justify-between gap-1.5">
              <div className="flex items-start justify-between gap-2">
                <h3 className="text-[15px] font-semibold text-on-surface leading-snug group-hover/rss:text-primary transition-colors line-clamp-2">
                  {title}
                </h3>
                {displayPrice && displayPrice !== 'Vstop prost' && (
                  <span className="text-[13px] font-bold text-primary whitespace-nowrap shrink-0">
                    {displayPrice}
                  </span>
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
                  <span>Podrobnosti</span>
                )}
              </span>
            </div>
          </a>
        )}

        <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
          <EventReminderButton
            eventId={id}
            eventTitle={title}
            eventDate={resolvedDate.dateYmd}
            eventTime={displayTime}
            location={displayLocation}
            description={cleanDescription}
          />
          {ticketUrl && (
            <a
              href={ticketUrl.startsWith('http') ? ticketUrl : `https://${ticketUrl}`}
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => {
                e.stopPropagation();
                if (!isDemoEvent) {
                  recordOutboundClick();
                }
              }}
              className="inline-flex items-center gap-1 text-[12px] font-medium text-amber-700 hover:underline whitespace-nowrap"
              title="Kupi vstopnice za ta dogodek"
            >
              <Ticket className="w-3.5 h-3.5" />
              <span>Vstopnice</span>
            </a>
          )}
          {normalizedTags.slice(0, 4).map((tag, idx) => (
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
              className="text-[12px] text-primary hover:underline whitespace-nowrap cursor-pointer"
              title={`Prikaži vse objave z oznako #${tag}`}
            >
              #{tag}
            </a>
          ))}
        </div>

        <div className="flex items-center justify-between gap-2 pt-0.5 flex-nowrap">
          <div className="flex items-center gap-1 min-w-0">
            <LikeButton
              id={id}
              targetType="event"
              initialLikesCount={likesCount}
              itemTitle={title}
              authorId={effectiveAuthorId}
              targetUrl={externalTargetUrl || undefined}
              showCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              className="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-rose-500 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <ShareMenu
              id={id}
              type="event"
              title={title}
              description={cleanDescription}
              url={externalTargetUrl || `${window.location.origin}${postUrl}`}
              imageUrl={hasVisibleImage ? imgSrc : image}
              category={displayCategory}
              author={displayAuthor}
              date={date}
              location={location}
              price={price}
              showCount={true}
              inlineCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              buttonClassName="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <BookmarkButton
              id={id}
              iconClassName="w-3.5 h-3.5"
              className="h-7 w-7 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
              data={bookmarkData}
            />
          </div>
          {!isDemoEvent && (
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
};


