import { useState, lazy, Suspense } from 'react';
import { Settings, LayoutList, Store, Percent, Calendar, FileText, Rss, Network, Plus, ChevronDown, Tag, CalendarPlus, PiggyBank, Bookmark, CloudSun } from 'lucide-react';
import type { ViewMode } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { PromotionBannerZone } from './common/PromotionBannerZone';
import { openCookieSettingsModal } from '../services/cookieConsentService';
import { SidebarSocialLinks } from './common/SocialMediaIcons';
import { canUserPostContentType } from '../utils/permissionUtils';

const ComposeModal = lazy(() => import('./ComposeModal').then(m => ({ default: m.ComposeModal })));

interface LeftSidebarProps {
  currentView: ViewMode;
  onViewChange: (view: ViewMode) => void;
}

export function LeftSidebar({ currentView, onViewChange }: LeftSidebarProps) {
  const { currentUser } = useAuth();
  const role = currentUser?.role || 'guest';
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isComposeOpen, setIsComposeOpen] = useState(false);
  const [composeType, setComposeType] = useState<'post' | 'ad' | 'event' | 'deal'>('ad');

  const canPostBlog = canUserPostContentType(role, 'post', currentUser);
  const canPostDeal = canUserPostContentType(role, 'deal', currentUser);

  const openCompose = (type: 'post' | 'ad' | 'event' | 'deal') => {
    setIsMenuOpen(false);
    setComposeType(type);
    setIsComposeOpen(true);
  };

  const navItemClass = (isActive: boolean) =>
    `flex items-center gap-3 px-3.5 py-2.5 rounded-full text-[15px] leading-5 transition-colors cursor-pointer whitespace-nowrap ${
      isActive
        ? 'font-bold text-on-surface bg-surface-container'
        : 'font-medium text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'
    }`;

  return (
    <aside 
      id="left-sidebar" 
      data-sidebar="left" 
      aria-label="Levi stranski meni"
      tabIndex={0}
      className="sidebar-scrollable hidden lg:block w-full lg:w-[208px] xl:w-[224px] sticky top-[60px] self-start max-h-[calc(100vh-3.75rem)] overflow-y-auto no-scrollbar pt-3 pb-6 overscroll-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40"
    >
      <div className="flex flex-col gap-3">
        {/* Glavna navigacija v slogu X */}
        <nav aria-label="Glavna navigacija" className="flex flex-col gap-0.5">
          <a 
            className={navItemClass(currentView === 'main')} 
            aria-current={currentView === 'main' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('main'); }}
            href="#domov"
          >
            <LayoutList className={`w-5 h-5 shrink-0 ${currentView === 'main' ? 'text-on-surface stroke-[2.25]' : 'text-on-surface-variant'}`} aria-hidden="true" />
            <span>Domov</span>
          </a>
          <a 
            className={navItemClass(currentView === 'news')} 
            aria-current={currentView === 'news' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('news'); }}
            href="#novice"
          >
            <Rss className={`w-5 h-5 shrink-0 ${currentView === 'news' ? 'text-on-surface stroke-[2.25]' : 'text-on-surface-variant'}`} aria-hidden="true" />
            <span>Novice</span>
          </a>
          <a 
            className={navItemClass(currentView === 'weather')} 
            aria-current={currentView === 'weather' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('weather'); }}
            href="/vreme"
          >
            <CloudSun className={`w-5 h-5 shrink-0 ${currentView === 'weather' ? 'text-on-surface stroke-[2.25]' : 'text-on-surface-variant'}`} aria-hidden="true" />
            <span>Vreme</span>
          </a>
          <a 
            className={navItemClass(currentView === 'ads')} 
            aria-current={currentView === 'ads' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('ads'); }}
            href="#mali-oglasi"
          >
            <Store className={`w-5 h-5 shrink-0 ${currentView === 'ads' ? 'text-on-surface stroke-[2.25]' : 'text-on-surface-variant'}`} aria-hidden="true" />
            <span>Mali oglasi</span>
          </a>
          <a 
            className={navItemClass(currentView === 'deals')} 
            aria-current={currentView === 'deals' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('deals'); }}
            href="#akcije"
          >
            <Percent className={`w-5 h-5 shrink-0 ${currentView === 'deals' ? 'text-secondary stroke-[2.25]' : 'text-on-surface-variant'}`} aria-hidden="true" />
            <span>Akcije</span>
          </a>
          <a 
            className={navItemClass(currentView === 'events')} 
            aria-current={currentView === 'events' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('events'); }}
            href="#dogodki"
          >
            <Calendar className={`w-5 h-5 shrink-0 ${currentView === 'events' ? 'text-tertiary-container stroke-[2.25]' : 'text-on-surface-variant'}`} aria-hidden="true" />
            <span>Dogodki</span>
          </a>
          <a 
            className={navItemClass(currentView === 'blog')} 
            aria-current={currentView === 'blog' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('blog'); }}
            href="#blog"
          >
            <FileText className={`w-5 h-5 shrink-0 ${currentView === 'blog' ? 'text-on-surface stroke-[2.25]' : 'text-on-surface-variant'}`} aria-hidden="true" />
            <span>Blog</span>
          </a>
          <a 
            className={navItemClass(currentView === 'directory')} 
            aria-current={currentView === 'directory' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('directory'); }}
            href="#imenik"
          >
            <Network className={`w-5 h-5 shrink-0 ${currentView === 'directory' ? 'text-on-surface stroke-[2.25]' : 'text-on-surface-variant'}`} aria-hidden="true" />
            <span>Imenik</span>
          </a>
          <a 
            className={navItemClass(currentView === 'saved')} 
            aria-current={currentView === 'saved' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('saved'); }}
            href="#shranjeno"
          >
            <Bookmark className={`w-5 h-5 shrink-0 ${currentView === 'saved' ? 'text-on-surface stroke-[2.25]' : 'text-on-surface-variant'}`} aria-hidden="true" />
            <span>Shranjeno</span>
          </a>
          {(role === 'admin' || role === 'superadmin') && (
            <a 
              className={navItemClass(currentView === 'admin')} 
              aria-current={currentView === 'admin' ? 'page' : undefined}
              onClick={(e) => { e.preventDefault(); onViewChange('admin'); }}
              href="#admin"
            >
              <Settings className={`w-5 h-5 shrink-0 ${currentView === 'admin' ? 'text-error stroke-[2.25]' : 'text-error'}`} aria-hidden="true" />
              <span className="text-error font-semibold">Admin Panel</span>
            </a>
          )}
        </nav>

        {/* Glavni gumb Nova objava */}
        <div className="relative pt-1">
          <button 
            type="button"
            onClick={() => setIsMenuOpen(!isMenuOpen)}
            aria-expanded={isMenuOpen}
            aria-haspopup="menu"
            className="w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-full bg-primary hover:bg-primary-container text-on-primary text-[15px] font-bold transition-colors cursor-pointer whitespace-nowrap"
          >
            <Plus className="w-4 h-4 stroke-[2.5] shrink-0" aria-hidden="true" />
            <span>Nova objava</span>
            <ChevronDown className={`w-4 h-4 ml-auto opacity-85 transition-transform ${isMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
          </button>

          {isMenuOpen && (
            <div role="menu" aria-label="Vrsta nove objave" className="absolute left-0 right-0 top-full mt-2 bg-white rounded-2xl shadow-lg p-1.5 z-30 flex flex-col gap-0.5 border border-outline-variant">
              <button
                type="button"
                role="menuitem"
                onClick={() => openCompose('ad')}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-surface-container-low text-on-surface transition-colors text-left cursor-pointer"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Tag className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                  <span className="text-[13px] font-semibold truncate">Mali oglas</span>
                </span>
                <span className="text-[10px] font-medium text-outline shrink-0">Reg+</span>
              </button>
              <button
                type="button"
                role="menuitem"
                onClick={() => openCompose('event')}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-surface-container-low text-on-surface transition-colors text-left cursor-pointer"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <CalendarPlus className="w-4 h-4 text-tertiary-container shrink-0" aria-hidden="true" />
                  <span className="text-[13px] font-semibold truncate">Dogodek</span>
                </span>
                <span className="text-[10px] font-medium text-outline shrink-0">Reg+</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!canPostBlog && role !== 'guest'}
                onClick={() => openCompose('post')}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-surface-container-low text-on-surface transition-colors text-left cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <FileText className="w-4 h-4 text-primary shrink-0" aria-hidden="true" />
                  <span className="text-[13px] font-semibold truncate">Blog objava</span>
                </span>
                <span className="text-[10px] font-semibold text-secondary shrink-0">Prev+</span>
              </button>
              <button
                type="button"
                role="menuitem"
                disabled={!canPostDeal && role !== 'guest'}
                onClick={() => openCompose('deal')}
                className="w-full flex items-center justify-between px-3 py-2 rounded-xl hover:bg-surface-container-low text-on-surface transition-colors text-left cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <PiggyBank className="w-4 h-4 text-secondary shrink-0" aria-hidden="true" />
                  <span className="text-[13px] font-semibold truncate">Akcija / kupon</span>
                </span>
                <span className="text-[10px] font-semibold text-secondary shrink-0">Prev+</span>
              </button>
            </div>
          )}
        </div>

        {/* Promocijske pasice v levem stolpcu */}
        <PromotionBannerZone position="left_sidebar" />

        {/* Povezave do družbenih omrežij v nogi */}
        <SidebarSocialLinks className="pt-3 border-t border-outline-variant/70" />

        <div className="px-2 text-outline text-[11px] leading-4 flex flex-wrap gap-x-2 gap-y-1">
          <a className="hover:text-on-surface transition-colors" href="/pogoji-uporabe">Pogoji uporabe</a>
          <span aria-hidden="true">·</span>
          <button 
            type="button" 
            onClick={(e) => {
              e.preventDefault();
              openCookieSettingsModal();
            }}
            className="hover:text-on-surface transition-colors cursor-pointer text-left bg-transparent p-0 border-0 text-inherit font-inherit"
          >
            Piškotki
          </button>
          <span aria-hidden="true">·</span>
          <a
            className="hover:text-on-surface transition-colors"
            href="/rss-viri"
            onClick={(e) => {
              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                e.preventDefault();
                onViewChange('rss-feeds');
              }
            }}
          >
            RSS viri
          </a>
          <span aria-hidden="true">·</span>
          <a className="hover:text-on-surface transition-colors" href="/o-nas">O nas</a>
          <p className="w-full text-outline/80 pt-1">© 2026 Portalko</p>
        </div>
      </div>

      {isComposeOpen && (
        <Suspense fallback={null}>
          <ComposeModal
            isOpen={isComposeOpen}
            onClose={() => setIsComposeOpen(false)}
            initialType={composeType}
          />
        </Suspense>
      )}
    </aside>
  );
}
