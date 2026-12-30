import React, { useState } from "react";
import { ShareMenu } from "../ShareMenu";
import { BookmarkButton } from "../BookmarkButton";
import { ReportButton } from "../ReportButton";
import { LikeButton } from "../LikeButton";
import { Copy, Check, ArrowRight, Sparkles, CheckCircle2, Clock, MapPin, ThumbsUp } from 'lucide-react';
import { PromotedBadge } from "../common/PromotedBadge";
import { PromotionBadgeType, PostDetailTarget, PostEntryType } from "../../types";
import { getExternalSourceUrl } from "../../utils/postModeUtils";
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

  return (
    <article 
      className={`px-3 sm:px-4 py-3.5 transition-colors hover:bg-surface-container-low/45 flex flex-col sm:flex-row gap-3 group ${
        isPromoted ? 'bg-amber-50/40' : 'bg-white'
      }`}
    >
      {/* PHOTO CONTAINER */}
      {shouldShowMediaSlot && (
        <a 
          href={externalTargetUrl || postUrl}
          target={externalTargetUrl ? "_blank" : undefined}
          rel={externalTargetUrl ? "noopener noreferrer" : undefined}
          onClick={externalTargetUrl ? undefined : handleOpenDetail}
          className="sm:w-52 h-44 sm:h-auto sm:max-h-44 rounded-xl border border-outline-variant/60 bg-surface-container-low shrink-0 relative overflow-hidden block cursor-pointer"
          title={externalTargetUrl ? "Odpri izvirno ugodnost v novem zavihku" : "Odpri samostojno stran te ugodnosti"}
        >
          <ResilientEmbedImage
            src={imgSrc}
            fallbackSrcs={[...realStoredImages.slice(1), ...(resolvedEmbedMeta?.images || [])]}
            alt={cleanTitle}
            className="w-full h-full object-contain bg-surface-container-low"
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
        </a>
      )}

      {/* CONTENT AREA */}
      <div className="p-4 sm:p-5 flex flex-col justify-between flex-1 gap-3">
        <div>
          {/* Header Row: Partner info, role, and actions */}
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2.5 min-w-0">
              <a
                href={authorUrl}
                data-author-name={author}
                data-author-id={effectiveAuthorId}
                data-author-avatar={avatarSrc || authorAvatar}
                data-author-role={authorRole || 'partner'}
                data-post-id={id}
                data-post-type="deal"
                data-post-title={cleanTitle}
                data-post-image={imgSrc}
                data-post-category={categoryName || category}
                data-post-price={newPrice || discount || oldPrice}
                data-post-location={region}
                className="shrink-0 group/avatar focus:outline-none"
                title={`Ogled profila partnerja: ${author}`}
              >
                <UserAvatar
                  src={avatarSrc}
                  name={author}
                  userId={effectiveAuthorId}
                  role={authorRole || 'partner'}
                  className="w-7 h-7 sm:w-8 sm:h-8 group-hover/avatar:ring-2 group-hover/avatar:ring-primary shadow-xs transition-all"
                />
              </a>
              <div className="flex items-center gap-2 flex-wrap min-w-0">
                <a
                  href={authorUrl}
                  data-author-name={author}
                  data-author-id={effectiveAuthorId}
                  data-author-avatar={avatarSrc || authorAvatar}
                  data-author-role={authorRole || 'partner'}
                  data-post-id={id}
                  data-post-type="deal"
                  data-post-title={cleanTitle}
                  data-post-image={imgSrc}
                  data-post-category={categoryName || category}
                  data-post-price={newPrice || discount || oldPrice}
                  data-post-location={region}
                  className="font-label-lg text-xs sm:text-sm font-bold text-on-surface hover:text-primary hover:underline truncate transition-colors inline-flex items-center gap-1"
                  title={`Ogled profila partnerja: ${author}`}
                >
                  <span>{author}</span>
                  {isAuthorVerified && (
                    <VerifiedBadge size="xs" />
                  )}
                </a>
              </div>
            </div>
            
            <div className="flex items-center gap-1 shrink-0">
              <BookmarkButton 
                id={id} 
                data={bookmarkData}
              />
              <ShareMenu 
                id={id} 
                type="deal" 
                title={cleanTitle} 
                description={description} 
                url={`${window.location.origin}${postUrl}`}
                imageUrl={hasVisibleImage ? imgSrc : image}
                category={categoryName || category}
                author={author}
                discount={discount}
                price={newPrice || oldPrice || discount}
                location={region}
              />
              <ReportButton 
                targetId={id} 
                targetType="deal" 
                targetTitle={cleanTitle} 
                targetAuthor={author} 
              />
            </div>
          </div>

          {/* Title */}
          <a
            href={externalTargetUrl || postUrl}
            target={externalTargetUrl ? "_blank" : undefined}
            rel={externalTargetUrl ? "noopener noreferrer" : undefined}
            onClick={externalTargetUrl ? undefined : handleOpenDetail}
            className="block group/title cursor-pointer"
            title={externalTargetUrl ? "Odpri izvirno ugodnost v novem zavihku" : undefined}
          >
            <h3 className="font-headline-sm text-sm sm:text-base font-bold text-on-surface line-clamp-2 mt-1.5 group-hover/title:text-primary transition-colors leading-snug">
              {cleanTitle}
            </h3>
            {subtitle && subtitle.trim() && (
              <p className="font-headline-xs text-xs font-medium text-on-surface-variant/90 line-clamp-1 mt-0.5">
                {subtitle.trim()}
              </p>
            )}
          </a>

          {/* Pricing Highlight: Old price & New price */}
          {(newPrice || oldPrice) && (
            <div className="flex items-center gap-2.5 my-1.5 p-2 rounded-xl bg-surface-container-low/80 border border-surface-container/60 w-fit flex-wrap">
              {newPrice && (
                <div className="flex items-baseline gap-1">
                  <span className="text-[10px] uppercase font-bold text-outline">Akcija:</span>
                  <span className="font-headline-sm text-base sm:text-lg font-black text-secondary">
                    {newPrice}
                  </span>
                </div>
              )}
              {oldPrice && (
                <div className="flex items-baseline gap-1">
                  <span className="text-[10px] text-outline">Redna:</span>
                  <span className="text-xs line-through text-outline font-medium">
                    {oldPrice}
                  </span>
                </div>
              )}
            </div>
          )}

          {/* Description */}
          <p className="font-body-sm text-xs text-on-surface-variant line-clamp-2 mt-1 leading-relaxed">
            {cleanDescription}
          </p>
          {normalizedTags.length > 0 && (
            <div className="flex flex-wrap gap-1.5 mt-2">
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
                  className="text-[11px] font-label-md font-medium text-primary/90 hover:text-on-primary bg-primary/8 hover:bg-primary px-2 py-0.5 rounded-md border border-primary/15 transition-colors cursor-pointer"
                  title={`Prikaži vse objave z oznako #${tag}`}
                >
                  #{tag}
                </a>
              ))}
            </div>
          )}
        </div>

        {/* Metadata & Actions Row */}
        <div className="space-y-2.5 pt-2 border-t border-surface-container-low">
          <div className="flex flex-wrap items-center justify-between gap-2 text-outline font-label-md text-[11px]">
            <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
              {verifiedText && (
                <span className="flex items-center gap-1 text-secondary font-medium">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{verifiedText}</span>
                </span>
              )}
              <span>•</span>
              <span className="flex items-center gap-1 text-error font-medium">
                <Clock className="w-3.5 h-3.5" />
                <span>{effectiveDate}</span>
              </span>
              {region && (
                <>
                  <span>•</span>
                  <span className="flex items-center gap-1 truncate max-w-[140px]">
                    <MapPin className="w-3 h-3 text-outline shrink-0" />
                    <span>{region}</span>
                  </span>
                </>
              )}
              {(isExternalEmbed || resolvedExternalUrl || externalUrl) && (
                <>
                  <span>•</span>
                  <ExternalSourceInline
                    isExternalEmbed={Boolean(isExternalEmbed || resolvedExternalUrl)}
                    externalUrl={resolvedExternalUrl || externalUrl || link}
                    sourceName={sourceName || resolvedEmbedMeta?.siteName}
                    sourceDomain={sourceDomain || resolvedEmbedMeta?.domain}
                    sourceFavicon={sourceFavicon || resolvedEmbedMeta?.faviconUrl}
                  />
                </>
              )}
            </div>
          </div>

          {/* Promo Code or Direct Link CTA */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
            <div className="flex items-center gap-2 flex-wrap">
              {/* Upvote / Like button */}
              <LikeButton
                id={id}
                targetType="deal"
                initialLikesCount={votesCount || 0}
                variant="pill"
                iconType="thumbs-up"
                itemTitle={cleanTitle}
                authorId={effectiveAuthorId}
                className="px-2.5 py-1.5 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer border border-surface-container/60 bg-surface-container-low hover:bg-surface-container text-on-surface"
              />
              <a 
                href={link}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3.5 py-1.5 rounded-xl bg-primary text-on-primary font-label-md text-xs font-semibold hover:bg-primary-container transition-colors inline-flex items-center gap-1.5 shadow-xs"
              >
                <span>Uveljavi popust</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </a>
              <ShareMenu 
                id={id} 
                type="deal" 
                title={title} 
                description={description} 
                url={`${window.location.origin}${postUrl}`}
                imageUrl={hasVisibleImage ? imgSrc : image}
                category={categoryName || category}
                author={author}
                discount={discount}
                price={newPrice || oldPrice || discount}
                location={region}
                showLabel={true} 
                buttonClassName="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-on-surface font-label-md text-xs font-semibold transition-colors inline-flex items-center gap-1 cursor-pointer border border-surface-container" 
              />
            </div>

            {hasValidCode ? (
              <div className="flex items-center gap-1.5 bg-surface-container-low px-2.5 py-1.5 rounded-xl border border-surface-container/60 ml-auto">
                <span className="font-label-caps text-[10px] text-outline uppercase font-bold">Koda:</span>
                <span className="font-mono font-bold text-primary px-2 py-0.5 bg-surface-container-lowest rounded select-all text-xs border border-surface-container">
                  {code!.trim()}
                </span>
                <button 
                  onClick={handleCopy}
                  className="p-1 text-outline hover:text-primary transition-colors cursor-pointer" 
                  title="Kopiraj kodo" 
                  aria-label="Kopiraj promocijsko kodo"
                  type="button"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-secondary" aria-hidden="true" /> : <Copy className="w-3.5 h-3.5" aria-hidden="true" />}
                </button>
                {copied && <span className="text-[10px] font-bold text-secondary">Kopirano!</span>}
              </div>
            ) : null}
          </div>
        </div>
      </div>
    </article>
  );
};

