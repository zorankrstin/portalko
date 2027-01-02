import React, { useMemo, useRef } from 'react';
import { CategoryItem } from '../../services/categoryService';
import { useCategories } from '../../hooks/useCategories';

export type StickyCategorySection = 'ads' | 'deals' | 'events' | 'blog';

const SECTION_ACTIVE_CLASS: Record<StickyCategorySection, string> = {
  ads: 'bg-primary text-on-primary font-bold shadow-xs ring-1 ring-primary/30',
  deals: 'bg-secondary text-on-secondary font-bold shadow-xs ring-1 ring-secondary/30',
  events: 'bg-tertiary-container text-on-tertiary-container font-bold shadow-xs ring-1 ring-tertiary-container/30',
  blog: 'bg-primary text-on-primary font-bold shadow-xs ring-1 ring-primary/30',
};

export interface SectionCategoriesStickyBarProps {
  section: StickyCategorySection;
  allLabel: string;
  categories: CategoryItem[];
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  onResetSubfilters?: () => void;
  scrollTargetRef?: React.RefObject<HTMLElement | null>;
  bottomStickyRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Unified sticky single-row categories strip rendered directly below CategoryTabsBar.
 * Text-only pills (no icons, no counts) with targeted feed scroll-to-top.
 */
export function SectionCategoriesStickyBar({
  section,
  allLabel,
  categories,
  selectedCategory,
  onSelectCategory,
  onResetSubfilters,
  scrollTargetRef,
  bottomStickyRef,
}: SectionCategoriesStickyBarProps) {
  const barRef = useRef<HTMLDivElement>(null);
  const activeClass = SECTION_ACTIVE_CLASS[section];
  const inactiveClass =
    'bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface border border-surface-container';

  const scrollFeedBelowStickyBar = () => {
    const targetEl = scrollTargetRef?.current;
    const barEl = bottomStickyRef?.current ?? barRef.current;
    if (!targetEl || !barEl || typeof window === 'undefined') return;

    const performScroll = () => {
      if (window.getComputedStyle(barEl).position !== 'sticky') return;
      const stickyBottom = barEl.getBoundingClientRect().bottom;
      const targetRect = targetEl.getBoundingClientRect();
      // Only scroll up to the start of the feed when scrolled down past it,
      // keeping Header, CategoryTabsBar, categories bar, and filters bar sticky on desktop.
      if (targetRect.top < stickyBottom - 1) {
        const desiredTop = Math.max(0, window.scrollY + targetRect.top - stickyBottom);
        try {
          window.scrollTo({ top: desiredTop, behavior: 'instant' });
        } catch {
          window.scrollTo(0, desiredTop);
        }
      }
    };

    const active = document.activeElement as HTMLElement | null;
    if (active && active.tagName === 'BUTTON') {
      active.blur();
    }

    performScroll();
    requestAnimationFrame(() => {
      performScroll();
    });
  };

  return (
    <div
      ref={barRef}
      className="relative lg:sticky lg:top-[104px] z-[15] h-[45px] bg-white border-b border-outline-variant/80 px-3 sm:px-4 flex items-center"
    >
      <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar w-full">
        <button
          type="button"
          onClick={() => {
            onSelectCategory('all');
            onResetSubfilters?.();
            scrollFeedBelowStickyBar();
          }}
          className={`px-3 py-1.5 rounded-xl font-label-md text-xs whitespace-nowrap transition-all shadow-2xs flex items-center cursor-pointer shrink-0 ${
            selectedCategory === 'all' ? activeClass : inactiveClass
          }`}
        >
          <span>{allLabel}</span>
        </button>

        {categories.map((cat) => {
          const isSelected = selectedCategory === cat.id;
          return (
            <button
              key={cat.id}
              type="button"
              onClick={() => {
                onSelectCategory(cat.id);
                onResetSubfilters?.();
                scrollFeedBelowStickyBar();
              }}
              className={`px-3 py-1.5 rounded-xl font-label-md text-xs whitespace-nowrap transition-all shadow-2xs flex items-center cursor-pointer shrink-0 ${
                isSelected ? activeClass : inactiveClass
              }`}
            >
              <span>{cat.name}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export interface SingleSectionCategoriesStickyBarProps {
  section: StickyCategorySection;
  allLabel: string;
  activeCategoryName?: string;
  onSelectCategory: (categoryId: string) => void;
}

/**
 * Self-contained sticky categories strip for single post detail pages.
 */
export function SingleSectionCategoriesStickyBar({
  section,
  allLabel,
  activeCategoryName,
  onSelectCategory,
}: SingleSectionCategoriesStickyBarProps) {
  const { categories } = useCategories(section);

  const resolvedSelectedCategory = useMemo(() => {
    if (!activeCategoryName) return 'all';
    const targetLower = activeCategoryName.toLowerCase().trim();
    const matched = categories.find((cat) => {
      const cLower = cat.name.toLowerCase().trim();
      return (
        cat.id.toLowerCase() === targetLower ||
        cLower === targetLower ||
        targetLower.includes(cLower) ||
        cLower.includes(targetLower)
      );
    });
    return matched ? matched.id : 'all';
  }, [activeCategoryName, categories]);

  if (categories.length === 0) return null;

  return (
    <SectionCategoriesStickyBar
      section={section}
      allLabel={allLabel}
      categories={categories}
      selectedCategory={resolvedSelectedCategory}
      onSelectCategory={onSelectCategory}
    />
  );
}
