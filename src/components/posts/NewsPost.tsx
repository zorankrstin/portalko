import React from "react";
import { ShareMenu } from "../ShareMenu";
import { BookmarkButton } from "../BookmarkButton";
import { LikeButton } from "../LikeButton";
import { useExternalLikeCount } from "../../services/likeCountsService";
import { useOutboundCardMetrics } from "../../services/postMetricsService";
import { OutboundMetricsCounter } from "../common/OutboundMetricsCounter";
import { ExternalLink } from 'lucide-react';

export interface NewsPostProps {
  id?: string;
  source?: string;
  categoryName?: string;
  timeAgo?: string;
  link?: string;
  title?: string;
  summary?: string;
  likesCount?: number;
  lovesCount?: number;
  dislikesCount?: number;
  sharesCount?: number;
}

export const NewsPost: React.FC<NewsPostProps> = ({ 
  id = "news",
  source = "24ur.com",
  categoryName = "Promet & Varnost",
  timeAgo = "pred 54 min",
  link = "https://www.24ur.com",
  title = "Prometna napoved: Predor Karavanke ponovno odprt za ves promet, popoldne krajše zapore",
  summary = "Vzdrževalna dela na avstrijski strani so bila uspešno zakočena pred predvidenim rokom. Prometno-informacijski center voznike opozarja na meglo v pasovih na primorski avtocesti.",
  likesCount = 0,
  lovesCount = 0,
  dislikesCount = 0,
  sharesCount = 0,
}) => {
  const bookmarkData = {
    type: 'news',
    category: 'news',
    title,
    source,
    link,
    date: timeAgo,
    description: summary,
  };

  const sharedLikesCount = useExternalLikeCount({
    id,
    type: 'news',
    url: link,
    enabled: Boolean(id),
  });

  const hasExternalLink = Boolean(link && link.startsWith('http'));
  const {
    ref: cardRef,
    impressionsCount,
    clicksCount,
    recordClick: recordOutboundClick,
  } = useOutboundCardMetrics({
    id,
    type: 'news',
    url: link,
    enabled: hasExternalLink,
  });

  return (
    <article ref={cardRef} className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-surface-container/50 hover:border-surface-container-high transition-all duration-300 ease-out hover:scale-[1.01] hover:shadow-md flex flex-col gap-space-sm border-l-4 border-l-outline-variant">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="w-7 h-7 rounded-md bg-surface-variant flex items-center justify-center font-bold text-xs text-on-surface-variant">
            {source.slice(0, 4)}
          </div>
          <div>
            <div className="flex items-center gap-2">
              <span className="font-label-md text-xs font-bold text-on-surface">{source} • {categoryName}</span>
              <span className="w-1.5 h-1.5 rounded-full bg-outline"></span>
              <span className="font-body-sm text-xs text-outline">{timeAgo}</span>
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1">
          <a className="font-label-caps text-label-caps text-primary hover:underline flex items-center gap-0.5 hidden sm:flex" href={link} onClick={hasExternalLink ? recordOutboundClick : undefined} rel="noopener noreferrer" target="_blank">
            <span>Beri na viru</span>
            <ExternalLink className="w-[1em] h-[1em] text-xs" />
          </a>
        </div>
      </div>
      
      <div className="flex flex-col gap-1">
        <h3 className="font-headline-sm text-headline-sm text-on-surface">
          <a className="hover:underline" href={link} onClick={hasExternalLink ? recordOutboundClick : undefined} rel="noopener noreferrer" target="_blank">
            {title}
          </a>
        </h3>
        <p className="font-body-sm text-body-sm text-on-surface-variant">
          {summary}
        </p>
      </div>

      <div className="flex items-center justify-between gap-2 pt-0.5 flex-nowrap">
        <div className="flex items-center gap-1 min-w-0">
          <LikeButton
            id={id}
            targetType="news"
            targetUrl={link}
            initialLikesCount={Math.max(likesCount, sharedLikesCount)}
            itemTitle={title}
            showCount={true}
            iconClassName="w-3.5 h-3.5"
            countClassName="text-[12px] font-medium leading-none tabular-nums"
            className="h-7 px-2 rounded-full hover:bg-surface-container text-on-surface-variant hover:text-rose-500 transition-colors inline-flex items-center justify-center gap-1.5 cursor-pointer text-[12px] font-medium leading-none shrink-0"
          />
          <ShareMenu
            id={id}
            url={link}
            type="news"
            title={title}
            description={summary}
            category={categoryName}
            author={source}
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
        {hasExternalLink && (
          <OutboundMetricsCounter
            impressionsCount={impressionsCount}
            clicksCount={clicksCount}
            isExternalLink={true}
          />
        )}
      </div>
    </article>
  );
};
