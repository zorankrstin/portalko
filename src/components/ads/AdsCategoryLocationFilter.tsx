import React, { useMemo, useRef, useState } from 'react';
import { 
  MapPin, Tag, Layers, RotateCcw, SlidersHorizontal, 
  X, ChevronDown, Sparkles, Car, Building2, Smartphone, Bike, Wrench
} from 'lucide-react';
import { 
  SLOVENIA_REGIONS, 
  POPULAR_SLOVENIA_TOWNS, 
  CategoryItem, 
  SubCategory, 
  getTertiaryCategories
} from '../../services/categoryService';
import { useCategories } from '../../hooks/useCategories';
import { parseSearchQuery } from '../../utils/searchUtils';
import { MobileFilterBarToggle, MobileFilterDoneButton } from '../common/MobileFilterBarToggle';

export interface AdsCategoriesStickyBarProps {
  categories: CategoryItem[];
  categoryCounts?: Record<string, number>;
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  onResetSubfilters?: () => void;
  totalResultsCount?: number;
  scrollTargetRef?: React.RefObject<HTMLElement | null>;
  bottomStickyRef?: React.RefObject<HTMLElement | null>;
}

/**
 * Sticky horizontal categories strip rendered directly below CategoryTabsBar
 * in both Mali oglasi feed and single Mali oglasi posts.
 */
