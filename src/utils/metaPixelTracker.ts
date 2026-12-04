import type {
  AeoEntityConfig,
  AeoPageRecord,
  MetaStandardEventName,
  SeoPageMetadataRecord
} from '../types/seoMarketing.ts';

export interface PublicSeoPixelConfig {
  primarySiteUrl: string;
  aeoEntity?: AeoEntityConfig;
  aeoPages?: AeoPageRecord[];
  pagesMetadata?: SeoPageMetadataRecord[];
  metaPixel: {
    pixelId: string;
    pageId?: string;
    enabled: boolean;
    capiEnabled: boolean;
    requireUserConsent: boolean;
    consentBannerText: string;
    enabledEvents: Record<MetaStandardEventName, boolean>;
    deduplicationEnabled: boolean;
    orderPurchaseDedupEnabled: boolean;
  };
}

const CONSENT_STORAGE_KEY = 'bx_tracking_consent_v1';
const FIRED_PURCHASES_KEY = 'bx_meta_fired_purchases_v1';

let cachedPublicConfig: PublicSeoPixelConfig | null = null;
let loadedPixelId: string | null = null;
let initialPageViewSynced = false;
let lastPageViewUrl = '';
let lastPageViewAt = 0;

declare global {
  interface Window {
    fbq?: (...args: any[]) => void;
    _fbq?: any;
    __BX_INITIAL_PIXEL_ID__?: string;
    __BX_INITIAL_PV_EVENT_ID__?: string;
  }
}

export function getTrackingConsentStatus(): 'granted' | 'denied' | 'unset' {
  if (typeof window === 'undefined') return 'unset';
  try {
    const val = localStorage.getItem(CONSENT_STORAGE_KEY);
    if (val === 'granted' || val === 'denied') return val;
  } catch {
    // ignore
  }
  return 'unset';
}

export function setTrackingConsentStatus(status: 'granted' | 'denied'): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(CONSENT_STORAGE_KEY, status);
  } catch {
    // ignore
  }
  if (status === 'granted' && cachedPublicConfig?.metaPixel?.enabled && cachedPublicConfig.metaPixel.pixelId) {
    ensureMetaPixelScriptLoaded(cachedPublicConfig.metaPixel.pixelId);
  }
}

function getCookieValue(name: string): string | undefined {
  if (typeof document === 'undefined') return undefined;
  const match = document.cookie.match(new RegExp(`(^| )${name}=([^;]+)`));
  return match ? decodeURIComponent(match[2]) : undefined;
}

