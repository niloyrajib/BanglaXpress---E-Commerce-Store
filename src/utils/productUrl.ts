/**
 * Product URL & Slug Generation Utilities for BanglaXpress
 * Generates SEO-friendly URLs using the store's active primary domain:
 * https://banglaxpress.store/<category>/<product-name>
 */

export const DEFAULT_PRIMARY_DOMAIN = 'banglaxpress.store';
export const BASE_STORE_URL = `https://${DEFAULT_PRIMARY_DOMAIN}`;
const DOMAIN_STORAGE_KEY = 'bx_primary_domain';

function sanitizeDomainHost(domain: string): string {
  const cleaned = String(domain || '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/:\d+$/, '')
    .replace(/\.+$/, '');
  if (cleaned === 'www.banglaxpress.store') return 'banglaxpress.store';
  return cleaned;
}

export const getConfiguredPrimaryDomain = (): string => {
  if (typeof window !== 'undefined') {
    try {
      const saved = localStorage.getItem(DOMAIN_STORAGE_KEY);
      if (saved) {
        const clean = sanitizeDomainHost(saved);
        if (clean) return clean;
      }
    } catch {
      // ignore storage errors
    }
  }
  return DEFAULT_PRIMARY_DOMAIN;
};

export const setConfiguredPrimaryDomain = (domain: string): void => {
  const clean = sanitizeDomainHost(domain);
  if (!clean || typeof window === 'undefined') return;
  try {
    localStorage.setItem(DOMAIN_STORAGE_KEY, clean);
    window.dispatchEvent(new CustomEvent('bx_primary_domain_updated', { detail: { domain: clean } }));
  } catch {
    // ignore storage errors
  }
};

export const hydrateDomainConfigFromServer = async (): Promise<string> => {
  try {
    const res = await fetch('/api/domains/public');
    if (res.ok) {
      const data = await res.json();
      if (data?.primaryDomain) {
        setConfiguredPrimaryDomain(data.primaryDomain);
        return sanitizeDomainHost(data.primaryDomain);
      }
    }
  } catch {
    // fallback to stored/default domain
  }
  return getConfiguredPrimaryDomain();
};

/**
 * Resolves the active store canonical base URL (e.g. https://banglaxpress.store).
 * On localhost or temporary preview URLs (*.run.app), prefers the configured primary store domain
 * so generated product links, SEO canonicals, and invoices consistently reflect the primary store domain.
 */
export const getStoreBaseUrl = (): string => {
  const configuredDomain = getConfiguredPrimaryDomain().replace(/^www\./, '');
  if (typeof window !== 'undefined' && window.location?.origin) {
    const origin = window.location.origin.replace(/\/+$/, '');
    const host = window.location.hostname.toLowerCase();
    const isPreviewOrLocal =
      !host ||
      host === 'localhost' ||
      host === '127.0.0.1' ||
      host === '0.0.0.0' ||
      host.endsWith('.run.app');
    if (host === `www.${configuredDomain}`) {
      return `https://${configuredDomain}`;
    }
    if (!isPreviewOrLocal && origin) {
      return origin;
    }
  }
  return `https://${configuredDomain || DEFAULT_PRIMARY_DOMAIN}`;
};

/**
 * Converts any string into a clean, URL-safe slug.
 * Supports Latin alphanumeric characters, numbers, and Bengali Unicode characters.
 */
export const slugify = (text: string): string => {
  if (!text) return '';
  return text
    .toString()
    .toLowerCase()
    .trim()
    .replace(/&/g, '-and-')
    .replace(/['"“”‘’`]/g, '')
    .replace(/[^\w\u0980-\u09FF-]+/g, '-') // Supports alphanumeric and Bengali script
    .replace(/--+/g, '-')
    .replace(/^-+/, '')
    .replace(/-+$/, '');
};

/**
 * Returns the slug for a given category name (e.g. "Smart Watches" -> "smart-watches")
 */
export const getCategorySlug = (category: string): string => {
  return slugify(category || 'all');
};

/**
 * Returns the slug for a given product name or handle
 */
export const getProductSlug = (nameOrHandle: string): string => {
  return slugify(nameOrHandle || 'product');
};

/**
 * Generates the full canonical category/collection link without hash (#):
 * e.g. https://banglaxpress.store/smart-watches
 */
export const generateCategoryUrl = (category: string): string => {
  if (!category || category.toLowerCase().trim() === 'all') {
    return getStoreBaseUrl();
  }
  return `${getStoreBaseUrl()}/${getCategorySlug(category)}`;
};

/**
 * Returns the relative clean in-app path for a category (without #):
 * e.g. /smart-watches (or / for 'all')
 */
export const getCategoryPath = (category: string): string => {
  if (!category || category.toLowerCase().trim() === 'all') {
    return '/';
  }
  return `/${getCategorySlug(category)}`;
};

/**
 * Generates the full canonical product link without hash (#):
 * e.g. https://banglaxpress.store/smart-watches/t900-ultra-2-bluetooth-calling-smartwatch
 */
export const generateProductUrl = (category: string, nameOrHandle: string): string => {
  const catSlug = getCategorySlug(category);
  const prodSlug = getProductSlug(nameOrHandle);
  return `${getStoreBaseUrl()}/${catSlug}/${prodSlug}`;
};

/**
 * Returns the relative clean in-app path (without #):
 * e.g. /smart-watches/t900-ultra-2-bluetooth-calling-smartwatch
 */
export const getProductPath = (category: string, nameOrHandle: string): string => {
  const catSlug = getCategorySlug(category);
  const prodSlug = getProductSlug(nameOrHandle);
  return `/${catSlug}/${prodSlug}`;
};

/**
 * Parses a pathname or hash to check if it matches a single-segment category route
 * e.g. "/smart-watches" or "#/smart-watches"
 */
export const parseCategoryPath = (pathOrHash: string): string | null => {
  if (!pathOrHash) return null;
  const clean = pathOrHash.replace(/^[#/]+/, '').replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);

  if (parts.length === 1) {
    const seg = parts[0].toLowerCase();
    // Ignore static asset or system file requests
    if (
      [
        'assets',
        'api',
        'index.html',
        'favicon.ico',
        'favicon.svg',
        'favicon-16x16.png',
        'favicon-32x32.png',
        'apple-touch-icon.png',
        'android-chrome-192x192.png',
        'android-chrome-512x512.png',
        'site.webmanifest',
        'manifest.json',
        'robots.txt',
        'sitemap.xml'
      ].includes(seg)
    ) {
      return null;
    }
    return slugify(parts[0]);
  }

  return null;
};

/**
 * Parses a pathname or hash to check if it matches a category/product route
 * e.g. "/smart-watches/t900-ultra-2" or "#/smart-watches/t900-ultra-2"
 */
export const parseProductPath = (
  pathOrHash: string
): { categorySlug: string; productSlug: string } | null => {
  if (!pathOrHash) return null;
  // Clean hash or leading/trailing slashes
  const clean = pathOrHash.replace(/^[#/]+/, '').replace(/\/+$/, '');
  const parts = clean.split('/').filter(Boolean);

  // Ignore static assets like /assets/aistudio/...
  if (parts[0]?.toLowerCase() === 'assets' || parts[0]?.toLowerCase() === 'api') {
    return null;
  }

  // If path is "category/product-slug" or "products/product-slug"
  if (parts.length >= 2) {
    return {
      categorySlug: slugify(parts[0]),
      productSlug: slugify(parts[1])
    };
  }

  return null;
};
