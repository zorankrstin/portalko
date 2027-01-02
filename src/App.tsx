import { useState, useEffect, useRef, lazy, Suspense } from 'react';
import { Check, AlertCircle, X } from 'lucide-react';
import { Header } from './components/Header';
import { LeftSidebar } from './components/LeftSidebar';
import { RightSidebar } from './components/RightSidebar';
import { MainFeed } from './components/MainFeed';
import { BottomNav } from './components/BottomNav';
import { BackToTopButton } from './components/BackToTopButton';
import { Breadcrumbs } from './components/Breadcrumbs';
import { CategoryTabsBar } from './components/common/CategoryTabsBar';
import { PromotionBannerZone } from './components/common/PromotionBannerZone';
import { FeaturedPromotedSidebar } from './components/common/FeaturedPromotedSidebar';
import { SidebarSmallAds } from './components/common/SidebarSmallAds';

const RightSidebarAds = lazy(() => import('./components/RightSidebarAds').then(m => ({ default: m.RightSidebarAds })));
const RightSidebarEvents = lazy(() => import('./components/RightSidebarEvents').then(m => ({ default: m.RightSidebarEvents })));
const RightSidebarDeals = lazy(() => import('./components/RightSidebarDeals').then(m => ({ default: m.RightSidebarDeals })));
const RightSidebarBlog = lazy(() => import('./components/RightSidebarBlog').then(m => ({ default: m.RightSidebarBlog })));
const RightSidebarNews = lazy(() => import('./components/RightSidebarNews').then(m => ({ default: m.RightSidebarNews })));

const MaliOglasiFeed = lazy(() => import('./components/MaliOglasiFeed').then(m => ({ default: m.MaliOglasiFeed })));
const SingleAdCategoriesStickyBar = lazy(() => import('./components/ads/AdsCategoryLocationFilter').then(m => ({ default: m.SingleAdCategoriesStickyBar })));
const SingleSectionCategoriesStickyBar = lazy(() => import('./components/common/SectionCategoriesStickyBar').then(m => ({ default: m.SingleSectionCategoriesStickyBar })));
const DogodkiFeed = lazy(() => import('./components/DogodkiFeed').then(m => ({ default: m.DogodkiFeed })));
const NewsFeed = lazy(() => import('./components/NewsFeed').then(m => ({ default: m.NewsFeed })));
const BlogFeed = lazy(() => import('./components/BlogFeed').then(m => ({ default: m.BlogFeed })));
const DealsFeed = lazy(() => import('./components/DealsFeed').then(m => ({ default: m.DealsFeed })));
const DirectoryFeed = lazy(() => import('./components/DirectoryFeed').then(m => ({ default: m.DirectoryFeed })));
const TagFeed = lazy(() => import('./components/TagFeed').then(m => ({ default: m.TagFeed })));
const WeatherPage = lazy(() => import('./components/WeatherPage').then(m => ({ default: m.WeatherPage })));
const RssFeedsPage = lazy(() => import('./components/RssFeedsPage').then(m => ({ default: m.RssFeedsPage })));
const UserProfile = lazy(() => import('./components/UserProfile').then(m => ({ default: m.UserProfile })));
const AdminDashboard = lazy(() => import('./components/AdminDashboard').then(m => ({ default: m.AdminDashboard })));
const SavedView = lazy(() => import('./components/SavedView').then(m => ({ default: m.SavedView })));
const PostDetailPage = lazy(() => import('./components/PostDetailPage').then(m => ({ default: m.PostDetailPage })));
const RlsModal = lazy(() => import('./components/RlsModal').then(m => ({ default: m.RlsModal })));
const ResetPasswordModal = lazy(() => import('./components/ResetPasswordModal').then(m => ({ default: m.ResetPasswordModal })));
const CookieConsentBanner = lazy(() => import('./components/common/CookieConsentBanner').then(m => ({ default: m.CookieConsentBanner })));
import type { ViewMode, PostDetailTarget, PostDetailType, AuthorProfileTarget } from './types';
import { useAuth } from './contexts/AuthContext';
import { useEventFilter } from './contexts/EventFilterContext';
import { scrollToPageTop, scrollToSidebarsTop } from './utils/scrollUtils';
import { parseSearchQuery, SearchCategory } from './utils/searchUtils';
import { updatePageSeo } from './utils/seoUtils';
import { usePageSeo, useTagSeo, resolveTagSeoConfig, DEFAULT_PAGE_SEO } from './services/seoSettingsService';
import { initAnalyticsNavigationTracker } from './utils/analyticsUtils';
import { parseUrlPath, buildPostUrl, buildTagUrl, buildWeatherUrl, buildNewsUrl, navigateApp, slugify, SECTION_TO_SLUG, VIEW_HASH_MAP } from './utils/urlUtils';
import { openCookieSettingsModal } from './services/cookieConsentService';
import { initEmbedCopyLinkDelegation } from './utils/embedUtils';
import { formatDailyUpdatedLabel } from './utils/dateUtils';
import { getCachedRssNews } from './services/rssService';

export { VIEW_HASH_MAP };

