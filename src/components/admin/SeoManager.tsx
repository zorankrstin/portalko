import React, { useState, useEffect, useMemo, useCallback } from 'react';
import {
  Sparkles,
  Search,
  Globe,
  Save,
  CheckCircle2,
  AlertCircle,
  Loader2,
  ExternalLink,
  Share2,
  Layers,
  FileText,
  Calendar,
  ShoppingBag,
  Percent,
  BookOpen,
  Bookmark,
  Info,
  RotateCcw,
  Building2,
  Hash,
  Plus,
  Trash2,
  RefreshCw,
  CloudSun,
  MapPin,
  Rss,
} from 'lucide-react';
import { collection, getDocs } from 'firebase/firestore';
import { db } from '../../lib/firebase';
import {
  usePageSeo,
  useTagSeo,
  useWeatherCitySeo,
  useNewsSourceSeo,
  PageSeoConfig,
  TagSeoConfig,
  WeatherCitySeoConfig,
  NewsSourceSeoConfig,
  DEFAULT_PAGE_SEO,
  resolveTagSeoConfig,
  resolveWeatherCitySeoConfig,
  resolveNewsSourceSeoConfig,
} from '../../services/seoSettingsService';
import { SLOVENIAN_WEATHER_CITIES } from '../../data/weatherCities';
import { normalizeRssNewsSources, RssNewsSourceInfo } from '../../data/rssNewsSources';
import { getAdminRssFeeds } from '../../services/rssService';
import { useAuth } from '../../contexts/AuthContext';
import { logAdminActivity } from '../../services/activityLogService';
import { ConfirmationModal } from '../common/ConfirmationModal';
import { parseTags } from '../../utils/tagUtils';
import { slugify, buildTagUrl, buildWeatherUrl, buildNewsUrl } from '../../utils/urlUtils';
import {
  DirectoryEntry,
  DirectoryEntrySeoInput,
  fetchAllDirectoryEntriesOnce,
  getDirectoryEntrySlug,
  hasCustomDirectoryEntrySeo,
  resetDirectoryEntrySeo,
  resolveDirectoryEntrySeo,
  updateDirectoryEntrySeo,
} from '../../services/directoryService';

type SeoEditorMode = 'pages' | 'tags' | 'weather' | 'newsSources' | 'directory';

interface SeoManagerProps {
  currentUserId?: string;
  initialMode?: SeoEditorMode;
  initialDirectoryEntryId?: string;
}

interface DiscoveredTagItem {
  slug: string;
  label: string;
  count: number;
  hasCustomSeo: boolean;
}

