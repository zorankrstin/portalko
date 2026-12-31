import React, { useState } from "react";
import { ShareMenu } from "../ShareMenu";
import { BookmarkButton } from "../BookmarkButton";
import { ReportButton } from "../ReportButton";
import { AdminEditPostButton } from "../common/AdminEditPostButton";
import { OutboundMetricsCounter } from "../common/OutboundMetricsCounter";
import { useOutboundCardMetrics } from "../../services/postMetricsService";
import { LikeButton } from "../LikeButton";
import { Copy, Check, ExternalLink } from 'lucide-react';
import { PromotedBadge } from "../common/PromotedBadge";
import { PromotionBadgeType, PostDetailTarget, PostEntryType } from "../../types";
import { getExternalSourceUrl, inferPostEntryType } from "../../utils/postModeUtils";
import { PostModeMedia } from "./PostModeMedia";
import { getPlainTextSnippet } from "../../utils/textUtils";
import { getActiveFallbackImage } from "../../services/portalSettingsService";
import { buildPostUrl, buildTagUrl, navigateApp, slugify } from "../../utils/urlUtils";
import { parseTags } from "../../utils/tagUtils";
import { UserAvatar } from "../common/UserAvatar";
import { isUserUploadedAvatar, resolveUserUploadedAvatar } from "../../utils/avatarUtils";
import { VerifiedBadge } from "../common/VerifiedBadge";
import { isUserVerified } from "../../utils/userVerificationUtils";
import { useAuth } from "../../contexts/AuthContext";
import { ExternalSourceInline } from "../common/ExternalSourceEmbedCard";
import { ResilientEmbedImage } from "../common/EmbedThumbnailPlaceholder";
import {
  filterRealStoredImages,
  getDirectVideoThumbnailUrl,
  resolvePostExternalUrlCandidate,
  useResolvedExternalEmbedState,
} from "../../services/externalEmbedService";

export interface DealPostProps {
  id?: string;
  title?: string;
  subtitle?: string;
  discount?: string;
  oldPrice?: string;
  newPrice?: string;
  startDate?: string;
  expirationDate?: string;
  author?: string;
  authorName?: string;
  partner?: string;
  authorId?: string;
  authorRole?: string;
  authorAvatar?: string;
  date?: string;
  description?: string;
  code?: string;
  link?: string;
  votesCount?: number;
  lovesCount?: number;
  dislikesCount?: number;
  image?: string;
  images?: string[];
  categoryName?: string;
  category?: string;
  subcategory?: string;
  subcategoryName?: string;
  region?: string;
  verifiedText?: string;
  tags?: string[] | string;
  featured?: boolean;
  isPromoted?: boolean;
  promotionBadgeType?: PromotionBadgeType;
  isExternalEmbed?: boolean;
  externalUrl?: string;
  embedCode?: string;
  postEntryType?: PostEntryType;
  sourceName?: string;
  sourceDomain?: string;
  sourceFavicon?: string;
  fetchedAt?: string;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
}

