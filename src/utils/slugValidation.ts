/**
 * Shared Product Handle / Slug Normalization, Auto-Suggestion & Validation
 * Pure TypeScript module (no DOM/browser globals) shared by Admin Product Editor & Express API.
 */

export const MAX_PRODUCT_SLUG_LENGTH = 140;
export const AUTO_SUGGEST_MAX_LENGTH = 85;

export const DUPLICATE_SLUG_ERROR =
  'This URL handle is already in use. Please choose another unique handle.';

export const RESERVED_PRODUCT_SLUGS = new Set<string>([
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
  'cms-media',
  'collections',
  'collection',
  'all-products',
  'flash-deals',
  'about-us',
  'contact-us',
  'return-policy',
  'terms',
  'privacy-policy',
  'delivery-guide',
  'delivery-and-returns',
  'faq',
  'blog',
  'products',
  'product',
  'category',
  'categories',
  'brands',
  'brand',
  'sitemap.xml',
  'sitemap-products.xml',
  'sitemap-collections.xml',
  'sitemap-pages.xml',
  'sitemap-blogs.xml',
  'robots.txt',
  'index.html',
  'favicon.ico',
  'favicon.svg',
  'manifest.json',
  'site.webmanifest',
  'null',
  'undefined',
  'new',
  'edit',
  'create',
  'delete'
]);

const SUGGEST_STOP_WORDS = new Set([
  'for',
  'with',
  'and',
  'the',
  'in',
  'on',
  'of',
  'to',
  'a',
  'an',
  'by',
  'at',
  'from'
]);

/**
 * Converts any string (English or Bangla Unicode) into a clean, single-segment URL slug.
 */
