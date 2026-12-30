import { useState, useEffect, useMemo, lazy, Suspense } from 'react';
import { Edit2, Store, Percent, Calendar, FileText, Rss, ShoppingBag, Flame, CalendarDays, ArrowUpDown, ChevronDown, Globe } from 'lucide-react';
import { BlogPost } from './posts/BlogPost';
import { AdPost } from './posts/AdPost';
import { DealPost } from './posts/DealPost';
import { EventPost } from './posts/EventPost';
import { NewsPost } from './posts/NewsPost';
import { RssPost } from './posts/RssPost';
import { FirestorePostCard } from './posts/FirestorePostCard';
import { AdSense } from './ads/AdSense';
import { parseSearchQuery, matchesSearchAndCategory } from '../utils/searchUtils';

const ComposeModal = lazy(() => import('./ComposeModal').then(m => ({ default: m.ComposeModal })));
import type { ViewMode, PostDetailTarget } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { subscribeToPosts, subscribeToAds, subscribeToEvents, FirestorePost, FirestoreAd, FirestoreEvent } from '../services/firestoreService';
import { fetchRealRssNews, getCachedRssNews, RealNewsItem } from '../services/rssService';
import { isItemPromotedInSection, comparePromotedItems } from '../services/promotionService';
import { parseEventDateInfo, resolveEventDisplayDate, resolveItemEntryTimestamp, formatSlovenianDate } from '../utils/dateUtils';
import { slugify } from '../utils/urlUtils';
import { resolveUserUploadedAvatar } from '../utils/avatarUtils';
import { UserAvatar } from './common/UserAvatar';
import { QuickComposeBar } from './common/QuickComposeBar';
import { usePageSeo } from '../services/seoSettingsService';
import { getFeedCardAnimationClass } from '../utils/animationUtils';

type FeedItemKind = 
  | { type: 'firestore'; data: FirestorePost }
  | { type: 'firestore_ad'; data: FirestoreAd }
  | { type: 'firestore_event'; data: FirestoreEvent }
  | { type: 'news'; data: RealNewsItem }
  | { type: 'blog'; data: any }
  | { type: 'ad'; data: any }
  | { type: 'deal'; data: any }
  | { type: 'event'; data: any };

interface MainFeedProps {
  searchQuery?: string;
  onViewChange?: (view: ViewMode) => void;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
  onAuthorClick?: (author: { name: string; id?: string; avatar?: string; role?: string; fromPostTarget?: PostDetailTarget }) => void;
}

