import type { Coupon, Product, ThemeConfig } from '../types.ts';
import type { CollectionItem } from '../data/mockData.ts';
import type { CmsPublicStorefrontPayload } from '../types/cms.ts';
import type { PublicSeoPixelConfig } from './metaPixelTracker.ts';
import { getCategorySlug, getProductSlug, parseCategoryPath, parseProductPath } from './productUrl.ts';

export interface PublicStoreConfigSnapshot {
  storeName: string;
  storeEmail: string;
  storePhone: string;
  whatsappNumber: string;
  storeAddress: string;
  deliveryInsideDhaka: number;
  deliveryDhakaSuburbs?: number;
  deliveryOutsideDhaka: number;
  freeShippingThreshold: number;
  estimatedDeliveryDhaka: string;
  estimatedDeliveryNationwide: string;
  codEnabled: boolean;
  codMaxLimit: number;
  bkashEnabled: boolean;
  bkashMerchantNo: string;
  nagadEnabled: boolean;
  nagadMerchantNo: string;
  sslEnabled: boolean;
  ziniPayEnabled?: boolean;
  customGateways: Array<{
    id: string;
    name: string;
    type: string;
    accountNumber: string;
    instructions: string;
    feePercent: number;
    logoColor: string;
    supportedCurrencies: string[];
  }>;
  refundPolicy?: string;
  privacyPolicy?: string;
  termsPolicy?: string;
  shippingPolicy?: string;
}

export interface StorefrontBootstrapPayload {
  version?: number;
  primaryDomain?: string;
  products?: Product[];
  productsPartial?: boolean;
  collections?: CollectionItem[];
  cmsPublic?: CmsPublicStorefrontPayload;
  seoPublic?: PublicSeoPixelConfig;
  footerConfig?: Partial<ThemeConfig['footer']>;
  themeConfig?: Partial<ThemeConfig>;
  storePublicConfig?: PublicStoreConfigSnapshot;
  vendorPaymentRules?: Array<{
    vendorName: string;
    bkashEnabled: boolean;
    nagadEnabled: boolean;
    codEnabled: boolean;
    customBkashNumber?: string;
    customNagadNumber?: string;
    paymentNote?: string;
    updatedAt?: string;
  }>;
  coupons?: Coupon[];
  resolvedProduct?: Product | null;
  resolvedCollectionName?: string | null;
  resolvedCmsSlug?: string | null;
  resolvedStaticSeoPath?: string | null;
  notFoundPath?: string | null;
}

declare global {
  interface Window {
    __BX_BOOTSTRAP__?: StorefrontBootstrapPayload;
    __BX_BOOTSTRAP_PROMISE__?: Promise<StorefrontBootstrapPayload | null>;
  }
}

export const PRIVATE_UTILITY_ROUTES = new Set([
  '/admin',
  '/login',
  '/register',
  '/signin',
  '/signup',
  '/account',
  '/orders',
  '/cart',
  '/checkout',
  '/wishlist',
  '/compare',
  '/search',
  '/payment/success',
  '/payment/cancel'
]);

export const KNOWN_CMS_PATHS = new Set([
  '/about-us',
  '/return-policy',
  '/terms',
  '/terms-and-conditions',
  '/privacy-policy',
  '/delivery-guide',
  '/contact-us',
  '/faq'
]);

export type InitialRouteClassification =
  | { kind: 'home' }
  | { kind: 'private'; pathname: string }
  | { kind: 'all-products' }
  | { kind: 'flash-deals' }
  | { kind: 'cms'; pathname: string }
  | { kind: 'static-seo'; pathname: string }
  | { kind: 'collection-explicit'; slug: string; pathname: string }
  | { kind: 'collection-or-page'; slug: string; pathname: string }
  | { kind: 'product'; categorySlug: string; productSlug: string; pathname: string; fromHash: boolean };

