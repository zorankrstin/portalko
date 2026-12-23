import React, { useState, useEffect } from 'react';
import { 
  Plus, 
  Trash2, 
  Edit3, 
  RotateCcw, 
  Search, 
  Check, 
  X, 
  Tag, 
  Layers, 
  ShoppingBag, 
  Calendar, 
  FileText, 
  Percent, 
  ChevronRight, 
  ChevronDown, 
  AlertTriangle,
  Sparkles,
  Info,
  SlidersHorizontal,
  MapPin,
  ListPlus,
  ArrowRight,
  Save,
  Loader2
} from 'lucide-react';
import { 
  CategoryItem, 
  CategorySection, 
  SubCategory, 
  useCategories 
} from '../../hooks/useCategories';
import { 
  addCategory, 
  updateCategory, 
  deleteCategory, 
  addSubcategory, 
  updateSubcategory, 
  deleteSubcategory, 
  saveCategoriesToFirestore,
  seedCategoriesToFirestore,
  getTertiaryCategories
} from '../../services/categoryService';
import { ConfirmationModal } from '../common/ConfirmationModal';

export interface CategoryManagerProps {
  categories?: CategoryItem[];
  onUpdateCategory?: (categoryId: string, data: Partial<CategoryItem>) => Promise<void>;
  onUpdateSubcategory?: (categoryId: string, subcategoryId: string, data: Partial<SubCategory>) => Promise<void>;
  onAddCategory?: (category: Omit<CategoryItem, 'createdAt' | 'updatedAt'>) => Promise<CategoryItem>;
  onAddSubcategory?: (categoryId: string, subcategory: SubCategory) => Promise<void>;
  onDeleteCategory?: (categoryId: string) => Promise<void>;
  onDeleteSubcategory?: (categoryId: string, subcategoryId: string) => Promise<void>;
}

