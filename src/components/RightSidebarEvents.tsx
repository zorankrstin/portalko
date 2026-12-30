import { useState, useEffect, useMemo } from 'react';
import { Bookmark, Building, Navigation, MapPin } from 'lucide-react';
import { PostDetailTarget } from '../types';
import { scrollToPageTop } from '../utils/scrollUtils';
import { subscribeToEvents, FirestoreEvent } from '../services/firestoreService';
import { parseEventDateInfo } from '../utils/dateUtils';
import { EventCalendarWidget } from './common/EventCalendarWidget';
import { useEventFilter } from '../contexts/EventFilterContext';
import { getUpcomingEvents, getTodayYmd } from '../utils/eventFilterUtils';
import { PromotionBannerZone } from './common/PromotionBannerZone';
import { FeaturedPromotedSidebar } from './common/FeaturedPromotedSidebar';
import { SidebarSmallAds } from './common/SidebarSmallAds';
import { buildPostUrl, slugify } from '../utils/urlUtils';
import { getExternalSourceUrl } from '../utils/postModeUtils';

interface RightSidebarEventsProps {
  onNavigatePost?: (target: PostDetailTarget) => void;
}

const POPULAR_VENUES = [
  'Arena Stožice',
  'Cankarjev dom',
  'Križanke',
  'Španski borci',
  'Ljudski vrt MB',
  'SNG Drama',
];

