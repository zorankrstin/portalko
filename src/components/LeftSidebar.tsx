import { useState, lazy, Suspense } from 'react';
import { Settings, LayoutList, Store, Percent, Calendar, FileText, Rss, Network, PlusCircle, ChevronDown, Tag, CalendarPlus, PiggyBank, Bookmark, CloudSun } from 'lucide-react';
import type { ViewMode } from '../types';
import { useAuth } from '../contexts/AuthContext';
import { PromotionBannerZone } from './common/PromotionBannerZone';
import { openCookieSettingsModal } from '../services/cookieConsentService';
import { SidebarSocialLinks } from './common/SocialMediaIcons';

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
  const [composeType, setComposeType] = useState<'post' | 'ad' | 'event' | 'deal'>('post');

  const openCompose = (type: 'post' | 'ad' | 'event' | 'deal') => {
    setIsMenuOpen(false);
    setComposeType(type);
    setIsComposeOpen(true);
  };

  return (
    <aside 
      id="left-sidebar" 
      data-sidebar="left" 
      aria-label="Levi stranski meni"
      tabIndex={0}
      className="sidebar-scrollable hidden lg:block w-full lg:w-[176px] xl:w-[188px] sticky top-20 self-start max-h-[calc(100vh-5.5rem)] overflow-y-auto no-scrollbar pb-6 overscroll-contain focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-2xl"
    >
      <div className="flex flex-col gap-space-md">
      
      {/* Glavna navigacija vira */}
      <nav aria-label="Glavna navigacija" className="bg-surface-container-lowest rounded-2xl p-2 shadow-sm border border-surface-container/50 flex flex-col gap-1">
        <a 
          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'main' ? 'bg-primary text-on-primary shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`} 
          aria-current={currentView === 'main' ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onViewChange('main'); }}
          href="#domov"
        >
          <span className="flex items-center gap-2.5">
            <LayoutList className={`w-[1em] h-[1em] text-lg ${currentView === 'main' ? 'text-on-primary' : 'text-primary'}`} aria-hidden="true" />
            <span>Vse objave</span>
          </span>
        </a>
        <a 
          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'news' ? 'bg-primary text-on-primary shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`} 
          aria-current={currentView === 'news' ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onViewChange('news'); }}
          href="#novice"
        >
          <span className="flex items-center gap-2.5">
            <Rss className={`w-[1em] h-[1em] text-lg ${currentView === 'news' ? 'text-on-primary' : 'text-primary'}`} aria-hidden="true" />
            <span>Novice</span>
          </span>
        </a>
        <a 
          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'weather' ? 'bg-primary text-on-primary shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`} 
          aria-current={currentView === 'weather' ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onViewChange('weather'); }}
          href="/vreme"
        >
          <span className="flex items-center gap-2.5">
            <CloudSun className={`w-[1em] h-[1em] text-lg ${currentView === 'weather' ? 'text-on-primary' : 'text-primary'}`} aria-hidden="true" />
            <span>Vreme</span>
          </span>
        </a>
        <a 
          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'ads' ? 'bg-primary text-on-primary shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`} 
          aria-current={currentView === 'ads' ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onViewChange('ads'); }}
          href="#mali-oglasi"
        >
          <span className="flex items-center gap-2.5">
            <Store className={`w-[1em] h-[1em] text-lg ${currentView === 'ads' ? 'text-on-primary' : 'text-primary'}`} aria-hidden="true" />
            <span>Mali oglasi</span>
          </span>
        </a>
        <a 
          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'deals' ? 'bg-secondary text-on-secondary shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`} 
          aria-current={currentView === 'deals' ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onViewChange('deals'); }}
          href="#akcije"
        >
          <span className="flex items-center gap-2.5">
            <Percent className={`w-[1em] h-[1em] text-lg ${currentView === 'deals' ? 'text-on-secondary' : 'text-secondary'}`} aria-hidden="true" />
            <span>Akcije</span>
          </span>
        </a>
        <a 
          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'events' ? 'bg-tertiary-container text-on-tertiary-container shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`} 
          aria-current={currentView === 'events' ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onViewChange('events'); }}
          href="#dogodki"
        >
          <span className="flex items-center gap-2.5">
            <Calendar className={`w-[1em] h-[1em] text-lg ${currentView === 'events' ? 'text-on-tertiary-container' : 'text-tertiary-container'}`} aria-hidden="true" />
            <span>Dogodki</span>
          </span>
        </a>
        <a 
          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'blog' ? 'bg-primary text-on-primary shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`} 
          aria-current={currentView === 'blog' ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onViewChange('blog'); }}
          href="#blog"
        >
          <span className="flex items-center gap-2.5">
            <FileText className={`w-[1em] h-[1em] text-lg ${currentView === 'blog' ? 'text-on-primary' : 'text-primary'}`} aria-hidden="true" />
            <span>Blog</span>
          </span>
        </a>
        <a 
          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'saved' ? 'bg-primary text-on-primary shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`} 
          aria-current={currentView === 'saved' ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onViewChange('saved'); }}
          href="#shranjeno"
        >
          <span className="flex items-center gap-2.5">
            <Bookmark className={`w-[1em] h-[1em] text-lg ${currentView === 'saved' ? 'text-on-primary' : 'text-primary'}`} aria-hidden="true" />
            <span>Shranjeno</span>
          </span>
        </a>
        <a
          className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'directory' ? 'bg-primary text-on-primary shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`}
          aria-current={currentView === 'directory' ? 'page' : undefined}
          onClick={(e) => { e.preventDefault(); onViewChange('directory'); }}
          href="#imenik"
        >
          <span className="flex items-center gap-2.5">
            <Network className={`w-[1em] h-[1em] text-lg ${currentView === 'directory' ? 'text-on-primary' : 'text-primary'}`} aria-hidden="true" />
            <span>Imenik</span>
          </span>
        </a>
        {(role === 'admin' || role === 'superadmin') && (
          <a 
            className={`flex items-center justify-between px-3 py-2.5 rounded-xl font-label-lg text-label-lg transition-colors cursor-pointer ${currentView === 'admin' ? 'bg-error text-on-error shadow-sm font-semibold' : 'text-on-surface-variant hover:bg-surface-container-low hover:text-on-surface'}`} 
            aria-current={currentView === 'admin' ? 'page' : undefined}
            onClick={(e) => { e.preventDefault(); onViewChange('admin'); }}
            href="#admin"
          >
            <span className="flex items-center gap-2.5">
              <Settings className={`w-[1em] h-[1em] text-lg ${currentView === 'admin' ? 'text-on-error' : 'text-error'}`} aria-hidden="true" />
              <span className={currentView === 'admin' ? 'text-on-error font-semibold' : 'text-error font-semibold'}>Admin Panel</span>
            </span>
          </a>
        )}
      </nav>
      
      {/* Akcijski gumb Nova Objava z Dropdown menijem */}
      <div className="relative">
        <button 
          type="button"
          onClick={() => setIsMenuOpen(!isMenuOpen)}
          aria-expanded={isMenuOpen}
          aria-haspopup="menu"
          className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-lg text-label-lg shadow-md hover:shadow transition-all cursor-pointer"
        >
          <PlusCircle className="w-[1em] h-[1em] text-xl" aria-hidden="true" />
          <span>Nova objava</span>
          <ChevronDown className={`w-[1em] h-[1em] text-base ml-auto transition-transform ${isMenuOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
        </button>
        
        {isMenuOpen && (
          <div role="menu" aria-label="Vrsta nove objave" className="absolute left-0 right-0 top-full mt-2 bg-surface-container-lowest rounded-2xl shadow-xl p-2 z-30 flex flex-col gap-1 border border-surface-container/70">
            <button
              type="button"
              role="menuitem"
              onClick={() => openCompose('ad')}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-surface-container-low text-on-surface transition-colors text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <Tag className="w-[1em] h-[1em] text-primary text-lg" aria-hidden="true" />
                <span className="font-label-md text-label-md font-semibold">Objavi mali oglas</span>
              </div>
              <span className="font-label-caps text-label-caps text-outline">Reg+</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openCompose('post')}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-surface-container-low text-on-surface transition-colors text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <FileText className="w-[1em] h-[1em] text-primary text-lg" aria-hidden="true" />
                <span className="font-label-md text-label-md font-semibold">Napiši blog članek</span>
              </div>
              <span className="font-label-caps text-label-caps text-outline">Reg+</span>
            </button>
            <button
              type="button"
              role="menuitem"
              onClick={() => openCompose('event')}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-surface-container-low text-on-surface transition-colors text-left cursor-pointer"
            >
              <div className="flex items-center gap-2.5">
                <CalendarPlus className="w-[1em] h-[1em] text-tertiary-container text-lg" aria-hidden="true" />
                <span className="font-label-md text-label-md font-semibold">Objavi dogodek</span>
              </div>
              <span className="font-label-caps text-label-caps text-outline">Reg+</span>
            </button>
            <button
              type="button"
              role="menuitem"
              disabled={role === 'registered' || role === 'guest'}
              onClick={() => openCompose('deal')}
              className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl hover:bg-surface-container-low text-on-surface transition-colors text-left cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed"
            >
              <div className="flex items-center gap-2.5">
                <PiggyBank className="w-[1em] h-[1em] text-secondary text-lg" aria-hidden="true" />
                <span className="font-label-md text-label-md font-semibold">Dodaj ugodnost / kupon</span>
              </div>
              <span className="font-label-caps text-label-caps bg-secondary-fixed text-on-secondary-fixed px-1.5 py-0.5 rounded font-bold">Preverjen+</span>
            </button>
          </div>
        )}
      </div>
      
      {/* Promocijske pasice v levem stolpcu */}
      <PromotionBannerZone position="left_sidebar" />
      
      {/* Povezave do družbenih omrežij v nogi */}
      <SidebarSocialLinks className="pt-2 border-t border-surface-container/60" />
      
      <div className="px-2 text-outline font-label-md text-xs flex flex-wrap gap-x-2.5 gap-y-1">
        <a className="hover:text-primary transition-colors" href="/pogoji-uporabe">Pogoji uporabe</a>
        <span aria-hidden="true">•</span>
        <button 
          type="button" 
          onClick={(e) => {
            e.preventDefault();
            openCookieSettingsModal();
          }}
          className="hover:text-primary transition-colors cursor-pointer text-left bg-transparent p-0 border-0 text-inherit font-inherit"
        >
          Piškotki
        </button>
        <span aria-hidden="true">•</span>
        <a
          className="hover:text-primary transition-colors"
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
        <span aria-hidden="true">•</span>
        <a className="hover:text-primary transition-colors" href="/o-nas">O nas</a>
        <p className="w-full text-outline font-label-caps text-label-caps pt-1">© 2026 Portalko • Vse pravice pridržane</p>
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
