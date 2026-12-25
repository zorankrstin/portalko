import { PromotionConfig, PromotionTargetSection, PromotionBadgeType } from '../types';

export interface PromotionPricingPlan {
  id: string;
  name: string;
  days: number;
  priceEur: number;
  description: string;
  popular?: boolean;
}

export const PROMOTION_PRICING_PLANS: PromotionPricingPlan[] = [
  {
    id: 'plan-3-days',
    name: 'Vikend izpostavitev (3 dni)',
    days: 3,
    priceEur: 4.99,
    description: 'Hitra promocija za vikend kupce ali kratke dogodke.',
  },
  {
    id: 'plan-7-days',
    name: 'Tedenska izpostavitev (7 dni)',
    days: 7,
    priceEur: 9.99,
    description: 'Najbolj priljubljen paket za maksimalen doseg med delovnim tednom.',
    popular: true,
  },
  {
    id: 'plan-14-days',
    name: 'Dvotitedenska izpostavitev (14 dni)',
    days: 14,
    priceEur: 16.99,
    description: 'Daljša prisotnost na vrhu za večje akcije, sezonsko prodajo in festivale.',
  },
  {
    id: 'plan-30-days',
    name: 'Mesečni paket (30 dni)',
    days: 30,
    priceEur: 29.99,
    description: 'Vrhunska dolgoročna izpostavitev podjetij, trgovin in rednih ugodnosti.',
  },
];

export const PROMOTION_FEED_OPTIONS: Array<{
  key: 'home' | 'ads' | 'events' | 'deals';
  label: string;
  shortLabel: string;
  description: string;
}> = [
  {
    key: 'home',
    label: 'Naslovnica',
    shortLabel: 'Naslovnica',
    description: 'Na vrhu začetne strani (glavni feed)',
  },
  {
    key: 'ads',
    label: 'Mali oglasi',
    shortLabel: 'Mali oglasi',
    description: 'Na vrhu seznama malih oglasov',
  },
  {
    key: 'events',
    label: 'Dogodki',
    shortLabel: 'Dogodki',
    description: 'Na vrhu seznama dogodkov',
  },
  {
    key: 'deals',
    label: 'Akcije',
    shortLabel: 'Akcije',
    description: 'Na vrhu seznama akcij in ugodnosti',
  },
];

export function normalizePromotionSection(section?: string): PromotionTargetSection | 'home' | 'ads' | 'events' | 'deals' | 'blog' | 'all' {
  if (!section) return 'home';
  const s = section.toLowerCase();
  if (s === 'all') return 'all';
  if (s === 'home' || s === 'naslovnica') return 'home';
  if (s === 'ads' || s === 'mali-oglasi' || s === 'oglasi') return 'ads';
  if (s === 'events' || s === 'dogodki') return 'events';
  if (s === 'deals' || s === 'ugodnosti' || s === 'akcije') return 'deals';
  if (s === 'blog' || s === 'novice') return 'blog';
  return s as PromotionTargetSection;
}

/**
 * Returns the canonical list of feed keys targeted by a promotion config.
 * Handles both the new `targetSections` array and legacy single `targetSection`.
 */
export function getPromotionTargetSections(promo?: PromotionConfig): Array<'home' | 'ads' | 'events' | 'deals' | 'blog'> {
  if (!promo) return [];
  if (Array.isArray(promo.targetSections) && promo.targetSections.length > 0) {
    const out: Array<'home' | 'ads' | 'events' | 'deals' | 'blog'> = [];
    for (const raw of promo.targetSections) {
      const norm = normalizePromotionSection(raw);
      if (norm === 'all') {
        for (const f of ['home', 'ads', 'events', 'deals'] as const) {
          if (!out.includes(f)) out.push(f);
        }
      } else if (norm === 'home' || norm === 'ads' || norm === 'events' || norm === 'deals' || norm === 'blog') {
        if (!out.includes(norm)) out.push(norm);
      }
    }
    return out;
  }

  const single = normalizePromotionSection(promo.targetSection);
  if (single === 'all') {
    return ['home', 'ads', 'events', 'deals'];
  }
  if (single === 'home' || single === 'ads' || single === 'events' || single === 'deals' || single === 'blog') {
    return [single];
  }
  return [];
}

export function getPromotionFeedLabel(section: string): string {
  const norm = normalizePromotionSection(section);
  switch (norm) {
    case 'home': return 'Naslovnica';
    case 'ads': return 'Mali oglasi';
    case 'events': return 'Dogodki';
    case 'deals': return 'Akcije';
    case 'blog': return 'Blog';
    case 'all': return 'Vsi feedi';
    default: return section;
  }
}

export function formatPromotionFeedsLabel(promo?: PromotionConfig): string {
  const sections = getPromotionTargetSections(promo);
  if (sections.length === 0) return '—';
  const mainFour: Array<'home' | 'ads' | 'events' | 'deals'> = ['home', 'ads', 'events', 'deals'];
  if (mainFour.every(f => sections.includes(f))) {
    return 'Vsi feedi';
  }
  return sections.map(getPromotionFeedLabel).join(', ');
}

