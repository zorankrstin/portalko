import React, { useState, useEffect } from 'react';
import { 
  X, Sparkles, Megaphone, Calendar, Tag, Layers, CheckCircle2, 
  CreditCard, AlertCircle, Clock, Trash2, ArrowRight, ShieldCheck, Lock, Loader2
} from 'lucide-react';
import { 
  PromotionConfig, 
  PromotionTargetSection, 
  PromotionBadgeType 
} from '../../types';
import { 
  PROMOTION_PRICING_PLANS, 
  PROMOTION_FEED_OPTIONS,
  getPromotionTargetSections,
  formatPromotionFeedsLabel,
  getPromotionTimeRemaining, 
  isPromotionCurrentlyActive,
  PromotionPricingPlan 
} from '../../services/promotionService';
import { PromotionFeedKey } from '../../types';
import { useCategories, CategorySection } from '../../hooks/useCategories';
import { useAuth } from '../../contexts/AuthContext';
import { PromotedBadge } from '../common/PromotedBadge';
import { createPromotionPaymentIntent, verifyPromotionPayment } from '../../services/stripeService';

export interface PromotableItemData {
  id: string;
  title: string;
  type: 'post' | 'ad' | 'event' | 'deal';
  category?: string;
  categoryName?: string;
  subcategory?: string;
  subcategoryName?: string;
  imageUrl?: string;
  authorName?: string;
  authorRole?: string;
  isPromoted?: boolean;
  promotion?: PromotionConfig;
  promotedUntil?: string;
  promotionBadgeType?: PromotionBadgeType;
  targetSection?: PromotionTargetSection;
}

interface PromotionModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: PromotableItemData | null;
  onSavePromotion: (id: string, type: 'post' | 'ad' | 'event' | 'deal', config: PromotionConfig) => Promise<void>;
  onRemovePromotion?: (id: string, type: 'post' | 'ad' | 'event' | 'deal') => Promise<void>;
}

