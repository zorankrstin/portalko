import { useEffect, useRef, type ReactNode } from 'react';
import type { ViewMode } from '../../types';
import { SECTION_TO_SLUG } from '../../utils/urlUtils';

interface CategoryTab {
  id: string;
  label: string;
  view: ViewMode;
  href: string;
  accentClass: string;
}

const CATEGORY_TABS: CategoryTab[] = [
  { id: 'all', label: 'Vse', view: 'main', href: '/', accentClass: 'bg-primary' },
  { id: 'news', label: 'Novice', view: 'news', href: `/${SECTION_TO_SLUG.news || 'novice'}`, accentClass: 'bg-primary' },
  { id: 'weather', label: 'Vreme', view: 'weather', href: `/${SECTION_TO_SLUG.weather || 'vreme'}`, accentClass: 'bg-primary' },
  { id: 'ads', label: 'Mali oglasi', view: 'ads', href: `/${SECTION_TO_SLUG.ads || 'mali-oglasi'}`, accentClass: 'bg-primary' },
  { id: 'deals', label: 'Akcije', view: 'deals', href: `/${SECTION_TO_SLUG.deals || 'akcije'}`, accentClass: 'bg-secondary' },
  { id: 'events', label: 'Dogodki', view: 'events', href: `/${SECTION_TO_SLUG.events || 'dogodki'}`, accentClass: 'bg-tertiary-container' },
  { id: 'blog', label: 'Blog', view: 'blog', href: `/${SECTION_TO_SLUG.blog || 'blog'}`, accentClass: 'bg-primary' },
  { id: 'directory', label: 'Imenik', view: 'directory', href: `/${SECTION_TO_SLUG.directory || 'imenik'}`, accentClass: 'bg-primary' },
];

interface CategoryTabsBarProps {
  activeView: ViewMode;
  onViewChange: (view: ViewMode) => void;
  heading?: ReactNode;
}

export function CategoryTabsBar({ activeView, onViewChange, heading }: CategoryTabsBarProps) {
  const scrollContainerRef = useRef<HTMLDivElement>(null);

  // Horizontally center the active tab on narrow viewports without moving vertical scroll
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const activeEl = container.querySelector<HTMLElement>('[aria-current="page"]');
    if (!activeEl) return;

    const targetLeft = activeEl.offsetLeft - container.clientWidth / 2 + activeEl.offsetWidth / 2;
    const clampedLeft = Math.max(0, Math.min(targetLeft, container.scrollWidth - container.clientWidth));
    if (Math.abs(container.scrollLeft - clampedLeft) > 8) {
      container.scrollTo({ left: clampedLeft, behavior: 'smooth' });
    }
  }, [activeView]);

  const navBar = (
    <nav
      aria-label="Kategorije vsebine"
      className={`${
        heading ? '' : 'sticky top-14 sm:top-[60px] z-20 bg-white/95 backdrop-blur-md '
      }border-b border-outline-variant/80 px-1 sm:px-2`}
    >
      <div
        ref={scrollContainerRef}
        className="flex items-center overflow-x-auto no-scrollbar"
      >
        {CATEGORY_TABS.map((tab) => {
          const isActive = activeView === tab.view;
          return (
            <a
              key={tab.id}
              id={`main-filter-tab-${tab.id}`}
              href={tab.href}
              aria-current={isActive ? 'page' : undefined}
              onClick={(e) => {
                if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) {
                  return;
                }
                e.preventDefault();
                onViewChange(tab.view);
              }}
              className={`relative h-[43px] flex items-center px-2.5 sm:px-3.5 text-[13px] sm:text-[14px] whitespace-nowrap transition-colors cursor-pointer hover:bg-surface-container-low/70 shrink-0 ${
                isActive ? 'font-bold text-on-surface' : 'font-medium text-on-surface-variant'
              }`}
            >
              {tab.label}
              {isActive && (
                <span className={`absolute bottom-0 left-2.5 right-2.5 h-[3px] rounded-full ${tab.accentClass}`} />
              )}
            </a>
          );
        })}
      </div>
    </nav>
  );

  if (heading) {
    return (
      <div className="sticky top-14 sm:top-[60px] z-20 bg-white/95 backdrop-blur-md">
        {heading}
        {navBar}
      </div>
    );
  }

  return navBar;
}