function hasPurchaseAlreadyFired(orderId: string): boolean {
  if (typeof window === 'undefined' || !orderId) return false;
  try {
    const raw = localStorage.getItem(FIRED_PURCHASES_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    return list.includes(orderId);
  } catch {
    return false;
  }
}

function markPurchaseFired(orderId: string): void {
  if (typeof window === 'undefined' || !orderId) return;
  try {
    const raw = localStorage.getItem(FIRED_PURCHASES_KEY);
    const list: string[] = raw ? JSON.parse(raw) : [];
    if (!list.includes(orderId)) {
      list.unshift(orderId);
      localStorage.setItem(FIRED_PURCHASES_KEY, JSON.stringify(list.slice(0, 200)));
    }
  } catch {
    // ignore
  }
}

function ensureMetaPixelScriptLoaded(pixelId: string): boolean {
  if (typeof window === 'undefined' || !pixelId) return false;
  if (window.location.pathname.startsWith('/admin')) return false;
  if (loadedPixelId === pixelId && typeof window.fbq === 'function') {
    return true;
  }
  if (window.__BX_INITIAL_PIXEL_ID__ === pixelId && typeof window.fbq === 'function') {
    loadedPixelId = pixelId;
    return true;
  }

  try {
    if (!window.fbq) {
      const n: any = function (...args: any[]) {
        if (n.callMethod) {
          n.callMethod.apply(n, args);
        } else {
          n.queue.push(args);
        }
      };
      if (!window._fbq) window._fbq = n;
      n.push = n;
      n.loaded = true;
      n.version = '2.0';
      n.queue = [];
      window.fbq = n;

      const script = document.createElement('script');
      script.async = true;
      script.src = 'https://connect.facebook.net/en_US/fbevents.js';
      document.head.appendChild(script);
    }

    window.fbq('init', pixelId);
    loadedPixelId = pixelId;
    return true;
  } catch {
    return false;
  }
}

export function injectAeoStructuredData(config: PublicSeoPixelConfig, currentPath = '/'): void {
  if (typeof document === 'undefined') return;
  const entity = config.aeoEntity;
  if (!entity) return;

  // 1. Organization Schema
  if (entity.enableOrganizationSchema) {
    const orgId = 'bx-aeo-org-jsonld';
    let script = document.getElementById(orgId) as HTMLScriptElement | null;
    if (!script) {
      script = document.createElement('script');
      script.id = orgId;
      script.type = 'application/ld+json';
      document.head.appendChild(script);
    }
    script.textContent = JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: entity.organizationName,
        url: entity.organizationUrl || config.primarySiteUrl,
        logo: entity.logoUrl,
        description: entity.businessDescription,
        sameAs: entity.sameAsUrls || [],
        contactPoint: {
          '@type': 'ContactPoint',
          telephone: entity.contactPhone,
          email: entity.contactEmail,
          contactType: 'customer service',
          areaServed: entity.country || 'BD'
        }
      },
      null,
      2
    );
  }

  // 2. FAQPage Schema for matching currentPath
  if (entity.enableFaqSchema && Array.isArray(config.aeoPages)) {
    const matched = config.aeoPages.find(
      (p) => p.path.toLowerCase() === currentPath.toLowerCase()
    );
    const faqId = 'bx-aeo-faq-jsonld';
    const existing = document.getElementById(faqId);
    const approvedFaqs = (matched?.faqs || []).filter(
      (f) => f.approved && f.question.trim() && f.answer.trim()
    );
    if (approvedFaqs.length > 0) {
      let script = existing as HTMLScriptElement | null;
      if (!script) {
        script = document.createElement('script');
        script.id = faqId;
        script.type = 'application/ld+json';
        document.head.appendChild(script);
      }
      script.textContent = JSON.stringify(
        {
          '@context': 'https://schema.org',
          '@type': 'FAQPage',
          mainEntity: approvedFaqs.map((f) => ({
            '@type': 'Question',
            name: f.question,
            acceptedAnswer: {
              '@type': 'Answer',
              text: f.answer
            }
          }))
        },
        null,
        2
      );
    } else if (existing) {
      existing.remove();
    }
  }
}

export function hydratePublicSeoAndPixelConfigFromData(
  json: PublicSeoPixelConfig | null | undefined
): PublicSeoPixelConfig | null {
  if (!json) return null;
  cachedPublicConfig = json;
  if (typeof window !== 'undefined') {
    injectAeoStructuredData(cachedPublicConfig, window.location.pathname || '/');
    const mp = cachedPublicConfig.metaPixel;
    const consent = getTrackingConsentStatus();
    if (mp?.enabled && mp.pixelId && (!mp.requireUserConsent || consent === 'granted')) {
      ensureMetaPixelScriptLoaded(mp.pixelId);
    }
  }
  return cachedPublicConfig;
}

export async function hydratePublicSeoAndPixelConfig(): Promise<PublicSeoPixelConfig | null> {
  try {
    const res = await fetch('/api/seo/public-config');
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.ok) return null;
    return hydratePublicSeoAndPixelConfigFromData(json as PublicSeoPixelConfig);
  } catch {
    return null;
  }
}

export function getCachedPublicSeoConfig(): PublicSeoPixelConfig | null {
  return cachedPublicConfig;
}

