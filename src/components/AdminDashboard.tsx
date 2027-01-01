import React, { useState, useEffect, useMemo } from 'react';
import { 
  Settings, Rss, Trash2, Plus, Users, FileText, Shield, Search, Filter, 
  CheckCircle, XCircle, MoreVertical, UserPlus, Crown, AlertCircle, 
  RefreshCw, ExternalLink, Globe, Check, Clock, Edit3, Eye, Ban, 
  Layers, Tag, Calendar, MapPin, Sparkles, MessageSquare, AlertTriangle, CheckCheck,
  UserCheck, X, Flag, ImageIcon, Loader2, TrendingUp, ChevronDown, ChevronUp, ShieldCheck, Megaphone, History, Share2, Mail
} from 'lucide-react';
import { UserGrowthChart } from './admin/UserGrowthChart';
import { ReportsManager } from './admin/ReportsManager';
import { PortalSettingsManager } from './admin/PortalSettingsManager';
import { SocialLinksManager } from './admin/SocialLinksManager';
import { BannerManager } from './admin/BannerManager';
import { SidebarSmallAdsManager } from './admin/SidebarSmallAdsManager';
import { AdminActivityLog } from './admin/AdminActivityLog';
import { AdminDirectoryTab } from './admin/AdminDirectoryTab';
import { EmailDeliveryTracker } from './admin/EmailDeliveryTracker';
import { SeoManager } from './admin/SeoManager';
import { SuperAdminPushCard } from './admin/SuperAdminPushCard';
import { SuperAdminMasterPasswordCard } from './admin/SuperAdminMasterPasswordCard';
import { VerifiedBadge } from './common/VerifiedBadge';
import { subscribeToReports } from '../services/reportService';
import { useAuth, Role, User, isDummyUser } from '../contexts/AuthContext';
import { logAdminActivity } from '../services/activityLogService';
import { isUserDeletedSync } from '../services/firestoreService';
import { 
  RssFeedConfig, 
  DEFAULT_RSS_FEEDS, 
  getAdminRssFeeds, 
  saveAdminRssFeeds, 
  validateRssFeedUrl 
} from '../services/rssService';
import { 
  FirestorePost, 
  FirestoreAd, 
  FirestoreEvent, 
  subscribeToPosts, 
  subscribeToAds, 
  subscribeToEvents,
  approveItemInFirestore,
  rejectItemInFirestore,
  deletePostInFirestore,
  deleteAdInFirestore,
  deleteEventInFirestore,
  updatePostInFirestore,
  updateAdInFirestore,
  updateEventInFirestore,
  verifyUserEmailInFirestore
} from '../services/firestoreService';
import { recordEmailDeliveryLog } from '../services/emailService';
import { EditPostModal, EditablePostItem, EditableItemType } from './posts/EditPostModal';
import { PromotionModal, PromotableItemData } from './common/PromotionModal';
import { PromotedBadge } from './common/PromotedBadge';
import { setItemPromotionInFirestore, removeItemPromotionInFirestore } from '../services/firestoreService';
import {
  PROMOTION_FEED_OPTIONS,
  getPromotionTargetSections,
  getPromotionFeedLabel,
  isItemPromotedInSection,
  isPromotionCurrentlyActive,
} from '../services/promotionService';
import { PromotionConfig } from '../types';
import { CategoryManager } from './admin/CategoryManager';
import { UserAvatar } from './common/UserAvatar';
import { ConfirmationModal } from './common/ConfirmationModal';
import { 
  CategoryItem, 
  SubCategory, 
  useCategories 
} from '../hooks/useCategories';
import { 
  updateCategory, 
  updateSubcategory, 
  addCategory, 
  addSubcategory, 
  deleteCategory, 
  deleteSubcategory 
} from '../services/categoryService';
import { buildPostUrl, slugify } from '../utils/urlUtils';
import { AuthorProfileTarget, PostDetailTarget, ViewMode } from '../types';

export type { RssFeedConfig };

export interface AdminDashboardProps {
  onAuthorClick?: (author: AuthorProfileTarget) => void;
  onViewChange?: (view: ViewMode) => void;
  onNavigatePost?: (target: PostDetailTarget) => void;
}

interface AdminPost {
  id: string;
  title: string;
  author: string;
  type: 'blog' | 'ad' | 'event' | 'deal';
  status: 'published' | 'pending' | 'removed' | 'rejected';
  date: string;
}

const MOCK_POSTS: AdminPost[] = [
  { id: 'p1', title: 'Potep po dolini Soče: 5 skritih kotičkov', author: 'Uredništvo Portalko.net', type: 'blog', status: 'published', date: '12. Sep 2026' },
  { id: 'p2', title: 'Prodam Audi A4 2.0 TDI', author: 'Uredništvo Portalko.net', type: 'ad', status: 'removed', date: '11. Sep 2026' },
  { id: 'p3', title: 'Koncert Joker Out', author: 'Kino Šiška', type: 'event', status: 'published', date: '10. Sep 2026' },
  { id: 'p4', title: '-20% popust na pnevmatike', author: 'Vulkanizerstvo', type: 'deal', status: 'published', date: '09. Sep 2026' },
];