export function RightSidebarEvents({ onNavigatePost }: RightSidebarEventsProps) {
  const [allEvents, setAllEvents] = useState<FirestoreEvent[]>([]);
  const { locationFilter, filterByEventLocation, setLocationFilter } = useEventFilter();

  const todayYmd = useMemo(() => getTodayYmd(), []);

  useEffect(() => {
    const unsub = subscribeToEvents((events) => {
      const activeEvents = events.filter(e => e.status !== 'rejected');
      setAllEvents(activeEvents);
    });
    return () => unsub();
  }, []);

  // Filter strictly upcoming events (date >= today) sorted chronologically (earliest first)
  const upcomingEvents = useMemo(() => {
    return getUpcomingEvents(allEvents, todayYmd).slice(0, 5);
  }, [allEvents, todayYmd]);

  const handleOpenEvent = (ev: FirestoreEvent, e?: React.MouseEvent) => {
    if (e) e.preventDefault();
    if (onNavigatePost) {
      onNavigatePost({
        type: 'event',
        id: ev.id,
        titleSlug: slugify(ev.title),
        categorySlug: slugify(ev.categoryName || ev.category || 'dogodki'),
        subcategorySlug: ev.subcategoryName || ev.subcategory ? slugify(ev.subcategoryName || ev.subcategory) : undefined,
        initialData: ev,
      });
    } else {
      window.location.hash = `event-${ev.id}`;
    }
    scrollToPageTop();
  };

  const handleVenueClick = (venue: string) => {
    if (locationFilter.toLowerCase() === venue.toLowerCase()) {
      setLocationFilter('');
    } else {
      filterByEventLocation(venue);
    }
  };

  return (
    <aside 
      id="right-sidebar" 
      data-sidebar="right" 
      aria-label="Desna stranska vrstica – dogodki"
      tabIndex={0}
      className="sidebar-scrollable hidden lg:flex w-full lg:w-[336px] xl:w-[340px] flex-col gap-space-md sticky top-20 self-start max-h-[calc(100vh-5.5rem)] overflow-y-auto no-scrollbar pb-6 overscroll-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-2xl"
    >
      <PromotionBannerZone position="right_sidebar" viewportVisibility="desktop-only" />

      {/* Izpostavljeni oglasi (PROMO / OGLAS) */}
      <FeaturedPromotedSidebar onNavigatePost={onNavigatePost} />

      {/* Mali oglasi (desna vrstica) */}
      <SidebarSmallAds />
      {/* 1. Interaktivni Koledar prireditev (Date Filter) */}
      <EventCalendarWidget events={allEvents} />

      {/* 2. Prihajajoči top dogodki v vaši bližini */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-surface-container/50 flex flex-col gap-space-sm">
        <div className="flex items-center justify-between pb-1 border-b border-surface-container-low">
          <div className="flex items-center gap-2">
            <Navigation className="w-[1em] h-[1em] text-secondary text-lg" />
            <h3 className="font-headline-sm text-sm font-bold text-on-surface">Prihajajoči dogodki</h3>
          </div>
          <span className="font-label-caps text-label-caps text-outline">Aktualno</span>
        </div>
        <div className="flex flex-col gap-2.5">
          {upcomingEvents.length === 0 ? (
            <p className="text-xs text-outline py-3 text-center">Trenutno ni prihajajočih dogodkov.</p>
          ) : (
            upcomingEvents.map((ev, idx) => {
              const dateInfo = parseEventDateInfo(ev.upcomingDate || ev.eventDate || ev.date, ev.eventTime);
              const isToday = ev.upcomingDate === todayYmd;

              const externalUrl = getExternalSourceUrl({
                postEntryType: ev.postEntryType,
                embedCode: (ev as any).embedCode,
                isExternalEmbed: (ev as any).isExternalEmbed,
                externalUrl: (ev as any).externalUrl,
                link: ev.ticketUrl,
              });
              const internalUrl = buildPostUrl({
                type: 'event',
                id: ev.id,
                title: ev.title,
                category: ev.category,
                categoryName: ev.categoryName,
                subcategory: ev.subcategory,
                subcategoryName: ev.subcategoryName,
              });

              return (
                <a 
                  key={`ev-${ev.id}-${idx}`}
                  className="group flex flex-col gap-1 p-2 rounded-xl hover:bg-surface-container-low transition-colors cursor-pointer" 
                  href={externalUrl || internalUrl}
                  target={externalUrl ? '_blank' : undefined}
                  rel={externalUrl ? 'noopener noreferrer' : undefined}
                  onClick={externalUrl ? undefined : (e) => handleOpenEvent(ev, e)}
                  title={externalUrl ? `Odpri izvirni dogodek: ${ev.title}` : `Odpri dogodek: ${ev.title}`}
                >
                  <div className="flex items-center justify-between text-[11px] text-outline">
                    {isToday ? (
                      <span className="font-bold text-primary flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-primary animate-pulse" />
                        <span>Danes{ev.eventTime ? ` ob ${ev.eventTime}` : ''}</span>
                      </span>
                    ) : (
                      <span className="font-bold text-primary">{dateInfo.fullDate || 'Kmalu'}</span>
                    )}
                    <Bookmark className="w-[1em] h-[1em] text-sm group-hover:text-primary shrink-0" aria-hidden="true" />
                  </div>
                  <p className="font-label-md text-xs text-on-surface group-hover:text-primary transition-colors leading-snug line-clamp-2">
                    {ev.title}
                  </p>
                  {ev.location && (
                    <div className="flex items-center gap-1 text-[10px] text-outline truncate mt-0.5">
                      <MapPin className="w-3 h-3 text-outline shrink-0" aria-hidden="true" />
                      <span className="truncate">{ev.location}</span>
                    </div>
                  )}
                </a>
              );
            })
          )}
        </div>
      </div>

      {/* 3. Prizorišča v Sloveniji (Interactive Location Filter) */}
      <div className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-surface-container/50 flex flex-col gap-space-sm">
        <div className="flex items-center justify-between pb-1 border-b border-surface-container-low">
          <div className="flex items-center gap-2">
            <Building className="w-[1em] h-[1em] text-primary text-lg" />
            <h3 className="font-headline-sm text-sm font-bold text-on-surface">Priljubljena prizorišča</h3>
          </div>
          <span className="font-label-caps text-label-caps text-outline">Slovenija</span>
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {POPULAR_VENUES.map((venue) => {
            const isSelected = locationFilter.toLowerCase() === venue.toLowerCase();
            return (
              <button
                key={venue}
                type="button"
                aria-pressed={isSelected}
                onClick={() => handleVenueClick(venue)}
                title={`Filtriraj dogodke za prizorišče: ${venue}`}
                className={`px-2.5 py-1 rounded-lg font-label-md text-xs transition-colors cursor-pointer text-left ${
                  isSelected
                    ? 'bg-primary text-on-primary font-bold shadow-xs'
                    : 'bg-surface-container-low hover:bg-surface-container text-on-surface'
                }`}
              >
                {venue}
              </button>
            );
          })}
        </div>
      </div>
    </aside>
  );
}
