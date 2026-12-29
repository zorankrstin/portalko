import { AdSense } from './ads/AdSense';
import { PromotionBannerZone } from './common/PromotionBannerZone';
import { FeaturedPromotedSidebar } from './common/FeaturedPromotedSidebar';
import { SidebarSmallAds } from './common/SidebarSmallAds';
import type { PostDetailTarget } from '../types';

export interface RightSidebarNewsProps {
  onNavigatePost?: (target: PostDetailTarget) => void;
}

export function RightSidebarNews({ onNavigatePost }: RightSidebarNewsProps = {}) {
  return (
    <aside 
      id="right-sidebar" 
      data-sidebar="right" 
      aria-label="Desna stranska vrstica – novice"
      tabIndex={0}
      className="sidebar-scrollable hidden lg:flex w-full lg:w-[336px] xl:w-[340px] flex-col gap-space-md sticky top-20 self-start max-h-[calc(100vh-5.5rem)] overflow-y-auto no-scrollbar pb-6 overscroll-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-2xl"
    >
      {/* Promocijska pasica */}
      <PromotionBannerZone position="right_sidebar" viewportVisibility="desktop-only" />

      {/* Izpostavljeni oglasi (PROMO / OGLAS) */}
      <FeaturedPromotedSidebar onNavigatePost={onNavigatePost} />

      {/* Mali oglasi partnerjev (admin) */}
      <SidebarSmallAds />
      
      {/* Oglasni prostor */}
      <AdSense />
    </aside>
  );
}