export function trackMetaEcommerceEvent(
  eventName: MetaStandardEventName,
  params?: {
    orderId?: string;
    valueBDT?: number;
    currency?: string;
    contentIds?: string[];
    contentName?: string;
    searchString?: string;
    numItems?: number;
    userData?: {
      email?: string;
      phone?: string;
      firstName?: string;
      lastName?: string;
      city?: string;
      country?: string;
    };
  }
): void {
  if (typeof window === 'undefined') return;
  if (window.location.pathname.startsWith('/admin')) return;
  const cfg = cachedPublicConfig?.metaPixel;
  if (!cfg || (!cfg.enabled && !cfg.capiEnabled) || !cfg.pixelId) return;
  if (cfg.enabledEvents && cfg.enabledEvents[eventName] === false) return;

  const consent = getTrackingConsentStatus();
  const consentGranted = !cfg.requireUserConsent || consent === 'granted';
  if (!consentGranted) return;

  // Order-level Purchase deduplication
  if (
    eventName === 'Purchase' &&
    cfg.orderPurchaseDedupEnabled &&
    params?.orderId &&
    hasPurchaseAlreadyFired(params.orderId)
  ) {
    return;
  }

  const currentUrl = window.location.href;
  const now = Date.now();
  if (eventName === 'PageView' && lastPageViewUrl === currentUrl && now - lastPageViewAt < 5000) {
    return;
  }

  const inlineInitialPvMatched =
    eventName === 'PageView' &&
    !initialPageViewSynced &&
    window.__BX_INITIAL_PIXEL_ID__ === cfg.pixelId &&
    Boolean(window.__BX_INITIAL_PV_EVENT_ID__);

  const eventId = inlineInitialPvMatched
    ? String(window.__BX_INITIAL_PV_EVENT_ID__)
    : `bx_${eventName}_${now}_${Math.random().toString(36).slice(2, 8)}`;

  if (eventName === 'PageView') {
    lastPageViewUrl = currentUrl;
    lastPageViewAt = now;
  }

  let browserFired = false;

  if (inlineInitialPvMatched) {
    initialPageViewSynced = true;
    loadedPixelId = cfg.pixelId;
    browserFired = true;
  } else if (cfg.enabled && cfg.pixelId) {
    const ready = ensureMetaPixelScriptLoaded(cfg.pixelId);
    if (ready && typeof window.fbq === 'function') {
      const fbPayload: Record<string, unknown> = {
        currency: params?.currency || 'BDT'
      };
      if (typeof params?.valueBDT === 'number') fbPayload.value = params.valueBDT;
      if (params?.contentIds?.length) {
        fbPayload.content_ids = params.contentIds;
        fbPayload.content_type = 'product';
      }
      if (params?.contentName) fbPayload.content_name = params.contentName;
      if (params?.searchString) fbPayload.search_string = params.searchString;
      if (typeof params?.numItems === 'number') fbPayload.num_items = params.numItems;

      window.fbq('track', eventName, fbPayload, { eventID: eventId });
      browserFired = true;
    }
  }

  if (eventName === 'Purchase' && params?.orderId) {
    markPurchaseFired(params.orderId);
  }

  // Always dispatch synchronized event to backend CAPI proxy (which enforces dedup & logs diagnostics)
  fetch('/api/meta/capi/event', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      eventName,
      eventId,
      orderId: params?.orderId,
      browserFired,
      consentGranted,
      pageUrl: window.location.href,
      valueBDT: params?.valueBDT,
      currency: params?.currency || 'BDT',
      contentIds: params?.contentIds,
      contentName: params?.contentName,
      searchString: params?.searchString,
      numItems: params?.numItems,
      userData: {
        ...(params?.userData || {}),
        fbp: getCookieValue('_fbp'),
        fbc: getCookieValue('_fbc')
      }
    })
  }).catch(() => {});
}