export function normalizePathname(rawPathname: string): string {
  const pathOnly = (rawPathname || '/').split(/[?#]/)[0] || '/';
  return pathOnly.length > 1 ? pathOnly.replace(/\/+$/, '') : '/';
}

export function classifyInitialRoute(rawPathname: string, rawHash = ''): InitialRouteClassification {
  const pathname = normalizePathname(rawPathname);
  const lower = pathname.toLowerCase();

  if (lower === '/' && !rawHash) {
    return { kind: 'home' };
  }

  if (PRIVATE_UTILITY_ROUTES.has(lower)) {
    return { kind: 'private', pathname: lower };
  }

  if (lower === '/all-products' || lower === '/collections') {
    return { kind: 'all-products' };
  }

  if (lower === '/flash-deals') {
    return { kind: 'flash-deals' };
  }

  if (KNOWN_CMS_PATHS.has(lower)) {
    return { kind: 'cms', pathname };
  }

  if (lower.startsWith('/collections/')) {
    const slug = pathname.slice('/collections/'.length).replace(/\/+$/, '');
    return { kind: 'collection-explicit', slug, pathname };
  }

  if (lower.startsWith('/blog/') || lower === '/blog') {
    return { kind: 'static-seo', pathname };
  }

  if (
    lower.startsWith('/assets/') ||
    lower.startsWith('/cms-media/') ||
    lower.startsWith('/api/') ||
    lower.startsWith('/api/cms-media/')
  ) {
    return { kind: 'home' };
  }

  const pathSegments = pathname.split('/').filter(Boolean);
  if (pathSegments.length >= 2) {
    const parsed = parseProductPath(pathname);
    if (parsed) {
      return {
        kind: 'product',
        categorySlug: parsed.categorySlug,
        productSlug: parsed.productSlug,
        pathname,
        fromHash: false
      };
    }
  }

  if (pathSegments.length === 1) {
    const catSlug = parseCategoryPath(pathname);
    if (catSlug) {
      return { kind: 'collection-or-page', slug: catSlug, pathname };
    }
  }

  if (pathname === '/' && rawHash) {
    const hashParsedProduct = parseProductPath(rawHash);
    if (hashParsedProduct) {
      return {
        kind: 'product',
        categorySlug: hashParsedProduct.categorySlug,
        productSlug: hashParsedProduct.productSlug,
        pathname: `/${hashParsedProduct.categorySlug}/${hashParsedProduct.productSlug}`,
        fromHash: true
      };
    }
    const hashCat = parseCategoryPath(rawHash);
    if (hashCat) {
      return { kind: 'collection-or-page', slug: hashCat, pathname: `/${hashCat}` };
    }
  }

  return { kind: 'home' };
}

export function isPublicProduct(prod: Partial<Product> | null | undefined): boolean {
  if (!prod || typeof prod !== 'object') return false;
  return (
    prod.status !== 'draft' &&
    prod.status !== 'archived' &&
    prod.dropshipApprovalStatus !== 'draft' &&
    prod.dropshipApprovalStatus !== 'pending_approval'
  );
}

export function matchProductForRoute(
  list: Product[],
  categorySlug: string,
  productSlug: string,
  pathname: string
): Product | null {
  const cleanCurrentPath = pathname.length > 1 ? pathname.replace(/\/+$/, '').toLowerCase() : pathname.toLowerCase();
  const targetCat = (categorySlug || '').toLowerCase();
  const targetSlug = (productSlug || '').toLowerCase();

  for (const prod of list) {
    if (!isPublicProduct(prod)) continue;
    const catMatch =
      getCategorySlug(prod.category) === targetCat ||
      targetCat === 'products' ||
      targetCat === 'product' ||
      targetCat === 'all';
    const prodSlug = getProductSlug(prod.seo?.handle || prod.slug || prod.name);
    if ((catMatch && prodSlug === targetSlug) || prodSlug === targetSlug || String(prod.id).toLowerCase() === targetSlug) {
      return prod;
    }
    if (
      Array.isArray(prod.previousPaths) &&
      prod.previousPaths.some((pp) => String(pp).replace(/\/+$/, '').toLowerCase() === cleanCurrentPath)
    ) {
      return prod;
    }
    if (
      Array.isArray(prod.previousSlugs) &&
      prod.previousSlugs.some((ps) => String(ps).toLowerCase() === targetSlug)
    ) {
      return prod;
    }
  }
  return null;
}
