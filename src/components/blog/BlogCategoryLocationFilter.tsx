import React, { useMemo, useState } from 'react';
import { 
  MapPin, Tag, Layers, RotateCcw, SlidersHorizontal, 
  X, ChevronDown, BookOpen, Sparkles, Mountain, Utensils, 
  Cpu, Home, TrendingUp, HeartPulse, FileText, ArrowUpDown
} from 'lucide-react';
import { 
  SLOVENIA_REGIONS, 
  POPULAR_SLOVENIA_TOWNS, 
  CategoryItem, 
  SubCategory, 
  getTertiaryCategories 
} from '../../services/categoryService';
import { parseSearchQuery } from '../../utils/searchUtils';
import { MobileFilterBarToggle, MobileFilterDoneButton } from '../common/MobileFilterBarToggle';

export interface BlogCategoryLocationFilterProps {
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

export function BlogCategoryLocationFilter({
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
}: BlogCategoryLocationFilterProps) {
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

  // Tertiary categories (Zvrst / Ključna tema / Oznaka / Pod-raven)
  const availableTertiaryList = useMemo(() => {
    return getTertiaryCategories(selectedCategory, selectedSubcategory, categories, 'blog');
  }, [selectedCategory, selectedSubcategory, categories]);

  // Contextual labels & icon for 3rd level filter
  const tertiaryConfig = useMemo(() => {
    const catName = (activeCategoryObj?.name || '').toLowerCase();
    const catId = selectedCategory.toLowerCase();
    const subId = selectedSubcategory.toLowerCase();

    if (catId.includes('turiz') || catName.includes('turiz') || subId.includes('izlet') || subId.includes('biser') || subId.includes('hrib')) {
      return {
        label: 'Vse destinacije & izleti (npr. Bled, Soča, Kranjska Gora...)',
        placeholder: 'Destinacija / Izlet',
        icon: Mountain,
      };
    }
    if (catId.includes('kulinari') || catName.includes('kulinarik') || subId.includes('recept') || subId.includes('jed')) {
      return {
        label: 'Vse jedi & recepti (npr. Potica, Gibanica, Hitra kosila...)',
        placeholder: 'Tip jedi / Recept',
        icon: Utensils,
      };
    }
    if (catId.includes('tehnolog') || catName.includes('tehnolog') || subId.includes('inteligen') || subId.includes('gadget')) {
      return {
        label: 'Vse tehnologije (npr. AI orodja, iPhone, Pametni dom...)',
        placeholder: 'Tehnologija / AI',
        icon: Cpu,
      };
    }
    if (catId.includes('dom') || catName.includes('dom') || subId.includes('prenov') || subId.includes('diy') || subId.includes('vrt')) {
      return {
        label: 'Vse teme za dom (npr. DIY vodiči, Prenova, Visoke grede...)',
        placeholder: 'Tema doma & vrta',
        icon: Home,
      };
    }
    if (catId.includes('financ') || catName.includes('financ') || subId.includes('osebn') || subId.includes('investic')) {
      return {
        label: 'Vse finance (npr. Varčevanje, ETF skladi, Nepremičnine...)',
        placeholder: 'Finančna tema',
        icon: TrendingUp,
      };
    }
    if (catId.includes('zdravj') || catName.includes('zdravj') || subId.includes('slog') || subId.includes('stres')) {
      return {
        label: 'Vse teme zdravja (npr. Vitalnost, Zelišča, Premagovanje stresa...)',
        placeholder: 'Tema počutja',
        icon: HeartPulse,
      };
    }

    return {
      label: 'Vse podteme & ključne oznake',
      placeholder: 'Podtema / Ključna tema',
      icon: SlidersHorizontal,
    };
  }, [activeCategoryObj, selectedCategory, selectedSubcategory]);

  const activeSubcategoryName = useMemo(() => {
    if (selectedSubcategory === 'all') return null;
    const found = availableSubcategories.find(s => s.id === selectedSubcategory || s.name.toLowerCase() === selectedSubcategory.toLowerCase());
    return found ? found.name : selectedSubcategory;
  }, [availableSubcategories, selectedSubcategory]);

  const activeRegionName = useMemo(() => {
    if (selectedRegion === 'all') return null;
    const reg = SLOVENIA_REGIONS.find(r => r.id === selectedRegion);
    if (reg) return reg.name;
    return selectedRegion;
  }, [selectedRegion]);

  const activeSearchText = useMemo(() => {
    if (!searchQuery) return '';
    return parseSearchQuery(searchQuery).text.trim();
  }, [searchQuery]);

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

  return (
    <div
      ref={containerRef}
      className={`${
        sticky
          ? 'relative lg:sticky lg:top-[149px] z-[14] bg-white border-b border-outline-variant/80 px-3 sm:px-4 py-2'
          : 'bg-surface-container-lowest border-b border-outline-variant/60 px-3 sm:px-4 py-3'
      } flex flex-col gap-2`}
    >
      
      {/* 1. LEVEL: MAIN CATEGORY BADGES (when not rendered separately as sticky bar) */}
      {!hideCategoriesBar && (
      <div className="flex flex-col gap-1.5">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          <button
            type="button"
            onClick={() => onSelectCategory('all')}
            className={`px-3 py-1.5 rounded-xl font-label-md text-xs whitespace-nowrap transition-all shadow-2xs flex items-center shrink-0 cursor-pointer ${
              selectedCategory === 'all'
                ? 'bg-primary text-on-primary font-bold shadow-xs ring-1 ring-primary/30'
                : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-surface-container'
            }`}
          >
            <span>Vsi članki</span>
          </button>

          {categories.map(cat => {
            const isSelected = selectedCategory === cat.id;
            return (
              <button
                key={cat.id}
                type="button"
                onClick={() => onSelectCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl font-label-md text-xs whitespace-nowrap transition-all shadow-2xs flex items-center shrink-0 cursor-pointer ${
                  isSelected
                    ? 'bg-primary text-on-primary font-bold shadow-xs ring-1 ring-primary/30'
                    : 'bg-surface-container-low text-on-surface-variant hover:text-on-surface hover:bg-surface-container border border-surface-container'
                }`}
              >
                <span>{cat.name}</span>
              </button>
            );
          })}
        </div>
      </div>
      )}

      {/* 2. LEVEL: COMPACT DROPDOWN FILTERS GRID (Subcategory, 3rd Level, Location, Sort) */}
      <MobileFilterBarToggle
        isOpen={isMobileFiltersOpen}
        onToggle={() => setIsMobileFiltersOpen((prev) => !prev)}
        activeCount={activeFiltersCount}
        hasActiveFilters={hasActiveFilters}
        onResetFilters={onResetFilters}
        accent="primary"
        totalResultsCount={totalResultsCount}
        resultsLabel="člankov"
      />
      <div className={`${isMobileFiltersOpen ? 'grid' : 'hidden lg:grid'} grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2 ${hideCategoriesBar ? '' : 'pt-1 border-t border-surface-container-low/70'}`}>
        
        {/* Dropdown 1: Podkategorija / Podtema */}
        <div className="relative flex-1">
          <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-outline flex items-center gap-1">
            <Tag className="w-3.5 h-3.5 text-primary" />
          </div>
          <select
            value={selectedSubcategory}
            onChange={(e) => onSelectSubcategory(e.target.value)}
            disabled={availableSubcategories.length === 0}
            aria-label="Filtriraj blog po podtemi"
            className={`w-full appearance-none pl-8 pr-7 py-2 rounded-xl text-xs font-semibold transition-all focus:outline-none focus:border-primary border cursor-pointer ${
              selectedSubcategory !== 'all'
                ? 'bg-primary/5 text-primary border-primary/40 font-bold'
                : 'bg-surface-container-low text-on-surface border-surface-container/60 hover:bg-surface-container'
            } disabled:opacity-50`}
          >
            <option value="all">
              {activeCategoryObj ? `Vse podteme (${activeCategoryObj.name})` : 'Vse podteme bloga'}
            </option>
            {availableSubcategories.map(sub => (
              <option key={sub.id} value={sub.id}>
                {sub.name}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-outline absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        {/* Dropdown 2: 3. stopnja – Zvrst / Ključna tema / Oznaka / Destinacija */}
        <div className="relative flex-1">
          <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-outline flex items-center gap-1">
            <tertiaryConfig.icon className="w-3.5 h-3.5 text-primary" />
          </div>
          <select
            value={selectedTertiaryCategory}
            onChange={(e) => onSelectTertiaryCategory(e.target.value)}
            aria-label={tertiaryConfig.label}
            className={`w-full appearance-none pl-8 pr-7 py-2 rounded-xl text-xs font-semibold transition-all focus:outline-none focus:border-primary border cursor-pointer ${
              selectedTertiaryCategory !== 'all'
                ? 'bg-primary/5 text-primary border-primary/40 font-bold'
                : 'bg-surface-container-low text-on-surface border-surface-container/60 hover:bg-surface-container'
            }`}
          >
            <option value="all">{tertiaryConfig.label}</option>
            {availableTertiaryList.map((item, idx) => (
              <option key={idx} value={item}>
                {item}
              </option>
            ))}
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-outline absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        {/* Dropdown 3: Lokacija & Regija */}
        <div className="relative flex-1">
          <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-outline flex items-center gap-1">
            <MapPin className="w-3.5 h-3.5 text-primary" />
          </div>
          <select
            value={selectedRegion}
            onChange={(e) => onSelectRegion(e.target.value)}
            aria-label="Filtriraj blog po regiji ali mestu"
            className={`w-full appearance-none pl-8 pr-7 py-2 rounded-xl text-xs font-semibold transition-all focus:outline-none focus:border-primary border cursor-pointer ${
              selectedRegion !== 'all'
                ? 'bg-primary/5 text-primary border-primary/40 font-bold'
                : 'bg-surface-container-low text-on-surface border-surface-container/60 hover:bg-surface-container'
            }`}
          >
            <option value="all">Vsa Slovenija (Vse regije)</option>
            <optgroup label="Slovenske statistične regije">
              {SLOVENIA_REGIONS.map(reg => (
                <option key={reg.id} value={reg.id}>
                  {reg.shortName || reg.name}
                </option>
              ))}
            </optgroup>
            <optgroup label="Večja slovenska mesta">
              {popularTownsList.map(town => (
                <option key={town} value={town}>
                  {town}
                </option>
              ))}
            </optgroup>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-outline absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>

        {/* Dropdown 4: Razvrščanje */}
        <div className="relative flex-1">
          <div className="absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none text-outline flex items-center gap-1">
            <ArrowUpDown className="w-3.5 h-3.5 text-primary" />
          </div>
          <select
            value={sortOption}
            onChange={(e) => onSelectSortOption(e.target.value)}
            aria-label="Razvrščanje blog člankov"
            className="w-full appearance-none pl-8 pr-7 py-2 rounded-xl text-xs font-semibold bg-surface-container-low text-on-surface border border-surface-container/60 hover:bg-surface-container focus:outline-none focus:border-primary cursor-pointer"
          >
            <option value="newest">Najnovejši članki najprej</option>
            <option value="popular">Najbolj brani & priljubljeni</option>
            <option value="comments">Največ komentarjev</option>
          </select>
          <ChevronDown className="w-3.5 h-3.5 text-outline absolute right-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        </div>
      </div>

      {isMobileFiltersOpen && (
        <MobileFilterDoneButton
          onClose={() => setIsMobileFiltersOpen(false)}
          accent="primary"
          totalResultsCount={totalResultsCount}
        />
      )}

      {/* 3. LEVEL: ACTIVE FILTER SUMMARY BAR */}
      {hasActiveFilters && (
        <div className="flex flex-nowrap overflow-x-auto no-scrollbar lg:flex-wrap items-center gap-1.5 pt-2 border-t border-surface-container-low text-xs animate-in fade-in duration-150">
          <span className="text-[11px] font-bold text-outline uppercase tracking-wider shrink-0">Aktivno:</span>

          {/* Search Query Chip */}
          {activeSearchText && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-container-high text-on-surface text-[11px] font-semibold">
              <span>Iskanje: &ldquo;{activeSearchText}&rdquo;</span>
            </span>
          )}

          {/* Category Chip */}
          {selectedCategory !== 'all' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-primary/10 text-primary text-[11px] font-semibold">
              <span>{activeCategoryObj?.name || selectedCategory}</span>
              <button
                type="button"
                onClick={() => onSelectCategory('all')}
                className="hover:text-error cursor-pointer"
                aria-label="Odstrani filter kategorije"
                title="Odstrani kategorijo"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </span>
          )}

          {/* Subcategory Chip */}
          {selectedSubcategory !== 'all' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-primary/10 text-primary text-[11px] font-semibold">
              <span>{activeSubcategoryName}</span>
              <button
                type="button"
                onClick={() => onSelectSubcategory('all')}
                className="hover:text-error cursor-pointer"
                aria-label="Odstrani filter podkategorije"
                title="Odstrani podkategorijo"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </span>
          )}

          {/* Tertiary / 3rd level Chip */}
          {selectedTertiaryCategory !== 'all' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-primary text-on-primary font-bold text-[11px] shadow-2xs">
              <span>{selectedTertiaryCategory}</span>
              <button
                type="button"
                onClick={() => onSelectTertiaryCategory('all')}
                className="hover:text-amber-200 cursor-pointer"
                aria-label="Odstrani filter 3. nivoja"
                title="Odstrani filter 3. nivoja"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </span>
          )}

          {/* Region Chip */}
          {selectedRegion !== 'all' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-secondary/15 text-secondary text-[11px] font-semibold">
              <span>{activeRegionName}</span>
              <button
                type="button"
                onClick={() => onSelectRegion('all')}
                className="hover:text-error cursor-pointer"
                aria-label="Odstrani filter lokacije"
                title="Odstrani lokacijo"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            </span>
          )}

          {/* Sort Chip */}
          {sortOption !== 'newest' && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-surface-container-high text-on-surface text-[11px] font-semibold">
              <span>{sortOption === 'popular' ? 'Najbolj brani' : sortOption === 'comments' ? 'Največ komentarjev' : sortOption}</span>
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
  );
}