export function MainFeed({ searchQuery = '', onViewChange, onNavigatePost, onTagClick, onAuthorClick }: MainFeedProps) {
  const { currentUser, users } = useAuth();
  const { currentSeo } = usePageSeo('main');
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeType, setComposeType] = useState<'post' | 'ad' | 'deal' | 'event'>('post');
  const [page, setPage] = useState(1);
  const [filterType, setFilterType] = useState<string>('all');
  const [isLoading, setIsLoading] = useState(false);
  const [firestorePosts, setFirestorePosts] = useState<FirestorePost[]>([]);
  const [firestoreAds, setFirestoreAds] = useState<FirestoreAd[]>([]);
  const [firestoreEvents, setFirestoreEvents] = useState<FirestoreEvent[]>([]);
  const [realNews, setRealNews] = useState<RealNewsItem[]>(() => getCachedRssNews());

  useEffect(() => {
    const unsubPosts = subscribeToPosts((posts) => {
      setFirestorePosts(posts);
    });
    const unsubAds = subscribeToAds((ads) => {
      setFirestoreAds(ads);
    });
    const unsubEvents = subscribeToEvents((events) => {
      setFirestoreEvents(events);
    });

    return () => {
      unsubPosts();
      unsubAds();
      unsubEvents();
    };
  }, []);

  useEffect(() => {
    fetchRealRssNews().then(items => {
      if (items && items.length > 0) setRealNews(items);
    });

    const handleRssUpdate = () => {
      fetchRealRssNews(true).then(items => {
        if (items && items.length > 0) setRealNews(items);
      });
    };

    window.addEventListener('rss_feeds_updated', handleRssUpdate);
    return () => window.removeEventListener('rss_feeds_updated', handleRssUpdate);
  }, []);

  const openCompose = (type: 'post' | 'ad' | 'deal' | 'event' = 'post') => {
    setComposeType(type);
    setIsComposeOpen(true);
  };

  const handleLoadMore = () => {
    setIsLoading(true);
    setTimeout(() => {
      setPage(prev => prev + 1);
      setIsLoading(false);
    }, 450);
  };

  // Construct an interleaved master list of content for the landing page
  const masterFeedItems = useMemo(() => {
    const items: FeedItemKind[] = [];
    const isAdminOrSuper = currentUser?.role === 'superadmin' || currentUser?.role === 'admin';

    // Insert live firestore posts (published live without admin approval; hide drafts and rejected/archived)
    firestorePosts.forEach(fp => {
      if (fp.status === 'osnutek') return;
      if (fp.status === 'rejected' || fp.status === 'archived') {
        const isAuthor = currentUser?.id === fp.authorId || (currentUser?.name && currentUser.name === fp.authorName);
        if (!isAdminOrSuper && !isAuthor) return;
      }
      items.push({ type: 'firestore', data: fp });
    });

    // Insert live firestore ads
    firestoreAds.forEach(fa => {
      if (fa.status === 'rejected' || fa.status === 'sold' || fa.status === 'closed') {
        const isAuthor = currentUser?.id === fa.authorId || (currentUser?.name && currentUser.name === fa.authorName);
        if (!isAdminOrSuper && !isAuthor) return;
      }
      items.push({ type: 'firestore_ad', data: fa });
    });

    // Insert live firestore events
    firestoreEvents.forEach(fe => {
      if (fe.status === 'rejected') {
        const isAuthor = currentUser?.id === fe.authorId || (currentUser?.name && currentUser.name === fe.authorName);
        if (!isAdminOrSuper && !isAuthor) return;
      }
      items.push({ type: 'firestore_event', data: fe });
    });

    // Real RSS news from official feeds
    realNews.forEach(newsItem => {
      items.push({ type: 'news', data: newsItem });
    });

    // Sort all content by date of entry immediately so items are completely interleaved chronologically
    items.sort((a, b) => resolveItemEntryTimestamp(b.data) - resolveItemEntryTimestamp(a.data));

    return items;
  }, [firestorePosts, firestoreAds, firestoreEvents, realNews, currentUser]);

  // Filter based on search query and active tab
  const filteredItems = useMemo(() => {
    return masterFeedItems.filter(item => {
      // 1. Filter by category tab
      if (filterType === 'news' && item.type !== 'news') return false;
      
      if (filterType === 'ad') {
        const isAd = item.type === 'ad' || 
          item.type === 'firestore_ad' || 
          (item.type === 'firestore' && item.data.category === 'ad');
        if (!isAd) return false;
      }

      if (filterType === 'deal') {
        const isDeal = item.type === 'deal' || 
          (item.type === 'firestore' && item.data.category === 'deal');
        if (!isDeal) return false;
      }

      if (filterType === 'event') {
        const isEvent = item.type === 'event' || 
          item.type === 'firestore_event' || 
          (item.type === 'firestore' && item.data.category === 'event');
        if (!isEvent) return false;
      }

      if (filterType === 'blog') {
        const isBlog = item.type === 'blog' || 
          (item.type === 'firestore' && (!item.data.category || item.data.category === 'blog' || item.data.category === 'post'));
        if (!isBlog) return false;
      }

      // 2. Filter by search query
      if (!searchQuery.trim()) return true;

      let textToMatch = '';
      let cat = 'all';

      if (item.type === 'firestore') {
        textToMatch = `${item.data.title} ${item.data.content} ${item.data.authorName} ${item.data.category || ''} ${item.data.categoryName || ''} ${item.data.subcategoryName || ''} ${item.data.location || ''} ${item.data.region || ''} ${(item.data.tags || []).join(' ')}`;
        cat = item.data.category || 'all';
      } else if (item.type === 'firestore_ad') {
        textToMatch = `${item.data.title} ${item.data.description} ${item.data.authorName} ${item.data.category || ''} ${item.data.categoryName || ''} ${item.data.subcategoryName || ''} ${item.data.location || ''} ${item.data.region || ''} ${item.data.price || ''} ${(item.data.tags || []).join(' ')}`;
        cat = 'ads';
      } else if (item.type === 'firestore_event') {
        textToMatch = `${item.data.title} ${item.data.description} ${item.data.authorName} ${item.data.category || ''} ${item.data.categoryName || ''} ${item.data.subcategoryName || ''} ${item.data.location || ''} ${item.data.region || ''} ${(item.data.tags || []).join(' ')}`;
        cat = 'events';
      } else if (item.type === 'news') {
        textToMatch = `${item.data.title} ${item.data.description} ${item.data.sourceName} ${item.data.category || ''}`;
        cat = 'news';
      } else if (item.type === 'blog') {
        textToMatch = `${item.data.title} ${item.data.description} ${item.data.author} ${item.data.location || ''} ${(item.data.tags || []).join(' ')}`;
        cat = 'blog';
      } else if (item.type === 'ad') {
        textToMatch = `${item.data.title} ${item.data.description} ${item.data.categoryName} ${item.data.location || ''} ${item.data.author || ''} ${item.data.price || ''} ${(item.data.tags || []).join(' ')}`;
        cat = 'ads';
      } else if (item.type === 'deal') {
        textToMatch = `${item.data.title} ${item.data.description} ${item.data.partner} ${item.data.code || ''} ${item.data.categoryName || ''} ${item.data.region || ''} ${(item.data.tags || []).join(' ')}`;
        cat = 'deals';
      } else if (item.type === 'event') {
        textToMatch = `${item.data.title} ${item.data.description} ${item.data.categoryName} ${item.data.location || ''} ${item.data.organizer || ''} ${(item.data.tags || []).join(' ')}`;
        cat = 'events';
      }

      return matchesSearchAndCategory(textToMatch, cat, searchQuery);
    }).sort((a, b) => {
      const checkItemPromoted = (item: FeedItemKind): boolean => {
        const d: any = item.data;
        if (d.promotion) {
          return isItemPromotedInSection(d, 'home');
        }
        if (d.isPromoted) {
          if (d.promotedUntil) {
            return new Date(d.promotedUntil).getTime() > Date.now();
          }
          return true;
        }
        return false;
      };

      const aPromoted = checkItemPromoted(a);
      const bPromoted = checkItemPromoted(b);

      if (aPromoted && !bPromoted) return -1;
      if (!aPromoted && bPromoted) return 1;
      if (aPromoted && bPromoted) {
        const promoCmp = comparePromotedItems(a.data as any, b.data as any);
        if (promoCmp !== 0) return promoCmp;
      }

      // Primary chronological sort by date of entry (newest first). Do NOT group by category!
      const timeA = resolveItemEntryTimestamp(a.data);
      const timeB = resolveItemEntryTimestamp(b.data);

      if (timeB !== timeA) {
        return timeB - timeA;
      }

      const idA = String((a.data as any)?.id || '');
      const idB = String((b.data as any)?.id || '');
      return idA.localeCompare(idB);
    });
  }, [masterFeedItems, filterType, searchQuery]);

  // Pagination: exactly 10 cards initially, 10 more on each load click
  const PAGE_SIZE = 10;
  const currentLimit = page * PAGE_SIZE;

  const visibleItems = useMemo(() => {
    return filteredItems.slice(0, currentLimit);
  }, [filteredItems, currentLimit]);
  const hasMore = currentLimit < filteredItems.length;

  const firstName = currentUser ? currentUser.name.split(' ')[0] : 'obiskovalec';

  return (
    <div className="flex flex-col">
      {/* Glavna SEO glava portala */}
      <header className="px-3 sm:px-4 pt-3.5 pb-2.5 bg-white border-b border-outline-variant/60 flex flex-col gap-0.5">
        <h1 className="text-[20px] sm:text-[22px] font-bold text-on-surface tracking-tight leading-tight">
          {searchQuery 
            ? `Rezultati iskanja: "${searchQuery}"` 
            : (currentSeo?.h1 || 'Portalko')}
        </h1>
        <p className="text-[13px] text-on-surface-variant">
          {searchQuery
            ? 'Iskanje po vseh vsebinah portala: novice, mali oglasi, dogodki in ugodnosti'
            : (currentSeo?.h2 || 'Novice, mali oglasi, dogodki, akcije in blog na enem mestu')}
        </p>
      </header>

      {/* X-style Quick Composer with 3 entry modes (Original, URL, Embed) */}
      <QuickComposeBar
        defaultType={currentUser?.role === 'registered' ? 'ad' : 'post'}
        showCategoryPills={true}
        placeholder={
          currentUser
            ? `Kaj bi želeli deliti, ${firstName}? Prilepite povezavo ali napišite objavo…`
            : 'Objavite mali oglas, dogodek, akcijo ali blog…'
        }
      />

      {/* X-style underline filter tabs */}
      <div className="sticky top-14 sm:top-[60px] z-20 bg-white/92 backdrop-blur-md border-b border-outline-variant/80 px-1 sm:px-2">
        <div className="flex items-center overflow-x-auto no-scrollbar" role="group" aria-label="Filtriraj vsebino po vrsti">
          <button 
            type="button"
            aria-pressed={filterType === 'all'}
            onClick={() => { setFilterType('all'); setPage(1); }} 
            className={`relative px-3 sm:px-4 py-3 text-[13px] sm:text-[14px] whitespace-nowrap transition-colors cursor-pointer hover:bg-surface-container-low/70 ${filterType === 'all' ? 'font-bold text-on-surface' : 'font-medium text-on-surface-variant'}`}
            id="main-filter-tab-all"
          >
            Vse
            {filterType === 'all' && <span className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-primary" />}
          </button>
          <button 
            type="button"
            aria-pressed={filterType === 'news'}
            onClick={() => { 
              if (onViewChange) {
                onViewChange('news');
              } else {
                setFilterType('news'); 
                setPage(1); 
              }
            }} 
            className={`relative px-3 sm:px-4 py-3 text-[13px] sm:text-[14px] whitespace-nowrap transition-colors cursor-pointer hover:bg-surface-container-low/70 ${filterType === 'news' ? 'font-bold text-on-surface' : 'font-medium text-on-surface-variant'}`}
            id="main-filter-tab-news"
          >
            Novice
            {filterType === 'news' && <span className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-primary" />}
          </button>
          <button 
            type="button"
            aria-pressed={filterType === 'ad'}
            onClick={() => { 
              if (onViewChange) {
                onViewChange('ads');
              } else {
                setFilterType('ad'); 
                setPage(1); 
              }
            }} 
            className={`relative px-3 sm:px-4 py-3 text-[13px] sm:text-[14px] whitespace-nowrap transition-colors cursor-pointer hover:bg-surface-container-low/70 ${filterType === 'ad' ? 'font-bold text-on-surface' : 'font-medium text-on-surface-variant'}`}
            id="main-filter-tab-ads"
          >
            Mali oglasi
            {filterType === 'ad' && <span className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-primary" />}
          </button>
          <button 
            type="button"
            aria-pressed={filterType === 'deal'}
            onClick={() => { 
              if (onViewChange) {
                onViewChange('deals');
              } else {
                setFilterType('deal'); 
                setPage(1); 
              }
            }} 
            className={`relative px-3 sm:px-4 py-3 text-[13px] sm:text-[14px] whitespace-nowrap transition-colors cursor-pointer hover:bg-surface-container-low/70 ${filterType === 'deal' ? 'font-bold text-on-surface' : 'font-medium text-on-surface-variant'}`}
            id="main-filter-tab-deals"
          >
            Akcije
            {filterType === 'deal' && <span className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-secondary" />}
          </button>
          <button 
            type="button"
            aria-pressed={filterType === 'event'}
            onClick={() => { 
              if (onViewChange) {
                onViewChange('events');
              } else {
                setFilterType('event'); 
                setPage(1); 
              }
            }} 
            className={`relative px-3 sm:px-4 py-3 text-[13px] sm:text-[14px] whitespace-nowrap transition-colors cursor-pointer hover:bg-surface-container-low/70 ${filterType === 'event' ? 'font-bold text-on-surface' : 'font-medium text-on-surface-variant'}`}
            id="main-filter-tab-events"
          >
            Dogodki
            {filterType === 'event' && <span className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-tertiary-container" />}
          </button>
          <button 
            type="button"
            aria-pressed={filterType === 'blog'}
            onClick={() => { 
              if (onViewChange) {
                onViewChange('blog');
              } else {
                setFilterType('blog'); 
                setPage(1); 
              }
            }} 
            className={`relative px-3 sm:px-4 py-3 text-[13px] sm:text-[14px] whitespace-nowrap transition-colors cursor-pointer hover:bg-surface-container-low/70 ${filterType === 'blog' ? 'font-bold text-on-surface' : 'font-medium text-on-surface-variant'}`}
            id="main-filter-tab-blog"
          >
            Blog
            {filterType === 'blog' && <span className="absolute bottom-0 left-3 right-3 h-[3px] rounded-full bg-primary" />}
          </button>
        </div>
        
      </div>
      
      {/* 10 Cards initially */}
      <div className="flex flex-col divide-y divide-outline-variant/75 border-b border-outline-variant/75">
        {visibleItems.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 text-center text-outline border border-surface-container/50">
            Ni najdenih objav za izbrane kriterije.
          </div>
        ) : (
          visibleItems.map((item, idx) => {
            const cardKey = `main-${item.type}-${String((item.data as any)?.id || idx)}-${idx}`;
            const wrapCard = (node: React.ReactNode) => (
              <div key={cardKey} className={getFeedCardAnimationClass(idx, PAGE_SIZE)}>
                {node}
              </div>
            );

            if (item.type === 'firestore') {
              return wrapCard(
                <FirestorePostCard post={item.data} feedSection="home" onNavigatePost={onNavigatePost} onTagClick={onTagClick} />
              );
            }
            if (item.type === 'firestore_ad') {
              const ad = item.data;
              const isPromoted = Boolean(
                ad.promotion 
                  ? isItemPromotedInSection(ad, 'home')
                  : (ad.isPromoted && (!ad.promotedUntil || new Date(ad.promotedUntil).getTime() > Date.now()))
              );
              return wrapCard(
                <AdPost
                  id={ad.id}
                  title={ad.title}
                  price={ad.price}
                  author={ad.authorName}
                  authorId={ad.authorId}
                  authorAvatar={ad.authorAvatar}
                  authorRole={ad.authorRole}
                  authorInitials={ad.authorName.slice(0, 2).toUpperCase()}
                  location={ad.location || 'Slovenija'}
                  date={formatSlovenianDate(ad.createdAt) || (ad as any).date || 'Ravno objavljeno'}
                  description={ad.description}
                  categoryName={ad.categoryName || ad.category || 'Mali oglas'}
                  category="oglasi"
                  image={ad.imageUrl}
                  likesCount={ad.likesCount || 0}
                  tags={ad.tags}
                  isPromoted={isPromoted}
                  promotionBadgeType={ad.promotionBadgeType || ad.promotion?.badgeType}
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
            if (item.type === 'firestore_event') {
              const ev = item.data;
              const isPromoted = Boolean(
                ev.promotion 
                  ? isItemPromotedInSection(ev, 'home')
                  : (ev.isPromoted && (!ev.promotedUntil || new Date(ev.promotedUntil).getTime() > Date.now()))
              );
              const resolvedDate = resolveEventDisplayDate(ev);
              const rawEventAuthorName = (ev.authorName || (ev as any).organizer || '').trim();
              const authorUser = users.find(u => 
                (ev.authorId && (u.id === ev.authorId || u.googleId === ev.authorId || u.alternateIds?.includes(ev.authorId))) ||
                (rawEventAuthorName && u.name && (u.name.trim().toLowerCase() === rawEventAuthorName.toLowerCase() || slugify(u.name) === slugify(rawEventAuthorName)))
              );
              const eventAuthorName = authorUser?.name?.trim() || rawEventAuthorName || 'Organizator';
              const resolvedAvatar = resolveUserUploadedAvatar(ev.authorAvatar, ev.authorId, eventAuthorName, users, currentUser);

              return wrapCard(
                <EventPost
                  id={ev.id}
                  title={ev.title}
                  organizer={eventAuthorName}
                  authorId={ev.authorId}
                  authorAvatar={resolvedAvatar}
                  authorRole={ev.authorRole || authorUser?.role}
                  onAuthorClick={onAuthorClick}
                  categoryName={ev.categoryName || ev.category || 'Dogodek'}
                  category="dogodki"
                  location={resolvedDate.location || ev.location || ev.region || 'Slovenija'}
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
                  isPromoted={isPromoted}
                  promotionBadgeType={ev.promotionBadgeType || ev.promotion?.badgeType}
                  embedCode={(ev as any).embedCode}
                  externalUrl={(ev as any).externalUrl}
                  isExternalEmbed={(ev as any).isExternalEmbed}
                  onNavigatePost={onNavigatePost}
                  onTagClick={onTagClick}
                />
              );
            }
            if (item.type === 'news') {
              const news = item.data;
              return wrapCard(
                <RssPost
                  id={news.id}
                  feedId={news.feedId}
                  title={news.title}
                  link={news.link}
                  description={news.description}
                  pubDate={news.pubDate}
                  sourceName={news.sourceName}
                  thumbnail={news.thumbnail}
                />
              );
            }
            if (item.type === 'blog') {
              const blog = item.data;
              return wrapCard(
                <BlogPost
                  id={blog.id}
                  title={blog.title}
                  author={blog.author}
                  authorId={blog.authorId}
                  authorRole={blog.authorRole}
                  authorAvatar={blog.authorAvatar}
                  date={formatSlovenianDate(blog.createdAt) || blog.date || 'Nedavno'}
                  location={blog.location}
                  description={blog.description}
                  image={blog.image}
                  readTime={blog.readTime}
                  photoCount={blog.photoCount}
                  likesCount={`${blog.likesCount || 0} všečkov`}
                  commentsCount={`${blog.commentsCount || 0} komentarjev`}
                  viewsCount={`${blog.viewsCount} ogledov`}
                  sharesCount={blog.sharesCount || 0}
                  tags={blog.tags}
                  onNavigatePost={onNavigatePost}
                  onTagClick={onTagClick}
                />
              );
            }
            if (item.type === 'ad') {
              const ad = item.data;
              return wrapCard(
                <AdPost
                  id={ad.id}
                  title={ad.title}
                  price={ad.price}
                  author={ad.author}
                  authorId={ad.authorId}
                  authorAvatar={ad.authorAvatar}
                  authorRole={ad.authorRole}
                  authorInitials={ad.authorInitials}
                  location={ad.location}
                  date={formatSlovenianDate(ad.createdAt) || ad.date || 'Danes'}
                  description={ad.description}
                  categoryName={ad.categoryName}
                  category="oglasi"
                  image={ad.image}
                  tags={ad.tags}
                  onNavigatePost={onNavigatePost}
                  onTagClick={onTagClick}
                />
              );
            }
            if (item.type === 'deal') {
              const deal = item.data;
              return wrapCard(
                <DealPost
                  id={deal.id}
                  title={deal.title}
                  discount={deal.discount}
                  author={deal.partner}
                  authorId={deal.authorId || deal.partnerId}
                  authorRole={deal.partnerRole}
                  authorAvatar={deal.partnerAvatar}
                  date={formatSlovenianDate(deal.createdAt) || deal.date || 'Aktualno'}
                  description={deal.description}
                  code={deal.code}
                  link={deal.link}
                  image={deal.image}
                  categoryName={deal.categoryName}
                  category="ugodnosti"
                  region={deal.region}
                  verifiedText={deal.verifiedText}
                  tags={deal.tags}
                  featured={deal.featured}
                  votesCount={deal.votes}
                  onNavigatePost={onNavigatePost}
                  onTagClick={onTagClick}
                />
              );
            }
            if (item.type === 'event') {
              const ev = item.data;
              const evAuthorName = ev.organizer || ev.authorName || 'Organizator';
              const authorUser = users.find(u => 
                (ev.authorId && u.id === ev.authorId) ||
                (u.name && u.name.trim().toLowerCase() === evAuthorName.trim().toLowerCase()) ||
                (u.name && slugify(u.name) === slugify(evAuthorName))
              );
              const resolvedAvatar = resolveUserUploadedAvatar(ev.authorAvatar, ev.authorId || ev.organizerId, evAuthorName, users);

              return wrapCard(
                <EventPost
                  id={ev.id}
                  title={ev.title}
                  organizer={evAuthorName}
                  authorId={ev.authorId || ev.organizerId}
                  authorAvatar={resolvedAvatar}
                  authorRole={ev.authorRole || authorUser?.role}
                  onAuthorClick={onAuthorClick}
                  categoryName={ev.categoryName}
                  category="dogodki"
                  location={ev.location}
                  date={ev.date}
                  month={ev.month}
                  day={ev.day}
                  price={ev.price}
                  description={ev.description}
                  image={ev.image}
                  interestedCount={ev.interestedCount}
                  tags={ev.tags}
                  onNavigatePost={onNavigatePost}
                  onTagClick={onTagClick}
                />
              );
            }
            return null;
          })
        )}
      </div>

      {/* Load More Button */}
      {visibleItems.length > 0 && hasMore && (
        <div className="flex flex-col items-center justify-center gap-2 pt-2 pb-6">
          <AdSense />
          <button 
            onClick={handleLoadMore}
            disabled={isLoading}
            className="px-6 py-3 rounded-xl bg-surface-container-lowest hover:bg-surface-container-low border border-surface-container text-on-surface font-label-md text-sm font-semibold transition-all shadow-sm flex items-center gap-2 disabled:opacity-70 disabled:cursor-not-allowed cursor-pointer"
          >
            {isLoading ? (
              <div className="w-4 h-4 border-2 border-primary border-t-transparent rounded-full animate-spin"></div>
            ) : (
              <ChevronDown className="w-4 h-4 text-primary" />
            )}
            <span>{isLoading ? 'Nalaganje objav...' : 'Naloži še objav'}</span>
          </button>
          <span className="font-body-sm text-xs text-outline">
            Prikazano {visibleItems.length} od {filteredItems.length} objav
          </span>
        </div>
      )}

      {isComposeOpen && (
        <Suspense fallback={null}>
          <ComposeModal 
            isOpen={isComposeOpen} 
            onClose={() => setIsComposeOpen(false)} 
            initialType={composeType}
          />
        </Suspense>
      )}
    </div>
  );
}
