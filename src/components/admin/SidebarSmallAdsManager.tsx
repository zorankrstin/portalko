import React, { useEffect, useState, useRef } from 'react';
import {
  Plus,
  Edit2,
  Trash2,
  Eye,
  EyeOff,
  ExternalLink,
  Link2,
  Upload,
  Megaphone,
  AlertCircle,
  Check,
  X,
  MousePointerClick,
  Loader2,
} from 'lucide-react';
import type { SidebarAd, SidebarAdBadgeLabel, SidebarAdLinkType } from '../../types';
import {
  subscribeToSidebarAds,
  saveSidebarAd,
  toggleSidebarAdStatus,
  deleteSidebarAd,
  isInternalPortalkoUrl,
  isSidebarAdCurrentlyVisible,
  extractDomainLabel,
  INTERNAL_PORTAL_PRESETS,
} from '../../services/sidebarAdService';
import { SidebarSmallAdCard, SidebarSmallAdBadge } from '../common/SidebarSmallAds';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { compressImageFileToDataUrl } from '../../utils/imageUtils';
import { useAuth } from '../../contexts/AuthContext';
import { logAdminActivity } from '../../services/activityLogService';

interface SidebarSmallAdsManagerProps {
  currentUserId?: string;
}

const BADGE_OPTIONS: SidebarAdBadgeLabel[] = ['OGLAS', 'PROMO', 'NOVO', 'PARTNER'];

function formatSidebarAdError(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err || '');
  if (!raw) return 'Shranjevanje ni uspelo. Preverite podatke in poskusite znova.';
  try {
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed.error === 'string') {
      if (parsed.error.includes('Missing or insufficient permissions')) {
        return 'Shranjevanje ni uspelo zaradi dovoljenj baze. Osvežite stran in poskusite znova.';
      }
      return `Shranjevanje ni uspelo: ${parsed.error}`;
    }
  } catch {
    // Plain error message
  }
  return raw;
}

