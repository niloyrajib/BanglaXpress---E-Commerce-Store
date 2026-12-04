import React, { Suspense, useState, useMemo, useCallback } from 'react';
import { TopBar } from './components/Header/TopBar';
import { MainNavbar } from './components/Header/MainNavbar';
import { CategoryBar } from './components/Header/CategoryBar';
import { HeroBanner } from './components/Hero/HeroBanner';
import { TrustBadges } from './components/TrustBadges';
import { FlashDeals } from './components/FlashDeals';
import { CategoryNavGrid } from './components/CategoryNavGrid';
import { ProductCard } from './components/ProductCard';
import { CompareFloatingBar } from './components/CompareFloatingBar';
import { Footer } from './components/Footer';
import { FloatingHotline } from './components/FloatingHotline';
import type { CmsPublicStorefrontPayload } from './types/cms';
import type { CollectionItem } from './data/mockData';
import { VALID_COUPONS } from './data/storeConfig';
import { Product, CartItem, Order, Coupon, OrderStatus, ThemeConfig, Category } from './types';
import { DEFAULT_THEME_CONFIG, DEFAULT_DYNAMIC_SECTIONS } from './data/defaultThemeConfig';
import { DEFAULT_CMS_PUBLIC_FALLBACK } from './data/defaultCmsFallback';
import { normalizeAndValidateSocialLinks } from './utils/footerSocialLinks';
import {
  applyCollectionOrPageSEOMetaTags,
  applySEOMetaTags,
  upsertRobotsMeta
} from './utils/seoHelper';
import type { SeoPageMetadataRecord } from './types/seoMarketing';
import { ArrowUpDown, Heart, X } from 'lucide-react';
import { TRANSLATIONS } from './utils/translations';
import {
  parseProductPath,
  parseCategoryPath,
  getCategorySlug,
  getProductSlug,
  getProductPath,
  getCategoryPath,
  setConfiguredPrimaryDomain
} from './utils/productUrl';
import { resolveCategoryBySlug, matchesCategory, getCollectionProducts } from './utils/categoryMatcher';
import {
  classifyInitialRoute,
  isPublicProduct,
  KNOWN_CMS_PATHS,
  matchProductForRoute,
  normalizePathname,
  PRIVATE_UTILITY_ROUTES,
  type StorefrontBootstrapPayload
} from './utils/routeClassifier';
import { hydrateVendorPaymentRulesFromServer } from './utils/vendorPayments';
import {
  ORDERS_STORAGE_KEY,
  initializeSeenOrderIds,
  recordNewOrderNotification
} from './utils/orderNotificationManager';
import {
  BX_CART_LAST_ACTIVITY_KEY,
  syncLiveStorefrontCart
} from './utils/abandonedCartManager';
import {
  getTrackingConsentStatus,
  hydratePublicSeoAndPixelConfigFromData,
  injectAeoStructuredData,
  setTrackingConsentStatus,
  trackMetaEcommerceEvent,
  type PublicSeoPixelConfig
} from './utils/metaPixelTracker';
import type { CustomerPortalSnapshot } from './types/customer';
import {
  fetchAdminStoreOrders,
  fetchCustomerPortalSnapshot,
  persistStoreOrder,
  restoreCustomerSession,
  setCustomerInMemoryToken,
  syncAdminOrderStatus,
  syncStoreCoupons,
  toggleCustomerWishlist,
  verifyZiniPayStatus
} from './utils/customerApi';
import {
  adminFetch,
  BX_ADMIN_AUTHENTICATED_EVENT,
  getAdminProfile
} from './utils/adminAuth';
import {
  attemptOncePerSessionReload,
  ErrorBoundary,
  isDynamicChunkLoadError
} from './components/ErrorBoundary';

function lazyWithRetry<T extends React.ComponentType<any>>(
  loader: () => Promise<{ default: T }>
): React.LazyExoticComponent<T> {
  return React.lazy(async () => {
    try {
      return await loader();
    } catch (err) {
      if (isDynamicChunkLoadError(err) && attemptOncePerSessionReload()) {
        return new Promise<{ default: T }>(() => {});
      }
      throw err;
    }
  });
}

const ProductDetailPage = lazyWithRetry(() =>
  import('./components/ProductDetailPage').then((m) => ({ default: m.ProductDetailPage }))
);
const CollectionPage = lazyWithRetry(() =>
  import('./components/CollectionPage').then((m) => ({ default: m.CollectionPage }))
);
const CmsPublicPageView = lazyWithRetry(() =>
  import('./components/CmsPublicPageView').then((m) => ({ default: m.CmsPublicPageView }))
);
const ProductQuickViewModal = lazyWithRetry(() =>
  import('./components/ProductQuickViewModal').then((m) => ({ default: m.ProductQuickViewModal }))
);
const ProductCompareModal = lazyWithRetry(() =>
  import('./components/ProductCompareModal').then((m) => ({ default: m.ProductCompareModal }))
);
const CartDrawer = lazyWithRetry(() =>
  import('./components/CartDrawer').then((m) => ({ default: m.CartDrawer }))
);
const WishlistDrawer = lazyWithRetry(() =>
  import('./components/WishlistDrawer').then((m) => ({ default: m.WishlistDrawer }))
);
const FastCheckoutModal = lazyWithRetry(() =>
  import('./components/FastCheckoutModal').then((m) => ({ default: m.FastCheckoutModal }))
);
const OrderConfirmationModal = lazyWithRetry(() =>
  import('./components/OrderConfirmationModal').then((m) => ({ default: m.OrderConfirmationModal }))
);
const OrderTrackingModal = lazyWithRetry(() =>
  import('./components/OrderTrackingModal').then((m) => ({ default: m.OrderTrackingModal }))
);
const CustomerAccountModal = lazyWithRetry(() =>
  import('./components/CustomerAccountModal').then((m) => ({ default: m.CustomerAccountModal }))
);
const AdminPanelModal = lazyWithRetry(() =>
  import('./components/AdminPanelModal').then((m) => ({ default: m.AdminPanelModal }))
);
const MobileDrawer = lazyWithRetry(() =>
  import('./components/MobileDrawer').then((m) => ({ default: m.MobileDrawer }))
);
const FeatureGridSection = React.lazy(() =>
  import('./components/DynamicSections/FeatureGridSection').then((m) => ({
    default: m.FeatureGridSection
  }))
);
const FaqAccordionSection = React.lazy(() =>
  import('./components/DynamicSections/FaqAccordionSection').then((m) => ({
    default: m.FaqAccordionSection
  }))
);
const VideoBannerSection = React.lazy(() =>
  import('./components/DynamicSections/VideoBannerSection').then((m) => ({
    default: m.VideoBannerSection
  }))
);
const NewsletterSection = React.lazy(() =>
  import('./components/DynamicSections/NewsletterSection').then((m) => ({
    default: m.NewsletterSection
  }))
);
const CustomPromoSection = React.lazy(() =>
  import('./components/DynamicSections/CustomPromoSection').then((m) => ({
    default: m.CustomPromoSection
  }))
);
const CustomerReviews = React.lazy(() =>
  import('./components/CustomerReviews').then((m) => ({
    default: m.CustomerReviews
  }))
);

const LEGACY_PNG_TO_WEBP: Record<string, string> = {
  '/assets/aistudio/BanglaXpress_H1_d3ff8166.png': '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
  '/assets/aistudio/BanglaXpress_H2_a22bb796.png': '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
  '/assets/aistudio/BanglaXpre_H3_07ff195f.png': '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
  '/assets/aistudio/BanglaXpress_Smart_Gadget_Picks_03628193.png':
    '/assets/aistudio/BanglaXpress_Smart_Gadget_Picks_03628193.webp',
  '/assets/aistudio/banglaxpress.store__FB_Cover__07edc50e.png':
    '/assets/aistudio/banglaxpress.store__FB_Cover__07edc50e.webp'
};

function upgradeLegacyAssetUrl(url?: string): string {
  if (!url || typeof url !== 'string') return url || '';
  return LEGACY_PNG_TO_WEBP[url] || url;
}

const ProductPageSkeleton: React.FC = () => (
  <main className="flex-1 bg-white" aria-busy="true" aria-label="Loading product details">
    <div className="max-w-7xl mx-auto px-4 py-6 sm:py-10">
      <div className="h-4 w-56 bg-gray-200 rounded animate-pulse mb-6" />
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
        <div className="space-y-3">
          <div className="aspect-square bg-gray-100 rounded-2xl animate-pulse" />
          <div className="grid grid-cols-4 gap-3">
            <div className="aspect-square bg-gray-100 rounded-xl animate-pulse" />
            <div className="aspect-square bg-gray-100 rounded-xl animate-pulse" />
            <div className="aspect-square bg-gray-100 rounded-xl animate-pulse" />
            <div className="aspect-square bg-gray-100 rounded-xl animate-pulse" />
          </div>
        </div>
        <div className="space-y-4">
          <div className="h-7 bg-gray-200 rounded w-4/5 animate-pulse" />
          <div className="h-5 bg-gray-100 rounded w-2/5 animate-pulse" />
          <div className="h-10 bg-gray-200 rounded w-1/3 animate-pulse" />
          <div className="h-24 bg-gray-100 rounded-xl animate-pulse" />
          <div className="flex gap-3 pt-2">
            <div className="h-12 flex-1 bg-gray-200 rounded-xl animate-pulse" />
            <div className="h-12 flex-1 bg-rose-100 rounded-xl animate-pulse" />
          </div>
          <div className="h-20 bg-gray-50 rounded-xl animate-pulse" />
        </div>
      </div>
    </div>
  </main>
);

const CollectionOrPageSkeleton: React.FC = () => (
  <main className="flex-1 bg-gray-50/70" aria-busy="true" aria-label="Loading page content">
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
      <div className="h-7 w-64 bg-gray-200 rounded-lg animate-pulse mb-2" />
      <div className="h-4 w-96 max-w-full bg-gray-100 rounded animate-pulse mb-8" />
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
        {Array.from({ length: 8 }).map((_, idx) => (
          <div key={idx} className="bg-white rounded-2xl border border-gray-100 p-3 space-y-3">
            <div className="aspect-square bg-gray-100 rounded-xl animate-pulse" />
            <div className="h-4 bg-gray-200 rounded w-4/5 animate-pulse" />
            <div className="h-4 bg-gray-100 rounded w-1/2 animate-pulse" />
          </div>
        ))}
      </div>
    </div>
  </main>
);

function mapCollectionsToCategories(cols: CollectionItem[], prods: Product[]): Category[] {
  const visibleCollections = cols.filter((col) => {
    if (!col || !col.title) return false;
    const isPublished = col.published !== false && col.status !== 'archived';
    const isOnlineStoreEnabled = col.channels ? col.channels.onlineStore !== false : true;
    return isPublished && isOnlineStoreEnabled;
  });

  const mapped: Category[] = visibleCollections.map((col) => {
    const slug = col.slug || getCategorySlug(col.title);
    const matchedProducts = getCollectionProducts(prods, col);
    const isOldGadgetsImg =
      col.id === 'col-1' &&
      typeof col.image === 'string' &&
      col.image.includes('photo-1505740420928-5e560c06d30e');

    return {
      id: col.id.startsWith('cat-') ? col.id : `cat-${col.id}`,
      collectionId: col.id,
      name: col.title,
      banglaName: col.title,
      slug,
      description: col.description || '',
      iconName: 'Sparkles',
      image: isOldGadgetsImg
        ? '/assets/aistudio/BanglaXpress_Smart_Gadget_Picks_03628193.webp'
        : upgradeLegacyAssetUrl(col.image) || '/favicon.svg',
      itemCount: matchedProducts.length,
      published: col.published !== false,
      status: col.status || 'active',
      conditionField: col.conditionField,
      conditionOperator: col.conditionOperator,
      conditionValue: col.conditionValue,
      productIds: Array.isArray(col.productIds) ? col.productIds : [],
      excludedProductIds: Array.isArray(col.excludedProductIds) ? col.excludedProductIds : []
    };
  });

  return sortCategoriesAlphabetically(deduplicateCategories(mapped));
}

function computeInitialAppBoot() {
  const ssr: StorefrontBootstrapPayload | undefined =
    typeof window !== 'undefined' ? window.__BX_BOOTSTRAP__ : undefined;

  let seedProducts: Product[] = [];
  if (Array.isArray(ssr?.products) && ssr.products.length > 0) {
    seedProducts = ssr.products;
  } else {
    try {
      const saved = localStorage.getItem('bx_custom_products');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) seedProducts = parsed;
      }
    } catch {
      // ignore
    }
  }

  let seedCollections: CollectionItem[] = [];
  if (Array.isArray(ssr?.collections)) {
    seedCollections = ssr.collections;
  } else {
    try {
      const savedCols = localStorage.getItem('bx_collections');
      if (savedCols) {
        const parsed = JSON.parse(savedCols);
        if (Array.isArray(parsed)) seedCollections = parsed;
      }
    } catch {
      // ignore
    }
  }

  let seedCmsPublic = ssr?.cmsPublic || null;
  if (!seedCmsPublic) {
    try {
      const savedCms = localStorage.getItem('bx_cms_public_v1');
      if (savedCms) {
        const parsedCms = JSON.parse(savedCms);
        if (parsedCms && typeof parsedCms === 'object' && Array.isArray(parsedCms.pages)) {
          seedCmsPublic = parsedCms;
        }
      }
    } catch {
      // ignore
    }
    if (!seedCmsPublic) seedCmsPublic = DEFAULT_CMS_PUBLIC_FALLBACK;
  }
  const seedSeoPublic = ssr?.seoPublic || null;
  const seedCategories = mapCollectionsToCategories(seedCollections, seedProducts.filter(isPublicProduct));

  const rawPathname = typeof window !== 'undefined' ? window.location.pathname || '/' : '/';
  let decodedPathname = rawPathname;
  try {
    decodedPathname = decodeURIComponent(rawPathname);
  } catch {
    decodedPathname = rawPathname;
  }
  const rawHash = typeof window !== 'undefined' ? window.location.hash || '' : '';
  const initialRoute = classifyInitialRoute(decodedPathname, rawHash);

  let verifyToken: string | null = null;
  let resetToken: string | null = null;
  let searchQ = '';
  try {
    const sp = new URLSearchParams(window.location.search);
    verifyToken = sp.get('verify_token');
    resetToken = sp.get('reset_token');
    searchQ = sp.get('q') || sp.get('search') || '';
  } catch {
    // ignore
  }

  let resolvedProduct: Product | null = ssr?.resolvedProduct || null;
  let pendingProductRoute = false;
  let pendingGenericRoute = false;
  let activeCollectionCategory: string | null = ssr?.resolvedCollectionName || null;
  let selectedCategory = ssr?.resolvedCollectionName || 'all';
  let activeCmsPageSlug: string | null = ssr?.resolvedCmsSlug || null;
  let activeStaticSeoPage: SeoPageMetadataRecord | null = null;
  const notFoundPath: string | null = ssr?.notFoundPath || null;

  if (ssr?.resolvedStaticSeoPath && seedSeoPublic?.pagesMetadata) {
    activeStaticSeoPage =
      seedSeoPublic.pagesMetadata.find(
        (pm) => pm.path.toLowerCase() === ssr.resolvedStaticSeoPath!.toLowerCase()
      ) || null;
  }

  const privatePath = initialRoute.kind === 'private' ? initialRoute.pathname : null;

  if (!ssr) {
    if (initialRoute.kind === 'all-products') {
      activeCollectionCategory = 'all';
      selectedCategory = 'all';
    } else if (initialRoute.kind === 'flash-deals') {
      activeCollectionCategory = 'Flash Deals';
      selectedCategory = 'Flash Deals';
    } else if (initialRoute.kind === 'cms') {
      const cmsMatch = seedCmsPublic.pages?.find(
        (pg) =>
          pg.slug.toLowerCase() === initialRoute.pathname.toLowerCase() ||
          (pg.slugBn && pg.slugBn.toLowerCase() === initialRoute.pathname.toLowerCase())
      );
      activeCmsPageSlug = cmsMatch ? cmsMatch.slug : initialRoute.pathname;
    } else if (initialRoute.kind === 'static-seo') {
      const seoMatch = seedSeoPublic?.pagesMetadata?.find(
        (pm) =>
          pm.path.toLowerCase() === initialRoute.pathname.toLowerCase() &&
          (pm.pageType === 'blog' || pm.pageType === 'landing' || pm.pageType === 'static')
      );
      if (seoMatch) {
        activeStaticSeoPage = seoMatch;
      } else {
        pendingGenericRoute = true;
      }
    } else if (initialRoute.kind === 'collection-explicit') {
      const resolvedCol = resolveCategoryBySlug(
        initialRoute.slug,
        seedCategories,
        seedProducts.filter(isPublicProduct)
      );
      if (resolvedCol) {
        activeCollectionCategory = resolvedCol.name;
        selectedCategory = resolvedCol.name;
      } else {
        pendingGenericRoute = true;
      }
    } else if (initialRoute.kind === 'product') {
      const matched = matchProductForRoute(
        seedProducts,
        initialRoute.categorySlug,
        initialRoute.productSlug,
        initialRoute.pathname
      );
      if (matched) {
        resolvedProduct = matched;
      } else {
        pendingProductRoute = true;
      }
    } else if (initialRoute.kind === 'collection-or-page') {
      const lower = initialRoute.pathname.toLowerCase();
      const cmsMatch = seedCmsPublic.pages?.find(
        (pg) =>
          pg.slug.toLowerCase() === lower ||
          (pg.slugBn && pg.slugBn.toLowerCase() === lower)
      );
      if (cmsMatch) {
        activeCmsPageSlug = cmsMatch.slug;
      } else {
        const resolvedCol = resolveCategoryBySlug(
          initialRoute.slug,
          seedCategories,
          seedProducts.filter(isPublicProduct)
        );
        if (resolvedCol) {
          if (resolvedCol.name === 'all') {
            selectedCategory = 'all';
            activeCollectionCategory = null;
          } else {
            selectedCategory = resolvedCol.name;
            activeCollectionCategory = resolvedCol.name;
          }
        } else {
          pendingGenericRoute = true;
        }
      }
    }
  } else if (ssr.resolvedProduct) {
    resolvedProduct = ssr.resolvedProduct;
  }

  return {
    ssr,
    seedProducts,
    seedCollections,
    seedCmsPublic,
    seedSeoPublic,
    resolvedProduct,
    pendingProductRoute,
    pendingGenericRoute,
    activeCollectionCategory,
    selectedCategory,
    activeCmsPageSlug,
    activeStaticSeoPage,
    notFoundPath,
    privatePath,
    verifyToken,
    resetToken,
    searchQuery: privatePath === '/search' ? searchQ : ''
  };
}