export function AdsCategoriesStickyBar({
  categories,
  categoryCounts,
  selectedCategory,
  onSelectCategory,
  onResetSubfilters,
  totalResultsCount,
  scrollTargetRef,
  bottomStickyRef,
}: AdsCategoriesStickyBarProps) {
  const barRef = useRef<HTMLDivElement>(null);

  const scrollFeedBelowStickyBar = () => {
    const targetEl = scrollTargetRef?.current;
    const barEl = bottomStickyRef?.current ?? barRef.current;
    if (!targetEl || !barEl || typeof window === 'undefined') return;

    const performScroll = () => {
      if (window.getComputedStyle(barEl).position !== 'sticky') return;
      const stickyBottom = barEl.getBoundingClientRect().bottom;
      const targetRect = targetEl.getBoundingClientRect();
      // Only scroll up to the start of the feed when scrolled down past it,
      // keeping the Header, CategoryTabsBar, categories bar, and filters bar sticky on desktop.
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
          className={`px-3 py-1.5 rounded-xl font-label-md text-xs whitespace-nowrap transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer shrink-0 ${
            selectedCategory === 'all'
              ? 'bg-primary text-on-primary font-bold shadow-xs ring-1 ring-primary/30'
              : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface border border-surface-container'
          }`}
        >
          <span>Vsi oglasi</span>
        </button>

        {categories.map(cat => {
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
              className={`px-3 py-1.5 rounded-xl font-label-md text-xs whitespace-nowrap transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer shrink-0 ${
                isSelected
                  ? 'bg-primary text-on-primary font-bold shadow-xs ring-1 ring-primary/30'
                  : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface border border-surface-container'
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

export interface SingleAdCategoriesStickyBarProps {
  activeCategoryName?: string;
  onSelectCategory: (categoryId: string) => void;
}

/**
 * Self-contained sticky Mali oglasi categories bar for single ad detail pages.
 */
export function SingleAdCategoriesStickyBar({
  activeCategoryName,
  onSelectCategory,
}: SingleAdCategoriesStickyBarProps) {
  const { categories } = useCategories('ads');

  const resolvedSelectedCategory = useMemo(() => {
    if (!activeCategoryName) return 'all';
    const targetLower = activeCategoryName.toLowerCase().trim();
    const matched = categories.find(cat => {
      const cLower = cat.name.toLowerCase().trim();
      return cat.id.toLowerCase() === targetLower || cLower === targetLower || targetLower.includes(cLower) || cLower.includes(targetLower);
    });
    return matched ? matched.id : 'all';
  }, [activeCategoryName, categories]);

  if (categories.length === 0) return null;

  return (
    <AdsCategoriesStickyBar
      categories={categories}
      selectedCategory={resolvedSelectedCategory}
      onSelectCategory={onSelectCategory}
    />
  );
}

export interface AdsCategoryLocationFilterProps {
  categories: CategoryItem[];
  categoryCounts: Record<string, number>;
  selectedCategory: string;
  onSelectCategory: (categoryId: string) => void;
  selectedSubcategory: string;
  onSelectSubcategory: (subcategoryId: string) => void;
  selectedTertiaryCategory: string;
  onSelectTertiaryCategory: (tertiary: string) => void;
  selectedRegion: string;
  onSelectRegion: (region: string) => void;
  sortOption: string;
  onSelectSortOption: (sort: string) => void;
  totalResultsCount: number;
  onResetFilters: () => void;
  searchQuery?: string;
  hideCategoriesBar?: boolean;
  sticky?: boolean;
  containerRef?: React.RefObject<HTMLDivElement | null>;
}

export function AdsCategoryLocationFilter({
  categories,
  categoryCounts,
  selectedCategory,
  onSelectCategory,
  selectedSubcategory,
  onSelectSubcategory,
  selectedTertiaryCategory,
  onSelectTertiaryCategory,
  selectedRegion,
  onSelectRegion,
  sortOption,
  onSelectSortOption,
  totalResultsCount,
  onResetFilters,
  searchQuery = '',
  hideCategoriesBar = false,
  sticky = false,
  containerRef,
}: AdsCategoryLocationFilterProps) {
  // Deduplicated list of Slovenian towns for the location dropdown
  const popularTownsList = useMemo(() => {
    const set = new Set<string>();
    POPULAR_SLOVENIA_TOWNS.forEach(t => set.add(t.trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'sl'));
  }, []);

  // Find currently active category object
  const activeCategoryObj = useMemo(() => {
    if (selectedCategory === 'all') return null;
    return categories.find(c => c.id === selectedCategory) || null;
  }, [categories, selectedCategory]);

  // Subcategories of active category (or all available when 'all' is selected)
  const availableSubcategories = useMemo(() => {
    if (activeCategoryObj) {
      return activeCategoryObj.subcategories || [];
    }
    const allSubs: SubCategory[] = [];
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

  // Tertiary categories (Znamka / Tip / Model / Pod-raven)
  const availableTertiaryList = useMemo(() => {
    return getTertiaryCategories(selectedCategory, selectedSubcategory, categories, 'ads');
  }, [selectedCategory, selectedSubcategory, categories]);

  // Contextual labels & icon for 3rd level filter
  const tertiaryConfig = useMemo(() => {
    const catName = (activeCategoryObj?.name || '').toLowerCase();
    const catId = selectedCategory.toLowerCase();
    const subId = selectedSubcategory.toLowerCase();

    if (catId.includes('avto') || catName.includes('avto') || subId.includes('vozil') || subId.includes('kolesa')) {
      return {
        label: 'Vse znamke (npr. Fiat, VW, BMW...)',
        placeholder: 'Znamka vozila',
        icon: Car,
      };
    }
    if (catId.includes('nepremicnin') || catName.includes('nepremičnin') || subId.includes('stanovan') || subId.includes('his')) {
      return {
        label: 'Vsi tipi (npr. Garsonjera, 2-sobno...)',
        placeholder: 'Tip nepremičnine',
        icon: Building2,
      };
    }
    if (catId.includes('tehnik') || catName.includes('tehnik') || subId.includes('telefon') || subId.includes('racunal')) {
      return {
        label: 'Vse znamke (npr. Apple, Samsung...)',
        placeholder: 'Znamka / proizvajalec',
        icon: Smartphone,
      };
    }
    if (catId.includes('sport') || catName.includes('šport') || subId.includes('koles')) {
      return {
        label: 'Vse znamke / tipi (npr. Trek, Elan...)',
        placeholder: 'Znamka / oprema',
        icon: Bike,
      };
    }
    if (catId.includes('dom') || catName.includes('dom') || subId.includes('orodj')) {
      return {
        label: 'Vse znamke / tipi (npr. Makita, Bosch...)',
        placeholder: 'Znamka / tip',
        icon: Wrench,
      };
    }

    return {
      label: 'Vse znamke / tipi (npr. Fiat, Apple...)',
      placeholder: 'Znamka / Tip',
      icon: Tag,
    };
  }, [activeCategoryObj, selectedCategory, selectedSubcategory]);

  // Clean search query text for display in AKTIVNO line
  const activeSearchText = useMemo(() => {
    if (!searchQuery) return '';
    return parseSearchQuery(searchQuery).text.trim();
  }, [searchQuery]);

  // Check if any filter is active
  const [isMobileFiltersOpen, setIsMobileFiltersOpen] = useState(false);

  const activeFiltersCount = [
    selectedCategory !== 'all',
    selectedSubcategory !== 'all',
    selectedTertiaryCategory !== 'all',
    selectedRegion !== 'all',
    sortOption !== 'newest',
    Boolean(activeSearchText),
  ].filter(Boolean).length;

  const hasActiveFilters = activeFiltersCount > 0;

  // Get active location display name
  const activeLocationName = useMemo(() => {
    if (selectedRegion === 'all') return 'Vsa Slovenija';
    if (selectedRegion.startsWith('city-')) {
      return selectedRegion.replace('city-', '');
    }
    const reg = SLOVENIA_REGIONS.find(r => r.id === selectedRegion);
    return reg ? `${reg.name} regija` : selectedRegion;
  }, [selectedRegion]);

  const TertiaryIcon = tertiaryConfig.icon;

  return (
    <div
      ref={containerRef}
      className={`${
        sticky
          ? 'relative lg:sticky lg:top-[149px] z-[14] bg-white border-b border-outline-variant/80 px-3 sm:px-4 py-2'
          : 'bg-surface-container-lowest border-b border-outline-variant/60 px-3 sm:px-4 py-3'
      } flex flex-col gap-2`}
    >
      {/* 1. Main Categories as Prominent Badges (when not rendered separately as sticky bar) */}
      {!hideCategoriesBar && (
      <div className="flex flex-col gap-2">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs font-bold text-outline uppercase tracking-wider">
            <Tag className="w-3.5 h-3.5 text-primary" />
            <span>Kategorije</span>
          </div>
          <span className="text-xs text-outline font-medium">
            Zadetkov: <strong className="text-primary font-bold">{totalResultsCount}</strong>
          </span>
        </div>

        {/* Categories Badges Row */}
        <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={() => {
              onSelectCategory('all');
              onSelectSubcategory('all');
              onSelectTertiaryCategory('all');
            }}
            className={`px-3 py-1.5 rounded-xl font-label-md text-xs whitespace-nowrap transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-primary text-on-primary font-bold shadow-xs scale-102 ring-2 ring-primary/30'
                : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface border border-surface-container'
            }`}
          >
            <span>Vsi oglasi</span>
          </button>

          {categories.map(cat => {
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => {
                  onSelectCategory(cat.id);
                  onSelectSubcategory('all');
                  onSelectTertiaryCategory('all');
                }}
                className={`px-3 py-1.5 rounded-xl font-label-md text-xs whitespace-nowrap transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer ${
                  isSelected
                    ? 'bg-primary text-on-primary font-bold shadow-xs scale-102 ring-2 ring-primary/30'
                    : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant hover:text-on-surface border border-surface-container'
                }`}
              >
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* 2. Secondary & Tertiary Filters as Compact True Dropdowns Grid */}
      <div className={hideCategoriesBar ? 'flex flex-col gap-2' : 'pt-2 border-t border-surface-container-low flex flex-col gap-2'}>
        <MobileFilterBarToggle
          isOpen={isMobileFiltersOpen}
          onToggle={() => setIsMobileFiltersOpen((prev) => !prev)}
          activeCount={activeFiltersCount}
          hasActiveFilters={hasActiveFilters}
          onResetFilters={onResetFilters}
          accent="primary"
          totalResultsCount={totalResultsCount}
          resultsLabel="oglasov"
        />
        <div className={`${isMobileFiltersOpen ? 'grid' : 'hidden lg:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2`}>
          
          {/* Dropdown 1: Podkategorija */}
          <div className="relative flex items-center bg-surface-container-low/90 rounded-xl border border-surface-container focus-within:border-primary focus-within:bg-surface-container-lowest transition-all">
            <Layers className="w-3.5 h-3.5 text-primary ml-2.5 shrink-0 pointer-events-none" />
            <select
              value={selectedSubcategory}
              onChange={(e) => {
                onSelectSubcategory(e.target.value);
                onSelectTertiaryCategory('all');
              }}
              className="w-full appearance-none bg-transparent pl-2 pr-7 py-2 font-body-sm text-xs text-on-surface focus:outline-none cursor-pointer truncate font-medium"
              aria-label="Filtriraj oglase po podkategoriji"
              title="Izberi podkategorijo"
            >
              <option value="all">
                {activeCategoryObj ? `Vse podkategorije (${activeCategoryObj.name})` : 'Vse podkategorije'}
              </option>
              {availableSubcategories.map(sub => (
                <option key={sub.id} value={sub.id}>
                  {sub.name}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-outline absolute right-2.5 pointer-events-none" />
          </div>

          {/* Dropdown 2: Znamka / Tip / Pod-raven (e.g. Fiat for cars) */}
          <div className="relative flex items-center bg-surface-container-low/90 rounded-xl border border-surface-container focus-within:border-primary focus-within:bg-surface-container-lowest transition-all">
            <TertiaryIcon className="w-3.5 h-3.5 text-primary ml-2.5 shrink-0 pointer-events-none" />
            <select
              value={selectedTertiaryCategory}
              onChange={(e) => onSelectTertiaryCategory(e.target.value)}
              className="w-full appearance-none bg-transparent pl-2 pr-7 py-2 font-body-sm text-xs text-on-surface focus:outline-none cursor-pointer truncate font-medium"
              aria-label={tertiaryConfig.placeholder}
              title={tertiaryConfig.placeholder}
            >
              <option value="all">{tertiaryConfig.label}</option>
              {availableTertiaryList.map(item => (
                <option key={item} value={item}>
                  {item}
                </option>
              ))}
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-outline absolute right-2.5 pointer-events-none" />
          </div>

          {/* Dropdown 3: Lokacija & Regija */}
          <div className="relative flex items-center bg-surface-container-low/90 rounded-xl border border-surface-container focus-within:border-primary focus-within:bg-surface-container-lowest transition-all">
            <MapPin className="w-3.5 h-3.5 text-primary ml-2.5 shrink-0 pointer-events-none" />
            <select
              value={selectedRegion}
              onChange={(e) => onSelectRegion(e.target.value)}
              className="w-full appearance-none bg-transparent pl-2 pr-7 py-2 font-body-sm text-xs text-on-surface focus:outline-none cursor-pointer truncate font-medium"
              aria-label="Filtriraj oglase po regiji ali kraju"
              title="Izberi regijo ali kraj"
            >
              <option value="all">📍 Vsa Slovenija (Vse regije in kraji)</option>
              <optgroup label="Slovenske statistične regije">
                {SLOVENIA_REGIONS.map(reg => (
                  <option key={reg.id} value={reg.id}>
                    {reg.name} regija ({reg.shortName})
                  </option>
                ))}
              </optgroup>
              <optgroup label="Mesta in kraji">
                {popularTownsList.map(town => (
                  <option key={`city-${town}`} value={`city-${town}`}>
                    {town}
                  </option>
                ))}
              </optgroup>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-outline absolute right-2.5 pointer-events-none" />
          </div>

          {/* Dropdown 4: Razvrščanje */}
          <div className="relative flex items-center bg-surface-container-low/90 rounded-xl border border-surface-container focus-within:border-primary focus-within:bg-surface-container-lowest transition-all">
            <SlidersHorizontal className="w-3.5 h-3.5 text-primary ml-2.5 shrink-0 pointer-events-none" />
            <select
              value={sortOption}
              onChange={(e) => onSelectSortOption(e.target.value)}
              className="w-full appearance-none bg-transparent pl-2 pr-7 py-2 font-body-sm text-xs text-on-surface focus:outline-none cursor-pointer truncate font-medium"
              aria-label="Razvrščanje oglasov"
              title="Razvrščanje oglasov"
            >
              <option value="newest">Najnovejši oglasi</option>
              <option value="price-asc">Cena: najnižja najprej</option>
              <option value="price-desc">Cena: najvišja najprej</option>
            </select>
            <ChevronDown className="w-3.5 h-3.5 text-outline absolute right-2.5 pointer-events-none" />
          </div>
        </div>

        {isMobileFiltersOpen && (
          <MobileFilterDoneButton
            onClose={() => setIsMobileFiltersOpen(false)}
            accent="primary"
            totalResultsCount={totalResultsCount}
          />
        )}

        {/* Active Filters Inline Summary */}
        {hasActiveFilters && (
          <div className="flex flex-nowrap overflow-x-auto no-scrollbar lg:flex-wrap items-center gap-1.5 pt-2 mt-0.5 lg:mt-2 border-t border-surface-container-low text-xs animate-in fade-in duration-150">
            <span className="text-[11px] font-bold text-outline uppercase tracking-wider shrink-0">Aktivno:</span>

            {activeSearchText && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-container-high text-on-surface text-[11px] font-semibold">
                <span>Iskanje: &ldquo;{activeSearchText}&rdquo;</span>
              </span>
            )}
            
            {selectedCategory !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-primary/10 text-primary text-[11px] font-semibold">
                <span>{activeCategoryObj?.name || selectedCategory}</span>
                <button 
                  type="button" 
                  onClick={() => { 
                    onSelectCategory('all'); 
                    onSelectSubcategory('all'); 
                    onSelectTertiaryCategory('all');
                  }} 
                  className="hover:text-error cursor-pointer"
                  aria-label="Odstrani filter kategorije"
                  title="Odstrani filter kategorije"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}

            {selectedSubcategory !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-primary/10 text-primary text-[11px] font-semibold">
                <span>{availableSubcategories.find(s => s.id === selectedSubcategory)?.name || selectedSubcategory}</span>
                <button 
                  type="button" 
                  onClick={() => {
                    onSelectSubcategory('all');
                    onSelectTertiaryCategory('all');
                  }} 
                  className="hover:text-error cursor-pointer"
                  aria-label="Odstrani filter podkategorije"
                  title="Odstrani filter podkategorije"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}

            {selectedTertiaryCategory !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-primary text-on-primary font-bold text-[11px] shadow-2xs">
                <span>{selectedTertiaryCategory}</span>
                <button 
                  type="button" 
                  onClick={() => onSelectTertiaryCategory('all')} 
                  className="hover:text-amber-200 cursor-pointer"
                  aria-label="Odstrani filter znamke ali tipa"
                  title="Odstrani filter znamke / tipa"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}

            {selectedRegion !== 'all' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-secondary/15 text-secondary text-[11px] font-semibold">
                <span>{activeLocationName}</span>
                <button 
                  type="button" 
                  onClick={() => onSelectRegion('all')} 
                  className="hover:text-error cursor-pointer"
                  aria-label="Odstrani filter lokacije"
                  title="Odstrani filter lokacije"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}

            {sortOption !== 'newest' && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-container-high text-on-surface text-[11px] font-semibold">
                <span>{sortOption === 'price-asc' ? 'Cena: naraščajoče' : 'Cena: padajoče'}</span>
                <button 
                  type="button" 
                  onClick={() => onSelectSortOption('newest')} 
                  className="hover:text-error cursor-pointer"
                  aria-label="Ponastavi razvrščanje"
                  title="Ponastavi razvrščanje"
                >
                  <X className="w-3 h-3" aria-hidden="true" />
                </button>
              </span>
            )}

            <button
              type="button"
              onClick={onResetFilters}
              className="ml-auto inline-flex items-center gap-1 text-[11px] font-bold text-error hover:underline cursor-pointer px-1 py-0.5"
            >
              <RotateCcw className="w-3 h-3" />
              <span>Ponastavi vse</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