export default function App() {
  const { currentUser, confirmEmailWithToken, users } = useAuth();
  const { setSelectedCategory: setSelectedEventCategory, setSelectedSubcategory: setSelectedEventSubcategory } = useEventFilter();
  const { seoMap } = usePageSeo();
  const { tagSeoMap } = useTagSeo();
  const role = currentUser?.role || 'guest';
  const [currentView, setCurrentView] = useState<ViewMode>('main');
  const [selectedPostTarget, setSelectedPostTarget] = useState<PostDetailTarget | null>(null);
  const [selectedAuthorProfile, setSelectedAuthorProfile] = useState<AuthorProfileTarget | null>(null);
  const [selectedTag, setSelectedTag] = useState<string>('');
  const [selectedAdCategory, setSelectedAdCategory] = useState<string>('all');
  const [selectedDealCategory, setSelectedDealCategory] = useState<string>('all');
  const [selectedBlogCategory, setSelectedBlogCategory] = useState<string>('all');
  const [portalFreshness, setPortalFreshness] = useState<{ iso: string; display: string }>(() => {
    const latestPub = getCachedRssNews()[0]?.pubDate;
    return formatDailyUpdatedLabel(latestPub);
  });

  useEffect(() => {
    const syncFreshness = () => {
      const latestPub = getCachedRssNews()[0]?.pubDate;
      setPortalFreshness(formatDailyUpdatedLabel(latestPub));
    };
    window.addEventListener('rss_feeds_updated', syncFreshness);
    return () => window.removeEventListener('rss_feeds_updated', syncFreshness);
  }, []);
  const [selectedWeatherCitySlug, setSelectedWeatherCitySlug] = useState<string | undefined>(undefined);
  const [selectedNewsSourceSlug, setSelectedNewsSourceSlug] = useState<string | undefined>(undefined);
  const [previousView, setPreviousView] = useState<ViewMode>('main');
  const [postDetailTitle, setPostDetailTitle] = useState<string>('');
  const [postDetailMeta, setPostDetailMeta] = useState<{
    categoryName?: string;
    subcategoryName?: string;
    cleanUrl?: string;
  }>({});
  const [isRlsModalOpen, setIsRlsModalOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [verificationBanner, setVerificationBanner] = useState<{
    type: 'success' | 'error';
    message: string;
  } | null>(null);
  const [resetPasswordState, setResetPasswordState] = useState<{
    isOpen: boolean;
    token: string;
    email: string;
  }>({
    isOpen: false,
    token: '',
    email: '',
  });

  const usersRef = useRef(users);
  useEffect(() => {
    usersRef.current = users;
  }, [users]);

  useEffect(() => {
    return initEmbedCopyLinkDelegation();
  }, []);

  // Check for email verification parameter on load (?verify-email=..., ?token=..., /verify-email/:token, etc.)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    let token = urlParams.get('verify-email') || urlParams.get('confirm-token') || urlParams.get('token') || urlParams.get('verificationToken') || urlParams.get('verify');
    let emailParam = urlParams.get('email');

    // Handle spa_route fallback parameter from static host 404.html
    const spaRoute = urlParams.get('spa_route');
    if (spaRoute) {
      try {
        const decodedSpa = decodeURIComponent(spaRoute);
        const spaUrl = new URL(decodedSpa, window.location.origin);
        if (!token) {
          token = spaUrl.searchParams.get('verify-email') || spaUrl.searchParams.get('confirm-token') || spaUrl.searchParams.get('token') || spaUrl.searchParams.get('verificationToken') || spaUrl.searchParams.get('verify');
        }
        if (!emailParam) {
          emailParam = spaUrl.searchParams.get('email');
        }
      } catch (e) {
        // ignore
      }
    }

    // Handle clean path-based tokens e.g. /verify-email/:token or /potrdi-racun/:token
    if (!token) {
      const parts = window.location.pathname.split('/').filter(Boolean);
      if (['verify-email', 'potrdi-racun', 'potrditev-racuna', 'confirm-email'].includes(parts[0]?.toLowerCase()) && parts[1]) {
        token = decodeURIComponent(parts[1]);
      }
    }

    // Handle hash-based tokens e.g. #verify-email=... or #token=...
    if (!token && window.location.hash) {
      const hashClean = window.location.hash.replace(/^#\/?/, '');
      const hashParams = new URLSearchParams(hashClean.includes('?') ? hashClean.split('?')[1] : hashClean);
      token = hashParams.get('verify-email') || hashParams.get('confirm-token') || hashParams.get('token');
      if (!emailParam) emailParam = hashParams.get('email');
    }

    if (token) {
      confirmEmailWithToken(token, emailParam || undefined).then((res) => {
        if (res.success) {
          setVerificationBanner({
            type: 'success',
            message: `🎉 Vaš e-poštni naslov je bil uspešno potrjen! Vaš račun (${res.user?.name}) je zdaj aktiviran in prijavljeni ste.`,
          });
        } else {
          setVerificationBanner({
            type: 'error',
            message: res.error || 'Povezava za potrditev e-pošte ni veljavna ali pa je že potekla.',
          });
        }

        // Clean up verification query params from the browser URL without full refresh
        const newUrl = new URL(window.location.href);
        newUrl.searchParams.delete('verify-email');
        newUrl.searchParams.delete('confirm-token');
        newUrl.searchParams.delete('token');
        newUrl.searchParams.delete('verificationToken');
        newUrl.searchParams.delete('verify');
        newUrl.searchParams.delete('email');
        newUrl.searchParams.delete('spa_route');
        const cleanPath = newUrl.pathname.replace(/\/+(verify-email|potrdi-racun|potrditev-racuna|confirm-email)(\/.*)?$/i, '/') + (newUrl.searchParams.toString() ? `?${newUrl.searchParams.toString()}` : '') + newUrl.hash;
        window.history.replaceState(null, '', cleanPath || '/');
      });
    }
  }, [confirmEmailWithToken]);

  // Check for password reset parameter on load (?reset-password=..., ?resetToken=..., etc.)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const urlParams = new URLSearchParams(window.location.search);
    let resetToken = urlParams.get('reset-password') || urlParams.get('resetToken') || urlParams.get('reset_token') || urlParams.get('reset');
    let emailParam = urlParams.get('email') || '';

    // Handle spa_route fallback parameter from static host 404.html
    const spaRoute = urlParams.get('spa_route');
    if (spaRoute) {
      try {
        const decodedSpa = decodeURIComponent(spaRoute);
        const spaUrl = new URL(decodedSpa, window.location.origin);
        if (!resetToken) {
          resetToken = spaUrl.searchParams.get('reset-password') || spaUrl.searchParams.get('resetToken') || spaUrl.searchParams.get('reset_token') || spaUrl.searchParams.get('reset');
        }
        if (!emailParam) {
          emailParam = spaUrl.searchParams.get('email') || '';
        }
      } catch (e) {
        // ignore
      }
    }

    // Handle hash-based reset tokens e.g. #reset-password=...
    if (!resetToken && window.location.hash) {
      const hashClean = window.location.hash.replace(/^#\/?/, '');
      const hashParams = new URLSearchParams(hashClean.includes('?') ? hashClean.split('?')[1] : hashClean);
      resetToken = hashParams.get('reset-password') || hashParams.get('resetToken') || hashParams.get('reset_token') || hashParams.get('reset');
      if (!emailParam) emailParam = hashParams.get('email') || '';
    }

    if (resetToken) {
      setResetPasswordState({
        isOpen: true,
        token: resetToken,
        email: emailParam,
      });

      // Clean up url parameters without full page reload
      const newUrl = new URL(window.location.href);
      newUrl.searchParams.delete('reset-password');
      newUrl.searchParams.delete('resetToken');
      newUrl.searchParams.delete('reset_token');
      newUrl.searchParams.delete('reset');
      newUrl.searchParams.delete('email');
      newUrl.searchParams.delete('spa_route');
      const cleanPath = newUrl.pathname + (newUrl.searchParams.toString() ? `?${newUrl.searchParams.toString()}` : '') + newUrl.hash;
      window.history.replaceState(null, '', cleanPath || '/');
    }
  }, []);

  // Disable browser automatic scroll restoration to ensure reliable top-scroll and init analytics tracker
  useEffect(() => {
    if ('scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    initAnalyticsNavigationTracker();
  }, []);

  // Handle URL deep-linking (supporting clean /category/subcategory/title paths as well as legacy hash URLs)
  useEffect(() => {
    const handleRouteChange = () => {
      // Auto-migrate legacy /#ugodnosti or /ugodnosti to /#akcije or /akcije
      if (window.location.hash.toLowerCase() === '#ugodnosti') {
        window.history.replaceState(null, '', '#akcije');
      } else if (window.location.pathname.toLowerCase() === '/ugodnosti') {
        window.history.replaceState(null, '', '/akcije');
      } else if (window.location.pathname.toLowerCase() === '/directory') {
        window.history.replaceState(null, '', `/imenik${window.location.search}${window.location.hash}`);
      }

      const parsed = parseUrlPath(window.location.pathname, window.location.hash, window.location.search);

      if (parsed.isPostDetail && parsed.target) {
        setSelectedAuthorProfile(null);
        setSelectedTag('');
        setSelectedPostTarget(parsed.target);
        setCurrentView('post-detail');
        scrollToPageTop();
        scrollToSidebarsTop();
        return;
      }

      if (parsed.author) {
        setSelectedPostTarget(null);
        setSelectedTag('');
        setSelectedAuthorProfile(parsed.author);
        setCurrentView('profile');
        scrollToPageTop();
        scrollToSidebarsTop();
        return;
      }

      if (parsed.view === 'tag') {
        setSelectedPostTarget(null);
        setSelectedAuthorProfile(null);
        setSelectedWeatherCitySlug(undefined);
        setPostDetailMeta({});
        setPostDetailTitle('');
        setSelectedTag(parsed.tag ? parsed.tag.replace(/^#+/, '').trim() : '');
        setCurrentView('tag');
        scrollToPageTop();
        scrollToSidebarsTop();
        return;
      }

      if (parsed.view === 'weather') {
        setSelectedPostTarget(null);
        setSelectedAuthorProfile(null);
        setSelectedTag('');
        setSelectedNewsSourceSlug(undefined);
        setPostDetailMeta({});
        setPostDetailTitle('');
        setSelectedWeatherCitySlug(parsed.weatherCitySlug || undefined);
        setCurrentView('weather');
        scrollToPageTop();
        scrollToSidebarsTop();
        return;
      }

      if (parsed.view === 'news') {
        setSelectedPostTarget(null);
        setSelectedAuthorProfile(null);
        setSelectedTag('');
        setSelectedWeatherCitySlug(undefined);
        setPostDetailMeta({});
        setPostDetailTitle('');
        setSelectedNewsSourceSlug(parsed.newsSourceSlug || undefined);
        setCurrentView('news');
        scrollToPageTop();
        scrollToSidebarsTop();
        return;
      }

      setSelectedPostTarget(null);
      setSelectedAuthorProfile(null);
      setSelectedTag('');
      setSelectedWeatherCitySlug(undefined);
      setSelectedNewsSourceSlug(undefined);
      setPostDetailMeta({});
      setPostDetailTitle('');
      setCurrentView(parsed.view);
      scrollToPageTop();
      scrollToSidebarsTop();
    };

    // Check initial URL immediately on mount
    handleRouteChange();

    window.addEventListener('popstate', handleRouteChange);
    window.addEventListener('hashchange', handleRouteChange);
    return () => {
      window.removeEventListener('popstate', handleRouteChange);
      window.removeEventListener('hashchange', handleRouteChange);
    };
  }, []);

  // Dynamic SEO & Title updates for views using custom admin settings or defaults
  useEffect(() => {
    if (currentView === 'profile') {
      const name = selectedAuthorProfile?.name || currentUser?.name || 'Uporabnik';
      const isPublicAuthor = Boolean(selectedAuthorProfile);
      const authorUrl = isPublicAuthor
        ? `${window.location.origin}/avtor/${slugify(name)}`
        : `${window.location.origin}/profil`;
      updatePageSeo({
        title: `Profil uporabnika: ${name} | Portalko`,
        description: `Oglejte si profil, objave, male oglase, dogodke in aktivnosti uporabnika ${name} na slovenskem portalu Portalko.`,
        url: authorUrl,
        canonicalUrl: authorUrl,
        type: 'profile',
        robots: isPublicAuthor ? 'index, follow' : 'noindex, nofollow',
      });
      return;
    }

    if (currentView === 'post-detail') {
      // PostDetailPage manages its own rich SEO metadata (title, excerpt, JSON-LD, image)
      return;
    }

    if (currentView === 'tag') {
      const cleanTag = (selectedTag || '').replace(/^#+/, '').trim();
      const tagPath = cleanTag ? buildTagUrl(cleanTag) : '/oznaka';
      const tagUrl = `${window.location.origin}${tagPath}`;
      const resolvedTagSeo = resolveTagSeoConfig(cleanTag, seoMap, tagSeoMap);
      const effectiveCanonical = resolvedTagSeo.canonicalUrl || tagUrl;
      updatePageSeo({
        title: resolvedTagSeo.metaTitle,
        description: resolvedTagSeo.metaDescription,
        keywords: resolvedTagSeo.metaKeywords,
        image: resolvedTagSeo.ogImage || '/favicon.png',
        url: tagUrl,
        canonicalUrl: effectiveCanonical,
        type: 'website',
        robots: 'index, follow',
        jsonLd: {
          '@context': 'https://schema.org',
          '@type': 'CollectionPage',
          url: effectiveCanonical,
          name: resolvedTagSeo.metaTitle,
          description: resolvedTagSeo.metaDescription,
          inLanguage: 'sl-SI',
        },
      });
      return;
    }

    if (currentView === 'admin') {
      updatePageSeo({
        title: 'Nadzorna plošča – Administracija portala | Portalko',
        description: 'Administrativno upravljanje vsebin, uporabnikov in nastavitev portala Portalko.',
        url: `${window.location.origin}/admin`,
        canonicalUrl: `${window.location.origin}/admin`,
        type: 'website',
        robots: 'noindex, nofollow',
      });
      return;
    }

    if (currentView === 'directory') {
      // DirectoryFeed & DirectoryDetailPage manage Imenik feed, filter, and entry SEO + JSON-LD
      return;
    }

    if (currentView === 'weather') {
      // WeatherPage manages /vreme and /vreme/:city SEO, GEO, AEO & JSON-LD
      return;
    }

    if (currentView === 'news') {
      // NewsFeed manages /novice and /novice/:source SEO & JSON-LD
      return;
    }

    const staticPathnameMap: Record<string, string> = {
      '/o-nas': 'about',
      '/pogoji-uporabe': 'terms',
      '/zasebnost': 'privacy',
      '/kontakt': 'contact',
      '/pravila-objavljanja': 'rules',
    };
    const normalizedPath =
      typeof window !== 'undefined'
        ? (window.location.pathname === '/' ? '/' : window.location.pathname.replace(/\/+$/, '').toLowerCase())
        : '/';
    const effectiveSeoKey =
      currentView === 'main' && staticPathnameMap[normalizedPath]
        ? staticPathnameMap[normalizedPath]
        : currentView;

    // Lookup dynamic admin configuration or fallback to defaults
    const pageConfig = seoMap[effectiveSeoKey] || DEFAULT_PAGE_SEO[effectiveSeoKey];
    if (pageConfig) {
      const pageUrl = `${window.location.origin}${pageConfig.path === '/' ? '/' : pageConfig.path}`;
      const effectiveCanonical = pageConfig.canonicalUrl || pageUrl;
      updatePageSeo({
        title: pageConfig.metaTitle,
        description: pageConfig.metaDescription,
        keywords: pageConfig.metaKeywords,
        url: pageUrl,
        canonicalUrl: effectiveCanonical,
        image: pageConfig.ogImage || '/favicon.png',
        type: 'website',
        modifiedTime: portalFreshness.iso,
        robots: currentView === 'saved' ? 'noindex, nofollow' : 'index, follow',
        jsonLd:
          currentView === 'saved'
            ? undefined
            : {
                '@context': 'https://schema.org',
                '@type': effectiveSeoKey === 'main' ? 'WebSite' : 'CollectionPage',
                url: effectiveCanonical,
                name: pageConfig.metaTitle,
                description: pageConfig.metaDescription,
                dateModified: portalFreshness.iso,
                inLanguage: 'sl-SI',
              },
      });
    }
  }, [currentView, selectedAuthorProfile, selectedTag, currentUser, seoMap, tagSeoMap]);

  // Global click handler for internal links across the portal
  useEffect(() => {
    const handleDocumentClick = (e: MouseEvent) => {
      // If click was already handled or prevented by an inner component, do nothing
      if (e.defaultPrevented) return;

      const target = e.target as HTMLElement | null;
      if (!target) return;

      const anchor = target.closest('a');
      if (anchor) {
        // Skip intercept if user held modifier key (Ctrl, Cmd, Shift, Alt, middle-click)
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button === 1) {
          return;
        }

        const href = anchor.getAttribute('href') || '';
        const anchorTarget = (anchor.getAttribute('target') || '').toLowerCase();
        
        // Skip external, new-tab, download, or special protocol links
        if (
          anchorTarget === '_blank' ||
          anchor.hasAttribute('download') ||
          href.startsWith('mailto:') ||
          href.startsWith('tel:') ||
          href.startsWith('javascript:')
        ) {
          return;
        }
        if ((href.startsWith('http://') || href.startsWith('https://')) && !href.startsWith(window.location.origin)) {
          return;
        }

        // Check if this is an internal app route
        let path = href;
        if (href.startsWith('http')) {
          try {
            const urlObj = new URL(href);
            path = urlObj.pathname + urlObj.hash;
          } catch {
            return;
          }
        }

        const pathPart = (path.split('#')[0] || '/').split('?')[0] || '/';
        const pathPartLower = pathPart.toLowerCase();
        const hashPart = path.includes('#') ? '#' + path.split('#')[1] : '';

        // Never SPA-intercept API endpoints, XML/RSS/TXT/JSON assets, or feed URLs
        if (
          pathPartLower.startsWith('/api/') ||
          pathPartLower === '/sitemap.xml' ||
          pathPartLower === '/robots.txt' ||
          /\.(xml|rss|json|txt|pdf|webmanifest)$/i.test(pathPartLower) ||
          /(^|\/)(rss|feed)\/?$/i.test(pathPartLower)
        ) {
          return;
        }

        // Parse path and hash
        const parsed = parseUrlPath(pathPart, hashPart);
        if (parsed.isPostDetail && parsed.target) {
          e.preventDefault();
          handleNavigatePost(parsed.target);
          return;
        }

        // Check legacy author hash or clean author path (/avtor/:name)
        const authorMatch = hashPart.match(/^#author-(.+)$/);
        if (authorMatch || parsed.author) {
          e.preventDefault();
          const decodedSlugOrName = authorMatch 
            ? decodeURIComponent(authorMatch[1]).replace(/_/g, ' ').trim() 
            : (parsed.author ? parsed.author.name.trim() : '');

          const explicitDataName = anchor.getAttribute('data-author-name') || target.getAttribute('data-author-name') || '';
          const dataId = anchor.getAttribute('data-author-id') || target.getAttribute('data-author-id') || undefined;
          const imgElem = target instanceof HTMLImageElement ? target : anchor.querySelector('img');
          const dataAvatar = anchor.getAttribute('data-author-avatar') || target.getAttribute('data-author-avatar') || imgElem?.getAttribute('src') || undefined;
          const dataRole = anchor.getAttribute('data-author-role') || target.getAttribute('data-author-role') || undefined;

          // Lookup canonical author from known users in auth context
          const currentUsers = usersRef.current || [];
          const matchedUser = currentUsers.find(u => 
            (dataId && u.id === dataId) ||
            (explicitDataName && (u.name.trim().toLowerCase() === explicitDataName.trim().toLowerCase() || slugify(u.name) === slugify(explicitDataName))) ||
            (decodedSlugOrName && (u.id === decodedSlugOrName || slugify(u.name) === slugify(decodedSlugOrName) || u.name.trim().toLowerCase() === decodedSlugOrName.toLowerCase()))
          );

          let finalAuthorName = '';
          if (matchedUser) {
            finalAuthorName = matchedUser.name;
          } else if (explicitDataName && explicitDataName.trim().toLowerCase() !== 'profil' && explicitDataName.trim().toLowerCase() !== 'profile' && explicitDataName.trim().toLowerCase() !== 'ogled profila') {
            finalAuthorName = explicitDataName.trim();
          } else if (decodedSlugOrName && decodedSlugOrName.toLowerCase() !== 'profil' && decodedSlugOrName.toLowerCase() !== 'profile') {
            finalAuthorName = decodedSlugOrName;
          } else {
            const rawText = anchor.textContent?.trim() || '';
            if (rawText && rawText.toLowerCase() !== 'profil' && rawText.toLowerCase() !== 'profile' && rawText.toLowerCase() !== 'ogled profila' && rawText.toLowerCase() !== 'ogled') {
              finalAuthorName = rawText;
            } else if (explicitDataName && explicitDataName.trim().toLowerCase() !== 'profil' && explicitDataName.trim().toLowerCase() !== 'profile') {
              finalAuthorName = explicitDataName.trim();
            } else if (decodedSlugOrName && decodedSlugOrName.toLowerCase() !== 'profil' && decodedSlugOrName.toLowerCase() !== 'profile') {
              finalAuthorName = decodedSlugOrName;
            }
          }

          if (!finalAuthorName || finalAuthorName.toLowerCase() === 'profil' || finalAuthorName.toLowerCase() === 'profile') {
            // Never navigate to /avtor/profil; cleanly open user's profile view
            handleViewChange('profile');
            return;
          }

          // Capture originating post target if clicked within a post card
          let fromPostTarget: PostDetailTarget | undefined;
          const postCardElem = target.closest('article, [data-post-id]');
          const postId = anchor.getAttribute('data-post-id') || target.getAttribute('data-post-id') || postCardElem?.getAttribute('data-post-id');
          const postType = (anchor.getAttribute('data-post-type') || target.getAttribute('data-post-type') || postCardElem?.getAttribute('data-post-type')) as PostDetailType | null;
          if (postId && postType) {
            fromPostTarget = {
              type: postType,
              id: postId,
              initialData: {
                title: anchor.getAttribute('data-post-title') || postCardElem?.getAttribute('data-post-title') || undefined,
                image: anchor.getAttribute('data-post-image') || postCardElem?.getAttribute('data-post-image') || undefined,
                category: anchor.getAttribute('data-post-category') || postCardElem?.getAttribute('data-post-category') || undefined,
                price: anchor.getAttribute('data-post-price') || postCardElem?.getAttribute('data-post-price') || undefined,
                location: anchor.getAttribute('data-post-location') || postCardElem?.getAttribute('data-post-location') || undefined,
              }
            };
          }

          handleAuthorClick({ 
            name: finalAuthorName,
            id: matchedUser?.id || dataId || undefined,
            avatar: matchedUser?.avatar || dataAvatar,
            role: matchedUser?.role || dataRole,
            fromPostTarget,
          });
          return;
        }
        if (parsed.view === 'tag' && parsed.tag) {
          e.preventDefault();
          handleTagClick(parsed.tag);
          return;
        }
        if (parsed.view === 'directory' && parsed.directorySlug) {
          e.preventDefault();
          navigateApp(`/imenik/${encodeURIComponent(parsed.directorySlug)}`);
          return;
        }
        if (pathPart !== window.location.pathname || (hashPart && hashPart !== window.location.hash)) {
          if (parsed.view) {
            e.preventDefault();
            handleViewChange(parsed.view);
            return;
          }
        }
      }

      // Check if user clicked on any post element or post card
      const postCard = target.closest('article, [data-post-card]');
      if (postCard) {
        const isActionBtn = target.closest('button, input, textarea, select, .no-scroll-trigger');
        if (!isActionBtn) {
          scrollToSidebarsTop();
        }
      }
    };

    document.addEventListener('click', handleDocumentClick, false);
    return () => document.removeEventListener('click', handleDocumentClick, false);
  }, [currentView, previousView]);

  // Ensure scroll is at top whenever single post page is active or target changes
  useEffect(() => {
    if (currentView === 'post-detail' && selectedPostTarget) {
      scrollToPageTop();
      scrollToSidebarsTop();
    }
  }, [currentView, selectedPostTarget]);

  const handleNavigatePost = (target: PostDetailTarget) => {
    if (currentView !== 'post-detail') {
      setPreviousView(currentView);
    }
    setPostDetailTitle('');
    setPostDetailMeta({});
    setSelectedPostTarget(target);
    setCurrentView('post-detail');

    const cleanPath = buildPostUrl({
      type: target.type,
      id: target.id,
      title: target.initialData?.title,
      category: target.initialData?.category,
      categoryName: target.initialData?.categoryName,
      subcategory: target.initialData?.subcategory,
      subcategoryName: target.initialData?.subcategoryName,
    });
    if (window.location.pathname !== cleanPath || window.location.hash) {
      window.history.pushState({ type: target.type, id: target.id }, '', cleanPath);
    }
    scrollToPageTop();
    scrollToSidebarsTop();
  };

  const handleAuthorClick = (author: AuthorProfileTarget) => {
    if (!author || !author.name || author.name.trim().toLowerCase() === 'profil' || author.name.trim().toLowerCase() === 'profile') {
      handleViewChange('profile');
      return;
    }
    setSelectedAuthorProfile(author);
    if (currentView !== 'profile') {
      setPreviousView(currentView);
    }
    setCurrentView('profile');
    const authorSlug = slugify(author.name) || author.id || 'uporabnik';
    const cleanUrl = `/avtor/${authorSlug}`;
    if (window.location.pathname !== cleanUrl || window.location.hash) {
      window.history.pushState({ author: author.name }, '', cleanUrl);
    }
    scrollToPageTop();
    scrollToSidebarsTop();
  };

  const handleTagClick = (tag: string) => {
    const cleanTag = (tag || '').replace(/^#+/, '').trim();
    if (!cleanTag) return;
    if (currentView !== 'tag' && currentView !== 'post-detail') {
      setPreviousView(currentView);
    }
    setSelectedPostTarget(null);
    setSelectedAuthorProfile(null);
    setPostDetailTitle('');
    setPostDetailMeta({});
    setSelectedTag(cleanTag);
    setCurrentView('tag');

    const tagPath = buildTagUrl(cleanTag);
    if (window.location.pathname !== tagPath || window.location.hash) {
      window.history.pushState({ tag: cleanTag }, '', tagPath);
    }
    scrollToPageTop();
    scrollToSidebarsTop();
  };

  const handleBackFromPost = () => {
    if (previousView === 'tag' && selectedTag) {
      setSelectedPostTarget(null);
      setPostDetailTitle('');
      setPostDetailMeta({});
      const tagPath = buildTagUrl(selectedTag);
      if (window.location.pathname !== tagPath || window.location.hash) {
        window.history.pushState({ tag: selectedTag }, '', tagPath);
      }
      setCurrentView('tag');
      scrollToPageTop();
      scrollToSidebarsTop();
      return;
    }

    const isDeal = selectedPostTarget?.type === 'deal' || 
                   selectedPostTarget?.initialData?.type === 'deal' ||
                   selectedPostTarget?.initialData?.category === 'deal' ||
                   selectedPostTarget?.initialData?.category === 'ugodnosti' ||
                   selectedPostTarget?.initialData?.category === 'akcije' ||
                   selectedPostTarget?.id === 'ldy5f0a2hzqtibpfau6g';
    const targetView = isDeal ? 'deals' :
                       selectedPostTarget?.type === 'event' ? 'events' :
                       selectedPostTarget?.type === 'ad' ? 'ads' :
                       (selectedPostTarget?.type === 'blog' || selectedPostTarget?.type === 'post') ? 'blog' : previousView || 'main';
    setSelectedPostTarget(null);
    setPostDetailTitle('');
    setPostDetailMeta({});
    const cleanUrl = targetView === 'main' ? '/' : `/${SECTION_TO_SLUG[targetView] || targetView}`;
    if (window.location.pathname !== cleanUrl || window.location.hash) {
      window.history.pushState(null, '', cleanUrl);
    }
    handleViewChange(targetView);
    scrollToPageTop();
    scrollToSidebarsTop();
  };

  const handleBreadcrumbsBack = () => {
    if (currentView === 'post-detail') {
      handleBackFromPost();
    } else if (currentView === 'profile') {
      if (selectedAuthorProfile?.fromPostTarget) {
        const returnTarget = selectedAuthorProfile.fromPostTarget;
        setSelectedAuthorProfile(null);
        handleNavigatePost(returnTarget);
      } else {
        setSelectedAuthorProfile(null);
        handleViewChange(previousView && previousView !== 'profile' ? previousView : 'main');
      }
    } else {
      handleViewChange(previousView && previousView !== currentView ? previousView : 'main');
    }
  };

  const handleViewChange = (view: ViewMode) => {
    if (view !== 'profile') {
      setSelectedAuthorProfile(null);
    }
    if (view !== 'tag') {
      setSelectedTag('');
    }
    if (view !== 'weather') {
      setSelectedWeatherCitySlug(undefined);
    }
    if (view !== 'post-detail') {
      setPostDetailTitle('');
      setPostDetailMeta({});
    }
    if (view === 'profile') {
      setSelectedPostTarget(null);
      const cleanUrl = '/profil';
      if (window.location.pathname !== cleanUrl || window.location.hash) {
        window.history.pushState(null, '', cleanUrl);
      }
    } else if (view === 'tag') {
      setSelectedPostTarget(null);
      const cleanUrl = selectedTag ? buildTagUrl(selectedTag) : '/oznaka';
      if (window.location.pathname !== cleanUrl || window.location.hash) {
        window.history.pushState(null, '', cleanUrl);
      }
    } else if (view === 'weather') {
      setSelectedPostTarget(null);
      setSelectedWeatherCitySlug(undefined);
      setSelectedNewsSourceSlug(undefined);
      const cleanUrl = buildWeatherUrl();
      if (window.location.pathname !== cleanUrl || window.location.search || window.location.hash) {
        window.history.pushState(null, '', cleanUrl);
      }
    } else if (view === 'news') {
      setSelectedPostTarget(null);
      setSelectedWeatherCitySlug(undefined);
      setSelectedNewsSourceSlug(undefined);
      const cleanUrl = buildNewsUrl();
      if (window.location.pathname !== cleanUrl || window.location.search || window.location.hash) {
        window.history.pushState(null, '', cleanUrl);
      }
    } else if (view !== 'post-detail') {
      setSelectedPostTarget(null);
      const cleanUrl = view === 'main' ? '/' : `/${SECTION_TO_SLUG[view] || view}`;
      if (window.location.pathname !== cleanUrl || window.location.search || window.location.hash) {
        window.history.pushState(null, '', cleanUrl);
        if (view === 'directory') {
          window.dispatchEvent(new PopStateEvent('popstate'));
        }
      }
    }
    if (currentView !== view && currentView !== 'post-detail') {
      setPreviousView(currentView);
    }
    setCurrentView(view);
    scrollToPageTop();
    scrollToSidebarsTop();
  };

  const handleHomeClick = () => {
    setSearchQuery('');
    setSelectedTag('');
    setSelectedWeatherCitySlug(undefined);
    setSelectedNewsSourceSlug(undefined);
    setSelectedAuthorProfile(null);
    setSelectedPostTarget(null);
    setPostDetailTitle('');
    setPostDetailMeta({});
    if (window.location.pathname !== '/' || window.location.hash) {
      window.history.pushState(null, '', '/');
    }
    handleViewChange('main');
  };

  // Active navigation view for left sidebar and bottom nav highlighting
  const activeNavView: ViewMode = currentView === 'post-detail' && selectedPostTarget
    ? (selectedPostTarget.type === 'deal' ? 'deals' :
       selectedPostTarget.type === 'event' ? 'events' :
       selectedPostTarget.type === 'ad' ? 'ads' :
       selectedPostTarget.type === 'news' ? 'news' :
       (selectedPostTarget.type === 'blog' || selectedPostTarget.type === 'post') ? 'blog' : previousView || 'main')
    : currentView;

  // Handle search changes with automatic execution from single post pages or Imenik category switch
  const handleSearchChange = (newQuery: string) => {
    setSearchQuery(newQuery);
    const { category, text } = parseSearchQuery(newQuery);

    if (category === 'directory' && currentView !== 'directory') {
      setSelectedPostTarget(null);
      setSelectedAuthorProfile(null);
      if (window.location.pathname !== '/imenik' || window.location.hash) {
        window.history.pushState(null, '', '/imenik');
      }
      setCurrentView('directory');
      scrollToPageTop();
      scrollToSidebarsTop();
      return;
    }

    // If on a single post page and a search query or category is selected
    if (currentView === 'post-detail') {
      const currentPostCategory: SearchCategory = 
        selectedPostTarget?.type === 'deal' ? 'deals' :
        selectedPostTarget?.type === 'event' ? 'events' :
        selectedPostTarget?.type === 'ad' ? 'ads' :
        (selectedPostTarget?.type === 'blog' || selectedPostTarget?.type === 'post') ? 'blog' : 'all';

      // Execute search immediately if text is entered or category is switched
      if (text.trim().length > 0 || (category !== 'all' && category !== currentPostCategory)) {
        const targetCategoryView: ViewMode = category !== 'all'
          ? (category as ViewMode)
          : (activeNavView !== 'post-detail' ? activeNavView : 'main');

        setSelectedPostTarget(null);
        window.location.hash = '';
        setCurrentView(targetCategoryView);
        scrollToPageTop();
        scrollToSidebarsTop();
      }
    }
  };

  // Handle explicit search submission (e.g. Enter key or Search button click)
  const handleSearchSubmit = (submittedQuery: string) => {
    setSearchQuery(submittedQuery);
    const { category } = parseSearchQuery(submittedQuery);

    if (category === 'directory') {
      setSelectedPostTarget(null);
      setSelectedAuthorProfile(null);
      if (window.location.pathname !== '/imenik' || window.location.hash) {
        window.history.pushState(null, '', '/imenik');
      }
      setCurrentView('directory');
      scrollToPageTop();
      scrollToSidebarsTop();
      return;
    }

    if (currentView === 'post-detail') {
      const targetCategoryView: ViewMode = category !== 'all'
        ? (category as ViewMode)
        : (activeNavView !== 'post-detail' ? activeNavView : 'main');

      setSelectedPostTarget(null);
      window.location.hash = '';
      setCurrentView(targetCategoryView);
      scrollToPageTop();
      scrollToSidebarsTop();
    }
  };

  return (
    <div className="pb-20 lg:pb-0 min-h-screen w-full max-w-full overflow-x-clip flex flex-col">
      <a
        href="#main-content-area"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-[120] focus:px-4 focus:py-2.5 focus:rounded-xl focus:bg-primary focus:text-on-primary focus:font-bold focus:shadow-lg"
      >
        Preskoči na glavno vsebino
      </a>
      <Header 
        onProfileClick={() => {
          setSelectedAuthorProfile(null);
          handleViewChange('profile');
        }}
        onSavedClick={() => handleViewChange('saved')}
        onHomeClick={handleHomeClick}
        onAdminClick={() => handleViewChange('admin')}
        onNavigatePost={handleNavigatePost}
        searchQuery={searchQuery}
        onSearchChange={handleSearchChange}
        onSearchSubmit={handleSearchSubmit}
        activeView={activeNavView}
      />

      {verificationBanner && (
        <div role="region" aria-label="Statusno obvestilo" className="max-w-7xl w-full mx-auto px-4 lg:px-margin-desktop pt-3">
          <div className={`p-4 rounded-2xl flex items-center justify-between gap-3 shadow-md border animate-in fade-in duration-200 ${
            verificationBanner.type === 'success'
              ? 'bg-secondary/15 border-secondary/30 text-on-surface'
              : 'bg-error/15 border-error/30 text-error'
          }`}>
            <div className="flex items-center gap-3">
              <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                verificationBanner.type === 'success' ? 'bg-secondary/20 text-secondary' : 'bg-error/20 text-error'
              }`}>
                {verificationBanner.type === 'success' ? <Check className="w-5 h-5" /> : <AlertCircle className="w-5 h-5" />}
              </div>
              <p className="font-body-md text-sm font-medium">
                {verificationBanner.message}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setVerificationBanner(null)}
              className="p-1.5 rounded-lg hover:bg-black/5 dark:hover:bg-white/5 text-on-surface-variant transition-colors"
              aria-label="Zapri obvestilo"
              title="Zapri"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>
      )}
      
      {currentView !== 'admin' && (
        <div className="max-w-[1340px] w-full mx-auto px-3 sm:px-4 lg:px-5 pt-3 empty:hidden">
          <PromotionBannerZone position="top_leaderboard" />
        </div>
      )}

      <div className="flex-1 max-w-[1340px] w-full mx-auto px-0 sm:px-3 lg:px-5" id="main-content-container">
        <div 
          className={`grid grid-cols-1 ${
            currentView === 'admin' 
              ? 'lg:grid-cols-[208px_minmax(0,1fr)] xl:grid-cols-[224px_minmax(0,1fr)] lg:gap-6' 
              : 'lg:grid-cols-[208px_minmax(0,1fr)_316px] xl:grid-cols-[224px_minmax(0,1fr)_336px] lg:gap-5 xl:gap-6'
          } items-start`}
        >
          <LeftSidebar currentView={activeNavView} onViewChange={handleViewChange} />

          {/* Main central content with unified Breadcrumbs */}
          <main 
            id="main-content-area"
            aria-label="Glavna vsebina"
            tabIndex={-1}
            className={`flex flex-col min-w-0 w-full focus:outline-none ${
              currentView === 'admin'
                ? 'gap-4 py-4 px-3 sm:px-0'
                : 'lg:border-x lg:border-outline-variant/80 min-h-[calc(100vh-4rem)] bg-white'
            }`}
          >
            <div className={currentView === 'admin' ? '' : 'px-3 sm:px-4 pt-3 empty:hidden'}>
              <Breadcrumbs 
                currentView={currentView}
                previousView={previousView}
                selectedPostTarget={selectedPostTarget}
                postTitle={postDetailTitle}
                categoryName={postDetailMeta.categoryName}
                subcategoryName={postDetailMeta.subcategoryName}
                postUrl={postDetailMeta.cleanUrl}
                selectedAuthorProfile={selectedAuthorProfile}
                selectedTag={selectedTag}
                selectedNewsSourceSlug={selectedNewsSourceSlug}
                searchQuery={searchQuery}
                onViewChange={handleViewChange}
                onHomeClick={handleHomeClick}
                onBack={handleBreadcrumbsBack}
                onClearSearch={() => handleSearchChange('')}
              />
            </div>

            {/* Promocijska pasica v glavnem vsebniku */}
            {currentView !== 'admin' && (
              <div className="px-3 sm:px-4 empty:hidden">
                <PromotionBannerZone position="main_container" />
              </div>
            )}

            {/* Plavajoča (sticky) vrstica kategorij na vseh feedih in posameznih objavah */}
            {['main', 'news', 'weather', 'ads', 'deals', 'events', 'blog', 'directory', 'tag', 'saved', 'post-detail'].includes(currentView) && (
              <CategoryTabsBar
                activeView={activeNavView}
                onViewChange={handleViewChange}
                heading={
                  currentView === 'main' ? (
                    <header className="px-3 sm:px-4 pt-2.5 pb-1.5 border-b border-outline-variant/40 flex flex-wrap items-baseline justify-start gap-x-2.5 gap-y-0.5 text-left">
                      <h1 className="text-[20px] sm:text-[22px] font-bold text-on-surface tracking-tight leading-tight">
                        {searchQuery
                          ? `Rezultati iskanja: "${searchQuery}"`
                          : (seoMap?.main?.h1 || DEFAULT_PAGE_SEO.main?.h1 || 'Portalko')}
                      </h1>
                      <span className="hidden sm:inline text-outline-variant select-none" aria-hidden="true">·</span>
                      <h2 className="text-[13px] font-normal text-on-surface-variant leading-tight">
                        {searchQuery
                          ? 'Iskanje po vseh vsebinah portala: novice, mali oglasi, dogodki in ugodnosti'
                          : (seoMap?.main?.h2 || DEFAULT_PAGE_SEO.main?.h2 || 'Novice, mali oglasi, dogodki, akcije in blog na enem mestu')}
                      </h2>
                    </header>
                  ) : undefined
                }
              />
            )}

            {/* Plavajoča (sticky) vrstica kategorij za posamezne objave v Mali oglasi, Akcije, Dogodki in Blog */}
            {currentView === 'post-detail' && selectedPostTarget?.type === 'ad' && (
              <Suspense fallback={null}>
                <SingleAdCategoriesStickyBar
                  activeCategoryName={postDetailMeta.categoryName}
                  onSelectCategory={(catId) => {
                    setSelectedAdCategory(catId);
                    handleViewChange('ads');
                  }}
                />
              </Suspense>
            )}
            {currentView === 'post-detail' && selectedPostTarget?.type === 'deal' && (
              <Suspense fallback={null}>
                <SingleSectionCategoriesStickyBar
                  section="deals"
                  allLabel="Vse ugodnosti"
                  activeCategoryName={postDetailMeta.categoryName}
                  onSelectCategory={(catId) => {
                    setSelectedDealCategory(catId);
                    handleViewChange('deals');
                  }}
                />
              </Suspense>
            )}
            {currentView === 'post-detail' && selectedPostTarget?.type === 'event' && (
              <Suspense fallback={null}>
                <SingleSectionCategoriesStickyBar
                  section="events"
                  allLabel="Vsi dogodki"
                  activeCategoryName={postDetailMeta.categoryName}
                  onSelectCategory={(catId) => {
                    setSelectedEventCategory(catId);
                    setSelectedEventSubcategory('all');
                    handleViewChange('events');
                  }}
                />
              </Suspense>
            )}
            {currentView === 'post-detail' && (selectedPostTarget?.type === 'blog' || selectedPostTarget?.type === 'post') && (
              <Suspense fallback={null}>
                <SingleSectionCategoriesStickyBar
                  section="blog"
                  allLabel="Vsi članki"
                  activeCategoryName={postDetailMeta.categoryName}
                  onSelectCategory={(catId) => {
                    setSelectedBlogCategory(catId);
                    handleViewChange('blog');
                  }}
                />
              </Suspense>
            )}

            {currentView === 'main' && (
              <MainFeed 
                searchQuery={searchQuery} 
                onViewChange={handleViewChange} 
                onNavigatePost={handleNavigatePost}
                onTagClick={handleTagClick}
                onAuthorClick={handleAuthorClick}
              />
            )}
            <Suspense
              fallback={
                currentView !== 'main' ? (
                  <div className="bg-surface-container-lowest rounded-2xl p-6 shadow-xs border border-surface-container/50 animate-pulse space-y-4" aria-busy="true">
                    <div className="h-6 w-2/5 rounded-lg bg-surface-container" />
                    <div className="h-4 w-4/5 rounded bg-surface-container-low" />
                    <div className="h-40 w-full rounded-xl bg-surface-container-low" />
                  </div>
                ) : null
              }
            >
            {currentView === 'post-detail' && selectedPostTarget && (
              <PostDetailPage 
                key={`${selectedPostTarget.type}-${selectedPostTarget.id}`}
                target={selectedPostTarget}
                onBack={handleBackFromPost}
                onNavigatePost={handleNavigatePost}
                onViewChange={handleViewChange}
                onTagClick={handleTagClick}
                searchQuery={searchQuery}
                onSearchChange={handleSearchChange}
                onAuthorClick={handleAuthorClick}
                onTitleLoaded={(title, meta) => {
                  setPostDetailTitle(title);
                  if (meta) {
                    setPostDetailMeta(meta);
                  }
                }}
              />
            )}
            {currentView === 'news' && (
              <NewsFeed
                onViewChange={handleViewChange}
                searchQuery={searchQuery}
                sourceSlug={selectedNewsSourceSlug}
                onSelectSource={(slug) => navigateApp(buildNewsUrl(slug))}
                onNavigatePost={handleNavigatePost}
                onTagClick={handleTagClick}
              />
            )}
            {currentView === 'blog' && (
              <BlogFeed 
                onViewChange={handleViewChange} 
                searchQuery={searchQuery} 
                onNavigatePost={handleNavigatePost} 
                onTagClick={handleTagClick}
                selectedCategory={selectedBlogCategory}
                onSelectCategory={setSelectedBlogCategory}
              />
            )}
            {currentView === 'ads' && (
              <MaliOglasiFeed 
                onViewChange={handleViewChange} 
                searchQuery={searchQuery} 
                onNavigatePost={handleNavigatePost} 
                onTagClick={handleTagClick}
                selectedCategory={selectedAdCategory}
                onSelectCategory={setSelectedAdCategory}
              />
            )}
            {currentView === 'events' && (
              <DogodkiFeed 
                onViewChange={handleViewChange} 
                searchQuery={searchQuery} 
                onNavigatePost={handleNavigatePost} 
                onTagClick={handleTagClick}
                onAuthorClick={handleAuthorClick}
              />
            )}
            {currentView === 'deals' && (
              <DealsFeed 
                onViewChange={handleViewChange} 
                searchQuery={searchQuery} 
                onNavigatePost={handleNavigatePost} 
                onTagClick={handleTagClick}
                selectedCategory={selectedDealCategory}
                onSelectCategory={setSelectedDealCategory}
              />
            )}
            {currentView === 'tag' && (
              <TagFeed
                tag={selectedTag}
                onTagClick={handleTagClick}
                onViewChange={handleViewChange}
                onNavigatePost={handleNavigatePost}
                onAuthorClick={handleAuthorClick}
                searchQuery={searchQuery}
              />
            )}
            {currentView === 'directory' && (
              <DirectoryFeed
                searchQuery={searchQuery}
                onOpenAdminDirectory={() => handleViewChange('admin')}
                onTagClick={handleTagClick}
                onNavigatePost={handleNavigatePost}
              />
            )}
            {currentView === 'weather' && (
              <WeatherPage
                citySlug={selectedWeatherCitySlug}
                onSelectCity={(slug) => navigateApp(buildWeatherUrl(slug))}
                onBackToOverview={() => navigateApp(buildWeatherUrl())}
              />
            )}
            {currentView === 'rss-feeds' && <RssFeedsPage />}
            {currentView === 'profile' && (
              <UserProfile 
                onViewChange={handleViewChange}
                targetAuthor={selectedAuthorProfile}
                onClearTargetAuthor={() => {
                  setSelectedAuthorProfile(null);
                  if (selectedPostTarget) {
                    handleNavigatePost(selectedPostTarget);
                  } else {
                    handleViewChange(previousView || 'main');
                  }
                  scrollToPageTop();
                  scrollToSidebarsTop();
                }}
                onNavigatePost={handleNavigatePost}
                onAuthorClick={handleAuthorClick}
              />
            )}
            {currentView === 'admin' && (
              <AdminDashboard 
                onAuthorClick={handleAuthorClick}
                onViewChange={handleViewChange}
                onNavigatePost={handleNavigatePost}
              />
            )}
            {currentView === 'saved' && (
              <SavedView
                searchQuery={searchQuery}
                onNavigatePost={handleNavigatePost}
                onAuthorClick={handleAuthorClick}
              />
            )}
            </Suspense>

            {/* Video oglas in oglasna cona pod vsebino glavnega stolpca */}
            {currentView !== 'admin' && (
              <>
                <div className="px-3 sm:px-4 pt-4 empty:hidden">
                  <PromotionBannerZone position="video_ad" />
                </div>
                <div className="px-3 sm:px-4 py-4 empty:hidden">
                  <PromotionBannerZone position="below_content" />
                </div>
                <PromotionBannerZone
                  position="right_sidebar"
                  viewportVisibility="mobile-only"
                  className="lg:hidden"
                />
                <div className="lg:hidden flex flex-col gap-space-md">
                  <FeaturedPromotedSidebar onNavigatePost={handleNavigatePost} />
                  <SidebarSmallAds />
                </div>
              </>
            )}
          </main>

          {/* Right sidebar column (hidden in admin view) */}
          {currentView !== 'admin' && (
            <Suspense fallback={<aside className="hidden lg:flex w-full lg:w-[336px] xl:w-[340px]" aria-hidden="true" />}>
              {currentView === 'post-detail' && selectedPostTarget ? (
                <>
                  {(selectedPostTarget.type === 'deal' ||
                    selectedPostTarget.initialData?.type === 'deal' ||
                    selectedPostTarget.initialData?.category === 'deal' ||
                    selectedPostTarget.initialData?.category === 'ugodnosti' ||
                    selectedPostTarget.initialData?.category === 'akcije' ||
                    selectedPostTarget.id?.startsWith('deal-') ||
                    selectedPostTarget.id === 'ldy5f0a2hzqtibpfau6g') ? (
                    <RightSidebarDeals onNavigatePost={handleNavigatePost} />
                  ) : (selectedPostTarget.type === 'event' ||
                       selectedPostTarget.initialData?.type === 'event' ||
                       selectedPostTarget.initialData?.category === 'event' ||
                       selectedPostTarget.initialData?.category === 'dogodki' ||
                       selectedPostTarget.id?.startsWith('event-')) ? (
                    <RightSidebarEvents onNavigatePost={handleNavigatePost} />
                  ) : (selectedPostTarget.type === 'ad' ||
                       selectedPostTarget.initialData?.type === 'ad' ||
                       selectedPostTarget.initialData?.category === 'ad' ||
                       selectedPostTarget.initialData?.category === 'oglasi' ||
                       selectedPostTarget.id?.startsWith('ad-')) ? (
                    <RightSidebarAds onNavigatePost={handleNavigatePost} />
                  ) : (selectedPostTarget.type === 'news' ||
                       selectedPostTarget.initialData?.type === 'news' ||
                       selectedPostTarget.initialData?.category === 'news' ||
                       selectedPostTarget.initialData?.category === 'novice' ||
                       selectedPostTarget.id?.startsWith('news-')) ? (
                    <RightSidebarNews onNavigatePost={handleNavigatePost} />
                  ) : (
                    <RightSidebarBlog onNavigatePost={handleNavigatePost} />
                  )}
                </>
              ) : currentView === 'blog' ? (
                <RightSidebarBlog onNavigatePost={handleNavigatePost} />
              ) : currentView === 'ads' ? (
                <RightSidebarAds onNavigatePost={handleNavigatePost} />
              ) : currentView === 'events' ? (
                <RightSidebarEvents onNavigatePost={handleNavigatePost} />
              ) : currentView === 'deals' ? (
                <RightSidebarDeals onNavigatePost={handleNavigatePost} />
              ) : currentView === 'news' ? (
                <RightSidebarNews onNavigatePost={handleNavigatePost} />
              ) : (
                <RightSidebar
                  onNavigatePost={handleNavigatePost}
                  hideWeather={currentView === 'weather'}
                />
              )}
            </Suspense>
          )}
        </div>
      </div>

      <footer aria-label="Noga strani" className="w-full border-t border-outline-variant/80 bg-white mt-0">
        {currentView !== 'admin' && (
          <div className="max-w-[1340px] w-full mx-auto px-3 sm:px-4 lg:px-5 pt-5 pb-1 empty:hidden">
            <PromotionBannerZone position="footer_banner" />
          </div>
        )}
        <div className="max-w-[1340px] w-full mx-auto px-4 lg:px-5 pt-5 pb-20 lg:pb-5 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex flex-col items-center sm:items-start gap-1.5 text-center sm:text-left">
            <div className="text-outline font-label-md text-xs flex flex-wrap items-center justify-center sm:justify-start gap-x-2.5 gap-y-1">
              <a className="hover:text-primary transition-colors" href="/pogoji-uporabe">Pogoji uporabe</a>
              <span aria-hidden="true">•</span>
              <button
                type="button"
                onClick={(e) => {
                  e.preventDefault();
                  openCookieSettingsModal();
                }}
                className="hover:text-primary transition-colors cursor-pointer bg-transparent p-0 border-0 text-inherit font-inherit"
              >
                Piškotki
              </button>
              <span aria-hidden="true">•</span>
              <a
                className="hover:text-primary transition-colors"
                href="/rss-viri"
                onClick={(e) => {
                  if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                    e.preventDefault();
                    handleViewChange('rss-feeds');
                  }
                }}
              >
                RSS viri
              </a>
              <span aria-hidden="true">•</span>
              <a className="hover:text-primary transition-colors" href="/o-nas">O nas</a>
            </div>
            <p className="text-outline font-label-caps text-label-caps flex flex-wrap items-center justify-center sm:justify-start gap-x-2 gap-y-0.5">
              <span>© 2026 Portalko • Vse pravice pridržane</span>
              <span aria-hidden="true">•</span>
              <span>
                Nazadnje posodobljeno:{' '}
                <time dateTime={portalFreshness.iso} itemProp="dateModified" className="font-semibold text-on-surface-variant">
                  {portalFreshness.display}
                </time>
              </span>
            </p>
          </div>
        </div>
      </footer>

      {currentView !== 'admin' && (
        <>
          <PromotionBannerZone position="floating_desktop" />
          <PromotionBannerZone position="floating_mobile" />
        </>
      )}
      <BottomNav currentView={activeNavView} onViewChange={handleViewChange} />
      <BackToTopButton />
      <Suspense fallback={null}>
        <CookieConsentBanner />
        {isRlsModalOpen && (
          <RlsModal isOpen={isRlsModalOpen} onClose={() => setIsRlsModalOpen(false)} />
        )}
        {resetPasswordState.isOpen && (
          <ResetPasswordModal
            isOpen={resetPasswordState.isOpen}
            token={resetPasswordState.token}
            email={resetPasswordState.email}
            onClose={() => setResetPasswordState({ isOpen: false, token: '', email: '' })}
            onSuccess={() => {
              setResetPasswordState({ isOpen: false, token: '', email: '' });
              setVerificationBanner({
                type: 'success',
                message: '🎉 Vaše geslo je bilo uspešno posodobljeno! Zdaj se lahko prijavite z novim geslom.',
              });
            }}
          />
        )}
      </Suspense>
    </div>
  );
}
