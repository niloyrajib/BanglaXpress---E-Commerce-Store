/**
 * Product URL Slug Validation & Collision Detection Utilities for BanglaXpress
 */

export function slugifyUnicodeSegment(text: string): string {
  if (!text) return '';
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/&/g, '-and-')
    .replace(/['"“”‘’`]/g, '')
    .replace(/[^\w\u0980-\u09FF-]+/g, '-')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
}

export function suggestProductSlugFromTitle(title: string): string {
  return slugifyUnicodeSegment(title || 'product');
}

export interface SlugFormatResult {
  valid: boolean;
  normalizedSlug: string;
  formattedSuggestion: string;
  error?: string;
}

const RESERVED_SLUGS = new Set([
  'admin',
  'login',
  'register',
  'signin',
  'signup',
  'account',
  'orders',
  'cart',
  'checkout',
  'wishlist',
  'compare',
  'search',
  'api',
  'assets',
  'collections',
  'all-products',
  'flash-deals',
  'about-us',
  'return-policy',
  'terms',
  'privacy-policy',
  'delivery-guide',
  'contact-us',
  'faq'
]);

export function validateProductSlugFormat(slugInput: string): SlugFormatResult {
  const normalized = slugifyUnicodeSegment(slugInput);
  if (!normalized) {
    return {
      valid: false,
      normalizedSlug: '',
      formattedSuggestion: 'product-handle',
      error: 'URL handle cannot be empty.'
    };
  }

  if (RESERVED_SLUGS.has(normalized)) {
    return {
      valid: false,
      normalizedSlug: normalized,
      formattedSuggestion: `${normalized}-item`,
      error: `"${normalized}" is a reserved system URL and cannot be used as a product handle.`
    };
  }

  if (normalized.length > 120) {
    const truncated = normalized.slice(0, 120).replace(/-+$/, '');
    return {
      valid: false,
      normalizedSlug: truncated,
      formattedSuggestion: truncated,
      error: 'URL handle cannot exceed 120 characters.'
    };
  }

  return {
    valid: true,
    normalizedSlug: normalized,
    formattedSuggestion: normalized
  };
}

export interface SlugCollisionCheckParams {
  slug: string;
  category: string;
  excludeProductId?: string;
  products: Array<{ id: string; category: string; slug?: string; seo?: { handle?: string }; name?: string; previousSlugs?: string[]; previousPaths?: string[] }>;
  redirects?: Array<{ fromPath: string; enabled: boolean }>;
  cmsPages?: Array<{ slug: string; slugBn?: string }>;
}

export interface SlugCollisionResult {
  unique: boolean;
  error?: string;
}

export function checkProductSlugCollision(params: SlugCollisionCheckParams): SlugCollisionResult {
  const targetSlug = slugifyUnicodeSegment(params.slug);
  const targetCat = slugifyUnicodeSegment(params.category || 'products');
  const targetPath = `/${targetCat}/${targetSlug}`;

  // Check CMS pages
  if (Array.isArray(params.cmsPages)) {
    const hitsCms = params.cmsPages.some((p) => {
      const pSlug = (p.slug || '').toLowerCase().replace(/^\/+/, '');
      const pSlugBn = (p.slugBn || '').toLowerCase().replace(/^\/+/, '');
      return pSlug === targetSlug || pSlugBn === targetSlug || pSlug === `/${targetSlug}` || `/${pSlug}` === targetPath;
    });
    if (hitsCms) {
      return { unique: false, error: `URL handle "${targetSlug}" conflicts with an existing CMS page URL.` };
    }
  }

  // Check active redirects
  if (Array.isArray(params.redirects)) {
    const hitsRedirect = params.redirects.some(
      (r) => r.enabled && r.fromPath.toLowerCase().replace(/\/+$/, '') === targetPath.toLowerCase()
    );
    if (hitsRedirect) {
      return { unique: false, error: `URL handle "${targetSlug}" matches an active redirect source path.` };
    }
  }

  // Check existing products
  if (Array.isArray(params.products)) {
    const collision = params.products.some((p) => {
      if (params.excludeProductId && p.id === params.excludeProductId) return false;
      const pSlug = slugifyUnicodeSegment(p.seo?.handle || p.slug || p.name || p.id);
      const pCat = slugifyUnicodeSegment(p.category || 'products');
      const pPath = `/${pCat}/${pSlug}`;

      if (pPath.toLowerCase() === targetPath.toLowerCase()) return true;
      if (pSlug === targetSlug && pCat === targetCat) return true;

      // Check previous slugs or previous paths history
      if (Array.isArray(p.previousSlugs) && p.previousSlugs.some((ps) => slugifyUnicodeSegment(ps) === targetSlug)) {
        return true;
      }
      if (Array.isArray(p.previousPaths) && p.previousPaths.some((pp) => pp.toLowerCase().replace(/\/+$/, '') === targetPath.toLowerCase())) {
        return true;
      }
      return false;
    });

    if (collision) {
      return { unique: false, error: `URL handle "${targetSlug}" in category "${params.category}" is already in use by another product.` };
    }
  }

  return { unique: true };
}