export function slugifyUnicodeSegment(value: string): string {
  if (!value) return '';
  return value
    .toString()
    .normalize('NFC')
    .toLowerCase()
    .trim()
    .replace(/&/g, '-and-')
    .replace(/['"“”‘’`]/g, '')
    .replace(/[^a-z0-9\u0980-\u09FF-]+/g, '-')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
}

/**
 * Generates an SEO-friendly product handle from a product title.
 * Preserves model numbers & technical keywords, supports Bangla Unicode,
 * trims lightweight filler words on long titles, and caps length on word boundaries.
 */
export function suggestProductSlugFromTitle(title: string): string {
  const cleanTitle = String(title || '').trim();
  if (!cleanTitle) return '';

  // Direct slug without "&" -> "-and-" expansion when generating compact SEO handles for long titles
  const compactBase = cleanTitle
    .normalize('NFC')
    .toLowerCase()
    .replace(/['"“”‘’`]/g, '')
    .replace(/&/g, ' ')
    .replace(/[^a-z0-9\u0980-\u09FF-]+/g, '-')
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');

  let tokens = compactBase.split('-').filter(Boolean);
  if (compactBase.length > 50 && tokens.length > 4) {
    const filtered = tokens.filter((tok, idx) => idx === 0 || !SUGGEST_STOP_WORDS.has(tok));
    if (filtered.length >= 3) {
      tokens = filtered;
    }
  }

  let result = tokens.join('-');
  if (result.length > AUTO_SUGGEST_MAX_LENGTH) {
    const sliced = result.slice(0, AUTO_SUGGEST_MAX_LENGTH);
    const lastDash = sliced.lastIndexOf('-');
    result = (lastDash > 20 ? sliced.slice(0, lastDash) : sliced).replace(/-+$/, '');
  }

  if (!result) {
    result = slugifyUnicodeSegment(cleanTitle).slice(0, AUTO_SUGGEST_MAX_LENGTH).replace(/-+$/, '');
  }

  if (RESERVED_PRODUCT_SLUGS.has(result)) {
    result = `${result}-item`;
  }

  return result;
}

export interface SlugValidationResult {
  valid: boolean;
  normalizedSlug: string;
  error?: string;
  canAutoFormat?: boolean;
  formattedSuggestion?: string;
}

/**
 * Strictly validates a manual or API-submitted product handle / slug.
 * Prevents empty slugs, traversal, slashes, uppercase/whitespace/invalid chars,
 * leading/trailing/duplicate hyphens, reserved route names, and oversized slugs.
 */
export function validateProductSlugFormat(rawInput: string): SlugValidationResult {
  const raw = typeof rawInput === 'string' ? rawInput : '';
  const trimmed = raw.trim();

  if (!trimmed) {
    return {
      valid: false,
      normalizedSlug: '',
      error: 'URL handle cannot be empty.'
    };
  }

  if (
    raw.includes('..') ||
    raw.includes('/') ||
    raw.includes('\\') ||
    raw.includes('?') ||
    raw.includes('#') ||
    raw.includes('%') ||
    raw.includes('<') ||
    raw.includes('>') ||
    raw.includes('\0')
  ) {
    const suggestion = slugifyUnicodeSegment(trimmed.replace(/\.\./g, ' '));
    return {
      valid: false,
      normalizedSlug: '',
      error: 'Invalid characters or path traversal detected. Use only lowercase letters, numbers, Bangla text, and single hyphens.',
      canAutoFormat: Boolean(suggestion),
      formattedSuggestion: suggestion
    };
  }

  const suggestion = slugifyUnicodeSegment(trimmed).slice(0, MAX_PRODUCT_SLUG_LENGTH).replace(/-+$/, '');

  if (raw !== trimmed || /\s/.test(trimmed)) {
    return {
      valid: false,
      normalizedSlug: '',
      error: 'Spaces are not allowed in a URL handle. Use hyphens (-) between words.',
      canAutoFormat: Boolean(suggestion),
      formattedSuggestion: suggestion
    };
  }

  if (/[A-Z]/.test(trimmed)) {
    return {
      valid: false,
      normalizedSlug: '',
      error: 'URL handle must be lowercase.',
      canAutoFormat: Boolean(suggestion),
      formattedSuggestion: suggestion
    };
  }

  if (trimmed.startsWith('-') || trimmed.endsWith('-')) {
    return {
      valid: false,
      normalizedSlug: '',
      error: 'URL handle cannot start or end with a hyphen (-).',
      canAutoFormat: Boolean(suggestion),
      formattedSuggestion: suggestion
    };
  }

  if (trimmed.includes('--')) {
    return {
      valid: false,
      normalizedSlug: '',
      error: 'URL handle cannot contain consecutive hyphens (--).',
      canAutoFormat: Boolean(suggestion),
      formattedSuggestion: suggestion
    };
  }

  if (!/^[a-z0-9\u0980-\u09FF-]+$/.test(trimmed)) {
    return {
      valid: false,
      normalizedSlug: '',
      error: 'Only lowercase English letters, numbers, Bangla characters, and single hyphens (-) are allowed.',
      canAutoFormat: Boolean(suggestion),
      formattedSuggestion: suggestion
    };
  }

  if (trimmed.length > MAX_PRODUCT_SLUG_LENGTH) {
    return {
      valid: false,
      normalizedSlug: '',
      error: `URL handle is too long (${trimmed.length}/${MAX_PRODUCT_SLUG_LENGTH} characters max).`,
      canAutoFormat: true,
      formattedSuggestion: trimmed.slice(0, MAX_PRODUCT_SLUG_LENGTH).replace(/-+$/, '')
    };
  }

  if (RESERVED_PRODUCT_SLUGS.has(trimmed)) {
    return {
      valid: false,
      normalizedSlug: '',
      error: `"${trimmed}" is a reserved route name. Please choose another unique handle.`
    };
  }

  return {
    valid: true,
    normalizedSlug: trimmed
  };
}

export interface ProductSlugCandidateCheckInput {
  slug: string;
  category: string;
  excludeProductId?: string;
  products: Array<{
    id: string;
    name: string;
    slug?: string;
    category: string;
    previousSlugs?: string[];
    previousPaths?: string[];
    seo?: { handle?: string; url?: string };
  }>;
  redirects?: Array<{
    fromPath: string;
    toPath: string;
    enabled: boolean;
  }>;
  cmsPages?: Array<{ slug: string; slugBn?: string }>;
}

/**
 * Checks uniqueness of a candidate product handle and canonical path against all products,
 * historical product URLs, active redirect rules, and CMS page routes.
 */
export function checkProductSlugCollision(
  input: ProductSlugCandidateCheckInput
): { unique: boolean; error?: string } {
  const prodSlug = input.slug.toLowerCase();
  const catSlug = slugifyUnicodeSegment(input.category || 'products') || 'products';
  const candidatePath = `/${catSlug}/${prodSlug}`.toLowerCase();

  const currentProduct = input.excludeProductId
    ? input.products.find((p) => p.id === input.excludeProductId)
    : undefined;
  const currentOwnPrevPaths = new Set(
    (currentProduct?.previousPaths || []).map((p) => p.toLowerCase())
  );

  for (const other of input.products) {
    if (input.excludeProductId && other.id === input.excludeProductId) continue;

    const otherSlug = slugifyUnicodeSegment(
      other.seo?.handle || other.slug || other.name || ''
    ).toLowerCase();
    const otherCatSlug = slugifyUnicodeSegment(other.category || 'products') || 'products';
    const otherPath = `/${otherCatSlug}/${otherSlug}`.toLowerCase();

    if (otherPath === candidatePath || (otherSlug && otherSlug === prodSlug)) {
      return { unique: false, error: DUPLICATE_SLUG_ERROR };
    }

    if (Array.isArray(other.previousPaths)) {
      if (other.previousPaths.some((pp) => pp.toLowerCase() === candidatePath)) {
        return { unique: false, error: DUPLICATE_SLUG_ERROR };
      }
    }
    if (Array.isArray(other.previousSlugs)) {
      if (other.previousSlugs.some((ps) => ps.toLowerCase() === prodSlug)) {
        return { unique: false, error: DUPLICATE_SLUG_ERROR };
      }
    }
  }

  if (Array.isArray(input.redirects)) {
    const conflictingRedirect = input.redirects.find(
      (r) =>
        r.enabled &&
        r.fromPath.toLowerCase() === candidatePath &&
        !currentOwnPrevPaths.has(candidatePath)
    );
    if (conflictingRedirect) {
      return { unique: false, error: DUPLICATE_SLUG_ERROR };
    }
  }

  if (Array.isArray(input.cmsPages)) {
    const conflictingCms = input.cmsPages.find(
      (pg) =>
        pg.slug?.toLowerCase() === candidatePath ||
        pg.slugBn?.toLowerCase() === candidatePath
    );
    if (conflictingCms) {
      return { unique: false, error: DUPLICATE_SLUG_ERROR };
    }
  }

  return { unique: true };
}
