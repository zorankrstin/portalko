import { useState, useEffect, lazy, Suspense } from 'react';
import { AdSense } from './ads/AdSense';
import { PromotionBannerZone } from './common/PromotionBannerZone';
import { FeaturedPromotedSidebar } from './common/FeaturedPromotedSidebar';
import { SidebarSmallAds } from './common/SidebarSmallAds';
import type { PostDetailTarget } from '../types';

const WeatherWidget = lazy(() => import('./WeatherWidget').then(m => ({ default: m.WeatherWidget })));

export interface RightSidebarProps {
  onNavigatePost?: (target: PostDetailTarget) => void;
  hideWeather?: boolean;
}

export function RightSidebar({ onNavigatePost, hideWeather = false }: RightSidebarProps = {}) {
  const [isDesktop, setIsDesktop] = useState(
    () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mq = window.matchMedia('(min-width: 1024px)');
    const handler = (e: MediaQueryListEvent) => setIsDesktop(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);

  return (
    <aside 
      id="right-sidebar" 
      data-sidebar="right" 
      aria-label="Desna stranska vrstica"
      tabIndex={0}
      className="sidebar-scrollable hidden lg:flex w-full lg:w-[336px] xl:w-[340px] flex-col gap-space-md sticky top-20 self-start max-h-[calc(100vh-5.5rem)] overflow-y-auto no-scrollbar pb-6 overscroll-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-2xl"
    >
      {/* Promocijska pasica */}
      <PromotionBannerZone position="right_sidebar" viewportVisibility="desktop-only" />

      {/* Izpostavljeni oglasi (PROMO / OGLAS) */}
      <FeaturedPromotedSidebar onNavigatePost={onNavigatePost} />

      {/* Mali oglasi partnerjev (admin) */}
      <SidebarSmallAds />

      {/* VREME WIDGET - Lazy-loaded only on desktop viewports */}
      {isDesktop && !hideWeather && (
        <Suspense fallback={<div className="h-44 rounded-2xl bg-surface-container-low animate-pulse" aria-hidden="true" />}>
          <WeatherWidget />
        </Suspense>
      )}
      
      {/* Oglasni prostor */}
      <AdSense />
    </aside>
  );
}