export function SidebarSmallAdsManager({ currentUserId }: SidebarSmallAdsManagerProps) {
  const { currentUser } = useAuth();
  const [ads, setAds] = useState<SidebarAd[]>([]);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [editingAd, setEditingAd] = useState<SidebarAd | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);
  const [adToDelete, setAdToDelete] = useState<SidebarAd | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const [formData, setFormData] = useState<{
    title: string;
    description: string;
    imageUrl: string;
    targetUrl: string;
    linkType: SidebarAdLinkType;
    label: SidebarAdBadgeLabel;
    metaText: string;
    isActive: boolean;
    order: number;
    startDate: string;
    endDate: string;
  }>({
    title: '',
    description: '',
    imageUrl: '',
    targetUrl: '',
    linkType: 'external',
    label: 'OGLAS',
    metaText: '',
    isActive: true,
    order: 1,
    startDate: '',
    endDate: '',
  });

  useEffect(() => {
    const unsub = subscribeToSidebarAds((loaded) => setAds(loaded));
    return () => unsub();
  }, []);

  const showNotice = (msg: string) => {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  };

  const openCreateModal = () => {
    setEditingAd(null);
    setFormData({
      title: '',
      description: '',
      imageUrl: '',
      targetUrl: '',
      linkType: 'external',
      label: 'OGLAS',
      metaText: '',
      isActive: true,
      order: ads.length + 1,
      startDate: '',
      endDate: '',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const openEditModal = (ad: SidebarAd) => {
    setEditingAd(ad);
    setFormData({
      title: ad.title,
      description: ad.description,
      imageUrl: ad.imageUrl || '',
      targetUrl: ad.targetUrl,
      linkType: ad.linkType,
      label: ad.label,
      metaText: ad.metaText || '',
      isActive: ad.isActive,
      order: ad.order || 1,
      startDate: ad.startDate || '',
      endDate: ad.endDate || '',
    });
    setFormError(null);
    setIsModalOpen(true);
  };

  const handleImageFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setIsUploadingImage(true);
    setFormError(null);
    try {
      const compressed = await compressImageFileToDataUrl(file, 260, 120_000);
      if (compressed.length > 350_000) {
        setFormError('Slika je prevelika tudi po stiskanju. Prosimo, izberite manjšo sliko ali vnesite URL.');
        return;
      }
      setFormData((prev) => ({ ...prev, imageUrl: compressed }));
    } catch (err: any) {
      setFormError(err?.message || 'Nalaganje slike ni uspelo.');
    } finally {
      setIsUploadingImage(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleTargetUrlChange = (val: string) => {
    setFormData((prev) => {
      const trimmed = val.trim();
      const autoDetected: SidebarAdLinkType =
        trimmed && !trimmed.startsWith('http') && trimmed.startsWith('/')
          ? 'internal'
          : trimmed
            ? isInternalPortalkoUrl(trimmed)
              ? 'internal'
              : 'external'
            : prev.linkType;
      return {
        ...prev,
        targetUrl: val,
        linkType: trimmed ? autoDetected : prev.linkType,
      };
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!formData.title.trim()) {
      setFormError('Vnesite naslov oglasa.');
      return;
    }
    if (!formData.targetUrl.trim()) {
      setFormError('Vnesite ciljno povezavo (notranjo pot ali URL oglaševalca).');
      return;
    }

    setIsSubmitting(true);
    try {
      const saved = await saveSidebarAd({
        id: editingAd?.id,
        title: formData.title,
        description: formData.description,
        imageUrl: formData.imageUrl,
        targetUrl: formData.targetUrl,
        linkType: formData.linkType,
        label: formData.label,
        metaText: formData.metaText,
        isActive: formData.isActive,
        order: formData.order,
        startDate: formData.startDate,
        endDate: formData.endDate,
        clicksCount: editingAd?.clicksCount ?? 0,
        createdAt: editingAd?.createdAt,
        createdBy: editingAd?.createdBy || currentUser?.name || 'Administrator',
        createdById: editingAd?.createdById || currentUserId || currentUser?.id || '',
      });

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: editingAd ? 'banner_update' : 'banner_create',
        category: 'banners',
        targetId: saved.id,
        targetTitle: saved.title,
        details: editingAd
          ? `Posodobljen mali oglas v desni vrstici »${saved.title}«.`
          : `Ustvarjen nov mali oglas v desni vrstici »${saved.title}« (${saved.linkType === 'external' ? 'zunanja povezava' : 'notranja povezava'}).`,
      }).catch(() => {});

      setIsModalOpen(false);
      showNotice(editingAd ? 'Mali oglas je bil uspešno posodobljen.' : 'Nov mali oglas je bil uspešno dodan.');
    } catch (err: any) {
      setFormError(formatSidebarAdError(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleToggleActive = async (ad: SidebarAd) => {
    try {
      await toggleSidebarAdStatus(ad.id, !ad.isActive);
      showNotice(ad.isActive ? 'Oglas je bil začasno skrit.' : 'Oglas je zdaj aktiven.');
    } catch (err: any) {
      setNotice(formatSidebarAdError(err));
    }
  };

  const handleConfirmDelete = async () => {
    if (!adToDelete) return;
    setIsDeleting(true);
    try {
      await deleteSidebarAd(adToDelete.id);
      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'banner_delete',
        category: 'banners',
        targetId: adToDelete.id,
        targetTitle: adToDelete.title,
        details: `Izbrisan mali oglas v desni vrstici »${adToDelete.title}«.`,
      }).catch(() => {});
      showNotice('Mali oglas je bil izbrisan.');
      setAdToDelete(null);
    } finally {
      setIsDeleting(false);
    }
  };

  const totalClicks = ads.reduce((sum, a) => sum + (a.clicksCount || 0), 0);
  const activeCount = ads.filter((a) => isSidebarAdCurrentlyVisible(a)).length;

  const previewAd: SidebarAd = {
    id: editingAd?.id || 'preview-ad',
    title: formData.title.trim() || 'Naslov vašega oglasa',
    description: formData.description.trim() || 'Kratek opis ponudbe ali sporočilo oglaševalca.',
    imageUrl: formData.imageUrl,
    targetUrl: formData.targetUrl.trim() || (formData.linkType === 'external' ? 'https://oglasnik.si' : '/akcije'),
    linkType: formData.linkType,
    label: formData.label,
    metaText: formData.metaText.trim(),
    isActive: true,
    order: formData.order,
    clicksCount: editingAd?.clicksCount || 0,
    createdAt: new Date().toISOString(),
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-container-low/70 border border-surface-container rounded-2xl p-4">
        <div>
          <h3 className="font-headline-sm text-base font-bold text-on-surface flex items-center gap-2">
            <Megaphone className="w-4.5 h-4.5 text-primary" />
            <span>Mali oglasi v desni stranski vrstici</span>
          </h3>
          <p className="text-xs text-on-surface-variant mt-0.5">
            Upravljajte kompaktne oglase z majhno profilno sliko, besedilom in povezavo na stran Portalko.net ali zunanji URL oglaševalca (odpre se v novem oknu).
          </p>
        </div>

        <button
          type="button"
          onClick={openCreateModal}
          className="px-4 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center gap-1.5 shadow-xs transition-colors shrink-0 cursor-pointer"
        >
          <Plus className="w-4 h-4" />
          <span>Dodaj mali oglas</span>
        </button>
      </div>

      {/* KPI summary */}
      <div className="grid grid-cols-3 gap-3">
        <div className="p-3 rounded-xl bg-surface-container-lowest border border-surface-container/60">
          <div className="text-[11px] font-semibold text-outline">Skupaj oglasov</div>
          <div className="text-lg font-black text-on-surface">{ads.length}</div>
        </div>
        <div className="p-3 rounded-xl bg-surface-container-lowest border border-surface-container/60">
          <div className="text-[11px] font-semibold text-outline">Aktivnih zdaj</div>
          <div className="text-lg font-black text-emerald-700 dark:text-emerald-400">{activeCount}</div>
        </div>
        <div className="p-3 rounded-xl bg-surface-container-lowest border border-surface-container/60">
          <div className="text-[11px] font-semibold text-outline">Skupni kliki</div>
          <div className="text-lg font-black text-primary">{totalClicks}</div>
        </div>
      </div>

      {notice && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-800 dark:text-emerald-200 text-xs font-semibold flex items-center gap-2">
          <Check className="w-4 h-4 shrink-0" />
          <span>{notice}</span>
        </div>
      )}

      {/* List */}
      {ads.length === 0 ? (
        <div className="p-10 text-center bg-surface-container-lowest border border-dashed border-surface-container rounded-2xl space-y-2">
          <Megaphone className="w-8 h-8 mx-auto text-outline opacity-50" />
          <p className="text-sm font-bold text-on-surface">Še ni dodanih malih oglasov</p>
          <p className="text-xs text-outline">Dodajte prvi oglas, ki se bo prikazal v desni stranski vrstici v enakem slogu kot »Izpostavljene objave«.</p>
          <button
            type="button"
            onClick={openCreateModal}
            className="mt-2 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Dodaj prvi oglas</span>
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {ads.map((ad) => {
            const visible = isSidebarAdCurrentlyVisible(ad);
            const isExternal = ad.linkType === 'external';
            return (
              <div
                key={ad.id}
                className={`p-3 rounded-2xl bg-surface-container-lowest border transition-colors flex flex-col gap-2.5 ${
                  visible ? 'border-primary/25' : 'border-surface-container opacity-75'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <SidebarSmallAdBadge label={ad.label} />
                    <span
                      className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                        visible
                          ? 'bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                          : 'bg-surface-container text-outline'
                      }`}
                    >
                      {visible ? 'Aktivno' : ad.isActive ? 'Načrtovano/poteklo' : 'Skrito'}
                    </span>
                    <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-surface-container-low text-on-surface-variant flex items-center gap-1">
                      {isExternal ? (
                        <>
                          <ExternalLink className="w-2.5 h-2.5" />
                          <span>Novo okno</span>
                        </>
                      ) : (
                        <>
                          <Link2 className="w-2.5 h-2.5" />
                          <span>Portalko</span>
                        </>
                      )}
                    </span>
                  </div>
                  <span className="text-[11px] font-bold text-outline shrink-0">#{ad.order}</span>
                </div>

                <SidebarSmallAdCard ad={ad} preview />

                <div className="flex items-center justify-between gap-2 pt-1 border-t border-surface-container-low text-[11px]">
                  <div className="flex items-center gap-3 text-outline min-w-0">
                    <span className="flex items-center gap-1 font-semibold text-on-surface-variant shrink-0">
                      <MousePointerClick className="w-3.5 h-3.5 text-primary" />
                      {ad.clicksCount || 0}
                    </span>
                    <span className="truncate" title={ad.targetUrl}>
                      {extractDomainLabel(ad.targetUrl)}
                    </span>
                  </div>

                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleToggleActive(ad)}
                      className="p-1.5 rounded-lg hover:bg-surface-container text-outline hover:text-on-surface transition-colors cursor-pointer"
                      title={ad.isActive ? 'Skrij oglas' : 'Aktiviraj oglas'}
                    >
                      {ad.isActive ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    </button>
                    <button
                      type="button"
                      onClick={() => openEditModal(ad)}
                      className="p-1.5 rounded-lg hover:bg-surface-container text-outline hover:text-primary transition-colors cursor-pointer"
                      title="Uredi oglas"
                    >
                      <Edit2 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setAdToDelete(ad)}
                      className="p-1.5 rounded-lg hover:bg-error/10 text-outline hover:text-error transition-colors cursor-pointer"
                      title="Izbriši oglas"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Create / Edit Modal */}
      {isModalOpen && (
        <div
          className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label={editingAd ? 'Uredi mali oglas' : 'Nov mali oglas'}
        >
          <div className="bg-surface-container-lowest rounded-2xl shadow-2xl border border-surface-container w-full max-w-xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between p-4 border-b border-surface-container-low sticky top-0 bg-surface-container-lowest z-10">
              <h4 className="font-headline-sm text-base font-bold text-on-surface">
                {editingAd ? 'Uredi mali oglas' : 'Dodaj mali oglas v desno vrstico'}
              </h4>
              <button
                type="button"
                onClick={() => setIsModalOpen(false)}
                className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container cursor-pointer"
                aria-label="Zapri okno"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleSubmit} className="p-4 space-y-4">
              {formError && (
                <div className="p-2.5 rounded-xl bg-error/10 border border-error/30 text-error text-xs font-semibold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* Live preview matching the exact right sidebar card */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-bold uppercase tracking-wider text-outline">
                  Predogled v desni stranski vrstici
                </span>
                <div className="max-w-[340px]">
                  <SidebarSmallAdCard ad={previewAd} preview />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-on-surface mb-1">
                    Naslov oglasa *
                  </label>
                  <input
                    type="text"
                    required
                    maxLength={120}
                    value={formData.title}
                    onChange={(e) => setFormData({ ...formData, title: e.target.value })}
                    placeholder="npr. Pražarna kave Mestni Trg"
                    className="w-full px-3 py-2 bg-surface-container-low border border-surface-container rounded-xl text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="block text-xs font-bold text-on-surface mb-1">
                    Besedilo oglasa
                  </label>
                  <textarea
                    rows={2}
                    maxLength={280}
                    value={formData.description}
                    onChange={(e) => setFormData({ ...formData, description: e.target.value })}
                    placeholder="Kratek opis ponudbe, popusta ali storitve..."
                    className="w-full px-3 py-2 bg-surface-container-low border border-surface-container rounded-xl text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/40 resize-none"
                  />
                </div>

                {/* Small Profile Image URL or Upload */}
                <div className="sm:col-span-2 space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <label className="block text-xs font-bold text-on-surface">
                      Profilna slika oglasa (URL ali naloži)
                    </label>
                    <input
                      ref={fileInputRef}
                      type="file"
                      accept="image/*"
                      onChange={handleImageFileSelect}
                      className="hidden"
                    />
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      disabled={isUploadingImage}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-on-surface cursor-pointer disabled:opacity-50"
                    >
                      {isUploadingImage ? <Loader2 className="w-3 h-3 animate-spin" /> : <Upload className="w-3 h-3" />}
                      <span>Naloži sliko</span>
                    </button>
                  </div>
                  <div className="flex items-center gap-2">
                    <input
                      type="text"
                      value={formData.imageUrl}
                      onChange={(e) => setFormData({ ...formData, imageUrl: e.target.value })}
                      placeholder="https://... ali naložite sliko z gumbom"
                      className="flex-1 px-3 py-2 bg-surface-container-low border border-surface-container rounded-xl text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/40"
                    />
                    {formData.imageUrl && (
                      <button
                        type="button"
                        onClick={() => setFormData({ ...formData, imageUrl: '' })}
                        className="p-2 rounded-xl border border-surface-container text-outline hover:text-error cursor-pointer"
                        title="Odstrani sliko"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {/* Link type selector */}
                <div className="sm:col-span-2 space-y-2">
                  <label className="block text-xs font-bold text-on-surface">
                    Vrsta ciljne povezave
                  </label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, linkType: 'internal' })}
                      className={`p-2.5 rounded-xl border text-left text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                        formData.linkType === 'internal'
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-surface-container-low border-surface-container text-on-surface-variant'
                      }`}
                    >
                      <Link2 className="w-4 h-4 shrink-0" />
                      <span>Stran na Portalko.net</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setFormData({ ...formData, linkType: 'external' })}
                      className={`p-2.5 rounded-xl border text-left text-xs font-bold flex items-center gap-2 cursor-pointer transition-colors ${
                        formData.linkType === 'external'
                          ? 'bg-primary/10 border-primary text-primary'
                          : 'bg-surface-container-low border-surface-container text-on-surface-variant'
                      }`}
                    >
                      <ExternalLink className="w-4 h-4 shrink-0" />
                      <span>Zunanji URL (novo okno)</span>
                    </button>
                  </div>

                  {formData.linkType === 'internal' && (
                    <div className="flex flex-wrap gap-1.5 pt-0.5">
                      {INTERNAL_PORTAL_PRESETS.map((preset) => (
                        <button
                          key={preset.path}
                          type="button"
                          onClick={() => setFormData({ ...formData, targetUrl: preset.path, linkType: 'internal' })}
                          className={`px-2 py-1 rounded-lg text-[11px] font-semibold cursor-pointer border transition-colors ${
                            formData.targetUrl === preset.path
                              ? 'bg-primary text-on-primary border-primary'
                              : 'bg-surface-container-low text-on-surface-variant border-surface-container hover:border-primary/40'
                          }`}
                        >
                          {preset.label}
                        </button>
                      ))}
                    </div>
                  )}

                  <input
                    type="text"
                    required
                    maxLength={1000}
                    value={formData.targetUrl}
                    onChange={(e) => handleTargetUrlChange(e.target.value)}
                    placeholder={
                      formData.linkType === 'internal'
                        ? '/dogodki ali https://portalko.net/akcije'
                        : 'https://www.oglaševalec.si/ponudba'
                    }
                    className="w-full px-3 py-2 bg-surface-container-low border border-surface-container rounded-xl text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                {/* Badge label */}
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">
                    Oznaka značke
                  </label>
                  <select
                    value={formData.label}
                    onChange={(e) => setFormData({ ...formData, label: e.target.value as SidebarAdBadgeLabel })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-surface-container rounded-xl text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/40 cursor-pointer"
                  >
                    {BADGE_OPTIONS.map((opt) => (
                      <option key={opt} value={opt}>{opt}</option>
                    ))}
                  </select>
                </div>

                {/* Optional extra text (price / CTA) */}
                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">
                    Dodatna vrstica (opcijsko)
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={formData.metaText}
                    onChange={(e) => setFormData({ ...formData, metaText: e.target.value })}
                    placeholder="npr. -20% popust ali Oglej si več"
                    className="w-full px-3 py-2 bg-surface-container-low border border-surface-container rounded-xl text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">
                    Začetni datum (opcijsko)
                  </label>
                  <input
                    type="date"
                    value={formData.startDate}
                    onChange={(e) => setFormData({ ...formData, startDate: e.target.value })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-surface-container rounded-xl text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">
                    Končni datum (opcijsko)
                  </label>
                  <input
                    type="date"
                    value={formData.endDate}
                    onChange={(e) => setFormData({ ...formData, endDate: e.target.value })}
                    className="w-full px-3 py-2 bg-surface-container-low border border-surface-container rounded-xl text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div>
                  <label className="block text-xs font-bold text-on-surface mb-1">
                    Vrstni red prikaza
                  </label>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    value={formData.order}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      setFormData({ ...formData, order: Number.isFinite(val) ? Math.max(0, Math.min(10000, Math.floor(val))) : 1 });
                    }}
                    className="w-full px-3 py-2 bg-surface-container-low border border-surface-container rounded-xl text-xs text-on-surface outline-none focus:ring-2 focus:ring-primary/40"
                  />
                </div>

                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 text-xs font-bold text-on-surface cursor-pointer select-none">
                    <input
                      type="checkbox"
                      checked={formData.isActive}
                      onChange={(e) => setFormData({ ...formData, isActive: e.target.checked })}
                      className="w-4 h-4 rounded accent-primary cursor-pointer"
                    />
                    <span>Oglas je aktiven</span>
                  </label>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-3 border-t border-surface-container-low">
                <button
                  type="button"
                  onClick={() => setIsModalOpen(false)}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-on-surface-variant hover:bg-surface-container cursor-pointer"
                >
                  Prekliči
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center gap-1.5 shadow-xs cursor-pointer disabled:opacity-60"
                >
                  {isSubmitting && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{editingAd ? 'Shrani spremembe' : 'Objavi mali oglas'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      <ConfirmationModal
        isOpen={Boolean(adToDelete)}
        onClose={() => setAdToDelete(null)}
        onConfirm={handleConfirmDelete}
        title="Izbriši mali oglas"
        message={`Ali ste prepričani, da želite trajno izbrisati mali oglas »${adToDelete?.title || ''}«?`}
        confirmLabel="Izbriši oglas"
        cancelLabel="Prekliči"
        variant="danger"
        isLoading={isDeleting}
      />
    </div>
  );
}