export const DealPost: React.FC<DealPostProps> = ({ 
  id = "default",
  title = "",
  subtitle,
  discount = "",
  oldPrice,
  newPrice,
  startDate,
  expirationDate,
  author: rawAuthor,
  authorName,
  partner,
  authorId,
  authorRole: rawAuthorRole,
  authorAvatar: rawAuthorAvatar,
  date = "",
  description = "",
  code,
  link = "",
  votesCount = 0,
  lovesCount = 0,
  dislikesCount = 0,
  image = "",
  images,
  categoryName = "Ugodnosti",
  category = "ugodnosti",
  subcategory,
  subcategoryName,
  region = "Vsa Slovenija",
  verifiedText = "",
  tags,
  featured = false,
  isPromoted = false,
  promotionBadgeType = 'PROMO',
  isExternalEmbed,
  externalUrl,
  embedCode,
  postEntryType,
  sourceName,
  sourceDomain,
  sourceFavicon,
  fetchedAt,
  onNavigatePost,
  onTagClick,
}) => {
  const { users, currentUser } = useAuth();
  const rawAuthorCandidateRaw = authorName?.trim() || rawAuthor?.trim() || partner?.trim() || '';
  const dummyDealAuthors = new Set(['gregor h.', 'partner', 'portalko partner', 'avtor', 'uporabnik', 'neznan avtor']);
  const rawAuthorCandidate =
    id !== 'deal' && dummyDealAuthors.has(rawAuthorCandidateRaw.toLowerCase()) ? '' : rawAuthorCandidateRaw;

  const matchedAuthorUser = React.useMemo(() => {
    if (!users || users.length === 0) return undefined;
    if (authorId) {
      const byId = users.find(
        (u) =>
          u.id === authorId ||
          u.googleId === authorId ||
          (u.alternateIds && u.alternateIds.includes(authorId))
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
  }, [users, authorId, rawAuthorCandidate]);

  const effectiveAuthorId = matchedAuthorUser?.id || authorId;
  const author =
    (authorId && matchedAuthorUser?.name?.trim()) ||
    matchedAuthorUser?.name?.trim() ||
    rawAuthorCandidate ||
    "Partner";
  const authorRole = matchedAuthorUser?.role || rawAuthorRole || "Preverjen partner";
  const authorAvatar = resolveUserUploadedAvatar(
    matchedAuthorUser ? matchedAuthorUser.avatar : rawAuthorAvatar,
    effectiveAuthorId,
    author,
    users,
    currentUser
  );

  const normalizedTags = parseTags(tags);
  const [copied, setCopied] = useState(false);
  const [votes, setVotes] = useState(votesCount);
  const [hasVoted, setHasVoted] = useState(false);

  const cleanTitle = (title || '').replace(/^\[Ugodnost\]\s*/i, '');
  const hasValidCode = Boolean(code && code.trim());

  const postUrl = buildPostUrl({
    type: 'deal',
    id,
    title: cleanTitle,
    category,
    categoryName,
    subcategory,
    subcategoryName,
  });

  const authorUrl = `/avtor/${slugify(author)}`;

  const externalTargetUrl = getExternalSourceUrl({
    postEntryType,
    embedCode,
    isExternalEmbed,
    externalUrl,
    dealLink: link,
    sourceName,
    sourceDomain,
  });

  const handleOpenDetail = (e?: React.MouseEvent) => {
    if (externalTargetUrl) {
      return;
    }
    if (e) e.preventDefault();
    if (onNavigatePost) {
      onNavigatePost({
        type: 'deal',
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
          author,
          authorName: author,
          partner: author,
          authorId: effectiveAuthorId,
          authorRole,
          authorAvatar,
          image: (hasVisibleImage ? imgSrc : '') || realStoredImages[0] || '',
          images: realStoredImages.length > 0
            ? realStoredImages
            : (resolvedEmbedMeta?.images && resolvedEmbedMeta.images.length > 0
                ? resolvedEmbedMeta.images
                : (hasVisibleImage && imgSrc ? [imgSrc] : [])),
          discount,
          oldPrice,
          newPrice,
          date,
          description,
          code: hasValidCode ? code!.trim() : undefined,
          link,
          region,
          tags: normalizedTags.length > 0 ? normalizedTags : undefined,
          votes: votesCount || 0,
          votesCount: votesCount || 0,
          likesCount: votesCount || 0,
          isExternalEmbed: Boolean(isExternalEmbed || resolvedExternalUrl),
          externalUrl: resolvedExternalUrl || externalUrl,
          embedCode,
          sourceName: sourceName || resolvedEmbedMeta?.siteName,
          sourceDomain: sourceDomain || resolvedEmbedMeta?.domain,
          sourceFavicon: sourceFavicon || resolvedEmbedMeta?.faviconUrl,
          fetchedAt: fetchedAt || resolvedEmbedMeta?.fetchedAt,
        },
      });
    } else {
      window.history.pushState({ type: 'deal', id }, '', postUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const avatarSrc = (authorAvatar && isUserUploadedAvatar(authorAvatar)) ? authorAvatar : undefined;

  const handleCopy = () => {
    if (hasValidCode) {
      navigator.clipboard.writeText(code!.trim());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  const handleVote = () => {
    if (!hasVoted) {
      setVotes(v => v + 1);
      setHasVoted(true);
    }
  };

  const portalBrokenFallback = getActiveFallbackImage(false);
  const realStoredImages = React.useMemo(
    () => filterRealStoredImages([image, ...(images || [])], portalBrokenFallback),
    [image, images, portalBrokenFallback]
  );
  const hasDbImage = realStoredImages.length > 0;
  const resolvedExternalUrl = React.useMemo(
    () => resolvePostExternalUrlCandidate(
      { externalUrl, link, embedCode, description },
      { includeSocialEmbeds: true }
    ),
    [externalUrl, link, embedCode, description]
  );
  const { data: resolvedEmbedMeta, isLoading: isExternalMetaLoading } = useResolvedExternalEmbedState(
    resolvedExternalUrl,
    !resolvedExternalUrl || hasDbImage
  );
  const extractedImage = (!hasDbImage
    ? (resolvedEmbedMeta?.imageUrl || getDirectVideoThumbnailUrl(embedCode || resolvedExternalUrl))
    : '') || '';

  const resolveInitialImage = () => {
    if (realStoredImages[0]) return realStoredImages[0];
    if (extractedImage) return extractedImage;
    if (!resolvedExternalUrl) {
      const fallback = getActiveFallbackImage(true);
      return fallback || '';
    }
    return '';
  };

  const [imgSrc, setImgSrc] = useState<string>(resolveInitialImage());
  const [hasError, setHasError] = useState<boolean>(false);

  React.useEffect(() => {
    setImgSrc(resolveInitialImage());
    setHasError(false);
  }, [realStoredImages, extractedImage, resolvedExternalUrl]);

  const handleImageError = () => {
    const fallback = getActiveFallbackImage(false);
    if (fallback && imgSrc !== fallback) {
      setImgSrc(fallback);
      return;
    }
    setHasError(true);
  };

  const hasVisibleImage = !!imgSrc && !hasError;
  const shouldShowMediaSlot = Boolean(imgSrc || isExternalEmbed || externalUrl || embedCode);
  const cleanDescription = getPlainTextSnippet(description);

  const formatSlDate = (dStr: string) => dStr.includes('-') ? new Date(dStr).toLocaleDateString('sl-SI') : dStr;
  let effectiveDate = date || "Veljavno do preklica";
  if (startDate && expirationDate) {
    effectiveDate = `Akcija: ${formatSlDate(startDate)} – ${formatSlDate(expirationDate)}`;
  } else if (expirationDate) {
    effectiveDate = `Velja do ${formatSlDate(expirationDate)}`;
  } else if (startDate) {
    effectiveDate = `Od ${formatSlDate(startDate)}`;
  }

  const bookmarkData = {
    type: 'deal',
    category: 'deals',
    title: cleanTitle,
    price: newPrice || discount,
    discount,
    oldPrice,
    newPrice,
    startDate,
    expirationDate,
    author,
    authorName: author,
    partner: author,
    authorId: effectiveAuthorId,
    authorRole,
    authorAvatar: avatarSrc,
    date: effectiveDate,
    description: cleanDescription,
    image: hasVisibleImage ? imgSrc : undefined,
    images: realStoredImages.length > 0 ? realStoredImages : undefined,
    tags: normalizedTags.length > 0 ? normalizedTags : undefined,
    code: hasValidCode ? code!.trim() : undefined,
    link,
    votesCount: votes,
    categoryName,
    subcategory,
    subcategoryName,
    region,
    verifiedText,
    embedCode,
    isExternalEmbed: Boolean(isExternalEmbed || resolvedExternalUrl),
    externalUrl: resolvedExternalUrl || externalUrl,
    sourceName: sourceName || resolvedEmbedMeta?.siteName,
    sourceDomain: sourceDomain || resolvedEmbedMeta?.domain,
    sourceFavicon: sourceFavicon || resolvedEmbedMeta?.faviconUrl,
  };

  const isAuthorVerified = isUserVerified({
    role: authorRole,
    userId: effectiveAuthorId,
    name: author,
    users,
  });

  const entryMode = inferPostEntryType({
    postEntryType,
    embedCode,
    isExternalEmbed: Boolean(isExternalEmbed || resolvedExternalUrl),
    externalUrl: resolvedExternalUrl || externalUrl,
    sourceDomain: sourceDomain || resolvedEmbedMeta?.domain,
    sourceName: sourceName || resolvedEmbedMeta?.siteName,
  });
  const isEmbedMode = entryMode === 'embed' && Boolean(embedCode?.trim());
  const displayAuthor = author || 'Partner';
  const displayCategory = categoryName || category || 'Akcija';
  const dealTargetUrl = externalTargetUrl || postUrl;

  const isDemoDeal = !id || id === 'default' || id === 'deal';
  const {
    ref: cardRef,
    impressionsCount,
    clicksCount,
    recordClick: recordOutboundClick,
  } = useOutboundCardMetrics({
    id,
    type: 'deal',
    url: externalTargetUrl || undefined,
    enabled: !isDemoDeal,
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
      className={`px-3 sm:px-4 py-3.5 hover:bg-surface-container-low/50 transition-colors flex items-start gap-3 ${
        isPromoted ? 'bg-amber-50/35' : 'bg-white'
      }`}
    >
      <a
        href={authorUrl}
        data-author-name={displayAuthor}
        data-author-id={effectiveAuthorId}
        data-author-avatar={avatarSrc || authorAvatar}
        data-author-role={authorRole || 'partner'}
        data-post-id={id}
        data-post-type="deal"
        data-post-title={cleanTitle}
        data-post-image={imgSrc}
        data-post-category={displayCategory}
        data-post-price={newPrice || discount || oldPrice}
        data-post-location={region}
        className="w-10 h-10 rounded-full overflow-hidden shrink-0 hover:opacity-85 transition-opacity mt-0.5 block"
        title={`Ogled profila partnerja: ${displayAuthor}`}
      >
        <UserAvatar
          src={avatarSrc}
          name={displayAuthor}
          userId={effectiveAuthorId}
          role={authorRole || 'partner'}
          size="md"
          className="w-10 h-10"
        />
      </a>

      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap text-[13px] leading-tight min-w-0">
            <a
              href={authorUrl}
              data-author-name={displayAuthor}
              data-author-id={effectiveAuthorId}
              data-author-avatar={avatarSrc || authorAvatar}
              data-author-role={authorRole || 'partner'}
              data-post-id={id}
              data-post-type="deal"
              data-post-title={cleanTitle}
              data-post-image={imgSrc}
              data-post-category={displayCategory}
              data-post-price={newPrice || discount || oldPrice}
              data-post-location={region}
              className="font-bold text-on-surface hover:underline truncate inline-flex items-center gap-1"
              title={`Ogled profila partnerja: ${displayAuthor}`}
            >
              <span>{displayAuthor}</span>
              {isAuthorVerified && <VerifiedBadge size="xs" />}
            </a>
            <span className="text-outline-variant" aria-hidden="true">·</span>
            <span className="text-on-surface-variant whitespace-nowrap">{displayCategory}</span>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isPromoted && <PromotedBadge type={promotionBadgeType} size="sm" />}
            <AdminEditPostButton
              id={id}
              type="deal"
              fallbackItem={{
                id,
                title: cleanTitle,
                content: description,
                discount,
                oldPrice,
                newPrice,
                startDate,
                expirationDate,
                promoCode: hasValidCode ? code!.trim() : undefined,
                dealLink: link,
                location: region,
                authorName: displayAuthor,
                authorId: effectiveAuthorId,
                categoryName,
                imageUrl: hasVisibleImage ? imgSrc : undefined,
                tags: normalizedTags.length > 0 ? normalizedTags : undefined,
                externalUrl: resolvedExternalUrl || externalUrl,
                isExternalEmbed: Boolean(isExternalEmbed || resolvedExternalUrl),
              }}
            />
            <ReportButton
              targetId={id}
              targetType="deal"
              targetTitle={cleanTitle}
              targetAuthor={displayAuthor}
            />
          </div>
        </div>

        {isEmbedMode ? (
          <div className="flex flex-col gap-2">
            <a
              href={dealTargetUrl}
              target={externalTargetUrl ? "_blank" : undefined}
              rel={externalTargetUrl ? "noopener noreferrer" : undefined}
              onClick={externalTargetUrl ? recordOutboundClick : handleOpenDetailTracked}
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
              embedCode={embedCode}
              externalUrl={resolvedExternalUrl || externalUrl || link}
              sourceName={sourceName || resolvedEmbedMeta?.siteName}
              sourceDomain={sourceDomain || resolvedEmbedMeta?.domain}
              sourceFavicon={sourceFavicon || resolvedEmbedMeta?.faviconUrl}
              imageUrl={hasVisibleImage ? imgSrc : undefined}
              fallbackImages={[...realStoredImages.slice(1), ...(resolvedEmbedMeta?.images || [])]}
              isExternalEmbed={Boolean(isExternalEmbed || resolvedExternalUrl)}
              dealLink={link}
              onImageClick={externalTargetUrl ? undefined : () => handleOpenDetailTracked()}
            />
          </div>
        ) : (
          <a
            href={dealTargetUrl}
            target={externalTargetUrl ? "_blank" : undefined}
            rel={externalTargetUrl ? "noopener noreferrer" : undefined}
            onClick={externalTargetUrl ? recordOutboundClick : handleOpenDetailTracked}
            className="group/rss flex flex-col sm:flex-row gap-3 items-start rounded-2xl border border-outline-variant/80 overflow-hidden bg-white hover:bg-surface-container-low/40 transition-colors"
            title={externalTargetUrl ? "Odpri izvirno ugodnost v novem zavihku" : "Odpri samostojno stran te ugodnosti"}
          >
            {shouldShowMediaSlot && (
              <div className="w-full sm:w-40 sm:shrink-0 bg-surface-container-low overflow-hidden flex items-center justify-center sm:self-stretch">
                <ResilientEmbedImage
                  src={imgSrc}
                  fallbackSrcs={[...realStoredImages.slice(1), ...(resolvedEmbedMeta?.images || [])]}
                  alt={cleanTitle}
                  className="w-full h-auto block"
                  loading="lazy"
                  showLoadingShimmer={true}
                  isMetadataLoading={isExternalMetaLoading && !hasDbImage}
                  onAllImagesFailed={() => setHasError(true)}
                  placeholderProps={{
                    postType: 'deal',
                    title: cleanTitle,
                    sourceDomain: sourceDomain || resolvedEmbedMeta?.domain,
                    sourceName: sourceName || resolvedEmbedMeta?.siteName,
                    sourceFavicon: sourceFavicon || resolvedEmbedMeta?.faviconUrl,
                    externalUrl: resolvedExternalUrl || externalUrl || link,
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
                {(newPrice || discount) && (
                  <div className="flex items-baseline gap-1.5 whitespace-nowrap shrink-0">
                    <span className="text-[14px] font-bold text-primary">
                      {newPrice || discount}
                    </span>
                    {oldPrice && newPrice && (
                      <span className="text-[12px] line-through text-outline">
                        {oldPrice}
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
                  <span>Uveljavi popust</span>
                )}
              </span>
            </div>
          </a>
        )}

        {(hasValidCode || normalizedTags.length > 0) && (
          <div className="flex items-center gap-2.5 flex-wrap pt-0.5">
            {hasValidCode && (
              <button
                type="button"
                onClick={handleCopy}
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full border border-outline-variant/80 text-[12px] text-on-surface-variant hover:text-primary hover:border-primary/40 transition-colors cursor-pointer"
                title="Kopiraj promocijsko kodo"
              >
                <span className="font-mono font-semibold text-primary">{code!.trim()}</span>
                {copied ? <Check className="w-3 h-3 text-secondary" aria-hidden="true" /> : <Copy className="w-3 h-3" aria-hidden="true" />}
                {copied && <span className="text-[11px] font-medium text-secondary">Kopirano</span>}
              </button>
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
        )}

        <div className="flex items-center justify-between gap-2 pt-0.5 flex-nowrap">
          <div className="flex items-center gap-1 min-w-0">
            <LikeButton
              id={id}
              targetType="deal"
              initialLikesCount={votesCount}
              itemTitle={cleanTitle}
              authorId={authorId}
              targetUrl={externalTargetUrl || undefined}
              showCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              className="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <ShareMenu
              id={id}
              type="deal"
              title={cleanTitle}
              description={cleanDescription}
              url={externalTargetUrl || `${window.location.origin}${postUrl}`}
              imageUrl={hasVisibleImage ? imgSrc : image}
              category={displayCategory}
              author={displayAuthor}
              discount={discount}
              price={newPrice || oldPrice || discount}
              location={region}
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
          {!isDemoDeal && (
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

