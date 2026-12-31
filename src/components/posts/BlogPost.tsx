import React from "react";
import { ShareMenu } from "../ShareMenu";
import { BookmarkButton } from "../BookmarkButton";
import { ReportButton } from "../ReportButton";
import { AdminEditPostButton } from "../common/AdminEditPostButton";
import { OutboundMetricsCounter } from "../common/OutboundMetricsCounter";
import { useOutboundCardMetrics } from "../../services/postMetricsService";
import { LikeButton } from "../LikeButton";
import { BookOpen, MoreHorizontal, Camera, Heart, MessageCircle, Eye, ArrowRight, ExternalLink } from 'lucide-react';
import { PromotedBadge } from "../common/PromotedBadge";
import { PostModeMedia } from "./PostModeMedia";
import { getExternalSourceUrl, inferPostEntryType } from "../../utils/postModeUtils";
import { PromotionBadgeType, PostEntryType } from "../../types";
import { getPlainTextSnippet } from "../../utils/textUtils";
import { handleImageFallbackError, getActiveFallbackImage } from "../../services/portalSettingsService";
import { buildPostUrl, buildTagUrl, navigateApp, slugify } from "../../utils/urlUtils";
import { parseTags } from "../../utils/tagUtils";
import { UserAvatar } from "../common/UserAvatar";
import { resolveUserUploadedAvatar } from "../../utils/avatarUtils";
import { VerifiedBadge } from "../common/VerifiedBadge";
import { isUserVerified } from "../../utils/userVerificationUtils";
import { useAuth } from "../../contexts/AuthContext";
import { ResilientEmbedImage } from "../common/EmbedThumbnailPlaceholder";
import { EmbedSourceBadge } from "../common/ExternalSourceEmbedCard";
import {
  filterRealStoredImages,
  getDirectVideoThumbnailUrl,
  resolvePostExternalUrlCandidate,
  useResolvedExternalEmbedState,
} from "../../services/externalEmbedService";
import type { PostDetailTarget } from "../../types";

export interface BlogPostProps {
  id?: string;
  title?: string;
  subtitle?: string;
  category?: string;
  categoryName?: string;
  subcategory?: string;
  subcategoryName?: string;
  author?: string;
  authorName?: string;
  authorId?: string;
  authorRole?: string;
  authorAvatar?: string;
  date?: string;
  location?: string;
  description?: string;
  excerpt?: string;
  image?: string;
  images?: string[];
  readTime?: string;
  photoCount?: string;
  likesCount?: string;
  lovesCount?: string | number;
  dislikesCount?: string | number;
  commentsCount?: string;
  viewsCount?: string;
  sharesCount?: number;
  tags?: string[] | string;
  isPromoted?: boolean;
  promotionBadgeType?: PromotionBadgeType;
  embedCode?: string;
  externalUrl?: string;
  isExternalEmbed?: boolean;
  postEntryType?: PostEntryType;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
}