export const SeoManager: React.FC<SeoManagerProps> = ({
  currentUserId,
  initialMode,
  initialDirectoryEntryId,
}) => {
  const { currentUser } = useAuth();
  const { seoMap, loading: pagesLoading, saveSeo, resetSeo } = usePageSeo();
  const { tagSeoMap, loading: tagsLoading, saveTagSeo, deleteTagSeo } = useTagSeo();
  const {
    weatherSeoMap,
    loading: weatherLoading,
    saveWeatherSeo,
    deleteWeatherSeo,
  } = useWeatherCitySeo();
  const {
    newsSourceSeoMap,
    loading: newsSourcesLoading,
    saveNewsSourceSeo,
    deleteNewsSourceSeo,
  } = useNewsSourceSeo();

  const isAuthorized = currentUser?.role === 'superadmin' || currentUser?.role === 'admin';

  const [editorMode, setEditorMode] = useState<SeoEditorMode>(initialMode || 'pages');

  // --- Page SEO State ---
  const pageKeys = Object.keys(DEFAULT_PAGE_SEO);
  const [selectedPageId, setSelectedPageId] = useState<string>('main');
  const [formState, setFormState] = useState<PageSeoConfig>(DEFAULT_PAGE_SEO.main);
  const [isSaving, setIsSaving] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // --- Per-Tag SEO State ---
  const [discoveredTagsMap, setDiscoveredTagsMap] = useState<Map<string, { label: string; count: number }>>(
    () => new Map()
  );
  const [isLoadingTagsList, setIsLoadingTagsList] = useState(false);
  const [hasLoadedTagsOnce, setHasLoadedTagsOnce] = useState(false);
  const [tagSearchQuery, setTagSearchQuery] = useState('');
  const [newTagInput, setNewTagInput] = useState('');
  const [selectedTagSlug, setSelectedTagSlug] = useState<string>('');
  const [tagFormState, setTagFormState] = useState<TagSeoConfig>(() =>
    resolveTagSeoConfig('', seoMap, tagSeoMap)
  );
  const [confirmDeleteTagOpen, setConfirmDeleteTagOpen] = useState(false);

  // --- Per-City Weather SEO State ---
  const [weatherSearchQuery, setWeatherSearchQuery] = useState('');
  const [selectedWeatherSlug, setSelectedWeatherSlug] = useState<string>(SLOVENIAN_WEATHER_CITIES[0].slug);
  const selectedWeatherCity = useMemo(
    () =>
      SLOVENIAN_WEATHER_CITIES.find((c) => c.slug === selectedWeatherSlug) ||
      SLOVENIAN_WEATHER_CITIES[0],
    [selectedWeatherSlug]
  );
  const [weatherFormState, setWeatherFormState] = useState<WeatherCitySeoConfig>(() =>
    resolveWeatherCitySeoConfig(SLOVENIAN_WEATHER_CITIES[0], seoMap, weatherSeoMap)
  );
  const [confirmDeleteWeatherOpen, setConfirmDeleteWeatherOpen] = useState(false);

  // --- Per-RSS-News-Source SEO State ---
  const [rssSourcesList, setRssSourcesList] = useState<RssNewsSourceInfo[]>(() =>
    normalizeRssNewsSources(getAdminRssFeeds())
  );
  const [newsSourceSearchQuery, setNewsSourceSearchQuery] = useState('');
  const [selectedNewsSourceSlug, setSelectedNewsSourceSlug] = useState<string>(
    () => normalizeRssNewsSources(getAdminRssFeeds())[0].slug
  );
  const selectedNewsSource = useMemo(
    () =>
      rssSourcesList.find((s) => s.slug === selectedNewsSourceSlug) ||
      rssSourcesList[0],
    [rssSourcesList, selectedNewsSourceSlug]
  );
  const [newsSourceFormState, setNewsSourceFormState] = useState<NewsSourceSeoConfig>(() =>
    resolveNewsSourceSeoConfig(normalizeRssNewsSources(getAdminRssFeeds())[0], seoMap, newsSourceSeoMap)
  );
  const [confirmDeleteNewsSourceOpen, setConfirmDeleteNewsSourceOpen] = useState(false);

  // --- Per-Entry Imenik SEO State ---
  const [directoryEntries, setDirectoryEntries] = useState<DirectoryEntry[]>([]);
  const [isLoadingDirectoryEntries, setIsLoadingDirectoryEntries] = useState(false);
  const [hasLoadedDirectoryOnce, setHasLoadedDirectoryOnce] = useState(false);
  const [directorySearchQuery, setDirectorySearchQuery] = useState('');
  const [directoryFilter, setDirectoryFilter] = useState<'all' | 'custom' | 'missing' | 'published' | 'pending'>('all');
  const [selectedDirectoryEntryId, setSelectedDirectoryEntryId] = useState<string>(initialDirectoryEntryId || '');
  const [directoryFormState, setDirectoryFormState] = useState<DirectoryEntrySeoInput>({
    seoH1: '',
    seoH2: '',
    seoTitle: '',
    metaDescription: '',
    metaKeywords: '',
    ogImage: '',
    canonicalUrl: '',
    focusKeyword: '',
    geoAreaServed: '',
    priceRange: '',
    foundingYear: '',
  });
  const [confirmResetDirectoryOpen, setConfirmResetDirectoryOpen] = useState(false);

  useEffect(() => {
    if (initialMode) {
      setEditorMode(initialMode);
    }
  }, [initialMode]);

  useEffect(() => {
    if (initialDirectoryEntryId) {
      setSelectedDirectoryEntryId(initialDirectoryEntryId);
    }
  }, [initialDirectoryEntryId]);

  useEffect(() => {
    const syncFeeds = () => {
      setRssSourcesList(normalizeRssNewsSources(getAdminRssFeeds()));
    };
    window.addEventListener('rss_feeds_updated', syncFeeds);
    return () => window.removeEventListener('rss_feeds_updated', syncFeeds);
  }, []);

  // Sync page form state when selected page or seoMap changes
  useEffect(() => {
    if (seoMap && selectedPageId) {
      const pageConfig = seoMap[selectedPageId] || DEFAULT_PAGE_SEO[selectedPageId] || DEFAULT_PAGE_SEO.main;
      setFormState({ ...pageConfig });
      setFeedback(null);
    }
  }, [selectedPageId, seoMap]);

  // Discover all tags used across posts, ads, events, and directory_entries (one-time reads)
  const loadPortalTags = useCallback(async () => {
    setIsLoadingTagsList(true);
    try {
      const [postsSnap, adsSnap, eventsSnap, dirSnap] = await Promise.all([
        getDocs(collection(db, 'posts')).catch(() => null),
        getDocs(collection(db, 'ads')).catch(() => null),
        getDocs(collection(db, 'events')).catch(() => null),
        getDocs(collection(db, 'directory_entries')).catch(() => null),
      ]);

      const counts = new Map<string, { label: string; count: number }>();
      const collectFromSnap = (snap: any) => {
        if (!snap?.docs) return;
        snap.docs.forEach((docSnap: any) => {
          const data = docSnap.data?.() || {};
          const tags = parseTags(data.tags);
          tags.forEach((t) => {
            const clean = t.replace(/^#+/, '').trim();
            const s = slugify(clean);
            if (!s) return;
            const prev = counts.get(s);
            if (prev) {
              prev.count += 1;
            } else {
              counts.set(s, { label: clean, count: 1 });
            }
          });
        });
      };

      collectFromSnap(postsSnap);
      collectFromSnap(adsSnap);
      collectFromSnap(eventsSnap);
      collectFromSnap(dirSnap);

      setDiscoveredTagsMap(counts);
      setHasLoadedTagsOnce(true);
    } catch (err) {
      console.warn('Napaka pri branju oznak portala:', err);
    } finally {
      setIsLoadingTagsList(false);
    }
  }, []);

  useEffect(() => {
    if (editorMode === 'tags' && !hasLoadedTagsOnce && !isLoadingTagsList) {
      loadPortalTags();
    }
  }, [editorMode, hasLoadedTagsOnce, isLoadingTagsList, loadPortalTags]);

  // Load Imenik entries once for single-post SEO editing and counter badge
  const loadDirectoryEntries = useCallback(async () => {
    setIsLoadingDirectoryEntries(true);
    try {
      const list = await fetchAllDirectoryEntriesOnce();
      setDirectoryEntries(list);
      setHasLoadedDirectoryOnce(true);
    } catch (err) {
      console.warn('Napaka pri branju vnosov imenika:', err);
    } finally {
      setIsLoadingDirectoryEntries(false);
    }
  }, []);

  useEffect(() => {
    if (!hasLoadedDirectoryOnce && !isLoadingDirectoryEntries) {
      loadDirectoryEntries();
    }
  }, [hasLoadedDirectoryOnce, isLoadingDirectoryEntries, loadDirectoryEntries]);

  // Combined sorted list of all discovered tags + custom tag overrides
  const allTagItems = useMemo<DiscoveredTagItem[]>(() => {
    const merged = new Map<string, DiscoveredTagItem>();

    discoveredTagsMap.forEach((val, slug) => {
      merged.set(slug, {
        slug,
        label: tagSeoMap?.[slug]?.tagName || val.label,
        count: val.count,
        hasCustomSeo: Boolean(tagSeoMap?.[slug]),
      });
    });

    Object.entries(tagSeoMap || {}).forEach(([slug, cfg]) => {
      if (!merged.has(slug)) {
        merged.set(slug, {
          slug,
          label: cfg.tagName || slug,
          count: 0,
          hasCustomSeo: true,
        });
      }
    });

    const list = Array.from(merged.values());
    const q = tagSearchQuery.trim().toLowerCase().replace(/^#+/, '');
    const filtered = q
      ? list.filter(
          (item) =>
            item.label.toLowerCase().includes(q) ||
            item.slug.includes(slugify(q) || q)
        )
      : list;

    return filtered.sort((a, b) => {
      if (a.hasCustomSeo !== b.hasCustomSeo) return a.hasCustomSeo ? -1 : 1;
      if (b.count !== a.count) return b.count - a.count;
      return a.label.localeCompare(b.label, 'sl');
    });
  }, [discoveredTagsMap, tagSeoMap, tagSearchQuery]);

  // Auto-select first tag when entering tag mode if none selected
  useEffect(() => {
    if (editorMode === 'tags' && !selectedTagSlug && allTagItems.length > 0) {
      setSelectedTagSlug(allTagItems[0].slug);
    }
  }, [editorMode, selectedTagSlug, allTagItems]);

  // Keep tagFormState synced with selectedTagSlug, seoMap.tag template, and tagSeoMap
  useEffect(() => {
    if (!selectedTagSlug) return;
    const discoveredLabel = discoveredTagsMap.get(selectedTagSlug)?.label;
    const overrideLabel = tagSeoMap?.[selectedTagSlug]?.tagName;
    const labelForResolve = overrideLabel || discoveredLabel || selectedTagSlug.replace(/-/g, ' ');
    const resolved = resolveTagSeoConfig(labelForResolve, seoMap, tagSeoMap);
    setTagFormState({ ...resolved, slug: selectedTagSlug });
    setFeedback(null);
  }, [selectedTagSlug, seoMap, tagSeoMap, discoveredTagsMap]);

  // Keep weatherFormState synced with selectedWeatherCity, template, and overrides
  useEffect(() => {
    const resolved = resolveWeatherCitySeoConfig(selectedWeatherCity, seoMap, weatherSeoMap);
    setWeatherFormState({ ...resolved });
    setFeedback(null);
  }, [selectedWeatherCity, seoMap, weatherSeoMap]);

  // Keep newsSourceFormState synced with selectedNewsSource, template, and overrides
  useEffect(() => {
    if (!selectedNewsSource) return;
    const resolved = resolveNewsSourceSeoConfig(selectedNewsSource, seoMap, newsSourceSeoMap);
    setNewsSourceFormState({ ...resolved });
    setFeedback(null);
  }, [selectedNewsSource, seoMap, newsSourceSeoMap]);

  const filteredWeatherCities = useMemo(() => {
    const q = weatherSearchQuery.trim().toLowerCase();
    if (!q) return SLOVENIAN_WEATHER_CITIES;
    return SLOVENIAN_WEATHER_CITIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.region.toLowerCase().includes(q) ||
        c.slug.includes(slugify(q) || q)
    );
  }, [weatherSearchQuery]);

  const filteredNewsSources = useMemo(() => {
    const q = newsSourceSearchQuery.trim().toLowerCase();
    if (!q) return rssSourcesList;
    return rssSourcesList.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.slug.includes(slugify(q) || q) ||
        s.url.toLowerCase().includes(q)
    );
  }, [rssSourcesList, newsSourceSearchQuery]);

  const filteredDirectoryEntries = useMemo(() => {
    const q = directorySearchQuery.trim().toLowerCase();
    return directoryEntries
      .filter((entry) => {
        if (directoryFilter === 'custom' && !hasCustomDirectoryEntrySeo(entry)) return false;
        if (directoryFilter === 'missing' && hasCustomDirectoryEntrySeo(entry)) return false;
        if (directoryFilter === 'published' && entry.status !== 'published') return false;
        if (directoryFilter === 'pending' && entry.status !== 'pending') return false;
        if (!q) return true;
        const entrySlug = getDirectoryEntrySlug(entry);
        return (
          entry.name.toLowerCase().includes(q) ||
          entry.domain.toLowerCase().includes(q) ||
          entry.categoryName.toLowerCase().includes(q) ||
          (entry.location || '').toLowerCase().includes(q) ||
          entrySlug.includes(slugify(q) || q)
        );
      })
      .sort((a, b) => {
        const aCustom = hasCustomDirectoryEntrySeo(a);
        const bCustom = hasCustomDirectoryEntrySeo(b);
        if (aCustom !== bCustom) return aCustom ? -1 : 1;
        return a.name.localeCompare(b.name, 'sl');
      });
  }, [directoryEntries, directorySearchQuery, directoryFilter]);

  const selectedDirectoryEntry = useMemo(
    () =>
      directoryEntries.find((e) => e.id === selectedDirectoryEntryId) ||
      filteredDirectoryEntries[0] ||
      directoryEntries[0] ||
      null,
    [directoryEntries, filteredDirectoryEntries, selectedDirectoryEntryId]
  );

  // Auto-select first directory entry when entering directory mode if none selected
  useEffect(() => {
    if (editorMode === 'directory' && !selectedDirectoryEntryId && directoryEntries.length > 0) {
      setSelectedDirectoryEntryId(directoryEntries[0].id);
    }
  }, [editorMode, selectedDirectoryEntryId, directoryEntries]);

  // Keep directoryFormState synced with selectedDirectoryEntry
  useEffect(() => {
    if (!selectedDirectoryEntry) return;
    const resolved = resolveDirectoryEntrySeo(selectedDirectoryEntry);
    setDirectoryFormState({
      seoH1: selectedDirectoryEntry.seoH1?.trim() || resolved.defaultH1,
      seoH2: selectedDirectoryEntry.seoH2?.trim() || resolved.defaultH2,
      seoTitle: selectedDirectoryEntry.seoTitle?.trim() || resolved.defaultMetaTitle,
      metaDescription:
        selectedDirectoryEntry.metaDescription?.trim() || resolved.defaultMetaDescription,
      metaKeywords:
        selectedDirectoryEntry.metaKeywords?.trim() || resolved.defaultMetaKeywords,
      ogImage: selectedDirectoryEntry.ogImage?.trim() || selectedDirectoryEntry.logoUrl || '/favicon.png',
      canonicalUrl: selectedDirectoryEntry.canonicalUrl?.trim() || '',
      focusKeyword: selectedDirectoryEntry.focusKeyword?.trim() || '',
      geoAreaServed: selectedDirectoryEntry.geoAreaServed?.trim() || '',
      priceRange: selectedDirectoryEntry.priceRange?.trim() || '',
      foundingYear: selectedDirectoryEntry.foundingYear?.trim() || '',
    });
    setFeedback(null);
  }, [selectedDirectoryEntry]);

  const handleChange = (field: keyof PageSeoConfig, value: string) => {
    setFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleTagFieldChange = (field: keyof TagSeoConfig, value: string) => {
    setTagFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleWeatherFieldChange = (field: keyof WeatherCitySeoConfig, value: string) => {
    setWeatherFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleNewsSourceFieldChange = (field: keyof NewsSourceSeoConfig, value: string) => {
    setNewsSourceFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleDirectoryFieldChange = (field: keyof DirectoryEntrySeoInput, value: string) => {
    setDirectoryFormState((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleAddCustomTag = (e: React.FormEvent) => {
    e.preventDefault();
    const clean = newTagInput.replace(/^#+/, '').trim();
    const s = slugify(clean);
    if (!s) return;

    setDiscoveredTagsMap((prev) => {
      const next = new Map(prev);
      if (!next.has(s)) {
        next.set(s, { label: clean, count: 0 });
      }
      return next;
    });
    setSelectedTagSlug(s);
    setNewTagInput('');
    setTagSearchQuery('');
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthorized) {
      setFeedback({
        type: 'error',
        message: 'Za urejanje SEO nastavitev morate imeti vlogo superadmin ali admin.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      await saveSeo(selectedPageId, formState, currentUser?.email || currentUser?.name);

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: `seo-${selectedPageId}`,
        targetTitle: `SEO: ${formState.pageName}`,
        details: `Posodobljene SEO nastavitve za stran »${formState.pageName}« (H1, H2, Meta Title in Opis).`,
        metadata: {
          pageId: selectedPageId,
          h1: formState.h1,
          metaTitle: formState.metaTitle,
        },
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: `SEO nastavitve za stran »${formState.pageName}« so bile uspešno shranjene in uveljavljene.`,
      });
      setTimeout(() => setFeedback(null), 4500);
    } catch (err: any) {
      console.error('Napaka pri shranjevanju SEO nastavitev:', err);
      setFeedback({
        type: 'error',
        message: 'Prišlo je do napake pri shranjevanju SEO nastavitev. Poskusite znova.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleSaveTagSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthorized) {
      setFeedback({
        type: 'error',
        message: 'Za urejanje SEO nastavitev oznak morate imeti vlogo superadmin ali admin.',
      });
      return;
    }
    if (!selectedTagSlug) return;

    setIsSaving(true);
    setFeedback(null);

    try {
      const saved = await saveTagSeo(
        selectedTagSlug,
        tagFormState,
        currentUser?.email || currentUser?.name
      );

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: `seo-tag-${saved.slug}`,
        targetTitle: `SEO oznaka: #${saved.tagName}`,
        details: `Posodobljene SEO nastavitve za oznako #${saved.tagName} (/oznaka/${saved.slug}).`,
        metadata: {
          tagSlug: saved.slug,
          tagName: saved.tagName,
          h1: saved.h1,
          metaTitle: saved.metaTitle,
        },
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: `SEO nastavitve za oznako #${saved.tagName} so bile uspešno shranjene.`,
      });
      setTimeout(() => setFeedback(null), 4500);
    } catch (err: any) {
      console.error('Napaka pri shranjevanju SEO za oznako:', err);
      setFeedback({
        type: 'error',
        message: 'Prišlo je do napake pri shranjevanju SEO nastavitev za oznako. Poskusite znova.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmReset = async () => {
    if (!isAuthorized) return;
    setIsSaving(true);
    try {
      await resetSeo(selectedPageId, currentUser?.email || currentUser?.name);
      const def = DEFAULT_PAGE_SEO[selectedPageId];
      if (def) {
        setFormState({ ...def });
      }
      setFeedback({
        type: 'success',
        message: `Stran »${formState.pageName}« je bila ponastavljena na privzete SEO vrednosti.`,
      });
      setTimeout(() => setFeedback(null), 4000);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Napaka pri ponastavitvi.',
      });
    } finally {
      setIsSaving(false);
      setConfirmResetOpen(false);
    }
  };

  const handleConfirmDeleteTagSeo = async () => {
    if (!isAuthorized || !selectedTagSlug) return;
    setIsSaving(true);
    try {
      await deleteTagSeo(selectedTagSlug, currentUser?.email || currentUser?.name);

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: `seo-tag-${selectedTagSlug}`,
        targetTitle: `Ponastavitev SEO oznake: #${tagFormState.tagName}`,
        details: `Odstranjena prilagoditev SEO za oznako #${tagFormState.tagName} (vrnjeno na globalno predlogo).`,
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: `Prilagoditev za oznako #${tagFormState.tagName} je odstranjena. Oznaka zdaj uporablja privzeto predlogo.`,
      });
      setTimeout(() => setFeedback(null), 4000);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Napaka pri odstranjevanju prilagoditve za oznako.',
      });
    } finally {
      setIsSaving(false);
      setConfirmDeleteTagOpen(false);
    }
  };

  const handleSaveWeatherSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthorized) {
      setFeedback({
        type: 'error',
        message: 'Za urejanje SEO nastavitev vremena morate imeti vlogo superadmin ali admin.',
      });
      return;
    }

    setIsSaving(true);
    setFeedback(null);

    try {
      const saved = await saveWeatherSeo(
        selectedWeatherCity,
        weatherFormState,
        currentUser?.email || currentUser?.name
      );

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: `seo-weather-${saved.slug}`,
        targetTitle: `SEO vreme: ${saved.cityName}`,
        details: `Posodobljene SEO nastavitve za vremensko stran ${saved.cityName} (/vreme/${saved.slug}).`,
        metadata: {
          citySlug: saved.slug,
          cityName: saved.cityName,
          h1: saved.h1,
          metaTitle: saved.metaTitle,
        },
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: `SEO nastavitve za vreme (${saved.cityName}) so bile uspešno shranjene.`,
      });
      setTimeout(() => setFeedback(null), 4500);
    } catch (err: any) {
      console.error('Napaka pri shranjevanju SEO za vreme:', err);
      setFeedback({
        type: 'error',
        message: 'Prišlo je do napake pri shranjevanju SEO nastavitev za kraj. Poskusite znova.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeleteWeatherSeo = async () => {
    if (!isAuthorized) return;
    setIsSaving(true);
    try {
      await deleteWeatherSeo(selectedWeatherCity.slug, currentUser?.email || currentUser?.name);

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: `seo-weather-${selectedWeatherCity.slug}`,
        targetTitle: `Ponastavitev SEO vreme: ${selectedWeatherCity.name}`,
        details: `Odstranjena prilagoditev SEO za /vreme/${selectedWeatherCity.slug} (vrnjeno na globalno predlogo krajev).`,
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: `Prilagoditev za ${selectedWeatherCity.name} je odstranjena. Stran zdaj uporablja privzeto predlogo krajev.`,
      });
      setTimeout(() => setFeedback(null), 4000);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Napaka pri odstranjevanju prilagoditve za kraj.',
      });
    } finally {
      setIsSaving(false);
      setConfirmDeleteWeatherOpen(false);
    }
  };

  const handleSaveNewsSourceSeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthorized) {
      setFeedback({
        type: 'error',
        message: 'Za urejanje SEO nastavitev RSS virov morate imeti vlogo superadmin ali admin.',
      });
      return;
    }
    if (!selectedNewsSource) return;

    setIsSaving(true);
    setFeedback(null);

    try {
      const saved = await saveNewsSourceSeo(
        selectedNewsSource,
        newsSourceFormState,
        currentUser?.email || currentUser?.name
      );

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: `seo-news-source-${saved.slug}`,
        targetTitle: `SEO novice: ${saved.sourceName}`,
        details: `Posodobljene SEO nastavitve za RSS vir novic ${saved.sourceName} (/novice/${saved.slug}).`,
        metadata: {
          sourceSlug: saved.slug,
          sourceName: saved.sourceName,
          h1: saved.h1,
          metaTitle: saved.metaTitle,
        },
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: `SEO nastavitve za RSS vir novic (${saved.sourceName}) so bile uspešno shranjene.`,
      });
      setTimeout(() => setFeedback(null), 4500);
    } catch (err: any) {
      console.error('Napaka pri shranjevanju SEO za RSS vir novic:', err);
      setFeedback({
        type: 'error',
        message: 'Prišlo je do napake pri shranjevanju SEO nastavitev za RSS vir. Poskusite znova.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleConfirmDeleteNewsSourceSeo = async () => {
    if (!isAuthorized || !selectedNewsSource) return;
    setIsSaving(true);
    try {
      await deleteNewsSourceSeo(selectedNewsSource.slug, currentUser?.email || currentUser?.name);

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: `seo-news-source-${selectedNewsSource.slug}`,
        targetTitle: `Ponastavitev SEO novice: ${selectedNewsSource.name}`,
        details: `Odstranjena prilagoditev SEO za /novice/${selectedNewsSource.slug} (vrnjeno na globalno predlogo RSS virov).`,
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: `Prilagoditev za ${selectedNewsSource.name} je odstranjena. Stran zdaj uporablja privzeto predlogo RSS virov.`,
      });
      setTimeout(() => setFeedback(null), 4000);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Napaka pri odstranjevanju prilagoditve za RSS vir.',
      });
    } finally {
      setIsSaving(false);
      setConfirmDeleteNewsSourceOpen(false);
    }
  };

  const handleSaveDirectorySeo = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!isAuthorized) {
      setFeedback({
        type: 'error',
        message: 'Za urejanje SEO nastavitev vnosov v Imeniku morate imeti vlogo superadmin ali admin.',
      });
      return;
    }
    if (!selectedDirectoryEntry) return;

    setIsSaving(true);
    setFeedback(null);

    try {
      const updatedBy = currentUser?.email || currentUser?.name || 'Administrator';
      const payload: DirectoryEntrySeoInput = {
        seoH1: (directoryFormState.seoH1 || '').trim(),
        seoH2: (directoryFormState.seoH2 || '').trim(),
        seoTitle: (directoryFormState.seoTitle || '').trim(),
        metaDescription: (directoryFormState.metaDescription || '').trim(),
        metaKeywords: (directoryFormState.metaKeywords || '').trim(),
        ogImage: (directoryFormState.ogImage || '').trim(),
        canonicalUrl: (directoryFormState.canonicalUrl || '').trim(),
        focusKeyword: (directoryFormState.focusKeyword || '').trim(),
        geoAreaServed: (directoryFormState.geoAreaServed || '').trim(),
        priceRange: (directoryFormState.priceRange || '').trim(),
        foundingYear: (directoryFormState.foundingYear || '').trim(),
      };

      await updateDirectoryEntrySeo(selectedDirectoryEntry.id, payload, updatedBy);

      const nowIso = new Date().toISOString();
      setDirectoryEntries((prev) =>
        prev.map((entry) =>
          entry.id === selectedDirectoryEntry.id
            ? {
                ...entry,
                ...payload,
                seoUpdatedAt: nowIso,
                seoUpdatedBy: updatedBy,
                updatedAt: nowIso,
              }
            : entry
        )
      );

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: `seo-directory-${selectedDirectoryEntry.id}`,
        targetTitle: `SEO Imenik: ${selectedDirectoryEntry.name}`,
        details: `Posodobljene SEO nastavitve za vnos v Imeniku »${selectedDirectoryEntry.name}« (/imenik/${getDirectoryEntrySlug(selectedDirectoryEntry)}).`,
        metadata: {
          entryId: selectedDirectoryEntry.id,
          entryName: selectedDirectoryEntry.name,
          seoH1: payload.seoH1,
          seoTitle: payload.seoTitle,
        },
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: `SEO nastavitve za vnos »${selectedDirectoryEntry.name}« so bile uspešno shranjene.`,
      });
      setTimeout(() => setFeedback(null), 4500);
    } catch (err: any) {
      console.error('Napaka pri shranjevanju SEO za vnos v Imeniku:', err);
      setFeedback({
        type: 'error',
        message: 'Prišlo je do napake pri shranjevanju SEO nastavitev za vnos. Poskusite znova.',
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleAutoFillDirectorySeo = () => {
    if (!selectedDirectoryEntry) return;
    const resolved = resolveDirectoryEntrySeo({
      ...selectedDirectoryEntry,
      seoH1: '',
      seoH2: '',
      seoTitle: '',
      metaDescription: '',
      metaKeywords: '',
      ogImage: '',
      canonicalUrl: '',
    });
    setDirectoryFormState((prev) => ({
      ...prev,
      seoH1: resolved.defaultH1,
      seoH2: resolved.defaultH2,
      seoTitle: resolved.defaultMetaTitle.slice(0, 68),
      metaDescription: resolved.defaultMetaDescription,
      metaKeywords: resolved.defaultMetaKeywords,
      ogImage: selectedDirectoryEntry.logoUrl || '/favicon.png',
      geoAreaServed:
        prev.geoAreaServed?.trim() || `${selectedDirectoryEntry.location?.trim() || 'Slovenija'}, Slovenija`,
    }));
  };

  const handleConfirmResetDirectorySeo = async () => {
    if (!isAuthorized || !selectedDirectoryEntry) return;
    setIsSaving(true);
    try {
      const updatedBy = currentUser?.email || currentUser?.name || 'Administrator';
      await resetDirectoryEntrySeo(selectedDirectoryEntry.id, updatedBy);

      const nowIso = new Date().toISOString();
      setDirectoryEntries((prev) =>
        prev.map((entry) =>
          entry.id === selectedDirectoryEntry.id
            ? {
                ...entry,
                seoH1: '',
                seoH2: '',
                seoTitle: '',
                metaDescription: '',
                metaKeywords: '',
                ogImage: '',
                canonicalUrl: '',
                focusKeyword: '',
                seoUpdatedAt: nowIso,
                seoUpdatedBy: updatedBy,
                updatedAt: nowIso,
              }
            : entry
        )
      );

      logAdminActivity({
        adminId: currentUser?.id || currentUserId || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: `seo-directory-${selectedDirectoryEntry.id}`,
        targetTitle: `Ponastavitev SEO Imenik: ${selectedDirectoryEntry.name}`,
        details: `Odstranjene prilagoditve SEO za vnos v Imeniku »${selectedDirectoryEntry.name}« (vrnjeno na samodejne privzete vrednosti).`,
      }).catch(() => {});

      setFeedback({
        type: 'success',
        message: `SEO prilagoditve za »${selectedDirectoryEntry.name}« so bile odstranjene. Vnos zdaj uporablja privzete vrednosti.`,
      });
      setTimeout(() => setFeedback(null), 4000);
    } catch {
      setFeedback({
        type: 'error',
        message: 'Napaka pri odstranjevanju SEO prilagoditev za vnos.',
      });
    } finally {
      setIsSaving(false);
      setConfirmResetDirectoryOpen(false);
    }
  };

  const getPageIcon = (id: string) => {
    switch (id) {
      case 'main':
        return <Globe className="w-4 h-4 text-primary" />;
      case 'news':
        return <FileText className="w-4 h-4 text-primary" />;
      case 'news-source':
        return <Rss className="w-4 h-4 text-primary" />;
      case 'weather':
        return <CloudSun className="w-4 h-4 text-primary" />;
      case 'weather-city':
        return <MapPin className="w-4 h-4 text-primary" />;
      case 'ads':
        return <ShoppingBag className="w-4 h-4 text-primary" />;
      case 'events':
        return <Calendar className="w-4 h-4 text-tertiary-container" />;
      case 'deals':
        return <Percent className="w-4 h-4 text-secondary" />;
      case 'blog':
        return <BookOpen className="w-4 h-4 text-primary" />;
      case 'directory':
        return <Building2 className="w-4 h-4 text-primary" />;
      case 'tag':
        return <Hash className="w-4 h-4 text-primary" />;
      case 'saved':
        return <Bookmark className="w-4 h-4 text-primary" />;
      default:
        return <Info className="w-4 h-4 text-outline" />;
    }
  };

  const activePreviewState =
    editorMode === 'pages'
      ? formState
      : editorMode === 'weather'
        ? weatherFormState
        : editorMode === 'newsSources'
          ? newsSourceFormState
          : editorMode === 'directory'
            ? {
                h1: directoryFormState.seoH1 || selectedDirectoryEntry?.name || '',
                h2: directoryFormState.seoH2 || 'Predstavitev podjetja in spletne strani',
                metaTitle: directoryFormState.seoTitle || selectedDirectoryEntry?.name || '',
                metaDescription:
                  directoryFormState.metaDescription || selectedDirectoryEntry?.description || '',
                ogImage:
                  directoryFormState.ogImage || selectedDirectoryEntry?.logoUrl || '/favicon.png',
              }
            : tagFormState;
  const activePreviewPath =
    editorMode === 'pages'
      ? formState.path || '/'
      : editorMode === 'weather'
        ? buildWeatherUrl(selectedWeatherCity.slug)
        : editorMode === 'newsSources'
          ? buildNewsUrl(selectedNewsSource?.slug)
          : editorMode === 'directory'
            ? selectedDirectoryEntry
              ? `/imenik/${encodeURIComponent(getDirectoryEntrySlug(selectedDirectoryEntry))}`
              : '/imenik'
            : selectedTagSlug
              ? buildTagUrl(selectedTagSlug)
              : '/oznaka';
  const activePreviewLabel =
    editorMode === 'pages'
      ? formState.pageName
      : editorMode === 'weather'
        ? `Vreme ${selectedWeatherCity.name}`
        : editorMode === 'newsSources'
          ? `Novice ${selectedNewsSource?.name || ''}`
          : editorMode === 'directory'
            ? selectedDirectoryEntry?.name || 'Imenik'
            : `#${tagFormState.tagName || selectedTagSlug || 'oznaka'}`;

  const titleLength = (activePreviewState.metaTitle || '').length;
  const descLength = (activePreviewState.metaDescription || '').length;
  const customTagOverridesCount = Object.keys(tagSeoMap || {}).length;
  const customWeatherOverridesCount = Object.keys(weatherSeoMap || {}).length;
  const customNewsSourceOverridesCount = Object.keys(newsSourceSeoMap || {}).length;
  const customDirectoryOverridesCount = useMemo(
    () => directoryEntries.filter((entry) => hasCustomDirectoryEntrySeo(entry)).length,
    [directoryEntries]
  );

  if (pagesLoading || tagsLoading || weatherLoading || newsSourcesLoading) {
    return (
      <div className="flex flex-col items-center justify-center p-12 text-outline gap-3">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
        <span className="text-sm font-medium">Nalagam SEO nastavitve portala...</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6">
      {/* Header Banner */}
      <div className="flex flex-wrap items-center justify-between gap-4 p-5 rounded-2xl bg-surface-container-low border border-surface-container/60 relative overflow-hidden">
        <div className="flex flex-col gap-1 max-w-2xl relative z-10">
          <div className="flex items-center gap-2 flex-wrap">
            <span className="p-2 rounded-xl bg-primary/10 text-primary">
              <Sparkles className="w-5 h-5" />
            </span>
            <h2 className="font-headline-sm text-lg sm:text-xl font-bold text-on-surface">
              SEO & Meta oznake strani in #oznak
            </h2>
            <span className="px-2 py-0.5 rounded-full text-[11px] font-bold bg-primary/15 text-primary">
              Superadmin & Admin
            </span>
          </div>
          <p className="font-body-md text-xs sm:text-sm text-on-surface-variant leading-relaxed">
            Upravljajte unikatne naslove <strong className="text-on-surface">&lt;h1&gt;</strong>, podnaslove{' '}
            <strong className="text-on-surface">&lt;h2&gt;</strong>, meta naslove (
            <code className="text-xs bg-surface-container px-1 py-0.5 rounded">&lt;title&gt;</code>) in meta opise (
            <code className="text-xs bg-surface-container px-1 py-0.5 rounded">&lt;meta description&gt;</code>) za vse
            strani portala ter posamezne oznake (<code className="text-xs bg-surface-container px-1 py-0.5 rounded">/oznaka/...</code>).
          </p>
        </div>

        {/* Live Site Preview Quick Link */}
        <div className="flex items-center gap-2 relative z-10">
          <a
            href={activePreviewPath}
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-surface-container hover:bg-surface-container-high text-on-surface text-xs font-semibold transition-colors border border-surface-container"
            title="Odpri trenutno izbrano stran v novem zavihku"
          >
            <span>Odpri stran</span>
            <ExternalLink className="w-3.5 h-3.5 text-primary" />
          </a>
        </div>
      </div>

      {/* Mode Switcher: Pages vs Individual Tags */}
      <div className="flex flex-wrap items-center gap-2 border-b border-surface-container-low pb-3">
        <button
          type="button"
          onClick={() => {
            setEditorMode('pages');
            setFeedback(null);
          }}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer border ${
            editorMode === 'pages'
              ? 'bg-primary text-on-primary border-primary shadow-xs'
              : 'bg-surface-container-lowest hover:bg-surface-container text-on-surface-variant border-surface-container/60'
          }`}
        >
          <Globe className="w-4 h-4" />
          <span>Strani portala &amp; predloga oznak</span>
        </button>

        <button
          type="button"
          onClick={() => {
            setEditorMode('tags');
            setFeedback(null);
          }}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer border ${
            editorMode === 'tags'
              ? 'bg-primary text-on-primary border-primary shadow-xs'
              : 'bg-surface-container-lowest hover:bg-surface-container text-on-surface-variant border-surface-container/60'
          }`}
        >
          <Hash className="w-4 h-4" />
          <span>Posamezne oznake (#oznaka)</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
              editorMode === 'tags' ? 'bg-white/20 text-on-primary' : 'bg-primary/10 text-primary'
            }`}
          >
            {customTagOverridesCount} prilagojenih
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setEditorMode('weather');
            setFeedback(null);
          }}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer border ${
            editorMode === 'weather'
              ? 'bg-primary text-on-primary border-primary shadow-xs'
              : 'bg-surface-container-lowest hover:bg-surface-container text-on-surface-variant border-surface-container/60'
          }`}
        >
          <CloudSun className="w-4 h-4" />
          <span>Vreme po krajih (/vreme/...)</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
              editorMode === 'weather' ? 'bg-white/20 text-on-primary' : 'bg-primary/10 text-primary'
            }`}
          >
            {customWeatherOverridesCount} prilagojenih
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setEditorMode('newsSources');
            setFeedback(null);
          }}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer border ${
            editorMode === 'newsSources'
              ? 'bg-primary text-on-primary border-primary shadow-xs'
              : 'bg-surface-container-lowest hover:bg-surface-container text-on-surface-variant border-surface-container/60'
          }`}
        >
          <Rss className="w-4 h-4" />
          <span>RSS novice po virih (/novice/...)</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
              editorMode === 'newsSources' ? 'bg-white/20 text-on-primary' : 'bg-primary/10 text-primary'
            }`}
          >
            {customNewsSourceOverridesCount} prilagojenih
          </span>
        </button>

        <button
          type="button"
          onClick={() => {
            setEditorMode('directory');
            setFeedback(null);
          }}
          className={`px-4 py-2 rounded-xl text-xs sm:text-sm font-bold flex items-center gap-2 transition-all cursor-pointer border ${
            editorMode === 'directory'
              ? 'bg-primary text-on-primary border-primary shadow-xs'
              : 'bg-surface-container-lowest hover:bg-surface-container text-on-surface-variant border-surface-container/60'
          }`}
        >
          <Building2 className="w-4 h-4" />
          <span>Imenik (objave)</span>
          <span
            className={`px-1.5 py-0.5 rounded-md text-[10px] font-bold ${
              editorMode === 'directory' ? 'bg-white/20 text-on-primary' : 'bg-primary/10 text-primary'
            }`}
          >
            {customDirectoryOverridesCount} prilagojenih
          </span>
        </button>
      </div>

      {feedback && (
        <div
          className={`p-4 rounded-xl flex items-center gap-3 text-sm animate-in fade-in duration-200 ${
            feedback.type === 'success'
              ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border border-emerald-500/20'
              : 'bg-error/10 text-error border border-error/20'
          }`}
        >
          {feedback.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertCircle className="w-5 h-5 shrink-0 text-error" />
          )}
          <span>{feedback.message}</span>
        </div>
      )}

      {editorMode === 'pages' ? (
        /* Page Selection Bar */
        <div className="flex flex-col gap-2">
          <label className="text-xs font-bold uppercase tracking-wider text-outline px-1">
            Izberite stran za urejanje:
          </label>
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
            {pageKeys.map((key) => {
              const pageInfo = DEFAULT_PAGE_SEO[key];
              const isSelected = selectedPageId === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setSelectedPageId(key)}
                  className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs sm:text-sm font-semibold transition-all cursor-pointer border ${
                    isSelected
                      ? 'bg-primary text-on-primary border-primary shadow-xs'
                      : 'bg-surface-container-lowest hover:bg-surface-container text-on-surface-variant border-surface-container/60'
                  }`}
                >
                  {getPageIcon(key)}
                  <span>{pageInfo.pageName}</span>
                  <span className="text-[10px] opacity-75 font-mono">{pageInfo.path}</span>
                </button>
              );
            })}
          </div>
        </div>
      ) : editorMode === 'weather' ? (
        /* Weather Towns Selector Bar */
        <div className="flex flex-col gap-3 p-4 rounded-2xl bg-surface-container-lowest border border-surface-container/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <CloudSun className="w-4 h-4 text-primary" />
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface">
                Izberite slovenski kraj (/vreme/...) za SEO/GEO/AEO urejanje
              </span>
            </div>
            <span className="text-xs text-outline">
              {SLOVENIAN_WEATHER_CITIES.length} krajev
            </span>
          </div>

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Iskanje slovenskega kraja"
              value={weatherSearchQuery}
              onChange={(e) => setWeatherSearchQuery(e.target.value)}
              placeholder="Išči kraj ali regijo (npr. Ljubljana, Gorenjska)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-xs sm:text-sm text-on-surface"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 max-h-60 overflow-y-auto pt-1">
            {filteredWeatherCities.map((city) => {
              const isSelected = selectedWeatherCity.slug === city.slug;
              const hasCustomSeo = Boolean(weatherSeoMap?.[city.slug]);
              return (
                <button
                  key={city.slug}
                  type="button"
                  onClick={() => setSelectedWeatherSlug(city.slug)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                    isSelected
                      ? 'bg-primary text-on-primary border-primary shadow-xs'
                      : hasCustomSeo
                        ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border-emerald-500/30 hover:bg-emerald-500/20'
                        : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant border-surface-container/60'
                  }`}
                >
                  <MapPin className={`w-3 h-3 shrink-0 ${isSelected ? 'text-on-primary' : 'text-primary'}`} />
                  <span>{city.name}</span>
                  {hasCustomSeo && !isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Prilagojen SEO" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : editorMode === 'newsSources' ? (
        /* RSS News Sources Selector Bar */
        <div className="flex flex-col gap-3 p-4 rounded-2xl bg-surface-container-lowest border border-surface-container/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Rss className="w-4 h-4 text-primary" />
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface">
                Izberite RSS vir novic (/novice/...) za SEO urejanje
              </span>
            </div>
            <span className="text-xs text-outline">
              {rssSourcesList.length} virov
            </span>
          </div>

          <div className="relative max-w-md">
            <Search className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              aria-label="Iskanje RSS vira novic"
              value={newsSourceSearchQuery}
              onChange={(e) => setNewsSourceSearchQuery(e.target.value)}
              placeholder="Išči RSS vir (npr. RTV Slovenija, 24ur, Delo)..."
              className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-xs sm:text-sm text-on-surface"
            />
          </div>

          <div className="flex flex-wrap items-center gap-1.5 max-h-60 overflow-y-auto pt-1">
            {filteredNewsSources.map((src) => {
              const isSelected = selectedNewsSource?.slug === src.slug;
              const hasCustomSeo = Boolean(newsSourceSeoMap?.[src.slug]);
              return (
                <button
                  key={src.slug}
                  type="button"
                  onClick={() => setSelectedNewsSourceSlug(src.slug)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                    isSelected
                      ? 'bg-primary text-on-primary border-primary shadow-xs'
                      : hasCustomSeo
                        ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border-emerald-500/30 hover:bg-emerald-500/20'
                        : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant border-surface-container/60'
                  }`}
                >
                  <Rss className={`w-3 h-3 shrink-0 ${isSelected ? 'text-on-primary' : 'text-primary'}`} />
                  <span>{src.name}</span>
                  <span className="text-[10px] opacity-70 font-mono">/novice/{src.slug}</span>
                  {hasCustomSeo && !isSelected && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Prilagojen SEO" />
                  )}
                </button>
              );
            })}
          </div>
        </div>
      ) : editorMode === 'directory' ? (
        /* Imenik Single-Post Selector Bar */
        <div className="flex flex-col gap-3 p-4 rounded-2xl bg-surface-container-lowest border border-surface-container/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Building2 className="w-4 h-4 text-primary" />
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface">
                Izberite objavo v Imeniku (/imenik/...) za SEO urejanje
              </span>
            </div>
            <div className="flex items-center gap-2">
              <span className="text-xs text-outline tabular-nums">
                {filteredDirectoryEntries.length} / {directoryEntries.length} vnosov
              </span>
              <button
                type="button"
                onClick={loadDirectoryEntries}
                disabled={isLoadingDirectoryEntries}
                className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface-variant flex items-center gap-1.5 cursor-pointer border border-surface-container/60 disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isLoadingDirectoryEntries ? 'animate-spin' : ''}`} />
                <span>Osveži</span>
              </button>
            </div>
          </div>

          <div className="flex flex-col md:flex-row md:items-center gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Iskanje objave v Imeniku"
                value={directorySearchQuery}
                onChange={(e) => setDirectorySearchQuery(e.target.value)}
                placeholder="Išči podjetje, domeno, kategorijo ali kraj..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-xs sm:text-sm text-on-surface"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'all', label: 'Vsi' },
                  { id: 'custom', label: `Prilagojen SEO (${customDirectoryOverridesCount})` },
                  {
                    id: 'missing',
                    label: `Brez SEO (${Math.max(0, directoryEntries.length - customDirectoryOverridesCount)})`,
                  },
                  { id: 'published', label: 'Objavljeni' },
                  { id: 'pending', label: 'V čakanju' },
                ] as const
              ).map((filterItem) => (
                <button
                  key={filterItem.id}
                  type="button"
                  onClick={() => setDirectoryFilter(filterItem.id)}
                  className={`px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer border ${
                    directoryFilter === filterItem.id
                      ? 'bg-primary text-on-primary border-primary'
                      : 'bg-surface-container-low text-on-surface-variant border-surface-container/60 hover:bg-surface-container'
                  }`}
                >
                  {filterItem.label}
                </button>
              ))}
            </div>
          </div>

          {isLoadingDirectoryEntries && directoryEntries.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-outline py-3">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <span>Nalagam vnose iz Imenika...</span>
            </div>
          ) : filteredDirectoryEntries.length === 0 ? (
            <p className="text-xs text-outline py-2">
              Ni najdenih vnosov v Imeniku za izbrane pogoje iskanja.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 max-h-60 overflow-y-auto pt-1">
              {filteredDirectoryEntries.map((entry) => {
                const isSelected = selectedDirectoryEntry?.id === entry.id;
                const hasCustomSeo = hasCustomDirectoryEntrySeo(entry);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    onClick={() => setSelectedDirectoryEntryId(entry.id)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-primary text-on-primary border-primary shadow-xs'
                        : hasCustomSeo
                          ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border-emerald-500/30 hover:bg-emerald-500/20'
                          : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant border-surface-container/60'
                    }`}
                  >
                    <Building2 className={`w-3 h-3 shrink-0 ${isSelected ? 'text-on-primary' : 'text-primary'}`} />
                    <span>{entry.name}</span>
                    <span className="text-[10px] opacity-70">{entry.categoryName}</span>
                    {entry.status !== 'published' && (
                      <span
                        className={`text-[9px] px-1 py-0.2 rounded font-bold ${
                          isSelected
                            ? 'bg-white/20 text-on-primary'
                            : entry.status === 'pending'
                              ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300'
                              : 'bg-error/15 text-error'
                        }`}
                      >
                        {entry.status === 'pending' ? 'V čakanju' : 'Zavrnjeno'}
                      </span>
                    )}
                    {hasCustomSeo && !isSelected && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Prilagojen SEO" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      ) : (
        /* Individual Tags Selector Bar */
        <div className="flex flex-col gap-3 p-4 rounded-2xl bg-surface-container-lowest border border-surface-container/60">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <Hash className="w-4 h-4 text-primary" />
              <span className="text-xs font-bold uppercase tracking-wider text-on-surface">
                Izberite ali dodajte oznako (#oznaka) za SEO urejanje
              </span>
            </div>
            <button
              type="button"
              onClick={loadPortalTags}
              disabled={isLoadingTagsList}
              className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container text-xs font-semibold text-on-surface-variant flex items-center gap-1.5 cursor-pointer border border-surface-container/60 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${isLoadingTagsList ? 'animate-spin' : ''}`} />
              <span>Osveži seznam oznak</span>
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="relative">
              <Search className="w-4 h-4 text-outline absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                aria-label="Iskanje obstoječe oznake"
                value={tagSearchQuery}
                onChange={(e) => setTagSearchQuery(e.target.value)}
                placeholder="Išči obstoječo oznako (npr. ljubljana, koncerti)..."
                className="w-full pl-9 pr-3 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-xs sm:text-sm text-on-surface"
              />
            </div>

            <form onSubmit={handleAddCustomTag} className="flex items-center gap-2">
              <input
                type="text"
                aria-label="Nova oznaka za dodajanje"
                value={newTagInput}
                onChange={(e) => setNewTagInput(e.target.value)}
                placeholder="Dodaj novo oznako (npr. izleti v naravi)..."
                className="flex-1 px-3 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-xs sm:text-sm text-on-surface"
              />
              <button
                type="submit"
                disabled={!newTagInput.replace(/^#+/, '').trim()}
                className="px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Dodaj</span>
              </button>
            </form>
          </div>

          {isLoadingTagsList && allTagItems.length === 0 ? (
            <div className="flex items-center gap-2 text-xs text-outline py-3">
              <Loader2 className="w-4 h-4 animate-spin text-primary" />
              <span>Zbiram oznake iz objav, oglasov, dogodkov in imenika...</span>
            </div>
          ) : allTagItems.length === 0 ? (
            <p className="text-xs text-outline py-2">
              Ni najdenih oznak. Vnesite novo oznako zgoraj za urejanje SEO nastavitev.
            </p>
          ) : (
            <div className="flex flex-wrap items-center gap-1.5 max-h-44 overflow-y-auto pt-1">
              {allTagItems.map((item) => {
                const isSelected = selectedTagSlug === item.slug;
                return (
                  <button
                    key={item.slug}
                    type="button"
                    onClick={() => setSelectedTagSlug(item.slug)}
                    className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer border ${
                      isSelected
                        ? 'bg-primary text-on-primary border-primary shadow-xs'
                        : item.hasCustomSeo
                          ? 'bg-emerald-500/10 text-emerald-800 dark:text-emerald-200 border-emerald-500/30 hover:bg-emerald-500/20'
                          : 'bg-surface-container-low hover:bg-surface-container text-on-surface-variant border-surface-container/60'
                    }`}
                  >
                    <span>#{item.label}</span>
                    {item.count > 0 && (
                      <span
                        className={`text-[10px] px-1 rounded ${
                          isSelected ? 'bg-white/20 text-on-primary' : 'bg-surface-container text-outline'
                        }`}
                      >
                        {item.count}
                      </span>
                    )}
                    {item.hasCustomSeo && !isSelected && (
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" title="Prilagojen SEO" />
                    )}
                  </button>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* Editor & Live Preview Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left Form: Fields (7 cols) */}
        {editorMode === 'pages' ? (
          <form
            onSubmit={handleSave}
            className="lg:col-span-7 flex flex-col gap-5 bg-surface-container-lowest p-5 rounded-2xl border border-surface-container/60 shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-surface-container-low pb-3">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-on-surface text-base">
                  Urejanje SEO za: <span className="text-primary">{formState.pageName}</span>
                </span>
                <span className="text-xs font-mono text-outline bg-surface-container px-2 py-0.5 rounded">
                  {formState.path}
                </span>
              </div>

              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                disabled={isSaving}
                className="text-xs text-outline hover:text-error flex items-center gap-1 transition-colors cursor-pointer"
                title="Povrni privzete vrednosti za to stran"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Privzeto</span>
              </button>
            </div>

            {selectedPageId === 'tag' && (
              <div className="p-3 rounded-xl bg-primary/8 border border-primary/20 text-xs text-on-surface-variant leading-relaxed">
                Uporabite oznako <code className="font-mono font-bold text-primary">{'{{tag}}'}</code> v poljih H1, H2,
                Meta naslovu, Meta opisu ali Ključnih besedah — sistem jo samodejno zamenja z imenom posamezne oznake
                (npr. <span className="font-semibold text-on-surface">Ljubljana</span>), razen če za posamezno oznako
                določite lasten SEO v zavihku <span className="font-semibold text-on-surface">Posamezne oznake</span>.
              </div>
            )}

            {selectedPageId === 'weather-city' && (
              <div className="p-3 rounded-xl bg-primary/8 border border-primary/20 text-xs text-on-surface-variant leading-relaxed">
                Uporabite oznake{' '}
                <code className="font-mono font-bold text-primary">{'{{city}}'}</code> (npr. Ljubljana),{' '}
                <code className="font-mono font-bold text-primary">{'{{inCity}}'}</code> (npr. v Ljubljani),{' '}
                <code className="font-mono font-bold text-primary">{'{{forCity}}'}</code> (npr. Ljubljano) in{' '}
                <code className="font-mono font-bold text-primary">{'{{region}}'}</code> (npr. Osrednjeslovenska). Za
                posamezen kraj lahko nastavitve prilagodite v zavihku{' '}
                <span className="font-semibold text-on-surface">Vreme po krajih</span>.
              </div>
            )}

            {selectedPageId === 'news-source' && (
              <div className="p-3 rounded-xl bg-primary/8 border border-primary/20 text-xs text-on-surface-variant leading-relaxed">
                Uporabite oznako{' '}
                <code className="font-mono font-bold text-primary">{'{{source}}'}</code> (npr. RTV Slovenija) v poljih
                H1, H2, Meta naslovu, Meta opisu ali Ključnih besedah — sistem jo samodejno zamenja z imenom vira, razen
                če za posamezen vir določite lasten SEO v zavihku{' '}
                <span className="font-semibold text-on-surface">RSS novice po virih</span>.
              </div>
            )}

            {/* 1. H1 Tag */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="seo-h1" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Glavni naslov strani (H1)</span>
                  <span className="text-[11px] font-normal text-outline">| &lt;h1&gt; v glavi strani</span>
                </label>
                <span className="text-[11px] text-outline font-mono">{(formState.h1 || '').length} znakov</span>
              </div>
              <input
                id="seo-h1"
                type="text"
                value={formState.h1 || ''}
                onChange={(e) => handleChange('h1', e.target.value)}
                placeholder="Vnesite glavni H1 naslov..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                required
              />
              <p className="text-[11px] text-on-surface-variant">
                Glavni naslov, ki se prikaže na vrhu strani za obiskovalce in določa osrednjo temo za spletne iskalnike.
              </p>
            </div>

            {/* 2. H2 Tag */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="seo-h2" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Podnaslov strani (H2)</span>
                  <span className="text-[11px] font-normal text-outline">| &lt;h2&gt; pod H1</span>
                </label>
                <span className="text-[11px] text-outline font-mono">{(formState.h2 || '').length} znakov</span>
              </div>
              <textarea
                id="seo-h2"
                rows={2}
                value={formState.h2 || ''}
                onChange={(e) => handleChange('h2', e.target.value)}
                placeholder="Vnesite vsebinski H2 podnaslov..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm resize-none"
                required
              />
              <p className="text-[11px] text-on-surface-variant">
                Opisni podnaslov, ki razširja kontekst kategorije ali strani za iskalnike in bralce.
              </p>
            </div>

            {/* 3. Meta Title */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="seo-title" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Meta naslov (Title Tag)</span>
                  <span className="text-[11px] font-normal text-outline">| V zavihku in Googlu</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    titleLength >= 45 && titleLength <= 65
                      ? 'text-emerald-600 font-bold'
                      : titleLength > 65
                        ? 'text-amber-600'
                        : 'text-outline'
                  }`}
                >
                  {titleLength} / 60 znakov (priporočeno 50-60)
                </span>
              </div>
              <input
                id="seo-title"
                type="text"
                value={formState.metaTitle || ''}
                onChange={(e) => handleChange('metaTitle', e.target.value)}
                placeholder="Naslov strani | Portalko"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                required
              />
            </div>

            {/* 4. Meta Description */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="seo-desc" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Meta opis (Meta Description)</span>
                  <span className="text-[11px] font-normal text-outline">| Izvleček za iskalnike</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    descLength >= 120 && descLength <= 160
                      ? 'text-emerald-600 font-bold'
                      : descLength > 160
                        ? 'text-error'
                        : 'text-amber-600'
                  }`}
                >
                  {descLength} / 160 znakov (priporočeno 120-160)
                </span>
              </div>
              <textarea
                id="seo-desc"
                rows={3}
                value={formState.metaDescription || ''}
                onChange={(e) => handleChange('metaDescription', e.target.value)}
                placeholder="Privlačen opis vsebine strani med 120 in 160 znaki..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm resize-none"
                required
              />
              <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden mt-0.5">
                <div
                  className={`h-full transition-all duration-300 ${
                    descLength >= 120 && descLength <= 160
                      ? 'bg-emerald-500'
                      : descLength > 160
                        ? 'bg-error'
                        : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, (descLength / 160) * 100)}%` }}
                />
              </div>
            </div>

            {/* 5. Keywords */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="seo-keywords" className="text-xs font-bold text-on-surface">
                Ključne besede (Keywords)
              </label>
              <input
                id="seo-keywords"
                type="text"
                value={formState.metaKeywords || ''}
                onChange={(e) => handleChange('metaKeywords', e.target.value)}
                placeholder="novice, oglasi, dogodki, Slovenija..."
                className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
              />
            </div>

            {/* 6. Social Share Image (OG Image) */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="seo-image" className="text-xs font-bold text-on-surface">
                Slika za družbena omrežja (OG Image URL)
              </label>
              <input
                id="seo-image"
                type="text"
                value={formState.ogImage || ''}
                onChange={(e) => handleChange('ogImage', e.target.value)}
                placeholder="/favicon.png ali https://..."
                className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface font-mono text-xs"
              />
            </div>

            {/* Submit Button */}
            <div className="pt-2 flex items-center justify-between border-t border-surface-container-low gap-3">
              <span className="text-xs text-outline">
                Spremembe začnejo veljati takoj za vse obiskovalce.
              </span>
              <button
                type="submit"
                disabled={isSaving || !isAuthorized}
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Shranjujem...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Shrani SEO za {formState.pageName}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : editorMode === 'weather' ? (
          <form
            onSubmit={handleSaveWeatherSeo}
            className="lg:col-span-7 flex flex-col gap-5 bg-surface-container-lowest p-5 rounded-2xl border border-surface-container/60 shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-surface-container-low pb-3 gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-on-surface text-base">
                  SEO za vreme: <span className="text-primary">{selectedWeatherCity.name}</span>
                </span>
                <span className="text-xs font-mono text-outline bg-surface-container px-2 py-0.5 rounded">
                  {buildWeatherUrl(selectedWeatherCity.slug)}
                </span>
                <span className="text-[11px] text-outline">
                  {selectedWeatherCity.region} ({selectedWeatherCity.lat.toFixed(2)}°, {selectedWeatherCity.lon.toFixed(2)}°)
                </span>
                {Boolean(weatherSeoMap?.[selectedWeatherCity.slug]) ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    Prilagojen SEO
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-container text-outline">
                    Uporablja predlogo krajev
                  </span>
                )}
              </div>

              {Boolean(weatherSeoMap?.[selectedWeatherCity.slug]) && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteWeatherOpen(true)}
                  disabled={isSaving}
                  className="text-xs text-outline hover:text-error flex items-center gap-1 transition-colors cursor-pointer"
                  title="Odstrani prilagoditev in uporabi globalno predlogo krajev"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Odstrani prilagoditev</span>
                </button>
              )}
            </div>

            {/* Weather H1 */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="weather-seo-h1" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Glavni naslov (H1)</span>
                  <span className="text-[11px] font-normal text-outline">| &lt;h1&gt; na vrhu strani kraja</span>
                </label>
                <span className="text-[11px] text-outline font-mono">{(weatherFormState.h1 || '').length} znakov</span>
              </div>
              <input
                id="weather-seo-h1"
                type="text"
                value={weatherFormState.h1 || ''}
                onChange={(e) => handleWeatherFieldChange('h1', e.target.value)}
                placeholder={`Vreme ${selectedWeatherCity.name}`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                required
              />
            </div>

            {/* Weather H2 */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="weather-seo-h2" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Podnaslov (H2)</span>
                  <span className="text-[11px] font-normal text-outline">| &lt;h2&gt; pod H1</span>
                </label>
                <span className="text-[11px] text-outline font-mono">{(weatherFormState.h2 || '').length} znakov</span>
              </div>
              <textarea
                id="weather-seo-h2"
                rows={2}
                value={weatherFormState.h2 || ''}
                onChange={(e) => handleWeatherFieldChange('h2', e.target.value)}
                placeholder="Opisni podnaslov za vremensko napoved kraja..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm resize-none"
                required
              />
            </div>

            {/* Weather Meta Title */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="weather-seo-title" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Meta naslov (Title Tag)</span>
                  <span className="text-[11px] font-normal text-outline">| V zavihku in Googlu</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    titleLength >= 45 && titleLength <= 65
                      ? 'text-emerald-600 font-bold'
                      : titleLength > 65
                        ? 'text-amber-600'
                        : 'text-outline'
                  }`}
                >
                  {titleLength} / 60 znakov
                </span>
              </div>
              <input
                id="weather-seo-title"
                type="text"
                value={weatherFormState.metaTitle || ''}
                onChange={(e) => handleWeatherFieldChange('metaTitle', e.target.value)}
                placeholder={`Vreme ${selectedWeatherCity.name} | Portalko`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                required
              />
            </div>

            {/* Weather Meta Description */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="weather-seo-desc" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Meta opis (Meta Description)</span>
                  <span className="text-[11px] font-normal text-outline">| Izvleček za iskalnike &amp; AEO</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    descLength >= 120 && descLength <= 160
                      ? 'text-emerald-600 font-bold'
                      : descLength > 160
                        ? 'text-error'
                        : 'text-amber-600'
                  }`}
                >
                  {descLength} / 160 znakov
                </span>
              </div>
              <textarea
                id="weather-seo-desc"
                rows={3}
                value={weatherFormState.metaDescription || ''}
                onChange={(e) => handleWeatherFieldChange('metaDescription', e.target.value)}
                placeholder="Opis vremenske strani kraja med 120 in 160 znaki..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm resize-none"
                required
              />
              <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden mt-0.5">
                <div
                  className={`h-full transition-all duration-300 ${
                    descLength >= 120 && descLength <= 160
                      ? 'bg-emerald-500'
                      : descLength > 160
                        ? 'bg-error'
                        : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, (descLength / 160) * 100)}%` }}
                />
              </div>
            </div>

            {/* Weather Keywords */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="weather-seo-keywords" className="text-xs font-bold text-on-surface">
                Ključne besede (Keywords)
              </label>
              <input
                id="weather-seo-keywords"
                type="text"
                value={weatherFormState.metaKeywords || ''}
                onChange={(e) => handleWeatherFieldChange('metaKeywords', e.target.value)}
                placeholder={`vreme ${selectedWeatherCity.name}, vremenska napoved...`}
                className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
              />
            </div>

            {/* Weather OG Image & Optional Canonical */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="weather-seo-image" className="text-xs font-bold text-on-surface">
                  Slika za družbena omrežja (OG Image URL)
                </label>
                <input
                  id="weather-seo-image"
                  type="text"
                  value={weatherFormState.ogImage || ''}
                  onChange={(e) => handleWeatherFieldChange('ogImage', e.target.value)}
                  placeholder="/favicon.png ali https://..."
                  className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface font-mono text-xs"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="weather-seo-canonical" className="text-xs font-bold text-on-surface">
                  Kanonični URL (neobvezno)
                </label>
                <input
                  id="weather-seo-canonical"
                  type="text"
                  value={weatherFormState.canonicalUrl || ''}
                  onChange={(e) => handleWeatherFieldChange('canonicalUrl', e.target.value)}
                  placeholder={`https://portalko.net${buildWeatherUrl(selectedWeatherCity.slug)}`}
                  className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface font-mono text-xs"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-surface-container-low gap-3">
              <span className="text-xs text-outline">
                Prilagoditev velja takoj na portalu, v GEO oznakah in v SSR predogledih.
              </span>
              <button
                type="submit"
                disabled={isSaving || !isAuthorized}
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Shranjujem...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Shrani SEO za {selectedWeatherCity.name}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : editorMode === 'newsSources' && selectedNewsSource ? (
          <form
            onSubmit={handleSaveNewsSourceSeo}
            className="lg:col-span-7 flex flex-col gap-5 bg-surface-container-lowest p-5 rounded-2xl border border-surface-container/60 shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-surface-container-low pb-3 gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-on-surface text-base">
                  SEO za RSS vir: <span className="text-primary">{selectedNewsSource.name}</span>
                </span>
                <span className="text-xs font-mono text-outline bg-surface-container px-2 py-0.5 rounded">
                  {buildNewsUrl(selectedNewsSource.slug)}
                </span>
                {Boolean(newsSourceSeoMap?.[selectedNewsSource.slug]) ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    Prilagojen SEO
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-container text-outline">
                    Uporablja predlogo RSS virov
                  </span>
                )}
              </div>

              {Boolean(newsSourceSeoMap?.[selectedNewsSource.slug]) && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteNewsSourceOpen(true)}
                  disabled={isSaving}
                  className="text-xs text-outline hover:text-error flex items-center gap-1 transition-colors cursor-pointer"
                  title="Odstrani prilagoditev in uporabi globalno predlogo RSS virov"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Odstrani prilagoditev</span>
                </button>
              )}
            </div>

            {/* News Source H1 */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="news-source-seo-h1" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Glavni naslov (H1)</span>
                  <span className="text-[11px] font-normal text-outline">| &lt;h1&gt; na vrhu strani vira</span>
                </label>
                <span className="text-[11px] text-outline font-mono">{(newsSourceFormState.h1 || '').length} znakov</span>
              </div>
              <input
                id="news-source-seo-h1"
                type="text"
                value={newsSourceFormState.h1 || ''}
                onChange={(e) => handleNewsSourceFieldChange('h1', e.target.value)}
                placeholder={`Novice ${selectedNewsSource.name}`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                required
              />
            </div>

            {/* News Source H2 */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="news-source-seo-h2" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Podnaslov (H2)</span>
                  <span className="text-[11px] font-normal text-outline">| &lt;h2&gt; pod H1</span>
                </label>
                <span className="text-[11px] text-outline font-mono">{(newsSourceFormState.h2 || '').length} znakov</span>
              </div>
              <textarea
                id="news-source-seo-h2"
                rows={2}
                value={newsSourceFormState.h2 || ''}
                onChange={(e) => handleNewsSourceFieldChange('h2', e.target.value)}
                placeholder={`Opisni podnaslov za novice iz vira ${selectedNewsSource.name}...`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm resize-none"
                required
              />
            </div>

            {/* News Source Meta Title */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="news-source-seo-title" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Meta naslov (Title Tag)</span>
                  <span className="text-[11px] font-normal text-outline">| V zavihku in Googlu</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    titleLength >= 45 && titleLength <= 65
                      ? 'text-emerald-600 font-bold'
                      : titleLength > 65
                        ? 'text-amber-600'
                        : 'text-outline'
                  }`}
                >
                  {titleLength} / 60 znakov
                </span>
              </div>
              <input
                id="news-source-seo-title"
                type="text"
                value={newsSourceFormState.metaTitle || ''}
                onChange={(e) => handleNewsSourceFieldChange('metaTitle', e.target.value)}
                placeholder={`Novice ${selectedNewsSource.name} | Portalko`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                required
              />
            </div>

            {/* News Source Meta Description */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="news-source-seo-desc" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Meta opis (Meta Description)</span>
                  <span className="text-[11px] font-normal text-outline">| Izvleček za iskalnike</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    descLength >= 120 && descLength <= 160
                      ? 'text-emerald-600 font-bold'
                      : descLength > 160
                        ? 'text-error'
                        : 'text-amber-600'
                  }`}
                >
                  {descLength} / 160 znakov
                </span>
              </div>
              <textarea
                id="news-source-seo-desc"
                rows={3}
                value={newsSourceFormState.metaDescription || ''}
                onChange={(e) => handleNewsSourceFieldChange('metaDescription', e.target.value)}
                placeholder={`Opis strani novic za vir ${selectedNewsSource.name} med 120 in 160 znaki...`}
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm resize-none"
                required
              />
              <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden mt-0.5">
                <div
                  className={`h-full transition-all duration-300 ${
                    descLength >= 120 && descLength <= 160
                      ? 'bg-emerald-500'
                      : descLength > 160
                        ? 'bg-error'
                        : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, (descLength / 160) * 100)}%` }}
                />
              </div>
            </div>

            {/* News Source Keywords */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="news-source-seo-keywords" className="text-xs font-bold text-on-surface">
                Ključne besede (Keywords)
              </label>
              <input
                id="news-source-seo-keywords"
                type="text"
                value={newsSourceFormState.metaKeywords || ''}
                onChange={(e) => handleNewsSourceFieldChange('metaKeywords', e.target.value)}
                placeholder={`novice ${selectedNewsSource.name}, ${selectedNewsSource.name}, RSS novice...`}
                className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
              />
            </div>

            {/* News Source OG Image & Optional Canonical */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="news-source-seo-image" className="text-xs font-bold text-on-surface">
                  Slika za družbena omrežja (OG Image URL)
                </label>
                <input
                  id="news-source-seo-image"
                  type="text"
                  value={newsSourceFormState.ogImage || ''}
                  onChange={(e) => handleNewsSourceFieldChange('ogImage', e.target.value)}
                  placeholder="/favicon.png ali https://..."
                  className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface font-mono text-xs"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="news-source-seo-canonical" className="text-xs font-bold text-on-surface">
                  Kanonični URL (neobvezno)
                </label>
                <input
                  id="news-source-seo-canonical"
                  type="text"
                  value={newsSourceFormState.canonicalUrl || ''}
                  onChange={(e) => handleNewsSourceFieldChange('canonicalUrl', e.target.value)}
                  placeholder={`https://portalko.net${buildNewsUrl(selectedNewsSource.slug)}`}
                  className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface font-mono text-xs"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-surface-container-low gap-3">
              <span className="text-xs text-outline">
                Prilagoditev velja takoj na portalu in v SSR predogledih.
              </span>
              <button
                type="submit"
                disabled={isSaving || !isAuthorized}
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Shranjujem...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Shrani SEO za {selectedNewsSource.name}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        ) : editorMode === 'directory' ? (
          !selectedDirectoryEntry ? (
            <div className="lg:col-span-7 bg-surface-container-lowest p-8 rounded-2xl border border-surface-container/60 flex flex-col items-center justify-center text-center gap-2 text-outline">
              <Building2 className="w-8 h-8 text-primary/60" />
              <p className="text-sm font-semibold text-on-surface">
                Izberite objavo v Imeniku za urejanje SEO nastavitev
              </p>
              <p className="text-xs">
                Vsakemu podjetju v Imeniku lahko določite unikatne H1, H2, Meta naslov, Meta opis, ključne besede, OG sliko, kanonični URL in GEO podatke.
              </p>
            </div>
          ) : (
            <form
              onSubmit={handleSaveDirectorySeo}
              className="lg:col-span-7 flex flex-col gap-5 bg-surface-container-lowest p-5 rounded-2xl border border-surface-container/60 shadow-xs"
            >
              <div className="flex items-center justify-between border-b border-surface-container-low pb-3 gap-2 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-bold text-on-surface text-base">
                    SEO za Imenik: <span className="text-primary">{selectedDirectoryEntry.name}</span>
                  </span>
                  <span className="text-xs font-mono text-outline bg-surface-container px-2 py-0.5 rounded">
                    /imenik/{getDirectoryEntrySlug(selectedDirectoryEntry)}
                  </span>
                  {hasCustomDirectoryEntrySeo(selectedDirectoryEntry) ? (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                      Prilagojen SEO
                    </span>
                  ) : (
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-container text-outline">
                      Samodejni privzeti SEO
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleAutoFillDirectorySeo}
                    className="text-xs text-primary hover:underline flex items-center gap-1 cursor-pointer font-semibold"
                    title="Samodejno zapolni privzete SEO vrednosti iz podatkov vnosa"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Samodejno izpolni</span>
                  </button>
                  {hasCustomDirectoryEntrySeo(selectedDirectoryEntry) && (
                    <button
                      type="button"
                      onClick={() => setConfirmResetDirectoryOpen(true)}
                      disabled={isSaving}
                      className="text-xs text-outline hover:text-error flex items-center gap-1 transition-colors cursor-pointer"
                      title="Odstrani prilagoditve in povrni samodejni SEO"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Odstrani prilagoditev</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Entry H1 */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="dir-seo-h1" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                    <span>Glavni naslov (H1)</span>
                    <span className="text-[11px] font-normal text-outline">| &lt;h1&gt; na vrhu strani podjetja</span>
                  </label>
                  <span className="text-[11px] text-outline font-mono">{(directoryFormState.seoH1 || '').length} znakov</span>
                </div>
                <input
                  id="dir-seo-h1"
                  type="text"
                  maxLength={160}
                  value={directoryFormState.seoH1 || ''}
                  onChange={(e) => handleDirectoryFieldChange('seoH1', e.target.value)}
                  placeholder={selectedDirectoryEntry.name}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                  required
                />
              </div>

              {/* Entry H2 */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="dir-seo-h2" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                    <span>Podnaslov (H2)</span>
                    <span className="text-[11px] font-normal text-outline">| &lt;h2&gt; nad predstavitvijo</span>
                  </label>
                  <span className="text-[11px] text-outline font-mono">{(directoryFormState.seoH2 || '').length} znakov</span>
                </div>
                <input
                  id="dir-seo-h2"
                  type="text"
                  maxLength={320}
                  value={directoryFormState.seoH2 || ''}
                  onChange={(e) => handleDirectoryFieldChange('seoH2', e.target.value)}
                  placeholder="Predstavitev podjetja in spletne strani"
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                />
              </div>

              {/* Entry Meta Title */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="dir-seo-title" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                    <span>Meta naslov (Title Tag)</span>
                    <span className="text-[11px] font-normal text-outline">| V zavihku in Googlu</span>
                  </label>
                  <span
                    className={`text-[11px] font-mono ${
                      titleLength >= 45 && titleLength <= 65
                        ? 'text-emerald-600 font-bold'
                        : titleLength > 65
                          ? 'text-amber-600'
                          : 'text-outline'
                    }`}
                  >
                    {titleLength} / 60 znakov
                  </span>
                </div>
                <input
                  id="dir-seo-title"
                  type="text"
                  maxLength={160}
                  value={directoryFormState.seoTitle || ''}
                  onChange={(e) => handleDirectoryFieldChange('seoTitle', e.target.value)}
                  placeholder={`${selectedDirectoryEntry.name} | Imenik Portalko`}
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                  required
                />
              </div>

              {/* Entry Meta Description */}
              <div className="flex flex-col gap-1.5">
                <div className="flex items-center justify-between">
                  <label htmlFor="dir-seo-desc" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                    <span>Meta opis (Meta Description)</span>
                    <span className="text-[11px] font-normal text-outline">| Izvleček za iskalnike &amp; AI</span>
                  </label>
                  <span
                    className={`text-[11px] font-mono ${
                      descLength >= 120 && descLength <= 160
                        ? 'text-emerald-600 font-bold'
                        : descLength > 160
                          ? 'text-error'
                          : 'text-amber-600'
                    }`}
                  >
                    {descLength} / 160 znakov
                  </span>
                </div>
                <textarea
                  id="dir-seo-desc"
                  rows={3}
                  maxLength={320}
                  value={directoryFormState.metaDescription || ''}
                  onChange={(e) => handleDirectoryFieldChange('metaDescription', e.target.value)}
                  placeholder="Opis podjetja za Google in AI povzetke med 120 in 160 znaki..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm resize-none"
                  required
                />
                <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden mt-0.5">
                  <div
                    className={`h-full transition-all duration-300 ${
                      descLength >= 120 && descLength <= 160
                        ? 'bg-emerald-500'
                        : descLength > 160
                          ? 'bg-error'
                          : 'bg-amber-500'
                    }`}
                    style={{ width: `${Math.min(100, (descLength / 160) * 100)}%` }}
                  />
                </div>
              </div>

              {/* Focus Keyword & Keywords */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="dir-seo-focus" className="text-xs font-bold text-on-surface">
                    Fokusna ključna beseda / fraza
                  </label>
                  <input
                    id="dir-seo-focus"
                    type="text"
                    maxLength={120}
                    value={directoryFormState.focusKeyword || ''}
                    onChange={(e) => handleDirectoryFieldChange('focusKeyword', e.target.value)}
                    placeholder={`npr. ${selectedDirectoryEntry.categoryName.toLowerCase()} ${selectedDirectoryEntry.location || 'Slovenija'}`}
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="dir-seo-keywords" className="text-xs font-bold text-on-surface">
                    Ključne besede (Keywords)
                  </label>
                  <input
                    id="dir-seo-keywords"
                    type="text"
                    maxLength={400}
                    value={directoryFormState.metaKeywords || ''}
                    onChange={(e) => handleDirectoryFieldChange('metaKeywords', e.target.value)}
                    placeholder={`${selectedDirectoryEntry.name}, ${selectedDirectoryEntry.categoryName}, ...`}
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                  />
                </div>
              </div>

              {/* OG Image & Canonical URL */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="dir-seo-image" className="text-xs font-bold text-on-surface">
                    Slika za družbena omrežja (OG Image URL)
                  </label>
                  <input
                    id="dir-seo-image"
                    type="text"
                    maxLength={500}
                    value={directoryFormState.ogImage || ''}
                    onChange={(e) => handleDirectoryFieldChange('ogImage', e.target.value)}
                    placeholder="/favicon.png ali https://..."
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface font-mono text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="dir-seo-canonical" className="text-xs font-bold text-on-surface">
                    Kanonični URL (neobvezno)
                  </label>
                  <input
                    id="dir-seo-canonical"
                    type="text"
                    maxLength={500}
                    value={directoryFormState.canonicalUrl || ''}
                    onChange={(e) => handleDirectoryFieldChange('canonicalUrl', e.target.value)}
                    placeholder={`https://portalko.net/imenik/${getDirectoryEntrySlug(selectedDirectoryEntry)}`}
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface font-mono text-xs"
                  />
                </div>
              </div>

              {/* GEO & Schema Extras */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 pt-2 border-t border-surface-container-low">
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="dir-seo-geo" className="text-xs font-bold text-on-surface">
                    GEO območje storitev
                  </label>
                  <input
                    id="dir-seo-geo"
                    type="text"
                    maxLength={200}
                    value={directoryFormState.geoAreaServed || ''}
                    onChange={(e) => handleDirectoryFieldChange('geoAreaServed', e.target.value)}
                    placeholder="npr. Osrednja Slovenija, EU"
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-xs"
                  />
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="dir-seo-price" className="text-xs font-bold text-on-surface">
                    Cenovni razred (Schema)
                  </label>
                  <select
                    id="dir-seo-price"
                    value={directoryFormState.priceRange || ''}
                    onChange={(e) => handleDirectoryFieldChange('priceRange', e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-xs"
                  >
                    <option value="">Ni določeno</option>
                    <option value="€">€ (Ugodno)</option>
                    <option value="€€">€€ (Srednji razred)</option>
                    <option value="€€€">€€€ (Višji razred)</option>
                    <option value="€€€€">€€€€ (Premium)</option>
                  </select>
                </div>
                <div className="flex flex-col gap-1.5">
                  <label htmlFor="dir-seo-founded" className="text-xs font-bold text-on-surface">
                    Leto ustanovitve
                  </label>
                  <input
                    id="dir-seo-founded"
                    type="text"
                    maxLength={20}
                    value={directoryFormState.foundingYear || ''}
                    onChange={(e) => handleDirectoryFieldChange('foundingYear', e.target.value)}
                    placeholder="npr. 2005"
                    className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-xs"
                  />
                </div>
              </div>

              <div className="pt-2 flex items-center justify-between border-t border-surface-container-low gap-3 flex-wrap">
                <span className="text-xs text-outline">
                  Prilagoditev velja takoj na strani podjetja, v Schema.org JSON-LD in v SSR predogledih.
                </span>
                <button
                  type="submit"
                  disabled={isSaving || !isAuthorized}
                  className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {isSaving ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Shranjujem...</span>
                    </>
                  ) : (
                    <>
                      <Save className="w-4 h-4" />
                      <span>Shrani SEO za {selectedDirectoryEntry.name}</span>
                    </>
                  )}
                </button>
              </div>
            </form>
          )
        ) : !selectedTagSlug ? (
          <div className="lg:col-span-7 bg-surface-container-lowest p-8 rounded-2xl border border-surface-container/60 flex flex-col items-center justify-center text-center gap-2 text-outline">
            <Hash className="w-8 h-8 text-primary/60" />
            <p className="text-sm font-semibold text-on-surface">Izberite oznako zgoraj ali dodajte novo oznako</p>
            <p className="text-xs">
              Vsaki oznaki lahko določite unikatne H1, H2, Meta naslov, Meta opis, ključne besede in OG sliko.
            </p>
          </div>
        ) : (
          <form
            onSubmit={handleSaveTagSeo}
            className="lg:col-span-7 flex flex-col gap-5 bg-surface-container-lowest p-5 rounded-2xl border border-surface-container/60 shadow-xs"
          >
            <div className="flex items-center justify-between border-b border-surface-container-low pb-3 gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="font-bold text-on-surface text-base">
                  SEO za oznako: <span className="text-primary">#{tagFormState.tagName || selectedTagSlug}</span>
                </span>
                <span className="text-xs font-mono text-outline bg-surface-container px-2 py-0.5 rounded">
                  {buildTagUrl(selectedTagSlug)}
                </span>
                {Boolean(tagSeoMap?.[selectedTagSlug]) ? (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-500/15 text-emerald-700 dark:text-emerald-300">
                    Prilagojen SEO
                  </span>
                ) : (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-container text-outline">
                    Uporablja globalno predlogo
                  </span>
                )}
              </div>

              {Boolean(tagSeoMap?.[selectedTagSlug]) && (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteTagOpen(true)}
                  disabled={isSaving}
                  className="text-xs text-outline hover:text-error flex items-center gap-1 transition-colors cursor-pointer"
                  title="Odstrani prilagoditev in uporabi globalno predlogo oznak"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Odstrani prilagoditev</span>
                </button>
              )}
            </div>

            {/* Display Name of Tag */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tag-seo-name" className="text-xs font-bold text-on-surface">
                Prikazno ime oznake (brez #)
              </label>
              <input
                id="tag-seo-name"
                type="text"
                value={tagFormState.tagName || ''}
                onChange={(e) => handleTagFieldChange('tagName', e.target.value)}
                placeholder="npr. Ljubljana"
                className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                required
              />
            </div>

            {/* Tag H1 */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="tag-seo-h1" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Glavni naslov oznake (H1)</span>
                  <span className="text-[11px] font-normal text-outline">| &lt;h1&gt; na vrhu strani oznake</span>
                </label>
                <span className="text-[11px] text-outline font-mono">{(tagFormState.h1 || '').length} znakov</span>
              </div>
              <input
                id="tag-seo-h1"
                type="text"
                value={tagFormState.h1 || ''}
                onChange={(e) => handleTagFieldChange('h1', e.target.value)}
                placeholder="#Oznaka ali opisni H1 naslov..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                required
              />
            </div>

            {/* Tag H2 */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="tag-seo-h2" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Podnaslov oznake (H2)</span>
                  <span className="text-[11px] font-normal text-outline">| &lt;h2&gt; pod H1</span>
                </label>
                <span className="text-[11px] text-outline font-mono">{(tagFormState.h2 || '').length} znakov</span>
              </div>
              <textarea
                id="tag-seo-h2"
                rows={2}
                value={tagFormState.h2 || ''}
                onChange={(e) => handleTagFieldChange('h2', e.target.value)}
                placeholder="Opisni H2 podnaslov za stran te oznake..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm resize-none"
                required
              />
            </div>

            {/* Tag Meta Title */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="tag-seo-title" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Meta naslov (Title Tag)</span>
                  <span className="text-[11px] font-normal text-outline">| V zavihku in Googlu</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    titleLength >= 45 && titleLength <= 65
                      ? 'text-emerald-600 font-bold'
                      : titleLength > 65
                        ? 'text-amber-600'
                        : 'text-outline'
                  }`}
                >
                  {titleLength} / 60 znakov
                </span>
              </div>
              <input
                id="tag-seo-title"
                type="text"
                value={tagFormState.metaTitle || ''}
                onChange={(e) => handleTagFieldChange('metaTitle', e.target.value)}
                placeholder="Naslov oznake | Portalko"
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
                required
              />
            </div>

            {/* Tag Meta Description */}
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center justify-between">
                <label htmlFor="tag-seo-desc" className="text-xs font-bold text-on-surface flex items-center gap-1.5">
                  <span>Meta opis (Meta Description)</span>
                  <span className="text-[11px] font-normal text-outline">| Izvleček za iskalnike</span>
                </label>
                <span
                  className={`text-[11px] font-mono ${
                    descLength >= 120 && descLength <= 160
                      ? 'text-emerald-600 font-bold'
                      : descLength > 160
                        ? 'text-error'
                        : 'text-amber-600'
                  }`}
                >
                  {descLength} / 160 znakov
                </span>
              </div>
              <textarea
                id="tag-seo-desc"
                rows={3}
                value={tagFormState.metaDescription || ''}
                onChange={(e) => handleTagFieldChange('metaDescription', e.target.value)}
                placeholder="Opis oznake med 120 in 160 znaki..."
                className="w-full px-3.5 py-2.5 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm resize-none"
                required
              />
              <div className="w-full h-1.5 bg-surface-container rounded-full overflow-hidden mt-0.5">
                <div
                  className={`h-full transition-all duration-300 ${
                    descLength >= 120 && descLength <= 160
                      ? 'bg-emerald-500'
                      : descLength > 160
                        ? 'bg-error'
                        : 'bg-amber-500'
                  }`}
                  style={{ width: `${Math.min(100, (descLength / 160) * 100)}%` }}
                />
              </div>
            </div>

            {/* Tag Keywords */}
            <div className="flex flex-col gap-1.5">
              <label htmlFor="tag-seo-keywords" className="text-xs font-bold text-on-surface">
                Ključne besede (Keywords)
              </label>
              <input
                id="tag-seo-keywords"
                type="text"
                value={tagFormState.metaKeywords || ''}
                onChange={(e) => handleTagFieldChange('metaKeywords', e.target.value)}
                placeholder="ključna beseda 1, ključna beseda 2..."
                className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface text-sm"
              />
            </div>

            {/* Tag OG Image & Optional Canonical */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="flex flex-col gap-1.5">
                <label htmlFor="tag-seo-image" className="text-xs font-bold text-on-surface">
                  Slika za družbena omrežja (OG Image URL)
                </label>
                <input
                  id="tag-seo-image"
                  type="text"
                  value={tagFormState.ogImage || ''}
                  onChange={(e) => handleTagFieldChange('ogImage', e.target.value)}
                  placeholder="/favicon.png ali https://..."
                  className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface font-mono text-xs"
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="tag-seo-canonical" className="text-xs font-bold text-on-surface">
                  Kanonični URL (neobvezno)
                </label>
                <input
                  id="tag-seo-canonical"
                  type="text"
                  value={tagFormState.canonicalUrl || ''}
                  onChange={(e) => handleTagFieldChange('canonicalUrl', e.target.value)}
                  placeholder={`https://portalko.net${buildTagUrl(selectedTagSlug)}`}
                  className="w-full px-3.5 py-2 rounded-xl bg-surface-container-low border border-surface-container focus:border-primary focus:outline-none text-on-surface font-mono text-xs"
                />
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between border-t border-surface-container-low gap-3">
              <span className="text-xs text-outline">
                Prilagoditev velja takoj na portalu, v SSR in v predogledih deljenja.
              </span>
              <button
                type="submit"
                disabled={isSaving || !isAuthorized}
                className="px-5 py-2.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-semibold text-sm transition-all shadow-sm flex items-center gap-2 cursor-pointer disabled:opacity-50"
              >
                {isSaving ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Shranjujem...</span>
                  </>
                ) : (
                  <>
                    <Save className="w-4 h-4" />
                    <span>Shrani SEO za #{tagFormState.tagName || selectedTagSlug}</span>
                  </>
                )}
              </button>
            </div>
          </form>
        )}

        {/* Right Column: Live Previews (5 cols) */}
        <div className="lg:col-span-5 flex flex-col gap-6">
          {/* 1. Google SERP Preview Card */}
          <div className="bg-surface-container-lowest p-5 rounded-2xl border border-surface-container/60 shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-surface-container-low pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-outline flex items-center gap-1.5">
                <Search className="w-3.5 h-3.5 text-primary" />
                <span>Google predogled zadetka</span>
              </span>
              <span className="text-[11px] text-emerald-600 dark:text-emerald-400 font-semibold flex items-center gap-1">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                V živo
              </span>
            </div>

            <div className="p-4 rounded-xl bg-surface border border-surface-container-low/70 flex flex-col gap-1.5">
              <div className="flex items-center gap-2 text-xs text-on-surface-variant">
                <div className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary">
                  P
                </div>
                <div className="flex flex-col leading-none">
                  <span className="text-xs font-medium text-on-surface">Portalko.net</span>
                  <span className="text-[11px] text-outline font-mono">
                    https://portalko.net{activePreviewPath === '/' ? '' : activePreviewPath}
                  </span>
                </div>
              </div>

              <h4 className="text-blue-600 dark:text-blue-400 font-medium text-base hover:underline cursor-pointer line-clamp-1 leading-snug">
                {activePreviewState.metaTitle || 'Portalko – Slovenski portal za novice, male oglase in dogodke'}
              </h4>

              <p className="text-xs text-on-surface-variant line-clamp-2 leading-relaxed">
                {activePreviewState.metaDescription ||
                  'Portalko je osrednji slovenski spletni portal za novice, male oglase in dogodke.'}
              </p>
            </div>
          </div>

          {/* 2. On-Page Headings Hierarchy Preview */}
          <div className="bg-surface-container-lowest p-5 rounded-2xl border border-surface-container/60 shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-surface-container-low pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-outline flex items-center gap-1.5">
                <Layers className="w-3.5 h-3.5 text-primary" />
                <span>Hierarhija naslovov na strani</span>
              </span>
            </div>

            <div className="p-4 rounded-xl bg-surface-container-low/60 border border-surface-container/40 flex flex-col gap-2.5">
              <div className="flex items-start gap-2">
                <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-primary text-on-primary font-mono shrink-0">
                  H1
                </span>
                <span className="font-bold text-sm text-on-surface leading-tight">
                  {activePreviewState.h1 || 'Privzeti H1 naslov'}
                </span>
              </div>

              <div className="flex items-start gap-2 pl-3 border-l-2 border-primary/30">
                <span className="px-1.5 py-0.5 rounded text-[10px] font-extrabold bg-secondary text-on-secondary font-mono shrink-0">
                  H2
                </span>
                <span className="text-xs text-on-surface-variant leading-snug">
                  {activePreviewState.h2 || 'Privzeti H2 podnaslov'}
                </span>
              </div>
            </div>
          </div>

          {/* 3. Social Share Card Preview */}
          <div className="bg-surface-container-lowest p-5 rounded-2xl border border-surface-container/60 shadow-xs flex flex-col gap-3">
            <div className="flex items-center justify-between border-b border-surface-container-low pb-2">
              <span className="text-xs font-bold uppercase tracking-wider text-outline flex items-center gap-1.5">
                <Share2 className="w-3.5 h-3.5 text-primary" />
                <span>Predogled deljenja (Facebook / X)</span>
              </span>
            </div>

            <div className="rounded-xl overflow-hidden border border-surface-container-low bg-surface flex flex-col">
              <div className="h-28 bg-surface-container-high relative flex items-center justify-center overflow-hidden">
                {activePreviewState.ogImage ? (
                  <img
                    src={activePreviewState.ogImage}
                    alt={activePreviewLabel}
                    className="w-full h-full object-cover"
                    onError={(e) => {
                      (e.currentTarget as HTMLImageElement).src = '/favicon.png';
                    }}
                  />
                ) : (
                  <div className="flex flex-col items-center gap-1 text-outline">
                    <Globe className="w-6 h-6" />
                    <span className="text-[10px]">portalko.net</span>
                  </div>
                )}
                <div className="absolute bottom-2 left-2 bg-black/60 backdrop-blur-xs text-white px-2 py-0.5 rounded text-[10px] font-semibold">
                  PORTALKO.NET
                </div>
              </div>
              <div className="p-3 flex flex-col gap-1">
                <span className="font-bold text-xs text-on-surface line-clamp-1">
                  {activePreviewState.metaTitle || 'Portalko'}
                </span>
                <span className="text-[11px] text-on-surface-variant line-clamp-2">
                  {activePreviewState.metaDescription || 'Portalko portal'}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Confirmation Modal for Resetting Page SEO */}
      <ConfirmationModal
        isOpen={confirmResetOpen}
        onClose={() => setConfirmResetOpen(false)}
        onConfirm={handleConfirmReset}
        title={`Ponastavi SEO za ${formState.pageName}?`}
        message={`Ali ste prepričani, da želite povrniti prvotne tovarniške vrednosti H1, H2, Title in Description za stran ${formState.pageName}?`}
        confirmLabel="Ponastavi na privzeto"
        cancelLabel="Prekliči"
        variant="warning"
        isLoading={isSaving}
      />

      {/* Confirmation Modal for Deleting Per-Tag Override */}
      <ConfirmationModal
        isOpen={confirmDeleteTagOpen}
        onClose={() => setConfirmDeleteTagOpen(false)}
        onConfirm={handleConfirmDeleteTagSeo}
        title={`Odstrani prilagoditev za #${tagFormState.tagName || selectedTagSlug}?`}
        message={`Prilagojene SEO nastavitve za oznako #${tagFormState.tagName || selectedTagSlug} bodo odstranjene in stran oznake bo ponovno uporabljala globalno predlogo oznak.`}
        confirmLabel="Odstrani prilagoditev"
        cancelLabel="Prekliči"
        variant="warning"
        isLoading={isSaving}
      />

      {/* Confirmation Modal for Deleting Per-City Weather Override */}
      <ConfirmationModal
        isOpen={confirmDeleteWeatherOpen}
        onClose={() => setConfirmDeleteWeatherOpen(false)}
        onConfirm={handleConfirmDeleteWeatherSeo}
        title={`Odstrani prilagoditev za ${selectedWeatherCity.name}?`}
        message={`Prilagojene SEO nastavitve za stran /vreme/${selectedWeatherCity.slug} bodo odstranjene in stran bo ponovno uporabljala globalno predlogo krajev.`}
        confirmLabel="Odstrani prilagoditev"
        cancelLabel="Prekliči"
        variant="warning"
        isLoading={isSaving}
      />

      {/* Confirmation Modal for Deleting Per-RSS-Source Override */}
      <ConfirmationModal
        isOpen={confirmDeleteNewsSourceOpen}
        onClose={() => setConfirmDeleteNewsSourceOpen(false)}
        onConfirm={handleConfirmDeleteNewsSourceSeo}
        title={`Odstrani prilagoditev za ${selectedNewsSource?.name || 'RSS vir'}?`}
        message={`Prilagojene SEO nastavitve za stran /novice/${selectedNewsSource?.slug || ''} bodo odstranjene in stran bo ponovno uporabljala globalno predlogo RSS virov.`}
        confirmLabel="Odstrani prilagoditev"
        cancelLabel="Prekliči"
        variant="warning"
        isLoading={isSaving}
      />

      {/* Confirmation Modal for Resetting Single Imenik Entry SEO */}
      <ConfirmationModal
        isOpen={confirmResetDirectoryOpen}
        onClose={() => setConfirmResetDirectoryOpen(false)}
        onConfirm={handleConfirmResetDirectorySeo}
        title={`Odstrani SEO prilagoditev za ${selectedDirectoryEntry?.name || 'vnos'}?`}
        message={`Prilagojene SEO nastavitve (H1, H2, Meta naslov, Meta opis, ključne besede, OG slika in kanonični URL) za objavo »${selectedDirectoryEntry?.name || ''}« bodo odstranjene in stran bo ponovno uporabljala samodejne privzete vrednosti.`}
        confirmLabel="Odstrani prilagoditev"
        cancelLabel="Prekliči"
        variant="warning"
        isLoading={isSaving}
      />
    </div>
  );
};
