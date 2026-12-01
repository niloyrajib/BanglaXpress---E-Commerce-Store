import React from 'react';
import type { Product } from '../types';

export const PRODUCT_PLACEHOLDER_SVG =
  "data:image/svg+xml;charset=UTF-8," +
  encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="400" height="400" viewBox="0 0 400 400" fill="none">
      <rect width="400" height="400" fill="#F8FAFC"/>
      <rect x="24" y="24" width="352" height="352" rx="24" fill="#FFFFFF" stroke="#E2E8F0" stroke-width="2"/>
      <path d="M150 156C150 128.386 172.386 106 200 106C227.614 106 250 128.386 250 156" stroke="#006B3C" stroke-width="14" stroke-linecap="round"/>
      <rect x="128" y="156" width="144" height="132" rx="20" fill="#E11D48" fill-opacity="0.08" stroke="#E11D48" stroke-width="10"/>
      <circle cx="172" cy="196" r="8" fill="#006B3C"/>
      <circle cx="228" cy="196" r="8" fill="#006B3C"/>
      <text x="200" y="328" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-size="16" font-weight="700" fill="#64748B">BanglaXpress</text>
    </svg>`
  );

export function normalizeStoreImageUrl(raw?: string | null): string {
  if (!raw || typeof raw !== 'string') return '';
  const trimmed = raw.trim();
  if (!trimmed || trimmed === 'undefined' || trimmed === 'null') return '';

  if (trimmed.startsWith('data:image/') || trimmed.startsWith('blob:')) {
    return trimmed;
  }

  // Upgrade same-domain absolute HTTP/HTTPS links into clean relative root paths
  const sameHostMatch = trimmed.match(
    /^https?:\/\/(?:www\.)?banglaxpress\.(?:store|com)(\/.*)$/i
  );
  if (sameHostMatch && sameHostMatch[1]) {
    const rel = sameHostMatch[1];
    return rel.startsWith('/cms-media/') ? `/api${rel}` : rel;
  }

  // Upgrade insecure HTTP supplier links to HTTPS where safe
  if (/^http:\/\/(?!localhost|127\.0\.0\.1)/i.test(trimmed)) {
    return trimmed.replace(/^http:\/\//i, 'https://');
  }

  if (/^https?:\/\//i.test(trimmed)) {
    return trimmed;
  }

  if (trimmed.startsWith('//')) {
    return `https:${trimmed}`;
  }

  // Ensure local static paths always begin with a leading slash so nested routes resolve cleanly
  const rooted = trimmed.startsWith('/') ? trimmed : `/${trimmed}`;
  // Route CMS media through Express /api/cms-media so cPanel/LiteSpeed SPA rules never return HTML instead of the image
  if (rooted.startsWith('/cms-media/')) {
    return `/api${rooted}`;
  }
  return rooted;
}

export function getWebpPngFallbackUrl(url: string): string | null {
  if (!url) return null;
  if (/\/assets\/aistudio\/[^?#]+\.webp(\?.*)?$/i.test(url)) {
    return url.replace(/\.webp(\?.*)?$/i, '.png$1');
  }
  return null;
}

export function isPlaceholderImageUrl(raw?: string | null): boolean {
  if (!raw || typeof raw !== 'string') return true;
  const clean = raw.trim();
  if (!clean || clean === 'undefined' || clean === 'null') return true;
  return clean.startsWith('data:image/svg+xml');
}

export function resolveProductImageCandidates(
  product?: Partial<Product> | null
): string[] {
  if (!product) return [];
  const seen = new Set<string>();
  const out: string[] = [];

  const pushUrl = (raw?: string | null) => {
    if (isPlaceholderImageUrl(raw)) return;
    const clean = normalizeStoreImageUrl(raw);
    if (!clean || isPlaceholderImageUrl(clean) || seen.has(clean)) return;
    seen.add(clean);
    out.push(clean);
  };

  // Single source of truth:
  // 1) If product has saved mediaItems records, use them strictly in backend position order.
  // 2) Otherwise (homepage summary or legacy product without mediaItems), use product.images only.
  // Never append variant images or unrelated fallback images to the product gallery.
  if (Array.isArray(product.mediaItems) && product.mediaItems.length > 0) {
    const sorted = [...product.mediaItems].sort((a, b) => {
      const posDiff = (a?.position ?? 0) - (b?.position ?? 0);
      if (posDiff !== 0) return posDiff;
      if (a?.isCover && !b?.isCover) return -1;
      if (!a?.isCover && b?.isCover) return 1;
      return 0;
    });
    sorted.forEach((m) => pushUrl(m?.url));
    return out;
  }

  if (Array.isArray(product.images)) {
    product.images.forEach((url) => pushUrl(url));
  }

  return out;
}

export function getPrimaryProductImage(
  product?: Partial<Product> | null,
  fallback = PRODUCT_PLACEHOLDER_SVG
): string {
  const candidates = resolveProductImageCandidates(product);
  return candidates[0] || fallback;
}

export function handleImgErrorWithFallbacks(
  e: React.SyntheticEvent<HTMLImageElement>,
  extraCandidates: string[] = [],
  finalFallback: string = PRODUCT_PLACEHOLDER_SVG
): void {
  const img = e.currentTarget;
  const currentSrc = img.getAttribute('src') || img.src || '';

  let tried: string[] = [];
  try {
    tried = img.dataset.bxTriedUrls ? JSON.parse(img.dataset.bxTriedUrls) : [];
    if (!Array.isArray(tried)) tried = [];
  } catch {
    tried = [];
  }

  const recordTried = (url: string) => {
    if (url && !tried.includes(url)) tried.push(url);
    try {
      img.dataset.bxTriedUrls = JSON.stringify(tried);
    } catch {
      // ignore dataset write issues
    }
  };

  recordTried(currentSrc);

  // 1. If a local optimized .webp failed, immediately try its original .png sibling
  const pngSibling = getWebpPngFallbackUrl(currentSrc);
  if (pngSibling && !tried.includes(pngSibling)) {
    recordTried(pngSibling);
    img.src = pngSibling;
    return;
  }

  // 1b. Bidirectional /api/cms-media <-> /cms-media fallback in case one prefix is proxied differently
  if (currentSrc.includes('/api/cms-media/')) {
    const legacyCms = currentSrc.replace('/api/cms-media/', '/cms-media/');
    if (!tried.includes(legacyCms)) {
      recordTried(legacyCms);
      img.src = legacyCms;
      return;
    }
  } else if (currentSrc.includes('/cms-media/')) {
    const apiCms = currentSrc.replace('/cms-media/', '/api/cms-media/');
    if (!tried.includes(apiCms)) {
      recordTried(apiCms);
      img.src = apiCms;
      return;
    }
  }

  // 2. Try remaining candidate URLs (secondary product images, mediaItems, etc.)
  for (const rawCandidate of extraCandidates) {
    const candidate = normalizeStoreImageUrl(rawCandidate);
    if (candidate && !tried.includes(candidate)) {
      recordTried(candidate);
      img.src = candidate;
      return;
    }
    const candidatePng = candidate ? getWebpPngFallbackUrl(candidate) : null;
    if (candidatePng && !tried.includes(candidatePng)) {
      recordTried(candidatePng);
      img.src = candidatePng;
      return;
    }
  }

  // 3. Apply final placeholder / fallback image once
  if (finalFallback && !tried.includes(finalFallback) && currentSrc !== finalFallback) {
    recordTried(finalFallback);
    img.src = finalFallback;
  }
}