function deduplicateCategories(items: Category[]): Category[] {
  const seenIds = new Set<string>();
  const seenNames = new Set<string>();
  const seenSlugs = new Set<string>();
  const result: Category[] = [];

  for (const item of items) {
    if (!item || !item.name) continue;
    const rawId = String(item.id || '').trim();
    const canonicalId = rawId
      ? rawId.startsWith('cat-')
        ? rawId
        : `cat-${rawId}`
      : `cat-${item.name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`;
    const nameKey = item.name.trim().toLowerCase();
    const slugKey = (
      item.slug ||
      item.name
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
    )
      .trim()
      .toLowerCase();

    if (seenIds.has(canonicalId) || seenNames.has(nameKey) || (slugKey && seenSlugs.has(slugKey))) {
      continue;
    }

    seenIds.add(canonicalId);
    seenNames.add(nameKey);
    if (slugKey) seenSlugs.add(slugKey);

    result.push({
      ...item,
      id: canonicalId
    });
  }

  return result;
}

function sortCategoriesAlphabetically(items: Category[]): Category[] {
  return [...items].sort((a, b) => {
    const nameA = (a.name || '').trim().replace(/\s+/g, ' ').toLowerCase();
    const nameB = (b.name || '').trim().replace(/\s+/g, ' ').toLowerCase();
    return nameA.localeCompare(nameB, 'en', { sensitivity: 'base', numeric: true });
  });
}

