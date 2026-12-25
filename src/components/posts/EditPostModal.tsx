import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  X, CheckCircle, AlertCircle, Save, Check, Ban, Image as ImageIcon, 
  Sparkles, Trash2, Loader2, Calendar, Tag, TrendingDown, Percent, 
  Clock, Plus, Copy, CalendarDays, Layers, SlidersHorizontal, MapPin, Share2,
  Paperclip, FileText, Upload 
} from 'lucide-react';
import { 
  FirestorePost, 
  FirestoreAd, 
  FirestoreEvent, 
  PostAttachment,
  updatePostInFirestore, 
  updateAdInFirestore, 
  updateEventInFirestore,
  deletePostInFirestore,
  deleteAdInFirestore,
  deleteEventInFirestore,
  MAX_ALLOWED_POST_BYTES
} from '../../services/firestoreService';
import {
  MAX_STORAGE_FILE_BYTES,
  uploadImageFileToStorage,
  uploadAttachmentFileToStorage,
  replaceDataUrlsInHtmlWithStorage,
} from '../../services/storageService';
import { PromotionConfig, PromotionBadgeType, EventScheduleSlot } from '../../types';
import { PromotedBadge } from '../common/PromotedBadge';
import { RichTextEditor } from '../RichTextEditor';
import { formatBytesSlovenian } from '../../utils/imageUtils';
import { useCategories } from '../../hooks/useCategories';
import { CategorySection, getTertiaryCategories } from '../../services/categoryService';
import { getTodayYmd } from '../../utils/eventFilterUtils';
import { parseSocialEmbed } from '../../utils/embedUtils';
import { ExternalEmbedFetcherBox } from '../common/ExternalEmbedFetcherBox';
import {
  extractDomainFromUrl,
  fetchExternalEmbedUrl,
  filterRealStoredImages,
  isGenericExternalUrl,
  normalizeExternalUrl,
  resolvePostExternalUrlCandidate,
  type ExternalEmbedMetadata,
} from '../../services/externalEmbedService';

export type EditableItemType = 'post' | 'ad' | 'event' | 'deal';

export interface EditablePostItem {
  id: string;
  type: EditableItemType;
  title: string;
  subtitle?: string;
  content: string;
  category: string;
  categoryName?: string;
  subcategory?: string;
  subcategoryName?: string;
  make?: string;
  thirdLevelCategory?: string;
  authorName: string;
  authorRole?: string;
  authorId?: string;
  authorAvatar?: string;
  status: 'published' | 'osnutek' | 'active' | 'pending' | 'rejected' | 'archived';
  imageUrl?: string;
  images?: string[];
  attachments?: PostAttachment[];
  price?: string;
  oldPrice?: string;
  newPrice?: string;
  startDate?: string;
  expirationDate?: string;
  discount?: string;
  promoCode?: string;
  dealLink?: string;
  location?: string;
  eventDate?: string;
  eventTime?: string;
  eventDates?: string[];
  eventSchedule?: EventScheduleSlot[];
  ticketUrl?: string;
  embedCode?: string;
  embedOrientation?: 'horizontal' | 'vertical' | 'auto';
  isExternalEmbed?: boolean;
  externalUrl?: string;
  sourceName?: string;
  sourceDomain?: string;
  sourceFavicon?: string;
  fetchedAt?: string;
  tags?: string[];
  rejectionReason?: string;
  likesCount?: number;
  lovesCount?: number;
  viewsCount?: number;
  isPromoted?: boolean;
  promotion?: PromotionConfig;
  promotedUntil?: string;
  promotionBadgeType?: PromotionBadgeType;
}

interface EditPostModalProps {
  isOpen: boolean;
  onClose: () => void;
  item: EditablePostItem | null;
  onSaved?: () => void;
  onOpenPromotion?: (item: EditablePostItem) => void;
}

