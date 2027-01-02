import React, { useState, useEffect, useMemo, useRef } from 'react';
import { BookmarkButton } from "./BookmarkButton";
import { ShareMenu } from "./ShareMenu";
import { ReportButton } from "./ReportButton";
import { CalendarDays, MapPin, Search, Calendar, ChevronDown, PlusCircle, Star, Music, PartyPopper, Users, Sparkles, Flame, Tag, Layers, Globe, X } from 'lucide-react';
import { matchesSearchAndCategory } from '../utils/searchUtils';
import { subscribeToEvents, subscribeToPosts, subscribeToAds, FirestoreEvent, FirestorePost, FirestoreAd } from '../services/firestoreService';
import { ComposeModal } from './ComposeModal';
import { INITIAL_EVENTS, MockEventItem } from '../data/mockFeedData';
import { PostDetailTarget } from '../types';
import { useCategories } from '../hooks/useCategories';
import { SLOVENIA_REGIONS, POPULAR_SLOVENIA_TOWNS } from '../services/categoryService';
import { PromotedBadge } from './common/PromotedBadge';
import { EventPost } from './posts/EventPost';
import { AdPost } from './posts/AdPost';
import { FirestorePostCard } from './posts/FirestorePostCard';
import { isItemPromotedInSection, comparePromotedItems } from '../services/promotionService';
import { parseEventDateInfo, resolveEventDisplayDate, formatSlovenianDate } from '../utils/dateUtils';
import { useEventFilter } from '../contexts/EventFilterContext';
import { useEventReminders } from '../contexts/EventReminderContext';
import { extractEventDateStrings } from '../utils/eventFilterUtils';
import { InteractiveEventsCalendar } from './events/InteractiveEventsCalendar';
import { EventsCategoryLocationFilter } from './events/EventsCategoryLocationFilter';
import { SectionCategoriesStickyBar } from './common/SectionCategoriesStickyBar';
import { useAuth } from '../contexts/AuthContext';
import { slugify } from '../utils/urlUtils';
import { resolveUserUploadedAvatar } from '../utils/avatarUtils';
import { usePageSeo } from '../services/seoSettingsService';
import { getFeedCardAnimationClass } from '../utils/animationUtils';
import { QuickComposeBar } from './common/QuickComposeBar';

interface DogodkiFeedProps {
  onViewChange: (view: 'main') => void;
  searchQuery?: string;
  onNavigatePost?: (target: PostDetailTarget) => void;
  onTagClick?: (tag: string) => void;
  onAuthorClick?: (author: { name: string; id?: string; avatar?: string; role?: string; fromPostTarget?: PostDetailTarget }) => void;
}