export function CategoryManager({
  categories: externalCategories,
  onUpdateCategory,
  onUpdateSubcategory,
  onAddCategory,
  onAddSubcategory,
  onDeleteCategory,
  onDeleteSubcategory,
}: CategoryManagerProps = {}) {
  const [activeSection, setActiveSection] = useState<CategorySection>('ads');
  const { allCategories: hookCategories } = useCategories();
  
  // Local state for categories with immutable merging to prevent data loss
  const [categories, setCategories] = useState<CategoryItem[]>(externalCategories || hookCategories);

  // Synchronize when externalCategories or hookCategories change, safely merging new data into existing list
  useEffect(() => {
    const source = externalCategories || hookCategories;
    setCategories(prev => {
      const mergedMap = new Map<string, CategoryItem>();
      prev.forEach(c => mergedMap.set(c.id, c));
      source.forEach(c => mergedMap.set(c.id, { ...mergedMap.get(c.id), ...c }));
      return Array.from(mergedMap.values()).sort((a, b) => (a.order || 0) - (b.order || 0));
    });
  }, [externalCategories, hookCategories]);

  const [searchQuery, setSearchQuery] = useState('');
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({});

  // Quick inline add state per category
  const [quickAddInput, setQuickAddInput] = useState<Record<string, string>>({});

  // Category Modal State
  const [isCategoryModalOpen, setIsCategoryModalOpen] = useState(false);
  const [editingCategory, setEditingCategory] = useState<CategoryItem | null>(null);
  const [catName, setCatName] = useState('');
  const [catIcon, setCatIcon] = useState('📁');
  const [catId, setCatId] = useState('');
  const [catIdTouched, setCatIdTouched] = useState(false);
  const [catDescription, setCatDescription] = useState('');
  const [catOrder, setCatOrder] = useState(1);
  const [isSavingCategory, setIsSavingCategory] = useState(false);

  // Subcategory Modal State
  const [isSubcategoryModalOpen, setIsSubcategoryModalOpen] = useState(false);
  const [targetCategoryForSub, setTargetCategoryForSub] = useState<CategoryItem | null>(null);
  const [editingSubcategory, setEditingSubcategory] = useState<SubCategory | null>(null);
  const [subName, setSubName] = useState('');
  const [subId, setSubId] = useState('');
  const [subIdTouched, setSubIdTouched] = useState(false);
  const [subDescription, setSubDescription] = useState('');
  const [subTertiaryItemsString, setSubTertiaryItemsString] = useState('');
  const [isSavingSubcategory, setIsSavingSubcategory] = useState(false);

  // Bulk Subcategory Add Modal State
  const [isBulkModalOpen, setIsBulkModalOpen] = useState(false);
  const [targetCategoryForBulk, setTargetCategoryForBulk] = useState<CategoryItem | null>(null);
  const [bulkSubcategoriesText, setBulkSubcategoriesText] = useState('');
  const [isSavingBulk, setIsSavingBulk] = useState(false);

  // Confirmation Modals State
  const [categoryToDelete, setCategoryToDelete] = useState<CategoryItem | null>(null);
  const [subcategoryToDelete, setSubcategoryToDelete] = useState<{ cat: CategoryItem; sub: SubCategory } | null>(null);
  const [isConfirmingSeedDefaults, setIsConfirmingSeedDefaults] = useState(false);
  const [isDeletingCategoryAction, setIsDeletingCategoryAction] = useState(false);

  // Status & Feedback
  const [statusMessage, setStatusMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [isSeeding, setIsSeeding] = useState(false);
  const [isSavingAll, setIsSavingAll] = useState(false);

  // Filter categories for the current section
  const sectionCategories = categories
    .filter(c => c.section === activeSection)
    .sort((a, b) => (a.order || 0) - (b.order || 0));

  const filteredCategories = sectionCategories.filter(cat => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const matchesCat = cat.name.toLowerCase().includes(q) || (cat.description && cat.description.toLowerCase().includes(q));
    const matchesSub = cat.subcategories?.some(s => s.name.toLowerCase().includes(q) || (s.description && s.description.toLowerCase().includes(q)));
    return matchesCat || matchesSub;
  });

  const showNotification = (type: 'success' | 'error', text: string) => {
    setStatusMessage({ type, text });
    setTimeout(() => {
      setStatusMessage(null);
    }, 4000);
  };

  const toggleCategoryExpand = (id: string) => {
    setExpandedCategories(prev => ({
      ...prev,
      [id]: !prev[id]
    }));
  };

  // Helper to slugify
  const slugify = (text: string) => {
    return text
      .toLowerCase()
      .trim()
      .replace(/č/g, 'c')
      .replace(/š/g, 's')
      .replace(/ž/g, 'z')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  };

  // Open modal to add category
  const handleOpenAddCategory = () => {
    setEditingCategory(null);
    setCatName('');
    setCatIcon(
      activeSection === 'ads' ? '🚗' :
      activeSection === 'events' ? '🎵' :
      activeSection === 'deals' ? '🏷️' :
      activeSection === 'blog' ? '🏔️' : '⚡'
    );
    setCatId('');
    setCatIdTouched(false);
    setCatDescription('');
    setCatOrder(sectionCategories.length + 1);
    setIsCategoryModalOpen(true);
  };

  // Open modal to edit category
  const handleOpenEditCategory = (cat: CategoryItem) => {
    setEditingCategory(cat);
    setCatName(cat.name);
    setCatIcon(cat.icon || '📁');
    setCatId(cat.id);
    setCatIdTouched(true);
    setCatDescription(cat.description || '');
    setCatOrder(cat.order || 1);
    setIsCategoryModalOpen(true);
  };

  // Save Category (Create or Update)
  const handleSaveCategory = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!catName.trim()) {
      showNotification('error', 'Ime kategorije je obvezno!');
      return;
    }

    const baseSlug = slugify(catName);
    const generatedId = catId.trim() || `${activeSection}-${baseSlug || Date.now()}`;

    setIsSavingCategory(true);
    try {
      if (editingCategory) {
        const updatePayload = {
          name: catName.trim(),
          icon: catIcon.trim() || '📁',
          description: catDescription.trim(),
          order: Number(catOrder) || 1,
        };

        if (onUpdateCategory) {
          await onUpdateCategory(editingCategory.id, updatePayload);
        } else {
          await updateCategory(editingCategory.id, updatePayload);
        }

        setCategories(prev => 
          prev.map(item => 
            item.id === editingCategory.id 
              ? { ...item, ...updatePayload, updatedAt: new Date().toISOString() } 
              : item
          )
        );
        showNotification('success', `Kategorija "${catName.trim()}" je bila uspešno shranjena v bazo.`);
      } else {
        const newCatPayload: CategoryItem = {
          id: generatedId,
          name: catName.trim(),
          section: activeSection,
          icon: catIcon.trim() || '📁',
          description: catDescription.trim(),
          order: Number(catOrder) || 1,
          subcategories: [],
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        };

        if (onAddCategory) {
          await onAddCategory(newCatPayload);
        } else {
          await addCategory(newCatPayload);
        }

        setCategories(prev => {
          const exists = prev.some(item => item.id === newCatPayload.id);
          if (exists) {
            return prev.map(item => item.id === newCatPayload.id ? { ...item, ...newCatPayload } : item);
          }
          return [...prev, newCatPayload];
        });
        showNotification('success', `Kategorija "${catName.trim()}" je bila uspešno ustvarjena in shranjena v bazo.`);
      }
      setIsCategoryModalOpen(false);
    } catch (err: any) {
      console.error(err);
      showNotification('error', 'Napaka pri shranjevanju kategorije v Firestore bazo.');
    } finally {
      setIsSavingCategory(false);
    }
  };

  // Delete Category
  const handleDeleteCategory = (cat: CategoryItem) => {
    setCategoryToDelete(cat);
  };

  const handleConfirmDeleteCategory = async () => {
    if (!categoryToDelete) return;
    const cat = categoryToDelete;
    setIsDeletingCategoryAction(true);

    try {
      setCategories(prev => prev.filter(item => item.id !== cat.id));
      if (onDeleteCategory) {
        await onDeleteCategory(cat.id);
      } else {
        await deleteCategory(cat.id);
      }
      showNotification('success', `Kategorija "${cat.name}" je bila izbrisana.`);
      setCategoryToDelete(null);
    } catch (err) {
      console.error(err);
      showNotification('error', 'Napaka pri brisanju kategorije.');
    } finally {
      setIsDeletingCategoryAction(false);
    }
  };

  // Open Subcategory Modal
  const handleOpenAddSubcategory = (cat: CategoryItem) => {
    setTargetCategoryForSub(cat);
    setEditingSubcategory(null);
    setSubName('');
    setSubId('');
    setSubIdTouched(false);
    setSubDescription('');
    setSubTertiaryItemsString('');
    setIsSubcategoryModalOpen(true);
  };

  const handleOpenEditSubcategory = (cat: CategoryItem, sub: SubCategory) => {
    setTargetCategoryForSub(cat);
    setEditingSubcategory(sub);
    setSubName(sub.name);
    setSubId(sub.id);
    setSubIdTouched(true);
    setSubDescription(sub.description || '');
    setSubTertiaryItemsString((sub.tertiaryItems || []).join(', '));
    setIsSubcategoryModalOpen(true);
  };

  // Save Subcategory
  const handleSaveSubcategory = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!targetCategoryForSub) return;
    if (!subName.trim()) {
      showNotification('error', 'Ime podkategorije je obvezno!');
      return;
    }

    const generatedSubId = subId.trim() || slugify(subName) || `sub-${Date.now()}`;
    const parsedTertiaryItems = subTertiaryItemsString
      .split(/[,;\n]/)
      .map(item => item.trim())
      .filter(Boolean);

    setIsSavingSubcategory(true);
    try {
      if (editingSubcategory) {
        const updateSubPayload: Partial<SubCategory> = {
          name: subName.trim(),
          description: subDescription.trim(),
          ...(parsedTertiaryItems.length > 0 ? { tertiaryItems: parsedTertiaryItems } : { tertiaryItems: [] }),
        };

        if (onUpdateSubcategory) {
          await onUpdateSubcategory(targetCategoryForSub.id, editingSubcategory.id, updateSubPayload);
        } else {
          await updateSubcategory(targetCategoryForSub.id, editingSubcategory.id, updateSubPayload);
        }

        setCategories(prev => 
          prev.map(cat => {
            if (cat.id !== targetCategoryForSub.id) return cat;
            const updatedSubs = (cat.subcategories || []).map(sub => 
              sub.id === editingSubcategory.id 
                ? { ...sub, ...updateSubPayload } 
                : sub
            );
            return {
              ...cat,
              subcategories: updatedSubs,
              updatedAt: new Date().toISOString()
            };
          })
        );
        showNotification('success', `Podkategorija "${subName.trim()}" je bila uspešno shranjena.`);
      } else {
        const newSubPayload: SubCategory = {
          id: generatedSubId,
          name: subName.trim(),
          description: subDescription.trim(),
          order: (targetCategoryForSub.subcategories?.length || 0) + 1,
          ...(parsedTertiaryItems.length > 0 ? { tertiaryItems: parsedTertiaryItems } : {}),
        };

        if (onAddSubcategory) {
          await onAddSubcategory(targetCategoryForSub.id, newSubPayload);
        } else {
          await addSubcategory(targetCategoryForSub.id, newSubPayload);
        }

        setCategories(prev => 
          prev.map(cat => {
            if (cat.id !== targetCategoryForSub.id) return cat;
            const currentSubs = cat.subcategories || [];
            const exists = currentSubs.some(s => s.id === newSubPayload.id);
            const updatedSubs = exists
              ? currentSubs.map(s => s.id === newSubPayload.id ? { ...s, ...newSubPayload } : s)
              : [...currentSubs, newSubPayload];
            return {
              ...cat,
              subcategories: updatedSubs,
              updatedAt: new Date().toISOString()
            };
          })
        );
        showNotification('success', `Podkategorija "${subName.trim()}" je bila uspešno dodana in shranjena.`);
      }
      setIsSubcategoryModalOpen(false);
    } catch (err) {
      console.error(err);
      showNotification('error', 'Napaka pri shranjevanju podkategorije v Firestore bazo.');
    } finally {
      setIsSavingSubcategory(false);
    }
  };

  // Quick inline add subcategory handler (atomic single Firestore write)
  const handleQuickAddSubcategory = async (cat: CategoryItem) => {
    const rawInput = quickAddInput[cat.id]?.trim();
    if (!rawInput) return;

    const names = rawInput.split(',').map(n => n.trim()).filter(Boolean);
    if (names.length === 0) return;

    const mergedSubs = [...(cat.subcategories || [])];
    names.forEach((name, idx) => {
      const sid = slugify(name) || `sub-${Date.now()}-${idx}`;
      if (!mergedSubs.some(s => s.id === sid)) {
        mergedSubs.push({ id: sid, name, order: mergedSubs.length + 1 });
      }
    });

    try {
      if (onUpdateCategory) {
        await onUpdateCategory(cat.id, { subcategories: mergedSubs });
      } else {
        await updateCategory(cat.id, { subcategories: mergedSubs });
      }

      setCategories(prev => 
        prev.map(c => c.id === cat.id ? { ...c, subcategories: mergedSubs, updatedAt: new Date().toISOString() } : c)
      );

      setQuickAddInput(prev => ({ ...prev, [cat.id]: '' }));
      showNotification('success', `Uspešno dodano in shranjeno: ${names.join(', ')}`);
    } catch (err) {
      console.error(err);
      showNotification('error', 'Napaka pri shranjevanju podkategorije v Firestore bazo.');
    }
  };

  // Bulk add modal open
  const handleOpenBulkAdd = (cat: CategoryItem) => {
    setTargetCategoryForBulk(cat);
    setBulkSubcategoriesText('');
    setIsBulkModalOpen(true);
  };

  // Save Bulk Subcategories (atomic single Firestore write)
  const handleSaveBulkSubcategories = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!targetCategoryForBulk || !bulkSubcategoriesText.trim()) return;

    const lines = bulkSubcategoriesText
      .split(/[\n,;]/)
      .map(l => l.trim())
      .filter(Boolean);

    if (lines.length === 0) return;

    const mergedSubs = [...(targetCategoryForBulk.subcategories || [])];
    lines.forEach((name, idx) => {
      const sid = slugify(name) || `sub-${Date.now()}-${idx}`;
      if (!mergedSubs.some(s => s.id === sid)) {
        mergedSubs.push({ id: sid, name, order: mergedSubs.length + 1 });
      }
    });

    setIsSavingBulk(true);
    try {
      if (onUpdateCategory) {
        await onUpdateCategory(targetCategoryForBulk.id, { subcategories: mergedSubs });
      } else {
        await updateCategory(targetCategoryForBulk.id, { subcategories: mergedSubs });
      }

      setCategories(prev => 
        prev.map(c => c.id === targetCategoryForBulk.id ? { ...c, subcategories: mergedSubs, updatedAt: new Date().toISOString() } : c)
      );

      setIsBulkModalOpen(false);
      showNotification('success', `Uspešno dodanih in shranjenih ${lines.length} novih podkategorij.`);
    } catch (err) {
      console.error(err);
      showNotification('error', 'Napaka pri množičnem shranjevanju podkategorij v Firestore bazo.');
    } finally {
      setIsSavingBulk(false);
    }
  };

  // Explicit Save All button for the currently active section
  const handleSaveAllSectionCategories = async () => {
    setIsSavingAll(true);
    try {
      const res = await saveCategoriesToFirestore(sectionCategories);
      showNotification('success', `Vse kategorije (${res.count}) za sekcijo "${sections.find(s => s.id === activeSection)?.label || activeSection}" so shranjene v bazo.`);
    } catch (err) {
      console.error(err);
      showNotification('error', 'Napaka pri shranjevanju kategorij v Firestore bazo.');
    } finally {
      setIsSavingAll(false);
    }
  };

  // Delete Subcategory
  const handleDeleteSubcategory = (cat: CategoryItem, sub: SubCategory) => {
    setSubcategoryToDelete({ cat, sub });
  };

  const handleConfirmDeleteSubcategory = async () => {
    if (!subcategoryToDelete) return;
    const { cat, sub } = subcategoryToDelete;
    setIsDeletingCategoryAction(true);

    try {
      setCategories(prev => 
        prev.map(item => {
          if (item.id !== cat.id) return item;
          return {
            ...item,
            subcategories: (item.subcategories || []).filter(s => s.id !== sub.id),
            updatedAt: new Date().toISOString()
          };
        })
      );

      if (onDeleteSubcategory) {
        await onDeleteSubcategory(cat.id, sub.id);
      } else {
        await deleteSubcategory(cat.id, sub.id);
      }
      showNotification('success', `Podkategorija "${sub.name}" je bila izbrisana.`);
      setSubcategoryToDelete(null);
    } catch (err) {
      console.error(err);
      showNotification('error', 'Napaka pri brisanju podkategorije.');
    } finally {
      setIsDeletingCategoryAction(false);
    }
  };

  // Seed / Reset to defaults
  const handleSeedDefaults = () => {
    setIsConfirmingSeedDefaults(true);
  };

  const handleConfirmSeedDefaults = async () => {
    setIsSeeding(true);
    try {
      const res = await seedCategoriesToFirestore();
      showNotification('success', `Uspešno naloženih ${res.count} privzetih kategorij v bazo.`);
      setIsConfirmingSeedDefaults(false);
    } catch (err) {
      console.error(err);
      showNotification('error', 'Napaka pri sinhronizaciji kategorij.');
    } finally {
      setIsSeeding(false);
    }
  };

  const sections: Array<{ id: CategorySection; label: string; icon: any; count: number; theme: string }> = [
    { id: 'ads', label: 'Mali oglasi', icon: ShoppingBag, count: categories.filter(c => c.section === 'ads').length, theme: 'text-primary' },
    { id: 'events', label: 'Dogodki', icon: Calendar, count: categories.filter(c => c.section === 'events').length, theme: 'text-primary' },
    { id: 'deals', label: 'Akcije & Ugodnosti', icon: Percent, count: categories.filter(c => c.section === 'deals').length, theme: 'text-secondary' },
    { id: 'blog', label: 'Blog & Članki', icon: FileText, count: categories.filter(c => c.section === 'blog').length, theme: 'text-outline' },
  ];

  const totalSubcategories = sectionCategories.reduce((acc, c) => acc + (c.subcategories?.length || 0), 0);

  return (
    <div className="flex flex-col gap-6 animate-in fade-in slide-in-from-bottom-2 duration-300">
      
      {/* Top Notification */}
      {statusMessage && (
        <div className={`p-3.5 rounded-xl text-xs font-semibold flex items-center justify-between shadow-sm transition-all ${
          statusMessage.type === 'success' 
            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200 dark:bg-emerald-950/40 dark:text-emerald-300 dark:border-emerald-800' 
            : 'bg-rose-50 text-rose-800 border border-rose-200 dark:bg-rose-950/40 dark:text-rose-300 dark:border-rose-800'
        }`}>
          <div className="flex items-center gap-2">
            {statusMessage.type === 'success' ? <Check className="w-4 h-4 text-emerald-600" /> : <AlertTriangle className="w-4 h-4 text-rose-600" />}
            <span>{statusMessage.text}</span>
          </div>
          <button type="button" onClick={() => setStatusMessage(null)} aria-label="Zapri obvestilo" className="p-1 hover:opacity-75">
            <X className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Hierarchical Filtering Guide Banner */}
      <div className="bg-primary/5 rounded-2xl p-4 border border-primary/20 flex flex-col gap-2">
        <div className="flex items-center gap-2">
          <Sparkles className="w-4 h-4 text-primary shrink-0" />
          <h4 className="font-headline-sm text-sm font-bold text-on-surface">
            Enotna 3-stopenjska struktura kategorij & filtrov (Mali oglasi, Dogodki, Akcije in Blog)
          </h4>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5 pt-1 text-xs text-on-surface-variant">
          <div className="p-2.5 rounded-xl bg-surface-container-lowest border border-surface-container/60 flex flex-col gap-1">
            <div className="flex items-center gap-1.5 font-bold text-primary">
              <span className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px]">1</span>
              <span>Glavne kategorije (Značke)</span>
            </div>
            <p className="text-[11px] text-outline leading-tight">
              Prikazane kot pregledne značke s števci na vrhu vira (npr. <em>Avto-moto</em>, <em>Koncerti</em>, <em>Turizem & Izleti</em>).
            </p>
          </div>

          <div className="p-2.5 rounded-xl bg-surface-container-lowest border border-surface-container/60 flex flex-col gap-1">
            <div className="flex items-center gap-1.5 font-bold text-primary">
              <span className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px]">2</span>
              <span>Podkategorije (1. Spustni meni)</span>
            </div>
            <p className="text-[11px] text-outline leading-tight">
              Kompakten spustni meni, ki se dinamično prilagodi glede na izbrano glavno kategorijo.
            </p>
          </div>

          <div className="p-2.5 rounded-xl bg-surface-container-lowest border border-surface-container/60 flex flex-col gap-1">
            <div className="flex items-center gap-1.5 font-bold text-primary">
              <span className="w-5 h-5 rounded-full bg-primary/10 flex items-center justify-center text-[10px]">3</span>
              <span>Znamke / Žanri / Destinacije / Teme (2. Spustni meni)</span>
            </div>
            <p className="text-[11px] text-outline leading-tight">
              Spustni meni za npr. znamke vozil (Fiat, VW), trgovine (Spar), žanre (Rock, Pop) ali destinacije/recepte (Bled, Potica).
            </p>
          </div>
        </div>
      </div>

      {/* Section Navigation Tabs */}
      <div className="bg-surface-container-low p-1.5 rounded-2xl flex flex-wrap gap-1.5 border border-surface-container/60">
        {sections.map(sec => {
          const Icon = sec.icon;
          const isActive = activeSection === sec.id;
          return (
            <button
              key={sec.id}
              onClick={() => { setActiveSection(sec.id); setSearchQuery(''); }}
              className={`flex-1 min-w-[140px] px-3.5 py-2.5 rounded-xl font-label-md text-xs sm:text-sm font-semibold transition-all flex items-center justify-center gap-2 cursor-pointer ${
                isActive 
                  ? 'bg-surface-container-lowest text-primary shadow-sm border border-surface-container/80' 
                  : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
              }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? 'text-primary' : 'text-outline'}`} />
              <span>{sec.label}</span>
              <span className={`text-[11px] px-1.5 py-0.5 rounded-full ${
                isActive ? 'bg-primary/10 text-primary font-bold' : 'bg-surface-container-high text-outline'
              }`}>
                {sec.count}
              </span>
            </button>
          );
        })}
      </div>

      {/* Header with Search and Action Buttons */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-surface-container-lowest p-4 rounded-2xl border border-surface-container/60 shadow-xs">
        <div className="flex flex-col gap-0.5">
          <h3 className="font-headline-sm text-base font-bold text-on-surface flex items-center gap-2">
            <Layers className="w-4 h-4 text-primary" />
            <span>Kategorije za sekcijo: {sections.find(s => s.id === activeSection)?.label}</span>
          </h3>
          <p className="text-xs text-outline">
            {sectionCategories.length} glavnih kategorij • {totalSubcategories} podkategorij
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-[200px] flex-1 sm:flex-initial">
            <Search className="w-3.5 h-3.5 text-outline absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              aria-label="Iskanje kategorij in podkategorij"
              value={searchQuery}
              onChange={e => setSearchQuery(e.target.value)}
              placeholder="Išči kategorije & podkategorije..."
              className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-surface-container-low text-on-surface text-xs focus:outline-none focus:border-primary border border-transparent"
            />
            {searchQuery && (
              <button 
                type="button"
                onClick={() => setSearchQuery('')}
                aria-label="Počisti iskanje"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-outline hover:text-on-surface"
              >
                <X className="w-3 h-3" aria-hidden="true" />
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleSaveAllSectionCategories}
            disabled={isSavingAll || sectionCategories.length === 0}
            className="px-3.5 py-1.5 rounded-xl bg-secondary hover:bg-secondary/90 text-on-secondary text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer disabled:opacity-50"
            title="Shrani vse kategorije in podkategorije trenutne sekcije v Firestore bazo"
          >
            {isSavingAll ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
            <span>{isSavingAll ? 'Shranjujem...' : 'Shrani vse'}</span>
          </button>

          <button
            type="button"
            onClick={handleSeedDefaults}
            disabled={isSeeding}
            className="px-3 py-1.5 rounded-xl border border-surface-container text-outline hover:text-on-surface hover:bg-surface-container-low text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
            title="Naloži privzete slovenske kategorije v Firestore bazo"
          >
            <RotateCcw className={`w-3.5 h-3.5 ${isSeeding ? 'animate-spin' : ''}`} />
            <span className="hidden md:inline">Ponastavi privzete</span>
          </button>

          <button
            type="button"
            onClick={handleOpenAddCategory}
            className="px-3.5 py-1.5 rounded-xl bg-primary hover:bg-primary-container text-on-primary text-xs font-bold flex items-center gap-1.5 transition-colors shadow-xs cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            <span>Nova glavna kategorija</span>
          </button>
        </div>
      </div>

      {/* Categories & Subcategories List */}
      <div className="flex flex-col gap-3">
        {filteredCategories.length === 0 ? (
          <div className="bg-surface-container-lowest rounded-2xl p-8 text-center text-outline border border-dashed border-surface-container">
            <Info className="w-8 h-8 mx-auto mb-2 text-outline/60" />
            <p className="font-semibold text-sm text-on-surface">Ni najdenih kategorij</p>
            <p className="text-xs mt-1">
              {searchQuery ? 'Nobena kategorija ali podkategorija ne ustreza iskalnemu nizu.' : 'Za to sekcijo še ni ustvarjenih kategorij.'}
            </p>
            {!searchQuery && (
              <button
                onClick={handleSeedDefaults}
                className="mt-4 px-4 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold inline-flex items-center gap-2"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Naloži privzete kategorije</span>
              </button>
            )}
          </div>
        ) : (
          filteredCategories.map(cat => {
            const isExpanded = expandedCategories[cat.id] ?? true;
            const subCount = cat.subcategories?.length || 0;

            return (
              <div 
                key={cat.id}
                className="bg-surface-container-lowest rounded-2xl border border-surface-container/60 shadow-xs overflow-hidden transition-all hover:border-primary/30"
              >
                {/* Category Card Header */}
                <div className="p-4 flex flex-wrap items-center justify-between gap-3 bg-surface-container-lowest hover:bg-surface-container-low/40 transition-colors">
                  <div 
                    className="flex items-center gap-3 cursor-pointer flex-1 min-w-[200px]"
                    onClick={() => toggleCategoryExpand(cat.id)}
                  >
                    <div className="w-10 h-10 rounded-xl bg-primary/10 text-xl flex items-center justify-center shrink-0">
                      {cat.icon || '📁'}
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <h4 className="font-headline-sm text-sm sm:text-base font-bold text-on-surface">
                          {cat.name}
                        </h4>
                        <span className="text-[10px] font-mono bg-surface-container px-2 py-0.5 rounded text-outline">
                          #{cat.id}
                        </span>
                      </div>
                      {cat.description && (
                        <p className="text-xs text-outline mt-0.5 line-clamp-1">{cat.description}</p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-1.5 sm:gap-2">
                    <span className="text-xs text-outline font-semibold px-2 py-1 rounded-lg bg-surface-container-low">
                      {subCount} {subCount === 1 ? 'podkategorija' : subCount === 2 ? 'podkategoriji' : 'podkategorij'}
                    </span>

                    <button
                      onClick={() => handleOpenAddSubcategory(cat)}
                      className="p-1.5 px-2.5 rounded-lg bg-primary/10 text-primary hover:bg-primary/20 transition-colors text-xs font-bold flex items-center gap-1 cursor-pointer"
                      title="Dodaj podkategorijo"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Dodaj podkategorijo</span>
                    </button>

                    <button
                      onClick={() => handleOpenBulkAdd(cat)}
                      className="p-1.5 px-2 rounded-lg bg-surface-container-low hover:bg-surface-container text-on-surface-variant text-xs font-semibold flex items-center gap-1 cursor-pointer"
                      title="Množično dodajanje podkategorij"
                    >
                      <ListPlus className="w-3.5 h-3.5 text-primary" />
                      <span className="hidden sm:inline">Množično</span>
                    </button>

                    <button
                      onClick={() => handleOpenEditCategory(cat)}
                      className="p-1.5 rounded-lg text-on-surface-variant hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                      title="Uredi kategorijo"
                    >
                      <Edit3 className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => handleDeleteCategory(cat)}
                      className="p-1.5 rounded-lg text-error hover:bg-error/10 transition-colors cursor-pointer"
                      title="Izbriši kategorijo"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>

                    <button
                      onClick={() => toggleCategoryExpand(cat.id)}
                      className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer"
                    >
                      {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Subcategories Container */}
                {isExpanded && (
                  <div className="px-4 pb-4 pt-2 border-t border-surface-container-low/60 bg-surface-container-lowest flex flex-col gap-3">
                    
                    {/* Quick Inline Add Subcategory Bar */}
                    <div className="flex items-center gap-2 p-1.5 rounded-xl bg-surface-container-low/70 border border-surface-container/60">
                      <Tag className="w-3.5 h-3.5 text-primary ml-2 shrink-0" />
                      <input
                        type="text"
                        aria-label={`Hitro dodaj podkategorijo v ${cat.name}`}
                        value={quickAddInput[cat.id] || ''}
                        onChange={(e) => setQuickAddInput({ ...quickAddInput, [cat.id]: e.target.value })}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            handleQuickAddSubcategory(cat);
                          }
                        }}
                        placeholder={`Hitro dodaj podkategorijo v ${cat.name} (npr. Novo ime ali več ločenih z vejico)...`}
                        className="flex-1 bg-transparent text-xs text-on-surface placeholder:text-outline focus:outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => handleQuickAddSubcategory(cat)}
                        disabled={!quickAddInput[cat.id]?.trim()}
                        className="px-3 py-1 rounded-lg bg-primary text-on-primary text-xs font-bold hover:bg-primary-container disabled:opacity-40 transition-all cursor-pointer shrink-0 flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Dodaj</span>
                      </button>
                    </div>

                    {subCount === 0 ? (
                      <div className="py-3 px-4 rounded-xl bg-surface-container-low/50 text-xs text-outline text-center flex items-center justify-center gap-2">
                        <span>Ta kategorija še nima podkategorij.</span>
                        <button
                          onClick={() => handleOpenAddSubcategory(cat)}
                          className="text-primary font-bold hover:underline"
                        >
                          Dodaj prvo podkategorijo
                        </button>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2 mt-1">
                        {cat.subcategories.map(sub => {
                          const tertiaryList = sub.tertiaryItems || getTertiaryCategories(cat.id, sub.id, undefined, cat.section);
                          const hasCustomTertiary = Array.isArray(sub.tertiaryItems) && sub.tertiaryItems.length > 0;

                          return (
                            <div
                              key={sub.id}
                              className="p-3 rounded-xl bg-surface-container-low hover:bg-surface-container border border-surface-container/50 transition-all flex flex-col justify-between gap-2 group"
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center justify-between gap-1">
                                  <div className="font-label-md text-xs font-bold text-on-surface truncate flex items-center gap-1.5">
                                    <Tag className="w-3 h-3 text-primary shrink-0" />
                                    <span>{sub.name}</span>
                                  </div>
                                  <div className="flex items-center gap-1 shrink-0 opacity-80 group-hover:opacity-100 transition-opacity">
                                    <button
                                      onClick={() => handleOpenEditSubcategory(cat, sub)}
                                      className="p-1 rounded hover:bg-surface-container-high text-on-surface-variant hover:text-on-surface transition-colors cursor-pointer"
                                      title="Uredi podkategorijo in 3. nivo"
                                    >
                                      <Edit3 className="w-3.5 h-3.5" />
                                    </button>
                                    <button
                                      onClick={() => handleDeleteSubcategory(cat, sub)}
                                      className="p-1 rounded hover:bg-error/10 text-error transition-colors cursor-pointer"
                                      title="Izbriši podkategorijo"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </div>
                                </div>

                                <div className="text-[10px] text-outline font-mono truncate mt-0.5">
                                  #{sub.id}
                                </div>
                                {sub.description && (
                                  <p className="text-[11px] text-on-surface-variant truncate mt-0.5" title={sub.description}>
                                    {sub.description}
                                  </p>
                                )}
                              </div>

                              {/* 3rd Level Badges Preview */}
                              <div className="pt-1.5 border-t border-surface-container/60 flex flex-col gap-1">
                                <div className="flex items-center justify-between text-[10px] text-outline font-semibold">
                                  <span className="flex items-center gap-1">
                                    <SlidersHorizontal className="w-2.5 h-2.5 text-primary" />
                                    <span>3. nivo ({tertiaryList.length}):</span>
                                  </span>
                                  {hasCustomTertiary && (
                                    <span className="text-[9px] px-1 rounded bg-primary/10 text-primary font-bold">Po meri</span>
                                  )}
                                </div>
                                <div className="flex flex-wrap gap-1 max-h-12 overflow-hidden">
                                  {tertiaryList.slice(0, 5).map((item, idx) => (
                                    <span key={idx} className="px-1.5 py-0.2 rounded-md bg-surface-container-lowest text-[10px] text-on-surface-variant font-medium border border-surface-container/50">
                                      {item}
                                    </span>
                                  ))}
                                  {tertiaryList.length > 5 && (
                                    <span className="text-[10px] text-outline self-center">
                                      +{tertiaryList.length - 5}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>

      {/* Category Modal (Add / Edit) */}
      {isCategoryModalOpen && (
        <div 
          className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isSavingCategory && setIsCategoryModalOpen(false)}
        >
          <form 
            onSubmit={handleSaveCategory}
            tabIndex={0}
            className="bg-surface-container-lowest rounded-2xl max-w-md w-full p-6 shadow-2xl flex flex-col gap-4 border border-surface-container max-h-[90vh] overflow-y-auto focus-visible:outline-2 focus-visible:outline-primary"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-surface-container-low pb-3">
              <h3 className="font-headline-sm text-base font-bold text-on-surface flex items-center gap-2">
                <span>{editingCategory ? 'Uredi kategorijo' : 'Nova kategorija'}</span>
                <span className="text-[10px] px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold uppercase">
                  {sections.find(s => s.id === activeSection)?.label || activeSection}
                </span>
              </h3>
              <button 
                type="button"
                disabled={isSavingCategory}
                onClick={() => setIsCategoryModalOpen(false)}
                aria-label="Zapri okno za urejanje kategorije"
                className="p-1 rounded-lg hover:bg-surface-container text-outline cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <div className="grid grid-cols-4 gap-3">
                <div className="col-span-1 flex flex-col gap-1">
                  <label htmlFor="cat-modal-icon" className="text-xs font-semibold text-outline">Ikona / Emoji</label>
                  <input
                    id="cat-modal-icon"
                    type="text"
                    value={catIcon}
                    onChange={e => setCatIcon(e.target.value)}
                    placeholder="🚗"
                    className="w-full p-2.5 rounded-xl bg-surface-container-low text-center text-xl border border-transparent focus:border-primary focus:outline-none"
                  />
                </div>
                <div className="col-span-3 flex flex-col gap-1">
                  <label htmlFor="cat-modal-name" className="text-xs font-semibold text-outline">Ime kategorije *</label>
                  <input
                    id="cat-modal-name"
                    type="text"
                    required
                    value={catName}
                    onChange={e => {
                      const nextName = e.target.value;
                      setCatName(nextName);
                      if (!editingCategory && !catIdTouched) {
                        const slug = slugify(nextName);
                        setCatId(slug ? `${activeSection}-${slug}` : '');
                      }
                    }}
                    placeholder="npr. Tehnologija in elektronika"
                    className="w-full p-2.5 rounded-xl bg-surface-container-low text-xs font-bold text-on-surface border border-transparent focus:border-primary focus:outline-none"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="cat-modal-slug" className="text-xs font-semibold text-outline">Unikatni ID / Slug</label>
                <input
                  id="cat-modal-slug"
                  type="text"
                  value={catId}
                  disabled={!!editingCategory}
                  onChange={e => {
                    setCatIdTouched(true);
                    setCatId(slugify(e.target.value));
                  }}
                  placeholder="npr. deals-tehnologija"
                  className="w-full p-2.5 rounded-xl bg-surface-container-low font-mono text-xs text-on-surface border border-transparent focus:border-primary focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="cat-modal-desc" className="text-xs font-semibold text-outline">Kratek opis</label>
                <textarea
                  id="cat-modal-desc"
                  value={catDescription}
                  onChange={e => setCatDescription(e.target.value)}
                  placeholder="Kratek opis vsebine te kategorije..."
                  rows={2}
                  className="w-full p-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface border border-transparent focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="cat-modal-order" className="text-xs font-semibold text-outline">Vrstni red prikaza</label>
                <input
                  id="cat-modal-order"
                  type="number"
                  value={catOrder}
                  onChange={e => setCatOrder(Number(e.target.value))}
                  className="w-full p-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface border border-transparent focus:border-primary focus:outline-none"
                />
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-surface-container-low pt-3 sticky bottom-0 bg-surface-container-lowest">
              <button
                type="button"
                disabled={isSavingCategory}
                onClick={() => setIsCategoryModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold hover:bg-surface-container text-on-surface-variant cursor-pointer disabled:opacity-50"
              >
                Prekliči
              </button>
              <button
                type="submit"
                disabled={isSavingCategory}
                className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSavingCategory ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{isSavingCategory ? 'Shranjujem...' : (editingCategory ? 'Shrani spremembe' : 'Shrani kategorijo')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Subcategory Modal (Add / Edit) */}
      {isSubcategoryModalOpen && targetCategoryForSub && (
        <div 
          className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isSavingSubcategory && setIsSubcategoryModalOpen(false)}
        >
          <form 
            onSubmit={handleSaveSubcategory}
            tabIndex={0}
            className="bg-surface-container-lowest rounded-2xl max-w-md w-full p-6 shadow-2xl flex flex-col gap-4 border border-surface-container max-h-[90vh] overflow-y-auto focus-visible:outline-2 focus-visible:outline-primary"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-surface-container-low pb-3">
              <div>
                <h3 className="font-headline-sm text-base font-bold text-on-surface">
                  {editingSubcategory ? 'Uredi podkategorijo' : 'Nova podkategorija'}
                </h3>
                <p className="text-xs text-outline mt-0.5">
                  Za kategorijo: <strong className="text-primary">{targetCategoryForSub.name}</strong>
                </p>
              </div>
              <button 
                type="button"
                disabled={isSavingSubcategory}
                onClick={() => setIsSubcategoryModalOpen(false)}
                aria-label="Zapri okno za urejanje podkategorije"
                className="p-1 rounded-lg hover:bg-surface-container text-outline cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-3">
              <div className="flex flex-col gap-1">
                <label htmlFor="sub-modal-name" className="text-xs font-semibold text-outline">Ime podkategorije (2. nivo) *</label>
                <input
                  id="sub-modal-name"
                  type="text"
                  required
                  value={subName}
                  onChange={e => {
                    const nextName = e.target.value;
                    setSubName(nextName);
                    if (!editingSubcategory && !subIdTouched) {
                      setSubId(slugify(nextName));
                    }
                  }}
                  placeholder="npr. Osebna vozila, Koncerti & festivali, Supermarketi..."
                  className="w-full p-2.5 rounded-xl bg-surface-container-low text-xs font-bold text-on-surface border border-transparent focus:border-primary focus:outline-none"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="sub-modal-slug" className="text-xs font-semibold text-outline">Unikatni ID / Slug</label>
                <input
                  id="sub-modal-slug"
                  type="text"
                  value={subId}
                  disabled={!!editingSubcategory}
                  onChange={e => {
                    setSubIdTouched(true);
                    setSubId(slugify(e.target.value));
                  }}
                  placeholder="npr. osebna-vozila"
                  className="w-full p-2.5 rounded-xl bg-surface-container-low font-mono text-xs text-on-surface border border-transparent focus:border-primary focus:outline-none disabled:opacity-60"
                />
              </div>

              <div className="flex flex-col gap-1">
                <label htmlFor="sub-modal-desc" className="text-xs font-semibold text-outline">Kratek opis (neobvezno)</label>
                <textarea
                  id="sub-modal-desc"
                  value={subDescription}
                  onChange={e => setSubDescription(e.target.value)}
                  placeholder="Kratek opis vsebine..."
                  rows={2}
                  className="w-full p-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface border border-transparent focus:border-primary focus:outline-none"
                />
              </div>

              {/* 3rd Level items (Znamke / Modeli / Tipi / Trgovine / Žanri / Destinacije / Teme) */}
              <div className="flex flex-col gap-1 pt-2 border-t border-surface-container-low">
                <div className="flex items-center justify-between">
                  <label htmlFor="sub-modal-tertiary" className="text-xs font-bold text-primary flex items-center gap-1.5">
                    <SlidersHorizontal className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>
                      3. nivo: {
                        activeSection === 'ads' ? 'Znamke / Modeli / Tipi' :
                        activeSection === 'events' ? 'Glasbeni žanri / Tipi dogodkov' :
                        activeSection === 'deals' ? 'Trgovine / Ponudniki / Znamke' :
                        'Destinacije / Recepti / Teme / AI orodja'
                      }
                    </span>
                  </label>
                  <span className="text-[10px] text-outline">Ločite z vejicami</span>
                </div>
                <textarea
                  id="sub-modal-tertiary"
                  value={subTertiaryItemsString}
                  onChange={e => setSubTertiaryItemsString(e.target.value)}
                  placeholder={
                    activeSection === 'ads' ? 'npr. Fiat, Volkswagen, Renault, BMW, Audi, Mercedes-Benz, Škoda, Ford...' :
                    activeSection === 'events' ? 'npr. Rock & Metal, Pop & Estrada, Komedija, Stand-up, Sejem, Odprta kuhna...' :
                    activeSection === 'deals' ? 'npr. Spar, Hofer, Lidl, Mercator, Big Bang, Mimovrste, Hervis...' :
                    'npr. Bled & Bohinj, Dolina Soče, Kranjska Gora, Potica, Gibanica, ChatGPT, Prenova doma...'
                  }
                  rows={3}
                  className="w-full p-2.5 rounded-xl bg-surface-container-low text-xs text-on-surface border border-transparent focus:border-primary focus:outline-none font-medium"
                />
                <p className="text-[10px] text-outline leading-snug">
                  Elementi, vpisani tukaj, se bodo v spustnem meniju 3. nivoja pojavili kot možnosti izbire za uporabnika.
                </p>
              </div>
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-surface-container-low pt-3 sticky bottom-0 bg-surface-container-lowest">
              <button
                type="button"
                disabled={isSavingSubcategory}
                onClick={() => setIsSubcategoryModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold hover:bg-surface-container text-on-surface-variant cursor-pointer disabled:opacity-50"
              >
                Prekliči
              </button>
              <button
                type="submit"
                disabled={isSavingSubcategory}
                className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isSavingSubcategory ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{isSavingSubcategory ? 'Shranjujem...' : (editingSubcategory ? 'Shrani spremembe' : 'Shrani podkategorijo')}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Bulk Subcategory Add Modal */}
      {isBulkModalOpen && targetCategoryForBulk && (
        <div 
          className="fixed inset-0 z-50 bg-inverse-surface/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => !isSavingBulk && setIsBulkModalOpen(false)}
        >
          <form 
            onSubmit={handleSaveBulkSubcategories}
            tabIndex={0}
            className="bg-surface-container-lowest rounded-2xl max-w-md w-full p-6 shadow-2xl flex flex-col gap-4 border border-surface-container max-h-[90vh] overflow-y-auto focus-visible:outline-2 focus-visible:outline-primary"
            onClick={e => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-surface-container-low pb-3">
              <div>
                <h3 className="font-headline-sm text-base font-bold text-on-surface flex items-center gap-1.5">
                  <ListPlus className="w-4 h-4 text-primary" />
                  <span>Množično dodajanje podkategorij</span>
                </h3>
                <p className="text-xs text-outline mt-0.5">
                  Kategorija: <strong className="text-primary">{targetCategoryForBulk.name}</strong>
                </p>
              </div>
              <button 
                type="button"
                disabled={isSavingBulk}
                onClick={() => setIsBulkModalOpen(false)}
                aria-label="Zapri okno za množično dodajanje podkategorij"
                className="p-1 rounded-lg hover:bg-surface-container text-outline cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex flex-col gap-2">
              <label htmlFor="bulk-sub-textarea" className="text-xs font-semibold text-outline">
                Prilepite ali vnesite imena podkategorij (vsako v svojo vrstico ali ločeno z vejico):
              </label>
              <textarea
                id="bulk-sub-textarea"
                value={bulkSubcategoriesText}
                onChange={e => setBulkSubcategoriesText(e.target.value)}
                placeholder={`Osebna vozila\nMotorna kolesa & skuterji\nGospodarska vozila\nRezervni deli & oprema`}
                rows={6}
                className="w-full p-3 rounded-xl bg-surface-container-low text-xs text-on-surface border border-transparent focus:border-primary focus:outline-none font-medium leading-relaxed"
              />
            </div>

            <div className="flex items-center justify-end gap-2 border-t border-surface-container-low pt-3 sticky bottom-0 bg-surface-container-lowest">
              <button
                type="button"
                disabled={isSavingBulk}
                onClick={() => setIsBulkModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold hover:bg-surface-container text-on-surface-variant cursor-pointer disabled:opacity-50"
              >
                Prekliči
              </button>
              <button
                type="submit"
                disabled={isSavingBulk || !bulkSubcategoriesText.trim()}
                className="px-5 py-2 rounded-xl bg-primary text-on-primary text-xs font-bold hover:bg-primary-container disabled:opacity-50 transition-colors shadow-xs flex items-center gap-1.5 cursor-pointer"
              >
                {isSavingBulk ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Save className="w-3.5 h-3.5" />}
                <span>{isSavingBulk ? 'Shranjujem...' : 'Shrani vse vnesene'}</span>
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirmation Modal for Category Deletion */}
      <ConfirmationModal
        isOpen={!!categoryToDelete}
        onClose={() => {
          if (!isDeletingCategoryAction) setCategoryToDelete(null);
        }}
        onConfirm={handleConfirmDeleteCategory}
        title="Trajno brisanje kategorije"
        itemTitle={categoryToDelete ? `${categoryToDelete.icon || '📁'} ${categoryToDelete.name}` : undefined}
        itemTypeLabel="Glavna kategorija"
        message={`Ali ste prepričani, da želite trajno izbrisati to kategorijo in vseh njenih ${categoryToDelete?.subcategories?.length || 0} podkategorij?`}
        confirmLabel="Da, izbriši kategorijo"
        cancelLabel="Prekliči"
        isLoading={isDeletingCategoryAction}
        variant="danger"
        details={categoryToDelete ? (
          <div className="p-3 rounded-xl bg-surface-container-low/70 border border-surface-container/60 text-xs text-outline space-y-1">
            <div className="flex justify-between">
              <span>Sekcija:</span>
              <span className="font-semibold text-on-surface uppercase">{categoryToDelete.section}</span>
            </div>
            <div className="flex justify-between">
              <span>Število podkategorij:</span>
              <span className="font-semibold text-on-surface">{categoryToDelete.subcategories?.length || 0}</span>
            </div>
          </div>
        ) : undefined}
      />

      {/* Confirmation Modal for Subcategory Deletion */}
      <ConfirmationModal
        isOpen={!!subcategoryToDelete}
        onClose={() => {
          if (!isDeletingCategoryAction) setSubcategoryToDelete(null);
        }}
        onConfirm={handleConfirmDeleteSubcategory}
        title="Trajno brisanje podkategorije"
        itemTitle={subcategoryToDelete?.sub.name}
        itemTypeLabel={subcategoryToDelete ? `Podkategorija (${subcategoryToDelete.cat.name})` : 'Podkategorija'}
        message="Ali ste prepričani, da želite trajno izbrisati to podkategorijo? Vsi filtri za to podkategorijo bodo odstranjeni."
        confirmLabel="Da, izbriši podkategorijo"
        cancelLabel="Prekliči"
        isLoading={isDeletingCategoryAction}
        variant="danger"
      />

      {/* Confirmation Modal for Reset/Seed Defaults */}
      <ConfirmationModal
        isOpen={isConfirmingSeedDefaults}
        onClose={() => {
          if (!isSeeding) setIsConfirmingSeedDefaults(false);
        }}
        onConfirm={handleConfirmSeedDefaults}
        title="Ponastavitev na privzete kategorije"
        itemTitle="Vse 4 sekcije portala"
        itemTypeLabel="Sistemska sinhronizacija"
        message="Ali želite sinhronizirati in naložiti privzete kategorije ter podkategorije v Firestore? To bo osvežilo celoten nabor kategorij za Male oglase, Dogodke, Akcije in Blog."
        confirmLabel="Da, naloži privzete kategorije"
        cancelLabel="Prekliči"
        isLoading={isSeeding}
        variant="warning"
      />
    </div>
  );
}
