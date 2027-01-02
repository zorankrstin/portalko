import { SlidersHorizontal, ChevronDown, RotateCcw } from 'lucide-react';

export type FilterAccent = 'primary' | 'secondary' | 'tertiary';

const ACCENT_CLASSES: Record<
  FilterAccent,
  {
    openButton: string;
    icon: string;
    badge: string;
    doneButton: string;
  }
> = {
  primary: {
    openButton: 'bg-primary/10 text-primary border-primary/40 font-bold',
    icon: 'text-primary',
    badge: 'bg-primary text-on-primary',
    doneButton: 'bg-primary text-on-primary hover:bg-primary-container',
  },
  secondary: {
    openButton: 'bg-secondary/15 text-secondary border-secondary/40 font-bold',
    icon: 'text-secondary',
    badge: 'bg-secondary text-on-secondary',
    doneButton: 'bg-secondary text-on-secondary hover:opacity-95',
  },
  tertiary: {
    openButton: 'bg-tertiary-container/15 text-tertiary-container border-tertiary-container/40 font-bold',
    icon: 'text-tertiary-container',
    badge: 'bg-tertiary-container text-on-tertiary-container',
    doneButton: 'bg-tertiary-container text-on-tertiary-container hover:opacity-95',
  },
};

export interface MobileFilterBarToggleProps {
  isOpen: boolean;
  onToggle: () => void;
  activeCount: number;
  hasActiveFilters: boolean;
  onResetFilters: () => void;
  accent?: FilterAccent;
  totalResultsCount?: number;
  resultsLabel?: string;
}

/**
 * Compact mobile & tablet (<1024px) bar that collapses the multi-dropdown filter panel
 * into a single slim row so filters never monopolize the viewport.
 */
export function MobileFilterBarToggle({
  isOpen,
  onToggle,
  activeCount,
  hasActiveFilters,
  onResetFilters,
  accent = 'primary',
  totalResultsCount,
  resultsLabel,
}: MobileFilterBarToggleProps) {
  const styles = ACCENT_CLASSES[accent];

  return (
    <div className="lg:hidden flex items-center justify-between gap-2">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border text-xs transition-colors cursor-pointer shrink-0 ${
          isOpen || activeCount > 0
            ? styles.openButton
            : 'bg-surface-container-low text-on-surface border-surface-container hover:bg-surface-container font-semibold'
        }`}
      >
        <SlidersHorizontal className={`w-3.5 h-3.5 shrink-0 ${styles.icon}`} aria-hidden="true" />
        <span>{isOpen ? 'Skrij filtre' : 'Filtri'}</span>
        {activeCount > 0 && (
          <span
            className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full text-[10px] font-bold leading-none ${styles.badge}`}
          >
            {activeCount}
          </span>
        )}
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 opacity-80 transition-transform ${isOpen ? 'rotate-180' : ''}`}
          aria-hidden="true"
        />
      </button>

      <div className="flex items-center gap-2 min-w-0">
        {typeof totalResultsCount === 'number' && !hasActiveFilters && (
          <span className="text-[11px] font-medium text-outline truncate">
            {totalResultsCount} {resultsLabel || 'zadetkov'}
          </span>
        )}
        {hasActiveFilters && (
          <button
            type="button"
            onClick={onResetFilters}
            className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold text-error hover:bg-error/10 transition-colors cursor-pointer shrink-0"
          >
            <RotateCcw className="w-3 h-3" aria-hidden="true" />
            <span>Ponastavi</span>
          </button>
        )}
      </div>
    </div>
  );
}

export function MobileFilterDoneButton({
  onClose,
  accent = 'primary',
  totalResultsCount,
}: {
  onClose: () => void;
  accent?: FilterAccent;
  totalResultsCount?: number;
}) {
  const styles = ACCENT_CLASSES[accent];
  return (
    <button
      type="button"
      onClick={onClose}
      className={`lg:hidden w-full py-2 px-4 rounded-xl text-xs font-bold transition-opacity cursor-pointer mt-1 ${styles.doneButton}`}
    >
      {typeof totalResultsCount === 'number'
        ? `Pokaži rezultate (${totalResultsCount})`
        : 'Zapri filtre'}
    </button>
  );
}