/**
 * Checks whether a promotion config is currently active (not disabled and not expired).
 */
export function isPromotionCurrentlyActive(promo?: PromotionConfig, fallbackIsPromoted?: boolean, fallbackUntil?: string): boolean {
  if (promo) {
    if (!promo.isPromoted) return false;
    if (promo.promotedUntil) {
      const expiryTime = new Date(promo.promotedUntil).getTime();
      if (!isNaN(expiryTime) && Date.now() > expiryTime) {
        return false;
      }
    }
    return true;
  }
  if (!fallbackIsPromoted) return false;
  if (fallbackUntil) {
    const expiryTime = new Date(fallbackUntil).getTime();
    if (!isNaN(expiryTime) && Date.now() > expiryTime) {
      return false;
    }
  }
  return true;
}

/**
 * Checks if an item is currently actively promoted for a given section/category view.
 */
export function isItemActivelyPromoted(
  promo: PromotionConfig | undefined,
  currentSection: PromotionTargetSection,
  currentCategoryId?: string,
  currentSubcategoryId?: string
): boolean {
  if (!promo || !promo.isPromoted) return false;

  // Check expiry date
  if (promo.promotedUntil) {
    const expiryTime = new Date(promo.promotedUntil).getTime();
    if (!isNaN(expiryTime) && Date.now() > expiryTime) {
      return false; // Expired
    }
  }

  const normCurrent = normalizePromotionSection(currentSection);
  const targets = getPromotionTargetSections(promo);
  const rawTarget = normalizePromotionSection(promo.targetSection);

  // If checking 'all' (admin summary), match if active in any feed
  if (normCurrent === 'all') {
    return targets.length > 0 || rawTarget === 'all';
  }

  // Legacy 'all' matches home, ads, events, deals, and blog
  const sectionMatched =
    rawTarget === 'all' && (!Array.isArray(promo.targetSections) || promo.targetSections.length === 0)
      ? true
      : targets.includes(normCurrent as 'home' | 'ads' | 'events' | 'deals' | 'blog');

  if (!sectionMatched) {
    return false;
  }

  // Skip category/subcategory scoping when targeting multiple feeds or the front page
  const isSingleSectionScoped = targets.length === 1 && normCurrent !== 'home';
  if (isSingleSectionScoped) {
    if (promo.targetCategory && promo.targetCategory !== 'all') {
      if (currentCategoryId && currentCategoryId !== 'all' && currentCategoryId !== promo.targetCategory) {
        return false;
      }
    }

    if (promo.targetSubcategory && promo.targetSubcategory !== 'all') {
      if (currentSubcategoryId && currentSubcategoryId !== 'all' && currentSubcategoryId !== promo.targetSubcategory) {
        return false;
      }
    }
  }

  return true;
}

/**
 * Convenience helper accepting any post/ad/event/deal object.
 */
export function isItemPromotedInSection(
  item: { isPromoted?: boolean; promotion?: PromotionConfig; promotedUntil?: string } | undefined | null,
  currentSection: PromotionTargetSection,
  currentCategoryId?: string,
  currentSubcategoryId?: string
): boolean {
  if (!item) return false;
  if (item.promotion) {
    return isItemActivelyPromoted(item.promotion, currentSection, currentCategoryId, currentSubcategoryId);
  }
  return false;
}

/**
 * Comparator that sorts promoted items newest-promotion-first.
 */
export function comparePromotedItems(
  a: { promotion?: PromotionConfig; createdAt?: string; timestamp?: string },
  b: { promotion?: PromotionConfig; createdAt?: string; timestamp?: string }
): number {
  const aTime = new Date(a.promotion?.promotedAt || a.createdAt || a.timestamp || 0).getTime() || 0;
  const bTime = new Date(b.promotion?.promotedAt || b.createdAt || b.timestamp || 0).getTime() || 0;
  return bTime - aTime;
}

/**
 * Calculates remaining days/hours for a promotion
 */
export function getPromotionTimeRemaining(promotedUntil?: string): {
  isExpired: boolean;
  text: string;
  daysRemaining: number;
} {
  if (!promotedUntil) {
    return { isExpired: false, text: 'Trajno aktivno', daysRemaining: 999 };
  }

  const expiry = new Date(promotedUntil).getTime();
  const now = Date.now();
  const diff = expiry - now;

  if (diff <= 0) {
    return { isExpired: true, text: 'Poteklo', daysRemaining: 0 };
  }

  const hours = Math.floor(diff / (1000 * 60 * 60));
  const days = Math.floor(hours / 24);

  if (days > 1) {
    return { isExpired: false, text: `Še ${days} dni`, daysRemaining: days };
  } else if (days === 1) {
    return { isExpired: false, text: 'Še 1 dan', daysRemaining: 1 };
  } else if (hours > 0) {
    return { isExpired: false, text: `Še ${hours} ur`, daysRemaining: 0 };
  } else {
    const mins = Math.max(1, Math.floor(diff / (1000 * 60)));
    return { isExpired: false, text: `Še ${mins} min`, daysRemaining: 0 };
  }
}
