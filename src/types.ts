export type Role = 'superadmin' | 'admin' | 'moderator' | 'verified' | 'registered' | 'guest';
export type ViewMode = 'main' | 'news' | 'ads' | 'events' | 'blog' | 'weather' | 'rss-feeds' | 'profile' | 'admin' | 'saved' | 'deals' | 'directory' | 'tag' | 'post-detail';

export type PostDetailType = 'deal' | 'event' | 'ad' | 'post' | 'blog' | 'news';
export type PostEntryType = 'original' | 'url' | 'embed';

export interface LinkPreviewData {
  url: string;
  title?: string;
  description?: string;
  image?: string;
  domain?: string;
  siteName?: string;
  faviconUrl?: string;
}

export interface EventScheduleSlot {
  date: string;         // YYYY-MM-DD
  times?: string[];     // Array of time strings, e.g. ["10:00", "14:00", "18:00"]
  time?: string;        // Formatted comma-separated string e.g. "10:00, 14:00"
  label?: string;       // Optional custom label, e.g. "Matineja", "Večerni koncert"
  location?: string;    // Specific location/town for this date, e.g. "Narodni dom Maribor" or "Celje"
}

export interface PostDetailTarget {
  type: PostDetailType;
  id: string;
  source?: 'firestore' | 'mock';
  initialData?: any;
  titleSlug?: string;
  categorySlug?: string;
  subcategorySlug?: string;
}

export interface AuthorProfileTarget {
  id?: string;
  name: string;
  avatar?: string;
  role?: string;
  bio?: string;
  fromPostTarget?: PostDetailTarget;
}

export type ReportTargetType = 'ad' | 'post' | 'event' | 'deal' | 'comment' | 'news';

export type ReportReason = 
  | 'spam' 
  | 'inappropriate' 
  | 'fraud' 
  | 'misinformation' 
  | 'copyright' 
  | 'illegal' 
  | 'other';

export type ReportStatus = 'pending' | 'reviewed' | 'resolved' | 'dismissed';

export interface ReportItem {
  id: string;
  targetId: string;
  targetType: ReportTargetType;
  targetTitle: string;
  targetAuthor?: string;
  targetUrl?: string;
  reason: ReportReason;
  reasonLabel: string;
  details?: string;
  reporterId?: string | null;
  reporterEmail?: string | null;
  reporterName?: string | null;
  status: ReportStatus;
  adminNotes?: string;
  actionTaken?: 'none' | 'deleted_target' | 'dismissed' | 'warned_author';
  createdAt: string;
  updatedAt?: string;
}

export interface ReportModalTarget {
  targetId: string;
  targetType: ReportTargetType;
  targetTitle: string;
  targetAuthor?: string;
  targetUrl?: string;
}

// ---------------- PROMOTION & FEATURED POST TYPES ----------------
export type PromotionFeedKey = 'home' | 'ads' | 'events' | 'deals' | 'blog' | 'news' | 'directory';
export type PromotionTargetSection = 'all' | 'home' | 'ads' | 'events' | 'blog' | 'deals' | 'akcije' | 'ugodnosti' | 'dogodki' | 'mali-oglasi' | 'oglasi' | 'novice' | 'news' | 'directory' | 'imenik';
export type PromotionBadgeType = 'PROMO' | 'OGLAS' | 'NOVO';

export interface PromotionConfig {
  isPromoted: boolean;
  promotedUntil?: string; // ISO date string (expiry date)
  targetSection: PromotionTargetSection;
  targetSections?: PromotionTargetSection[]; // Multi-feed targeting (e.g. ['home', 'ads', 'events', 'deals'])
  targetCategory?: string; // category id or 'all' (used only when targeting a single non-home section)
  targetSubcategory?: string; // subcategory id or 'all'
  badgeType: PromotionBadgeType;
  paidAmount?: number; // EUR paid
  isPaid?: boolean;
  promotedAt?: string;
  assignedBy?: string; // admin / superadmin name
  assignedById?: string;
}

// ---------------- PROMOTION BANNER TYPES ----------------
export type BannerPosition =
  | 'left_sidebar'
  | 'right_sidebar'
  | 'main_container'
  | 'top_leaderboard'
  | 'below_content'
  | 'footer_banner'
  | 'video_ad'
  | 'floating_desktop'
  | 'floating_mobile';
export type BannerType = 'image' | 'code';

export interface PromotionBanner {
  id: string;
  title: string;
  position: BannerPosition;
  type: BannerType;
  imageUrl?: string;
  targetUrl?: string;
  altText?: string;
  caption?: string;
  openInNewTab?: boolean;
  customCode?: string;
  isActive: boolean;
  order?: number;
  startDate?: string;
  endDate?: string;
  clicksCount?: number;
  viewsCount?: number;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
  createdById?: string;
}

// ---------------- RIGHT SIDEBAR SMALL AD TYPES ----------------
export type SidebarAdLinkType = 'internal' | 'external';
export type SidebarAdBadgeLabel = 'OGLAS' | 'PROMO' | 'NOVO' | 'PARTNER';

export interface SidebarAd {
  id: string;
  title: string;
  description: string;
  imageUrl?: string;
  targetUrl: string;
  linkType: SidebarAdLinkType;
  label: SidebarAdBadgeLabel;
  metaText?: string;
  isActive: boolean;
  order: number;
  startDate?: string;
  endDate?: string;
  clicksCount: number;
  createdAt: string;
  updatedAt?: string;
  createdBy?: string;
  createdById?: string;
}

// ---------------- ADMIN ACTIVITY LOG TYPES ----------------
export type AdminActionCategory = 'users' | 'banners' | 'categories' | 'posts' | 'settings' | 'reports';

export type AdminActionType = 
  | 'role_change'
  | 'registration_confirm'
  | 'user_status_change'
  | 'user_create'
  | 'user_delete'
  | 'banner_create'
  | 'banner_update'
  | 'banner_delete'
  | 'banner_toggle'
  | 'category_create'
  | 'category_update'
  | 'category_delete'
  | 'settings_update'
  | 'post_status_change'
  | 'post_delete';

export interface AdminActivityLog {
  id: string;
  adminId: string;
  adminName: string;
  adminEmail: string;
  adminRole: string;
  actionType: AdminActionType;
  category: AdminActionCategory;
  targetId?: string;
  targetTitle?: string;
  details: string;
  metadata?: Record<string, any>;
  createdAt: string;
}

// ---------------- SOCIAL MEDIA LINK TYPES ----------------
export type SocialMediaPlatform = 
  | 'facebook' 
  | 'instagram' 
  | 'twitter' 
  | 'youtube' 
  | 'tiktok' 
  | 'linkedin' 
  | 'threads' 
  | 'telegram' 
  | 'whatsapp' 
  | 'custom';

export interface SocialMediaLink {
  id: string;
  platform: SocialMediaPlatform;
  label: string;
  url: string;
  isActive: boolean;
  order: number;
}

