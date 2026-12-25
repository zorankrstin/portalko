import { useEffect, useMemo, useState } from 'react';
import {
  subscribeToPosts,
  subscribeToAds,
  subscribeToEvents,
  FirestorePost,
  FirestoreAd,
  FirestoreEvent,
} from '../../services/firestoreService';
import {
  isItemPromotedInSection,
  comparePromotedItems,
} from '../../services/promotionService';
import { FirestorePostCard } from '../posts/FirestorePostCard';
import { AdPost } from '../posts/AdPost';
import { EventPost } from '../posts/EventPost';
import { resolveEventDisplayDate, formatSlovenianDate } from '../../utils/dateUtils';
import type { PostDetailTarget, PromotionFeedKey } from '../../types';

interface PromotedCrossFeedSectionProps {
  feedSection: PromotionFeedKey;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
}

type CrossPromotedItem =
  | { kind: 'post'; data: FirestorePost }
  | { kind: 'ad'; data: FirestoreAd }
  | { kind: 'event'; data: FirestoreEvent };

/**
 * Displays active promoted posts, deals, ads, and events targeting the given feed
 * (e.g. 'news' / Novice or 'directory' / Imenik) at the top of that feed.
 * Uses shared Firestore subscriptions so no extra listeners are opened.
 */
export function PromotedCrossFeedSection({
  feedSection,
  onNavigatePost,
  onTagClick,
}: PromotedCrossFeedSectionProps) {
  const [posts, setPosts] = useState<FirestorePost[]>([]);
  const [ads, setAds] = useState<FirestoreAd[]>([]);
  const [events, setEvents] = useState<FirestoreEvent[]>([]);

  useEffect(() => {
    const unsubPosts = subscribeToPosts(setPosts);
    const unsubAds = subscribeToAds(setAds);
    const unsubEvents = subscribeToEvents(setEvents);

    return () => {
      unsubPosts();
      unsubAds();
      unsubEvents();
    };
  }, []);

  const promotedItems = useMemo<CrossPromotedItem[]>(() => {
    const items: CrossPromotedItem[] = [];
    const seenIds = new Set<string>();

    for (const post of posts) {
      if (post.status === 'osnutek' || post.status === 'rejected' || post.status === 'archived') {
        continue;
      }
      if (seenIds.has(post.id)) continue;
      if (isItemPromotedInSection(post, feedSection)) {
        seenIds.add(post.id);
        items.push({ kind: 'post', data: post });
      }
    }

    for (const ad of ads) {
      if (ad.status === 'rejected' || ad.status === 'sold' || ad.status === 'closed') {
        continue;
      }
      if (seenIds.has(ad.id)) continue;
      if (isItemPromotedInSection(ad, feedSection)) {
        seenIds.add(ad.id);
        items.push({ kind: 'ad', data: ad });
      }
    }

    for (const ev of events) {
      if (ev.status === 'rejected') continue;
      if (seenIds.has(ev.id)) continue;
      if (isItemPromotedInSection(ev, feedSection)) {
        seenIds.add(ev.id);
        items.push({ kind: 'event', data: ev });
      }
    }

    items.sort((a, b) => comparePromotedItems(a.data, b.data));
    return items;
  }, [posts, ads, events, feedSection]);

  if (promotedItems.length === 0) {
    return null;
  }

  return (
    <div className="flex flex-col gap-space-md" aria-label="Izpostavljene objave">
      {promotedItems.map((item) => {
        if (item.kind === 'ad') {
          const ad = item.data;
          return (
            <AdPost
              key={`promo-ad-in-${feedSection}-${ad.id}`}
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
              promotionBadgeType={ad.promotionBadgeType || ad.promotion?.badgeType || 'OGLAS'}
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
          );
        }

        if (item.kind === 'event') {
          const ev = item.data;
          const resolvedDate = resolveEventDisplayDate(ev);
          const rawName = (ev.authorName || (ev as any).organizer || '').trim() || 'Organizator';
          return (
            <EventPost
              key={`promo-event-in-${feedSection}-${ev.id}`}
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
          );
        }

        return (
          <FirestorePostCard
            key={`promo-post-in-${feedSection}-${item.data.id}`}
            post={item.data}
            feedSection={feedSection}
            onNavigatePost={onNavigatePost}
            onTagClick={onTagClick}
          />
        );
      })}
    </div>
  );
}