export const EditPostModal: React.FC<EditPostModalProps> = ({ isOpen, onClose, item, onSaved, onOpenPromotion }) => {
  const [title, setTitle] = useState('');
  const [subtitle, setSubtitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState('');
  const [subcategory, setSubcategory] = useState('');
  const [thirdLevelCategory, setThirdLevelCategory] = useState('');
  const [status, setStatus] = useState<'published' | 'osnutek' | 'active' | 'pending' | 'rejected'>('published');
  const [imageUrl, setImageUrl] = useState('');
  const [hasRemovedCoverImage, setHasRemovedCoverImage] = useState(false);
  const [pendingImageFile, setPendingImageFile] = useState<File | null>(null);
  const pendingBlobUrlRef = useRef<string | null>(null);
  const initializedItemKeyRef = useRef<string | null>(null);
  const [existingAttachments, setExistingAttachments] = useState<PostAttachment[]>([]);
  const [pendingAttachments, setPendingAttachments] = useState<{
    id: string;
    file: File;
    name: string;
    size: number;
    contentType: string;
    uploadedAttachment?: PostAttachment;
    uploadProgress?: number;
    uploadStatus?: 'idle' | 'uploading' | 'done';
  }[]>([]);
  const [uploadProgressMsg, setUploadProgressMsg] = useState('');
  const [uploadProgressState, setUploadProgressState] = useState<{
    overallPercent: number;
    transferredBytes: number;
    totalBytes: number;
    stageLabel: string;
    phase: 'uploading' | 'saving' | 'done';
  } | null>(null);
  const [imageInputMode, setImageInputMode] = useState<'upload' | 'url'>('url');
  const [price, setPrice] = useState('');
  const [oldPrice, setOldPrice] = useState('');
  const [newPrice, setNewPrice] = useState('');
  const [startDate, setStartDate] = useState('');
  const [expirationDate, setExpirationDate] = useState('');
  const [discount, setDiscount] = useState('');
  const [promoCode, setPromoCode] = useState('');
  const [dealLink, setDealLink] = useState('');
  const [location, setLocation] = useState('');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [eventSchedules, setEventSchedules] = useState<{ id: string; date: string; times: string[]; label: string; location?: string }[]>([
    { id: '1', date: '', times: [''], label: '', location: '' }
  ]);
  const [ticketUrl, setTicketUrl] = useState('');
  const [embedCode, setEmbedCode] = useState('');
  const [embedOrientation, setEmbedOrientation] = useState<'auto' | 'vertical' | 'horizontal'>('auto');
  const [showEmbedPreview, setShowEmbedPreview] = useState(false);
  const [isExternalEmbed, setIsExternalEmbed] = useState(false);
  const [externalUrl, setExternalUrl] = useState('');
  const [sourceName, setSourceName] = useState('');
  const [sourceDomain, setSourceDomain] = useState('');
  const [sourceFavicon, setSourceFavicon] = useState('');
  const [fetchedAt, setFetchedAt] = useState('');
  const [isQuickFetchingEmbedUrl, setIsQuickFetchingEmbedUrl] = useState(false);
  const [quickFetchEmbedError, setQuickFetchEmbedError] = useState('');
  const [tagsString, setTagsString] = useState('');
  const [rejectionReason, setRejectionReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isDeleting, setIsDeleting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const section: CategorySection = useMemo(() => {
    if (item?.type === 'ad') return 'ads';
    if (item?.type === 'event') return 'events';
    if (item?.type === 'deal') return 'deals';
    return 'blog';
  }, [item]);

  const parsedEmbed = useMemo(() => {
    if (!embedCode.trim()) return null;
    return parseSocialEmbed(embedCode.trim(), embedOrientation === 'auto' ? undefined : embedOrientation);
  }, [embedCode, embedOrientation]);

  const { categories } = useCategories(section);

  const activeCategoryObj = useMemo(() => {
    return categories.find(c => c.id === category || c.name.toLowerCase() === category.toLowerCase()) || categories[0] || null;
  }, [categories, category]);

  const availableTertiaryOptions = useMemo(() => {
    return getTertiaryCategories(category, subcategory, categories, section);
  }, [category, subcategory, categories, section]);

  // Contextual labels & hints for 3rd level filter/input
  const tertiaryConfig = useMemo(() => {
    const catName = (activeCategoryObj?.name || '').toLowerCase();
    const catId = (category || '').toLowerCase();
    const subId = (subcategory || '').toLowerCase();

    if (section === 'ads') {
      if (catId.includes('avto') || catName.includes('avto') || subId.includes('vozil') || subId.includes('kolesa') || subId.includes('motor')) {
        return {
          label: '3. stopnja: Znamka / Proizvajalec (npr. Fiat, Volkswagen, BMW, Yamaha...)',
          placeholder: 'Vnesite ali izberite znamko (npr. Fiat)',
        };
      }
      if (catId.includes('nepremicnin') || catName.includes('nepremičnin') || subId.includes('stanovan') || subId.includes('his') || subId.includes('posest')) {
        return {
          label: '3. stopnja: Tip / Velikost nepremičnine (npr. Garsonjera, 2-sobno, Hiša...)',
          placeholder: 'Vnesite ali izberite tip (npr. 2-sobno)',
        };
      }
      if (catId.includes('tehnik') || catName.includes('tehnik') || subId.includes('telefon') || subId.includes('racunal') || subId.includes('tv')) {
        return {
          label: '3. stopnja: Znamka / Proizvajalec (npr. Apple, Samsung, Sony, Bosch...)',
          placeholder: 'Vnesite ali izberite znamko (npr. Apple)',
        };
      }
      return {
        label: '3. stopnja: Znamka / Tip / Pod-raven',
        placeholder: 'Vnesite ali izberite podrobnejšo oznako',
      };
    }

    if (section === 'deals') {
      return {
        label: '3. stopnja: Trgovec / Znamka / Ponudnik (npr. Spar, Hofer, Big Bang, About You...)',
        placeholder: 'Vnesite ali izberite trgovino ali znamko (npr. Spar & Interspar)',
      };
    }

    if (section === 'events') {
      return {
        label: '3. stopnja: Glasbeni žanr / Tip dogodka (npr. Rock & Metal, Pop, Komedija, Sejem...)',
        placeholder: 'Vnesite ali izberite žanr ali tip (npr. Rock & Metal)',
      };
    }

    // Blog posts
    if (catId.includes('turiz') || catName.includes('turiz') || subId.includes('izlet') || subId.includes('biser') || subId.includes('hrib')) {
      return {
        label: '3. stopnja: Destinacija / Lokacija izleta (npr. Bled & Bohinj, Dolina Soče...)',
        placeholder: 'Vnesite ali izberite destinacijo (npr. Bled & Bohinj)',
      };
    }
    if (catId.includes('kulinari') || catName.includes('kulinarik') || subId.includes('recept') || subId.includes('jed')) {
      return {
        label: '3. stopnja: Tip jedi / Recept (npr. Tradicionalne jedi, Slovenska potica...)',
        placeholder: 'Vnesite ali izberite tip jedi ali recept (npr. Slovenska potica)',
      };
    }
    if (catId.includes('tehnolog') || catName.includes('tehnolog') || subId.includes('inteligen') || subId.includes('gadget') || subId.includes('varnost')) {
      return {
        label: '3. stopnja: Tehnologija / AI orodje (npr. ChatGPT, Apple iPhone, Pametni dom...)',
        placeholder: 'Vnesite ali izberite tehnologijo (npr. Umetna inteligenca (AI))',
      };
    }
    if (catId.includes('dom') || catName.includes('dom') || subId.includes('prenov') || subId.includes('diy') || subId.includes('vrt')) {
      return {
        label: '3. stopnja: Tema za dom & vrt (npr. Prenova doma, Sončne elektrarne, DIY...)',
        placeholder: 'Vnesite ali izberite temo doma (npr. Sončne elektrarne)',
      };
    }
    if (catId.includes('financ') || catName.includes('financ') || subId.includes('osebn') || subId.includes('investic') || subId.includes('podjet')) {
      return {
        label: '3. stopnja: Finančna tema / Naložbe (npr. Osebne finance, ETF skladi...)',
        placeholder: 'Vnesite ali izberite finančno temo (npr. Delniški ETF skladi)',
      };
    }
    if (catId.includes('zdravj') || catName.includes('zdravj') || subId.includes('slog') || subId.includes('stres') || subId.includes('zelis')) {
      return {
        label: '3. stopnja: Tema zdravja / Počutje (npr. Zdrav življenjski slog, Domača zelišča...)',
        placeholder: 'Vnesite ali izberite temo zdravja (npr. Domača zelišča)',
      };
    }

    return {
      label: '3. stopnja: Zvrst / Ključna tema / Oznaka',
      placeholder: 'Vnesite ali izberite ključno temo...',
    };
  }, [section, activeCategoryObj, category, subcategory]);

  // Event schedule helper functions
  const handleAddDateSlot = (suggestedDate?: string, prefillTimes?: string[], suggestedLocation?: string) => {
    setEventSchedules(prev => {
      const lastSlot = prev[prev.length - 1];
      let nextDate = suggestedDate || '';
      if (!nextDate && lastSlot?.date) {
        try {
          const d = new Date(lastSlot.date);
          d.setDate(d.getDate() + 1);
          nextDate = d.toISOString().split('T')[0];
        } catch {
          nextDate = '';
        }
      }
      const timesToUse = prefillTimes && prefillTimes.length > 0 
        ? [...prefillTimes]
        : (lastSlot && lastSlot.times.filter(Boolean).length > 0 ? [...lastSlot.times] : ['']);

      return [
        ...prev,
        {
          id: String(Date.now()) + Math.random().toString(36).substring(2, 6),
          date: nextDate,
          times: timesToUse.length > 0 ? timesToUse : [''],
          label: '',
          location: suggestedLocation !== undefined ? suggestedLocation : (lastSlot?.location || ''),
        }
      ];
    });
  };

  const handleRemoveDateSlot = (slotId: string) => {
    setEventSchedules(prev => prev.length <= 1 ? prev : prev.filter(s => s.id !== slotId));
  };

  const handleDateChange = (slotId: string, newDate: string) => {
    setEventSchedules(prev => prev.map(s => s.id === slotId ? { ...s, date: newDate } : s));
  };

  const handleSlotLabelChange = (slotId: string, label: string) => {
    setEventSchedules(prev => prev.map(s => s.id === slotId ? { ...s, label } : s));
  };

  const handleSlotLocationChange = (slotId: string, loc: string) => {
    setEventSchedules(prev => prev.map(s => s.id === slotId ? { ...s, location: loc } : s));
  };

  const handleAddTime = (slotId: string) => {
    setEventSchedules(prev => prev.map(s => s.id === slotId ? { ...s, times: [...s.times, ''] } : s));
  };

  const handleRemoveTime = (slotId: string, timeIdx: number) => {
    setEventSchedules(prev => prev.map(s => {
      if (s.id !== slotId) return s;
      const updated = s.times.filter((_, idx) => idx !== timeIdx);
      return { ...s, times: updated.length > 0 ? updated : [''] };
    }));
  };

  const handleTimeChange = (slotId: string, timeIdx: number, val: string) => {
    setEventSchedules(prev => prev.map(s => {
      if (s.id !== slotId) return s;
      const updated = [...s.times];
      updated[timeIdx] = val;
      return { ...s, times: updated };
    }));
  };

  useEffect(() => {
    if (isOpen && item) {
      const nextItemKey = `${item.type}:${item.id}`;
      if (initializedItemKeyRef.current === nextItemKey) {
        return;
      }
      initializedItemKeyRef.current = nextItemKey;
      setTitle(item.title || '');
      setSubtitle(item.subtitle || '');
      setContent(item.content || '');
      const isDeal = item.type === 'deal' || 
                     item.category === 'deal' || 
                     item.category === 'ugodnosti' || 
                     item.category?.startsWith('deal') ||
                     item.categoryName === 'Ugodnosti' || 
                     item.categoryName === 'Ugodnost';
      const initialCat = isDeal 
        ? (item.category && item.category !== 'blog' && item.category !== 'post' ? item.category : 'deal')
        : (item.category || '');
      setCategory(initialCat);
      setSubcategory(item.subcategory || '');
      setThirdLevelCategory(item.thirdLevelCategory || item.make || '');
      const normalizedStatus = item.status === 'active' ? 'published' : (item.status || 'published');
      setStatus(normalizedStatus as any);
      if (pendingBlobUrlRef.current) {
        try {
          URL.revokeObjectURL(pendingBlobUrlRef.current);
        } catch {
          // ignore
        }
        pendingBlobUrlRef.current = null;
      }
      setPendingImageFile(null);
      setImageUrl(item.imageUrl || '');
      setHasRemovedCoverImage(false);
      setExistingAttachments(Array.isArray(item.attachments) ? item.attachments : []);
      setPendingAttachments([]);
      setUploadProgressMsg('');
      setUploadProgressState(null);
      setPrice(item.price || '');
      setOldPrice(item.oldPrice || '');
      setNewPrice(item.newPrice || '');
      setStartDate(item.startDate || '');
      setExpirationDate(item.expirationDate || '');
      setDiscount(item.discount || '');
      setPromoCode(item.promoCode || '');
      setDealLink(item.dealLink || '');
      setLocation(item.location || '');
      setEventDate(item.eventDate || '');
      setEventTime(item.eventTime || '');

      // Initialize event schedule
      if (item.eventSchedule && item.eventSchedule.length > 0) {
        setEventSchedules(item.eventSchedule.map((s, idx) => ({
          id: String(idx + 1),
          date: s.date || '',
          times: s.times && s.times.length > 0 ? s.times : (s.time ? s.time.split(',').map(t => t.trim()) : ['']),
          label: s.label || '',
          location: s.location || '',
        })));
      } else if (item.eventDates && item.eventDates.length > 0) {
        const timeArr = item.eventTime ? item.eventTime.split(',').map(t => t.trim()) : [''];
        setEventSchedules(item.eventDates.map((d, idx) => ({
          id: String(idx + 1),
          date: d,
          times: [...timeArr],
          label: '',
          location: '',
        })));
      } else {
        const timeArr = item.eventTime ? item.eventTime.split(',').map(t => t.trim()) : [''];
        setEventSchedules([
          { id: '1', date: item.eventDate || '', times: timeArr.length > 0 ? timeArr : [''], label: '', location: '' }
        ]);
      }

      setTicketUrl(item.ticketUrl || '');
      setEmbedCode(item.embedCode || '');
      const initialOrientation = (item as any).embedOrientation || 
        (item.embedCode && (item.embedCode.includes('data-orientation="vertical"') || item.embedCode.includes('data-vertical="true"')) ? 'vertical' :
         item.embedCode && (item.embedCode.includes('data-orientation="horizontal"') || item.embedCode.includes('data-vertical="false"')) ? 'horizontal' : 'auto');
      setEmbedOrientation(initialOrientation);
      const fallbackGenericUrl = !item.externalUrl && isGenericExternalUrl(item.embedCode)
        ? normalizeExternalUrl(item.embedCode || '')
        : '';
      setIsExternalEmbed(Boolean(item.isExternalEmbed || item.externalUrl || fallbackGenericUrl));
      setExternalUrl(item.externalUrl || (item.isExternalEmbed ? item.dealLink || '' : '') || fallbackGenericUrl);
      setSourceName(item.sourceName || '');
      setSourceDomain(item.sourceDomain || '');
      setSourceFavicon(item.sourceFavicon || '');
      setFetchedAt(item.fetchedAt || '');
      setIsQuickFetchingEmbedUrl(false);
      setQuickFetchEmbedError('');
      const rawTags = item.tags;
      const initialTagsStr = Array.isArray(rawTags) 
        ? rawTags.join(', ') 
        : (typeof rawTags === 'string' ? rawTags : '');
      setTagsString(initialTagsStr);
      setRejectionReason(item.rejectionReason || '');
      setErrorMsg('');
      setSuccessMsg('');
    } else if (!isOpen) {
      initializedItemKeyRef.current = null;
      if (pendingBlobUrlRef.current) {
        try {
          URL.revokeObjectURL(pendingBlobUrlRef.current);
        } catch {
          // ignore
        }
        pendingBlobUrlRef.current = null;
        setPendingImageFile(null);
      }
    }
  }, [isOpen, item]);

  useEffect(() => {
    return () => {
      if (pendingBlobUrlRef.current) {
        try {
          URL.revokeObjectURL(pendingBlobUrlRef.current);
        } catch {
          // ignore
        }
        pendingBlobUrlRef.current = null;
      }
    };
  }, []);

  const handleClearEmbed = () => {
    setEmbedCode('');
    setEmbedOrientation('auto');
    setShowEmbedPreview(false);
    setQuickFetchEmbedError('');
  };

  const applyFetchedExternalMeta = (meta: ExternalEmbedMetadata) => {
    setIsExternalEmbed(true);
    setExternalUrl(meta.url);
    setSourceName(meta.siteName);
    setSourceDomain(meta.domain);
    setSourceFavicon(meta.faviconUrl);
    setFetchedAt(meta.fetchedAt);
    if (meta.title && (!meta.partial ? (!title.trim() || title.trim() === item?.title) : !title.trim())) {
      setTitle(meta.title);
    }
    if (meta.description && (!content.trim() || content.trim() === '<p></p>')) {
      const htmlDesc = `<p>${meta.description.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;
      setContent(htmlDesc);
    }
    if (meta.imageUrl) {
      setPendingImageFile(null);
      setImageUrl(meta.imageUrl);
      setHasRemovedCoverImage(false);
    }
    if (item?.type === 'ad') {
      if (meta.price && (!price.trim() || price.trim().toLowerCase() === 'po dogovoru')) setPrice(meta.price);
      if (meta.location && !location.trim()) setLocation(meta.location);
    } else {
      setDealLink(meta.url);
      if (meta.price) setNewPrice(meta.price);
      if (meta.oldPrice) setOldPrice(meta.oldPrice);
      if (meta.discount) setDiscount(meta.discount);
    }
  };

  const handleQuickFetchFromEmbedCode = async () => {
    const raw = embedCode.trim();
    if (!raw || isQuickFetchingEmbedUrl) return;
    setIsQuickFetchingEmbedUrl(true);
    setQuickFetchEmbedError('');
    try {
      const meta = await fetchExternalEmbedUrl(raw);
      applyFetchedExternalMeta(meta);
      if (meta.partial && meta.warning) {
        setQuickFetchEmbedError(meta.warning);
      }
    } catch (err: any) {
      setQuickFetchEmbedError(err?.message || 'Podatkov in fotografij s povezave ni bilo mogoče pridobiti.');
    } finally {
      setIsQuickFetchingEmbedUrl(false);
    }
  };

  const handleAttachmentFilesSelected = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const nextItems: typeof pendingAttachments = [];
    const oversizedNames: string[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      if (file.size > MAX_STORAGE_FILE_BYTES) {
        oversizedNames.push(file.name);
        continue;
      }
      nextItems.push({
        id: `${Date.now()}_edit_att_${i}_${Math.random().toString(36).slice(2, 7)}`,
        file,
        name: file.name,
        size: file.size,
        contentType: file.type || 'application/octet-stream',
      });
    }

    if (oversizedNames.length > 0) {
      setErrorMsg(
        `Naslednje datoteke presegajo omejitev ${Math.round(MAX_STORAGE_FILE_BYTES / (1024 * 1024))} MB: ${oversizedNames.join(', ')}`
      );
    }
    if (nextItems.length > 0) {
      setPendingAttachments(prev => [...prev, ...nextItems]);
    }
    e.target.value = '';
  };

  if (!isOpen || !item) return null;

  const isDeal = item.type === 'deal' || item.category === 'deal' || item.category?.startsWith('deal') || item.categoryName === 'Ugodnosti' || item.categoryName === 'Ugodnost';

  const handleDelete = async () => {
    if (!item) return;
    if (!window.confirm(`Ali ste prepričani, da želite dokončno izbrisati objavo "${item.title}"?`)) {
      return;
    }
    setIsDeleting(true);
    setErrorMsg('');
    try {
      if (item.type === 'ad') {
        await deleteAdInFirestore(item.id);
      } else if (item.type === 'event') {
        await deleteEventInFirestore(item.id);
      } else {
        await deletePostInFirestore(item.id);
      }
      onSaved?.();
      onClose();
    } catch (err: any) {
      console.error('Napaka pri brisanju objave:', err);
      setErrorMsg(err?.message || 'Napaka pri brisanju objave.');
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSave = async (overrideStatus?: 'published' | 'osnutek' | 'pending' | 'rejected') => {
    if (!title.trim()) {
      setErrorMsg('Naslov objave ne sme biti prazen.');
      return;
    }

    setIsSubmitting(true);
    setErrorMsg('');
    setSuccessMsg('');
    setUploadProgressMsg('');
    setUploadProgressState(null);

    const targetStatus = overrideStatus || status;
    const parsedTags = tagsString
      .split(',')
      .map(t => t.replace(/^#/, '').trim())
      .filter(Boolean);

    if (thirdLevelCategory.trim() && !parsedTags.some(t => t.toLowerCase() === thirdLevelCategory.trim().toLowerCase())) {
      parsedTags.push(thirdLevelCategory.trim());
    }

    const subObj = activeCategoryObj?.subcategories?.find(s => s.id === subcategory || s.name.toLowerCase() === subcategory.toLowerCase());
    const resolvedSubName = subObj?.name || (subcategory ? subcategory : undefined);

    let finalEmbedCode: string | undefined = embedCode.trim() || undefined;
    if (finalEmbedCode && finalEmbedCode.includes('<iframe')) {
      if (embedOrientation === 'horizontal') {
        finalEmbedCode = finalEmbedCode
          .replace(/data-vertical=["'][^"']*["']/gi, '')
          .replace(/data-orientation=["'][^"']*["']/gi, '')
          .replace(/<iframe/i, '<iframe data-orientation="horizontal" data-vertical="false"');
      } else if (embedOrientation === 'vertical') {
        finalEmbedCode = finalEmbedCode
          .replace(/data-vertical=["'][^"']*["']/gi, '')
          .replace(/data-orientation=["'][^"']*["']/gi, '')
          .replace(/<iframe/i, '<iframe data-orientation="vertical" data-vertical="true"');
      }
    }
    const finalEmbedOrientation = finalEmbedCode ? (embedOrientation === 'auto' ? undefined : embedOrientation) : undefined;

    const storageFolder = item.type === 'ad'
      ? 'ads'
      : item.type === 'event'
        ? 'events'
        : isDeal
          ? 'posts/deals'
          : 'posts';
    const mediaOwnerId = item.authorId || 'editor';

    try {
      const filesToUpload = pendingAttachments.filter(att => !att.uploadedAttachment);
      const totalUploadCount = (pendingImageFile ? 1 : 0) + filesToUpload.length;
      const totalUploadBytes =
        (pendingImageFile ? pendingImageFile.size : 0) +
        filesToUpload.reduce((sum, att) => sum + (att.size || 0), 0);

      let completedBytes = 0;
      let completedCount = 0;

      const updateEditProgress = (
        currentItemBytes: number,
        pct: number,
        stageLabel: string,
        phase: 'uploading' | 'saving' | 'done' = 'uploading'
      ) => {
        const currentTransferred = Math.round(currentItemBytes * (pct / 100));
        const transferredBytes = Math.min(totalUploadBytes, completedBytes + currentTransferred);
        let overallPercent = 0;
        if (totalUploadBytes > 0) {
          overallPercent = Math.min(100, Math.round((transferredBytes / totalUploadBytes) * 100));
        } else if (totalUploadCount > 0) {
          overallPercent = Math.min(100, Math.round(((completedCount + pct / 100) / totalUploadCount) * 100));
        } else {
          overallPercent = pct;
        }
        setUploadProgressState({
          overallPercent,
          transferredBytes,
          totalBytes: totalUploadBytes,
          stageLabel,
          phase,
        });
      };

      if (totalUploadCount > 0) {
        updateEditProgress(0, 0, 'Pripravljam prenos datotek v Firebase Storage...', 'uploading');
      }

      // 1. Upload replacement cover image if user selected a new local file
      let resolvedImageUrl = imageUrl.trim();
      if (pendingImageFile) {
        const coverStageLabel = `Nalagam naslovno fotografijo (${pendingImageFile.name}) v Firebase Storage...`;
        setUploadProgressMsg('Nalagam naslovno fotografijo v Firebase Storage...');
        updateEditProgress(pendingImageFile.size, 0, coverStageLabel, 'uploading');

        resolvedImageUrl = await uploadImageFileToStorage(pendingImageFile, storageFolder, mediaOwnerId, (pct) => {
          updateEditProgress(pendingImageFile.size, pct, coverStageLabel, 'uploading');
        });
        completedBytes += pendingImageFile.size;
        completedCount++;

        if (pendingBlobUrlRef.current) {
          try {
            URL.revokeObjectURL(pendingBlobUrlRef.current);
          } catch {
            // ignore
          }
          pendingBlobUrlRef.current = null;
        }
        setPendingImageFile(null);
        setImageUrl(resolvedImageUrl);
      }

      // 2. Upload any newly added attachment files to Firebase Storage
      const uploadedAttachments: PostAttachment[] = [];
      let fileIdx = 0;
      const updatedPendingAtts = [...pendingAttachments];

      for (let i = 0; i < updatedPendingAtts.length; i++) {
        const att = updatedPendingAtts[i];
        if (att.uploadedAttachment) {
          uploadedAttachments.push(att.uploadedAttachment);
          continue;
        }
        fileIdx++;
        const attStageLabel = `Nalagam prilogo ${fileIdx} od ${filesToUpload.length}: ${att.name}`;
        setUploadProgressMsg(`Nalagam prilogo ${fileIdx} od ${filesToUpload.length} (${att.name})...`);
        updatedPendingAtts[i] = { ...att, uploadStatus: 'uploading', uploadProgress: 0 };
        setPendingAttachments([...updatedPendingAtts]);
        updateEditProgress(att.size || 0, 0, attStageLabel, 'uploading');

        const uploaded = await uploadAttachmentFileToStorage(att.file, storageFolder, mediaOwnerId, (pct) => {
          updatedPendingAtts[i] = { ...updatedPendingAtts[i], uploadStatus: 'uploading', uploadProgress: pct };
          setPendingAttachments([...updatedPendingAtts]);
          updateEditProgress(att.size || 0, pct, attStageLabel, 'uploading');
        });

        completedBytes += att.size || 0;
        completedCount++;
        updatedPendingAtts[i] = {
          ...updatedPendingAtts[i],
          uploadedAttachment: uploaded,
          uploadStatus: 'done',
          uploadProgress: 100,
        };
        setPendingAttachments([...updatedPendingAtts]);
        uploadedAttachments.push(uploaded);
      }

      const finalAttachments = [...existingAttachments, ...uploadedAttachments];

      // 3. Upload any inline Base64 images in content HTML to Firebase Storage
      let cleanContent = content.trim();
      if (cleanContent.includes('data:')) {
        setUploadProgressMsg('Nalagam vdelane slike iz besedila v Firebase Storage...');
        setUploadProgressState(prev => ({
          overallPercent: prev ? Math.max(prev.overallPercent, 90) : 50,
          transferredBytes: totalUploadBytes,
          totalBytes: totalUploadBytes,
          stageLabel: 'Nalagam vdelane slike iz besedila v Firebase Storage...',
          phase: 'uploading',
        }));
        cleanContent = await replaceDataUrlsInHtmlWithStorage(cleanContent, storageFolder, mediaOwnerId, (pct) => {
          setUploadProgressState({
            overallPercent: totalUploadCount > 0 ? Math.max(90, 90 + Math.round(pct * 0.1)) : pct,
            transferredBytes: totalUploadBytes,
            totalBytes: totalUploadBytes,
            stageLabel: `Nalagam vdelane slike iz besedila v Firebase Storage (${pct}%)...`,
            phase: 'uploading',
          });
        });
      }

      setUploadProgressMsg('Shranjujem spremembe v Firestore...');
      setUploadProgressState(prev => ({
        overallPercent: 100,
        transferredBytes: totalUploadBytes,
        totalBytes: totalUploadBytes,
        stageLabel: 'Prenos v Firebase Storage zaključen ✓ Shranjujem spremembe v Firestore...',
        phase: 'saving',
      }));

      const cleanedResolvedImageUrl = filterRealStoredImages([resolvedImageUrl])[0] || '';
      const skipRichTextLinks = (item.type === 'post' && !isDeal) || item.type === 'event';
      const detectedExternalUrl = resolvePostExternalUrlCandidate(
        {
          externalUrl: externalUrl.trim() || undefined,
          dealLink: item.type === 'deal' ? (dealLink.trim() || undefined) : undefined,
          ticketUrl: item.type === 'event' ? (ticketUrl.trim() || undefined) : undefined,
          embedCode: finalEmbedCode || undefined,
          description: cleanContent,
        },
        {
          includeSocialEmbeds: item.type === 'post' || item.type === 'event',
          skipRichTextLinks,
        }
      );

      let finalIsExternalEmbed = Boolean(isExternalEmbed || detectedExternalUrl);
      let finalExternalUrl =
        (externalUrl.trim() ||
          detectedExternalUrl ||
          (item.type === 'deal' ? dealLink.trim() : '') ||
          '').trim() || undefined;
      let finalSourceName = sourceName.trim() || undefined;
      let finalSourceDomain =
        sourceDomain.trim() || (finalExternalUrl ? extractDomainFromUrl(finalExternalUrl) : undefined);
      let finalSourceFavicon = sourceFavicon.trim() || undefined;
      let finalFetchedAt = fetchedAt || undefined;
      let effectiveCoverImageUrl = cleanedResolvedImageUrl;

      if (!effectiveCoverImageUrl && finalExternalUrl && !hasRemovedCoverImage) {
        try {
          const autoMeta = await fetchExternalEmbedUrl(finalExternalUrl);
          const autoImages = filterRealStoredImages([autoMeta.imageUrl, ...(autoMeta.images || [])]);
          if (autoImages[0]) {
            effectiveCoverImageUrl = autoImages[0];
          }
          finalIsExternalEmbed = true;
          finalExternalUrl = autoMeta.url || finalExternalUrl;
          finalSourceName = finalSourceName || autoMeta.siteName;
          finalSourceDomain = finalSourceDomain || autoMeta.domain;
          finalSourceFavicon = finalSourceFavicon || autoMeta.faviconUrl;
          finalFetchedAt = finalFetchedAt || autoMeta.fetchedAt;
        } catch {
          // Non-blocking: card and detail views will retry client-side
        }
      }

      if (item.type === 'ad') {
        const adStatus = targetStatus === 'published' ? 'active' : targetStatus;
        await updateAdInFirestore(item.id, {
          title: title.trim(),
          subtitle: subtitle.trim() || undefined,
          description: cleanContent,
          category: category.trim() || item.category || 'ostalo',
          categoryName: activeCategoryObj?.name || item.categoryName,
          subcategory: subcategory.trim() || undefined,
          subcategoryName: resolvedSubName,
          make: thirdLevelCategory.trim() || undefined,
          thirdLevelCategory: thirdLevelCategory.trim() || undefined,
          price: price.trim() || 'Po dogovoru',
          location: location.trim() || 'Slovenija',
          imageUrl: effectiveCoverImageUrl,
          ...(hasRemovedCoverImage ? { images: [] } : {}),
          attachments: finalAttachments,
          embedCode: finalEmbedCode,
          embedOrientation: finalEmbedOrientation,
          isExternalEmbed: finalIsExternalEmbed ? true : false,
          externalUrl: finalIsExternalEmbed ? finalExternalUrl : undefined,
          sourceName: finalIsExternalEmbed ? finalSourceName : undefined,
          sourceDomain: finalIsExternalEmbed ? finalSourceDomain : undefined,
          sourceFavicon: finalIsExternalEmbed ? finalSourceFavicon : undefined,
          fetchedAt: finalIsExternalEmbed ? finalFetchedAt : undefined,
          tags: parsedTags,
          status: adStatus as any,
          authorId: item.authorId,
          authorName: item.authorName,
          authorRole: item.authorRole,
          authorAvatar: item.authorAvatar,
          rejectionReason: targetStatus === 'rejected' ? (rejectionReason.trim() || 'Zavrnjeno s strani skrbnika') : undefined,
        });
      } else if (item.type === 'event') {
        const cleanSchedules = eventSchedules
          .filter(s => s.date && s.date.trim())
          .map(s => {
            const cleanTimes = s.times.map(t => t.trim()).filter(Boolean);
            return {
              date: s.date.trim(),
              times: cleanTimes,
              time: cleanTimes.join(', '),
              label: s.label?.trim() || undefined,
              location: s.location?.trim() || undefined,
            };
          })
          .sort((a, b) => a.date.localeCompare(b.date));

        const todayYmd = getTodayYmd();
        const upcomingSlot = cleanSchedules.find(s => s.date >= todayYmd) || cleanSchedules[0];

        const primaryDate = cleanSchedules.length > 0 
          ? (upcomingSlot ? upcomingSlot.date : cleanSchedules[0].date) 
          : (eventDate.trim() || todayYmd);

        const allDates = cleanSchedules.length > 0 
          ? Array.from(new Set(cleanSchedules.map(s => s.date)))
          : (primaryDate ? [primaryDate] : []);

        const allTimes = cleanSchedules.flatMap(s => s.times || []);
        const primaryTime = cleanSchedules.length > 0 
          ? ((upcomingSlot && upcomingSlot.time) || (upcomingSlot && upcomingSlot.times ? upcomingSlot.times.join(', ') : '') || cleanSchedules[0].time || (cleanSchedules[0].times ? cleanSchedules[0].times.join(', ') : '')) 
          : eventTime.trim();

        const slotLocation = upcomingSlot?.location || cleanSchedules.find(s => s.location)?.location;
        const effectiveLocation = location.trim() || slotLocation || 'Slovenija';

        await updateEventInFirestore(item.id, {
          title: title.trim(),
          subtitle: subtitle.trim() || undefined,
          description: cleanContent,
          category: category.trim() || item.category || 'dogodki',
          categoryName: activeCategoryObj?.name || item.categoryName,
          subcategory: subcategory.trim() || undefined,
          subcategoryName: resolvedSubName,
          thirdLevelCategory: thirdLevelCategory.trim() || undefined,
          price: '',
          location: effectiveLocation,
          eventDate: primaryDate,
          eventTime: primaryTime,
          eventDates: allDates,
          eventTimes: allTimes.length > 0 ? allTimes : (primaryTime ? [primaryTime] : undefined),
          eventSchedule: cleanSchedules.length > 0 ? cleanSchedules : undefined,
          ticketUrl: ticketUrl.trim() || '',
          imageUrl: effectiveCoverImageUrl,
          ...(hasRemovedCoverImage ? { images: [] } : {}),
          attachments: finalAttachments,
          embedCode: finalEmbedCode,
          embedOrientation: finalEmbedOrientation,
          isExternalEmbed: finalIsExternalEmbed ? true : false,
          externalUrl: finalIsExternalEmbed ? finalExternalUrl : undefined,
          sourceName: finalIsExternalEmbed ? finalSourceName : undefined,
          sourceDomain: finalIsExternalEmbed ? finalSourceDomain : undefined,
          sourceFavicon: finalIsExternalEmbed ? finalSourceFavicon : undefined,
          fetchedAt: finalIsExternalEmbed ? finalFetchedAt : undefined,
          tags: parsedTags,
          status: targetStatus as any,
          authorId: item.authorId,
          authorName: item.authorName,
          authorRole: item.authorRole,
          authorAvatar: item.authorAvatar,
          rejectionReason: targetStatus === 'rejected' ? (rejectionReason.trim() || 'Zavrnjeno s strani skrbnika') : undefined,
        });
      } else {
        // Post or Deal
        const isDealPost = item.type === 'deal' || 
                       item.category === 'deal' || 
                       item.category === 'ugodnosti' || 
                       item.category?.startsWith('deal') || 
                       item.categoryName === 'Ugodnosti' || 
                       item.categoryName === 'Ugodnost' ||
                       Boolean(item.price && !item.eventDate);

        // STRICT REQUIREMENT: The edited post must always stay in same original category
        const cleanedCat = category.trim();
        const preservedCategory = isDealPost
          ? (cleanedCat && cleanedCat !== 'blog' && cleanedCat !== 'post' && cleanedCat !== 'splosno' ? cleanedCat : (item.category && item.category !== 'blog' && item.category !== 'post' ? item.category : 'deal'))
          : (cleanedCat && cleanedCat !== 'splosno' ? cleanedCat : (item.category || 'splosno'));

        const preservedCategoryName = isDealPost
          ? (item.categoryName && item.categoryName !== 'Blog' ? item.categoryName : 'Ugodnosti')
          : item.categoryName;

        await updatePostInFirestore(item.id, {
          title: title.replace(/^\[Ugodnost\]\s*/i, '').trim(),
          subtitle: subtitle.trim() || undefined,
          content: cleanContent,
          category: preservedCategory,
          categoryName: preservedCategoryName,
          subcategory: subcategory.trim() || undefined,
          subcategoryName: resolvedSubName,
          make: thirdLevelCategory.trim() || undefined,
          thirdLevelCategory: thirdLevelCategory.trim() || undefined,
          price: isDealPost ? (newPrice.trim() || price.trim() || item.price || '') : (price.trim() || item.price || ''),
          oldPrice: isDealPost ? (oldPrice.trim() || undefined) : undefined,
          newPrice: isDealPost ? (newPrice.trim() || undefined) : undefined,
          startDate: isDealPost ? (startDate.trim() || undefined) : undefined,
          expirationDate: isDealPost ? (expirationDate.trim() || undefined) : undefined,
          discount: isDealPost ? (discount.trim() || undefined) : undefined,
          promoCode: isDealPost ? (promoCode.trim() || undefined) : undefined,
          dealLink: isDealPost ? (dealLink.trim() || (finalIsExternalEmbed ? finalExternalUrl : undefined)) : undefined,
          location: isDealPost ? location.trim() : (location.trim() || item.location || ''),
          imageUrl: effectiveCoverImageUrl,
          images: effectiveCoverImageUrl
            ? (Array.isArray(item.images) && item.images.length > 1 && !hasRemovedCoverImage
                ? [effectiveCoverImageUrl, ...item.images.slice(1).filter(img => img && img !== item.imageUrl)]
                : [effectiveCoverImageUrl])
            : [],
          attachments: finalAttachments,
          embedCode: finalEmbedCode,
          embedOrientation: finalEmbedOrientation,
          isExternalEmbed: finalIsExternalEmbed ? true : false,
          externalUrl: finalIsExternalEmbed ? finalExternalUrl : undefined,
          sourceName: finalIsExternalEmbed ? finalSourceName : undefined,
          sourceDomain: finalIsExternalEmbed ? finalSourceDomain : undefined,
          sourceFavicon: finalIsExternalEmbed ? finalSourceFavicon : undefined,
          fetchedAt: finalIsExternalEmbed ? finalFetchedAt : undefined,
          tags: parsedTags,
          status: targetStatus as any,
          authorId: item.authorId,
          authorName: item.authorName,
          authorRole: item.authorRole,
          authorAvatar: item.authorAvatar,
          rejectionReason: targetStatus === 'rejected' ? (rejectionReason.trim() || 'Zavrnjeno s strani skrbnika') : undefined,
        });
      }

      setUploadProgressState(prev =>
        prev
          ? {
              ...prev,
              overallPercent: 100,
              transferredBytes: prev.totalBytes,
              stageLabel: 'Spremembe in vse datoteke so uspešno shranjene ✓',
              phase: 'done',
            }
          : null
      );
      setSuccessMsg('Spremembe so bile uspešno shranjene!');
      onSaved?.();
      setTimeout(() => {
        onClose();
      }, 700);
    } catch (err: any) {
      console.error('Error updating post in Firestore:', err);
      setUploadProgressState(null);
      const msg = err instanceof Error ? err.message : String(err);
      if (msg.includes('exceeds the maximum allowed size') || msg.includes('največjo dovoljeno velikost')) {
        setErrorMsg(
          `Velikost besedilnega dela objave presega dovoljeno mejo (${formatBytesSlovenian(MAX_ALLOWED_POST_BYTES)}). Prosimo, skrajšajte besedilo.`
        );
      } else {
        setErrorMsg(err?.message || 'Napaka pri shranjevanju v bazo.');
      }
    } finally {
      setUploadProgressMsg('');
      setIsSubmitting(false);
    }
  };

  const getTypeLabel = (type: EditableItemType) => {
    switch (type) {
      case 'ad': return 'Mali oglas';
      case 'deal': return 'Ugodnost';
      case 'event': return 'Dogodek';
      case 'post':
      default: return 'Članek / Objava';
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="edit-post-modal-title"
      className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs flex items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div 
        className="bg-surface-container-lowest rounded-2xl max-w-2xl w-full shadow-2xl p-space-lg flex flex-col gap-4 max-h-[92vh] overflow-y-auto border border-surface-container/60"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-surface-container-low pb-3">
          <div className="flex items-center gap-2.5">
            <div>
              <h2 id="edit-post-modal-title" className="font-headline-sm text-lg font-bold text-on-surface flex items-center gap-2">
                <span>Urejanje objave</span>
                <span className="text-xs px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-semibold">
                  {getTypeLabel(item.type)}
                </span>
              </h2>
              <p className="text-xs text-outline">
                Avtor: <strong className="text-on-surface">{item.authorName}</strong> {item.authorRole && `(${item.authorRole})`}
              </p>
            </div>
          </div>
          <button 
            type="button"
            onClick={onClose}
            aria-label="Zapri urejanje objave"
            className="p-1.5 rounded-lg hover:bg-surface-container text-outline hover:text-on-surface transition-colors cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* Feedback alerts */}
        {errorMsg && (
          <div className="p-3 rounded-xl bg-error/10 border border-error/20 text-error text-xs flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}
        {successMsg && (
          <div className="p-3 rounded-xl bg-secondary/10 border border-secondary/20 text-secondary text-xs flex items-center gap-2 font-bold">
            <CheckCircle className="w-4 h-4 shrink-0" />
            <span>{successMsg}</span>
          </div>
        )}

        {/* Form fields */}
        <div className="flex flex-col gap-4 text-xs">
          {/* Original author indicator */}
          <div className="px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container/70 flex items-center justify-between text-[11px]">
            <div className="flex items-center gap-2">
              <span className="font-bold text-primary">{item.authorName || 'Uporabnik'}</span>
              {item.authorRole && (
                <span className="text-[10px] text-on-surface-variant bg-surface-container px-1.5 py-0.5 rounded">
                  {item.authorRole}
                </span>
              )}
            </div>
            <span className="text-[10px] text-outline font-medium italic">
              Avtor ostaja nespremenjen
            </span>
          </div>

          {/* Promotion / Featured Status Banner */}
          <div className="p-3.5 rounded-xl bg-gradient-to-r from-amber-500/10 via-amber-500/5 to-transparent border border-amber-500/30 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="p-2 rounded-lg bg-amber-500/20 text-amber-600 dark:text-amber-400 shrink-0">
                <Sparkles className="w-4 h-4" />
              </div>
              <div className="flex flex-col min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-xs text-on-surface">Izpostavljenost objave</span>
                  {item.isPromoted ? (
                    <PromotedBadge type={item.promotionBadgeType || item.promotion?.badgeType || 'PROMO'} size="sm" />
                  ) : (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-surface-container text-outline font-medium">
                      Navadna objava
                    </span>
                  )}
                </div>
                <p className="text-[11px] text-outline truncate">
                  {item.isPromoted && item.promotedUntil
                    ? `Aktivno do: ${new Date(item.promotedUntil).toLocaleDateString('sl-SI')}`
                    : 'Izpostavite objavo na vrhu seznama z značko PROMO ali OGLAS.'}
                </p>
              </div>
            </div>
            {onOpenPromotion && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenPromotion(item);
                }}
                className="px-3 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-600 text-amber-950 font-bold text-xs shrink-0 transition-colors shadow-2xs flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{item.isPromoted ? 'Uredi promocijo' : 'Nastavi PROMO'}</span>
              </button>
            )}
          </div>

          {/* Status selection */}
          <div className="bg-surface-container-low p-3.5 rounded-xl border border-surface-container/60 flex flex-col gap-2">
            <label className="font-label-caps uppercase font-bold text-on-surface">Status objave</label>
            <div className={`grid gap-2 ${(item.type === 'post' || status === 'osnutek') ? 'grid-cols-3' : 'grid-cols-2'}`}>
              <button
                type="button"
                onClick={() => setStatus('published')}
                className={`py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  status === 'published' || status === 'active'
                    ? 'bg-secondary text-on-secondary shadow-xs'
                    : 'bg-surface-container-lowest text-on-surface-variant border border-surface-container hover:bg-surface-container'
                }`}
              >
                <Check className="w-3.5 h-3.5" />
                <span>Objavljeno (Aktivno)</span>
              </button>
              {(item.type === 'post' || status === 'osnutek') && (
                <button
                  type="button"
                  onClick={() => setStatus('osnutek')}
                  className={`py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                    status === 'osnutek'
                      ? 'bg-amber-500 text-amber-950 shadow-xs'
                      : 'bg-surface-container-lowest text-on-surface-variant border border-surface-container hover:bg-surface-container'
                  }`}
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>Osnutek</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setStatus('rejected')}
                className={`py-2 px-3 rounded-lg font-bold text-xs flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                  status === 'rejected'
                    ? 'bg-error text-on-error shadow-xs'
                    : 'bg-surface-container-lowest text-on-surface-variant border border-surface-container hover:bg-surface-container'
                }`}
              >
                <Ban className="w-3.5 h-3.5" />
                <span>Zavrnjeno / Umaknjeno</span>
              </button>
            </div>

            {status === 'rejected' && (
              <div className="flex flex-col gap-1 mt-1">
                <label htmlFor="edit-rejection-reason" className="text-[11px] text-error font-medium">Razlog za umik/zavrnitev (viden avtorju):</label>
                <input
                  id="edit-rejection-reason"
                  type="text"
                  value={rejectionReason}
                  onChange={e => setRejectionReason(e.target.value)}
                  placeholder="Npr. vsebina krši pravila skupnosti ali je neustrezna"
                  className="w-full px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-error/30 text-xs text-on-surface outline-none focus:border-error"
                />
              </div>
            )}
          </div>

          {(item.type === 'ad' || isDeal) && (
            <ExternalEmbedFetcherBox
              modeLabel={item.type === 'ad' ? 'ad' : 'deal'}
              externalUrl={externalUrl}
              sourceName={sourceName}
              sourceDomain={sourceDomain}
              sourceFavicon={sourceFavicon}
              isExternalEmbed={isExternalEmbed}
              onFetched={(meta: ExternalEmbedMetadata) => {
                setIsExternalEmbed(true);
                setExternalUrl(meta.url);
                setSourceName(meta.siteName);
                setSourceDomain(meta.domain);
                setSourceFavicon(meta.faviconUrl);
                setFetchedAt(meta.fetchedAt);
                if (meta.title) setTitle(meta.title);
                if (meta.description) {
                  const htmlDesc = `<p>${meta.description.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')}</p>`;
                  setContent(htmlDesc);
                }
                if (meta.imageUrl) {
                  setPendingImageFile(null);
                  setImageUrl(meta.imageUrl);
                }
                if (item.type === 'ad') {
                  if (meta.price) setPrice(meta.price);
                  if (meta.location && !location.trim()) setLocation(meta.location);
                } else {
                  setDealLink(meta.url);
                  if (meta.price) setNewPrice(meta.price);
                  if (meta.oldPrice) setOldPrice(meta.oldPrice);
                  if (meta.discount) setDiscount(meta.discount);
                }
              }}
              onClearExternal={() => {
                setIsExternalEmbed(false);
                setExternalUrl('');
                setSourceName('');
                setSourceDomain('');
                setSourceFavicon('');
                setFetchedAt('');
              }}
            />
          )}

          {/* Title */}
          <div className="flex flex-col gap-1.5">
            <label htmlFor="edit-post-title" className="font-label-caps uppercase font-semibold text-outline">Naslov objave</label>
            <input
              id="edit-post-title"
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container font-body-sm text-sm text-on-surface outline-none focus:border-primary"
              placeholder="Naslov..."
              required
            />
          </div>

          {/* Subtitle (H2) - Optional */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-post-subtitle" className="font-label-caps uppercase font-semibold text-outline">Podnaslov (H2)</label>
              <span className="text-[11px] text-outline font-normal">Izbirno</span>
            </div>
            <input
              id="edit-post-subtitle"
              type="text"
              value={subtitle}
              onChange={e => setSubtitle(e.target.value)}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container font-body-sm text-sm text-on-surface outline-none focus:border-primary"
              placeholder="Podnaslov objave (izbirno)..."
            />
          </div>

          {/* 3-LEVEL DYNAMIC CATEGORIZATION BLOCK */}
          <div className="p-3.5 bg-surface-container-low/70 rounded-xl border border-surface-container flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-surface-container/60 pb-2">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary" aria-hidden="true" />
                <span className="text-xs font-bold text-on-surface">
                  3-stopenjska kategorizacija objave
                </span>
              </div>
              <span className="text-[10px] text-outline font-medium">
                Sekcija: {section === 'ads' ? 'Mali oglasi' : section === 'events' ? 'Dogodki' : section === 'deals' ? 'Akcije' : 'Blog'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {/* 1. stopnja: Category Select */}
              <div className="flex flex-col gap-1">
                <label htmlFor="edit-post-category" className="text-xs font-semibold text-on-surface-variant flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    <span>1. Glavna kategorija *</span>
                  </span>
                  <span className="text-[10px] font-mono bg-primary/10 text-primary px-1.5 py-0.2 rounded font-semibold">Značka</span>
                </label>
                <select
                  id="edit-post-category"
                  value={category}
                  onChange={e => {
                    const newCat = e.target.value;
                    setCategory(newCat);
                    const catObj = categories.find(c => c.id === newCat);
                    if (catObj && catObj.subcategories && catObj.subcategories.length > 0) {
                      setSubcategory(catObj.subcategories[0].id);
                    } else {
                      setSubcategory('');
                    }
                    setThirdLevelCategory('');
                  }}
                  className="bg-surface-container-lowest px-3 py-2 rounded-lg text-xs font-semibold text-on-surface border border-surface-container focus:outline-none focus:border-primary cursor-pointer"
                >
                  {categories.map(cat => (
                    <option key={cat.id} value={cat.id}>
                      {cat.icon || '📁'} {cat.name}
                    </option>
                  ))}
                  {/* Custom category fallback */}
                  {category && !categories.some(c => c.id === category) && (
                    <option value={category}>{category}</option>
                  )}
                </select>
              </div>

              {/* 2. stopnja: Subcategory Select */}
              <div className="flex flex-col gap-1">
                <label htmlFor="edit-post-subcategory" className="text-xs font-semibold text-on-surface-variant flex items-center justify-between">
                  <span className="flex items-center gap-1.5">
                    <Tag className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    <span>2. Podkategorija</span>
                  </span>
                  <span className="text-[10px] text-outline">1. spustni filter</span>
                </label>
                <select
                  id="edit-post-subcategory"
                  value={subcategory}
                  onChange={e => {
                    setSubcategory(e.target.value);
                    setThirdLevelCategory('');
                  }}
                  disabled={!activeCategoryObj || !activeCategoryObj.subcategories || activeCategoryObj.subcategories.length === 0}
                  className="bg-surface-container-lowest px-3 py-2 rounded-lg text-xs font-semibold text-on-surface border border-surface-container focus:outline-none focus:border-primary cursor-pointer disabled:opacity-50"
                >
                  {(!activeCategoryObj?.subcategories || activeCategoryObj.subcategories.length === 0) ? (
                    <option value="">(Brez podkategorij)</option>
                  ) : (
                    activeCategoryObj.subcategories.map(sub => (
                      <option key={sub.id} value={sub.id}>
                        {sub.name}
                      </option>
                    ))
                  )}
                  {subcategory && activeCategoryObj?.subcategories && !activeCategoryObj.subcategories.some(s => s.id === subcategory) && (
                    <option value={subcategory}>{subcategory}</option>
                  )}
                </select>
              </div>
            </div>

            {/* 3. stopnja: Znamka / Tip / Trgovec / Žanr / Destinacija (Combobox & Quick Select Chips) */}
            <div className="flex flex-col gap-1.5 pt-2 border-t border-surface-container/60">
              <label htmlFor="edit-post-tertiary" className="text-xs font-semibold text-on-surface-variant flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-primary font-bold">
                  <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>{tertiaryConfig.label}</span>
                </span>
                <span className="text-[10px] text-outline">2. spustni filter</span>
              </label>

              <div className="relative">
                <input
                  id="edit-post-tertiary"
                  type="text"
                  list="edit-tertiary-options-datalist"
                  value={thirdLevelCategory}
                  onChange={e => setThirdLevelCategory(e.target.value)}
                  placeholder={tertiaryConfig.placeholder}
                  className="w-full bg-surface-container-lowest px-3 py-2 rounded-lg text-xs font-medium text-on-surface border border-surface-container focus:outline-none focus:border-primary placeholder:text-outline"
                />
                {thirdLevelCategory && (
                  <button
                    type="button"
                    onClick={() => setThirdLevelCategory('')}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface p-0.5"
                    aria-label="Počisti izbiro"
                    title="Počisti"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                  </button>
                )}
                <datalist id="edit-tertiary-options-datalist">
                  {availableTertiaryOptions.map(opt => (
                    <option key={opt} value={opt} />
                  ))}
                </datalist>
              </div>

              {/* Quick-select chips based on admin dashboard configuration */}
              {availableTertiaryOptions.length > 0 && (
                <div className="flex flex-col gap-1 pt-1">
                  <span className="text-[10px] text-outline font-medium">
                    Hitra izbira med možnostmi iz administracije:
                  </span>
                  <div className="flex items-center gap-1.5 flex-wrap max-h-20 overflow-y-auto pr-1">
                    {availableTertiaryOptions.map(opt => {
                      const isSelected = thirdLevelCategory.trim().toLowerCase() === opt.trim().toLowerCase();
                      return (
                        <button
                          key={opt}
                          type="button"
                          onClick={() => setThirdLevelCategory(isSelected ? '' : opt)}
                          className={`text-[11px] px-2.5 py-0.5 rounded-lg border transition-all cursor-pointer ${
                            isSelected
                              ? 'bg-primary text-on-primary border-primary font-bold shadow-xs'
                              : 'bg-surface-container-lowest text-on-surface-variant hover:text-on-surface hover:bg-surface-container border-surface-container/70'
                          }`}
                        >
                          {opt}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* Price or Deal indicator (not shown for events) */}
          {item.type !== 'event' && (
            <div className="grid grid-cols-1 gap-3">
              {isDeal ? (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="edit-deal-main-price" className="font-label-caps uppercase font-semibold text-outline">Glavna cena / Popust</label>
                  <input
                    id="edit-deal-main-price"
                    type="text"
                    value={newPrice || price}
                    onChange={e => {
                      setNewPrice(e.target.value);
                      setPrice(e.target.value);
                    }}
                    placeholder="Npr. 69,90 € ali -30%"
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary font-bold text-secondary"
                  />
                </div>
              ) : (
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="edit-ad-price" className="font-label-caps uppercase font-semibold text-outline">Cena</label>
                  <input
                    id="edit-ad-price"
                    type="text"
                    value={price}
                    onChange={e => setPrice(e.target.value)}
                    placeholder="Npr. 250 € ali Po dogovoru"
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
                  />
                </div>
              )}
            </div>
          )}

          {/* Deal-specific extra fields: Old price, New price, Expiration date, Discount, Promo code */}
          {isDeal && (
            <div className="flex flex-col gap-3 p-3.5 rounded-xl bg-surface-container-low/60 border border-surface-container">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-secondary" aria-hidden="true" />
                  <span>Podrobnosti ugodnosti (Ugodnosti & Popusti)</span>
                </span>
                <span className="text-[10px] text-outline font-semibold">Cene in veljavnost</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-old-price" className="text-xs font-semibold text-outline flex items-center gap-1">
                    <span className="line-through">Stara cena</span>
                  </label>
                  <input
                    id="edit-old-price"
                    type="text"
                    value={oldPrice}
                    onChange={e => setOldPrice(e.target.value)}
                    placeholder="Npr. 99,90 €"
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
                  />
                  <span className="text-[10px] text-outline">Prejšnja cena</span>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-new-price" className="text-xs font-semibold text-secondary flex items-center gap-1">
                    <TrendingDown className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Nova cena</span>
                  </label>
                  <input
                    id="edit-new-price"
                    type="text"
                    value={newPrice}
                    onChange={e => {
                      setNewPrice(e.target.value);
                      if (!price) setPrice(e.target.value);
                    }}
                    placeholder="Npr. 69,90 € (neobvezno)"
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary font-bold"
                  />
                  <span className="text-[10px] text-outline">Znižana cena</span>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-start-date" className="text-xs font-semibold text-on-surface-variant flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    <span>Datum začetka akcije (Start date)</span>
                  </label>
                  <input
                    id="edit-start-date"
                    type="date"
                    value={startDate}
                    onChange={e => setStartDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
                  />
                  <span className="text-[10px] text-outline">
                    {startDate ? `Začetek: ${new Date(startDate).toLocaleDateString('sl-SI')}` : 'Od kdaj velja (neobvezno)'}
                  </span>
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-expiration-date" className="text-xs font-semibold text-on-surface-variant flex items-center gap-1">
                    <Calendar className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    <span>Datum poteka akcije (Expiration date)</span>
                  </label>
                  <input
                    id="edit-expiration-date"
                    type="date"
                    value={expirationDate}
                    onChange={e => setExpirationDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
                  />
                  <span className="text-[10px] text-outline">
                    {expirationDate ? `Do: ${new Date(expirationDate).toLocaleDateString('sl-SI')}` : 'Do kdaj velja (neobvezno)'}
                  </span>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-1 border-t border-surface-container/60">
                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-discount" className="text-xs font-semibold text-outline flex items-center gap-1">
                    <Percent className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                    <span>Popust (% ali opis)</span>
                  </label>
                  <input
                    id="edit-discount"
                    type="text"
                    value={discount}
                    onChange={e => setDiscount(e.target.value)}
                    placeholder="Npr. -30%"
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-promo-code" className="text-xs font-semibold text-outline">Koda kupona</label>
                  <input
                    id="edit-promo-code"
                    type="text"
                    value={promoCode}
                    onChange={e => setPromoCode(e.target.value.toUpperCase())}
                    placeholder="POMLAD30"
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs font-mono font-bold text-primary uppercase outline-none focus:border-primary"
                  />
                </div>

                <div className="flex flex-col gap-1">
                  <label htmlFor="edit-deal-link" className="text-xs font-semibold text-outline">Povezava do ponudbe</label>
                  <input
                    id="edit-deal-link"
                    type="url"
                    value={dealLink}
                    onChange={e => setDealLink(e.target.value)}
                    placeholder="https://..."
                    className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
                  />
                </div>
              </div>
            </div>
          )}

          {/* Event-specific schedule builder */}
          {item.type === 'event' && (
            <div className="flex flex-col gap-3 p-3.5 rounded-xl bg-surface-container-low/60 border border-surface-container">
              <div className="flex items-center justify-between pb-2 border-b border-surface-container/60">
                <div className="flex items-center gap-2">
                  <div className="w-8 h-8 rounded-lg bg-primary/10 text-primary flex items-center justify-center shrink-0">
                    <CalendarDays className="w-4 h-4" aria-hidden="true" />
                  </div>
                  <div>
                    <h3 className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                      <span>Termini, ure & lokacije dogodka</span>
                      {eventSchedules.length > 1 && (
                        <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-primary/10 text-primary">
                          {eventSchedules.length} terminov
                        </span>
                      )}
                    </h3>
                    <p className="text-[11px] text-outline">
                      Vnesite več datumov, različne lokacije/mesta (npr. gledališka predstava v različnih mestih) ali več ur na isti dan.
                    </p>
                  </div>
                </div>
              </div>

              {/* Dynamic list of date & time slots */}
              <div className="flex flex-col gap-3">
                {eventSchedules.map((slot, sIdx) => (
                  <div 
                    key={slot.id} 
                    className="p-3 rounded-xl bg-surface-container-lowest border border-surface-container/80 flex flex-col gap-2.5 relative shadow-xs"
                  >
                    <div className="flex items-center justify-between border-b border-surface-container/40 pb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-primary/15 text-primary text-[10px] font-bold flex items-center justify-center">
                          {sIdx + 1}
                        </span>
                        <span className="text-xs font-bold text-on-surface">
                          {eventSchedules.length > 1 ? `Termin ${sIdx + 1}` : 'Datum in ura dogodka'}
                        </span>
                        {slot.date && (
                          <span className="text-[11px] font-medium text-outline">
                            ({new Date(slot.date).toLocaleDateString('sl-SI', { weekday: 'short', day: 'numeric', month: 'short' })})
                          </span>
                        )}
                      </div>

                      {eventSchedules.length > 1 && (
                        <button
                          type="button"
                          onClick={() => handleRemoveDateSlot(slot.id)}
                          className="p-1 rounded-lg text-outline hover:text-error hover:bg-error/10 transition-colors text-xs flex items-center gap-1 cursor-pointer"
                          title="Odstrani ta datum"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span className="text-[11px] hidden sm:inline">Odstrani</span>
                        </button>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="flex flex-col gap-1">
                        <label htmlFor={`edit-slot-date-${slot.id}`} className="text-[11px] font-semibold text-on-surface-variant flex items-center gap-1">
                          <Calendar className="w-3 h-3 text-primary" aria-hidden="true" />
                          <span>Datum *</span>
                        </label>
                        <input 
                          id={`edit-slot-date-${slot.id}`}
                          type="date" 
                          value={slot.date}
                          onChange={e => handleDateChange(slot.id, e.target.value)}
                          className="w-full bg-surface-container-low px-3 py-2 rounded-lg font-body-sm text-xs text-on-surface focus:outline-none focus:border-primary border border-surface-container transition-colors" 
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label htmlFor={`edit-slot-label-${slot.id}`} className="text-[11px] font-semibold text-outline flex items-center gap-1">
                          <Tag className="w-3 h-3" aria-hidden="true" />
                          <span>Opis termina (neobvezno)</span>
                        </label>
                        <input 
                          id={`edit-slot-label-${slot.id}`}
                          type="text" 
                          value={slot.label || ''}
                          onChange={e => handleSlotLabelChange(slot.id, e.target.value)}
                          placeholder="npr. Predpremiera, Dopoldan..."
                          className="w-full bg-surface-container-low px-3 py-2 rounded-lg font-body-sm text-xs text-on-surface focus:outline-none focus:border-primary border border-surface-container transition-colors" 
                        />
                      </div>

                      {/* Slot Location Input for different towns/venues */}
                      <div className="flex flex-col gap-1 sm:col-span-2">
                        <div className="flex items-center justify-between">
                          <label htmlFor={`edit-slot-loc-${slot.id}`} className="text-[11px] font-semibold text-on-surface-variant flex items-center gap-1">
                            <MapPin className="w-3 h-3 text-secondary" aria-hidden="true" />
                            <span>Lokacija / Mesto za ta datum (neobvezno)</span>
                          </label>
                          {location && (
                            <button
                              type="button"
                              onClick={() => handleSlotLocationChange(slot.id, location)}
                              className="text-[10px] text-primary hover:underline cursor-pointer"
                              title="Kopiraj glavno lokacijo dogodka"
                            >
                              Uporabi glavno: {location}
                            </button>
                          )}
                        </div>
                        <input 
                          id={`edit-slot-loc-${slot.id}`}
                          type="text" 
                          value={slot.location || ''}
                          onChange={e => handleSlotLocationChange(slot.id, e.target.value)}
                          placeholder={location ? `Privzeta lokacija: ${location}` : "npr. Cankarjev dom Ljubljana ali SNG Maribor ali Celje"}
                          className="w-full bg-surface-container-low px-3 py-2 rounded-lg font-body-sm text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary border border-surface-container transition-colors" 
                        />
                      </div>
                    </div>

                    {/* Hours */}
                    <div className="flex flex-col gap-1.5 pt-1">
                      <div className="flex items-center justify-between">
                        <span className="text-[11px] font-semibold text-on-surface-variant flex items-center gap-1">
                          <Clock className="w-3 h-3 text-primary" aria-hidden="true" />
                          <span>Ure na ta dan (24h format):</span>
                        </span>
                        <button
                          type="button"
                          onClick={() => handleAddTime(slot.id)}
                          className="text-[11px] font-semibold text-primary hover:text-primary/80 flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" aria-hidden="true" />
                          <span>Dodaj še eno uro</span>
                        </button>
                      </div>

                      <div className="flex items-center gap-2 flex-wrap">
                        {slot.times.map((t, tIdx) => (
                          <div key={tIdx} className="flex items-center gap-1 bg-surface-container-low p-1 rounded-lg border border-surface-container">
                            <input 
                              type="time" 
                              step="60"
                              aria-label={`Ura ${tIdx + 1} za termin ${sIdx + 1}`}
                              value={t}
                              onChange={e => handleTimeChange(slot.id, tIdx, e.target.value)}
                              placeholder="20:00"
                              className="bg-transparent px-2 py-1 font-mono text-xs text-on-surface focus:outline-none w-24" 
                            />
                            {slot.times.length > 1 && (
                              <button
                                type="button"
                                onClick={() => handleRemoveTime(slot.id, tIdx)}
                                className="p-1 rounded text-outline hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                                aria-label="Odstrani to uro"
                                title="Odstrani to uro"
                              >
                                <X className="w-3 h-3" aria-hidden="true" />
                              </button>
                            )}
                          </div>
                        ))}

                        <button
                          type="button"
                          onClick={() => handleAddTime(slot.id)}
                          className="px-2.5 py-1.5 rounded-lg border border-dashed border-primary/40 hover:border-primary hover:bg-primary/5 text-primary text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>+ Ura</span>
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Action buttons */}
              <div className="flex flex-col sm:flex-row items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => handleAddDateSlot()}
                  className="w-full sm:w-auto px-4 py-2 rounded-xl bg-primary/10 hover:bg-primary/20 text-primary font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Dodaj nov datum / ponovitev dogodka</span>
                </button>

                {eventSchedules[eventSchedules.length - 1]?.date && (
                  <button
                    type="button"
                    onClick={() => {
                      const last = eventSchedules[eventSchedules.length - 1];
                      try {
                        const d = new Date(last.date);
                        d.setDate(d.getDate() + 1);
                        handleAddDateSlot(d.toISOString().split('T')[0], last.times);
                      } catch {
                        handleAddDateSlot();
                      }
                    }}
                    className="w-full sm:w-auto px-3 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface font-semibold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                    title="Dodaj naslednji koledarski dan"
                  >
                    <Copy className="w-3.5 h-3.5 text-outline" />
                    <span>+ Ponovi naslednji dan (+1 dan)</span>
                  </button>
                )}
              </div>

              {/* Ticket URL */}
              <div className="flex flex-col gap-1.5 pt-2 border-t border-surface-container/60">
                <label htmlFor="edit-ticket-url" className="text-xs font-semibold text-on-surface-variant flex items-center gap-1.5">
                  <Tag className="w-3.5 h-3.5 text-amber-500" aria-hidden="true" />
                  <span>Povezava za nakup vstopnic (opcijsko)</span>
                </label>
                <input
                  id="edit-ticket-url"
                  type="url"
                  value={ticketUrl}
                  onChange={e => setTicketUrl(e.target.value)}
                  placeholder="https://mojekarte.si/... ali eventim.si"
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
                />
              </div>
            </div>
          )}

          {/* Location */}
          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-post-location" className="font-label-caps uppercase font-semibold text-outline">
                {isDeal ? 'Lokacija (neobvezno – za spletne ugodnosti pustite prazno)' : 'Lokacija (opcijsko)'}
              </label>
              {isDeal && location.trim() && (
                <button
                  type="button"
                  onClick={() => setLocation('')}
                  className="text-[10px] text-primary hover:underline cursor-pointer"
                >
                  Počisti lokacijo (spletna ugodnost)
                </button>
              )}
            </div>
            <input
              id="edit-post-location"
              type="text"
              value={location}
              onChange={e => setLocation(e.target.value)}
              placeholder={isDeal ? "Pustite prazno za spletne ugodnosti ali vnesite kraj (npr. Ljubljana)" : "Npr. Ljubljana, Maribor, Celje..."}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
            />
          </div>

          {/* Tags (Oznake) */}
          <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-surface-container-low/60 border border-surface-container">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-post-tags" className="font-label-caps uppercase font-semibold text-outline flex items-center gap-1.5">
                <Tag className="w-3.5 h-3.5 text-primary" aria-hidden="true" />
                <span>Oznake (Tagi) & Ključne besede</span>
              </label>
              <span className="text-[10px] text-outline font-medium">Ločite z vejico (npr. novice, popusti, tehnika)</span>
            </div>
            <input
              id="edit-post-tags"
              type="text"
              value={tagsString}
              onChange={e => setTagsString(e.target.value)}
              placeholder="npr. slovenija, novica, izlet, kulinarika, ugodno"
              className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
            />
            {/* Live tag badges preview */}
            {tagsString.split(',').map(t => t.replace(/^#/, '').trim()).filter(Boolean).length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-surface-container/40">
                <span className="text-[10px] text-outline font-semibold">Predogled oznak:</span>
                {tagsString.split(',').map(t => t.replace(/^#/, '').trim()).filter(Boolean).map((tag, idx) => (
                  <span
                    key={`tag-pill-${idx}`}
                    className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-primary/10 text-primary border border-primary/20 text-[11px] font-semibold"
                  >
                    #{tag}
                  </span>
                ))}
              </div>
            )}
          </div>

          {/* Image */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <span className="font-label-caps uppercase font-semibold text-outline">Naslovna slika</span>
              <div className="flex items-center gap-1 bg-surface-container p-0.5 rounded-lg text-[11px]">
                <button
                  type="button"
                  onClick={() => setImageInputMode('upload')}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                    imageInputMode === 'upload' 
                      ? 'bg-surface-container-lowest text-primary shadow-xs font-bold' 
                      : 'text-outline hover:text-on-surface'
                  }`}
                >
                  Naloži novo sliko
                </button>
                <button
                  type="button"
                  onClick={() => setImageInputMode('url')}
                  className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                    imageInputMode === 'url' 
                      ? 'bg-surface-container-lowest text-primary shadow-xs font-bold' 
                      : 'text-outline hover:text-on-surface'
                  }`}
                >
                  Povezava (URL)
                </button>
              </div>
            </div>

            {imageInputMode === 'upload' ? (
              <div className="flex flex-col gap-1">
                <input
                  type="file"
                  accept="image/*"
                  aria-label="Naloži novo naslovno sliko"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      if (!file.type.startsWith('image/')) {
                        setErrorMsg('Izbrana datoteka ni veljavna slika.');
                        e.target.value = '';
                        return;
                      }
                      if (file.size > MAX_STORAGE_FILE_BYTES) {
                        setErrorMsg(`Slika presega omejitev ${Math.round(MAX_STORAGE_FILE_BYTES / (1024 * 1024))} MB.`);
                        e.target.value = '';
                        return;
                      }
                      if (pendingBlobUrlRef.current) {
                        try {
                          URL.revokeObjectURL(pendingBlobUrlRef.current);
                        } catch {
                          // ignore
                        }
                      }
                      const previewUrl = URL.createObjectURL(file);
                      pendingBlobUrlRef.current = previewUrl;
                      setPendingImageFile(file);
                      setImageUrl(previewUrl);
                      setHasRemovedCoverImage(false);
                    }
                  }}
                  className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary cursor-pointer"
                />
                <span className="text-[10px] text-outline">
                  Slika se ob shranjevanju naloži v Firebase Storage (do 25 MB).
                </span>
              </div>
            ) : (
              <input
                type="url"
                aria-label="Spletni naslov naslovne slike"
                value={imageUrl}
                onChange={e => {
                  if (pendingBlobUrlRef.current) {
                    try {
                      URL.revokeObjectURL(pendingBlobUrlRef.current);
                    } catch {
                      // ignore
                    }
                    pendingBlobUrlRef.current = null;
                  }
                  setPendingImageFile(null);
                  const nextVal = e.target.value;
                  setImageUrl(nextVal);
                  setHasRemovedCoverImage(!nextVal.trim());
                }}
                placeholder="https://images.unsplash.com/..."
                className="w-full px-3 py-2 rounded-xl bg-surface-container-lowest border border-surface-container text-xs text-on-surface outline-none focus:border-primary"
              />
            )}

            {imageUrl && (
              <div className="mt-1 relative w-full h-36 rounded-xl overflow-hidden bg-surface-container border border-surface-container group">
                <img src={imageUrl} alt="Predogled" referrerPolicy="no-referrer" className="w-full h-full object-cover" onError={() => {}} />
                <button
                  type="button"
                  onClick={() => {
                    if (pendingBlobUrlRef.current) {
                      try {
                        URL.revokeObjectURL(pendingBlobUrlRef.current);
                      } catch {
                        // ignore
                      }
                      pendingBlobUrlRef.current = null;
                    }
                    setPendingImageFile(null);
                    setImageUrl('');
                    setHasRemovedCoverImage(true);
                    if ((item.type === 'post' && !isDeal) || item.type === 'event') {
                      if (!embedCode.trim()) {
                        setIsExternalEmbed(false);
                        setExternalUrl('');
                        setSourceName('');
                        setSourceDomain('');
                        setSourceFavicon('');
                        setFetchedAt('');
                      }
                    }
                  }}
                  className="absolute top-2 right-2 p-1.5 rounded-lg bg-black/70 hover:bg-black/90 text-white text-xs font-medium backdrop-blur-xs transition-colors cursor-pointer flex items-center gap-1 shadow-sm"
                  title="Odstrani sliko"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>Odstrani sliko</span>
                </button>
              </div>
            )}

            {item.type !== 'ad' && !isDeal && (isExternalEmbed || externalUrl || sourceDomain || sourceFavicon) && (
              <div className="mt-1 flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-amber-500/10 border border-amber-500/25 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  {sourceFavicon && (
                    <img
                      src={sourceFavicon}
                      alt=""
                      referrerPolicy="no-referrer"
                      className="w-4 h-4 rounded-sm object-contain shrink-0"
                    />
                  )}
                  <span className="text-on-surface-variant truncate">
                    Povezan zunanji vir: <strong className="text-on-surface">{sourceName || sourceDomain || externalUrl}</strong>
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setIsExternalEmbed(false);
                    setExternalUrl('');
                    setSourceName('');
                    setSourceDomain('');
                    setSourceFavicon('');
                    setFetchedAt('');
                  }}
                  className="px-2.5 py-1 rounded-lg bg-error/10 hover:bg-error/20 text-error font-semibold text-[11px] flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Odstrani zunanji vir</span>
                </button>
              </div>
            )}
          </div>

          {/* Priložene datoteke (Firebase Storage) */}
          <div className="flex flex-col gap-2 p-3.5 rounded-xl bg-surface-container-low/60 border border-surface-container">
            <div className="flex items-center justify-between">
              <label className="font-label-caps uppercase font-semibold text-outline flex items-center gap-1.5">
                <Paperclip className="w-3.5 h-3.5 text-secondary" />
                <span>Priložene datoteke ({existingAttachments.length + pendingAttachments.length})</span>
              </label>
              <span className="text-[10px] text-outline">PDF, dokumenti, arhivi (do 25 MB)</span>
            </div>

            <label className="border border-dashed border-surface-container-high hover:border-secondary/60 rounded-xl px-3 py-2 text-center cursor-pointer transition-colors bg-surface-container-lowest hover:bg-surface-container flex items-center justify-center gap-2 text-xs text-on-surface-variant">
              <Upload className="w-3.5 h-3.5 text-secondary" />
              <span className="font-medium">Dodaj datoteko v Firebase Storage</span>
              <input
                type="file"
                multiple
                onChange={handleAttachmentFilesSelected}
                className="hidden"
              />
            </label>

            {(existingAttachments.length > 0 || pendingAttachments.length > 0) && (
              <div className="flex flex-col gap-1.5">
                {existingAttachments.map((att, idx) => (
                  <div
                    key={`existing-att-${idx}-${att.url}`}
                    className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-surface-container text-xs"
                  >
                    <div className="flex items-center gap-2 min-w-0">
                      <FileText className="w-3.5 h-3.5 text-primary shrink-0" />
                      <span className="font-medium text-on-surface truncate">{att.name}</span>
                      <span className="text-[10px] text-outline shrink-0">({formatBytesSlovenian(att.size)})</span>
                      <span className="text-[10px] text-emerald-600 font-semibold shrink-0">Storage ✓</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setExistingAttachments(prev => prev.filter((_, i) => i !== idx))}
                      className="p-1 text-outline hover:text-error rounded transition-colors cursor-pointer shrink-0"
                      aria-label={`Odstrani prilogo ${att.name}`}
                      title="Odstrani prilogo"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                ))}
                {pendingAttachments.map((att, idx) => (
                  <div
                    key={att.id}
                    className="flex flex-col gap-1 px-3 py-1.5 rounded-lg bg-surface-container-lowest border border-secondary/30 text-xs"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-3.5 h-3.5 text-secondary shrink-0" aria-hidden="true" />
                        <span className="font-medium text-on-surface truncate">{att.name}</span>
                        <span className="text-[10px] text-outline shrink-0">({formatBytesSlovenian(att.size)})</span>
                        {att.uploadStatus === 'uploading' && (
                          <span className="text-[10px] font-mono font-bold text-primary shrink-0">
                            {att.uploadProgress ?? 0}%
                          </span>
                        )}
                        <span className="text-[10px] text-secondary font-semibold shrink-0">
                          {att.uploadedAttachment
                            ? 'Naloženo ✓'
                            : att.uploadStatus === 'uploading'
                              ? 'Nalaganje...'
                              : 'Pripravljeno za prenos'}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingAttachments(prev => prev.filter((_, i) => i !== idx))}
                        disabled={isSubmitting}
                        className="p-1 text-outline hover:text-error rounded transition-colors cursor-pointer shrink-0 disabled:opacity-40"
                        aria-label={`Odstrani datoteko ${att.name}`}
                        title="Odstrani datoteko"
                      >
                        <X className="w-3.5 h-3.5" aria-hidden="true" />
                      </button>
                    </div>
                    {att.uploadStatus === 'uploading' && (
                      <div className="w-full h-1 bg-surface-container rounded-full overflow-hidden">
                        <div
                          className="h-full bg-secondary rounded-full transition-all duration-150 ease-out"
                          style={{ width: `${Math.max(4, att.uploadProgress ?? 0)}%` }}
                        />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Content / Description */}
          <div className="flex flex-col gap-1.5">
            <label className="font-label-caps uppercase font-semibold text-outline">Vsebina / Opis</label>
            <RichTextEditor
              key={item ? `${item.type}:${item.id}` : 'empty'}
              initialContent={content}
              onChange={setContent}
              placeholder="Vnesite celotno besedilo objave..."
            />
          </div>

          {/* Vdelana vsebina / Video / Družbena omrežja */}
          <div className="flex flex-col gap-2 pt-2 border-t border-surface-container-low">
            <div className="flex items-center justify-between">
              <label htmlFor="edit-post-embed" className="font-label-caps uppercase font-semibold text-outline flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5 text-secondary" aria-hidden="true" />
                <span>Vdelana vsebina z družbenih omrežij ali video</span>
              </label>
              <div className="flex items-center gap-2">
                {embedCode.trim() && (
                  <button
                    type="button"
                    onClick={handleClearEmbed}
                    className="text-[11px] text-error hover:bg-error/15 font-bold flex items-center gap-1 cursor-pointer bg-error/10 px-2.5 py-0.5 rounded-md transition-colors"
                    title="Popolnoma odstrani in izbriši vdelano vsebino (embed)"
                  >
                    <Trash2 className="w-3 h-3 text-error" aria-hidden="true" />
                    <span>Izbriši embed</span>
                  </button>
                )}
                <span className="text-[10px] bg-secondary/10 text-secondary font-medium px-2 py-0.5 rounded">
                  YouTube, Shorts, Reels, TikTok ali &lt;iframe&gt;
                </span>
              </div>
            </div>
            <textarea
              id="edit-post-embed"
              rows={2}
              value={embedCode}
              onChange={(e) => setEmbedCode(e.target.value)}
              placeholder="Prilepite povezavo ali kodo (npr. YouTube Shorts, Instagram Reel, TikTok, Facebook ali iframe)..."
              className="w-full bg-surface-container-low px-4 py-2.5 rounded-xl font-mono text-xs text-on-surface placeholder:text-outline focus:outline-none focus:border-primary border border-surface-container/60 transition-colors"
            />

            {parsedEmbed && (
              <div className="p-3 rounded-xl bg-surface-container-lowest border border-surface-container flex flex-col gap-2">
                <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-[11px] text-primary">
                      ✓ {parsedEmbed.platformName}
                    </span>
                    <div className="inline-flex rounded-lg p-0.5 bg-surface-container border border-surface-container-high text-xs">
                      <button
                        type="button"
                        onClick={() => setEmbedOrientation('vertical')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                          parsedEmbed.isVertical
                            ? 'bg-amber-500 text-black shadow-xs font-extrabold'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                        title="Navpični format (9:16) primeren za Shorts, Reels in TikTok"
                      >
                        <span>📱 Navpično (9:16)</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setEmbedOrientation('horizontal')}
                        className={`px-2 py-0.5 rounded-md text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer ${
                          !parsedEmbed.isVertical
                            ? 'bg-primary text-on-primary shadow-xs font-extrabold'
                            : 'text-on-surface-variant hover:text-on-surface'
                        }`}
                        title="Vodoravni format (16:9) za standardne videe"
                      >
                        <span>📺 Vodoravno (16:9)</span>
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleClearEmbed}
                      className="px-2 py-0.5 rounded-md text-[10px] font-bold text-error bg-error/10 hover:bg-error/20 transition-all flex items-center gap-1 cursor-pointer"
                      title="Popolnoma odstrani vdelano vsebino iz te objave"
                    >
                      <Trash2 className="w-3 h-3" />
                      <span>Izbriši embed</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setShowEmbedPreview(!showEmbedPreview)}
                      className="text-xs text-secondary hover:underline font-semibold cursor-pointer shrink-0"
                    >
                      {showEmbedPreview ? 'Skrij predogled' : 'Pokaži predogled'}
                    </button>
                  </div>
                </div>

                {(item.type === 'ad' || isDeal) && parsedEmbed.platform === 'generic' && (
                  <div className="pt-2 border-t border-surface-container-low flex flex-col gap-1.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <span className="text-[11px] text-on-surface-variant">
                        Prilepljena je zunanja povezava. Kliknite za uvoz originalne fotografije in podatkov:
                      </span>
                      <button
                        type="button"
                        onClick={handleQuickFetchFromEmbedCode}
                        disabled={isQuickFetchingEmbedUrl}
                        className="px-3 py-1.5 rounded-lg bg-primary text-on-primary text-[11px] font-bold hover:bg-primary-container transition-colors flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
                      >
                        {isQuickFetchingEmbedUrl ? (
                          <Loader2 className="w-3.5 h-3.5 animate-spin" />
                        ) : (
                          <Sparkles className="w-3.5 h-3.5" />
                        )}
                        <span>{isQuickFetchingEmbedUrl ? 'Pridobivam...' : 'Pridobi fotografijo in podatke'}</span>
                      </button>
                    </div>
                    {quickFetchEmbedError && (
                      <p className="text-[11px] text-error font-medium">{quickFetchEmbedError}</p>
                    )}
                  </div>
                )}

                {showEmbedPreview && (
                  <div 
                    className="pt-2 border-t border-surface-container-low max-h-96 overflow-y-auto no-scrollbar rounded-lg"
                    dangerouslySetInnerHTML={{ __html: parsedEmbed.embedHtml }}
                  />
                )}
              </div>
            )}
          </div>
        </div>

        {/* Real-time upload progress bar above footer */}
        {uploadProgressState && (
          <div className="px-3.5 py-2.5 rounded-xl bg-primary/5 border border-primary/25 flex flex-col gap-1.5">
            <div className="flex items-center justify-between gap-2 text-xs">
              <span className="font-semibold text-on-surface flex items-center gap-1.5 min-w-0">
                {uploadProgressState.phase === 'done' ? (
                  <CheckCircle className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                ) : (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-primary shrink-0" />
                )}
                <span className="truncate">{uploadProgressState.stageLabel}</span>
              </span>
              <div className="flex items-center gap-2 shrink-0 font-mono text-[11px]">
                {uploadProgressState.totalBytes > 0 && (
                  <span className="text-outline">
                    {formatBytesSlovenian(uploadProgressState.transferredBytes)} / {formatBytesSlovenian(uploadProgressState.totalBytes)}
                  </span>
                )}
                <span className={`font-bold ${uploadProgressState.phase === 'done' ? 'text-emerald-600' : 'text-primary'}`}>
                  {uploadProgressState.overallPercent}%
                </span>
              </div>
            </div>
            <div
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={uploadProgressState.overallPercent}
              aria-label="Napredek nalaganja sprememb"
              className="w-full h-2 bg-surface-container rounded-full overflow-hidden"
            >
              <div
                className={`h-full rounded-full transition-all duration-150 ease-out ${
                  uploadProgressState.phase === 'done' ? 'bg-emerald-500' : 'bg-primary'
                }`}
                style={{ width: `${Math.max(3, uploadProgressState.overallPercent)}%` }}
              />
            </div>
          </div>
        )}

        {/* Footer actions */}
        <div className="flex flex-wrap items-center justify-between gap-3 pt-3 border-t border-surface-container-low mt-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={isSubmitting || isDeleting}
              onClick={handleDelete}
              className="px-3.5 py-2 rounded-xl bg-error/10 hover:bg-error/20 text-error font-bold text-xs flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-50"
              title="Dokončno izbriši objavo iz baze"
            >
              {isDeleting ? (
                <Loader2 className="w-4 h-4 animate-spin text-error" />
              ) : (
                <Trash2 className="w-4 h-4" />
              )}
              <span>Izbriši objavo</span>
            </button>
          </div>

          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl text-on-surface-variant hover:text-on-surface hover:bg-surface-container text-xs font-semibold transition-colors cursor-pointer"
            >
              Prekliči
            </button>
            <button
              type="button"
              disabled={isSubmitting}
              onClick={() => handleSave()}
              className="px-5 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold shadow-xs flex items-center gap-2 transition-all cursor-pointer disabled:opacity-50"
            >
              {isSubmitting ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />}
              <span>
                {isSubmitting
                  ? (uploadProgressState
                      ? `Nalagam... ${uploadProgressState.overallPercent}%`
                      : (uploadProgressMsg || 'Shranjevanje...'))
                  : 'Shrani spremembe'}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