export const BlogPost: React.FC<BlogPostProps> = ({ 
  id = "blog",
  title: rawTitle,
  subtitle,
  category = "turizem-izleti",
  categoryName: rawCategoryName,
  subcategory,
  subcategoryName,
  author: rawAuthor,
  authorName,
  authorId,
  authorRole: rawAuthorRole,
  authorAvatar: rawAuthorAvatar,
  date: rawDate,
  location: rawLocation,
  description: rawDescription,
  excerpt,
  image: rawImage,
  images,
  readTime = "5 minut branja",
  photoCount = "8 fotografij",
  likesCount = 0,
  lovesCount = 0,
  dislikesCount = 0,
  commentsCount = "0 komentarjev",
  viewsCount = "1.420 ogledov",
  sharesCount = 0,
  tags = [],
  isPromoted = false,
  promotionBadgeType = 'PROMO',
  embedCode,
  externalUrl,
  isExternalEmbed,
  postEntryType,
  onNavigatePost,
  onTagClick,
}) => {
  const isDemoBlog = !id || id === 'blog';
  const title = rawTitle ?? (isDemoBlog ? "Potep po dolini Soče: 5 skritih kotičkov, ki jih morate obiskati to pomlad" : "Objava");
  const categoryName = rawCategoryName ?? (isDemoBlog ? "Turizem & Izleti" : "Blog");
  const date = rawDate ?? (isDemoBlog ? "Pred 2 urama" : "Nedavno");
  const location = rawLocation ?? (isDemoBlog ? "Dolina Soče, Bovec" : "Slovenija");
  const description = rawDescription ?? (isDemoBlog ? "Pomlad ob smaragdni reki ponuja popolno tišino pred glavno turistično sezono. Odkrili smo manj znane slapove, neobljudene tolmunčke v Trenti ter domačo sirarno v vasi Čezsoča, kjer še vedno ohranjajo stoletno tradicijo izdelave bovškega sira." : "");
  const image = rawImage ?? (isDemoBlog ? "https://lh3.googleusercontent.com/aida-public/AB6AXuDmfcqLkX6EpehopwShblWWWTErEk6fiZmrLuObihcFhQPTTdN1UP0HwAJWNxbpewO7AD8rNtHki7D2UQxR3ruAprxzai0oCSFiLO7Ucc2eM__0HctsIVOGVfYNHax9soqlpthUdhwDbTst0e68dCdSFOM0wasuTUnvpZCJ__StsF3T8Qey5cE-RGiZXa7sEzk59Ev8spqvVpe-6CJ-6XR19xlIiJd9yyxqk2aRczUvHRHR4HUWu0Zv" : undefined);

  const { users, currentUser } = useAuth();
  const rawAuthorCandidateRaw = authorName?.trim() || rawAuthor?.trim() || '';
  const dummyBlogAuthors = new Set(['avtor', 'uporabnik', 'neznan avtor']);
  const rawAuthorCandidate =
    !isDemoBlog && dummyBlogAuthors.has(rawAuthorCandidateRaw.toLowerCase()) ? '' : rawAuthorCandidateRaw;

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
    (isDemoBlog ? "Uredništvo Portalko.net" : "Avtor");
  const authorRole = matchedAuthorUser?.role || rawAuthorRole || (isDemoBlog ? "admin" : "Član skupnosti");
  const authorAvatar = resolveUserUploadedAvatar(
    matchedAuthorUser ? matchedAuthorUser.avatar : rawAuthorAvatar,
    effectiveAuthorId,
    author,
    users,
    currentUser
  );

  const normalizedTags = parseTags(tags);
  const finalDesc = excerpt || description;

  const isAuthorVerified = isUserVerified({
    role: authorRole,
    userId: effectiveAuthorId,
    name: author,
    users,
  });

  const postUrl = buildPostUrl({
    type: 'blog',
    id,
    title,
    category,
    categoryName,
    subcategory,
    subcategoryName,
  });

  const authorUrl = `/avtor/${slugify(author)}`;

  const portalBrokenFallback = getActiveFallbackImage(false);
  const realStoredImages = React.useMemo(
    () => filterRealStoredImages([image, ...(images || [])], portalBrokenFallback),
    [image, images, portalBrokenFallback]
  );
  const hasDbImage = realStoredImages.length > 0;
  const sourceEmbedUrl = React.useMemo(
    () => resolvePostExternalUrlCandidate(
      { embedCode, externalUrl, description: finalDesc },
      { includeSocialEmbeds: true, skipRichTextLinks: true }
    ),
    [embedCode, externalUrl, finalDesc]
  );
  const candidateUrl = !hasDbImage ? sourceEmbedUrl : undefined;
  const { data: resolvedEmbedMeta, isLoading: isExternalMetaLoading } = useResolvedExternalEmbedState(
    candidateUrl,
    !candidateUrl || hasDbImage
  );
  const extractedImage = (!hasDbImage
    ? (resolvedEmbedMeta?.imageUrl || getDirectVideoThumbnailUrl(embedCode || candidateUrl))
    : '') || '';

  const resolveInitialImage = () => {
    if (realStoredImages[0]) return realStoredImages[0];
    if (extractedImage) return extractedImage;
    if (!sourceEmbedUrl) {
      return getActiveFallbackImage(true, 'blog') || '';
    }
    return '';
  };
  const [imgSrc, setImgSrc] = React.useState<string>(resolveInitialImage());
  const [hasError, setHasError] = React.useState<boolean>(false);

  React.useEffect(() => {
    setImgSrc(resolveInitialImage());
    setHasError(false);
  }, [realStoredImages, extractedImage, sourceEmbedUrl]);

  const handleImageError = () => {
    const fallback = getActiveFallbackImage(false);
    if (fallback && imgSrc !== fallback) {
      setImgSrc(fallback);
      return;
    }
    setHasError(true);
  };

  const externalTargetUrl = getExternalSourceUrl({
    postEntryType,
    embedCode,
    isExternalEmbed,
    externalUrl: externalUrl || sourceEmbedUrl,
    sourceDomain: resolvedEmbedMeta?.domain,
    sourceName: resolvedEmbedMeta?.siteName,
  });

  const handleOpenDetail = (e?: React.MouseEvent) => {
    if (externalTargetUrl) {
      return;
    }
    if (e) e.preventDefault();
    if (onNavigatePost) {
      onNavigatePost({
        type: 'blog',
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
          authorId: effectiveAuthorId,
          authorRole,
          authorAvatar,
          image: (imgSrc && !hasError ? imgSrc : '') || realStoredImages[0] || '',
          images: realStoredImages.length > 0 ? realStoredImages : (imgSrc && !hasError ? [imgSrc] : []),
          date,
          location,
          description: finalDesc,
          embedCode,
          externalUrl,
          isExternalEmbed,
          likesCount: typeof likesCount === 'number' ? likesCount : (parseInt(String(likesCount).replace(/\D/g, ''), 10) || 0),
          viewsCount,
          commentsCount,
          tags: normalizedTags.length > 0 ? normalizedTags : undefined,
        },
      });
    } else {
      window.history.pushState({ type: 'blog', id }, '', postUrl);
      window.dispatchEvent(new PopStateEvent('popstate'));
    }
  };

  const effectiveImage = (imgSrc && !hasError ? imgSrc : '') || realStoredImages[0] || '';

  const bookmarkData = {
    type: 'blog',
    category: 'blog',
    title,
    author,
    authorName: author,
    authorId: effectiveAuthorId,
    authorRole,
    authorAvatar,
    categoryName,
    subcategory,
    subcategoryName,
    date,
    location,
    description: finalDesc,
    image: effectiveImage,
    images: realStoredImages.length > 0 ? realStoredImages : undefined,
    tags: normalizedTags.length > 0 ? normalizedTags : undefined,
    embedCode,
    externalUrl,
    isExternalEmbed,
    readTime,
    photoCount,
  };

  const entryMode = inferPostEntryType({
    postEntryType,
    embedCode,
    isExternalEmbed,
    externalUrl: externalUrl || sourceEmbedUrl,
    sourceDomain: resolvedEmbedMeta?.domain,
    sourceName: resolvedEmbedMeta?.siteName,
  });
  const isEmbedMode = entryMode === 'embed' && Boolean(embedCode?.trim());
  const plainSnippet = getPlainTextSnippet(finalDesc);
  const previewThumb = imgSrc || (!hasError ? realStoredImages[0] : undefined);

  const {
    ref: cardRef,
    impressionsCount,
    clicksCount,
    recordClick: recordOutboundClick,
  } = useOutboundCardMetrics({
    id,
    type: 'blog',
    url: externalTargetUrl || undefined,
    enabled: !isDemoBlog,
  });

  const handleOpenDetailTracked = (e?: React.MouseEvent) => {
    if (!externalTargetUrl) {
      recordOutboundClick();
    }
    handleOpenDetail(e);
  };

  return (
    <article ref={cardRef} className={`px-3 sm:px-4 py-3.5 transition-colors hover:bg-surface-container-low/50 flex items-start gap-3 group/article ${
      isPromoted ? 'bg-amber-50/35' : 'bg-white'
    }`}>
      <a
        href={authorUrl}
        data-author-name={author}
        data-author-id={effectiveAuthorId}
        data-author-avatar={authorAvatar}
        data-author-role={authorRole}
        data-post-id={id}
        data-post-type="blog"
        data-post-title={title}
        data-post-image={image}
        data-post-category={categoryName || category}
        data-post-location={location}
        className="w-10 h-10 rounded-full shrink-0 hover:opacity-85 transition-opacity mt-0.5 focus:outline-none overflow-hidden"
        title={`Ogled profila avtorja: ${author}`}
      >
        <UserAvatar
          src={authorAvatar}
          name={author}
          userId={effectiveAuthorId}
          role={authorRole}
          size="md"
          className="w-10 h-10"
        />
      </a>

      <div className="flex-1 min-w-0 flex flex-col gap-1.5">
        <div className="flex items-start justify-between gap-2">
          <div className="flex items-center gap-x-1.5 gap-y-0.5 flex-wrap text-[13px] leading-tight min-w-0">
            <a
              href={authorUrl}
              data-author-name={author}
              data-author-id={effectiveAuthorId}
              data-author-avatar={authorAvatar}
              data-author-role={authorRole}
              data-post-id={id}
              data-post-type="blog"
              data-post-title={title}
              data-post-image={image}
              data-post-category={categoryName || category}
              data-post-location={location}
              className="font-bold text-on-surface hover:underline inline-flex items-center gap-1 truncate"
              title={`Ogled profila avtorja: ${author}`}
            >
              <span>{author}</span>
              {isAuthorVerified && <VerifiedBadge size="xs" />}
            </a>
            <span className="text-outline-variant" aria-hidden="true">·</span>
            <span className="text-on-surface-variant whitespace-nowrap">{date}</span>
            {categoryName && (
              <>
                <span className="text-outline-variant" aria-hidden="true">·</span>
                <span className="text-on-surface-variant whitespace-nowrap">{categoryName}</span>
              </>
            )}
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {isPromoted && <PromotedBadge type={promotionBadgeType} size="sm" />}
            <AdminEditPostButton
              id={id}
              type="post"
              fallbackItem={{
                id: id || '',
                title: title || '',
                content: finalDesc || '',
                authorName: author,
                authorId: effectiveAuthorId,
                categoryName,
                imageUrl: effectiveImage || undefined,
                tags: normalizedTags.length > 0 ? normalizedTags : undefined,
                externalUrl,
                isExternalEmbed,
              }}
            />
            <ReportButton
              targetId={id || ''}
              targetType="post"
              targetTitle={title || ''}
              targetAuthor={author}
            />
          </div>
        </div>

        {isEmbedMode ? (
          <div className="flex flex-col gap-2">
            <a
              href={externalTargetUrl || postUrl}
              target={externalTargetUrl ? "_blank" : undefined}
              rel={externalTargetUrl ? "noopener noreferrer" : undefined}
              onClick={externalTargetUrl ? recordOutboundClick : handleOpenDetailTracked}
              className="group/rss block"
              title={externalTargetUrl ? "Odpri izvirni vir v novem zavihku" : "Odpri samostojno stran članka"}
            >
              <h3 className="text-[15px] font-semibold text-on-surface leading-snug group-hover/rss:text-primary transition-colors line-clamp-2">
                {title}
              </h3>
              {plainSnippet && (
                <p className="text-[13px] text-on-surface-variant line-clamp-2 leading-snug mt-0.5">
                  {plainSnippet}
                </p>
              )}
            </a>
            <PostModeMedia
              postType="blog"
              title={title}
              description={plainSnippet}
              imageUrl={imgSrc}
              fallbackImages={[...realStoredImages.slice(1), ...(resolvedEmbedMeta?.images || [])]}
              embedCode={embedCode}
              externalUrl={externalUrl || sourceEmbedUrl}
              sourceDomain={resolvedEmbedMeta?.domain}
              sourceName={resolvedEmbedMeta?.siteName}
              sourceFavicon={resolvedEmbedMeta?.faviconUrl}
              entryType={postEntryType}
              isExternalEmbed={isExternalEmbed}
            />
          </div>
        ) : (
          <a
            href={externalTargetUrl || postUrl}
            target={externalTargetUrl ? "_blank" : undefined}
            rel={externalTargetUrl ? "noopener noreferrer" : undefined}
            onClick={externalTargetUrl ? recordOutboundClick : handleOpenDetailTracked}
            className="group/rss flex flex-col sm:flex-row gap-3 items-start rounded-2xl border border-outline-variant/80 overflow-hidden bg-white hover:bg-surface-container-low/40 transition-colors"
            title={externalTargetUrl ? "Odpri izvirni vir v novem zavihku" : "Odpri samostojno stran članka"}
          >
            {previewThumb && (
              <div className="w-full sm:w-40 sm:shrink-0 bg-surface-container-low overflow-hidden flex items-center justify-center sm:self-stretch">
                <ResilientEmbedImage
                  src={previewThumb}
                  fallbackSrcs={[...realStoredImages.slice(1), ...(resolvedEmbedMeta?.images || [])]}
                  alt={title}
                  className="w-full h-auto block"
                  loading="lazy"
                  showLoadingShimmer={false}
                  isMetadataLoading={false}
                  onAllImagesFailed={() => setHasError(true)}
                  placeholderProps={{
                    postType: 'blog',
                    title,
                    sourceDomain: resolvedEmbedMeta?.domain,
                    sourceName: resolvedEmbedMeta?.siteName,
                    sourceFavicon: resolvedEmbedMeta?.faviconUrl,
                    externalUrl: externalUrl || sourceEmbedUrl,
                    variant: 'card',
                  }}
                />
              </div>
            )}
            <div className="flex-1 min-w-0 p-3 flex flex-col justify-between gap-1.5">
              <h3 className="text-[15px] font-semibold text-on-surface leading-snug group-hover/rss:text-primary transition-colors line-clamp-2">
                {title}
              </h3>
              {(plainSnippet || subtitle?.trim()) && (
                <p className="text-[13px] text-on-surface-variant line-clamp-2 leading-snug">
                  {plainSnippet || subtitle?.trim()}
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
              id={id}
              targetType="blog"
              initialLikesCount={likesCount}
              itemTitle={title}
              authorId={authorId}
              targetUrl={externalTargetUrl || undefined}
              showCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              className="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-rose-500 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <ShareMenu
              id={id}
              type="blog"
              title={title}
              description={description}
              url={`${window.location.origin}${postUrl}`}
              imageUrl={effectiveImage}
              category={categoryName || category}
              author={author}
              date={date}
              showCount={true}
              inlineCount={true}
              iconClassName="w-3.5 h-3.5"
              countClassName="text-[12px] font-medium leading-none tabular-nums"
              initialSharesCount={sharesCount}
              buttonClassName="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
            />
            <BookmarkButton
              id={id}
              iconClassName="w-3.5 h-3.5"
              className="h-7 w-7 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-primary transition-colors inline-flex items-center justify-center cursor-pointer shrink-0"
              data={bookmarkData}
            />
          </div>
          {!isDemoBlog && (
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
