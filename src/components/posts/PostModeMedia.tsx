import React, { useMemo } from 'react';
import { ExternalLink, Globe, PlayCircle } from 'lucide-react';
import { PostEntryType } from '../../types';
import { parseSocialEmbed } from '../../utils/embedUtils';
import { inferPostEntryType } from '../../utils/postModeUtils';
import { ResilientEmbedImage } from '../common/EmbedThumbnailPlaceholder';

interface PostModeMediaProps {
  entryType?: PostEntryType | string;
  postType: 'post' | 'ad' | 'event' | 'deal' | 'blog';
  title: string;
  description?: string;
  imageUrl?: string;
  fallbackImages?: string[];
  embedCode?: string;
  embedOrientation?: 'horizontal' | 'vertical' | 'auto';
  externalUrl?: string;
  sourceDomain?: string;
  sourceName?: string;
  sourceFavicon?: string;
  isExternalEmbed?: boolean;
  dealLink?: string;
  onImageClick?: () => void;
}

/**
 * Unified X/AutoHub-style media renderer for all 3 post entry modes:
 * - 'original': clean rounded-2xl photo preserving aspect ratio
 * - 'url': crisp hairline link-preview card with domain, favicon, title, snippet, and image
 * - 'embed': clean embedded social media card / responsive player directly in timeline
 */
export const PostModeMedia: React.FC<PostModeMediaProps> = ({
  entryType,
  postType,
  title,
  description,
  imageUrl,
  fallbackImages,
  embedCode,
  embedOrientation,
  externalUrl,
  sourceDomain,
  sourceName,
  sourceFavicon,
  isExternalEmbed,
  dealLink,
  onImageClick,
}) => {
  const mode: PostEntryType = useMemo(
    () =>
      inferPostEntryType({
        postEntryType: entryType,
        embedCode,
        isExternalEmbed,
        externalUrl: externalUrl || dealLink,
        sourceDomain,
        sourceName,
      }),
    [entryType, embedCode, isExternalEmbed, externalUrl, dealLink, sourceDomain, sourceName]
  );

  const parsedEmbed = useMemo(() => {
    if (mode !== 'embed' || !embedCode?.trim()) return null;
    return parseSocialEmbed(
      embedCode.trim(),
      embedOrientation === 'auto' ? undefined : embedOrientation,
      { includeSourceBadge: true }
    );
  }, [mode, embedCode, embedOrientation]);

  const resolvedUrl = (externalUrl || dealLink || '').trim();
  const displayDomain = useMemo(() => {
    if (sourceDomain) return sourceDomain.replace(/^www\./i, '');
    if (resolvedUrl) {
      try {
        return new URL(resolvedUrl).hostname.replace(/^www\./i, '');
      } catch {
        return '';
      }
    }
    return '';
  }, [sourceDomain, resolvedUrl]);

  // Mode 3: Social media embed
  if (mode === 'embed' && parsedEmbed) {
    return (
      <div
        className="w-full overflow-hidden rounded-2xl border border-outline-variant/80 bg-white"
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className={`w-full ${parsedEmbed.isVertical ? 'max-h-[520px] overflow-y-auto no-scrollbar' : ''}`}
          dangerouslySetInnerHTML={{ __html: parsedEmbed.embedHtml }}
        />
        {parsedEmbed.platform === 'twitter' && parsedEmbed.embedUrl && (
          <div className="px-3.5 py-2 border-t border-outline-variant/60 bg-surface-container-low/50 flex items-center justify-between text-xs text-on-surface-variant">
            <span className="flex items-center gap-1.5 font-medium">
              <PlayCircle className="w-3.5 h-3.5 text-primary" />
              <span>X / Twitter</span>
            </span>
            <a
              href={parsedEmbed.embedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="text-primary font-semibold hover:underline inline-flex items-center gap-1"
            >
              <span>Odpri</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        )}
      </div>
    );
  }

  // Mode 2: URL shared post card (X-style clean preview card)
  if (mode === 'url' && resolvedUrl) {
    const cleanSnippet = (description || '')
      .replace(/<[^>]+>/g, ' ')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 140);

    return (
      <a
        href={resolvedUrl}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => e.stopPropagation()}
        className="group/linkcard block w-full rounded-2xl border border-outline-variant overflow-hidden bg-white hover:bg-surface-container-low/60 transition-colors"
      >
        {(imageUrl || (fallbackImages && fallbackImages.length > 0)) && (
          <div className="w-full max-h-[340px] bg-surface-container-low overflow-hidden border-b border-outline-variant/70 flex items-center justify-center">
            <ResilientEmbedImage
              src={imageUrl}
              fallbackSrcs={fallbackImages}
              alt={title}
              className="w-full max-h-[340px] object-contain mx-auto"
              placeholderProps={{
                postType: postType === 'post' ? 'blog' : postType,
                sourceDomain: displayDomain,
                sourceName,
                sourceFavicon,
                externalUrl: resolvedUrl,
                variant: 'embed',
              }}
            />
          </div>
        )}
        <div className="px-3.5 py-2.5 flex items-start justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[12px] text-on-surface-variant mb-0.5">
              {sourceFavicon ? (
                <img
                  src={sourceFavicon}
                  alt=""
                  referrerPolicy="no-referrer"
                  className="w-3.5 h-3.5 rounded-xs shrink-0"
                  onError={(e) => {
                    (e.currentTarget as HTMLImageElement).style.display = 'none';
                  }}
                />
              ) : (
                <Globe className="w-3.5 h-3.5 shrink-0 text-outline" aria-hidden="true" />
              )}
              <span className="truncate font-medium">
                {sourceName || displayDomain || 'Zunanja povezava'}
              </span>
            </div>
            <div className="text-[14px] font-semibold text-on-surface group-hover/linkcard:text-primary transition-colors line-clamp-2 leading-snug">
              {title}
            </div>
            {cleanSnippet && cleanSnippet.toLowerCase() !== title.trim().toLowerCase() && (
              <p className="text-[13px] text-on-surface-variant line-clamp-2 mt-0.5 leading-snug">
                {cleanSnippet}
              </p>
            )}
          </div>
          <ExternalLink className="w-4 h-4 text-outline shrink-0 mt-1 group-hover/linkcard:text-primary transition-colors" aria-hidden="true" />
        </div>
      </a>
    );
  }

  // Mode 1: Original post image preserving photo proportions cleanly
  if (imageUrl || (fallbackImages && fallbackImages.length > 0)) {
    const primarySrc = imageUrl || fallbackImages?.[0];
    return (
      <div
        onClick={onImageClick}
        className={`w-full rounded-2xl border border-outline-variant/70 overflow-hidden bg-surface-container-low/60 flex items-center justify-center ${
          onImageClick ? 'cursor-pointer' : ''
        }`}
      >
        <img
          src={primarySrc}
          alt={title}
          loading="lazy"
          decoding="async"
          className="w-full max-h-[460px] object-contain mx-auto"
          onError={(e) => {
            const img = e.currentTarget;
            if (fallbackImages && fallbackImages.length > 1 && img.src !== fallbackImages[1]) {
              img.src = fallbackImages[1];
            } else {
              img.style.display = 'none';
            }
          }}
        />
      </div>
    );
  }

  return null;
};