export default function App() {
  const bootRef = React.useRef<ReturnType<typeof computeInitialAppBoot> | null>(null);
  if (!bootRef.current) {
    bootRef.current = computeInitialAppBoot();
  }
  const boot = bootRef.current;

  // Theme state (Visual Theme Editor)
  const [theme, setTheme] = useState<ThemeConfig>(() => {
    try {
      const saved = localStorage.getItem('bx_theme_config');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          let themeChanged = false;
          if (Array.isArray(parsed.hero?.slides)) {
            parsed.hero = {
              ...parsed.hero,
              slides: parsed.hero.slides.map((sl: any) => {
                const nextUrl = upgradeLegacyAssetUrl(sl?.imageUrl);
                if (nextUrl !== sl?.imageUrl) {
                  themeChanged = true;
                  return { ...sl, imageUrl: nextUrl };
                }
                return sl;
              })
            };
          }
          if (Array.isArray(parsed.categoriesSection?.items)) {
            parsed.categoriesSection = {
              ...parsed.categoriesSection,
              items: deduplicateCategories(
                parsed.categoriesSection.items.map((it: Category) => {
                  const nextImg = upgradeLegacyAssetUrl(it.image);
                  if (nextImg !== it.image) {
                    themeChanged = true;
                    return { ...it, image: nextImg };
                  }
                  return it;
                })
              )
            };
          }
          const alreadyMigratedH1 = localStorage.getItem('bx_h1_banner_migrated_v1') === '1';

          if (!alreadyMigratedH1 && parsed.hero) {
            const migrated = {
              ...parsed,
              hero: {
                ...parsed.hero,
                slides: DEFAULT_THEME_CONFIG.hero.slides
              }
            };
            localStorage.setItem('bx_fb_cover_hero_migrated_v1', '1');
            localStorage.setItem('bx_h2_hero_migrated_v1', '1');
            localStorage.setItem('bx_h3_hero_3slides_migrated_v1', '1');
            localStorage.setItem('bx_h1_banner_migrated_v1', '1');
            localStorage.setItem('bx_theme_config', JSON.stringify(migrated));
            return migrated;
          }

          if (
            !localStorage.getItem('bx_footer_terms_removed_v1') &&
            Array.isArray(parsed.footer?.legalLinks)
          ) {
            parsed.footer = {
              ...parsed.footer,
              legalLinks: parsed.footer.legalLinks.filter(
                (lnk: { label?: string }) => {
                  const lbl = (lnk?.label || '').trim().toLowerCase();
                  return lbl !== 'ব্যবহারের শর্তাবলী' && lbl !== 'terms of service';
                }
              )
            };
            localStorage.setItem('bx_footer_terms_removed_v1', '1');
            themeChanged = true;
          }

          if (
            typeof parsed.footer?.address === 'string' &&
            parsed.footer.address.includes('Level 4, House 12, Road 7, Dhanmondi')
          ) {
            parsed.footer = {
              ...parsed.footer,
              address: DEFAULT_THEME_CONFIG.footer.address
            };
            themeChanged = true;
          }

          const ssrFooter = boot.ssr?.footerConfig;
          if (ssrFooter && typeof ssrFooter === 'object') {
            parsed.footer = {
              ...DEFAULT_THEME_CONFIG.footer,
              ...(parsed.footer || {}),
              ...ssrFooter,
              socialLinks: Array.isArray(ssrFooter.socialLinks)
                ? ssrFooter.socialLinks
                : Array.isArray(parsed.footer?.socialLinks)
                ? parsed.footer.socialLinks
                : DEFAULT_THEME_CONFIG.footer.socialLinks
            };
          }

          if (themeChanged) {
            try {
              localStorage.setItem('bx_theme_config', JSON.stringify(parsed));
            } catch {
              // ignore storage quota errors
            }
          }

          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed to load theme config:', e);
    }
    if (
      (boot.ssr?.themeConfig && Object.keys(boot.ssr.themeConfig).length > 0) ||
      (boot.ssr?.footerConfig && typeof boot.ssr.footerConfig === 'object')
    ) {
      const srvTheme = (boot.ssr?.themeConfig || {}) as Partial<ThemeConfig>;
      return {
        ...DEFAULT_THEME_CONFIG,
        ...srvTheme,
        footer: {
          ...DEFAULT_THEME_CONFIG.footer,
          ...(srvTheme.footer || {}),
          ...(boot.ssr?.footerConfig || {})
        }
      };
    }
    return DEFAULT_THEME_CONFIG;
  });

  const persistThemeToLocalStorage = React.useCallback((updatedTheme: ThemeConfig) => {
    try {
      localStorage.setItem('bx_theme_config', JSON.stringify(updatedTheme));
    } catch {
      try {
        const compactTheme: ThemeConfig = {
          ...updatedTheme,
          categoriesSection: {
            ...updatedTheme.categoriesSection,
            items: (updatedTheme.categoriesSection?.items || []).map((it) => ({
              ...it,
              image:
                it.image && it.image.length > 180000
                  ? 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=600&auto=format&fit=crop&q=80'
                  : it.image
            }))
          }
        };
        localStorage.setItem('bx_theme_config', JSON.stringify(compactTheme));
      } catch {
        // ignore quota overflow
      }
    }
  }, []);

  const handlePersistFooter = React.useCallback(
    async (
      footerPayload: ThemeConfig['footer']
    ): Promise<{ ok: boolean; error?: string; footerConfig?: ThemeConfig['footer'] }> => {
      try {
        const profile = getAdminProfile();
        const res = await adminFetch('/api/admin/footer-settings', {
          method: 'PUT',
          headers: {
            'Content-Type': 'application/json',
            'x-admin-user': profile?.displayName || profile?.username || 'AdminBX'
          },
          body: JSON.stringify({ footerConfig: footerPayload })
        });
        const data = await res.json().catch(() => null);
        if (!res.ok || !data?.ok) {
          return {
            ok: false,
            error: data?.error || 'Failed to persist footer settings to server.'
          };
        }
        const serverFooter = {
          ...(theme.footer || DEFAULT_THEME_CONFIG.footer),
          ...footerPayload,
          ...(data.footerConfig || {})
        };
        const nextTheme: ThemeConfig = {
          ...theme,
          footer: serverFooter
        };
        setTheme(nextTheme);
        persistThemeToLocalStorage(nextTheme);
        window.dispatchEvent(new Event('bx_cms_updated'));
        window.dispatchEvent(new Event('bx_storefront_invalidated'));
        return { ok: true, footerConfig: serverFooter };
      } catch (err) {
        return {
          ok: false,
          error: err instanceof Error ? err.message : 'Network error saving footer settings.'
        };
      }
    },
    [theme, persistThemeToLocalStorage]
  );

  const handleSaveTheme = (rawUpdatedTheme: ThemeConfig) => {
    const updatedTheme: ThemeConfig = rawUpdatedTheme.categoriesSection?.items
      ? {
          ...rawUpdatedTheme,
          categoriesSection: {
            ...rawUpdatedTheme.categoriesSection,
            items: deduplicateCategories(rawUpdatedTheme.categoriesSection.items)
          }
        }
      : rawUpdatedTheme;
    setTheme(updatedTheme);
    persistThemeToLocalStorage(updatedTheme);
    if (
      updatedTheme.footer &&
      normalizeAndValidateSocialLinks(updatedTheme.footer.socialLinks ?? []).valid
    ) {
      void handlePersistFooter(updatedTheme.footer);
    }
    adminFetch('/api/admin/theme-config', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ themeConfig: updatedTheme })
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.ok && data.themeConfig && Object.keys(data.themeConfig).length > 0) {
          const mergedFromServer: ThemeConfig = {
            ...updatedTheme,
            ...data.themeConfig,
            footer: {
              ...updatedTheme.footer,
              ...(data.themeConfig.footer || {})
            }
          };
          setTheme(mergedFromServer);
          persistThemeToLocalStorage(mergedFromServer);
          window.dispatchEvent(new Event('bx_storefront_invalidated'));
        }
      })
      .catch(() => {});
  };

  // Sync Dynamic SEO, OpenGraph and Meta tags to DOM
  React.useEffect(() => {
    applySEOMetaTags(theme.seo, theme.footer?.brandName || 'BanglaXpress');
  }, [theme.seo, theme.footer?.brandName]);

  // Hydrate active primary domain, public SEO/AEO/Meta Pixel config, and CMS Public Payload from SSR bootstrap or single API call
  const [publicSeoConfig, setPublicSeoConfig] = useState<PublicSeoPixelConfig | null>(
    () => boot.seedSeoPublic
  );
  const [seoConfigLoaded, setSeoConfigLoaded] = useState(() => Boolean(boot.ssr?.seoPublic));
  const [cmsLoaded, setCmsLoaded] = useState(() => Boolean(boot.ssr?.cmsPublic));
  const [productsLoaded, setProductsLoaded] = useState(() =>
    Boolean(boot.ssr && !boot.ssr.productsPartial)
  );
  const [collectionsLoaded, setCollectionsLoaded] = useState(() => Boolean(boot.ssr?.collections));
  const logged404PathsRef = React.useRef<Set<string>>(new Set());
  const [cmsPublic, setCmsPublic] = useState<CmsPublicStorefrontPayload | null>(
    () => boot.seedCmsPublic
  );
  const [trackingConsent, setTrackingConsent] = useState<'granted' | 'denied' | 'unset'>(() =>
    getTrackingConsentStatus()
  );

  const fetchCmsPublic = React.useCallback(() => {
    fetch('/api/cms/public')
      .then((res) => {
        const ct = (res.headers.get('content-type') || '').toLowerCase();
        return res.ok && ct.includes('application/json') ? res.json() : null;
      })
      .then((payload) => {
        if (payload?.ok && payload?.data) {
          setCmsPublic(payload.data);
        }
      })
      .catch(() => {})
      .finally(() => setCmsLoaded(true));
  }, []);

  // Master state initialized synchronously from SSR bootstrap / cache
  const [products, setProducts] = useState<Product[]>(() => boot.seedProducts);

  // Save products to localStorage on changes (skip redundant write on SSR mount)
  const initialProductsMountRef = React.useRef(true);
  React.useEffect(() => {
    if (initialProductsMountRef.current) {
      initialProductsMountRef.current = false;
      return;
    }
    try {
      localStorage.setItem('bx_custom_products', JSON.stringify(products));
    } catch (e) {
      console.error(e);
    }
  }, [products]);

  // Unified Storefront Hydration: uses window.__BX_BOOTSTRAP__ when injected by SSR, else consumes head prefetch promise
  const bootstrapVersionRef = React.useRef<number>(Number(boot.ssr?.version || 0));
  const lastVersionProbeAtRef = React.useRef<number>(Date.now());

  React.useEffect(() => {
    let isCancelled = false;

    const applyBootstrapData = (payload: StorefrontBootstrapPayload) => {
      if (typeof payload.version === 'number') {
        bootstrapVersionRef.current = payload.version;
        try {
          localStorage.setItem('bx_bootstrap_version', String(payload.version));
        } catch {
          // ignore
        }
      }
      if (payload.primaryDomain) {
        setConfiguredPrimaryDomain(payload.primaryDomain);
      }
      if (payload.seoPublic) {
        const hydrated = hydratePublicSeoAndPixelConfigFromData(payload.seoPublic);
        if (hydrated) {
          setPublicSeoConfig(hydrated);
          trackMetaEcommerceEvent('PageView');
        }
      }
      if (payload.cmsPublic) {
        setCmsPublic(payload.cmsPublic);
        try {
          localStorage.setItem('bx_cms_public_v1', JSON.stringify(payload.cmsPublic));
        } catch {
          // ignore quota errors
        }
      }
      if (payload.storePublicConfig) {
        try {
          localStorage.setItem('bx_public_store_config', JSON.stringify(payload.storePublicConfig));
          window.dispatchEvent(new Event('bx_store_config_updated'));
        } catch {
          // ignore
        }
      }
      if (Array.isArray(payload.vendorPaymentRules) && payload.vendorPaymentRules.length > 0) {
        hydrateVendorPaymentRulesFromServer(payload.vendorPaymentRules);
      }
      if (
        (payload.themeConfig && Object.keys(payload.themeConfig).length > 0) ||
        (payload.footerConfig && typeof payload.footerConfig === 'object')
      ) {
        setTheme((prev) => {
          const srvTheme = (payload.themeConfig || {}) as Partial<ThemeConfig>;
          const mergedTheme: ThemeConfig = {
            ...prev,
            ...srvTheme,
            footer: {
              ...DEFAULT_THEME_CONFIG.footer,
              ...(prev.footer || {}),
              ...(srvTheme.footer || {}),
              ...(payload.footerConfig || {}),
              socialLinks: Array.isArray(payload.footerConfig?.socialLinks)
                ? payload.footerConfig.socialLinks
                : Array.isArray(srvTheme.footer?.socialLinks)
                ? srvTheme.footer.socialLinks
                : prev.footer?.socialLinks
            }
          };
          persistThemeToLocalStorage(mergedTheme);
          return mergedTheme;
        });
      }
      if (Array.isArray(payload.products)) {
        setProducts(payload.products);
        try {
          localStorage.setItem('bx_custom_products', JSON.stringify(payload.products));
        } catch {
          // ignore storage quota errors
        }
      }
      if (Array.isArray(payload.collections)) {
        setBackendCollections(payload.collections);
        try {
          localStorage.setItem('bx_collections', JSON.stringify(payload.collections));
        } catch {
          // ignore storage quota errors
        }
      }
      if (Array.isArray(payload.coupons) && payload.coupons.length > 0) {
        setCoupons(payload.coupons);
        try {
          localStorage.setItem('bx_active_coupons', JSON.stringify(payload.coupons));
        } catch {
          // ignore
        }
      }
    };

    if (boot.ssr) {
      if (boot.ssr.primaryDomain) {
        setConfiguredPrimaryDomain(boot.ssr.primaryDomain);
      }
      if (typeof boot.ssr.version === 'number') {
        bootstrapVersionRef.current = boot.ssr.version;
      }
      if (boot.ssr.seoPublic) {
        hydratePublicSeoAndPixelConfigFromData(boot.ssr.seoPublic);
        trackMetaEcommerceEvent('PageView');
      }
      if (boot.ssr.storePublicConfig) {
        try {
          localStorage.setItem('bx_public_store_config', JSON.stringify(boot.ssr.storePublicConfig));
        } catch {
          // ignore
        }
      }
      if (Array.isArray(boot.ssr.vendorPaymentRules) && boot.ssr.vendorPaymentRules.length > 0) {
        hydrateVendorPaymentRulesFromServer(boot.ssr.vendorPaymentRules);
      }
    }

    const fetchLatestBootstrap = (bypassCache = false) => {
      const scope = window.location.pathname === '/' ? 'homepage' : 'full';
      const headPromise = !bypassCache ? window.__BX_BOOTSTRAP_PROMISE__ : undefined;
      if (headPromise) {
        window.__BX_BOOTSTRAP_PROMISE__ = undefined;
      }
      const loader =
        headPromise ||
        fetch(`/api/storefront/bootstrap?scope=${scope}`, {
          cache: bypassCache ? 'reload' : 'no-cache'
        })
          .then((res) => (res.ok ? res.json() : null))
          .catch(() => null);

      loader
        .then((data) => {
          if (isCancelled || !data?.ok) return;
          applyBootstrapData(data);
        })
        .catch(() => {})
        .finally(() => {
          if (!isCancelled) {
            setSeoConfigLoaded(true);
            setCmsLoaded(true);
            setProductsLoaded(true);
            setCollectionsLoaded(true);
          }
        });
    };

    if (!boot.ssr || boot.ssr.productsPartial) {
      fetchLatestBootstrap(false);
    }

    const handleStorefrontInvalidated = () => {
      fetchLatestBootstrap(true);
    };

    const handleVisibilityRevalidate = () => {
      if (document.visibilityState !== 'visible') return;
      const now = Date.now();
      if (now - lastVersionProbeAtRef.current < 60_000) return;
      lastVersionProbeAtRef.current = now;
      fetch('/api/storefront/version', { cache: 'no-store' })
        .then((r) => (r.ok ? r.json() : null))
        .then((vData) => {
          if (
            !isCancelled &&
            vData?.ok &&
            typeof vData.version === 'number' &&
            vData.version !== bootstrapVersionRef.current
          ) {
            fetchLatestBootstrap(true);
          }
        })
        .catch(() => {});
    };

    window.addEventListener('bx_cms_updated', fetchCmsPublic);
    window.addEventListener('bx_storefront_invalidated', handleStorefrontInvalidated);
    document.addEventListener('visibilitychange', handleVisibilityRevalidate);
    return () => {
      isCancelled = true;
      window.removeEventListener('bx_cms_updated', fetchCmsPublic);
      window.removeEventListener('bx_storefront_invalidated', handleStorefrontInvalidated);
      document.removeEventListener('visibilitychange', handleVisibilityRevalidate);
    };
  }, [boot.ssr, fetchCmsPublic]);

  const [orders, setOrders] = useState<Order[]>(() => {
    try {
      const saved = localStorage.getItem(ORDERS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          initializeSeenOrderIds(parsed);
          return parsed;
        }
      }
    } catch (e) {
      console.error('Failed to load orders from storage:', e);
    }
    initializeSeenOrderIds([]);
    return [];
  });

  // Customer Portal session & URL email-verify/password-reset token state (HttpOnly cookie + in-memory token; never localStorage)
  const [customerSnapshot, setCustomerSnapshot] = useState<CustomerPortalSnapshot | null>(null);
  const [urlVerifyToken, setUrlVerifyToken] = useState<string | null>(() => boot.verifyToken);
  const [urlResetToken, setUrlResetToken] = useState<string | null>(() => boot.resetToken);
  const prevCustomerIdRef = React.useRef<string | null>(null);

  // Defer customer session restoration slightly so public homepage rendering & hero banner load uncontested
  React.useEffect(() => {
    let cancelled = false;
    const runAuthRestore = () => {
      if (cancelled) return;
      restoreCustomerSession()
        .then((res) => {
          if (!cancelled && res.authenticated && res.snapshot) {
            setCustomerSnapshot(res.snapshot);
          }
        })
        .catch(() => {});
    };
    const w = window as unknown as {
      requestIdleCallback?: (cb: () => void, opts?: { timeout: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (typeof w.requestIdleCallback === 'function') {
      const idleId = w.requestIdleCallback(runAuthRestore, { timeout: 600 });
      return () => {
        cancelled = true;
        if (typeof w.cancelIdleCallback === 'function') w.cancelIdleCallback(idleId);
      };
    }
    const timer = setTimeout(runAuthRestore, 120);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, []);

  // Persist orders changes to localStorage & listen for cross-tab order updates
  React.useEffect(() => {
    try {
      localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(orders));
    } catch (e) {
      console.error('Failed to persist orders:', e);
    }
  }, [orders]);

  React.useEffect(() => {
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === ORDERS_STORAGE_KEY && e.newValue) {
        try {
          const parsed = JSON.parse(e.newValue);
          if (Array.isArray(parsed)) {
            setOrders(parsed);
          }
        } catch {
          // ignore malformed storage payload
        }
      }
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);
  const [cart, setCart] = useState<CartItem[]>(() => {
    try {
      const saved = localStorage.getItem('bx_cart');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed.filter((it: CartItem) => it.id !== 'initial-item-1');
        }
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  // Save cart changes to localStorage & sync with abandoned cart tracker without unnecessary startup writes
  const initialCartMountRef = React.useRef(true);
  React.useEffect(() => {
    if (initialCartMountRef.current) {
      initialCartMountRef.current = false;
      if (cart.length === 0) return;
    }
    try {
      localStorage.setItem('bx_cart', JSON.stringify(cart));
      if (cart.length === 0) {
        localStorage.removeItem(BX_CART_LAST_ACTIVITY_KEY);
        syncLiveStorefrontCart([]);
      } else {
        let lastActivity = localStorage.getItem(BX_CART_LAST_ACTIVITY_KEY);
        if (!lastActivity) {
          const itemTs = cart[cart.length - 1]?.updatedAt || cart[cart.length - 1]?.addedAt;
          lastActivity = itemTs || new Date().toISOString();
          localStorage.setItem(BX_CART_LAST_ACTIVITY_KEY, lastActivity);
        }
        syncLiveStorefrontCart(cart, lastActivity);
      }
    } catch (e) {
      console.error(e);
    }
  }, [cart]);
  const [wishlist, setWishlist] = useState<Product[]>(() => {
    try {
      const saved = localStorage.getItem('bx_wishlist');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch (e) {
      console.error(e);
    }
    return [];
  });

  // Save wishlist changes to localStorage (guest mode only; signed-in wishlists sync via DB)
  React.useEffect(() => {
    if (customerSnapshot?.customer) return;
    try {
      localStorage.setItem('bx_wishlist', JSON.stringify(wishlist));
    } catch (e) {
      console.error(e);
    }
  }, [wishlist, customerSnapshot]);

  // Synchronize storefront wishlist & customer order history with authenticated snapshot and clear on logout
  React.useEffect(() => {
    const nextCustomerId = customerSnapshot?.customer?.id || null;
    if (nextCustomerId) {
      const ids = new Set(customerSnapshot?.wishlistProductIds || []);
      setWishlist(products.filter((p) => ids.has(p.id)));
      if (Array.isArray(customerSnapshot?.orders) && customerSnapshot.orders.length > 0) {
        setOrders((prev) => {
          const serverMap = new Map(customerSnapshot.orders.map((o) => [o.id, o]));
          return [...customerSnapshot.orders, ...prev.filter((o) => !serverMap.has(o.id))];
        });
      }
    } else if (prevCustomerIdRef.current !== null && !nextCustomerId) {
      setWishlist([]);
      try {
        localStorage.removeItem('bx_wishlist');
      } catch {
        // ignore
      }
    }
    prevCustomerIdRef.current = nextCustomerId;
  }, [customerSnapshot, products]);

  // Shared Wishlist detection from URL
  const [sharedWishlistNotification, setSharedWishlistNotification] = useState<{
    count: number;
  } | null>(null);

  React.useEffect(() => {
    try {
      const urlParams = new URLSearchParams(window.location.search);
      const sharedParam = urlParams.get('shared_wishlist') || urlParams.get('wishlist');
      if (sharedParam) {
        const ids = sharedParam.split(',').map((id) => decodeURIComponent(id.trim())).filter(Boolean);
        if (ids.length > 0) {
          const matched = products.filter((p) => ids.includes(p.id) || ids.includes(p.slug));
          if (matched.length > 0) {
            setWishlist((prev) => {
              const existingIds = new Set(prev.map((p) => p.id));
              const newItems = matched.filter((p) => !existingIds.has(p.id));
              const combined = [...prev, ...newItems];
              try {
                localStorage.setItem('bx_wishlist', JSON.stringify(combined));
              } catch (e) {
                console.error(e);
              }
              return combined;
            });
            setSharedWishlistNotification({ count: matched.length });
            setIsWishlistOpen(true);
          }
        }
      }
    } catch (e) {
      console.error(e);
    }
  }, [products]);
  const [coupons, setCoupons] = useState<Coupon[]>(() => {
    if (Array.isArray(boot.ssr?.coupons) && boot.ssr.coupons.length > 0) {
      return boot.ssr.coupons;
    }
    try {
      const saved = localStorage.getItem('bx_active_coupons');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) {
      console.error(e);
    }
    return VALID_COUPONS;
  });

  const handleAddCoupon = (newCoupon: Coupon) => {
    setCoupons((prev) => {
      const updated = [newCoupon, ...prev.filter((c) => c.code !== newCoupon.code)];
      try {
        localStorage.setItem('bx_active_coupons', JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      syncStoreCoupons(updated).catch(() => {});
      return updated;
    });
  };

  const handleUpdateCoupon = (updatedCoupon: Coupon) => {
    setCoupons((prev) => {
      const updated = prev.map((c) => (c.code === updatedCoupon.code ? updatedCoupon : c));
      try {
        localStorage.setItem('bx_active_coupons', JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      syncStoreCoupons(updated).catch(() => {});
      return updated;
    });
  };

  const handleDeleteCoupon = (code: string) => {
    setCoupons((prev) => {
      const updated = prev.filter((c) => c.code !== code);
      try {
        localStorage.setItem('bx_active_coupons', JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      syncStoreCoupons(updated).catch(() => {});
      return updated;
    });
    if (appliedCoupon?.code === code) {
      setAppliedCoupon(null);
    }
  };

  const [appliedCoupon, setAppliedCoupon] = useState<Coupon | null>(null);

  // Filter & Search states
  const [selectedCategory, setSelectedCategory] = useState<string>(() => boot.selectedCategory);
  const [searchQuery, setSearchQuery] = useState<string>(() => boot.searchQuery);
  const [activeTab, setActiveTab] = useState<'all' | 'featured' | 'bestsellers' | 'trending'>('all');
  const [sortBy, setSortBy] = useState<'popular' | 'price-low' | 'price-high' | 'discount'>('popular');
  const [lang, setLang] = useState<'en' | 'bn'>(() => {
    try {
      const saved = localStorage.getItem('banglaxpress_lang');
      if (saved === 'en' || saved === 'bn') return saved;
    } catch (e) {
      console.error(e);
    }
    return 'bn';
  });

  const handleSetLang = (newLang: 'en' | 'bn') => {
    setLang(newLang);
    try {
      localStorage.setItem('banglaxpress_lang', newLang);
    } catch (e) {
      console.error(e);
    }
  };

  // Synchronous Initial Route States (zero homepage flash, zero fake product data)
  const [selectedProductForPage, setSelectedProductForPage] = useState<Product | null>(
    () => boot.resolvedProduct
  );
  const [pendingProductRoute, setPendingProductRoute] = useState<boolean>(
    () => boot.pendingProductRoute
  );
  const [pendingGenericRoute, setPendingGenericRoute] = useState<boolean>(
    () => boot.pendingGenericRoute
  );
  const [activeCollectionCategory, setActiveCollectionCategory] = useState<string | null>(
    () => boot.activeCollectionCategory
  );
  const [activeCmsPageSlug, setActiveCmsPageSlug] = useState<string | null>(
    () => boot.activeCmsPageSlug
  );
  const [activeStaticSeoPage, setActiveStaticSeoPage] = useState<SeoPageMetadataRecord | null>(
    () => boot.activeStaticSeoPage
  );
  const [notFoundPath, setNotFoundPath] = useState<string | null>(() => boot.notFoundPath);
  const [backendCollections, setBackendCollections] = useState<CollectionItem[]>(
    () => boot.seedCollections
  );

  // Listen for live admin product/collection mutations without tab-focus refetch spam
  React.useEffect(() => {
    let active = true;

    const refreshCollectionsFromBackend = async () => {
      try {
        const res = await fetch('/api/collections', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data?.collections)) {
          setBackendCollections(data.collections);
          try {
            localStorage.setItem('bx_collections', JSON.stringify(data.collections));
          } catch {
            // ignore quota errors
          }
        }
      } catch {
        // offline fallback retains cached backendCollections
      } finally {
        if (active) setCollectionsLoaded(true);
      }
    };

    const handleCollectionsUpdated = (ev: Event) => {
      const customEv = ev as CustomEvent<{ collections?: CollectionItem[] }>;
      if (Array.isArray(customEv?.detail?.collections)) {
        setBackendCollections(customEv.detail.collections);
        try {
          localStorage.setItem('bx_collections', JSON.stringify(customEv.detail.collections));
        } catch {
          // ignore
        }
      } else {
        refreshCollectionsFromBackend();
      }
    };

    const handleProductsUpdated = (ev: Event) => {
      const customEv = ev as CustomEvent<{ products?: Product[] }>;
      if (Array.isArray(customEv?.detail?.products)) {
        const syncedList = customEv.detail.products;
        setProducts(syncedList);
        try {
          localStorage.setItem('bx_custom_products', JSON.stringify(syncedList));
        } catch {
          // ignore
        }
        setQuickViewProduct((prev) =>
          prev ? syncedList.find((p) => p.id === prev.id) || prev : null
        );
        setSelectedProductForPage((prev) =>
          prev ? syncedList.find((p) => p.id === prev.id) || prev : null
        );
      }
    };

    window.addEventListener('bx_collections_updated', handleCollectionsUpdated);
    window.addEventListener('bx_products_updated', handleProductsUpdated);

    return () => {
      active = false;
      window.removeEventListener('bx_collections_updated', handleCollectionsUpdated);
      window.removeEventListener('bx_products_updated', handleProductsUpdated);
    };
  }, []);

  // Strictly hide draft, archived, or unapproved dropship products from public visitors
  const publicProducts = useMemo(() => products.filter(isPublicProduct), [products]);

  const storeCategories = useMemo(
    () => mapCollectionsToCategories(backendCollections, publicProducts),
    [backendCollections, publicProducts]
  );

  const goHomePage = () => {
    setSelectedProductForPage(null);
    setPendingProductRoute(false);
    setPendingGenericRoute(false);
    setActiveCollectionCategory(null);
    setActiveCmsPageSlug(null);
    setActiveStaticSeoPage(null);
    setNotFoundPath(null);
    setSelectedCategory('all');
    setSearchQuery('');
    setActiveTab('all');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      if (window.location.pathname !== '/' || window.location.hash) {
        window.history.pushState(null, '', '/' + window.location.search);
      }
    } catch {
      // fallback
    }
  };

  // Canonical All-Products Page Navigation Helper (/all-products)
  const openAllProductsPage = () => {
    setSelectedProductForPage(null);
    setPendingProductRoute(false);
    setPendingGenericRoute(false);
    setActiveCmsPageSlug(null);
    setActiveStaticSeoPage(null);
    setNotFoundPath(null);
    setSelectedCategory('all');
    setActiveCollectionCategory('all');
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      if (window.location.pathname !== '/all-products' || window.location.hash) {
        window.history.pushState({ category: 'all' }, '', '/all-products');
      }
    } catch {
      // fallback
    }
  };

  // Canonical Collection Navigation Helper (Clean Path URL: Domain/<category> without #)
  const openCategoryPage = (categoryName: string) => {
    if (!categoryName || categoryName.toLowerCase().trim() === 'all') {
      goHomePage();
      return;
    }
    if (categoryName.toLowerCase().trim() === 'all-products') {
      openAllProductsPage();
      return;
    }
    setSelectedProductForPage(null);
    setPendingProductRoute(false);
    setPendingGenericRoute(false);
    setActiveCmsPageSlug(null);
    setActiveStaticSeoPage(null);
    setNotFoundPath(null);
    setSelectedCategory(categoryName);
    setActiveCollectionCategory(categoryName);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const targetPath =
        categoryName.toLowerCase().trim() === 'flash deals'
          ? '/flash-deals'
          : getCategoryPath(categoryName);
      if (window.location.pathname !== targetPath || window.location.hash) {
        window.history.pushState({ category: categoryName }, '', targetPath);
      }
    } catch {
      // fallback
    }
  };

  // Canonical Deep-Link Navigation Helper (Clean Path URL: Domain/category/product-title without #)
  const openProductPage = (p: Product) => {
    setSelectedProductForPage(p);
    setPendingProductRoute(false);
    setPendingGenericRoute(false);
    setActiveCmsPageSlug(null);
    setActiveStaticSeoPage(null);
    setNotFoundPath(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      const targetPath = getProductPath(p.category, p.seo?.handle || p.slug || p.name);
      if (window.location.pathname !== targetPath || window.location.hash) {
        window.history.pushState({ productId: p.id, fromCategory: activeCollectionCategory }, '', targetPath);
      }
    } catch {
      // fallback
    }
  };

  // CMS & Internal Storefront Path Router
  const openCmsPath = (rawPath: string) => {
    const trimmed = (rawPath || '').trim();
    if (!trimmed || trimmed === '/') {
      goHomePage();
      return;
    }
    if (trimmed === '/#track') {
      setIsTrackingOpen(true);
      return;
    }
    if (/^https?:\/\//i.test(trimmed)) {
      window.location.href = trimmed;
      return;
    }
    let cleanPath = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
    const [pathOnly] = cleanPath.split(/[?#]/);
    cleanPath = pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') : pathOnly;

    // Follow active CMS/Technical SEO 301 redirects
    const redirectMatch = cmsPublic?.redirects?.find(
      (r) => r.fromPath.toLowerCase() === cleanPath.toLowerCase()
    );
    if (redirectMatch) {
      cleanPath = redirectMatch.toPath;
    }

    const lowerPath = cleanPath.toLowerCase();
    if (lowerPath === '/all-products' || lowerPath === '/collections') {
      openAllProductsPage();
      return;
    }
    if (lowerPath === '/flash-deals') {
      openCategoryPage('Flash Deals');
      return;
    }

    // Check if matches published CMS page
    const cmsMatch = cmsPublic?.pages?.find(
      (pg) =>
        pg.slug.toLowerCase() === lowerPath ||
        (pg.slugBn && pg.slugBn.toLowerCase() === lowerPath)
    );
    if (cmsMatch) {
      if (!cmsMatch.contentEn && !cmsMatch.contentBn) {
        fetchCmsPublic();
      }
      setSelectedProductForPage(null);
      setActiveCollectionCategory(null);
      setActiveStaticSeoPage(null);
      setNotFoundPath(null);
      setActiveCmsPageSlug(cmsMatch.slug);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      try {
        window.history.pushState({ cmsSlug: cmsMatch.slug }, '', cmsMatch.slug);
      } catch {
        // fallback
      }
      return;
    }

    // Check /collections/:slug
    if (lowerPath.startsWith('/collections/')) {
      const colSlug = cleanPath.slice('/collections/'.length).replace(/\/+$/, '');
      const resolvedCol = resolveCategoryBySlug(colSlug, storeCategories, publicProducts);
      if (resolvedCol) {
        if (resolvedCol.name === 'all') {
          openAllProductsPage();
        } else {
          openCategoryPage(resolvedCol.name);
        }
        return;
      }
    }

    // Check blog / landing / static SEO pages (e.g. /blog/..., /delivery-and-returns)
    const seoStaticMatch = publicSeoConfig?.pagesMetadata?.find(
      (pm) =>
        pm.path.toLowerCase() === lowerPath &&
        (pm.pageType === 'blog' || pm.pageType === 'landing' || pm.pageType === 'static') &&
        pm.path !== '/'
    );
    if (seoStaticMatch) {
      setSelectedProductForPage(null);
      setActiveCollectionCategory(null);
      setActiveCmsPageSlug(null);
      setNotFoundPath(null);
      setActiveStaticSeoPage(seoStaticMatch);
      window.scrollTo({ top: 0, behavior: 'smooth' });
      try {
        window.history.pushState({ seoPath: seoStaticMatch.path }, '', seoStaticMatch.path);
      } catch {
        // fallback
      }
      return;
    }

    // Check if matches category slug
    const singleSeg = cleanPath.replace(/^\/+|\/+$/g, '');
    if (!singleSeg.includes('/')) {
      const resolvedCat = resolveCategoryBySlug(singleSeg, storeCategories, publicProducts);
      if (resolvedCat && resolvedCat.name !== 'all') {
        openCategoryPage(resolvedCat.name);
        return;
      }
    }

    // Otherwise open CMS unavailable / 404 view cleanly
    setSelectedProductForPage(null);
    setPendingProductRoute(false);
    setPendingGenericRoute(false);
    setActiveCollectionCategory(null);
    setActiveStaticSeoPage(null);
    setNotFoundPath(null);
    setActiveCmsPageSlug(cleanPath);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      window.history.pushState({ cmsSlug: cleanPath }, '', cleanPath);
    } catch {
      // fallback
    }
  };

  const closeProductPage = () => {
    setSelectedProductForPage(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try {
      if (activeCollectionCategory) {
        const colPath =
          activeCollectionCategory === 'all'
            ? '/all-products'
            : activeCollectionCategory === 'Flash Deals'
            ? '/flash-deals'
            : getCategoryPath(activeCollectionCategory);
        if (window.location.pathname !== colPath || window.location.hash) {
          window.history.pushState({ category: activeCollectionCategory }, '', colPath + window.location.search);
        }
      } else if (window.location.pathname !== '/' || window.location.hash) {
        window.history.pushState(null, '', '/' + window.location.search);
      }
    } catch {
      // fallback
    }
  };

  const [quickViewProduct, setQuickViewProduct] = useState<Product | null>(null);
  const [isCartOpen, setIsCartOpen] = useState(() => boot.privatePath === '/cart');
  const [isWishlistOpen, setIsWishlistOpen] = useState(() => boot.privatePath === '/wishlist');
  const [isCheckoutOpen, setIsCheckoutOpen] = useState(() => boot.privatePath === '/checkout');
  const [resumeCheckoutAfterLogin, setResumeCheckoutAfterLogin] = useState(false);
  const [directCheckoutProduct, setDirectCheckoutProduct] = useState<{
    product: Product;
    quantity: number;
    color?: string;
    size?: string;
  } | null>(null);
  const [lastPlacedOrder, setLastPlacedOrder] = useState<Order | null>(null);
  const [isTrackingOpen, setIsTrackingOpen] = useState(false);
  const [isCustomerAccountOpen, setIsCustomerAccountOpen] = useState(() =>
    Boolean(
      boot.verifyToken ||
        boot.resetToken ||
        (boot.privatePath &&
          ['/login', '/register', '/signin', '/signup', '/account', '/orders'].includes(boot.privatePath))
    )
  );
  const [trackingOrderId, setTrackingOrderId] = useState<string>('');
  const [isAdminOpen, setIsAdminOpen] = useState(() => boot.privatePath === '/admin');
  const [isMobileDrawerOpen, setIsMobileDrawerOpen] = useState(false);
  const [compareProducts, setCompareProducts] = useState<Product[]>([]);
  const [isCompareOpen, setIsCompareOpen] = useState(() => boot.privatePath === '/compare');
  const [compareToast, setCompareToast] = useState<string | null>(null);
  const [paymentReturnBanner, setPaymentReturnBanner] = useState<{
    status: 'paid' | 'pending' | 'cancelled' | 'failed' | 'invalid' | 'error';
    transactionRef?: string;
    orderId?: string;
    message?: string;
  } | null>(null);

  React.useEffect(() => {
    if (boot.privatePath !== '/payment/success' && boot.privatePath !== '/payment/cancel') {
      return;
    }
    const sp = new URLSearchParams(window.location.search);
    const rawStatus = (sp.get('status') || (boot.privatePath === '/payment/success' ? 'pending' : 'cancelled')).toLowerCase();
    const txRef = sp.get('tx') || undefined;
    const normalizedStatus =
      rawStatus === 'paid' ||
      rawStatus === 'pending' ||
      rawStatus === 'cancelled' ||
      rawStatus === 'failed' ||
      rawStatus === 'invalid' ||
      rawStatus === 'error'
        ? rawStatus
        : 'pending';

    let storedPending: { orderId?: string; transactionId?: string; paymentToken?: string } | null = null;
    try {
      const raw = sessionStorage.getItem('bx_pending_zinipay_tx');
      if (raw) storedPending = JSON.parse(raw);
    } catch {
      // ignore
    }

    setPaymentReturnBanner({
      status: normalizedStatus,
      transactionRef: txRef || storedPending?.transactionId,
      orderId: storedPending?.orderId
    });

    const targetTxId = txRef || storedPending?.transactionId;
    if (targetTxId && normalizedStatus !== 'cancelled' && normalizedStatus !== 'invalid') {
      verifyZiniPayStatus({
        transactionId: targetTxId,
        orderId: storedPending?.orderId,
        paymentToken: storedPending?.paymentToken || undefined
      })
        .then((res) => {
          const verifiedPaid = Boolean(res?.verified || res?.status === 'paid');
          setPaymentReturnBanner({
            status: verifiedPaid
              ? 'paid'
              : res?.status === 'failed'
              ? 'failed'
              : res?.status === 'cancelled'
              ? 'cancelled'
              : normalizedStatus,
            transactionRef: targetTxId,
            orderId: res?.transaction?.orderId || storedPending?.orderId,
            message: res?.reason
          });
          if (verifiedPaid && (res?.transaction?.orderId || storedPending?.orderId)) {
            const paidOrderId = res?.transaction?.orderId || storedPending?.orderId;
            setOrders((prev) =>
              prev.map((o) =>
                o.id === paidOrderId ? { ...o, paymentStatus: 'paid' } : o
              )
            );
            try {
              sessionStorage.removeItem('bx_pending_zinipay_tx');
            } catch {
              // ignore
            }
          }
        })
        .catch(() => {});
    }

    if (customerSnapshot?.customer) {
      fetchCustomerPortalSnapshot()
        .then((snapRes) => {
          if (snapRes?.snapshot) setCustomerSnapshot(snapRes.snapshot);
        })
        .catch(() => {});
    }
  }, [boot.privatePath]);

  // Deep-linking & popstate synchronization using unified routeClassifier
  React.useEffect(() => {
    const checkDeepLink = () => {
      const hash = window.location.hash;
      const rawPathname = window.location.pathname || '/';
      let decodedPathname = rawPathname;
      try {
        decodedPathname = decodeURIComponent(rawPathname);
      } catch {
        decodedPathname = rawPathname;
      }
      let pathname = normalizePathname(decodedPathname);

      // Apply active CMS/Technical SEO 301 redirect if present
      if (pathname !== '/' && cmsPublic?.redirects?.length) {
        const hit = cmsPublic.redirects.find(
          (r) => r.fromPath.toLowerCase() === pathname.toLowerCase()
        );
        if (hit) {
          pathname = hit.toPath;
          try {
            window.history.replaceState(null, '', pathname + window.location.search);
          } catch {
            // ignore
          }
        }
      }

      const lowerPath = pathname.toLowerCase();
      const route = classifyInitialRoute(pathname, hash);
      const allHydrated = cmsLoaded && seoConfigLoaded && productsLoaded && collectionsLoaded;

      if (route.kind === 'private') {
        setSelectedProductForPage(null);
        setPendingProductRoute(false);
        setPendingGenericRoute(false);
        setActiveCollectionCategory(null);
        setActiveCmsPageSlug(null);
        setActiveStaticSeoPage(null);
        setNotFoundPath(null);
        if (route.pathname === '/admin') {
          setIsAdminOpen(true);
        } else if (
          route.pathname === '/login' ||
          route.pathname === '/register' ||
          route.pathname === '/signin' ||
          route.pathname === '/signup' ||
          route.pathname === '/account' ||
          route.pathname === '/orders'
        ) {
          setIsCustomerAccountOpen(true);
        } else if (route.pathname === '/cart') {
          setIsCartOpen(true);
        } else if (route.pathname === '/checkout') {
          setIsCheckoutOpen(true);
        } else if (route.pathname === '/wishlist') {
          setIsWishlistOpen(true);
        } else if (route.pathname === '/compare') {
          setIsCompareOpen(true);
        } else if (route.pathname === '/search') {
          const sp = new URLSearchParams(window.location.search);
          const q = sp.get('q') || sp.get('search') || '';
          if (q) setSearchQuery(q);
        }
        return;
      }

      if (route.kind === 'all-products') {
        setSelectedProductForPage(null);
        setPendingProductRoute(false);
        setPendingGenericRoute(false);
        setActiveCmsPageSlug(null);
        setActiveStaticSeoPage(null);
        setNotFoundPath(null);
        setSelectedCategory('all');
        setActiveCollectionCategory('all');
        return;
      }

      if (route.kind === 'flash-deals') {
        setSelectedProductForPage(null);
        setPendingProductRoute(false);
        setPendingGenericRoute(false);
        setActiveCmsPageSlug(null);
        setActiveStaticSeoPage(null);
        setNotFoundPath(null);
        setSelectedCategory('Flash Deals');
        setActiveCollectionCategory('Flash Deals');
        return;
      }

      const matchedCmsPage = cmsPublic?.pages?.find(
        (pg) =>
          pg.slug.toLowerCase() === lowerPath ||
          (pg.slugBn && pg.slugBn.toLowerCase() === lowerPath)
      );
      if (matchedCmsPage || route.kind === 'cms' || KNOWN_CMS_PATHS.has(lowerPath)) {
        setSelectedProductForPage(null);
        setPendingProductRoute(false);
        setPendingGenericRoute(false);
        setActiveCollectionCategory(null);
        setActiveStaticSeoPage(null);
        setNotFoundPath(null);
        setActiveCmsPageSlug(matchedCmsPage ? matchedCmsPage.slug : pathname);
        return;
      }

      if (route.kind === 'collection-explicit') {
        const resolvedCol = resolveCategoryBySlug(route.slug, storeCategories, publicProducts);
        if (resolvedCol) {
          setSelectedProductForPage(null);
          setPendingProductRoute(false);
          setPendingGenericRoute(false);
          setActiveCmsPageSlug(null);
          setActiveStaticSeoPage(null);
          setNotFoundPath(null);
          setSelectedCategory(resolvedCol.name);
          setActiveCollectionCategory(resolvedCol.name);
          return;
        }
      }

      const matchedStaticSeo = publicSeoConfig?.pagesMetadata?.find(
        (pm) =>
          pm.path.toLowerCase() === lowerPath &&
          (pm.pageType === 'blog' || pm.pageType === 'landing' || pm.pageType === 'static') &&
          pm.path !== '/'
      );
      if (matchedStaticSeo) {
        setSelectedProductForPage(null);
        setPendingProductRoute(false);
        setPendingGenericRoute(false);
        setActiveCollectionCategory(null);
        setActiveCmsPageSlug(null);
        setNotFoundPath(null);
        setActiveStaticSeoPage(matchedStaticSeo);
        return;
      }

      if (route.kind === 'product') {
        const cleanCurrentPath = route.pathname.toLowerCase();
        const found = matchProductForRoute(
          publicProducts,
          route.categorySlug,
          route.productSlug,
          route.pathname
        );
        if (found) {
          setActiveCmsPageSlug(null);
          setActiveStaticSeoPage(null);
          setNotFoundPath(null);
          setSelectedProductForPage(found);
          setPendingProductRoute(false);
          setPendingGenericRoute(false);
          try {
            const canonicalCleanPath = getProductPath(
              found.category,
              found.seo?.handle || found.slug || found.name
            );
            if (route.fromHash || cleanCurrentPath !== canonicalCleanPath.toLowerCase()) {
              window.history.replaceState(
                { productId: found.id },
                '',
                canonicalCleanPath + window.location.search
              );
            }
          } catch {
            // fallback
          }
          return;
        } else if (!allHydrated) {
          setPendingProductRoute(true);
          return;
        }
      }

      if (route.kind === 'collection-or-page') {
        const resolved = resolveCategoryBySlug(route.slug, storeCategories, publicProducts);
        if (resolved) {
          setActiveCmsPageSlug(null);
          setActiveStaticSeoPage(null);
          setNotFoundPath(null);
          setPendingProductRoute(false);
          setPendingGenericRoute(false);
          if (resolved.name === 'all') {
            setSelectedProductForPage(null);
            setActiveCollectionCategory(null);
            setSelectedCategory('all');
          } else {
            setSelectedProductForPage(null);
            setSelectedCategory(resolved.name);
            setActiveCollectionCategory(resolved.name);
          }
          if (hash && parseCategoryPath(hash)) {
            try {
              const cleanCatPath = getCategoryPath(resolved.name);
              window.history.replaceState(
                { category: resolved.name },
                '',
                cleanCatPath + window.location.search
              );
            } catch {
              // fallback
            }
          }
          return;
        }
      }

      if (route.kind === 'home') {
        setSelectedProductForPage(null);
        setPendingProductRoute(false);
        setPendingGenericRoute(false);
        setActiveCollectionCategory(null);
        setActiveCmsPageSlug(null);
        setActiveStaticSeoPage(null);
        setNotFoundPath(null);
        setSelectedCategory('all');
        return;
      }

      // Unmatched deep link once catalog/CMS/SEO hydration finishes -> 404 + log
      if (
        pathname !== '/' &&
        allHydrated &&
        !lowerPath.startsWith('/cms-media/') &&
        !lowerPath.startsWith('/api/cms-media/') &&
        !lowerPath.startsWith('/assets/') &&
        !lowerPath.startsWith('/api/')
      ) {
        setSelectedProductForPage(null);
        setActiveCollectionCategory(null);
        setActiveCmsPageSlug(null);
        setActiveStaticSeoPage(null);
        setPendingProductRoute(false);
        setPendingGenericRoute(false);
        setNotFoundPath(pathname);
        if (!logged404PathsRef.current.has(pathname)) {
          logged404PathsRef.current.add(pathname);
          fetch('/api/seo/log-404', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ path: pathname, referrer: document.referrer || '' })
          }).catch(() => {});
        }
      }
    };

    checkDeepLink();
    window.addEventListener('popstate', checkDeepLink);
    window.addEventListener('hashchange', checkDeepLink);
    return () => {
      window.removeEventListener('popstate', checkDeepLink);
      window.removeEventListener('hashchange', checkDeepLink);
    };
  }, [
    publicProducts,
    storeCategories,
    cmsPublic,
    publicSeoConfig,
    cmsLoaded,
    seoConfigLoaded,
    productsLoaded,
    collectionsLoaded
  ]);

  // Fast direct product resolve for deep links when SSR bootstrap wasn't present
  React.useEffect(() => {
    if (!pendingProductRoute || selectedProductForPage) return;
    const rawPath = window.location.pathname || '/';
    const pathname = normalizePathname(rawPath);
    const parsed = parseProductPath(pathname);
    if (!parsed) {
      setPendingProductRoute(false);
      return;
    }
    let cancelled = false;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    (async () => {
      try {
        const qs = new URLSearchParams({
          slug: parsed.productSlug,
          category: parsed.categorySlug,
          path: pathname
        });
        const res = await fetch('/api/products/resolve?' + qs.toString(), {
          signal: ctrl.signal,
          cache: 'no-store'
        });
        if (cancelled) return;
        if (res.ok) {
          const data = await res.json().catch(() => null);
          const prod = data?.product;
          if (prod && prod.id) {
            setProducts((prev) =>
              prev.some((p) => p.id === prod.id)
                ? prev.map((p) => (p.id === prod.id ? { ...p, ...prod } : p))
                : [...prev, prod]
            );
            setSelectedProductForPage(prod);
            setPendingProductRoute(false);
            setPendingGenericRoute(false);
            setNotFoundPath(null);
            return;
          }
        }
        if (res.status === 404 && productsLoaded && cmsLoaded && seoConfigLoaded && collectionsLoaded) {
          setPendingProductRoute(false);
          setNotFoundPath(pathname);
        }
      } catch {
        // keep pending; full bootstrap hydration will resolve or 404
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      ctrl.abort();
    };
  }, [pendingProductRoute, selectedProductForPage, productsLoaded, cmsLoaded, seoConfigLoaded, collectionsLoaded]);

  // Keep browser document title, canonicals, robots & AEO structured data synced with active view
  React.useEffect(() => {
    const storeTitle = theme.footer?.brandName || 'BanglaXpress';
    const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';
    const lowerCurrent = currentPath.toLowerCase();
    const isPrivateView =
      isAdminOpen ||
      isCustomerAccountOpen ||
      isCartOpen ||
      isWishlistOpen ||
      isCheckoutOpen ||
      isCompareOpen ||
      PRIVATE_UTILITY_ROUTES.has(lowerCurrent);

    if (notFoundPath) {
      applyCollectionOrPageSEOMetaTags({
        title: `404 Page Not Found | ${storeTitle}`,
        description: 'The requested page could not be found on BanglaXpress.',
        path: notFoundPath,
        robots: 'noindex, nofollow',
        fallbackStoreName: storeTitle
      });
    } else if (selectedProductForPage) {
      trackMetaEcommerceEvent('ViewContent', {
        valueBDT: selectedProductForPage.price,
        currency: 'BDT',
        contentIds: [selectedProductForPage.id],
        contentName: selectedProductForPage.name
      });
    } else if (activeCollectionCategory) {
      const isAll = activeCollectionCategory === 'all';
      const isFlash = activeCollectionCategory === 'Flash Deals';
      const pageMeta = publicSeoConfig?.pagesMetadata?.find(
        (pm) => pm.path.toLowerCase() === (isFlash ? '/flash-deals' : lowerCurrent)
      );
      applyCollectionOrPageSEOMetaTags({
        title:
          pageMeta?.seoTitle ||
          (isAll
            ? `All Products | ${storeTitle}`
            : `${activeCollectionCategory} | ${storeTitle}`),
        description:
          pageMeta?.metaDescription ||
          (isAll
            ? `Explore all verified gadgets, electronics, fashion & lifestyle products at ${storeTitle} with Cash on Delivery across Bangladesh.`
            : `Shop authentic ${activeCollectionCategory} products at best price in Bangladesh with Cash on Delivery from ${storeTitle}.`),
        path: isAll ? '/all-products' : isFlash ? '/flash-deals' : getCategoryPath(activeCollectionCategory),
        schemaType: 'CollectionPage',
        breadcrumbName: isAll ? 'All Products' : activeCollectionCategory,
        robots: 'index, follow',
        fallbackStoreName: storeTitle
      });
    } else if (activeStaticSeoPage) {
      applyCollectionOrPageSEOMetaTags({
        title: activeStaticSeoPage.seoTitle || activeStaticSeoPage.entityName,
        description:
          activeStaticSeoPage.metaDescription ||
          `${activeStaticSeoPage.entityName} on ${storeTitle}.`,
        path: activeStaticSeoPage.path,
        schemaType: activeStaticSeoPage.pageType === 'blog' ? 'Article' : 'WebPage',
        breadcrumbName: activeStaticSeoPage.entityName,
        robots: `${activeStaticSeoPage.robotsIndex}, ${activeStaticSeoPage.robotsFollow}`,
        ogImage: activeStaticSeoPage.ogImage || undefined,
        fallbackStoreName: storeTitle
      });
    } else if (!activeCmsPageSlug && !pendingProductRoute && !pendingGenericRoute) {
      applySEOMetaTags(theme.seo, storeTitle);
    }

    if (isPrivateView) {
      upsertRobotsMeta('noindex, nofollow');
    }

    if (publicSeoConfig) {
      injectAeoStructuredData(publicSeoConfig, currentPath);
    }
  }, [
    notFoundPath,
    activeCollectionCategory,
    activeStaticSeoPage,
    activeCmsPageSlug,
    selectedProductForPage,
    pendingProductRoute,
    pendingGenericRoute,
    theme.seo,
    theme.footer?.brandName,
    publicSeoConfig,
    isAdminOpen,
    isCustomerAccountOpen,
    isCartOpen,
    isWishlistOpen,
    isCheckoutOpen,
    isCompareOpen
  ]);

  // Hydrate all backend store orders & full product catalog (including drafts) when Shop Admin Panel opens or admin logs in
  React.useEffect(() => {
    if (!isAdminOpen) return;
    let cancelled = false;

    const loadAdminOrdersIfAuthed = () => {
      if (!getAdminProfile()) return;
      fetchAdminStoreOrders()
        .then((res) => {
          if (!cancelled && Array.isArray(res?.orders)) {
            setOrders((prev) => {
              const serverMap = new Map(res.orders.map((o) => [o.id, o]));
              return [...res.orders, ...prev.filter((o) => !serverMap.has(o.id))];
            });
          }
        })
        .catch(() => {});
    };

    loadAdminOrdersIfAuthed();
    window.addEventListener(BX_ADMIN_AUTHENTICATED_EVENT, loadAdminOrdersIfAuthed);

    fetch('/api/products', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.products) && data.products.length > 0) {
          setProducts(data.products);
        }
      })
      .catch(() => {});

    fetch('/api/collections', { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && Array.isArray(data?.collections)) {
          setBackendCollections(data.collections);
        }
      })
      .catch(() => {});

    return () => {
      cancelled = true;
      window.removeEventListener(BX_ADMIN_AUTHENTICATED_EVENT, loadAdminOrdersIfAuthed);
    };
  }, [isAdminOpen]);

  // Compare handlers
  const handleToggleCompare = (product: Product) => {
    setCompareProducts((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      if (exists) {
        setCompareToast(
          lang === 'en'
            ? `"${product.name.slice(0, 28)}..." removed from comparison`
            : `"${product.name.slice(0, 28)}..." তুলনা তালিকা থেকে সরানো হয়েছে`
        );
        setTimeout(() => setCompareToast(null), 3000);
        return prev.filter((p) => p.id !== product.id);
      }
      if (prev.length >= 4) {
        setCompareToast(
          lang === 'en'
            ? 'You can compare up to 4 products at once. Please remove one first.'
            : 'একসাথে সর্বোচ্চ ৪টি পণ্য তুলনা করা যায়। অনুগ্রহ করে একটি বাদ দিন।'
        );
        setTimeout(() => setCompareToast(null), 3500);
        return prev;
      }
      setCompareToast(
        lang === 'en'
          ? `"${product.name.slice(0, 28)}..." added to comparison`
          : `"${product.name.slice(0, 28)}..." তুলনা তালিকায় যুক্ত হয়েছে`
      );
      setTimeout(() => setCompareToast(null), 3000);
      return [...prev, product];
    });
  };

  const handleRemoveFromCompare = (productId: string) => {
    setCompareProducts((prev) => prev.filter((p) => p.id !== productId));
  };

  const handleClearAllCompare = () => {
    setCompareProducts([]);
  };

  // Cart calculations
  const cartCount = cart.reduce((sum, item) => sum + item.quantity, 0);
  const cartTotal = cart.reduce((sum, item) => sum + item.product.price * item.quantity, 0);

  const stampCartActivity = (iso: string) => {
    try {
      localStorage.setItem(BX_CART_LAST_ACTIVITY_KEY, iso);
    } catch {
      // ignore storage failure
    }
  };

  // Cart operations
  const handleAddToCart = (product: Product, quantity = 1, color?: string, size?: string) => {
    const nowIso = new Date().toISOString();
    stampCartActivity(nowIso);
    setCart((prev) => {
      const existingIndex = prev.findIndex(
        (it) => it.product.id === product.id && it.selectedColor === color && it.selectedSize === size
      );
      if (existingIndex > -1) {
        const updated = [...prev];
        updated[existingIndex] = {
          ...updated[existingIndex],
          quantity: updated[existingIndex].quantity + quantity,
          updatedAt: nowIso
        };
        return updated;
      } else {
        return [
          ...prev,
          {
            id: `cart-${Date.now()}-${Math.random()}`,
            product,
            quantity,
            selectedColor: color || (product.colors?.[0]?.name),
            selectedSize: size || (product.sizes?.[0]),
            addedAt: nowIso,
            updatedAt: nowIso
          }
        ];
      }
    });
    trackMetaEcommerceEvent('AddToCart', {
      valueBDT: product.price * quantity,
      currency: 'BDT',
      contentIds: [product.id],
      contentName: product.name,
      numItems: quantity
    });
    setIsCartOpen(true);
  };

  const handleUpdateQuantity = (id: string, qty: number) => {
    if (qty <= 0) {
      handleRemoveFromCart(id);
      return;
    }
    const nowIso = new Date().toISOString();
    stampCartActivity(nowIso);
    setCart((prev) =>
      prev.map((it) => (it.id === id ? { ...it, quantity: qty, updatedAt: nowIso } : it))
    );
  };

  const handleRemoveFromCart = (id: string) => {
    const nowIso = new Date().toISOString();
    stampCartActivity(nowIso);
    setCart((prev) => prev.filter((it) => it.id !== id));
  };

  // Direct 1-Click Buy Now (Opens Fast Checkout with single item)
  const handleFastBuyNow = (product: Product, quantity = 1, color?: string, size?: string) => {
    setDirectCheckoutProduct({
      product,
      quantity,
      color: color || (product.colors?.[0]?.name),
      size: size || (product.sizes?.[0])
    });
    trackMetaEcommerceEvent('InitiateCheckout', {
      valueBDT: product.price * quantity,
      currency: 'BDT',
      contentIds: [product.id],
      contentName: product.name,
      numItems: quantity
    });
    setIsCheckoutOpen(true);
  };

  // Open Standard Checkout with Cart items
  const handleProceedToCartCheckout = () => {
    setDirectCheckoutProduct(null);
    trackMetaEcommerceEvent('InitiateCheckout', {
      valueBDT: cartTotal,
      currency: 'BDT',
      contentIds: cart.map((c) => c.product.id),
      numItems: cartCount
    });
    setIsCheckoutOpen(true);
  };

  // Wishlist toggle (syncs with customer backend when signed in)
  const handleToggleWishlist = (product: Product) => {
    setWishlist((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      if (exists) {
        return prev.filter((p) => p.id !== product.id);
      } else {
        return [...prev, product];
      }
    });
    if (customerSnapshot?.customer) {
      toggleCustomerWishlist(product.id)
        .then((res) => {
          if (res?.snapshot) {
            setCustomerSnapshot(res.snapshot);
          }
        })
        .catch(() => {});
    }
  };

  // Order placed handler (validates on backend first, then updates inventory, notifications & customer portal)
  const handleOrderCompleted = async (
    newOrder: Order
  ): Promise<{ order: Order; orderPaymentToken?: string }> => {
    const res = await persistStoreOrder(newOrder);
    const confirmedOrder: Order = res.order || newOrder;

    setOrders((prev) => {
      const updated = [confirmedOrder, ...prev.filter((o) => o.id !== confirmedOrder.id)];
      try {
        localStorage.setItem(ORDERS_STORAGE_KEY, JSON.stringify(updated));
      } catch (e) {
        console.error(e);
      }
      return updated;
    });

    if (customerSnapshot?.customer) {
      fetchCustomerPortalSnapshot()
        .then((snapRes) => {
          if (snapRes?.snapshot) setCustomerSnapshot(snapRes.snapshot);
        })
        .catch(() => {});
    }

    // Sync local product stockCount with server-validated deduction (unless deduplicated retry)
    if (!res.deduplicated) {
      setProducts((prev) => {
        const updatedProducts = prev.map((prod) => {
          const orderedQty = confirmedOrder.items
            .filter((it) => it.productId === prod.id)
            .reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
          if (orderedQty <= 0) return prod;
          const nextStock = Math.max(0, (prod.stockCount ?? 25) - orderedQty);
          return {
            ...prod,
            stockCount: nextStock,
            inStock: nextStock > 0,
            soldCount: (prod.soldCount || 0) + orderedQty
          };
        });
        try {
          localStorage.setItem('bx_custom_products', JSON.stringify(updatedProducts));
        } catch {
          // ignore
        }
        return updatedProducts;
      });
    }

    recordNewOrderNotification(confirmedOrder);
    trackMetaEcommerceEvent('Purchase', {
      orderId: confirmedOrder.id,
      valueBDT: confirmedOrder.total,
      currency: 'BDT',
      contentIds: confirmedOrder.items.map((it) => it.productId),
      numItems: confirmedOrder.items.reduce((sum, it) => sum + it.quantity, 0),
      userData: {
        email: confirmedOrder.customerEmail,
        phone: confirmedOrder.phone,
        firstName: confirmedOrder.customerName?.split(' ')[0],
        city: confirmedOrder.district,
        country: 'bd'
      }
    });
    if (confirmedOrder.paymentMethod !== 'zinipay') {
      setLastPlacedOrder(confirmedOrder);
    }
    // Clear cart if ordered via cart
    if (!directCheckoutProduct) {
      setCart([]);
      setAppliedCoupon(null);
    }
    setDirectCheckoutProduct(null);
    return {
      order: confirmedOrder,
      orderPaymentToken: res.orderPaymentToken
    };
  };

  // Admin order status update (restores stock on cancellation, re-deducts if un-cancelled, syncs backend DB)
  const handleUpdateOrderStatus = (orderId: string, newStatus: OrderStatus) => {
    const existingOrder = orders.find((o) => o.id === orderId);
    const wasCancelled = existingOrder?.status === 'cancelled';
    const isNowCancelled = newStatus === 'cancelled';

    setOrders((prev) =>
      prev.map((ord) => {
        if (ord.id === orderId) {
          const updatedTimeline = ord.timeline.map((step) => {
            if (step.status === newStatus) {
              return { ...step, completed: true, timestamp: 'Updated Just Now' };
            }
            return step;
          });
          return {
            ...ord,
            status: newStatus,
            timeline: updatedTimeline
          };
        }
        return ord;
      })
    );

    syncAdminOrderStatus(orderId, newStatus)
      .then(() => {
        if (customerSnapshot?.customer) {
          fetchCustomerPortalSnapshot()
            .then((snapRes) => {
              if (snapRes?.snapshot) setCustomerSnapshot(snapRes.snapshot);
            })
            .catch(() => {});
        }
      })
      .catch(() => {});

    if (existingOrder && !wasCancelled && isNowCancelled) {
      // Restore stock on cancellation
      setProducts((prev) =>
        prev.map((prod) => {
          const cancelledQty = existingOrder.items
            .filter((it) => it.productId === prod.id)
            .reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
          if (cancelledQty <= 0) return prod;
          const nextStock = (prod.stockCount ?? 0) + cancelledQty;
          return {
            ...prod,
            stockCount: nextStock,
            inStock: nextStock > 0
          };
        })
      );
      adminFetch('/api/admin/inventory/order-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: existingOrder.id,
          action: 'restore',
          items: existingOrder.items.map((it) => ({
            productId: it.productId,
            quantity: it.quantity
          }))
        })
      }).catch(() => {});
    } else if (existingOrder && wasCancelled && !isNowCancelled) {
      // Re-deduct stock if restored from cancelled
      setProducts((prev) =>
        prev.map((prod) => {
          const qty = existingOrder.items
            .filter((it) => it.productId === prod.id)
            .reduce((sum, it) => sum + (Number(it.quantity) || 0), 0);
          if (qty <= 0) return prod;
          const nextStock = Math.max(0, (prod.stockCount ?? 0) - qty);
          return {
            ...prod,
            stockCount: nextStock,
            inStock: nextStock > 0
          };
        })
      );
      adminFetch('/api/admin/inventory/order-sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          orderId: existingOrder.id,
          action: 'deduct',
          items: existingOrder.items.map((it) => ({
            productId: it.productId,
            quantity: it.quantity
          }))
        })
      }).catch(() => {});
    }
  };

  const handleUpdateOrder = (updatedOrder: Order) => {
    setOrders((prev) => prev.map((ord) => (ord.id === updatedOrder.id ? updatedOrder : ord)));
    adminFetch(`/api/admin/orders/${encodeURIComponent(updatedOrder.id)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        status: updatedOrder.status,
        paymentStatus: updatedOrder.paymentStatus,
        courierName: updatedOrder.courierName,
        trackingNumber: updatedOrder.trackingNumber,
        archived: updatedOrder.archived,
        tags: updatedOrder.tags,
        notes: updatedOrder.notes,
        timeline: updatedOrder.timeline
      })
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (data?.ok && data.order) {
          setOrders((prev) => prev.map((ord) => (ord.id === data.order.id ? data.order : ord)));
        }
      })
      .catch(() => {});
  };

  const handlePosOrderCompleted = (
    posOrder: Order,
    updatedStockByProductId?: Record<string, number>
  ) => {
    setOrders((prev) => [posOrder, ...prev.filter((o) => o.id !== posOrder.id)]);
    if (updatedStockByProductId && Object.keys(updatedStockByProductId).length > 0) {
      setProducts((prev) =>
        prev.map((prod) => {
          if (typeof updatedStockByProductId[prod.id] === 'number') {
            const nextStock = updatedStockByProductId[prod.id];
            return {
              ...prod,
              stockCount: nextStock,
              inStock: nextStock > 0
            };
          }
          return prod;
        })
      );
    }
  };

  const syncCollectionsFromApiResponse = (nextCollections?: CollectionItem[]) => {
    if (!Array.isArray(nextCollections)) return;
    setBackendCollections(nextCollections);
    try {
      localStorage.setItem('bx_collections', JSON.stringify(nextCollections));
    } catch {
      // ignore
    }
    window.dispatchEvent(
      new CustomEvent('bx_collections_updated', {
        detail: { collections: nextCollections }
      })
    );
  };

  // Admin product operations
  const handleAddNewProduct = (newProd: Product) => {
    setProducts((prev) => {
      const updatedList = [newProd, ...prev.filter((p) => p.id !== newProd.id)];
      try {
        localStorage.setItem('bx_custom_products', JSON.stringify(updatedList));
      } catch (e) {
        console.error(e);
      }
      adminFetch('/api/products/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ products: updatedList })
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (typeof data?.version === 'number') {
            bootstrapVersionRef.current = data.version;
            try {
              localStorage.setItem('bx_bootstrap_version', String(data.version));
            } catch {
              // ignore
            }
          }
          if (Array.isArray(data?.products)) {
            setProducts(data.products);
            try {
              localStorage.setItem('bx_custom_products', JSON.stringify(data.products));
            } catch {
              // ignore
            }
          }
          syncCollectionsFromApiResponse(data?.collections);
        })
        .catch(() => {});
      return updatedList;
    });
  };

  const handleUpdateProduct = (updated: Product) => {
    setProducts((prev) => {
      const updatedList = prev.map((p) => (p.id === updated.id ? updated : p));
      try {
        localStorage.setItem('bx_custom_products', JSON.stringify(updatedList));
      } catch (e) {
        console.error(e);
      }
      adminFetch(`/api/products/${encodeURIComponent(updated.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(updated)
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (typeof data?.version === 'number') {
            bootstrapVersionRef.current = data.version;
            try {
              localStorage.setItem('bx_bootstrap_version', String(data.version));
            } catch {
              // ignore
            }
          }
          if (data?.product) {
            const syncedProd = data.product as Product;
            setProducts((curr) => {
              const next = curr.map((p) => (p.id === syncedProd.id ? syncedProd : p));
              try {
                localStorage.setItem('bx_custom_products', JSON.stringify(next));
              } catch {
                // ignore
              }
              if (window.__BX_BOOTSTRAP__ && Array.isArray(window.__BX_BOOTSTRAP__.products)) {
                window.__BX_BOOTSTRAP__.products = window.__BX_BOOTSTRAP__.products.map((p) =>
                  p.id === syncedProd.id ? syncedProd : p
                );
              }
              if (window.__BX_BOOTSTRAP__?.resolvedProduct?.id === syncedProd.id) {
                window.__BX_BOOTSTRAP__.resolvedProduct = syncedProd;
              }
              return next;
            });
            setQuickViewProduct((curr) => (curr?.id === syncedProd.id ? syncedProd : curr));
            setSelectedProductForPage((curr) =>
              curr?.id === syncedProd.id ? syncedProd : curr
            );
          }
          syncCollectionsFromApiResponse(data?.collections);
        })
        .catch(() => {});
      return updatedList;
    });
    // If quickView is showing this product, update it too
    if (quickViewProduct?.id === updated.id) {
      setQuickViewProduct(updated);
    }
    // If currently viewing this product on the full-screen Product Page, update it immediately!
    setSelectedProductForPage((prev) => (prev?.id === updated.id ? updated : prev));
  };

  // Sync product already persisted via targeted backend endpoint (e.g. PATCH /api/products/:id/slug) without triggering a duplicate PUT
  const handleSyncProductStateOnly = (synced: Product) => {
    setProducts((prev) => {
      const next = prev.map((p) => (p.id === synced.id ? synced : p));
      try {
        localStorage.setItem('bx_custom_products', JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
    setQuickViewProduct((curr) => (curr?.id === synced.id ? synced : curr));
    setSelectedProductForPage((curr) => (curr?.id === synced.id ? synced : curr));
  };

  const handleDeleteProduct = (productId: string) => {
    setProducts((prev) => {
      const updatedList = prev.filter((p) => p.id !== productId);
      try {
        localStorage.setItem('bx_custom_products', JSON.stringify(updatedList));
      } catch (e) {
        console.error(e);
      }
      adminFetch(`/api/products/${encodeURIComponent(productId)}`, {
        method: 'DELETE'
      }).catch(() => {});
      return updatedList;
    });
    if (quickViewProduct?.id === productId) {
      setQuickViewProduct(null);
    }
    if (selectedProductForPage?.id === productId) {
      setSelectedProductForPage(null);
    }
  };

  const handleBulkImportProducts = (newProds: Product[], replace: boolean) => {
    const syncList = (targetList: Product[]) => {
      adminFetch('/api/products/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ products: targetList })
      })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          if (Array.isArray(data?.products)) {
            setProducts(data.products);
            try {
              localStorage.setItem('bx_custom_products', JSON.stringify(data.products));
            } catch {
              // ignore
            }
          }
          syncCollectionsFromApiResponse(data?.collections);
        })
        .catch(() => {});
    };

    if (replace) {
      setProducts(newProds);
      try {
        localStorage.setItem('bx_custom_products', JSON.stringify(newProds));
      } catch (e) {
        console.error(e);
      }
      syncList(newProds);
    } else {
      setProducts((prev) => {
        const combined = [...newProds, ...prev];
        try {
          localStorage.setItem('bx_custom_products', JSON.stringify(combined));
        } catch (e) {
          console.error(e);
        }
        syncList(combined);
        return combined;
      });
    }
  };

  const handleProductRatingUpdated = useCallback(
    (productId: string, averageRating: number, reviewCount: number) => {
      setProducts((prev) => {
        let changed = false;
        const next = prev.map((p) => {
          if (p.id !== productId) return p;
          if (p.rating === averageRating && p.reviewCount === reviewCount) return p;
          changed = true;
          return { ...p, rating: averageRating, reviewCount };
        });
        if (!changed) return prev;
        try {
          localStorage.setItem('bx_custom_products', JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
      setSelectedProductForPage((prev) =>
        prev && prev.id === productId
          ? { ...prev, rating: averageRating, reviewCount }
          : prev
      );
      setQuickViewProduct((prev) =>
        prev && prev.id === productId
          ? { ...prev, rating: averageRating, reviewCount }
          : prev
      );
    },
    []
  );

  const handleResetDefaultProducts = () => {
    import('./data/mockData')
      .then(({ PRODUCTS }) => {
        setProducts(PRODUCTS);
        try {
          localStorage.removeItem('bx_custom_products');
        } catch (e) {
          console.error(e);
        }
      })
      .catch(() => {});
    adminFetch('/api/products/reset', {
      method: 'DELETE'
    }).catch(() => {});
  };

  const [visibleCatalogLimit, setVisibleCatalogLimit] = useState(24);
  React.useEffect(() => {
    setVisibleCatalogLimit(24);
  }, [selectedCategory, searchQuery, activeTab, sortBy]);

  // Filtered & Sorted Products
  const filteredProducts = useMemo(() => {
    return publicProducts
      .filter((p) => {
        // Search filter
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          const matches =
            p.name.toLowerCase().includes(q) ||
            (p.banglaName && p.banglaName.toLowerCase().includes(q)) ||
            p.category.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q) ||
            p.tags.some((t) => t.toLowerCase().includes(q));
          if (!matches) return false;
        }

        // Category & Collection filter
        if (selectedCategory !== 'all') {
          const matchedColObj = storeCategories.find(
            (c) =>
              c.name.toLowerCase() === selectedCategory.toLowerCase() ||
              getCategorySlug(c.name) === getCategorySlug(selectedCategory)
          );
          if (!matchesCategory(p, selectedCategory, matchedColObj)) return false;
        }

        // Tab filter
        if (activeTab === 'featured' && !p.isFeatured) return false;
        if (activeTab === 'bestsellers' && p.soldCount < 200) return false;
        if (activeTab === 'trending' && !p.isTrending) return false;

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price-low') return a.price - b.price;
        if (sortBy === 'price-high') return b.price - a.price;
        if (sortBy === 'discount') return b.discountPercent - a.discountPercent;
        // Default popular: soldCount + rating
        return b.soldCount - a.soldCount;
      });
  }, [publicProducts, searchQuery, selectedCategory, storeCategories, activeTab, sortBy]);

  const scrollToFlashSale = () => {
    const el = document.getElementById('flash-sale-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  const scrollToCatalog = () => {
    const el = document.getElementById('catalog-section');
    if (el) {
      el.scrollIntoView({ behavior: 'smooth' });
    }
  };

  // Dynamic Catalog Section Renderer for CMS Block Builder
  const renderCatalogSection = () => {
    const t = TRANSLATIONS[lang];
    return (
      <section key="catalog-section" id="catalog-section" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        {/* Header & Controls Bar */}
        <div className="bg-white p-4 sm:p-5 rounded-2xl border border-gray-200 shadow-xs mb-6 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          {/* Title & Filter Tabs */}
          <div>
            <div className="flex items-center gap-2 mb-2">
              <span className="w-2.5 h-2.5 rounded-full bg-rose-600 animate-ping" />
              <h2 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
                {selectedCategory === 'all'
                  ? (lang === 'en' ? 'All Products Collection' : 'সকল পণ্যের কালেকশন')
                  : `${selectedCategory}`}
              </h2>
              <span className="text-xs font-mono font-bold px-2 py-0.5 rounded-full bg-gray-100 text-gray-700">
                {filteredProducts.length} {lang === 'en' ? 'items' : 'টি'}
              </span>
            </div>

            {/* Tabs */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'all', label: t.tabAll },
                { id: 'featured', label: t.tabFeatured },
                { id: 'bestsellers', label: t.tabBestsellers },
                { id: 'trending', label: t.tabTrending }
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-rose-600 text-white shadow-xs'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>
          </div>

          {/* Sort Dropdown */}
          <div className="flex items-center gap-3">
            <div className="flex items-center gap-1.5 text-xs text-gray-500 font-semibold">
              <ArrowUpDown className="w-3.5 h-3.5 text-gray-400" />
              <span>{t.sortBy}</span>
            </div>
            <select
              id="catalog-sort-select"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as any)}
              className="bg-gray-50 border border-gray-300 text-xs font-bold text-gray-800 py-2 px-3 rounded-xl outline-none focus:border-rose-600 cursor-pointer shadow-xs"
            >
              <option value="popular">{t.sortPopular}</option>
              <option value="discount">{t.sortDiscount}</option>
              <option value="price-low">{t.sortPriceLow}</option>
              <option value="price-high">{t.sortPriceHigh}</option>
            </select>
          </div>
        </div>

        {/* Product Grid */}
        {!productsLoaded && filteredProducts.length === 0 ? (
          <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5" aria-busy="true">
            {Array.from({ length: 8 }).map((_, idx) => (
              <div key={idx} className="bg-white rounded-2xl border border-gray-200 overflow-hidden p-3.5 space-y-3">
                <div className="w-full h-48 bg-gray-100 rounded-xl animate-pulse" />
                <div className="h-3 bg-gray-100 rounded w-1/3 animate-pulse" />
                <div className="h-4 bg-gray-200 rounded w-4/5 animate-pulse" />
                <div className="h-5 bg-gray-200 rounded w-1/2 animate-pulse" />
                <div className="grid grid-cols-2 gap-2 pt-2">
                  <div className="h-8 bg-gray-100 rounded-xl animate-pulse" />
                  <div className="h-8 bg-rose-100 rounded-xl animate-pulse" />
                </div>
              </div>
            ))}
          </div>
        ) : filteredProducts.length === 0 ? (
          <div className="bg-white rounded-2xl p-12 text-center border border-gray-200">
            <p className="text-base font-bold text-gray-800">
              {lang === 'en' ? 'Sorry, no products found' : 'দুঃখিত, কোনো প্রোডাক্ট খুঁজে পাওয়া যায়নি'}
            </p>
            <p className="text-xs text-gray-500 mt-1">
              {lang === 'en' ? 'Try searching with another category or keyword.' : 'অন্য কোনো ক্যাটাগরি বা কি-ওয়ার্ড দিয়ে পুনরায় চেষ্টা করুন।'}
            </p>
            <button
              onClick={() => {
                setSelectedCategory('all');
                setSearchQuery('');
                setActiveTab('all');
              }}
              className="mt-4 px-4 py-2 bg-rose-600 text-white text-xs font-bold rounded-xl shadow-md cursor-pointer"
            >
              {lang === 'en' ? 'View All Products' : 'সকল পণ্য দেখুন'}
            </button>
          </div>
        ) : (
          <>
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
              {filteredProducts.slice(0, visibleCatalogLimit).map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  lang={lang}
                  onSelectProduct={(p) => openProductPage(p)}
                  onAddToCart={(p) => handleAddToCart(p)}
                  onFastBuyNow={(p) => handleFastBuyNow(p)}
                  isWishlisted={wishlist.some((w) => w.id === product.id)}
                  onToggleWishlist={(p) => handleToggleWishlist(p)}
                  isCompared={compareProducts.some((c) => c.id === product.id)}
                  onToggleCompare={(p) => handleToggleCompare(p)}
                  onSelectCategory={(cat) => openCategoryPage(cat)}
                />
              ))}
            </div>
            {filteredProducts.length > visibleCatalogLimit && (
              <div className="mt-6 text-center">
                <button
                  type="button"
                  onClick={() => setVisibleCatalogLimit((prev) => prev + 24)}
                  className="px-6 py-2.5 rounded-xl bg-white border border-gray-300 hover:border-rose-500 text-xs font-bold text-gray-800 hover:text-rose-600 shadow-xs transition-all cursor-pointer"
                >
                  {lang === 'en'
                    ? `Load More Products (${filteredProducts.length - visibleCatalogLimit} remaining)`
                    : `আরও পণ্য দেখুন (আরও ${filteredProducts.length - visibleCatalogLimit}টি)`}
                </button>
              </div>
            )}
          </>
        )}
      </section>
    );
  };

  const activeSections = theme.sectionsOrder && theme.sectionsOrder.length > 0
    ? theme.sectionsOrder
    : DEFAULT_DYNAMIC_SECTIONS;

  const activeCollectionObj = useMemo(() => {
    if (!activeCollectionCategory) return null;
    const targetSlug = getCategorySlug(activeCollectionCategory);
    return (
      storeCategories.find(
        (c) =>
          c.name.toLowerCase() === activeCollectionCategory.toLowerCase() ||
          getCategorySlug(c.name) === targetSlug
      ) || null
    );
  }, [activeCollectionCategory, storeCategories]);

  return (
    <div className="min-h-screen flex flex-col bg-gray-50/70 font-sans">
      
      {/* Top Announcement Bar */}
      <TopBar
        onOpenTracking={() => setIsTrackingOpen(true)}
        onOpenAdmin={() => setIsAdminOpen(true)}
        onOpenCustomerAccount={() => setIsCustomerAccountOpen(true)}
        lang={lang}
        setLang={handleSetLang}
        announcementConfig={theme.announcementBar}
        cmsSupport={cmsPublic?.support}
        cmsAnnouncement={
          cmsPublic?.promotions?.find((p) => p.active && p.sectionType === 'announcement_bar') || null
        }
        onOpenThemeCustomizer={() => setIsAdminOpen(true)}
        customerName={customerSnapshot?.customer?.fullName || null}
      />

      {/* Main Navbar */}
      <MainNavbar
        categories={storeCategories}
        products={products}
        selectedCategory={selectedCategory}
        onSelectCategory={(cat) => openCategoryPage(cat)}
        searchQuery={searchQuery}
        setSearchQuery={setSearchQuery}
        cartCount={cartCount}
        cartTotal={cartTotal}
        wishlistCount={wishlist.length}
        compareCount={compareProducts.length}
        lang={lang}
        onSelectLanguage={handleSetLang}
        onOpenCart={() => setIsCartOpen(true)}
        onOpenWishlist={() => setIsWishlistOpen(true)}
        onOpenCompare={() => setIsCompareOpen(true)}
        onSelectProduct={(p) => openProductPage(p)}
        onToggleMobileMenu={() => setIsMobileDrawerOpen(true)}
        onGoHome={goHomePage}
      />

      {/* Category Bar */}
      <CategoryBar
        categories={storeCategories}
        selectedCategory={selectedCategory}
        lang={lang}
        cmsLinks={cmsPublic?.navigationLinks}
        onNavigateCmsPath={openCmsPath}
        onSelectCategory={(cat) => openCategoryPage(cat)}
        onScrollToFlashSale={() => {
          goHomePage();
          setTimeout(() => scrollToFlashSale(), 80);
        }}
        onOpenTracking={() => setIsTrackingOpen(true)}
      />

      {/* Main Content Area - 404 / CMS Page / SEO Blog & Static Page / Product Page / Collection Page / Home Shopfront */}
      {notFoundPath ? (
        <Suspense fallback={<CollectionOrPageSkeleton />}>
          <CmsPublicPageView
            page={null}
            unavailableSlug={notFoundPath}
            cmsPublic={cmsPublic}
            lang={lang}
            onBackToHome={goHomePage}
            onNavigatePath={openCmsPath}
          />
        </Suspense>
      ) : activeCmsPageSlug ? (
        <Suspense fallback={<CollectionOrPageSkeleton />}>
          <CmsPublicPageView
            page={
              cmsPublic?.pages?.find(
                (pg) =>
                  pg.slug.toLowerCase() === activeCmsPageSlug.toLowerCase() ||
                  (pg.slugBn && pg.slugBn.toLowerCase() === activeCmsPageSlug.toLowerCase())
              ) || null
            }
            unavailableSlug={activeCmsPageSlug}
            cmsPublic={cmsPublic}
            lang={lang}
            onBackToHome={goHomePage}
            onNavigatePath={openCmsPath}
          />
        </Suspense>
      ) : activeStaticSeoPage ? (
        <Suspense fallback={<CollectionOrPageSkeleton />}>
          <CmsPublicPageView
            page={{
              id: activeStaticSeoPage.pageKey,
              titleEn: activeStaticSeoPage.h1Heading || activeStaticSeoPage.entityName,
              titleBn: activeStaticSeoPage.h1Heading || activeStaticSeoPage.entityName,
              slug: activeStaticSeoPage.path,
              descriptionEn: activeStaticSeoPage.metaDescription,
              contentEn:
                activeStaticSeoPage.bodyContent?.trim() ||
                `<h2>${activeStaticSeoPage.h1Heading || activeStaticSeoPage.entityName}</h2><p>${
                  activeStaticSeoPage.metaDescription ||
                  `Explore ${activeStaticSeoPage.entityName} on BanglaXpress — fast nationwide delivery and authentic products.`
                }</p><p><a href="/all-products">Browse All Products →</a></p>`,
              contentBn: activeStaticSeoPage.bodyContent?.trim() || '',
              featuredImage:
                activeStaticSeoPage.ogImage || '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
              featuredImageAlt: activeStaticSeoPage.entityName,
              category: activeStaticSeoPage.pageType === 'blog' ? 'Blog & Buying Guide' : 'Information',
              templateId: 'custom_landing',
              seo: {
                seoTitleEn: activeStaticSeoPage.seoTitle || activeStaticSeoPage.entityName,
                seoTitleBn: activeStaticSeoPage.seoTitle || activeStaticSeoPage.entityName,
                metaDescriptionEn: activeStaticSeoPage.metaDescription,
                metaDescriptionBn: activeStaticSeoPage.metaDescription,
                focusKeyword: activeStaticSeoPage.focusKeyword,
                canonicalUrl: activeStaticSeoPage.canonicalUrl,
                robotsIndex: activeStaticSeoPage.robotsIndex,
                robotsFollow: activeStaticSeoPage.robotsFollow,
                ogTitle: activeStaticSeoPage.ogTitle || activeStaticSeoPage.seoTitle,
                ogDescription:
                  activeStaticSeoPage.ogDescription || activeStaticSeoPage.metaDescription,
                ogImage: activeStaticSeoPage.ogImage,
                imageAltText: activeStaticSeoPage.entityName
              },
              updatedAt: activeStaticSeoPage.updatedAt || new Date().toISOString()
            }}
            cmsPublic={cmsPublic}
            lang={lang}
            onBackToHome={goHomePage}
            onNavigatePath={openCmsPath}
          />
        </Suspense>
      ) : pendingProductRoute && !selectedProductForPage ? (
        <ProductPageSkeleton />
      ) : selectedProductForPage ? (
        <Suspense fallback={<ProductPageSkeleton />}>
          <ProductDetailPage
            product={products.find((p) => p.id === selectedProductForPage.id) || selectedProductForPage}
            lang={lang}
            onBackToStore={closeProductPage}
            onAddToCart={(p, qty, color, size) => handleAddToCart(p, qty, color, size)}
            onFastBuyNow={(p, qty, color, size) => handleFastBuyNow(p, qty, color, size)}
            isWishlisted={wishlist.some((w) => w.id === selectedProductForPage.id)}
            onToggleWishlist={(p) => handleToggleWishlist(p)}
            onSelectCategory={(cat) => openCategoryPage(cat)}
            allProducts={publicProducts}
            onSelectRelatedProduct={(rel) => openProductPage(rel)}
            isCompared={compareProducts.some((c) => c.id === selectedProductForPage.id)}
            onToggleCompare={(p) => handleToggleCompare(p)}
            onOpenCart={() => setIsCartOpen(true)}
            customerSnapshot={customerSnapshot}
            onOpenCustomerLogin={() => setIsCustomerAccountOpen(true)}
            onProductRatingUpdated={handleProductRatingUpdated}
          />
        </Suspense>
      ) : activeCollectionCategory ? (
        <Suspense fallback={<CollectionOrPageSkeleton />}>
          <CollectionPage
            categoryName={activeCollectionCategory}
            categoryObj={activeCollectionObj}
            allCategories={storeCategories}
            products={publicProducts}
            lang={lang}
            wishlist={wishlist}
            compareProducts={compareProducts}
            onBackToHome={goHomePage}
            onSelectCategory={(cat) => openCategoryPage(cat)}
            onSelectProduct={(p) => openProductPage(p)}
            onAddToCart={(p) => handleAddToCart(p)}
            onFastBuyNow={(p) => handleFastBuyNow(p)}
            onToggleWishlist={(p) => handleToggleWishlist(p)}
            onToggleCompare={(p) => handleToggleCompare(p)}
          />
        </Suspense>
      ) : pendingGenericRoute ? (
        <CollectionOrPageSkeleton />
      ) : (
        <main className="flex-1">
          {activeSections.map((sec) => {
            if (!sec.enabled) return null;
            switch (sec.type) {
              case 'hero':
                return (
                  <HeroBanner
                    key={sec.id}
                    onShopNow={scrollToCatalog}
                    onSelectCategory={(cat) => openCategoryPage(cat)}
                    heroConfig={theme.hero}
                    cmsBanners={cmsPublic?.heroBanners}
                    onNavigateCmsPath={openCmsPath}
                    categories={storeCategories}
                    lang={lang}
                  />
                );
              case 'trustBadges':
                return <TrustBadges key={sec.id} trustConfig={theme.trustBadges} lang={lang} />;
              case 'flashDeals':
                return (
                  <FlashDeals
                    key={sec.id}
                    products={publicProducts}
                    lang={lang}
                    onSelectProduct={(p) => openProductPage(p)}
                    onAddToCart={(p) => handleAddToCart(p)}
                    onFastBuyNow={(p) => handleFastBuyNow(p)}
                    flashConfig={theme.flashDeals}
                    isLoading={!productsLoaded}
                  />
                );
              case 'categoriesSection':
                return (
                  <CategoryNavGrid
                    key={sec.id}
                    categories={storeCategories}
                    title={theme.categoriesSection?.title}
                    subtitle={theme.categoriesSection?.subtitle}
                    selectedCategory={selectedCategory}
                    lang={lang}
                    onSelectCategory={(cat) => openCategoryPage(cat)}
                    isLoading={!collectionsLoaded}
                  />
                );
              case 'catalogSection':
                return renderCatalogSection();
              case 'promoBanner': {
                const cmsPromo = cmsPublic?.promotions?.find(
                  (p) => p.active && p.sectionType !== 'announcement_bar'
                );
                return (
                  <Suspense key={sec.id} fallback={null}>
                    <CustomPromoSection
                      customData={
                        cmsPromo
                          ? {
                              badge: cmsPromo.badge,
                              subtitle:
                                lang === 'en'
                                  ? cmsPromo.titleEn
                                  : cmsPromo.titleBn || cmsPromo.titleEn,
                              description:
                                lang === 'en'
                                  ? cmsPromo.subtitleEn
                                  : cmsPromo.subtitleBn || cmsPromo.subtitleEn,
                              buttonText:
                                lang === 'en'
                                  ? cmsPromo.ctaTextEn
                                  : cmsPromo.ctaTextBn || cmsPromo.ctaTextEn,
                              bgGradient: cmsPromo.bgGradient
                            }
                          : sec.customData || {
                              badge: theme.promoBanner.badge,
                              subtitle: theme.promoBanner.title,
                              description: theme.promoBanner.subtitle,
                              buttonText: theme.promoBanner.buttonText,
                              bgGradient: theme.promoBanner.bgGradient
                            }
                      }
                      onAction={() => {
                        if (cmsPromo?.ctaUrl && cmsPromo.ctaUrl !== '/') {
                          openCmsPath(cmsPromo.ctaUrl);
                        } else {
                          scrollToCatalog();
                        }
                      }}
                    />
                  </Suspense>
                );
              }
              case 'reviewsSection':
                return (
                  <Suspense key={sec.id} fallback={null}>
                    <CustomerReviews />
                  </Suspense>
                );
              case 'featureGrid':
                return (
                  <Suspense key={sec.id} fallback={null}>
                    <FeatureGridSection customData={sec.customData} />
                  </Suspense>
                );
              case 'faqAccordion':
                return (
                  <Suspense key={sec.id} fallback={null}>
                    <FaqAccordionSection customData={sec.customData} />
                  </Suspense>
                );
              case 'videoBanner':
                return (
                  <Suspense key={sec.id} fallback={null}>
                    <VideoBannerSection
                      customData={sec.customData}
                      onShopNow={scrollToCatalog}
                    />
                  </Suspense>
                );
              case 'newsletter':
                return (
                  <Suspense key={sec.id} fallback={null}>
                    <NewsletterSection customData={sec.customData} />
                  </Suspense>
                );
              default:
                return null;
            }
          })}
        </main>
      )}

      {/* Rich Footer */}
      <Footer
        categories={storeCategories}
        onOpenTracking={() => setIsTrackingOpen(true)}
        onSelectCategory={(cat) => openCategoryPage(cat)}
        onOpenAdmin={() => setIsAdminOpen(true)}
        footerConfig={theme.footer}
        cmsPublic={cmsPublic}
        onNavigateCmsPath={openCmsPath}
        lang={lang}
      />

      {/* Floating Call & WhatsApp Buttons */}
      <FloatingHotline
        cartCount={cartCount}
        onOpenCart={() => setIsCartOpen(true)}
        lang={lang}
      />

      {/* Quick View Modal */}
      {quickViewProduct && (
        <Suspense fallback={null}>
          <ProductQuickViewModal
            product={quickViewProduct}
            onClose={() => setQuickViewProduct(null)}
            onAddToCart={(p, qty, color, size) => handleAddToCart(p, qty, color, size)}
            onFastBuyNow={(p, qty, color, size) => handleFastBuyNow(p, qty, color, size)}
            isWishlisted={wishlist.some((w) => w.id === quickViewProduct.id)}
            onToggleWishlist={(p) => handleToggleWishlist(p)}
            lang={lang}
            customerSnapshot={customerSnapshot}
            onOpenCustomerLogin={() => setIsCustomerAccountOpen(true)}
            onProductRatingUpdated={handleProductRatingUpdated}
            onSelectCategory={(cat) => {
              setQuickViewProduct(null);
              openCategoryPage(cat);
            }}
          />
        </Suspense>
      )}

      {/* Cart Drawer */}
      {isCartOpen && (
        <Suspense fallback={null}>
          <CartDrawer
            isOpen={isCartOpen}
            onClose={() => setIsCartOpen(false)}
            cartItems={cart}
            onUpdateQuantity={handleUpdateQuantity}
            onRemoveItem={handleRemoveFromCart}
            onProceedToCheckout={handleProceedToCartCheckout}
            appliedCoupon={appliedCoupon}
            onApplyCoupon={(c) => setAppliedCoupon(c)}
            coupons={coupons}
            lang={lang}
          />
        </Suspense>
      )}

      {/* Wishlist Drawer */}
      {isWishlistOpen && (
        <Suspense fallback={null}>
          <WishlistDrawer
            isOpen={isWishlistOpen}
            onClose={() => setIsWishlistOpen(false)}
            wishlist={wishlist}
            onRemoveFromWishlist={(id) => {
              const matched = wishlist.find((p) => p.id === id);
              if (matched) {
                handleToggleWishlist(matched);
              } else {
                setWishlist((prev) => prev.filter((p) => p.id !== id));
              }
            }}
            onAddToCart={(p) => handleAddToCart(p)}
            onFastBuyNow={(p) => handleFastBuyNow(p)}
            onAddAllToCart={(productsToAdd) => {
              productsToAdd.forEach((p) => handleAddToCart(p, 1));
              setIsWishlistOpen(false);
              setIsCartOpen(true);
            }}
            lang={lang}
          />
        </Suspense>
      )}

      {/* Fast 1-Click Checkout Modal */}
      {isCheckoutOpen && (
        <Suspense fallback={null}>
          <FastCheckoutModal
            isOpen={isCheckoutOpen}
            onClose={() => setIsCheckoutOpen(false)}
            cartItems={cart}
            directProduct={directCheckoutProduct}
            appliedCoupon={appliedCoupon}
            coupons={coupons}
            lang={lang}
            customerSnapshot={customerSnapshot}
            onRequestLogin={() => {
              setResumeCheckoutAfterLogin(true);
              setIsCheckoutOpen(false);
              setIsCustomerAccountOpen(true);
            }}
            onSavedAddressCreated={(updatedSnap) => setCustomerSnapshot(updatedSnap)}
            onSessionExpired={() => {
              setCustomerInMemoryToken(null);
              setCustomerSnapshot(null);
            }}
            onOrderCompleted={handleOrderCompleted}
          />
        </Suspense>
      )}

      {/* Order Confirmation Receipt Modal */}
      {lastPlacedOrder && (
        <Suspense fallback={null}>
          <OrderConfirmationModal
            order={lastPlacedOrder}
            onClose={() => setLastPlacedOrder(null)}
            lang={lang}
            onTrackOrder={(orderId) => {
              setTrackingOrderId(orderId);
              setIsTrackingOpen(true);
            }}
          />
        </Suspense>
      )}

      {/* Order Tracking Modal */}
      {isTrackingOpen && (
        <Suspense fallback={null}>
          <OrderTrackingModal
            isOpen={isTrackingOpen}
            onClose={() => {
              setIsTrackingOpen(false);
              setTrackingOrderId('');
            }}
            orders={orders}
            initialOrderId={trackingOrderId}
            lang={lang}
          />
        </Suspense>
      )}

      {/* Customer Account & Login Modal */}
      {isCustomerAccountOpen && (
        <Suspense fallback={null}>
          <CustomerAccountModal
            isOpen={isCustomerAccountOpen}
            onClose={() => {
              setIsCustomerAccountOpen(false);
              if (resumeCheckoutAfterLogin) {
                setResumeCheckoutAfterLogin(false);
                setIsCheckoutOpen(true);
              }
            }}
            lang={lang}
            snapshot={customerSnapshot}
            onSnapshotChange={(nextSnap) => {
              setCustomerSnapshot(nextSnap);
              if (resumeCheckoutAfterLogin && nextSnap?.customer) {
                setResumeCheckoutAfterLogin(false);
                setIsCustomerAccountOpen(false);
                setIsCheckoutOpen(true);
              }
            }}
            allProducts={publicProducts}
            onSelectProduct={(p) => openProductPage(p)}
            onToggleWishlist={(p) => handleToggleWishlist(p)}
            onAddToCart={(p) => handleAddToCart(p, 1)}
            initialVerifyToken={urlVerifyToken}
            initialResetToken={urlResetToken}
            onClearUrlTokens={() => {
              setUrlVerifyToken(null);
              setUrlResetToken(null);
              try {
                const url = new URL(window.location.href);
                url.searchParams.delete('verify_token');
                url.searchParams.delete('reset_token');
                window.history.replaceState(null, '', url.pathname + url.search);
              } catch {
                // ignore
              }
            }}
            onOrderCancelled={(cancelledOrder) => {
              setOrders((prev) =>
                prev.map((o) => (o.id === cancelledOrder.id ? cancelledOrder : o))
              );
            }}
          />
        </Suspense>
      )}

      {/* Shopify Merchant & Fulfillment Admin Panel Modal */}
      {isAdminOpen && (
        <ErrorBoundary
          fallbackTitle="Shop Admin Panel encountered an error"
          onClose={() => setIsAdminOpen(false)}
        >
          <Suspense
            fallback={
              <div className="fixed inset-0 z-50 bg-[#f6f6f7] flex items-center justify-center p-4">
                <div className="bg-white border border-gray-200 rounded-2xl shadow-lg px-6 py-5 flex items-center gap-3 text-xs font-bold text-gray-800">
                  <span className="w-4 h-4 border-2 border-rose-600 border-t-transparent rounded-full animate-spin" />
                  <span>Loading Shop Admin Panel...</span>
                </div>
              </div>
            }
          >
            <AdminPanelModal
              isOpen={isAdminOpen}
              onClose={() => setIsAdminOpen(false)}
              orders={orders}
              onUpdateOrderStatus={handleUpdateOrderStatus}
              onUpdateOrder={handleUpdateOrder}
              onPosOrderCompleted={handlePosOrderCompleted}
              products={products}
              onAddNewProduct={handleAddNewProduct}
              onUpdateProduct={handleUpdateProduct}
              onSyncProductState={handleSyncProductStateOnly}
              onProductRatingUpdated={handleProductRatingUpdated}
              onDeleteProduct={handleDeleteProduct}
              onResetDefaultProducts={handleResetDefaultProducts}
              onBulkImportProducts={handleBulkImportProducts}
              themeConfig={theme}
              onSaveTheme={handleSaveTheme}
              onPersistFooter={handlePersistFooter}
              coupons={coupons}
              onAddCoupon={handleAddCoupon}
              onUpdateCoupon={handleUpdateCoupon}
              onDeleteCoupon={handleDeleteCoupon}
              storefrontCart={cart}
              onSelectCategory={(cat) => {
                setIsAdminOpen(false);
                openCategoryPage(cat);
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}

      {/* Mobile Drawer */}
      {isMobileDrawerOpen && (
        <Suspense fallback={null}>
          <MobileDrawer
            isOpen={isMobileDrawerOpen}
            onClose={() => setIsMobileDrawerOpen(false)}
            categories={storeCategories}
            onSelectCategory={(cat) => openCategoryPage(cat)}
            onOpenTracking={() => setIsTrackingOpen(true)}
            onOpenAdmin={() => setIsAdminOpen(true)}
            onOpenCustomerAccount={() => setIsCustomerAccountOpen(true)}
            customerName={customerSnapshot?.customer?.fullName || null}
            onScrollToFlash={() => {
              goHomePage();
              setTimeout(() => scrollToFlashSale(), 80);
            }}
            compareCount={compareProducts.length}
            onOpenCompare={() => setIsCompareOpen(true)}
            lang={lang}
            onSelectLanguage={handleSetLang}
          />
        </Suspense>
      )}

      {/* Product Compare Modal */}
      {isCompareOpen && (
        <Suspense fallback={null}>
          <ProductCompareModal
            isOpen={isCompareOpen}
            onClose={() => setIsCompareOpen(false)}
            compareProducts={compareProducts}
            onRemoveProduct={handleRemoveFromCompare}
            onClearAll={handleClearAllCompare}
            onAddToCart={(p) => handleAddToCart(p)}
            onFastBuyNow={(p) => handleFastBuyNow(p)}
            lang={lang}
            onSelectProduct={(p) => {
              setIsCompareOpen(false);
              openProductPage(p);
            }}
          />
        </Suspense>
      )}

      {/* Compare Floating Dock Bar */}
      <CompareFloatingBar
        compareProducts={compareProducts}
        onOpenCompareModal={() => setIsCompareOpen(true)}
        onRemoveProduct={handleRemoveFromCompare}
        onClearAll={handleClearAllCompare}
        lang={lang}
      />

      {/* Compare Toast Notification */}
      {compareToast && (
        <div
          id="compare-notification-toast"
          className="fixed bottom-20 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white text-xs px-4 py-2.5 rounded-full shadow-2xl border border-slate-700 flex items-center gap-2 animate-in fade-in slide-in-from-bottom-2 duration-200"
        >
          <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
          <span>{compareToast}</span>
        </div>
      )}

      {/* Shared Wishlist Notification Banner */}
      {sharedWishlistNotification && (
        <div
          id="shared-wishlist-notification-banner"
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 bg-slate-900 text-white px-5 py-3 rounded-2xl shadow-2xl border border-slate-700 flex items-center gap-3 animate-in slide-in-from-bottom duration-300 max-w-md w-[92vw]"
        >
          <div className="w-9 h-9 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-xs">
            <Heart className="w-4.5 h-4.5 fill-white" />
          </div>
          <div className="text-xs flex-1 min-w-0">
            <p className="font-bold truncate text-rose-300">
              {lang === 'en'
                ? `Friend's Shared Wishlist (${sharedWishlistNotification.count} items)`
                : `বন্ধুর শেয়ারকৃত উইশলিস্ট (${sharedWishlistNotification.count} টি পণ্য)`}
            </p>
            <p className="text-gray-300 text-[11px] truncate">
              {lang === 'en' ? 'Loaded into your wishlist.' : 'পণ্যগুলো আপনার তালিকায় যুক্ত করা হয়েছে।'}
            </p>
          </div>
          <button
            type="button"
            onClick={() => setIsWishlistOpen(true)}
            className="px-3 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs shrink-0 cursor-pointer transition-colors shadow-xs"
          >
            {lang === 'en' ? 'View' : 'দেখুন'}
          </button>
          <button
            type="button"
            onClick={() => setSharedWishlistNotification(null)}
            className="p-1 text-gray-400 hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ZiNi Pay Return / Cancel Verification Banner */}
      {paymentReturnBanner && (
        <div
          id="zinipay-return-banner"
          className={`fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-3.5 rounded-2xl shadow-2xl border flex items-center gap-3 max-w-lg w-[92vw] ${
            paymentReturnBanner.status === 'paid'
              ? 'bg-emerald-950 text-white border-emerald-700'
              : paymentReturnBanner.status === 'pending'
              ? 'bg-amber-950 text-white border-amber-700'
              : 'bg-slate-900 text-white border-rose-700'
          }`}
        >
          <div className="text-xs flex-1 min-w-0">
            <p className="font-bold">
              {paymentReturnBanner.status === 'paid'
                ? lang === 'en'
                  ? 'Payment Verified & Confirmed!'
                  : 'আপনার অনলাইন পেমেন্ট সফলভাবে সম্পন্ন হয়েছে!'
                : paymentReturnBanner.status === 'pending'
                ? lang === 'en'
                  ? 'Payment Verification Pending'
                  : 'পেমেন্ট ভেরিফিকেশন প্রক্রিয়াধীন রয়েছে'
                : paymentReturnBanner.status === 'cancelled'
                ? lang === 'en'
                  ? 'Payment Cancelled — Order Remains Unpaid'
                  : 'পেমেন্ট বাতিল করা হয়েছে — অর্ডারটি Unpaid অবস্থায় সংরক্ষিত আছে'
                : lang === 'en'
                ? 'Payment Could Not Be Verified'
                : 'পেমেন্ট ভেরিফাই করা যায়নি'}
            </p>
            <p className="text-[11px] opacity-85 truncate mt-0.5">
              {[
                paymentReturnBanner.orderId ? `Order #${paymentReturnBanner.orderId}` : '',
                paymentReturnBanner.transactionRef ? `Ref: ${paymentReturnBanner.transactionRef}` : '',
                paymentReturnBanner.message || ''
              ]
                .filter(Boolean)
                .join(' · ')}
            </p>
          </div>
          {paymentReturnBanner.orderId && (
            <button
              type="button"
              onClick={() => {
                setTrackingOrderId(paymentReturnBanner.orderId!);
                setIsTrackingOpen(true);
              }}
              className="px-3 py-1.5 rounded-xl bg-white/15 hover:bg-white/25 text-white font-bold text-xs shrink-0 cursor-pointer transition-colors"
            >
              {lang === 'en' ? 'View Order' : 'অর্ডার দেখুন'}
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              setPaymentReturnBanner(null);
              if (
                typeof window !== 'undefined' &&
                (window.location.pathname.startsWith('/payment/success') ||
                  window.location.pathname.startsWith('/payment/cancel'))
              ) {
                try {
                  window.history.replaceState(null, '', '/');
                } catch {
                  // ignore
                }
              }
            }}
            className="p-1 text-white/70 hover:text-white cursor-pointer"
            aria-label="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Privacy Consent Banner (only shown when Meta Pixel is enabled and user consent is required) */}
      {publicSeoConfig?.metaPixel?.enabled &&
        publicSeoConfig.metaPixel.pixelId &&
        publicSeoConfig.metaPixel.requireUserConsent &&
        trackingConsent === 'unset' && (
          <div className="fixed bottom-4 right-4 z-50 max-w-md w-[92vw] bg-slate-900 text-white rounded-2xl shadow-2xl border border-slate-700 p-4 flex flex-col gap-3">
            <p className="text-xs text-slate-200 leading-relaxed">
              {publicSeoConfig.metaPixel.consentBannerText}
            </p>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => {
                  setTrackingConsentStatus('denied');
                  setTrackingConsent('denied');
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold cursor-pointer transition-colors"
              >
                Decline
              </button>
              <button
                type="button"
                onClick={() => {
                  setTrackingConsentStatus('granted');
                  setTrackingConsent('granted');
                  trackMetaEcommerceEvent('PageView');
                }}
                className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold cursor-pointer transition-colors"
              >
                Accept Cookies
              </button>
            </div>
          </div>
        )}

    </div>
  );
}