export function DogodkiFeed({ onViewChange, searchQuery = '', onNavigatePost, onTagClick, onAuthorClick }: DogodkiFeedProps) {
  const { users, currentUser } = useAuth();
  const { currentSeo } = usePageSeo('events');
  const [page, setPage] = useState(1);
  const [isLoading, setIsLoading] = useState(false);
  const [firestoreEvents, setFirestoreEvents] = useState<FirestoreEvent[]>([]);
  const [firestorePosts, setFirestorePosts] = useState<FirestorePost[]>([]);
  const [firestoreAds, setFirestoreAds] = useState<FirestoreAd[]>([]);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [isCalendarExpanded, setIsCalendarExpanded] = useState(false);
  const [selectedTertiaryCategory, setSelectedTertiaryCategory] = useState<string>('all');
  const [sortOption, setSortOption] = useState<string>('newest');
  const eventsListRef = useRef<HTMLDivElement>(null);
  const filterBarRef = useRef<HTMLDivElement>(null);

  const { hasReminder } = useEventReminders();

  // Global Event Filter Context (synced with Koledar prireditev in RightSidebar)
  const {
    selectedDates,
    clearDates,
    toggleDate,
    datesSummary,
    onlyWithReminders,
    setOnlyWithReminders,
    selectedCategory,
    setSelectedCategory,
    selectedSubcategory,
    setSelectedSubcategory,
    selectedRegion,
    setSelectedRegion,
    locationFilter,
    setLocationFilter,
    clearAllFilters,
    hasActiveFilters,
    activeFilterCount,
    filterByEventCategory,
    filterByEventLocation,
  } = useEventFilter();

  // Dynamic categories for events
  const { categories } = useCategories('events');

  useEffect(() => {
    const unsubEvents = subscribeToEvents((events) => {
      setFirestoreEvents(events);
    });
    const unsubPosts = subscribeToPosts((posts) => {
      setFirestorePosts(posts);
    });
    const unsubAds = subscribeToAds((ads) => {
      setFirestoreAds(ads);
    });
    return () => {
      unsubEvents();
      unsubPosts();
      unsubAds();
    };
  }, []);

  // Active Category Object
  const activeCategoryObj = useMemo(() => {
    if (selectedCategory === 'all') return null;
    return categories.find(c => c.id === selectedCategory) || null;
  }, [categories, selectedCategory]);

  // All available subcategories (when 'all' is selected, show all unique subcategories across all event categories)
  const availableSubcategories = useMemo(() => {
    if (activeCategoryObj) {
      return activeCategoryObj.subcategories || [];
    }
    const allSubs: { id: string; name: string; description?: string }[] = [];
    const seen = new Set<string>();
    for (const cat of categories) {
      for (const sub of (cat.subcategories || [])) {
        const key = sub.name.toLowerCase().trim();
        if (!seen.has(sub.id) && !seen.has(key)) {
          seen.add(sub.id);
          seen.add(key);
          allSubs.push(sub);
        }
      }
    }
    return allSubs;
  }, [activeCategoryObj, categories]);

  // Selected subcategory object for name-based matching
  const selectedSubcatObj = useMemo(() => {
    if (selectedSubcategory === 'all') return null;
    for (const cat of categories) {
      const found = (cat.subcategories || []).find(s => 
        s.id === selectedSubcategory || 
        s.name.toLowerCase().trim() === selectedSubcategory.toLowerCase().trim()
      );
      if (found) return found;
    }
    return null;
  }, [categories, selectedSubcategory]);

  const handleCategorySelect = (catId: string) => {
    setSelectedCategory(catId);
    setSelectedSubcategory('all');
    setSelectedTertiaryCategory('all');
    setPage(1);
  };

  const handleResetFilters = () => {
    setSelectedCategory('all');
    setSelectedSubcategory('all');
    setSelectedTertiaryCategory('all');
    setSelectedRegion('all');
    setLocationFilter('');
    clearDates();
    setOnlyWithReminders(false);
    setSortOption('newest');
    setPage(1);
  };

  // Category counts based on real user events
  const categoryCounts = useMemo(() => {
    const counts: Record<string, number> = { all: firestoreEvents.length };
    for (const cat of categories) {
      counts[cat.id] = firestoreEvents.filter(ev => {
        const cLower = cat.name.toLowerCase().trim();
        const evCat = (ev.category || '').toLowerCase().trim();
        const evCatName = (ev.categoryName || '').toLowerCase().trim();
        return ev.category === cat.id || evCat === cLower || evCatName === cLower || evCat.includes(cLower) || evCatName.includes(cLower);
      }).length;
    }
    return counts;
  }, [firestoreEvents, categories]);

  // Filter real Firestore events
  const filteredFirestore = useMemo(() => {
    return firestoreEvents.filter(event => {
      const textToMatch = `${event.title} ${event.description || ''} ${event.authorName || ''} ${(event as any).organizer || ''} ${event.category || ''} ${event.categoryName || ''} ${event.subcategory || ''} ${event.subcategoryName || ''} ${event.location || ''} ${event.region || ''} ${(event.tags || []).join(' ')}`;
      const matchesSearch = matchesSearchAndCategory(textToMatch, 'events', searchQuery);
      
      const evCatLower = (event.category || '').toLowerCase().trim();
      const evCatNameLower = (event.categoryName || '').toLowerCase().trim();

      const matchesCat = selectedCategory === 'all' || 
        event.category === selectedCategory ||
        evCatLower === selectedCategory.toLowerCase().trim() ||
        evCatNameLower === selectedCategory.toLowerCase().trim() ||
        (activeCategoryObj && (
          evCatLower === activeCategoryObj.name.toLowerCase().trim() ||
          evCatNameLower === activeCategoryObj.name.toLowerCase().trim() ||
          evCatLower.includes(activeCategoryObj.name.toLowerCase().trim()) ||
          evCatNameLower.includes(activeCategoryObj.name.toLowerCase().trim())
        ));

      const evSubLower = (event.subcategory || '').toLowerCase().trim();
      const evSubNameLower = (event.subcategoryName || '').toLowerCase().trim();
      const targetSubLower = selectedSubcategory.toLowerCase().trim();

      const matchesSubcat = selectedSubcategory === 'all' ||
        event.subcategory === selectedSubcategory ||
        evSubLower === targetSubLower ||
        evSubNameLower === targetSubLower ||
        (selectedSubcatObj && (
          evSubLower === selectedSubcatObj.name.toLowerCase().trim() ||
          evSubLower === selectedSubcatObj.id.toLowerCase().trim() ||
          evSubNameLower === selectedSubcatObj.name.toLowerCase().trim() ||
          evSubNameLower === selectedSubcatObj.id.toLowerCase().trim()
        ));

      // 3rd Level Category / Genre / Venue / Type filter (e.g. Rock, Stand-up, Maraton, Odprta kuhna)
      let matchesTertiary = true;
      if (selectedTertiaryCategory !== 'all') {
        const target = selectedTertiaryCategory.toLowerCase().trim();
        const evTitle = (event.title || '').toLowerCase();
        const evDesc = (event.description || '').toLowerCase();
        const evTags = Array.isArray((event as any).tags) 
          ? ((event as any).tags as string[]).map(t => String(t).toLowerCase()).join(' ') 
          : String((event as any).tags || '').toLowerCase();
        const evThird = String((event as any).thirdLevelCategory || (event as any).genre || (event as any).eventType || '').toLowerCase();

        matchesTertiary = 
          evTitle.includes(target) ||
          evDesc.includes(target) ||
          evTags.includes(target) ||
          evThird.includes(target) ||
          (target.includes('rock') && (evTitle.includes('rock') || evDesc.includes('rock') || evTitle.includes('metal') || evDesc.includes('metal'))) ||
          (target.includes('stand-up') && (evTitle.includes('stand-up') || evTitle.includes('stand up') || evTitle.includes('komedij') || evDesc.includes('stand-up'))) ||
          (target.includes('odprta kuhna') && (evTitle.includes('kuhna') || evDesc.includes('kuhna') || evTitle.includes('kulinari')));
      }

      // Extract all locations (main location + any per-slot locations)
      const allLocations = [
        event.location || '',
        ...(Array.isArray(event.eventSchedule) ? event.eventSchedule.map((s: any) => s.location || '') : [])
      ].map(l => l.toLowerCase().trim()).filter(Boolean);

      // Region & City/Town filter
      let matchesReg = false;
      if (selectedRegion === 'all') {
        matchesReg = true;
      } else {
        const target = selectedRegion.toLowerCase().trim();
        const evReg = (event.region || '').toLowerCase().trim();

        if (target.startsWith('city-')) {
          const cleanCity = target.replace('city-', '').trim().toLowerCase();
          if (allLocations.some(l => l.includes(cleanCity)) || evReg.includes(cleanCity)) {
            matchesReg = true;
          }
        } else {
          if (evReg.includes(target) || allLocations.some(l => l.includes(target))) {
            matchesReg = true;
          } else {
            const regObj = SLOVENIA_REGIONS.find(r => r.id === selectedRegion);
            if (regObj) {
              if (evReg.includes(regObj.id) || evReg.includes(regObj.name.toLowerCase()) || evReg.includes(regObj.shortName.toLowerCase())) {
                matchesReg = true;
              } else {
                for (const city of regObj.cities) {
                  const cLower = city.toLowerCase();
                  if (allLocations.some(l => l.includes(cLower)) || evReg.includes(cLower)) {
                    matchesReg = true;
                    break;
                  }
                }
              }
            }
          }
        }
      }

      // 1. Date Filtering (Koledar prireditev multi-date filter)
      const eventDates = extractEventDateStrings(event);
      const matchesDates = selectedDates.length === 0 ||
        selectedDates.some(selDate => eventDates.includes(selDate));

      // 2. Location / Venue Keyword Filtering
      const targetLocLower = locationFilter.toLowerCase().trim();
      const matchesLocation = !targetLocLower ||
        allLocations.some(l => l.includes(targetLocLower)) ||
        (event.region && event.region.toLowerCase().includes(targetLocLower)) ||
        (event.title && event.title.toLowerCase().includes(targetLocLower));

      // 3. Reminder Filtering
      const matchesReminder = !onlyWithReminders || hasReminder(event.id);

      return matchesSearch && matchesCat && matchesSubcat && matchesTertiary && matchesReg && matchesDates && matchesLocation && matchesReminder;
    });
  }, [
    firestoreEvents, 
    searchQuery, 
    selectedCategory, 
    activeCategoryObj, 
    selectedSubcategory, 
    selectedSubcatObj, 
    selectedTertiaryCategory,
    selectedRegion, 
    selectedDates, 
    locationFilter,
    onlyWithReminders,
    hasReminder
  ]);

  type UnifiedEvent =
    | { type: 'firestore'; data: FirestoreEvent }
    | { type: 'promo_post'; data: FirestorePost }
    | { type: 'promo_ad'; data: FirestoreAd };

  const allEvents: UnifiedEvent[] = useMemo(() => {
    const items: UnifiedEvent[] = filteredFirestore.map(e => ({ type: 'firestore' as const, data: e }));
    const seenIds = new Set(filteredFirestore.map(e => e.id));

    firestorePosts.forEach(post => {
      if (post.status === 'osnutek' || post.status === 'rejected') return;
      if (seenIds.has(post.id)) return;
      if (isItemPromotedInSection(post, 'events')) {
        seenIds.add(post.id);
        items.push({ type: 'promo_post', data: post });
      }
    });

    firestoreAds.forEach(ad => {
      if (ad.status === 'rejected' || ad.status === 'sold' || ad.status === 'closed') return;
      if (seenIds.has(ad.id)) return;
      if (isItemPromotedInSection(ad, 'events')) {
        seenIds.add(ad.id);
        items.push({ type: 'promo_ad', data: ad });
      }
    });

    return items;
  }, [filteredFirestore, firestorePosts, firestoreAds]);

  // Helper to check promotion status
  const checkEventPromoted = (item: UnifiedEvent): boolean => {
    if (item.type === 'promo_post' || item.type === 'promo_ad') {
      return true;
    }
    const event = item.data;
    if (event.promotion) {
      return isItemPromotedInSection(event, 'events', selectedCategory, selectedSubcategory);
    }
    if (event.isPromoted) {
      if (event.promotedUntil) {
        return new Date(event.promotedUntil).getTime() > Date.now();
      }
      return true;
    }
    return false;
  };

  // Sorting: Actively promoted (PROMO / OGLAS) events are positioned FIRST in the feed
  const sortedEvents = useMemo(() => {
    const copy = [...allEvents];
    copy.sort((a, b) => {
      const aPromoted = checkEventPromoted(a);
      const bPromoted = checkEventPromoted(b);
      if (aPromoted && !bPromoted) return -1;
      if (!aPromoted && bPromoted) return 1;
      if (aPromoted && bPromoted) {
        const promoCmp = comparePromotedItems(a.data as any, b.data as any);
        if (promoCmp !== 0) return promoCmp;
      }

      if (sortOption === 'popular') {
        const likesA = (a.data.likesCount || 0);
        const likesB = (b.data.likesCount || 0);
        return likesB - likesA;
      }
      return 0;
    });
    return copy;
  }, [allEvents, selectedCategory, selectedSubcategory, sortOption]);

  const PAGE_SIZE = 10;
  const currentLimit = page * PAGE_SIZE;
  const visibleEvents = sortedEvents.slice(0, currentLimit);
  const hasMore = currentLimit < sortedEvents.length;

  const handleLoadMore = () => {
    setIsLoading(true);
    setTimeout(() => {
      setPage(prev => prev + 1);
      setIsLoading(false);
    }, 450);
  };

  return (
    <div className="flex flex-col">
      {/* Header */}
      <div className="px-3 sm:px-4 py-3.5 bg-white border-b border-outline-variant/80 flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-0.5 flex-1 min-w-[220px]">
          <h1 className="text-[20px] font-bold text-on-surface tracking-tight flex items-center gap-2">
            <PartyPopper className="w-5 h-5 text-tertiary-container shrink-0" />
            <span>{currentSeo?.h1 || 'Dogodki'}</span>
          </h1>
          <h2 className="text-[13px] text-on-surface-variant">
            {currentSeo?.h2 || 'Koncerti, festivali in prireditve — ročno, s povezavo ali videom'}
          </h2>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsCalendarExpanded(prev => !prev)}
            className="px-3 py-2 rounded-full bg-surface-container hover:bg-surface-container-high text-on-surface text-[13px] font-semibold transition-colors flex items-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Calendar className="w-4 h-4 text-tertiary-container" />
            <span>{selectedDates.length > 0 ? `Koledar (${selectedDates.length})` : isCalendarExpanded ? 'Skrij' : 'Koledar'}</span>
          </button>
          <button 
            onClick={() => setIsComposeOpen(true)}
            className="flex-shrink-0 whitespace-nowrap px-4 py-2 rounded-full bg-tertiary-container hover:bg-tertiary-container/90 text-white text-[13px] font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
          >
            <PlusCircle className="w-4 h-4" aria-hidden="true" />
            <span>Dodaj dogodek</span>
          </button>
        </div>
      </div>

      {/* X-style 3-mode quick composer for Dogodki */}
      <QuickComposeBar defaultType="event" placeholder="Objavite dogodek, prilepite povezavo ali napovednik…" />

      {/* Prominent Interactive Events Calendar & Reminder Scheduler */}
      <InteractiveEventsCalendar
        events={firestoreEvents}
        onNavigatePost={onNavigatePost}
        isExpanded={isCalendarExpanded}
        onToggleExpand={() => setIsCalendarExpanded(prev => !prev)}
      />

      {/* Sticky Categories Bar directly below CategoryTabsBar */}
      <SectionCategoriesStickyBar
        section="events"
        allLabel="Vsi dogodki"
        categories={categories}
        selectedCategory={selectedCategory}
        onSelectCategory={(catId) => {
          setSelectedCategory(catId);
          setSelectedSubcategory('all');
          setSelectedTertiaryCategory('all');
          setPage(1);
        }}
        scrollTargetRef={eventsListRef}
        bottomStickyRef={filterBarRef}
      />

      {/* Sticky Dropdown Filter Component */}
      <EventsCategoryLocationFilter
        categories={categories}
        categoryCounts={categoryCounts}
        selectedCategory={selectedCategory}
        onSelectCategory={(catId) => {
          setSelectedCategory(catId);
          setPage(1);
        }}
        selectedSubcategory={selectedSubcategory}
        onSelectSubcategory={(subId) => {
          setSelectedSubcategory(subId);
          setSelectedTertiaryCategory('all');
          setPage(1);
        }}
        selectedTertiaryCategory={selectedTertiaryCategory}
        onSelectTertiaryCategory={(tertiary) => {
          setSelectedTertiaryCategory(tertiary);
          setPage(1);
        }}
        selectedRegion={selectedRegion}
        onSelectRegion={(reg) => {
          setSelectedRegion(reg);
          setPage(1);
        }}
        sortOption={sortOption}
        onSelectSortOption={(sort) => {
          setSortOption(sort);
          setPage(1);
        }}
        totalResultsCount={filteredFirestore.length}
        onResetFilters={handleResetFilters}
        searchQuery={searchQuery}
        selectedDates={selectedDates}
        datesSummary={datesSummary}
        onClearDates={clearDates}
        onlyWithReminders={onlyWithReminders}
        onClearReminders={() => setOnlyWithReminders(false)}
        hideCategoriesBar={true}
        sticky={true}
        containerRef={filterBarRef}
      />

      {/* Events List */}
      <div
        ref={eventsListRef}
        className="flex flex-col divide-y divide-outline-variant/75 border-y border-outline-variant/75"
      >
        {visibleEvents.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 text-center border border-surface-container/50 flex flex-col items-center justify-center gap-3">
            <Calendar className="w-10 h-10 text-outline/50" />
            <div>
              <h3 className="font-headline-sm text-base font-bold text-on-surface">Ni najdenih dogodkov</h3>
              <p className="text-xs text-outline mt-1 max-w-md mx-auto">
                {onlyWithReminders
                  ? 'Trenutno nimate nastavljenega opomnika za noben dogodek, ki ustreza izbranim filtrom.'
                  : selectedDates.length > 0 
                  ? `Za izbrane datume (${datesSummary})${locationFilter ? ` in lokacijo "${locationFilter}"` : ''} trenutno ni vpisanih dogodkov.`
                  : locationFilter
                  ? `Za lokacijo "${locationFilter}" trenutno ni vpisanih dogodkov.`
                  : 'Za izbrane kriterije (kategorija, zvrst ali regija) trenutno ni najdenih dogodkov.'}
              </p>
            </div>
            {hasActiveFilters && (
              <button
                type="button"
                onClick={clearAllFilters}
                className="px-4 py-2 rounded-xl bg-tertiary-container text-on-tertiary-container font-label-md text-xs font-bold transition-all shadow-sm cursor-pointer hover:bg-tertiary-container/90"
              >
                Počisti vse filtre in prikaži vse dogodke
              </button>
            )}
          </div>
        ) : (
          visibleEvents.map((item, idx) => {
            if (item.type === 'promo_post') {
              return (
                <div key={`promo-post-in-events-${item.data.id}-${idx}`} className={getFeedCardAnimationClass(idx)}>
                  <FirestorePostCard
                    post={item.data}
                    feedSection="events"
                    onNavigatePost={onNavigatePost}
                    onTagClick={onTagClick}
                  />
                </div>
              );
            }

            if (item.type === 'promo_ad') {
              const ad = item.data;
              return (
                <div key={`promo-ad-in-events-${ad.id}-${idx}`} className={getFeedCardAnimationClass(idx)}>
                  <AdPost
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
                    promotionBadgeType={ad.promotionBadgeType || ad.promotion?.badgeType || 'PROMO'}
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
                </div>
              );
            }

            const event = item.data;
            const isPromoted = checkEventPromoted(item);
            const badgeType = event.promotionBadgeType || event.promotion?.badgeType || 'PROMO';
            const resolvedDate = resolveEventDisplayDate(event);

            const rawEventAuthorName = (event.authorName || (event as any).organizer || '').trim();
            const authorUser = users.find(u => 
              (event.authorId && (u.id === event.authorId || u.googleId === event.authorId || u.alternateIds?.includes(event.authorId))) ||
              (rawEventAuthorName && u.name && (u.name.trim().toLowerCase() === rawEventAuthorName.toLowerCase() || slugify(u.name) === slugify(rawEventAuthorName)))
            );
            const eventAuthorName = authorUser?.name?.trim() || rawEventAuthorName || 'Organizator';
            const resolvedAvatar = resolveUserUploadedAvatar(
              event.authorAvatar,
              event.authorId,
              eventAuthorName,
              users,
              currentUser
            );

            return (
              <div key={`fe-${event.id}-${idx}`} className={getFeedCardAnimationClass(idx)}>
                <EventPost
                  id={event.id}
                  title={event.title}
                  organizer={eventAuthorName}
                  authorName={eventAuthorName}
                  authorId={event.authorId}
                  authorAvatar={resolvedAvatar}
                  authorRole={event.authorRole || authorUser?.role}
                  onAuthorClick={onAuthorClick}
                  category={event.category}
                  categoryName={event.categoryName || event.category || 'Dogodek'}
                  subcategory={event.subcategory}
                  subcategoryName={event.subcategoryName}
                  location={resolvedDate.location || event.location || event.region || 'Slovenija'}
                  region={event.region}
                  date={resolvedDate.dateInfo.fullDate}
                  eventTime={resolvedDate.eventTime || event.eventTime}
                  eventDates={event.eventDates}
                  eventSchedule={event.eventSchedule}
                  month={resolvedDate.dateInfo.month}
                  day={resolvedDate.dateInfo.day}
                  price={event.price || 'Vstop prost'}
                  ticketUrl={event.ticketUrl}
                  description={event.description}
                  image={event.imageUrl}
                  interestedCount={event.interestedCount}
                  likesCount={event.likesCount || 0}
                  tags={event.tags}
                  isPromoted={isPromoted}
                  promotionBadgeType={badgeType}
                  embedCode={(event as any).embedCode}
                  externalUrl={(event as any).externalUrl}
                  isExternalEmbed={(event as any).isExternalEmbed}
                  onNavigatePost={onNavigatePost}
                  onTagClick={onTagClick}
                  onCategoryClick={(cat, catName, sub, subName) => {
                    filterByEventCategory(cat || 'all', catName, sub, subName, false);
                  }}
                  onLocationClick={(loc, reg) => {
                    filterByEventLocation(loc || '', reg, false);
                  }}
                />
              </div>
            );
          })
        )}
      </div>

      {/* Load More Button */}
      {visibleEvents.length > 0 && hasMore && (
        <div className="flex flex-col items-center justify-center gap-2 pt-2 pb-6">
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
            <span>{isLoading ? 'Nalaganje dogodkov...' : 'Naloži še dogodkov'}</span>
          </button>
          <span className="font-body-sm text-xs text-outline">
            Prikazano {visibleEvents.length} od {sortedEvents.length} dogodkov
          </span>
        </div>
      )}

      <ComposeModal 
        isOpen={isComposeOpen} 
        onClose={() => setIsComposeOpen(false)} 
        initialType="event" 
      />
    </div>
  );
}