function stripHtmlToPlainText(raw?: string): string {
  if (!raw || typeof raw !== 'string') return '';
  if (typeof DOMParser !== 'undefined') {
    try {
      const doc = new DOMParser().parseFromString(raw, 'text/html');
      const text = (doc.body.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) return text;
    } catch {
      // fallback to regex stripping
    }
  }
  return raw
    .replace(/<style[^>]*>[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[^>]*>[\s\S]*?<\/script>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

export function AdminDashboard({ onAuthorClick, onViewChange, onNavigatePost }: AdminDashboardProps = {}) {
  const { users, currentUser, updateUser, deleteUser, register, resendVerificationEmail } = useAuth();
  const [activeTab, setActiveTab] = useState<'posts' | 'users' | 'categories' | 'directory' | 'banners' | 'rss' | 'reports' | 'logs' | 'settings' | 'social' | 'emails' | 'seo'>(() => {
    if (typeof window !== 'undefined') {
      const tabParam = new URLSearchParams(window.location.search).get('tab');
      if (tabParam === 'users') return 'users';
    }
    return 'posts';
  });
  const [pendingReportsCount, setPendingReportsCount] = useState<number>(0);
  const [bannersSubTab, setBannersSubTab] = useState<'banners' | 'sidebar_ads'>('banners');
  const [seoTargetMode, setSeoTargetMode] = useState<'pages' | 'tags' | 'weather' | 'newsSources' | 'directory' | undefined>(undefined);
  const [seoTargetDirectoryEntryId, setSeoTargetDirectoryEntryId] = useState<string | undefined>(undefined);
  const [userSearchQuery, setUserSearchQuery] = useState('');
  const [isAddUserOpen, setIsAddUserOpen] = useState(false);
  const [showUserGrowthChart, setShowUserGrowthChart] = useState(true);
  const [roleUpdatingId, setRoleUpdatingId] = useState<string | null>(null);
  const [confirmingUserId, setConfirmingUserId] = useState<string | null>(null);

  // New user form state
  const [newUserName, setNewUserName] = useState('');
  const [newUserEmail, setNewUserEmail] = useState('');
  const [newUserPassword, setNewUserPassword] = useState('geslo123');
  const [newUserRole, setNewUserRole] = useState<Role>('registered');
  const [addUserError, setAddUserError] = useState('');
  const [addUserSuccess, setAddUserSuccess] = useState('');

  // Firestore Live Posts & Subscriptions
  const [firestorePosts, setFirestorePosts] = useState<FirestorePost[]>([]);
  const [firestoreAds, setFirestoreAds] = useState<FirestoreAd[]>([]);
  const [firestoreEvents, setFirestoreEvents] = useState<FirestoreEvent[]>([]);
  const [isPostsLoading, setIsPostsLoading] = useState(true);

  // Edit Modal State
  const [editingItem, setEditingItem] = useState<EditablePostItem | null>(null);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);

  // Promotion Modal State
  const [promotingItem, setPromotingItem] = useState<PromotableItemData | null>(null);
  const [isPromotionModalOpen, setIsPromotionModalOpen] = useState(false);

  // Post search & filters
  const [postSearchQuery, setPostSearchQuery] = useState('');
  const [postTypeFilter, setPostTypeFilter] = useState<string>('all');
  const [postStatusFilter, setPostStatusFilter] = useState<string>('all');
  const [postPromotionFilter, setPostPromotionFilter] = useState<'all' | 'promoted' | 'not_promoted' | 'home' | 'ads' | 'events' | 'deals' | 'blog' | 'news' | 'directory'>('all');
  const [userFilterRole, setUserFilterRole] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const filterParam = new URLSearchParams(window.location.search).get('filter');
      if (filterParam === 'verification') return 'verification';
    }
    return 'all';
  });

  useEffect(() => {
    const handleOpenVerifications = () => {
      setActiveTab('users');
      setUserFilterRole('verification');
    };
    window.addEventListener('portalko:admin-open-verifications', handleOpenVerifications);
    return () => {
      window.removeEventListener('portalko:admin-open-verifications', handleOpenVerifications);
    };
  }, []);
  const [actionFeedback, setActionFeedback] = useState<{ id: string; message: string; type: 'success' | 'error' } | null>(null);
  const canManagePromotions = currentUser?.role === 'superadmin' || currentUser?.role === 'admin';

  // User Deletion Confirmation Modal State
  const [userToDelete, setUserToDelete] = useState<User | null>(null);
  const [isDeletingUser, setIsDeletingUser] = useState(false);

  // Content/Item Deletion Confirmation Modal State (Posts, Ads, Events)
  const [itemToDelete, setItemToDelete] = useState<EditablePostItem | null>(null);
  const [isDeletingItem, setIsDeletingItem] = useState(false);

  // Bulk Posts Multi-Selection & Deletion State
  const [selectedPostIds, setSelectedPostIds] = useState<string[]>([]);
  const [isBulkDeleteModalOpen, setIsBulkDeleteModalOpen] = useState(false);
  const [isDeletingBulk, setIsDeletingBulk] = useState(false);

  // RSS Feed Deletion Confirmation Modal State
  const [feedToDelete, setFeedToDelete] = useState<RssFeedConfig | null>(null);
  const [isDeletingFeed, setIsDeletingFeed] = useState(false);

  // Close modal on Escape key press
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && userToDelete && !isDeletingUser) {
        setUserToDelete(null);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [userToDelete, isDeletingUser]);

  const handleConfirmDeleteUser = async () => {
    if (!userToDelete) return;
    setIsDeletingUser(true);
    try {
      await deleteUser(userToDelete.id, userToDelete.email);

      logAdminActivity({
        adminId: currentUser?.id || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'user_delete',
        category: 'users',
        targetId: userToDelete.id,
        targetTitle: userToDelete.name,
        details: `Izbrisan uporabnik »${userToDelete.name}« (${userToDelete.email}).`,
        metadata: {
          deletedUserId: userToDelete.id,
          deletedUserEmail: userToDelete.email,
          deletedUserRole: userToDelete.role
        }
      }).catch(() => {});

      setActionFeedback({
        id: `del-${userToDelete.id}`,
        message: `Uporabnik ${userToDelete.name} (${userToDelete.email}) je bil uspešno izbrisan.`,
        type: 'success'
      });
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (error) {
      console.error('Napaka pri brisanju uporabnika:', error);
      setActionFeedback({
        id: `del-err-${userToDelete.id}`,
        message: 'Pri brisanju uporabnika je prišlo do napake.',
        type: 'error'
      });
      setTimeout(() => setActionFeedback(null), 4000);
    } finally {
      setIsDeletingUser(false);
      setUserToDelete(null);
    }
  };

  // Role hierarchy and helpers for quick upgrade / downgrade
  const ROLE_HIERARCHY: Role[] = ['registered', 'moderator', 'admin', 'superadmin'];

  const canUpgradeRole = (currentRole: Role, isSuper: boolean = false) => {
    const idx = ROLE_HIERARCHY.indexOf(currentRole);
    if (idx < 0) return false;
    const maxIdx = isSuper ? ROLE_HIERARCHY.length - 1 : ROLE_HIERARCHY.indexOf('admin');
    return idx < maxIdx;
  };

  const canDowngradeRole = (currentRole: Role) => {
    const idx = ROLE_HIERARCHY.indexOf(currentRole);
    return idx > 0;
  };

  const getNextRole = (currentRole: Role, isSuper: boolean = false): Role | null => {
    const idx = ROLE_HIERARCHY.indexOf(currentRole);
    const maxIdx = isSuper ? ROLE_HIERARCHY.length - 1 : ROLE_HIERARCHY.indexOf('admin');
    if (idx >= 0 && idx < maxIdx) {
      return ROLE_HIERARCHY[idx + 1];
    }
    return null;
  };

  const getPreviousRole = (currentRole: Role): Role | null => {
    const idx = ROLE_HIERARCHY.indexOf(currentRole);
    if (idx > 0) {
      return ROLE_HIERARCHY[idx - 1];
    }
    return null;
  };

  const handleRoleChange = async (userId: string, userName: string, newRole: Role) => {
    if (roleUpdatingId === userId) return;
    const isSuper = currentUser?.role === 'superadmin';
    if (!isSuper && newRole === 'superadmin') {
      setActionFeedback({
        id: `role-err-${userId}-${Date.now()}`,
        message: 'Le Superadmin lahko dodeli vlogo Superadmin.',
        type: 'error'
      });
      setTimeout(() => setActionFeedback(null), 3500);
      return;
    }

    setRoleUpdatingId(userId);
    try {
      await updateUser(userId, { role: newRole });
      const roleLabels: Record<Role, string> = {
        superadmin: 'Superadmin',
        admin: 'Administrator',
        moderator: 'Moderator',
        verified: 'Preverjen uporabnik',
        registered: 'Uporabnik',
        guest: 'Gost'
      };

      // Record in Admin Activity Log
      logAdminActivity({
        adminId: currentUser?.id || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'role_change',
        category: 'users',
        targetId: userId,
        targetTitle: userName,
        details: `Spremenjena vloga uporabnika »${userName}« v »${roleLabels[newRole] || newRole}«.`,
        metadata: {
          targetUserId: userId,
          targetUserName: userName,
          newRole,
          roleLabel: roleLabels[newRole] || newRole
        }
      }).catch(() => {});

      setActionFeedback({
        id: `role-${userId}-${Date.now()}`,
        message: `Vloga za uporabnika »${userName}« je bila uspešno spremenjena v »${roleLabels[newRole] || newRole}«.`,
        type: 'success'
      });
      setTimeout(() => setActionFeedback(null), 3500);
    } catch (err) {
      console.error('Napaka pri posodabljanju vloge uporabnika:', err);
      setActionFeedback({
        id: `role-err-${userId}-${Date.now()}`,
        message: `Pri posodabljanju vloge uporabnika ${userName} je prišlo do napake.`,
        type: 'error'
      });
      setTimeout(() => setActionFeedback(null), 3500);
    } finally {
      setRoleUpdatingId(null);
    }
  };

  const handleConfirmUserRegistration = async (userId: string, userName: string, userEmail?: string) => {
    setConfirmingUserId(userId);
    try {
      await updateUser(userId, {
        emailVerified: true,
        verificationToken: undefined,
        verificationConfirmedAt: new Date().toISOString()
      });

      // Synchronize in Firestore by user document and across all documents matching email
      await verifyUserEmailInFirestore(userId, userEmail);

      // Record in local email delivery tracker as delivered/activated
      if (userEmail) {
        recordEmailDeliveryLog({
          recipientEmail: userEmail,
          recipientName: userName,
          subject: 'Potrdite svoj račun na Portalko.net (Potrdil administrator)',
          type: 'registration_confirmation',
          status: 'dostavljena',
          provider: 'administrator',
          sentAt: new Date().toISOString(),
          confirmationUrl: `${window.location.origin}/`,
          userActivated: true,
        });
      }

      // Record in Admin Activity Log
      logAdminActivity({
        adminId: currentUser?.id || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'registration_confirm',
        category: 'users',
        targetId: userId,
        targetTitle: userName,
        details: `Ročno potrjena registracija in veljavnost računa za uporabnika »${userName}« (${userEmail || userId}).`,
        metadata: {
          targetUserId: userId,
          targetUserName: userName,
          targetUserEmail: userEmail
        }
      }).catch(() => {});

      setActionFeedback({
        id: `confirm-reg-${userId}-${Date.now()}`,
        message: `Registracija za uporabnika »${userName}« je bila uspešno potrjena. Račun je aktiven!`,
        type: 'success'
      });
      setTimeout(() => setActionFeedback(null), 3500);
    } catch (err) {
      console.error('Napaka pri potrditvi registracije:', err);
      setActionFeedback({
        id: `confirm-err-${userId}-${Date.now()}`,
        message: `Pri potrditvi registracije uporabnika ${userName} je prišlo do napake.`,
        type: 'error'
      });
      setTimeout(() => setActionFeedback(null), 3500);
    } finally {
      setConfirmingUserId(null);
    }
  };

  const handleToggleUserBan = async (user: User) => {
    const nextStatus = user.status === 'active' ? 'banned' : 'active';
    await updateUser(user.id, { status: nextStatus });

    logAdminActivity({
      adminId: currentUser?.id || 'admin',
      adminName: currentUser?.name || 'Administrator',
      adminEmail: currentUser?.email || '',
      adminRole: currentUser?.role || 'admin',
      actionType: 'user_status_change',
      category: 'users',
      targetId: user.id,
      targetTitle: user.name,
      details: `${nextStatus === 'banned' ? 'Blokiran' : 'Odblokiran'} uporabnik »${user.name}« (${user.email}).`,
      metadata: {
        userId: user.id,
        userEmail: user.email,
        previousStatus: user.status,
        newStatus: nextStatus
      }
    }).catch(() => {});

    setActionFeedback({
      id: `ban-${user.id}-${Date.now()}`,
      message: `Uporabnik »${user.name}« je bil uspešno ${nextStatus === 'banned' ? 'blokiran' : 'odblokiran'}.`,
      type: 'success'
    });
    setTimeout(() => setActionFeedback(null), 3500);
  };

  const handleResendUserConfirmation = async (userEmail: string, userName: string) => {
    try {
      const res = await resendVerificationEmail(userEmail);
      if (res.success) {
        setActionFeedback({
          id: `resend-${Date.now()}`,
          message: `Potrditveno sporočilo je bilo ponovno poslano na ${userEmail}.`,
          type: 'success'
        });
      } else {
        setActionFeedback({
          id: `resend-err-${Date.now()}`,
          message: res.error || `Napaka pri pošiljanju potrditvenega sporočila na ${userEmail}.`,
          type: 'error'
        });
      }
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err) {
      console.error('Napaka pri ponovnem pošiljanju potrditve:', err);
    }
  };

  // Category & Subcategory State Management in AdminDashboard
  // Uses functional updates that merge new items with the existing list instead of replacing the entire array
  const { allCategories: hookCategories } = useCategories();
  const [adminCategories, setAdminCategories] = useState<CategoryItem[]>(hookCategories);

  // Synchronize when hookCategories changes, merging safely into existing state to prevent data loss
  useEffect(() => {
    setAdminCategories(prev => {
      const mergedMap = new Map<string, CategoryItem>();
      prev.forEach(c => mergedMap.set(c.id, c));
      hookCategories.forEach(c => mergedMap.set(c.id, { ...mergedMap.get(c.id), ...c }));
      return Array.from(mergedMap.values()).sort((a, b) => (a.order || 0) - (b.order || 0));
    });
  }, [hookCategories]);

  // When a category is edited: save to Firestore first, then merge updated fields
  const handleAdminUpdateCategory = async (categoryId: string, data: Partial<CategoryItem>) => {
    await updateCategory(categoryId, data);
    setAdminCategories(prevList => 
      prevList.map(item => 
        item.id === categoryId 
          ? { ...item, ...data, updatedAt: new Date().toISOString() } 
          : item
      )
    );
  };

  // When a subcategory is edited: save to Firestore first, then merge updated fields
  const handleAdminUpdateSubcategory = async (categoryId: string, subcategoryId: string, data: Partial<SubCategory>) => {
    await updateSubcategory(categoryId, subcategoryId, data);
    setAdminCategories(prevList => 
      prevList.map(cat => {
        if (cat.id !== categoryId) return cat;
        const updatedSubs = (cat.subcategories || []).map(sub => 
          sub.id === subcategoryId ? { ...sub, ...data } : sub
        );
        return { 
          ...cat, 
          subcategories: updatedSubs, 
          updatedAt: new Date().toISOString() 
        };
      })
    );
  };

  // When a category is added: save to Firestore first, then merge new item
  const handleAdminAddCategory = async (catData: Omit<CategoryItem, 'createdAt' | 'updatedAt'>) => {
    const created = await addCategory(catData);
    setAdminCategories(prevList => {
      const exists = prevList.some(item => item.id === created.id);
      if (exists) {
        return prevList.map(item => item.id === created.id ? { ...item, ...created } : item);
      }
      return [...prevList, created];
    });
    return created;
  };

  // When a subcategory is added: save to Firestore first, then merge into category
  const handleAdminAddSubcategory = async (categoryId: string, sub: SubCategory) => {
    await addSubcategory(categoryId, sub);
    setAdminCategories(prevList => 
      prevList.map(cat => {
        if (cat.id !== categoryId) return cat;
        const currentSubs = cat.subcategories || [];
        const exists = currentSubs.some(s => s.id === sub.id);
        const updatedSubs = exists
          ? currentSubs.map(s => s.id === sub.id ? { ...s, ...sub } : s)
          : [...currentSubs, sub];
        return { 
          ...cat, 
          subcategories: updatedSubs, 
          updatedAt: new Date().toISOString() 
        };
      })
    );
  };

  // Category deletion: remove only the target category, keeping all others intact
  const handleAdminDeleteCategory = async (categoryId: string) => {
    setAdminCategories(prevList => prevList.filter(item => item.id !== categoryId));
    await deleteCategory(categoryId);
  };

  // Subcategory deletion: remove only target subcategory from target category
  const handleAdminDeleteSubcategory = async (categoryId: string, subcategoryId: string) => {
    setAdminCategories(prevList => 
      prevList.map(cat => {
        if (cat.id !== categoryId) return cat;
        return {
          ...cat,
          subcategories: (cat.subcategories || []).filter(s => s.id !== subcategoryId),
          updatedAt: new Date().toISOString()
        };
      })
    );
    await deleteSubcategory(categoryId, subcategoryId);
  };

  const pendingVerifications = useMemo(() => {
    return users.filter(u => u.verificationRequested);
  }, [users]);

  // Memoized user search & filtering across name, email, role, and verification
  const filteredUsers = useMemo(() => {
    // Ensure strict uniqueness by ID and email
    const seenIds = new Set<string>();
    const seenEmails = new Set<string>();
    const uniqueUsers: User[] = [];

    for (const u of users) {
      if (!u || !u.id || isDummyUser(u) || isUserDeletedSync(u.id, u.email)) continue;
      const emailLower = (u.email || '').toLowerCase().trim();
      if (seenIds.has(u.id)) continue;
      if (emailLower && seenEmails.has(emailLower)) continue;
      seenIds.add(u.id);
      if (emailLower) seenEmails.add(emailLower);
      uniqueUsers.push(u);
    }

    return uniqueUsers.filter(user => {
      // Role & Confirmation filter
      if (userFilterRole === 'verification' && !user.verificationRequested) return false;
      if (userFilterRole === 'unconfirmed' && user.emailVerified !== false) return false;
      if (userFilterRole === 'confirmed' && user.emailVerified === false) return false;
      if (userFilterRole !== 'all' && userFilterRole !== 'verification' && userFilterRole !== 'unconfirmed' && userFilterRole !== 'confirmed' && user.role !== userFilterRole) return false;

      // Search query filter
      const q = userSearchQuery.trim().toLowerCase();
      if (!q) return true;

      const name = (user.name || '').toLowerCase();
      const email = (user.email || '').toLowerCase();
      const role = (user.role || '').toLowerCase();
      const id = (user.id || '').toLowerCase();
      const note = (user.verificationNote || '').toLowerCase();

      // Support multi-term matching (e.g. "Janez Novak" or parts of email)
      const terms = q.split(/\s+/).filter(Boolean);
      return terms.every(term => 
        name.includes(term) || email.includes(term) || role.includes(term) || id.includes(term) || note.includes(term)
      );
    });
  }, [users, userFilterRole, userSearchQuery]);

  const handleOpenAuthorProfile = (
    e: React.MouseEvent, 
    target: { name: string; id?: string; avatar?: string; role?: string }
  ) => {
    // If opening in new tab/window via Ctrl, Cmd, Shift, or middle click, allow native link navigation
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button === 1) {
      return;
    }
    e.preventDefault();
    if (onAuthorClick) {
      onAuthorClick({
        name: target.name,
        id: target.id,
        avatar: target.avatar,
        role: target.role,
      });
    } else if (onViewChange) {
      onViewChange('profile');
    }
  };

  const handleApproveVerification = (userId: string, userName: string) => {
    updateUser(userId, {
      role: 'verified',
      verificationRequested: false,
      verificationNote: '',
    });
    setActionFeedback({
      id: userId,
      message: `Uporabnik ${userName} je bil uspešno verificiran (vloga Preverjen)!`,
      type: 'success',
    });
    setTimeout(() => setActionFeedback(null), 3500);
  };

  const handleRejectVerification = (userId: string, userName: string) => {
    updateUser(userId, {
      verificationRequested: false,
    });
    setActionFeedback({
      id: userId,
      message: `Zahtevek za verifikacijo uporabnika ${userName} je bil zavrnjen.`,
      type: 'success',
    });
    setTimeout(() => setActionFeedback(null), 3500);
  };

  useEffect(() => {
    const unsubPosts = subscribeToPosts((posts) => {
      setFirestorePosts(posts);
      setIsPostsLoading(false);
    });
    const unsubAds = subscribeToAds((ads) => {
      setFirestoreAds(ads);
    });
    const unsubEvents = subscribeToEvents((events) => {
      setFirestoreEvents(events);
    });
    const unsubReports = subscribeToReports((reportsList) => {
      const pending = reportsList.filter(r => r.status === 'pending').length;
      setPendingReportsCount(pending);
    });

    return () => {
      unsubPosts();
      unsubAds();
      unsubEvents();
      unsubReports();
    };
  }, []);

  // Map all content into a unified list
  const allUnifiedItems = useMemo<EditablePostItem[]>(() => {
    const items: EditablePostItem[] = [];

    firestorePosts.forEach(p => {
      const isDeal = p.category === 'deal' || 
                     p.category === 'ugodnosti' || 
                     p.category?.startsWith('deal') || 
                     p.categoryName === 'Ugodnosti' || 
                     p.categoryName === 'Ugodnost' ||
                     p.id.startsWith('deal-') || 
                     p.id.startsWith('hero-bento-') || 
                     !!p.price;
      items.push({
        id: p.id,
        type: isDeal ? 'deal' : 'post',
        title: p.title,
        subtitle: p.subtitle,
        content: p.content,
        category: isDeal ? (p.category && p.category !== 'blog' && p.category !== 'post' ? p.category : 'deal') : p.category,
        categoryName: isDeal ? (p.categoryName || 'Ugodnosti') : p.categoryName,
        authorName: p.authorName || 'Uporabnik',
        authorId: p.authorId,
        authorRole: p.authorRole,
        authorAvatar: p.authorAvatar,
        status: p.status || 'published',
        imageUrl: p.imageUrl,
        images: p.images,
        attachments: p.attachments,
        price: p.price,
        oldPrice: p.oldPrice,
        newPrice: p.newPrice,
        startDate: p.startDate,
        expirationDate: p.expirationDate,
        discount: p.discount,
        promoCode: p.promoCode,
        dealLink: p.dealLink,
        location: p.location,
        embedCode: p.embedCode,
        embedOrientation: p.embedOrientation,
        isExternalEmbed: p.isExternalEmbed,
        externalUrl: p.externalUrl,
        sourceName: p.sourceName,
        sourceDomain: p.sourceDomain,
        sourceFavicon: p.sourceFavicon,
        fetchedAt: p.fetchedAt,
        tags: p.tags,
        rejectionReason: p.rejectionReason,
        isPromoted: p.isPromoted,
        promotion: p.promotion,
        promotedUntil: p.promotedUntil,
        promotionBadgeType: p.promotionBadgeType,
      });
    });

    firestoreAds.forEach(a => {
      const normalizedStatus = (a.status === 'active' || a.status === 'sold' || a.status === 'closed') 
        ? 'published' 
        : (a.status as any || 'published');
      items.push({
        id: a.id,
        type: 'ad',
        title: a.title,
        subtitle: a.subtitle,
        content: a.description,
        category: a.category,
        categoryName: a.categoryName,
        authorName: a.authorName || 'Uporabnik',
        authorId: a.authorId,
        authorRole: a.authorRole,
        authorAvatar: a.authorAvatar,
        status: normalizedStatus,
        imageUrl: a.imageUrl,
        images: (a as any).images,
        attachments: a.attachments,
        price: a.price,
        location: a.location,
        embedCode: a.embedCode,
        embedOrientation: a.embedOrientation,
        isExternalEmbed: a.isExternalEmbed,
        externalUrl: a.externalUrl,
        sourceName: a.sourceName,
        sourceDomain: a.sourceDomain,
        sourceFavicon: a.sourceFavicon,
        fetchedAt: a.fetchedAt,
        tags: a.tags,
        rejectionReason: a.rejectionReason,
        isPromoted: a.isPromoted,
        promotion: a.promotion,
        promotedUntil: a.promotedUntil,
        promotionBadgeType: a.promotionBadgeType,
      });
    });

    firestoreEvents.forEach(e => {
      items.push({
        id: e.id,
        type: 'event',
        title: e.title,
        subtitle: e.subtitle,
        content: e.description,
        category: e.category,
        categoryName: e.categoryName,
        authorName: e.authorName || 'Uporabnik',
        authorId: e.authorId,
        authorRole: e.authorRole,
        authorAvatar: e.authorAvatar,
        status: e.status || 'published',
        imageUrl: e.imageUrl,
        images: e.images,
        attachments: e.attachments,
        price: e.price,
        location: e.location,
        eventDate: e.eventDate || e.date,
        eventTime: e.eventTime,
        eventDates: e.eventDates,
        eventSchedule: e.eventSchedule,
        ticketUrl: e.ticketUrl,
        embedCode: e.embedCode,
        embedOrientation: e.embedOrientation,
        isExternalEmbed: e.isExternalEmbed,
        externalUrl: e.externalUrl,
        sourceName: e.sourceName,
        sourceDomain: e.sourceDomain,
        sourceFavicon: e.sourceFavicon,
        fetchedAt: e.fetchedAt,
        tags: e.tags,
        rejectionReason: e.rejectionReason,
        isPromoted: e.isPromoted,
        promotion: e.promotion,
        promotedUntil: e.promotedUntil,
        promotionBadgeType: e.promotionBadgeType,
      });
    });

    return items;
  }, [firestorePosts, firestoreAds, firestoreEvents]);

  // Pending approval items
  const pendingItems = useMemo(() => {
    return allUnifiedItems.filter(item => item.status === 'pending');
  }, [allUnifiedItems]);

  // Promotion summary counts across all feeds
  const promotionStats = useMemo(() => {
    let totalPromoted = 0;
    const perFeed: Record<'home' | 'ads' | 'events' | 'deals' | 'blog' | 'news' | 'directory', number> = {
      home: 0,
      ads: 0,
      events: 0,
      deals: 0,
      blog: 0,
      news: 0,
      directory: 0,
    };

    allUnifiedItems.forEach(item => {
      const active = isPromotionCurrentlyActive(item.promotion, item.isPromoted, item.promotedUntil);
      if (!active) return;
      totalPromoted++;
      if (item.promotion) {
        if (isItemPromotedInSection(item, 'home')) perFeed.home++;
        if (isItemPromotedInSection(item, 'ads')) perFeed.ads++;
        if (isItemPromotedInSection(item, 'events')) perFeed.events++;
        if (isItemPromotedInSection(item, 'deals')) perFeed.deals++;
        if (isItemPromotedInSection(item, 'blog')) perFeed.blog++;
        if (isItemPromotedInSection(item, 'news')) perFeed.news++;
        if (isItemPromotedInSection(item, 'directory')) perFeed.directory++;
      } else {
        perFeed.home++;
      }
    });

    return { totalPromoted, ...perFeed };
  }, [allUnifiedItems]);

  // Filtered posts for all posts manager
  const filteredPosts = useMemo(() => {
    return allUnifiedItems.filter(item => {
      const matchesSearch = 
        !postSearchQuery ||
        item.title.toLowerCase().includes(postSearchQuery.toLowerCase()) ||
        item.authorName.toLowerCase().includes(postSearchQuery.toLowerCase()) ||
        item.category.toLowerCase().includes(postSearchQuery.toLowerCase());
      
      const matchesType = postTypeFilter === 'all' || item.type === postTypeFilter;
      const matchesStatus = postStatusFilter === 'all' || item.status === postStatusFilter;

      let matchesPromotion = true;
      if (postPromotionFilter === 'promoted') {
        matchesPromotion = isPromotionCurrentlyActive(item.promotion, item.isPromoted, item.promotedUntil);
      } else if (postPromotionFilter === 'not_promoted') {
        matchesPromotion = !isPromotionCurrentlyActive(item.promotion, item.isPromoted, item.promotedUntil);
      } else if (postPromotionFilter !== 'all') {
        matchesPromotion = isItemPromotedInSection(item, postPromotionFilter);
      }

      return matchesSearch && matchesType && matchesStatus && matchesPromotion;
    });
  }, [allUnifiedItems, postSearchQuery, postTypeFilter, postStatusFilter, postPromotionFilter]);

  // Selected items for bulk operations
  const selectedItems = useMemo(() => {
    if (selectedPostIds.length === 0) return [];
    const idSet = new Set(selectedPostIds);
    return allUnifiedItems.filter(item => idSet.has(item.id));
  }, [allUnifiedItems, selectedPostIds]);

  const toggleSelectPost = (id: string) => {
    setSelectedPostIds(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  const toggleSelectAllFiltered = () => {
    const filteredIds = filteredPosts.map(p => p.id);
    const areAllSelected = filteredIds.length > 0 && filteredIds.every(id => selectedPostIds.includes(id));
    
    if (areAllSelected) {
      setSelectedPostIds(prev => prev.filter(id => !filteredIds.includes(id)));
    } else {
      setSelectedPostIds(prev => Array.from(new Set([...prev, ...filteredIds])));
    }
  };

  const clearSelectedPosts = () => {
    setSelectedPostIds([]);
  };

  const handleConfirmBulkDelete = async () => {
    if (selectedItems.length === 0) return;
    setIsDeletingBulk(true);

    try {
      const deletePromises = selectedItems.map(async (item) => {
        if (item.type === 'ad') {
          return deleteAdInFirestore(item.id);
        } else if (item.type === 'event') {
          return deleteEventInFirestore(item.id);
        } else {
          return deletePostInFirestore(item.id);
        }
      });

      const results = await Promise.allSettled(deletePromises);
      const successfulCount = results.filter(r => r.status === 'fulfilled').length;
      const failedCount = results.filter(r => r.status === 'rejected').length;

      // Log activity
      logAdminActivity({
        adminId: currentUser?.id || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'post_delete',
        category: 'posts',
        targetId: `bulk-${Date.now()}`,
        targetTitle: `Množično brisanje (${successfulCount} objav)`,
        details: `Množično trajno izbrisanih ${successfulCount} objav${failedCount > 0 ? ` (${failedCount} neuspešnih)` : ''}.`,
        metadata: {
          count: successfulCount,
          items: selectedItems.slice(0, 15).map(i => ({ id: i.id, title: i.title, type: i.type }))
        }
      }).catch(() => {});

      if (failedCount === 0) {
        setActionFeedback({
          id: 'bulk-delete',
          message: `Uspešno izbrisanih vseh ${successfulCount} izbranih objav.`,
          type: 'success'
        });
      } else {
        setActionFeedback({
          id: 'bulk-delete',
          message: `Izbrisanih ${successfulCount} objav, pri ${failedCount} objavah je prišlo do napake.`,
          type: 'error'
        });
      }

      setSelectedPostIds([]);
      setIsBulkDeleteModalOpen(false);
      setTimeout(() => setActionFeedback(null), 5000);
    } catch (err) {
      console.error('Napaka pri množičnem brisanju:', err);
      setActionFeedback({
        id: 'bulk-delete',
        message: 'Prišlo je do napake pri množičnem brisanju objav.',
        type: 'error'
      });
    } finally {
      setIsDeletingBulk(false);
    }
  };

  const handleApproveItem = async (item: EditablePostItem) => {
    try {
      await approveItemInFirestore(item.id, item.type);
      logAdminActivity({
        adminId: currentUser?.id || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'post_status_change',
        category: 'posts',
        targetId: item.id,
        targetTitle: item.title,
        details: `Odobrena objava »${item.title}« (${item.type}).`,
        metadata: {
          postId: item.id,
          postType: item.type,
          newStatus: 'published'
        }
      }).catch(() => {});
      setActionFeedback({ id: item.id, message: `Objava "${item.title}" je uspešno odobrena!`, type: 'success' });
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err: any) {
      setActionFeedback({ id: item.id, message: 'Napaka pri odobritvi objave.', type: 'error' });
    }
  };

  const handleRejectItem = async (item: EditablePostItem) => {
    const reason = window.prompt('Vnesite razlog za zavrnitev (viden avtorju):', 'Vsebina ne ustreza pravilom skupnosti');
    if (reason === null) return; // User cancelled prompt

    try {
      await rejectItemInFirestore(item.id, item.type, reason.trim() || undefined);
      logAdminActivity({
        adminId: currentUser?.id || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'post_status_change',
        category: 'posts',
        targetId: item.id,
        targetTitle: item.title,
        details: `Zavrnjena objava »${item.title}« (${item.type}). Razlog: ${reason.trim() || 'Brez navedenega razloga'}.`,
        metadata: {
          postId: item.id,
          postType: item.type,
          newStatus: 'rejected',
          reason: reason.trim()
        }
      }).catch(() => {});
      setActionFeedback({ id: item.id, message: `Objava "${item.title}" je bila zavrnjena.`, type: 'success' });
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err: any) {
      setActionFeedback({ id: item.id, message: 'Napaka pri zavrnitvi objave.', type: 'error' });
    }
  };

  const handleDeleteItem = (item: EditablePostItem) => {
    setItemToDelete(item);
  };

  const handleConfirmDeleteItem = async () => {
    if (!itemToDelete) return;
    const item = itemToDelete;
    setIsDeletingItem(true);

    try {
      if (item.type === 'ad') {
        await deleteAdInFirestore(item.id);
      } else if (item.type === 'event') {
        await deleteEventInFirestore(item.id);
      } else {
        await deletePostInFirestore(item.id);
      }

      logAdminActivity({
        adminId: currentUser?.id || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'post_delete',
        category: 'posts',
        targetId: item.id,
        targetTitle: item.title,
        details: `Trajno izbrisana objava »${item.title}« tipa ${item.type}.`,
        metadata: {
          postId: item.id,
          postType: item.type
        }
      }).catch(() => {});

      setActionFeedback({ id: item.id, message: `Objava "${item.title}" je bila uspešno izbrisana.`, type: 'success' });
      setItemToDelete(null);
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err: any) {
      console.error('Napaka pri brisanju objave:', err);
      setActionFeedback({ id: item.id, message: 'Napaka pri brisanju objave.', type: 'error' });
    } finally {
      setIsDeletingItem(false);
    }
  };

  const handleConfirmDeleteFeed = () => {
    if (!feedToDelete) return;
    setIsDeletingFeed(true);
    try {
      const updated = feeds.filter(f => f.id !== feedToDelete.id);
      setFeeds(updated);
      saveAdminRssFeeds(updated);
      logAdminActivity({
        adminId: currentUser?.id || 'admin',
        adminName: currentUser?.name || 'Administrator',
        adminEmail: currentUser?.email || '',
        adminRole: currentUser?.role || 'admin',
        actionType: 'settings_update',
        category: 'settings',
        targetId: feedToDelete.id,
        targetTitle: feedToDelete.name,
        details: `Odstranjen RSS vir »${feedToDelete.name}«.`,
      }).catch(() => {});
      setFeedToDelete(null);
    } catch (err) {
      console.error('Napaka pri odstranitvi RSS vira:', err);
    } finally {
      setIsDeletingFeed(false);
    }
  };

  const handleEditItem = (item: EditablePostItem) => {
    setEditingItem(item);
    setIsEditModalOpen(true);
  };

  const handlePromoteItem = (item: EditablePostItem) => {
    if (!canManagePromotions) return;
    // Determine default feed section
    let targetSection: 'home' | 'ads' | 'events' | 'deals' | 'blog' | 'news' | 'directory' = 'home';
    if (item.type === 'ad') targetSection = 'ads';
    else if (item.type === 'event') targetSection = 'events';
    else if (item.type === 'deal') targetSection = 'deals';
    else if (item.type === 'post') targetSection = 'blog';

    setPromotingItem({
      id: item.id,
      type: item.type,
      title: item.title,
      category: item.category,
      categoryName: item.categoryName,
      targetSection,
      promotion: item.promotion,
      isPromoted: item.isPromoted,
      promotedUntil: item.promotedUntil,
      promotionBadgeType: item.promotionBadgeType,
    });
    setIsPromotionModalOpen(true);
  };

  const handleSavePromotion = async (id: string, type: 'post' | 'ad' | 'event' | 'deal', config: PromotionConfig) => {
    if (!canManagePromotions) {
      throw new Error('Samo skrbnik ali glavni skrbnik lahko upravlja promocije objav.');
    }
    try {
      await setItemPromotionInFirestore(id, type, config);
      setActionFeedback({
        id: id,
        message: `Objavi je bila uspešno nastavljena promocija (${config.badgeType})!`,
        type: 'success',
      });
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err: any) {
      console.error('Error setting promotion:', err);
      setActionFeedback({
        id: id,
        message: 'Napaka pri shranjevanju promocije.',
        type: 'error',
      });
      setTimeout(() => setActionFeedback(null), 4000);
      throw err;
    }
  };

  const handleRemovePromotion = async (id: string, type: 'post' | 'ad' | 'event' | 'deal') => {
    if (!canManagePromotions) {
      throw new Error('Samo skrbnik ali glavni skrbnik lahko odstrani promocije objav.');
    }
    try {
      await removeItemPromotionInFirestore(id, type);
      setActionFeedback({
        id: id,
        message: `Promocija za objavo je bila odstranjena.`,
        type: 'success',
      });
      setTimeout(() => setActionFeedback(null), 4000);
    } catch (err: any) {
      console.error('Error removing promotion:', err);
      setActionFeedback({
        id: id,
        message: 'Napaka pri odstranjevanju promocije.',
        type: 'error',
      });
      setTimeout(() => setActionFeedback(null), 4000);
      throw err;
    }
  };

  // RSS State
  const [feeds, setFeeds] = useState<RssFeedConfig[]>(() => getAdminRssFeeds());
  const [newUrl, setNewUrl] = useState('');
  const [newName, setNewName] = useState('');
  const [isTestingFeed, setIsTestingFeed] = useState(false);
  const [testResult, setTestResult] = useState<{ success: boolean; message: string; count?: number; sampleTitle?: string } | null>(null);

  useEffect(() => {
    saveAdminRssFeeds(feeds);
  }, [feeds]);

  const handleTestFeed = async () => {
    if (!newUrl) return;
    setIsTestingFeed(true);
    setTestResult(null);
    const result = await validateRssFeedUrl(newUrl, newName || 'Nov vir');
    setTestResult(result);
    setIsTestingFeed(false);
  };

  const handleAddFeed = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newUrl || !newName) return;

    setIsTestingFeed(true);
    const validation = await validateRssFeedUrl(newUrl, newName);
    setIsTestingFeed(false);

    if (!validation.success) {
      setTestResult(validation);
      return;
    }

    setFeeds([...feeds, { id: Date.now().toString(), url: newUrl.trim(), name: newName.trim(), active: true }]);
    setNewUrl('');
    setNewName('');
    setTestResult(null);
  };

  const addPresetFeed = (preset: RssFeedConfig) => {
    if (feeds.some(f => f.url.toLowerCase() === preset.url.toLowerCase())) return;
    setFeeds([...feeds, { ...preset, id: Date.now().toString(), active: true }]);
  };

  const resetToDefaultFeeds = () => {
    setFeeds(DEFAULT_RSS_FEEDS);
  };

  const renderTabs = () => (
    <div className="flex flex-wrap gap-2 mb-4 border-b border-surface-container-low pb-3">
      <button 
        onClick={() => setActiveTab('posts')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'posts' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <FileText className="w-4 h-4" />
        <span>Vse objave & Urejanje</span>
        <span className="text-xs opacity-75">({allUnifiedItems.length})</span>
      </button>
      <button 
        onClick={() => setActiveTab('users')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'users' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <Users className="w-4 h-4" />
        <span>Uporabniki</span>
        {pendingVerifications.length > 0 && (
          <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-amber-500 text-white shadow-xs" title={`${pendingVerifications.length} čaka na verifikacijo`}>
            {pendingVerifications.length}
          </span>
        )}
      </button>
      <button 
        onClick={() => setActiveTab('categories')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'categories' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <Layers className="w-4 h-4" />
        <span>Kategorije & Podkategorije</span>
      </button>
      <button 
        onClick={() => setActiveTab('directory')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'directory' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <Globe className="w-4 h-4" />
        <span>Imenik</span>
      </button>
      <button 
        onClick={() => setActiveTab('banners')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'banners' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <Megaphone className="w-4 h-4" />
        <span>Pasice & Mali oglasi</span>
      </button>
      <button 
        onClick={() => setActiveTab('rss')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'rss' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <Rss className="w-4 h-4" />
        <span>RSS Viri</span>
      </button>
      <button 
        onClick={() => setActiveTab('reports')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'reports' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <Flag className="w-4 h-4" />
        <span>Prijave vsebine</span>
        {pendingReportsCount > 0 && (
          <span className="px-2 py-0.5 rounded-full text-xs font-extrabold bg-error text-white shadow-xs animate-pulse" title={`${pendingReportsCount} neobravnavanih prijav`}>
            {pendingReportsCount}
          </span>
        )}
      </button>
      <button 
        onClick={() => setActiveTab('settings')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'settings' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <ImageIcon className="w-4 h-4" />
        <span>Nastavitve portala</span>
      </button>
      <button 
        onClick={() => setActiveTab('social')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'social' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <Share2 className="w-4 h-4" />
        <span>Družbena omrežja</span>
      </button>
      <button 
        onClick={() => setActiveTab('logs')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'logs' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
      >
        <History className="w-4 h-4" />
        <span>Dnevnik aktivnosti</span>
      </button>
      <button 
        onClick={() => setActiveTab('emails')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'emails' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
        title="Nadzor dostave zadnjih 5 potrditvenih e-pošt ob registraciji"
      >
        <Mail className="w-4 h-4" />
        <span>Status e-pošt (5)</span>
      </button>
      <button 
        onClick={() => setActiveTab('seo')}
        className={`px-4 py-2 rounded-xl font-label-md text-sm font-semibold transition-colors flex items-center gap-2 cursor-pointer ${
          activeTab === 'seo' ? 'bg-primary text-on-primary shadow-xs' : 'bg-surface-container-low text-on-surface-variant hover:bg-surface-container-high'
        }`}
        title="Upravljanje H1, H2, meta naslovov in opisov za posamezne strani"
      >
        <Sparkles className="w-4 h-4" />
        <span>SEO & Meta oznake</span>
      </button>
    </div>
  );

  const isAdminAuthorized = currentUser?.role === 'admin' || currentUser?.role === 'superadmin';
  if (!isAdminAuthorized) {
    return (
      <div className="bg-surface-container-lowest rounded-2xl p-space-lg shadow-sm border border-surface-container/50 flex flex-col items-center justify-center text-center gap-3 min-h-[320px]">
        <div className="w-12 h-12 rounded-xl bg-error/10 text-error flex items-center justify-center">
          <Shield className="w-6 h-6" />
        </div>
        <h1 className="font-headline-sm text-xl font-bold text-on-surface">
          Dostop je omejen
        </h1>
        <p className="font-body-sm text-sm text-outline max-w-md">
          Za dostop do nadzorne plošče je potrebna prijava z administratorskim ali superadministratorskim računom.
        </p>
        {onViewChange && (
          <button
            type="button"
            onClick={() => onViewChange('main')}
            className="mt-2 px-5 py-2.5 rounded-xl bg-primary text-on-primary font-label-md text-sm font-semibold hover:opacity-90 transition-opacity cursor-pointer"
          >
            Nazaj na vstopno stran
          </button>
        )}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-space-md">
      <div className="bg-surface-container-lowest rounded-2xl p-space-md shadow-sm border border-surface-container/50 flex flex-col gap-space-sm">
        
        {/* Header */}
        <div className="flex items-center gap-3 border-b border-surface-container-low pb-4 mb-2">
          <div className="w-12 h-12 rounded-xl bg-error/10 text-error flex items-center justify-center">
            <Shield className="w-[1em] h-[1em] text-2xl" />
          </div>
          <div>
            <h2 className="font-headline-sm text-xl font-bold text-on-surface">Admin Nadzorna Plošča</h2>
            <p className="font-body-sm text-sm text-outline">Upravljanje uporabnikov, vsebin in sistemskih virov.</p>
          </div>
        </div>

        {renderTabs()}

        {/* Tab Content: Users */}
        {activeTab === 'users' && (
          <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
            {/* Top Header & Actions */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="font-headline-sm text-lg font-bold text-on-surface flex items-center gap-2">
                  <Users className="w-5 h-5 text-primary" />
                  Upravljanje uporabnikov
                </h3>
                <p className="text-xs text-outline mt-0.5">
                  Hitro iskanje in filtriranje uporabnikov po imenu ali e-pošti ter urejanje pravic in verifikacije.
                </p>
              </div>

              <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                <button
                  type="button"
                  onClick={() => setShowUserGrowthChart(prev => !prev)}
                  className={`px-3 py-2 rounded-xl font-label-md text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer border ${
                    showUserGrowthChart 
                      ? 'bg-primary/10 text-primary border-primary/20 hover:bg-primary/20' 
                      : 'bg-surface-container-low text-on-surface-variant border-surface-container hover:bg-surface-container'
                  }`}
                  title="Prikaži ali skrij analitiko rasti uporabnikov v zadnjih 30 dneh"
                >
                  <TrendingUp className="w-4 h-4 text-primary" />
                  <span>{showUserGrowthChart ? 'Skrij rast' : 'Rast uporabnikov'}</span>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('emails')}
                  className="px-3 py-2 rounded-xl font-label-md text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs cursor-pointer border bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20 hover:bg-amber-500/20"
                  title="Pregled dostave zadnjih 5 potrditvenih e-pošt (poslana, dostavljena, zavrnjena)"
                >
                  <Mail className="w-4 h-4 text-amber-600 dark:text-amber-400" />
                  <span>Status e-pošt (5)</span>
                </button>

                {(currentUser?.role === 'superadmin' || currentUser?.role === 'admin') && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsAddUserOpen(true);
                      setAddUserError('');
                      setAddUserSuccess('');
                    }}
                    className="px-3.5 py-2 rounded-xl bg-primary hover:bg-primary-container text-on-primary font-label-md text-xs font-semibold flex items-center gap-1.5 transition-colors shadow-2xs shrink-0 cursor-pointer"
                  >
                    <UserPlus className="w-4 h-4" />
                    <span>Dodaj uporabnika</span>
                  </button>
                )}
              </div>
            </div>

            {/* User Growth Visualization (Past 30 Days) */}
            {showUserGrowthChart && (
              <UserGrowthChart users={users} />
            )}

            {/* Dedicated Search Bar & Filters Panel */}
            <div className="bg-surface-container-low/70 border border-surface-container rounded-2xl p-3 sm:p-4 flex flex-col gap-3 shadow-2xs">
              <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                {/* Prominent Search Bar */}
                <div className="relative flex-1">
                  <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none" />
                  <input 
                    type="text" 
                    aria-label="Išči uporabnike po imenu, priimku ali e-poštnem naslovu"
                    value={userSearchQuery}
                    onChange={(e) => setUserSearchQuery(e.target.value)}
                    placeholder="Išči uporabnike po imenu, priimku ali e-poštnem naslovu..." 
                    className="w-full pl-10 pr-9 py-2 rounded-xl bg-surface-container-lowest border border-surface-container hover:border-primary/40 focus:border-primary focus:outline-none text-sm text-on-surface placeholder:text-outline transition-colors shadow-2xs font-body-sm" 
                  />
                  {userSearchQuery && (
                    <button 
                      type="button"
                      onClick={() => setUserSearchQuery('')} 
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-full text-outline hover:text-on-surface hover:bg-surface-container-high transition-colors cursor-pointer"
                      title="Počisti iskanje"
                      aria-label="Počisti iskanje"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>

                {/* Role Filter Selector */}
                <div className="flex items-center gap-2 shrink-0">
                  <div className="relative">
                    <Filter className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-outline pointer-events-none" />
                    <select
                      aria-label="Filtriraj uporabnike po vlogi"
                      value={userFilterRole}
                      onChange={(e) => setUserFilterRole(e.target.value)}
                      className="pl-8 pr-8 py-2 rounded-xl bg-surface-container-lowest border border-surface-container hover:border-primary/40 focus:border-primary focus:outline-none text-xs font-semibold text-on-surface cursor-pointer shadow-2xs transition-colors"
                    >
                      <option value="all">Vse vloge ({users.length})</option>
                      <option value="unconfirmed">✉️ Nepotrjena registracija ({users.filter(u => u.emailVerified === false).length})</option>
                      <option value="verification">⭐ Čakajo na verifikacijo ({pendingVerifications.length})</option>
                      <option value="registered">Registrirani ({users.filter(u => u.role === 'registered').length})</option>
                      <option value="moderator">🛡️ Moderatorji ({users.filter(u => u.role === 'moderator').length})</option>
                      <option value="verified">Preverjeni ({users.filter(u => u.role === 'verified').length})</option>
                      <option value="admin">Administratorji ({users.filter(u => u.role === 'admin').length})</option>
                      <option value="superadmin">Superadmini ({users.filter(u => u.role === 'superadmin').length})</option>
                    </select>
                  </div>

                  {(userSearchQuery || userFilterRole !== 'all') && (
                    <button
                      type="button"
                      onClick={() => {
                        setUserSearchQuery('');
                        setUserFilterRole('all');
                      }}
                      className="px-2.5 py-2 rounded-xl bg-surface-container-lowest hover:bg-surface-container-high text-xs font-semibold text-outline hover:text-on-surface transition-colors border border-surface-container shadow-2xs cursor-pointer shrink-0"
                      title="Ponastavi filtre in iskanje"
                    >
                      Ponastavi
                    </button>
                  )}
                </div>
              </div>

              {/* Status Info & Active Filter Badges */}
              <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-surface-container/60 text-xs">
                <div className="flex items-center gap-1.5 text-on-surface-variant flex-wrap">
                  <span className="font-semibold text-on-surface">{filteredUsers.length}</span>
                  <span>{filteredUsers.length === 1 ? 'uporabnik' : filteredUsers.length === 2 ? 'uporabnika' : (filteredUsers.length === 3 || filteredUsers.length === 4) ? 'uporabniki' : 'uporabnikov'}</span>
                  {(userSearchQuery || userFilterRole !== 'all') && (
                    <span className="text-outline">
                      (od skupaj {users.length})
                    </span>
                  )}
                  {userSearchQuery && (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-primary/10 text-primary font-medium text-[11px]">
                      »{userSearchQuery}«
                      <button 
                        type="button"
                        onClick={() => setUserSearchQuery('')} 
                        className="hover:opacity-80 cursor-pointer"
                        title="Odstrani iskalni filter"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </span>
                  )}
                </div>

                {/* Quick Role Shortcut Buttons */}
                <div className="flex items-center gap-1 overflow-x-auto no-scrollbar py-0.5">
                  <button
                    type="button"
                    onClick={() => setUserFilterRole('all')}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      userFilterRole === 'all'
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-lowest hover:bg-surface-container text-outline hover:text-on-surface'
                    }`}
                  >
                    Vsi ({users.length})
                  </button>
                  {pendingVerifications.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setUserFilterRole('verification')}
                      className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors flex items-center gap-1 cursor-pointer ${
                        userFilterRole === 'verification'
                          ? 'bg-amber-600 text-white'
                          : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 hover:bg-amber-500/25'
                      }`}
                    >
                      <span>Verifikacija</span>
                      <span className="px-1 py-0.2 rounded-full bg-amber-700/20 text-[10px]">{pendingVerifications.length}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setUserFilterRole('verified')}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      userFilterRole === 'verified'
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-lowest hover:bg-surface-container text-outline hover:text-on-surface'
                    }`}
                  >
                    Preverjeni ({users.filter(u => u.role === 'verified').length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setUserFilterRole('registered')}
                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-colors cursor-pointer ${
                      userFilterRole === 'registered'
                        ? 'bg-primary text-on-primary'
                        : 'bg-surface-container-lowest hover:bg-surface-container text-outline hover:text-on-surface'
                    }`}
                  >
                    Registrirani ({users.filter(u => u.role === 'registered').length})
                  </button>
                </div>
              </div>
            </div>

            {/* Superadmin Push Notification & Master Password Settings */}
            {currentUser?.role === 'superadmin' && (
              <>
                <SuperAdminPushCard userId={currentUser.id} pendingCount={pendingVerifications.length} />
                <SuperAdminMasterPasswordCard />
              </>
            )}

            {/* Pending Verifications Notice Banner */}
            {pendingVerifications.length > 0 && userFilterRole !== 'verification' && (
              <div className="p-3.5 rounded-xl bg-amber-500/10 border border-amber-500/30 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                <div className="flex items-center gap-2.5 text-amber-900 dark:text-amber-200">
                  <UserCheck className="w-5 h-5 text-amber-600 shrink-0" />
                  <div>
                    <span className="font-bold">
                      {pendingVerifications.length} {pendingVerifications.length === 1 ? 'uporabnik čaka' : 'uporabnikov čaka'} na potrditev verifikacije.
                    </span>
                    <p className="text-[11px] text-on-surface-variant">
                      Uporabniki z vlogo »Preverjen« imajo polno zaupanje in označbo preverjenega profila.
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setUserFilterRole('verification')}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs transition-colors shrink-0 shadow-2xs cursor-pointer"
                >
                  Prikaži čakajoče ({pendingVerifications.length})
                </button>
              </div>
            )}

            {/* Modal for adding user as superadmin */}
            {isAddUserOpen && (
              <div className="p-4 rounded-xl bg-surface-container-low border border-surface-container flex flex-col gap-3">
                <div className="flex items-center justify-between">
                  <h4 className="font-headline-sm text-sm font-bold text-on-surface flex items-center gap-1.5">
                    <UserPlus className="w-4 h-4 text-primary" />
                    Ustvari novega uporabnika
                  </h4>
                  <button 
                    onClick={() => setIsAddUserOpen(false)}
                    className="text-outline hover:text-on-surface text-xs"
                  >
                    Zapri
                  </button>
                </div>

                {addUserError && (
                  <div className="p-2.5 rounded-lg bg-error/10 text-error text-xs flex items-center gap-1.5">
                    <AlertCircle className="w-4 h-4 shrink-0" />
                    <span>{addUserError}</span>
                  </div>
                )}
                {addUserSuccess && (
                  <div className="p-2.5 rounded-lg bg-secondary/10 text-secondary text-xs flex items-center gap-1.5">
                    <CheckCircle className="w-4 h-4 shrink-0" />
                    <span>{addUserSuccess}</span>
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
                  <input
                    type="text"
                    aria-label="Ime in priimek novega uporabnika"
                    placeholder="Ime in priimek *"
                    value={newUserName}
                    onChange={(e) => setNewUserName(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface focus:border-primary outline-none"
                  />
                  <input
                    type="email"
                    aria-label="E-poštni naslov novega uporabnika"
                    placeholder="E-poštni naslov *"
                    value={newUserEmail}
                    onChange={(e) => setNewUserEmail(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface focus:border-primary outline-none"
                  />
                  <input
                    type="text"
                    aria-label="Geslo novega uporabnika"
                    placeholder="Geslo *"
                    value={newUserPassword}
                    onChange={(e) => setNewUserPassword(e.target.value)}
                    className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface focus:border-primary outline-none font-mono"
                  />
                  <select
                    aria-label="Vloga novega uporabnika"
                    value={newUserRole}
                    onChange={(e) => setNewUserRole(e.target.value as Role)}
                    className="px-3 py-2 rounded-lg bg-surface-container-lowest border border-surface-container text-xs text-on-surface focus:border-primary outline-none cursor-pointer"
                  >
                    <option value="superadmin" disabled={currentUser?.role !== 'superadmin'}>⭐ Superadmin{currentUser?.role !== 'superadmin' ? ' (le Superadmin)' : ''}</option>
                    <option value="admin">Administrator</option>
                    <option value="moderator">🛡️ Moderator</option>
                    <option value="verified">Preverjeni uporabnik</option>
                    <option value="registered">Registrirani uporabnik</option>
                    <option value="guest">Gost</option>
                  </select>
                </div>

                <div className="flex justify-end gap-2 pt-1">
                  <button
                    onClick={() => setIsAddUserOpen(false)}
                    className="px-3 py-1.5 rounded-lg text-xs text-on-surface-variant hover:bg-surface-container transition-colors"
                  >
                    Prekliči
                  </button>
                  <button
                    onClick={async () => {
                      setAddUserError('');
                      setAddUserSuccess('');
                      const res = await register({
                        name: newUserName,
                        email: newUserEmail,
                        password: newUserPassword,
                        role: newUserRole,
                        autoVerify: true,
                      });
                      if (!res.success) {
                        setAddUserError(res.error || 'Napaka pri ustvarjanju.');
                      } else {
                        setAddUserSuccess(`Uporabnik ${res.user?.name} z vlogo ${res.user?.role} uspešno ustvarjen!`);
                        setNewUserName('');
                        setNewUserEmail('');
                        setNewUserPassword('geslo123');
                        setNewUserRole('registered');
                        setTimeout(() => {
                          setIsAddUserOpen(false);
                          setAddUserSuccess('');
                        }, 1200);
                      }
                    }}
                    className="px-4 py-1.5 rounded-lg bg-primary text-on-primary font-bold text-xs hover:bg-primary-container transition-colors shadow-sm"
                  >
                    Ustvari uporabnika
                  </button>
                </div>
              </div>
            )}
            
            <div tabIndex={0} className="overflow-x-auto rounded-xl border border-surface-container focus-visible:outline-2 focus-visible:outline-primary">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container-low/50">
                  <tr>
                    <th className="p-3 font-label-caps text-xs text-outline uppercase font-semibold">Uporabnik</th>
                    <th className="p-3 font-label-caps text-xs text-outline uppercase font-semibold min-w-[210px]">Vloga & Nadzor</th>
                    <th className="p-3 font-label-caps text-xs text-outline uppercase font-semibold">Status</th>
                    <th className="p-3 font-label-caps text-xs text-outline uppercase font-semibold text-right">Akcije</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container-low">
                  {filteredUsers.length === 0 ? (
                    <tr>
                      <td colSpan={4} className="p-8 text-center text-outline">
                        <Users className="w-8 h-8 mx-auto mb-2 text-outline" aria-hidden="true" />
                        <p className="font-semibold text-sm text-on-surface">Ni najdenih uporabnikov</p>
                        <p className="text-xs text-outline mt-1">
                          {userSearchQuery 
                            ? `Za iskalni niz »${userSearchQuery}« ni zadetkov.` 
                            : 'Ni uporabnikov za izbrani filter vloge.'}
                        </p>
                        {(userSearchQuery || userFilterRole !== 'all') && (
                          <button
                            type="button"
                            onClick={() => {
                              setUserSearchQuery('');
                              setUserFilterRole('all');
                            }}
                            className="mt-3 px-3.5 py-1.5 rounded-lg bg-surface-container hover:bg-surface-container-high text-xs font-semibold text-primary transition-colors cursor-pointer"
                          >
                            Počisti filtre in iskanje
                          </button>
                        )}
                      </td>
                    </tr>
                  ) : (
                    filteredUsers.map((user, idx) => {
                      const isSuperadmin = currentUser?.role === 'superadmin';
                      const isAdmin = currentUser?.role === 'admin';
                      const canManageVerification = isSuperadmin || isAdmin;
                      const isSelf = user.id === currentUser?.id;
                      const canEditThisUserRole = isSuperadmin ? !isSelf : (isAdmin && !isSelf && user.role !== 'superadmin');
                      const canManageUserStatus = isSuperadmin ? !isSelf : (isAdmin && !isSelf && user.role !== 'superadmin');
                      const authorSlug = slugify(user.name) || user.id || 'uporabnik';
                      const profileUrl = `/avtor/${authorSlug}`;

                      return (
                        <tr key={`admin-user-${user.id}-${idx}`} className={`hover:bg-surface-container-lowest transition-colors ${user.verificationRequested ? 'bg-amber-500/5' : ''}`}>
                          <td className="p-3">
                            <div className="flex items-start gap-2.5">
                              <a 
                                href={profileUrl}
                                onClick={(e) => handleOpenAuthorProfile(e, user)}
                                target="_blank"
                                rel="noopener noreferrer"
                                data-author-name={user.name}
                                data-author-id={user.id}
                                data-author-avatar={user.avatar || ''}
                                data-author-role={user.role || ''}
                                className="shrink-0 group block cursor-pointer"
                                title={`Odpri profil uporabnika ${user.name}`}
                              >
                                <UserAvatar 
                                  src={user.avatar} 
                                  name={user.name} 
                                  userId={user.id} 
                                  role={user.role} 
                                  size="sm" 
                                  className="mt-0.5 ring-1 ring-surface-container group-hover:ring-primary transition-all" 
                                />
                              </a>
                              <div className="flex flex-col min-w-0">
                                <a 
                                  href={profileUrl}
                                  onClick={(e) => handleOpenAuthorProfile(e, user)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-author-name={user.name}
                                  data-author-id={user.id}
                                  data-author-avatar={user.avatar || ''}
                                  data-author-role={user.role || ''}
                                  className="font-bold text-sm text-on-surface hover:text-primary transition-colors flex items-center gap-1 group w-max cursor-pointer"
                                  title={`Odpri profil uporabnika ${user.name}`}
                                >
                                  <span>{user.name}</span>
                                  {user.role === 'superadmin' && <Crown className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400 shrink-0" />}
                                  {user.role === 'verified' && <VerifiedBadge size="xs" />}
                                  <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-primary shrink-0" />
                                </a>
                                <span className="text-xs text-outline truncate">{user.email}</span>

                                {user.emailVerified === false ? (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-800 dark:text-amber-200 border border-amber-500/30 w-max mt-1">
                                    <Clock className="w-3 h-3 text-amber-600 dark:text-amber-400 shrink-0" />
                                    <span>Nepotrjena registracija</span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-800 dark:text-emerald-200 border border-emerald-500/30 w-max mt-1">
                                    <Check className="w-3 h-3 text-emerald-600 dark:text-emerald-400 shrink-0" />
                                    <span>Potrjena registracija</span>
                                  </span>
                                )}

                                {user.verificationRequested && (
                                  <div className="mt-1.5 flex flex-col gap-1">
                                    <span className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded-full bg-amber-500/20 text-amber-800 dark:text-amber-200 border border-amber-500/40 w-max">
                                      <UserCheck className="w-3 h-3 text-amber-600" />
                                      Zahteva verifikacijo
                                      {user.verificationRequestedAt && (
                                        <span className="opacity-75 font-normal">
                                          ({new Date(user.verificationRequestedAt).toLocaleDateString('sl-SI')})
                                        </span>
                                      )}
                                    </span>
                                    {user.verificationNote && (
                                      <p className="text-[11px] text-on-surface-variant bg-surface-container-low p-2 rounded-lg border border-surface-container/60 max-w-sm">
                                        <strong className="text-on-surface">Utemeljitev:</strong> {user.verificationNote}
                                      </p>
                                    )}
                                  </div>
                                )}
                              </div>
                            </div>
                          </td>
                          <td className="p-3 align-top">
                            {canEditThisUserRole ? (
                              <div className="flex flex-col gap-1.5 min-w-[210px] max-w-[260px]">
                                {/* Quick 3-Tier Segmented Toggle: User | Moderator | Admin */}
                                <div className="inline-flex items-center rounded-lg bg-surface-container-low p-0.5 border border-surface-container text-xs shadow-2xs w-fit">
                                  <button
                                    type="button"
                                    onClick={() => handleRoleChange(user.id, user.name, 'registered')}
                                    disabled={roleUpdatingId === user.id}
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                                      user.role === 'registered' 
                                        ? 'bg-slate-700 text-white dark:bg-slate-200 dark:text-slate-900 shadow-2xs' 
                                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                                    }`}
                                    title="Hitro nastavi vlogo na Uporabnik (user)"
                                  >
                                    Uporabnik
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRoleChange(user.id, user.name, 'moderator')}
                                    disabled={roleUpdatingId === user.id}
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                                      user.role === 'moderator' 
                                        ? 'bg-blue-600 text-white shadow-2xs' 
                                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                                    }`}
                                    title="Hitro nadgradi ali znižaj vlogo na Moderator"
                                  >
                                    Moderator
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => handleRoleChange(user.id, user.name, 'admin')}
                                    disabled={roleUpdatingId === user.id}
                                    className={`px-2 py-0.5 rounded-md text-[11px] font-semibold transition-all cursor-pointer ${
                                      user.role === 'admin' 
                                        ? 'bg-rose-600 text-white shadow-2xs' 
                                        : 'text-on-surface-variant hover:text-on-surface hover:bg-surface-container'
                                    }`}
                                    title="Hitro nadgradi vlogo na Administrator (admin)"
                                  >
                                    Admin
                                  </button>
                                </div>

                                {/* Full Dropdown Selector & Quick Steppers (Upgrade ▲ / Downgrade ▼) */}
                                <div className="flex items-center gap-1.5">
                                  <div className="relative flex-1">
                                    <select
                                      aria-label={`Izberi vlogo za ${user.name}`}
                                      value={user.role}
                                      disabled={roleUpdatingId === user.id}
                                      onChange={(e) => handleRoleChange(user.id, user.name, e.target.value as Role)}
                                      className={`w-full pl-2 pr-6 py-1 rounded-md text-[11px] font-semibold border cursor-pointer transition-colors appearance-none ${
                                        user.role === 'superadmin' ? 'bg-purple-500/10 text-purple-700 dark:text-purple-300 border-purple-500/30' :
                                        user.role === 'admin' ? 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30' :
                                        user.role === 'moderator' ? 'bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/30' :
                                        user.role === 'verified' ? 'bg-amber-500/10 text-amber-800 dark:text-amber-300 border-amber-500/30' :
                                        'bg-surface-container-low text-on-surface-variant border-surface-container'
                                      }`}
                                      title="Izberi natančno vlogo uporabnika"
                                    >
                                      <option value="registered">👤 Uporabnik (user)</option>
                                      <option value="moderator">🛡️ Moderator (moderator)</option>
                                      <option value="admin">⚡ Administrator (admin)</option>
                                      <option value="verified">⭐ Preverjen (verified)</option>
                                      <option value="superadmin" disabled={!isSuperadmin}>👑 Superadmin{!isSuperadmin ? ' (le Superadmin)' : ''}</option>
                                      <option value="guest">Gost (guest)</option>
                                    </select>
                                    <ChevronDown className="w-3 h-3 absolute right-1.5 top-1/2 -translate-y-1/2 text-outline pointer-events-none" />
                                  </div>

                                  {/* Quick Stepper Buttons: Downgrade ▼ / Upgrade ▲ */}
                                  <div className="inline-flex rounded-md border border-surface-container overflow-hidden bg-surface-container-lowest shrink-0">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const prevRole = getPreviousRole(user.role);
                                        if (prevRole) handleRoleChange(user.id, user.name, prevRole);
                                      }}
                                      disabled={!canDowngradeRole(user.role) || roleUpdatingId === user.id}
                                      className="p-1 text-outline hover:text-on-surface hover:bg-surface-container-low disabled:opacity-25 disabled:pointer-events-none transition-colors cursor-pointer"
                                      title={canDowngradeRole(user.role) ? `Znižaj vlogo na ${getPreviousRole(user.role)}` : 'Nižja stopnja ni na voljo'}
                                      aria-label="Znižaj vlogo"
                                    >
                                      <ChevronDown className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        const nextRole = getNextRole(user.role, isSuperadmin);
                                        if (nextRole) handleRoleChange(user.id, user.name, nextRole);
                                      }}
                                      disabled={!canUpgradeRole(user.role, isSuperadmin) || roleUpdatingId === user.id}
                                      className="p-1 text-outline hover:text-on-surface hover:bg-surface-container-low disabled:opacity-25 disabled:pointer-events-none transition-colors border-l border-surface-container cursor-pointer"
                                      title={canUpgradeRole(user.role, isSuperadmin) ? `Nadgradi vlogo na ${getNextRole(user.role, isSuperadmin)}` : 'Najvišja stopnja vloge'}
                                      aria-label="Nadgradi vlogo"
                                    >
                                      <ChevronUp className="w-3 h-3" />
                                    </button>
                                  </div>

                                  {roleUpdatingId === user.id && (
                                    <Loader2 className="w-3 h-3 animate-spin text-primary shrink-0" />
                                  )}
                                </div>

                                {user.emailVerified === false && (
                                  <span className="text-[10px] text-amber-700 dark:text-amber-300 font-medium flex items-center gap-1">
                                    <AlertCircle className="w-2.5 h-2.5 shrink-0" />
                                    Registracija še ni potrjena (vlogo lahko prosto spreminjate)
                                  </span>
                                )}
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5">
                                <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold ${
                                  user.role === 'superadmin' ? 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300 border border-purple-300/40' : 
                                  user.role === 'admin' ? 'bg-rose-100 text-rose-700 dark:bg-rose-900/40 dark:text-rose-300 border border-rose-300/40' : 
                                  user.role === 'moderator' ? 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300 border border-blue-300/40' : 
                                  user.role === 'verified' ? 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300 border border-amber-300/40' : 
                                  'bg-surface-container text-on-surface-variant'
                                }`} title={user.id === currentUser?.id ? 'Vaš lasten račun' : `Vloga: ${user.role}`}>
                                  {user.role === 'superadmin' && <Crown className="w-3 h-3 text-purple-600 dark:text-purple-400" />}
                                  {user.role === 'admin' && <Shield className="w-3 h-3 text-rose-600 dark:text-rose-400" />}
                                  {user.role === 'moderator' && <ShieldCheck className="w-3 h-3 text-blue-600 dark:text-blue-400" />}
                                  {user.role === 'verified' && <CheckCircle className="w-3 h-3 text-amber-600 dark:text-amber-400" />}
                                  <span>{user.role}</span>
                                  {user.id === currentUser?.id && <span className="opacity-75 text-[10px] font-normal">(Vi)</span>}
                                </span>
                              </div>
                            )}
                          </td>
                          <td className="p-3 align-top">
                            <div className="flex flex-col gap-1.5">
                              <div>
                                {user.status === 'active' ? (
                                  <span className="inline-flex items-center gap-1 text-xs text-secondary font-medium"><CheckCircle className="w-3 h-3" /> Aktiven račun</span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 text-xs text-error font-medium"><XCircle className="w-3 h-3" /> Baniran</span>
                                )}
                              </div>

                              {user.emailVerified === false ? (
                                <div className="flex flex-col gap-1 pt-1 border-t border-surface-container/60">
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-amber-700 dark:text-amber-300">
                                    <Clock className="w-3 h-3 text-amber-700 dark:text-amber-300 shrink-0" aria-hidden="true" />
                                    Čaka potrditev
                                  </span>
                                  {canManageVerification && (
                                    <div className="flex flex-wrap items-center gap-1 mt-0.5">
                                      <button
                                        type="button"
                                        disabled={confirmingUserId === user.id}
                                        onClick={() => handleConfirmUserRegistration(user.id, user.name, user.email)}
                                        className="inline-flex items-center gap-1 text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-700 text-white transition-colors shadow-2xs cursor-pointer disabled:opacity-60"
                                        title="Admin lahko ročno potrdi registracijo uporabnika"
                                      >
                                        {confirmingUserId === user.id ? (
                                          <>
                                            <Loader2 className="w-2.5 h-2.5 animate-spin" />
                                            Potrjevanje...
                                          </>
                                        ) : (
                                          <>
                                            <Check className="w-2.5 h-2.5" />
                                            Potrdi reg.
                                          </>
                                        )}
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleResendUserConfirmation(user.email, user.name)}
                                        className="inline-flex items-center gap-1 text-[10px] font-medium px-2 py-0.5 rounded bg-surface-container hover:bg-surface-container-high text-outline hover:text-on-surface transition-colors cursor-pointer border border-surface-container"
                                        title="Ponovno pošlji potrditveno povezavo na e-pošto"
                                      >
                                        <RefreshCw className="w-2.5 h-2.5" />
                                        Pošlji e-pošto
                                      </button>
                                    </div>
                                  )}
                                </div>
                              ) : (
                                <div className="pt-1 border-t border-surface-container/60">
                                  <span className="inline-flex items-center gap-1 text-[11px] font-medium text-emerald-700 dark:text-emerald-300">
                                    <CheckCircle className="w-3 h-3 text-emerald-700 dark:text-emerald-300 shrink-0" aria-hidden="true" />
                                    Reg. potrjena
                                  </span>
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="p-3 text-right align-top">
                            <div className="flex flex-col items-end gap-1.5">
                              {user.verificationRequested && canManageVerification && (
                                <div className="flex items-center gap-1">
                                  <button 
                                    type="button"
                                    onClick={() => handleApproveVerification(user.id, user.name)}
                                    className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1 transition-colors shadow-2xs cursor-pointer"
                                    title="Potrdi verifikacijo (dodelitev vloge Preverjen)"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                    <span>Potrdi verifikacijo</span>
                                  </button>
                                  <button 
                                    type="button"
                                    onClick={() => handleRejectVerification(user.id, user.name)}
                                    className="p-1 rounded-lg bg-surface-container hover:bg-surface-container-high text-outline hover:text-error transition-colors cursor-pointer"
                                    title="Zavrni zahtevek"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              )}

                              <div className="flex items-center gap-1.5 flex-wrap justify-end">
                                <a
                                  href={profileUrl}
                                  onClick={(e) => handleOpenAuthorProfile(e, user)}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-author-name={user.name}
                                  data-author-id={user.id}
                                  data-author-avatar={user.avatar || ''}
                                  data-author-role={user.role || ''}
                                  className="px-2 py-1 rounded-lg text-xs font-semibold bg-surface-container-low hover:bg-surface-container text-on-surface hover:text-primary transition-colors flex items-center gap-1 cursor-pointer border border-surface-container"
                                  title={`Odpri profil uporabnika ${user.name}`}
                                >
                                  <ExternalLink className="w-3.5 h-3.5 text-primary" />
                                  <span className="hidden sm:inline">Profil</span>
                                </a>

                                {canManageUserStatus && (
                                  <>
                                    <button 
                                      onClick={() => updateUser(user.id, { status: user.status === 'active' ? 'banned' : 'active' })}
                                      className={`px-2.5 py-1 rounded text-xs font-bold ${user.status === 'active' ? 'bg-amber-500/10 text-amber-600 hover:bg-amber-500/20' : 'bg-secondary/10 text-secondary hover:bg-secondary/20'}`}
                                    >
                                      {user.status === 'active' ? 'Blokiraj' : 'Odblokiraj'}
                                    </button>
                                    <button 
                                      type="button"
                                      onClick={() => setUserToDelete(user)}
                                      className="p-1 rounded bg-error/10 text-error hover:bg-error/20 transition-colors cursor-pointer"
                                      title={`Izbriši uporabnika ${user.name}`}
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  </>
                                )}
                              </div>
                            </div>
                          </td>
                        </tr>
                      );
                    }))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Action feedback notification */}
        {actionFeedback && (
          <div className={`p-3 rounded-xl flex items-center justify-between text-xs font-semibold animate-in fade-in duration-200 mb-2 ${
            actionFeedback.type === 'success' ? 'bg-secondary/10 border border-secondary/20 text-secondary' : 'bg-error/10 border border-error/20 text-error'
          }`}>
            <div className="flex items-center gap-2">
              {actionFeedback.type === 'success' ? <CheckCircle className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
              <span>{actionFeedback.message}</span>
            </div>
            <button onClick={() => setActionFeedback(null)} className="p-1 hover:opacity-75 cursor-pointer">
              ✕
            </button>
          </div>
        )}

        {/* Tab Content: All Posts & Edit (Vse objave & Urejanje) */}
        {activeTab === 'posts' && (
          <div className="flex flex-col gap-4 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="font-headline-sm text-base font-bold text-on-surface flex items-center gap-2">
                  <span>Vse objave v sistemu</span>
                  <span className="text-xs px-2 py-0.5 rounded-full bg-surface-container-high text-on-surface-variant font-semibold">
                    {filteredPosts.length} od {allUnifiedItems.length}
                  </span>
                </h3>
                <p className="text-xs text-outline">
                  Kot admin ali superadmin lahko urejate, spreminjate statuse in brišete vse objave.
                </p>
              </div>

              {/* Filters */}
              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                {/* Search */}
                <div className="relative flex-1 sm:w-48">
                  <Search className="w-3.5 h-3.5 text-outline absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    aria-label="Išči objave po naslovu"
                    value={postSearchQuery}
                    onChange={(e) => setPostSearchQuery(e.target.value)}
                    placeholder="Išči po naslovu..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-surface-container-low text-xs text-on-surface border border-surface-container outline-none focus:border-primary"
                  />
                </div>

                {/* Type filter */}
                <select
                  aria-label="Filtriraj objave po tipu"
                  value={postTypeFilter}
                  onChange={(e) => setPostTypeFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-surface-container-low text-xs text-on-surface border border-surface-container outline-none cursor-pointer"
                >
                  <option value="all">Vsi tipi</option>
                  <option value="post">Članki</option>
                  <option value="ad">Mali oglasi</option>
                  <option value="event">Dogodki</option>
                  <option value="deal">Ugodnosti</option>
                </select>

                {/* Status filter */}
                <select
                  aria-label="Filtriraj objave po statusu"
                  value={postStatusFilter}
                  onChange={(e) => setPostStatusFilter(e.target.value)}
                  className="px-2.5 py-1.5 rounded-xl bg-surface-container-low text-xs text-on-surface border border-surface-container outline-none cursor-pointer"
                >
                  <option value="all">Vsi statusi</option>
                  <option value="published">Objavljeno / Aktivno</option>
                  <option value="osnutek">Osnutek</option>
                  <option value="rejected">Zavrnjeno</option>
                </select>

                {/* Promotion filter */}
                <select
                  aria-label="Filtriraj objave po promociji"
                  value={postPromotionFilter}
                  onChange={(e) => setPostPromotionFilter(e.target.value as any)}
                  className="px-2.5 py-1.5 rounded-xl bg-surface-container-low text-xs text-on-surface border border-surface-container outline-none cursor-pointer"
                >
                  <option value="all">Vse promocije</option>
                  <option value="promoted">Samo promovirane</option>
                  <option value="home">Na vrhu: Naslovnica</option>
                  <option value="ads">Na vrhu: Mali oglasi</option>
                  <option value="events">Na vrhu: Dogodki</option>
                  <option value="deals">Na vrhu: Akcije</option>
                  <option value="blog">Na vrhu: Blog</option>
                  <option value="news">Na vrhu: Novice</option>
                  <option value="directory">Na vrhu: Imenik</option>
                  <option value="not_promoted">Brez promocije</option>
                </select>
              </div>
            </div>

            {/* Active Promotion Quick Overview Bar */}
            {canManagePromotions && (
              <div className="flex flex-wrap items-center gap-2 p-2.5 rounded-xl bg-amber-500/8 border border-amber-500/20">
                <span className="text-[11px] font-bold text-amber-900 dark:text-amber-300 flex items-center gap-1 mr-1">
                  <Sparkles className="w-3.5 h-3.5" aria-hidden="true" />
                  <span>Izpostavljeno po feedih:</span>
                </span>
                <button
                  type="button"
                  onClick={() => setPostPromotionFilter(prev => prev === 'promoted' ? 'all' : 'promoted')}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                    postPromotionFilter === 'promoted'
                      ? 'bg-amber-500 text-amber-950 border-amber-600'
                      : 'bg-surface-container-lowest text-on-surface border-surface-container hover:border-amber-500/40'
                  }`}
                >
                  Skupaj ({promotionStats.totalPromoted})
                </button>
                {PROMOTION_FEED_OPTIONS.map((feed) => (
                  <button
                    key={`promo-stat-${feed.key}`}
                    type="button"
                    onClick={() => setPostPromotionFilter(prev => prev === feed.key ? 'all' : feed.key)}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer border ${
                      postPromotionFilter === feed.key
                        ? 'bg-primary text-on-primary border-primary'
                        : 'bg-surface-container-lowest text-on-surface border-surface-container hover:border-primary/40'
                    }`}
                  >
                    {feed.label} ({promotionStats[feed.key]})
                  </button>
                ))}
                {postPromotionFilter !== 'all' && (
                  <button
                    type="button"
                    onClick={() => setPostPromotionFilter('all')}
                    className="ml-auto text-[11px] font-semibold text-outline hover:text-on-surface underline cursor-pointer"
                  >
                    Počisti filter
                  </button>
                )}
              </div>
            )}

            {/* Bulk Selection Action Bar */}
            {selectedPostIds.length > 0 && (
              <div className="p-3.5 bg-primary/10 border border-primary/25 rounded-xl flex flex-wrap items-center justify-between gap-3 animate-in fade-in slide-in-from-top-2 shadow-xs">
                <div className="flex items-center gap-3">
                  <div className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center font-bold text-xs shadow-xs">
                    {selectedPostIds.length}
                  </div>
                  <div>
                    <p className="text-xs font-bold text-on-surface">
                      Izbranih <span className="text-primary font-black">{selectedPostIds.length}</span> od {filteredPosts.length} prikazanih objav
                    </p>
                    <p className="text-[11px] text-outline">
                      Izberite želeno dejanje za hkratno izvedbo na vseh označenih vsebinah.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  {selectedPostIds.length < filteredPosts.length && (
                    <button
                      type="button"
                      onClick={() => setSelectedPostIds(filteredPosts.map(p => p.id))}
                      className="px-3 py-1.5 rounded-lg text-xs font-semibold text-primary hover:bg-primary/10 transition-colors cursor-pointer"
                    >
                      Izberi vseh {filteredPosts.length}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={clearSelectedPosts}
                    className="px-3 py-1.5 rounded-lg text-xs font-semibold text-on-surface-variant hover:bg-surface-container transition-colors cursor-pointer"
                  >
                    Počisti izbiro
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsBulkDeleteModalOpen(true)}
                    className="px-3.5 py-1.5 rounded-lg bg-error hover:bg-error/90 text-white text-xs font-bold flex items-center gap-1.5 shadow-xs transition-all cursor-pointer active:scale-98"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Izbriši izbrane ({selectedPostIds.length})</span>
                  </button>
                </div>
              </div>
            )}

            {/* Posts Table */}
            <div tabIndex={0} className="overflow-x-auto rounded-xl border border-surface-container bg-surface-container-lowest focus-visible:outline-2 focus-visible:outline-primary">
              <table className="w-full text-left border-collapse">
                <thead className="bg-surface-container-low/60">
                  <tr>
                    <th className="p-3 w-10 text-center">
                      <input
                        type="checkbox"
                        aria-label="Izberi vse filtrirane objave"
                        checked={filteredPosts.length > 0 && filteredPosts.every(p => selectedPostIds.includes(p.id))}
                        ref={(input) => {
                          if (input) {
                            const someSelected = filteredPosts.some(p => selectedPostIds.includes(p.id));
                            const allSelected = filteredPosts.length > 0 && filteredPosts.every(p => selectedPostIds.includes(p.id));
                            input.indeterminate = someSelected && !allSelected;
                          }
                        }}
                        onChange={toggleSelectAllFiltered}
                        className="w-4 h-4 rounded border-surface-container text-primary focus:ring-primary cursor-pointer accent-primary align-middle"
                        title={
                          filteredPosts.length > 0 && filteredPosts.every(p => selectedPostIds.includes(p.id))
                            ? 'Počisti izbiro vseh'
                            : 'Izberi vse prikazane objave'
                        }
                      />
                    </th>
                    <th className="p-3 font-label-caps text-xs text-outline uppercase font-semibold">Naslov & Vsebina</th>
                    <th className="p-3 font-label-caps text-xs text-outline uppercase font-semibold">Avtor</th>
                    <th className="p-3 font-label-caps text-xs text-outline uppercase font-semibold">Tip & Kategorija</th>
                    <th className="p-3 font-label-caps text-xs text-outline uppercase font-semibold">Status</th>
                    <th className="p-3 font-label-caps text-xs text-outline uppercase font-semibold text-right">Skrbniške akcije</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-surface-container-low">
                  {filteredPosts.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="p-6 text-center text-xs text-outline">
                        Nobena objava ne ustreza izbranim filtrom.
                      </td>
                    </tr>
                  ) : (
                    filteredPosts.map((post, idx) => {
                      const isSelected = selectedPostIds.includes(post.id);
                      const postUrl = buildPostUrl({
                        type: (post.type === 'ad' ? 'ad' : post.type === 'event' ? 'event' : post.type === 'deal' ? 'deal' : 'blog'),
                        id: post.id,
                        title: post.title,
                        category: post.category,
                        categoryName: post.category,
                      });
                      const authorUrl = `/avtor/${slugify(post.authorName)}`;

                      return (
                        <tr 
                          key={`admin-post-${post.id}-${idx}`} 
                          className={`hover:bg-surface-container-low/40 transition-colors ${isSelected ? 'bg-primary/5 dark:bg-primary/10' : ''}`}
                        >
                          <td className="p-3 w-10 text-center" onClick={(e) => e.stopPropagation()}>
                            <input
                              type="checkbox"
                              aria-label={`Izberi objavo ${post.title}`}
                              checked={isSelected}
                              onChange={() => toggleSelectPost(post.id)}
                              className="w-4 h-4 rounded border-surface-container text-primary focus:ring-primary cursor-pointer accent-primary align-middle"
                              title={`Izberi objavo »${post.title}«`}
                            />
                          </td>
                          <td className="p-3">
                            <div className="flex items-center gap-2.5 max-w-xs sm:max-w-md">
                              {post.imageUrl && (
                                <a
                                  href={postUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="w-10 h-10 rounded-lg overflow-hidden shrink-0 bg-surface-container border border-surface-container group block"
                                  title="Odpri objavo v novem oknu"
                                >
                                  <img src={post.imageUrl} alt="" className="w-full h-full object-cover group-hover:scale-105 transition-transform" onError={() => {}} />
                                </a>
                              )}
                              <div className="flex flex-col min-w-0">
                                <div className="flex items-center gap-1.5 flex-wrap">
                                  <a
                                    href={postUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="font-bold text-sm text-on-surface hover:text-primary transition-colors flex items-center gap-1 group truncate"
                                    title="Odpri objavo v novem oknu"
                                  >
                                    <span className="truncate">{stripHtmlToPlainText(post.title) || post.title}</span>
                                    <ExternalLink className="w-3 h-3 opacity-0 group-hover:opacity-100 transition-opacity text-primary shrink-0" />
                                  </a>
                                  {isPromotionCurrentlyActive(post.promotion, post.isPromoted, post.promotedUntil) && (
                                    <PromotedBadge 
                                      type={post.promotionBadgeType || post.promotion?.badgeType || 'PROMO'} 
                                      size="sm" 
                                      showIcon={false}
                                    />
                                  )}
                                </div>
                                <span className="text-xs text-outline truncate">{stripHtmlToPlainText(post.content) || 'Brez opisa'}</span>
                                {isPromotionCurrentlyActive(post.promotion, post.isPromoted, post.promotedUntil) && (
                                  <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                    {(post.promotion ? getPromotionTargetSections(post.promotion) : ['home']).map((sec) => (
                                      <span
                                        key={`${post.id}-feed-${sec}`}
                                        className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/15 text-amber-900 dark:text-amber-300 border border-amber-500/25"
                                      >
                                        {getPromotionFeedLabel(sec)}
                                      </span>
                                    ))}
                                  </div>
                                )}
                                {post.tags && Array.isArray(post.tags) && post.tags.length > 0 && (
                                  <div className="flex items-center gap-1 flex-wrap mt-0.5">
                                    {post.tags.slice(0, 3).map((t, idx) => (
                                      <span key={idx} className="text-[9px] font-semibold px-1.5 py-0.2 rounded bg-primary/10 text-primary border border-primary/20">
                                        #{t.replace(/^#/, '')}
                                      </span>
                                    ))}
                                    {post.tags.length > 3 && (
                                      <span className="text-[9px] text-outline font-medium">+{post.tags.length - 3}</span>
                                    )}
                                  </div>
                                )}
                                {(post.price || post.location || (isPromotionCurrentlyActive(post.promotion, post.isPromoted, post.promotedUntil) && (post.promotion?.promotedUntil || post.promotedUntil))) && (
                                  <span className="text-[11px] text-on-surface-variant font-medium mt-0.5 flex items-center gap-1 flex-wrap">
                                    {post.price && <span>{post.price}</span>}
                                    {post.location && <span>• {post.location}</span>}
                                    {isPromotionCurrentlyActive(post.promotion, post.isPromoted, post.promotedUntil) && (post.promotion?.promotedUntil || post.promotedUntil) && (
                                      <span className="text-amber-700 dark:text-amber-400 font-semibold">
                                        • Do {new Date(post.promotion?.promotedUntil || post.promotedUntil!).toLocaleDateString('sl-SI')}
                                      </span>
                                    )}
                                  </span>
                                )}
                              </div>
                            </div>
                          </td>

                          <td className="p-3">
                            <div className="flex flex-col">
                              {post.authorName ? (
                                <a
                                  href={authorUrl}
                                  onClick={(e) => handleOpenAuthorProfile(e, { name: post.authorName, role: post.authorRole })}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  data-author-name={post.authorName}
                                  data-author-role={post.authorRole || ''}
                                  className="font-medium text-xs text-on-surface hover:text-primary transition-colors inline-flex items-center gap-1 group w-max cursor-pointer"
                                  title={`Odpri profil avtorja ${post.authorName}`}
                                >
                                  <span>{post.authorName}</span>
                                  <ExternalLink className="w-2.5 h-2.5 opacity-0 group-hover:opacity-100 transition-opacity text-primary shrink-0" />
                                </a>
                              ) : (
                                <span className="font-medium text-xs text-on-surface">Neznan avtor</span>
                              )}
                              {post.authorRole && (
                                <span className="text-[10px] text-outline">{post.authorRole}</span>
                              )}
                            </div>
                          </td>

                          <td className="p-3">
                            <div className="flex flex-col gap-0.5">
                              <span className={`inline-block text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded-full w-max ${
                                post.type === 'ad' ? 'bg-primary/10 text-primary' :
                                post.type === 'event' ? 'bg-secondary/10 text-secondary' :
                                post.type === 'deal' ? 'bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300' :
                                'bg-surface-container-high text-on-surface-variant'
                              }`}>
                                {post.type === 'ad' ? 'Oglas' :
                                 post.type === 'event' ? 'Dogodek' :
                                 post.type === 'deal' ? 'Ugodnost' : 'Članek'}
                              </span>
                              <span className="text-[11px] text-outline">{post.category}</span>
                            </div>
                          </td>

                          <td className="p-3">
                            <div className="flex items-center gap-1.5">
                                <select
                                  aria-label={`Status objave ${post.title}`}
                                  value={post.status === 'active' ? 'published' : post.status}
                                  onChange={(e) => {
                                    const newStatus = e.target.value as any;
                                    if (newStatus === 'published') {
                                      handleApproveItem(post);
                                    } else if (newStatus === 'osnutek') {
                                      if (post.type === 'post' || post.type === 'deal') {
                                        updatePostInFirestore(post.id, { status: 'osnutek' }).catch(console.error);
                                      }
                                    } else if (newStatus === 'rejected') {
                                      handleRejectItem(post);
                                    }
                                  }}
                                  className={`text-[11px] font-bold py-1 px-2 rounded-lg border outline-none cursor-pointer transition-colors ${
                                    post.status === 'published' || post.status === 'active'
                                      ? 'bg-secondary/10 text-secondary border-secondary/30'
                                      : post.status === 'osnutek'
                                        ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border-amber-500/30'
                                        : 'bg-error/10 text-error border-error/30'
                                  }`}
                                >
                                  <option value="published">Objavljeno</option>
                                  <option value="osnutek">Osnutek</option>
                                  <option value="rejected">Zavrnjeno</option>
                                </select>
                            </div>
                          </td>

                          <td className="p-3 text-right">
                            <div className="flex items-center justify-end gap-1">
                              <a
                                href={postUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="px-2 py-1 text-xs font-semibold bg-surface-container-high hover:bg-surface-container hover:text-primary text-on-surface rounded-lg transition-colors flex items-center gap-1 cursor-pointer border border-surface-container"
                                title="Odpri objavo v novem oknu"
                              >
                                <ExternalLink className="w-3.5 h-3.5 text-primary" />
                                <span className="hidden sm:inline">Odpri</span>
                              </a>
                              {canManagePromotions && (
                                <button
                                  type="button"
                                  onClick={() => handlePromoteItem(post)}
                                  className={`px-2.5 py-1 text-xs font-semibold rounded-lg transition-colors flex items-center gap-1 cursor-pointer ${
                                    isPromotionCurrentlyActive(post.promotion, post.isPromoted, post.promotedUntil)
                                      ? 'bg-amber-500/20 text-amber-800 dark:text-amber-300 hover:bg-amber-500/30' 
                                      : 'bg-surface-container-high hover:bg-surface-container text-on-surface'
                                  }`}
                                  title={isPromotionCurrentlyActive(post.promotion, post.isPromoted, post.promotedUntil) ? 'Uredi promocijo in ciljne feede' : 'Promoviraj objavo na vrhu izbranih feedov'}
                                >
                                  <Sparkles className="w-3.5 h-3.5 text-amber-700 dark:text-amber-300" aria-hidden="true" />
                                  <span className="hidden sm:inline">
                                    {isPromotionCurrentlyActive(post.promotion, post.isPromoted, post.promotedUntil) ? 'Promocija' : 'Promoviraj'}
                                  </span>
                                </button>
                              )}
                              <button 
                                onClick={() => handleEditItem(post)}
                                className="px-2.5 py-1 text-xs font-semibold bg-surface-container-high hover:bg-surface-container text-on-surface rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                                title="Uredi celotno objavo"
                              >
                                <Edit3 className="w-3.5 h-3.5 text-primary" />
                                <span>Uredi</span>
                              </button>
                              <button 
                                onClick={() => handleDeleteItem(post)}
                                className="p-1.5 text-outline hover:text-error hover:bg-error/10 transition-colors rounded-lg cursor-pointer"
                                title="Odstrani objavo"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })
                  )}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {/* Tab Content: Categories & Subcategories */}
        {activeTab === 'categories' && (
          <CategoryManager 
            categories={adminCategories}
            onUpdateCategory={handleAdminUpdateCategory}
            onUpdateSubcategory={handleAdminUpdateSubcategory}
            onAddCategory={handleAdminAddCategory}
            onAddSubcategory={handleAdminAddSubcategory}
            onDeleteCategory={handleAdminDeleteCategory}
            onDeleteSubcategory={handleAdminDeleteSubcategory}
          />
        )}

        {/* Tab Content: Imenik (Slovenian Web Directory) */}
        {activeTab === 'directory' && (
          <AdminDirectoryTab
            onManageSeo={(entry) => {
              setSeoTargetMode('directory');
              setSeoTargetDirectoryEntryId(entry.id);
              setActiveTab('seo');
            }}
          />
        )}

        {/* Tab Content: RSS */}
        {activeTab === 'rss' && (
          <div className="flex flex-col gap-5 animate-in fade-in slide-in-from-bottom-2 duration-300">
            <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-surface-container-low">
              <div>
                <h3 className="font-headline-sm text-lg font-bold text-on-surface flex items-center gap-2">
                  <Rss className="w-5 h-5 text-primary" /> Upravljanje RSS novičarskih virov
                </h3>
                <p className="font-body-sm text-xs text-on-surface-variant mt-1">
                  V novicah se prikazujejo <strong>izključno resnične novice</strong>, pridobljene iz spodnjih virov. Drugi viri se lahko uporabijo le, če so pravilno preneseni in se povezujejo na dejansko objavo v novem oknu.
                </p>
              </div>
              <button
                onClick={resetToDefaultFeeds}
                className="px-3 py-1.5 rounded-lg border border-surface-container text-xs text-on-surface-variant hover:bg-surface-container flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Povrni na preverjene privzete slovenske medije"
              >
                <RefreshCw className="w-3.5 h-3.5 text-primary" />
                <span>Privzeti viri</span>
              </button>
            </div>

            {/* Quick Presets */}
            <div className="flex flex-col gap-2 bg-surface-container-lowest p-3.5 rounded-xl border border-surface-container/60">
              <span className="font-label-caps text-xs text-outline uppercase font-semibold">Priporočeni slovenski viri (dodaj z enim klikom):</span>
              <div className="flex flex-wrap gap-2">
                {DEFAULT_RSS_FEEDS.map(preset => {
                  const alreadyAdded = feeds.some(f => f.url.toLowerCase() === preset.url.toLowerCase());
                  return (
                    <button
                      key={preset.id}
                      onClick={() => addPresetFeed(preset)}
                      disabled={alreadyAdded}
                      className={`px-2.5 py-1 rounded-lg text-xs font-medium flex items-center gap-1.5 transition-all ${
                        alreadyAdded 
                          ? 'bg-surface-container text-outline opacity-60 cursor-default' 
                          : 'bg-primary/10 hover:bg-primary/20 text-primary border border-primary/20 cursor-pointer'
                      }`}
                    >
                      <span>+ {preset.name}</span>
                      {alreadyAdded && <span className="text-[10px] text-primary">(dodan)</span>}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Add Feed Form */}
            <form onSubmit={handleAddFeed} className="flex flex-col gap-3 bg-surface-container-low p-4 rounded-xl border border-surface-container">
              <div className="font-label-md text-sm font-semibold text-on-surface flex items-center gap-2">
                <Plus className="w-4 h-4 text-primary" />
                <span>Dodaj nov preverjen RSS vir</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-end">
                <div className="sm:col-span-4 flex flex-col gap-1.5">
                  <label htmlFor="admin-rss-source-name" className="font-label-caps text-xs text-outline uppercase">Ime vira (npr. medij)</label>
                  <input 
                    id="admin-rss-source-name"
                    type="text" 
                    value={newName}
                    onChange={e => { setNewName(e.target.value); setTestResult(null); }}
                    placeholder="Npr. Delo - Novice"
                    className="w-full bg-surface-container-lowest px-3 py-2 rounded-lg font-body-sm text-sm text-on-surface border border-surface-container focus:outline-none focus:border-primary transition-colors"
                    required
                  />
                </div>
                <div className="sm:col-span-5 flex flex-col gap-1.5">
                  <label htmlFor="admin-rss-source-url" className="font-label-caps text-xs text-outline uppercase">RSS URL naslov</label>
                  <input 
                    id="admin-rss-source-url"
                    type="url" 
                    value={newUrl}
                    onChange={e => { setNewUrl(e.target.value); setTestResult(null); }}
                    placeholder="https://primer.si/rss"
                    className="w-full bg-surface-container-lowest px-3 py-2 rounded-lg font-body-sm text-sm text-on-surface border border-surface-container focus:outline-none focus:border-primary transition-colors"
                    required
                  />
                </div>
                <div className="sm:col-span-3 flex items-center gap-2">
                  <button 
                    type="button"
                    onClick={handleTestFeed}
                    disabled={isTestingFeed || !newUrl}
                    className="flex-1 py-2 px-3 bg-surface-container hover:bg-surface-container-high text-on-surface font-label-md text-xs font-semibold rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                    title="Preizkusi, če vir uspešno vrača novice z veljavnimi povezavami"
                  >
                    {isTestingFeed ? (
                      <RefreshCw className="w-3.5 h-3.5 animate-spin text-primary" />
                    ) : (
                      <Globe className="w-3.5 h-3.5 text-primary" />
                    )}
                    <span>Preveri</span>
                  </button>
                  <button 
                    type="submit" 
                    disabled={isTestingFeed || !newUrl || !newName}
                    className="flex-1 py-2 px-3 bg-primary hover:bg-primary-container text-on-primary font-label-md text-xs font-semibold rounded-lg shadow-sm transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Dodaj</span>
                  </button>
                </div>
              </div>

              {/* Feed Validation Feedback */}
              {testResult && (
                <div className={`p-3 rounded-lg text-xs flex flex-col gap-1 ${
                  testResult.success 
                    ? 'bg-secondary/10 border border-secondary/20 text-secondary' 
                    : 'bg-error/10 border border-error/20 text-error'
                }`}>
                  <div className="flex items-center gap-2 font-bold">
                    {testResult.success ? <CheckCircle className="w-4 h-4" /> : <AlertCircle className="w-4 h-4" />}
                    <span>{testResult.message}</span>
                  </div>
                  {testResult.sampleTitle && (
                    <div className="text-[11px] text-on-surface-variant mt-0.5">
                      Primer zadnjega prenesenega članka: <em>"{testResult.sampleTitle}"</em>
                    </div>
                  )}
                </div>
              )}
            </form>

            {/* List of active feeds */}
            <div className="flex flex-col gap-2.5">
              <div className="flex items-center justify-between text-xs text-outline px-1">
                <span>Trenutno konfigurirani viri ({feeds.length}):</span>
                <span>Aktivni: {feeds.filter(f => f.active).length}</span>
              </div>
              {feeds.length === 0 ? (
                <div className="text-outline text-sm text-center py-6 bg-surface-container-lowest rounded-xl border border-surface-container">
                  Ni dodanih RSS virov. Kliknite "Privzeti viri" zgoraj za samodejno dodajanje.
                </div>
              ) : (
                feeds.map(feed => (
                  <div key={feed.id} className="flex flex-wrap items-center justify-between gap-3 p-3.5 rounded-xl border border-surface-container bg-surface-container-lowest hover:border-primary/40 transition-colors shadow-xs">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <button 
                        onClick={() => setFeeds(feeds.map(f => f.id === feed.id ? { ...f, active: !f.active } : f))}
                        className={`w-11 h-6 rounded-full transition-colors relative shrink-0 cursor-pointer ${feed.active ? 'bg-primary' : 'bg-surface-variant'}`}
                        title={feed.active ? 'Kliknite za izklop vira' : 'Kliknite za vklop vira'}
                      >
                        <div className={`w-4 h-4 rounded-full bg-surface-container-lowest absolute top-1 transition-all shadow-xs ${feed.active ? 'left-6' : 'left-1'}`}></div>
                      </button>
                      <div className="flex flex-col min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={`font-bold text-sm truncate ${feed.active ? 'text-on-surface' : 'text-outline line-through'}`}>
                            {feed.name}
                          </span>
                          {feed.active ? (
                            <span className="text-[10px] bg-secondary/10 text-secondary px-1.5 py-0.2 rounded font-bold">Aktiven</span>
                          ) : (
                            <span className="text-[10px] bg-surface-container text-outline px-1.5 py-0.2 rounded">Izklopljen</span>
                          )}
                        </div>
                        <a 
                          href={feed.url} 
                          target="_blank" 
                          rel="noopener noreferrer" 
                          className="text-xs text-outline font-mono truncate hover:text-primary transition-colors flex items-center gap-1"
                        >
                          <span>{feed.url}</span>
                          <ExternalLink className="w-3 h-3 shrink-0" />
                        </a>
                      </div>
                    </div>
                    <button 
                      onClick={() => setFeedToDelete(feed)}
                      className="p-2 rounded-lg text-outline hover:text-error hover:bg-error/10 transition-colors cursor-pointer"
                      title="Odstrani vir"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        )}

        {/* Tab Content: Reports */}
        {activeTab === 'reports' && (
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <ReportsManager />
          </div>
        )}

        {/* Tab Content: Promotion Banners & Right-Sidebar Small Ads */}
        {activeTab === 'banners' && (
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-300 space-y-4">
            <div className="inline-flex items-center gap-1 p-1 rounded-xl bg-surface-container-low border border-surface-container">
              <button
                type="button"
                onClick={() => setBannersSubTab('banners')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  bannersSubTab === 'banners'
                    ? 'bg-primary text-on-primary shadow-2xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Promocijske pasice
              </button>
              <button
                type="button"
                onClick={() => setBannersSubTab('sidebar_ads')}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                  bannersSubTab === 'sidebar_ads'
                    ? 'bg-primary text-on-primary shadow-2xs'
                    : 'text-on-surface-variant hover:text-on-surface'
                }`}
              >
                Mali oglasi (desna vrstica)
              </button>
            </div>
            {bannersSubTab === 'banners' ? (
              <BannerManager currentUserId={currentUser?.id} />
            ) : (
              <SidebarSmallAdsManager currentUserId={currentUser?.id} />
            )}
          </div>
        )}

        {/* Tab Content: Settings */}
        {activeTab === 'settings' && (
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <PortalSettingsManager currentUserId={currentUser?.id} />
          </div>
        )}

        {/* Tab Content: Social Links */}
        {activeTab === 'social' && (
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <SocialLinksManager />
          </div>
        )}

        {/* Tab Content: Admin Activity Log */}
        {activeTab === 'logs' && (
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <AdminActivityLog
              currentAdmin={currentUser ? {
                id: currentUser.id,
                name: currentUser.name,
                email: currentUser.email,
                role: currentUser.role
              } : null}
            />
          </div>
        )}

        {/* Tab Content: Email Delivery Status (Last 5 confirmation emails) */}
        {activeTab === 'emails' && (
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <EmailDeliveryTracker users={users} />
          </div>
        )}

        {/* Tab Content: SEO & Meta Tags Management */}
        {activeTab === 'seo' && (
          <div className="animate-in fade-in slide-in-from-bottom-2 duration-300">
            <SeoManager
              currentUserId={currentUser?.id}
              initialMode={seoTargetMode}
              initialDirectoryEntryId={seoTargetDirectoryEntryId}
            />
          </div>
        )}
      </div>

      {/* Edit Post Modal for Admin & Superadmin */}
      <EditPostModal
        isOpen={isEditModalOpen}
        onClose={() => setIsEditModalOpen(false)}
        item={editingItem}
        onOpenPromotion={(item) => handlePromoteItem(item)}
        onSaved={() => {
          setActionFeedback({
            id: 'edit-saved',
            message: `Spremembe za "${editingItem?.title}" so bile uspešno shranjene!`,
            type: 'success',
          });
          setTimeout(() => setActionFeedback(null), 4000);
        }}
      />

      {/* Promotion Modal for Admin & Superadmin */}
      <PromotionModal
        isOpen={isPromotionModalOpen}
        onClose={() => {
          setIsPromotionModalOpen(false);
          setPromotingItem(null);
        }}
        item={promotingItem}
        onSavePromotion={handleSavePromotion}
        onRemovePromotion={handleRemovePromotion}
      />

      {/* User Deletion Confirmation Modal ("Are you sure?") */}
      {userToDelete && (
        <div 
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs animate-in fade-in duration-200"
          role="dialog"
          aria-modal="true"
          aria-labelledby="delete-user-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !isDeletingUser) {
              setUserToDelete(null);
            }
          }}
        >
          <div 
            className="bg-surface-container-lowest w-full max-w-md rounded-2xl shadow-2xl border border-surface-container overflow-hidden animate-in zoom-in-95 duration-200"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div className="px-5 py-4 border-b border-surface-container flex items-center justify-between bg-error/5">
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-error/15 text-error flex items-center justify-center shrink-0">
                  <AlertTriangle className="w-5 h-5 text-error" />
                </div>
                <div>
                  <h2 id="delete-user-modal-title" className="font-headline-sm text-base font-bold text-on-surface">
                    Ste prepričani?
                  </h2>
                  <p className="text-xs text-outline">
                    Potrditev trajnega izbrisa uporabnika
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!isDeletingUser) setUserToDelete(null);
                }}
                disabled={isDeletingUser}
                className="p-1.5 rounded-lg text-outline hover:text-on-surface hover:bg-surface-container transition-colors cursor-pointer disabled:opacity-50"
                aria-label="Zapri"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Content */}
            <div className="p-5 space-y-4 text-xs">
              {/* User Details Card */}
              <div className="p-3.5 rounded-xl bg-surface-container-low border border-surface-container flex items-center gap-3">
                <UserAvatar 
                  src={userToDelete.avatar} 
                  name={userToDelete.name} 
                  userId={userToDelete.id} 
                  role={userToDelete.role} 
                  size="md" 
                />
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-bold text-sm text-on-surface truncate">
                      {userToDelete.name}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-surface-container text-on-surface-variant border border-surface-container-high">
                      {userToDelete.role}
                    </span>
                  </div>
                  <p className="text-xs text-outline truncate mt-0.5">
                    {userToDelete.email}
                  </p>
                </div>
              </div>

              {/* Warning Message Box */}
              <div className="p-3.5 rounded-xl bg-error/10 border border-error/20 space-y-1.5">
                <p className="font-semibold text-error text-xs flex items-center gap-1.5">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>To dejanje je nepovratno</span>
                </p>
                <p className="text-xs text-on-surface-variant leading-relaxed">
                  Ali ste prepričani, da želite trajno izbrisati uporabnika <strong className="text-on-surface font-bold">{userToDelete.name}</strong> ({userToDelete.email})? Vsi podatki o računu in pravice bodo trajno odstranjeni.
                </p>
              </div>
            </div>

            {/* Footer Actions */}
            <div className="px-5 py-3.5 border-t border-surface-container bg-surface-container-low/50 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setUserToDelete(null)}
                disabled={isDeletingUser}
                className="px-4 py-2 rounded-xl text-xs font-bold text-on-surface hover:bg-surface-container transition-colors cursor-pointer disabled:opacity-50"
              >
                Prekliči
              </button>
              <button
                type="button"
                onClick={handleConfirmDeleteUser}
                disabled={isDeletingUser}
                className="px-4 py-2 rounded-xl text-xs font-bold bg-error hover:bg-error/90 text-white shadow-xs transition-all flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                {isDeletingUser ? (
                  <>
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    <span>Brisanje...</span>
                  </>
                ) : (
                  <>
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Da, izbriši uporabnika</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirmation Modal for Content/Item Deletion (Posts, Ads, Events, Deals) */}
      <ConfirmationModal
        isOpen={!!itemToDelete}
        onClose={() => {
          if (!isDeletingItem) setItemToDelete(null);
        }}
        onConfirm={handleConfirmDeleteItem}
        title="Trajno brisanje objave"
        itemTitle={itemToDelete?.title}
        itemTypeLabel={
          itemToDelete?.type === 'ad' ? 'Mali oglas' :
          itemToDelete?.type === 'event' ? 'Dogodek' :
          itemToDelete?.type === 'deal' ? 'Ugodnost' : 'Blog objava'
        }
        message="Ali ste prepričani, da želite trajno izbrisati to vsebino iz portala? Izbris je nepovraten in bo dokončno odstranjen iz vseh javnih pregledov ter baze podatkov."
        confirmLabel="Da, trajno izbriši"
        cancelLabel="Prekliči"
        isLoading={isDeletingItem}
        variant="danger"
        details={itemToDelete ? (
          <div className="p-3 rounded-xl bg-surface-container-low/70 border border-surface-container/60 space-y-1.5 text-xs text-outline">
            {itemToDelete.authorName && (
              <div className="flex items-center justify-between">
                <span>Avtor:</span>
                <span className="font-semibold text-on-surface">{itemToDelete.authorName}</span>
              </div>
            )}
            {(itemToDelete.categoryName || itemToDelete.category) && (
              <div className="flex items-center justify-between">
                <span>Kategorija:</span>
                <span className="font-semibold text-on-surface">{itemToDelete.categoryName || itemToDelete.category}</span>
              </div>
            )}
            {itemToDelete.status && (
              <div className="flex items-center justify-between">
                <span>Status:</span>
                <span className="font-semibold text-on-surface uppercase text-[10px]">{itemToDelete.status}</span>
              </div>
            )}
            {itemToDelete.location && (
              <div className="flex items-center justify-between">
                <span>Lokacija:</span>
                <span className="font-semibold text-on-surface">{itemToDelete.location}</span>
              </div>
            )}
            {itemToDelete.price && (
              <div className="flex items-center justify-between">
                <span>Cena:</span>
                <span className="font-semibold text-primary">{itemToDelete.price}</span>
              </div>
            )}
          </div>
        ) : undefined}
      />

      {/* Confirmation Modal for RSS Feed Removal */}
      <ConfirmationModal
        isOpen={!!feedToDelete}
        onClose={() => {
          if (!isDeletingFeed) setFeedToDelete(null);
        }}
        onConfirm={handleConfirmDeleteFeed}
        title="Odstranitev RSS vira"
        itemTitle={feedToDelete?.name}
        itemTypeLabel="RSS Vir"
        message="Ali ste prepričani, da želite odstraniti ta RSS vir? Vsebine tega vira se ne bodo več samodejno osveževale v pregledu novic."
        confirmLabel="Da, odstrani vir"
        cancelLabel="Prekliči"
        isLoading={isDeletingFeed}
        variant="warning"
        details={feedToDelete ? (
          <div className="p-3 rounded-xl bg-surface-container-low/70 border border-surface-container/60 text-xs text-outline truncate font-mono">
            {feedToDelete.url}
          </div>
        ) : undefined}
      />

      {/* Confirmation Modal for Bulk Posts Deletion */}
      <ConfirmationModal
        isOpen={isBulkDeleteModalOpen}
        onClose={() => {
          if (!isDeletingBulk) setIsBulkDeleteModalOpen(false);
        }}
        onConfirm={handleConfirmBulkDelete}
        title="Množično trajno brisanje objav"
        itemTitle={`${selectedItems.length} izbranih objav`}
        itemTypeLabel="Množično dejanje"
        message={`Ali ste prepričani, da želite trajno izbrisati ${selectedItems.length} izbranih objav? Vse izbrane vsebine bodo dokončno in nepovratno odstranjene iz baze podatkov in vseh javnih pregledov.`}
        confirmLabel={`Da, trajno izbriši (${selectedItems.length})`}
        cancelLabel="Prekliči"
        isLoading={isDeletingBulk}
        variant="danger"
        details={
          <div className="space-y-2 pt-1">
            <div className="flex items-center justify-between text-[11px] text-outline font-semibold uppercase tracking-wider px-0.5">
              <span>Pregled izbranih objav za izbris:</span>
              <span>Skupaj: {selectedItems.length}</span>
            </div>
            <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
              {selectedItems.slice(0, 15).map((item) => (
                <div 
                  key={item.id} 
                  className="p-2 rounded-lg bg-surface-container-low border border-surface-container/70 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold text-on-surface truncate" title={item.title}>
                      {item.title}
                    </p>
                    <p className="text-[10px] text-outline truncate">
                      {item.authorName} • {item.categoryName || item.category}
                    </p>
                  </div>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded uppercase bg-surface-container text-on-surface-variant shrink-0">
                    {item.type === 'ad' ? 'Oglas' : item.type === 'event' ? 'Dogodek' : item.type === 'deal' ? 'Ugodnost' : 'Članek'}
                  </span>
                </div>
              ))}
              {selectedItems.length > 15 && (
                <div className="p-2 text-center text-xs text-outline italic">
                  ... in še {selectedItems.length - 15} drugih objav
                </div>
              )}
            </div>
          </div>
        }
      />
    </div>
  );
}