export const PromotionModal: React.FC<PromotionModalProps> = ({
  isOpen,
  onClose,
  item,
  onSavePromotion,
  onRemovePromotion,
}) => {
  const { currentUser } = useAuth();
  const isAdminOrSuper = currentUser?.role === 'superadmin' || currentUser?.role === 'admin';

  const defaultFeedKey: PromotionFeedKey =
    item?.type === 'ad' ? 'ads' :
    item?.type === 'event' ? 'events' :
    item?.type === 'deal' ? 'deals' : 'home';

  const [selectedFeeds, setSelectedFeeds] = useState<PromotionFeedKey[]>([defaultFeedKey]);
  const [selectedPlanId, setSelectedPlanId] = useState<string>('plan-7-days');
  const [customDays, setCustomDays] = useState<number>(7);
  const [useCustomExpiry, setUseCustomExpiry] = useState<boolean>(false);
  const [customExpiryDate, setCustomExpiryDate] = useState<string>('');
  const [badgeType, setBadgeType] = useState<PromotionBadgeType>('PROMO');
  const [targetCategory, setTargetCategory] = useState<string>('all');
  const [targetSubcategory, setTargetSubcategory] = useState<string>('all');
  const [isPaid, setIsPaid] = useState<boolean>(true);
  const [paymentMethod, setPaymentMethod] = useState<'card' | 'flik' | 'invoice' | 'admin_waived'>(
    isAdminOrSuper ? 'admin_waived' : 'card'
  );
  const [isSubmitting, setIsSubmitting] = useState<boolean>(false);
  const [confirmRemove, setConfirmRemove] = useState<boolean>(false);
  const [feedback, setFeedback] = useState<{ message: string; type: 'success' | 'error' } | null>(null);

  // Stripe card form state
  const [cardNumber, setCardNumber] = useState('');
  const [cardExpiry, setCardExpiry] = useState('');
  const [cardCvc, setCardCvc] = useState('');
  const [cardName, setCardName] = useState(currentUser?.name || '');
  const [isProcessingStripe, setIsProcessingStripe] = useState(false);
  const [stripeSuccessNote, setStripeSuccessNote] = useState('');

  // Only allow category/subcategory scoping when exactly 1 categorized feed is chosen
  const isCategorizedFeed = (feed: PromotionFeedKey): feed is CategorySection =>
    feed === 'ads' || feed === 'events' || feed === 'deals' || feed === 'blog';
  const canScopeCategory = selectedFeeds.length === 1 && isCategorizedFeed(selectedFeeds[0]);
  const categorySectionKey: CategorySection | undefined =
    canScopeCategory ? (selectedFeeds[0] as CategorySection) : undefined;
  const { categories } = useCategories(categorySectionKey);

  // Initialize state when modal opens or item changes
  useEffect(() => {
    if (isOpen && item) {
      const existingPromo = item.promotion;
      const fallbackFeed: PromotionFeedKey =
        item.type === 'ad' ? 'ads' :
        item.type === 'event' ? 'events' :
        item.type === 'deal' ? 'deals' : 'home';

      let initialFeeds: PromotionFeedKey[] = [fallbackFeed];
      if (existingPromo) {
        const parsed = getPromotionTargetSections(existingPromo);
        if (parsed.length > 0) {
          initialFeeds = parsed;
        }
      }

      setSelectedFeeds(initialFeeds);
      setBadgeType(existingPromo?.badgeType || (item.type === 'ad' ? 'OGLAS' : 'PROMO'));
      setTargetCategory(existingPromo?.targetCategory || 'all');
      setTargetSubcategory(existingPromo?.targetSubcategory || 'all');
      setIsPaid(existingPromo?.isPaid ?? true);
      setPaymentMethod(isAdminOrSuper ? 'admin_waived' : 'card');
      setConfirmRemove(false);

      if (existingPromo?.promotedUntil) {
        setUseCustomExpiry(true);
        const d = new Date(existingPromo.promotedUntil);
        if (!isNaN(d.getTime())) {
          setCustomExpiryDate(d.toISOString().split('T')[0]);
        }
      } else {
        setUseCustomExpiry(false);
        const defaultDate = new Date();
        defaultDate.setDate(defaultDate.getDate() + 7);
        setCustomExpiryDate(defaultDate.toISOString().split('T')[0]);
      }
      setFeedback(null);
      setStripeSuccessNote('');
    }
  }, [isOpen, item, isAdminOrSuper]);

  const toggleFeedSelection = (feedKey: PromotionFeedKey) => {
    setSelectedFeeds(prev => {
      const next = prev.includes(feedKey)
        ? prev.filter(k => k !== feedKey)
        : [...prev, feedKey];
      if (next.length !== 1 || !isCategorizedFeed(next[0])) {
        setTargetCategory('all');
        setTargetSubcategory('all');
      }
      return next;
    });
  };

  // Handle selected plan change
  const selectedPlan = PROMOTION_PRICING_PLANS.find(p => p.id === selectedPlanId) || PROMOTION_PRICING_PLANS[1];

  if (!isOpen || !item) return null;

  const activeCategoryObj = categories.find(c => c.id === targetCategory);

  const calculateExpiryISO = (): string => {
    if (useCustomExpiry && customExpiryDate) {
      const date = new Date(customExpiryDate);
      date.setHours(23, 59, 59, 999);
      return date.toISOString();
    }
    const days = selectedPlan.days || customDays || 7;
    const date = new Date();
    date.setDate(date.getDate() + days);
    date.setHours(23, 59, 59, 999);
    return date.toISOString();
  };

  const handleSave = async () => {
    if (!item) return;
    if (selectedFeeds.length === 0) {
      setFeedback({
        message: 'Izberite vsaj en feed (Naslovnica, Mali oglasi, Dogodki, Akcije, Blog, Novice ali Imenik), kjer naj bo objava izpostavljena.',
        type: 'error',
      });
      return;
    }

    setIsSubmitting(true);
    setFeedback(null);

    const primarySection: PromotionTargetSection =
      selectedFeeds.length === PROMOTION_FEED_OPTIONS.length ? 'all' : selectedFeeds[0];
    const price = paymentMethod === 'admin_waived' ? 0 : selectedPlan.priceEur;

    // If paying via card (Stripe) and not already marked as paid
    if (paymentMethod === 'card' && price > 0) {
      setIsProcessingStripe(true);
      try {
        const intentResult = await createPromotionPaymentIntent({
          amountEur: price,
          itemId: item.id,
          itemType: item.type,
          itemTitle: item.title,
          planId: selectedPlan.id,
          badgeType,
          targetSection: primarySection,
          userEmail: currentUser?.email,
          userId: currentUser?.id,
        });

        // Verify the payment
        const verification = await verifyPromotionPayment(intentResult.paymentIntentId);
        if (!verification.paid && !verification.simulated) {
          throw new Error('Plačilo prek Stripe ni bilo uspešno zaključeno.');
        }

        setStripeSuccessNote(
          intentResult.simulated
            ? `Plačilo ${price.toFixed(2)} € uspešno zabeleženo prek Stripe testnega okolja.`
            : `Plačilo ${price.toFixed(2)} € uspešno procesirano prek Stripe (${intentResult.paymentIntentId}).`
        );
      } catch (stripeErr: any) {
        setIsProcessingStripe(false);
        setIsSubmitting(false);
        setFeedback({
          message: stripeErr.message || 'Napaka pri obdelavi Stripe plačila.',
          type: 'error',
        });
        return;
      }
      setIsProcessingStripe(false);
    }

    const expiryISO = calculateExpiryISO();
    const config: PromotionConfig = {
      isPromoted: true,
      promotedUntil: expiryISO,
      targetSection: primarySection,
      targetSections: selectedFeeds,
      ...(canScopeCategory && targetCategory && targetCategory !== 'all' ? { targetCategory } : {}),
      ...(canScopeCategory && targetSubcategory && targetSubcategory !== 'all' ? { targetSubcategory } : {}),
      badgeType,
      paidAmount: price,
      isPaid: paymentMethod === 'admin_waived' ? true : isPaid,
      promotedAt: new Date().toISOString(),
      assignedBy: currentUser?.name || 'Administrator',
      assignedById: currentUser?.id,
    };

    try {
      await onSavePromotion(item.id, item.type, config);
      setFeedback({
        message: `Objava je uspešno izpostavljena (${badgeType}) na vrhu: ${formatPromotionFeedsLabel(config)}!`,
        type: 'success',
      });
      setTimeout(() => {
        setIsSubmitting(false);
        onClose();
      }, 1200);
    } catch (err: any) {
      setIsSubmitting(false);
      setFeedback({
        message: err?.message || 'Napaka pri shranjevanju promocije.',
        type: 'error',
      });
    }
  };

  const handleRemove = async () => {
    if (!item || !onRemovePromotion) return;
    if (!confirmRemove) {
      setConfirmRemove(true);
      return;
    }
    setIsSubmitting(true);
    setConfirmRemove(false);
    try {
      await onRemovePromotion(item.id, item.type);
      setFeedback({
        message: 'Izpostavitev je bila uspešno odstranjena.',
        type: 'success',
      });
      setTimeout(() => {
        setIsSubmitting(false);
        onClose();
      }, 1000);
    } catch (err: any) {
      setIsSubmitting(false);
      setFeedback({
        message: err?.message || 'Napaka pri odstranjevanju promocije.',
        type: 'error',
      });
    }
  };

  const currentPromoStatus = getPromotionTimeRemaining(item.promotion?.promotedUntil || item.promotedUntil);
  const isCurrentlyActive = isPromotionCurrentlyActive(item.promotion, item.isPromoted, item.promotedUntil);
  const selectedFeedsPreviewLabel = selectedFeeds.length === 0
    ? 'Noben feed ni izbran'
    : selectedFeeds.length === PROMOTION_FEED_OPTIONS.length
    ? 'Vsi feedi (Naslovnica, Mali oglasi, Dogodki, Akcije, Blog, Novice, Imenik)'
    : selectedFeeds.map(k => PROMOTION_FEED_OPTIONS.find(o => o.key === k)?.label || k).join(', ');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200">
      <div 
        className="bg-surface-container-lowest w-full max-w-2xl rounded-2xl shadow-2xl border border-surface-container flex flex-col max-h-[92vh] overflow-hidden animate-in zoom-in-95 duration-200"
        role="dialog"
        aria-modal="true"
        aria-labelledby="promotion-modal-title"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-surface-container flex items-center justify-between bg-gradient-to-r from-amber-500/10 via-surface-container-low to-surface-container-low">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-amber-500/20 text-amber-700 dark:text-amber-300 flex items-center justify-center shrink-0">
              <Sparkles className="w-5 h-5 text-amber-600 dark:text-amber-400" aria-hidden="true" />
            </div>
            <div>
              <h2 id="promotion-modal-title" className="font-headline-sm text-base sm:text-lg font-bold text-on-surface flex items-center gap-2">
                <span>Izpostavitev objave na vrhu (PROMO / OGLAS)</span>
              </h2>
              <p className="text-xs text-outline line-clamp-1">
                {item.title}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
            aria-label="Zapri okno za izpostavitev"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Scrollable Content */}
        <div className="p-5 overflow-y-auto space-y-5 text-xs">

          {/* Feedback banner */}
          {feedback && (
            <div className={`p-3 rounded-xl flex items-center gap-2 font-semibold ${
              feedback.type === 'success' ? 'bg-secondary/15 text-secondary border border-secondary/30' : 'bg-error/15 text-error border border-error/30'
            }`}>
              {feedback.type === 'success' ? <CheckCircle2 className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{feedback.message}</span>
            </div>
          )}

          {/* Current Status if already promoted */}
          {isCurrentlyActive && (
            <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex items-center justify-between gap-3 flex-wrap">
              <div className="flex items-center gap-2.5 min-w-0">
                <PromotedBadge type={item.promotion?.badgeType || item.promotionBadgeType || 'PROMO'} size="md" />
                <div className="min-w-0">
                  <span className="font-bold text-on-surface text-xs block">Objava je trenutno aktivno izpostavljena</span>
                  <span className="text-[11px] text-outline block">
                    Veljavnost: <strong className="text-on-surface">{currentPromoStatus.text}</strong>
                    {item.promotion?.promotedUntil && ` (do ${new Date(item.promotion.promotedUntil).toLocaleDateString('sl-SI')})`}
                  </span>
                  <span className="text-[11px] text-amber-800 dark:text-amber-300 font-semibold block">
                    Feedi: {formatPromotionFeedsLabel(item.promotion)}
                  </span>
                </div>
              </div>
              {isAdminOrSuper && onRemovePromotion && (
                <div className="flex items-center gap-1.5 shrink-0">
                  {confirmRemove && (
                    <button
                      type="button"
                      onClick={() => setConfirmRemove(false)}
                      disabled={isSubmitting}
                      className="px-2 py-1 text-xs text-outline hover:text-on-surface hover:bg-surface-container rounded-lg font-semibold cursor-pointer"
                    >
                      Ne
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={handleRemove}
                    disabled={isSubmitting}
                    className={`px-2.5 py-1 text-xs rounded-lg font-bold transition-colors flex items-center gap-1 cursor-pointer shrink-0 ${
                      confirmRemove
                        ? 'bg-error text-white border border-error'
                        : 'text-error hover:bg-error/10 border border-error/30'
                    }`}
                  >
                    <Trash2 className="w-3 h-3" aria-hidden="true" />
                    <span>{confirmRemove ? 'Potrdi preklic' : 'Prekliči'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {/* 1. Badge Type Selection ("PROMO" vs "OGLAS") */}
          <div className="space-y-2">
            <label className="font-bold text-on-surface block text-xs">
              1. Izberite tip oznake na vrhu:
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <label 
                className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                  badgeType === 'PROMO' 
                    ? 'border-amber-500 bg-amber-500/10 shadow-xs' 
                    : 'border-surface-container bg-surface-container-low hover:border-surface-container-high'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="radio"
                    name="badgeType"
                    checked={badgeType === 'PROMO'}
                    onChange={() => setBadgeType('PROMO')}
                    className="accent-amber-500"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <PromotedBadge type="PROMO" size="sm" />
                      <span className="font-bold text-xs text-on-surface">PROMO</span>
                    </div>
                    <p className="text-[11px] text-outline mt-0.5">Za posebne ponudbe, dogodke in ugodnosti</p>
                  </div>
                </div>
              </label>

              <label 
                className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                  badgeType === 'OGLAS' 
                    ? 'border-primary bg-primary/10 shadow-xs' 
                    : 'border-surface-container bg-surface-container-low hover:border-surface-container-high'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="radio"
                    name="badgeType"
                    checked={badgeType === 'OGLAS'}
                    onChange={() => setBadgeType('OGLAS')}
                    className="accent-primary"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <PromotedBadge type="OGLAS" size="sm" />
                      <span className="font-bold text-xs text-on-surface">OGLAS</span>
                    </div>
                    <p className="text-[11px] text-outline mt-0.5">Za plačane male oglase ali sponzorirane objave</p>
                  </div>
                </div>
              </label>

              <label 
                className={`p-3 rounded-xl border flex items-center justify-between cursor-pointer transition-all ${
                  badgeType === 'NOVO' 
                    ? 'border-emerald-600 bg-emerald-500/10 shadow-xs' 
                    : 'border-surface-container bg-surface-container-low hover:border-surface-container-high'
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <input
                    type="radio"
                    name="badgeType"
                    checked={badgeType === 'NOVO'}
                    onChange={() => setBadgeType('NOVO')}
                    className="accent-emerald-600"
                  />
                  <div>
                    <div className="flex items-center gap-1.5">
                      <PromotedBadge type="NOVO" size="sm" />
                      <span className="font-bold text-xs text-on-surface">NOVO</span>
                    </div>
                    <p className="text-[11px] text-outline mt-0.5">Za nove objave, ponudbe in sveže vsebine</p>
                  </div>
                </div>
              </label>
            </div>
          </div>

          {/* 2. Multi-Feed Selection & Optional Category Scoping */}
          <div className="space-y-3 bg-surface-container-low/50 p-3.5 rounded-xl border border-surface-container">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <span className="font-bold text-on-surface text-xs flex items-center gap-1.5">
                <Layers className="w-4 h-4 text-primary" aria-hidden="true" />
                <span>2. Izberite feede za prikaz na vrhu (izberete lahko enega ali več)</span>
              </span>
              <div className="flex items-center gap-2 text-[11px]">
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFeeds(PROMOTION_FEED_OPTIONS.map(o => o.key));
                    setTargetCategory('all');
                    setTargetSubcategory('all');
                  }}
                  className="text-primary font-semibold hover:underline cursor-pointer"
                >
                  Izberi vse
                </button>
                <span className="text-outline">•</span>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedFeeds([defaultFeedKey]);
                    setTargetCategory('all');
                    setTargetSubcategory('all');
                  }}
                  className="text-outline font-semibold hover:text-on-surface hover:underline cursor-pointer"
                >
                  Samo privzeti
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PROMOTION_FEED_OPTIONS.map((feed) => {
                const isChecked = selectedFeeds.includes(feed.key);
                return (
                  <label
                    key={feed.key}
                    className={`p-2.5 rounded-xl border flex items-start gap-2.5 cursor-pointer transition-all ${
                      isChecked
                        ? 'border-primary bg-primary/10 shadow-xs'
                        : 'border-surface-container bg-surface-container-lowest hover:border-surface-container-high'
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={isChecked}
                      onChange={() => toggleFeedSelection(feed.key)}
                      className="mt-0.5 w-4 h-4 accent-primary rounded cursor-pointer shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="font-bold text-xs text-on-surface block">{feed.label}</span>
                      <span className="text-[11px] text-outline block leading-snug">{feed.description}</span>
                    </div>
                  </label>
                );
              })}
            </div>

            {selectedFeeds.length === 0 && (
              <p className="text-[11px] font-semibold text-error flex items-center gap-1">
                <AlertCircle className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
                <span>Izberite vsaj en feed za prikaz promocije.</span>
              </p>
            )}

            {canScopeCategory ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1 border-t border-surface-container/70">
                <div>
                  <label htmlFor="promo-target-category" className="text-[11px] font-semibold text-outline block mb-1">
                    Ciljna kategorija (neobvezno):
                  </label>
                  <select
                    id="promo-target-category"
                    value={targetCategory}
                    onChange={(e) => {
                      setTargetCategory(e.target.value);
                      setTargetSubcategory('all');
                    }}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface font-medium focus:border-primary focus:outline-none cursor-pointer"
                  >
                    <option value="all">Vse kategorije v izbranem feedu</option>
                    {categories.map(cat => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label htmlFor="promo-target-subcategory" className="text-[11px] font-semibold text-outline block mb-1">
                    Ciljna podkategorija (neobvezno):
                  </label>
                  <select
                    id="promo-target-subcategory"
                    value={targetSubcategory}
                    onChange={(e) => setTargetSubcategory(e.target.value)}
                    disabled={!activeCategoryObj || !activeCategoryObj.subcategories || activeCategoryObj.subcategories.length === 0}
                    className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface font-medium focus:border-primary focus:outline-none cursor-pointer disabled:opacity-50"
                  >
                    <option value="all">Vse podkategorije</option>
                    {activeCategoryObj?.subcategories?.map(sub => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
            ) : (
              selectedFeeds.length > 0 && (
                <p className="text-[11px] text-outline">
                  Objava bo prikazana na <strong>vrhu vseh izbranih feedov</strong> ({selectedFeedsPreviewLabel}), ne glede na filter kategorij.
                </p>
              )
            )}
          </div>

          {/* 3. Duration & Expiry Date (Tarifni paket ali Poljuben datum) */}
          <div className="space-y-2.5">
            <div className="flex items-center justify-between">
              <label className="font-bold text-on-surface block text-xs flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-primary" />
                <span>3. Časovno trajanje in datum poteka</span>
              </label>
              <button
                type="button"
                onClick={() => setUseCustomExpiry(!useCustomExpiry)}
                className="text-[11px] text-primary hover:underline font-semibold cursor-pointer"
              >
                {useCustomExpiry ? 'Uporabi prednastavljene pakete' : 'Vnesi poljuben datum poteka'}
              </button>
            </div>

            {!useCustomExpiry ? (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {PROMOTION_PRICING_PLANS.map((plan) => (
                  <label
                    key={plan.id}
                    className={`p-3 rounded-xl border flex flex-col justify-between cursor-pointer transition-all relative ${
                      selectedPlanId === plan.id
                        ? 'border-primary bg-primary/10 shadow-xs'
                        : 'border-surface-container bg-surface-container-lowest hover:border-surface-container-high'
                    }`}
                  >
                    {plan.popular && (
                      <span className="absolute -top-2 right-3 px-1.5 py-0.2 rounded-full text-[9px] font-black uppercase tracking-wider bg-secondary text-on-secondary">
                        Priporočeno
                      </span>
                    )}
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="pricingPlan"
                          checked={selectedPlanId === plan.id}
                          onChange={() => setSelectedPlanId(plan.id)}
                          className="accent-primary"
                        />
                        <span className="font-bold text-xs text-on-surface">{plan.name}</span>
                      </div>
                      <span className="font-black text-xs text-primary">{plan.priceEur.toFixed(2)} €</span>
                    </div>
                    <p className="text-[11px] text-outline mt-1.5 pl-6">{plan.description}</p>
                  </label>
                ))}
              </div>
            ) : (
              <div className="p-3.5 rounded-xl border border-surface-container bg-surface-container-lowest flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3">
                <div>
                  <label htmlFor="promo-custom-expiry-date" className="font-bold text-xs text-on-surface block">Točen datum izteka izpostavitve:</label>
                  <span className="text-[11px] text-outline">Objava bo izpostavljena na prvem mestu do konca izbranega dneva.</span>
                </div>
                <input
                  id="promo-custom-expiry-date"
                  type="date"
                  min={new Date().toISOString().split('T')[0]}
                  value={customExpiryDate}
                  onChange={(e) => setCustomExpiryDate(e.target.value)}
                  className="px-3 py-1.5 rounded-lg bg-surface-container-low border border-surface-container text-xs font-bold text-on-surface cursor-pointer focus:border-primary focus:outline-none"
                />
              </div>
            )}
          </div>

          {/* 4. Payment & Billing Section */}
          <div className="p-4 rounded-xl border border-surface-container bg-surface-container-low/60 space-y-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-xs text-on-surface flex items-center gap-1.5">
                <CreditCard className="w-4 h-4 text-primary" />
                <span>4. Plačilo in znesek storitve</span>
              </span>
              <div className="text-right">
                <span className="text-[11px] text-outline block">Skupaj za plačilo:</span>
                <span className="font-black text-sm text-primary">
                  {paymentMethod === 'admin_waived' ? '0.00 € (Brezplačno skrbnik)' : `${selectedPlan.priceEur.toFixed(2)} € z DDV`}
                </span>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              <button
                type="button"
                onClick={() => setPaymentMethod('card')}
                className={`p-2 rounded-lg border text-center transition-all cursor-pointer ${
                  paymentMethod === 'card' ? 'border-primary bg-primary text-on-primary font-bold' : 'border-surface-container bg-surface-container-lowest text-on-surface'
                }`}
              >
                Plačilna kartica (Stripe)
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('flik')}
                className={`p-2 rounded-lg border text-center transition-all cursor-pointer ${
                  paymentMethod === 'flik' ? 'border-primary bg-primary text-on-primary font-bold' : 'border-surface-container bg-surface-container-lowest text-on-surface'
                }`}
              >
                Flik / TRR
              </button>
              <button
                type="button"
                onClick={() => setPaymentMethod('invoice')}
                className={`p-2 rounded-lg border text-center transition-all cursor-pointer ${
                  paymentMethod === 'invoice' ? 'border-primary bg-primary text-on-primary font-bold' : 'border-surface-container bg-surface-container-lowest text-on-surface'
                }`}
              >
                Po predračunu
              </button>
              {isAdminOrSuper && (
                <button
                  type="button"
                  onClick={() => setPaymentMethod('admin_waived')}
                  className={`p-2 rounded-lg border text-center transition-all cursor-pointer ${
                    paymentMethod === 'admin_waived' ? 'border-purple-600 bg-purple-600 text-white font-bold' : 'border-surface-container bg-surface-container-lowest text-purple-700 dark:text-purple-300'
                  }`}
                >
                  Admin dodelitev (0€)
                </button>
              )}
            </div>

            {/* If Card / Stripe is selected, show embedded card form & secure badges */}
            {paymentMethod === 'card' && (
              <div className="p-3.5 rounded-xl border border-primary/20 bg-surface-container-lowest space-y-3">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-xs text-on-surface flex items-center gap-1.5">
                    <Lock className="w-3.5 h-3.5 text-secondary" />
                    <span>Varno Stripe plačilo s kartico</span>
                  </span>
                  <div className="flex items-center gap-1 text-[10px] text-outline">
                    <ShieldCheck className="w-3.5 h-3.5 text-secondary" />
                    <span>256-bit SSL / PCI-DSS</span>
                  </div>
                </div>

                <div className="space-y-2">
                  <div>
                    <label htmlFor="promo-card-name" className="text-[11px] font-semibold text-outline block mb-1">
                      Ime in priimek na kartici
                    </label>
                    <input
                      id="promo-card-name"
                      type="text"
                      value={cardName}
                      onChange={(e) => setCardName(e.target.value)}
                      placeholder="Janez Novak"
                      className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-surface-container text-xs text-on-surface focus:border-primary outline-none"
                    />
                  </div>

                  <div>
                    <label htmlFor="promo-card-number" className="text-[11px] font-semibold text-outline block mb-1">
                      Številka kartice (Visa, Mastercard, Maestro)
                    </label>
                    <div className="relative">
                      <CreditCard className="w-4 h-4 text-outline absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
                      <input
                        id="promo-card-number"
                        type="text"
                        value={cardNumber}
                        onChange={(e) => {
                          const val = e.target.value.replace(/\D/g, '').slice(0, 16);
                          const formatted = val.replace(/(\d{4})/g, '$1 ').trim();
                          setCardNumber(formatted);
                        }}
                        placeholder="•••• •••• •••• ••••"
                        className="w-full pl-9 pr-3 py-1.5 rounded-lg bg-surface-container-low border border-surface-container text-xs text-on-surface font-mono focus:border-primary outline-none"
                      />
                    </div>
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label htmlFor="promo-card-expiry" className="text-[11px] font-semibold text-outline block mb-1">
                        Veljavnost (MM/LL)
                      </label>
                      <input
                        id="promo-card-expiry"
                        type="text"
                        value={cardExpiry}
                        onChange={(e) => {
                          let val = e.target.value.replace(/\D/g, '').slice(0, 4);
                          if (val.length > 2) {
                            val = val.slice(0, 2) + '/' + val.slice(2);
                          }
                          setCardExpiry(val);
                        }}
                        placeholder="MM/LL"
                        className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-surface-container text-xs text-on-surface font-mono focus:border-primary outline-none"
                      />
                    </div>
                    <div>
                      <label htmlFor="promo-card-cvc" className="text-[11px] font-semibold text-outline block mb-1">
                        CVC / CVV
                      </label>
                      <input
                        id="promo-card-cvc"
                        type="password"
                        maxLength={4}
                        value={cardCvc}
                        onChange={(e) => setCardCvc(e.target.value.replace(/\D/g, ''))}
                        placeholder="•••"
                        className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-surface-container text-xs text-on-surface font-mono focus:border-primary outline-none"
                      />
                    </div>
                  </div>
                </div>

                <div className="text-[10px] text-outline flex items-center justify-between border-t border-surface-container pt-2">
                  <span>Zaščiteno z varnostnim protokolom Stripe.</span>
                  <span className="font-bold text-primary">Preverjanje avtentikacije (3D Secure)</span>
                </div>
              </div>
            )}

            {stripeSuccessNote && (
              <div className="p-2.5 rounded-lg bg-secondary/10 border border-secondary/20 text-secondary text-[11px] font-semibold flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                <span>{stripeSuccessNote}</span>
              </div>
            )}

            <div className="flex items-center gap-2 pt-1">
              <input
                type="checkbox"
                id="isPaidCheck"
                checked={isPaid}
                onChange={(e) => setIsPaid(e.target.checked)}
                className="w-4 h-4 accent-secondary rounded"
              />
              <label htmlFor="isPaidCheck" className="text-xs text-on-surface font-semibold cursor-pointer">
                Plačilo je potrjeno / zabeleženo kot poravnano (omogoča takojšnjo aktivacijo na vrhu)
              </label>
            </div>
          </div>

          {/* Live Preview */}
          <div className="p-3 bg-surface-container-lowest rounded-xl border border-surface-container">
            <span className="text-[10px] font-bold uppercase tracking-wider text-outline block mb-2">
              Predogled prikaza na vrhu seznama:
            </span>
            <div className="flex items-center gap-3 p-2.5 rounded-lg bg-surface-container-low border border-surface-container">
              <PromotedBadge type={badgeType} size="md" />
              <div className="min-w-0 flex-1">
                <span className="font-bold text-xs text-on-surface truncate block">{item.title}</span>
                <span className="text-[10px] text-outline">
                  Feedi: {selectedFeedsPreviewLabel}
                  {canScopeCategory && targetCategory !== 'all' ? ` • Kategorija: ${activeCategoryObj?.name || targetCategory}` : ''}
                  {canScopeCategory && targetSubcategory !== 'all' ? ` • Podkategorija: ${targetSubcategory}` : ''}
                </span>
              </div>
              <span className="text-[10px] font-bold text-amber-600 dark:text-amber-400 bg-amber-500/10 px-2 py-0.5 rounded shrink-0">
                1. Mesto v feedu
              </span>
            </div>
          </div>
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-surface-container bg-surface-container-low/40 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onClose}
            disabled={isSubmitting}
            className="px-4 py-2 rounded-xl text-outline hover:text-on-surface hover:bg-surface-container text-xs font-semibold transition-colors cursor-pointer"
          >
            Prekliči
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSave}
              disabled={isSubmitting || isProcessingStripe || selectedFeeds.length === 0}
              className="px-5 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 text-amber-950 font-bold text-xs flex items-center gap-1.5 transition-all shadow-sm cursor-pointer disabled:opacity-50"
            >
              {isProcessingStripe ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Obdelava Stripe plačila...</span>
                </>
              ) : isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Shranjevanje...</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {paymentMethod === 'card' && selectedPlan.priceEur > 0
                      ? `Plačaj ${selectedPlan.priceEur.toFixed(2)} € in aktiviraj`
                      : 'Potrdi in aktiviraj izpostavitev'}
                  </span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
