import crypto from 'crypto';
import { Type } from '@google/genai';
import type { Product } from '../src/types.ts';
import { generateGeminiContentResilient, stripMarkdownJsonFences } from './geminiClient.ts';
import type {
  AeoAuditSummary,
  AeoEntityConfig,
  AeoFaqItem,
  AeoPageAuditItem,
  AeoPageRecord,
  AiRecommendationItem,
  AiSeoWriterRequest,
  AiSeoWriterResult,
  AlertRuleConfig,
  CoreWebVitalsMetrics,
  DateRangeSelection,
  Ga4ReportPayload,
  GscReportPayload,
  IntegrationProviderId,
  IntegrationStatusPublic,
  MetaAdsInsightRow,
  MetaAdsReportPayload,
  MetaPixelConfig,
  MetaPixelEventLog,
  MetaStandardEventName,
  PageSpeedAnalysisResult,
  RedirectRuleRecord,
  ReportScheduleConfig,
  SeoAuditIssue,
  SeoMarketingBootstrapPayload,
  SeoPageAuditResult,
  SeoPageMetadataRecord,
  SeoPageType,
  SeoSyncLogEntry,
  SiteSeoAuditSummary,
  SitemapStatusReport,
  SpeedBackupSnapshot,
  SpeedOptimizationConfig,
  TechnicalSeoBackupSnapshot,
  TechnicalSeoConfig
} from '../src/types/seoMarketing.ts';
import type { CmsPageRecord } from '../src/types/cms.ts';
import type { StoreCollectionRecord } from './db.ts';
import { decryptSecret, encryptSecret, maskSecret } from './crypto.ts';

export interface StoredIntegrationCredential {
  provider: IntegrationProviderId;
  accountLabel: string;
  propertyOrAccountId: string;
  siteUrl?: string;
  encryptedAccessToken: string;
  encryptedRefreshToken: string;
  encryptedApiKey: string;
  encryptedClientId: string;
  encryptedClientSecret: string;
  tokenExpiresAt: string | null;
  connected: boolean;
  status: 'connected' | 'not_connected' | 'error' | 'expired';
  lastSyncedAt: string | null;
  lastTestedAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface SeoMarketingState {
  primarySiteUrl: string;
  pagesMetadata: SeoPageMetadataRecord[];
  aeoEntity: AeoEntityConfig;
  aeoPages: AeoPageRecord[];
  technicalSeo: TechnicalSeoConfig;
  technicalBackups: TechnicalSeoBackupSnapshot[];
  speedConfig: SpeedOptimizationConfig;
  speedBackups: SpeedBackupSnapshot[];
  latestPageSpeed: PageSpeedAnalysisResult | null;
  integrations: StoredIntegrationCredential[];
  metaPixel: MetaPixelConfig;
  encryptedMetaCapiToken: string;
  metaPixelEvents: MetaPixelEventLog[];
  processedPurchaseOrderIds: string[];
  recentEventIds: string[];
  aiRecommendations: AiRecommendationItem[];
  reportSchedule: ReportScheduleConfig;
  alertRules: AlertRuleConfig[];
  syncLogs: SeoSyncLogEntry[];
  lastSyncedAt: string;
}

const DEFAULT_PRIMARY_SITE_URL = 'https://banglaxpress.store';

const META_STANDARD_EVENTS: MetaStandardEventName[] = [
  'PageView',
  'ViewContent',
  'Search',
  'AddToCart',
  'InitiateCheckout',
  'AddPaymentInfo',
  'Purchase',
  'Lead',
  'CompleteRegistration'
];

// Simple in-memory TTL cache for external API calls (GA4, GSC, Meta Ads, PageSpeed)
interface CacheEntry<T> {
  expiresAt: number;
  data: T;
}
const apiResponseCache = new Map<string, CacheEntry<unknown>>();

export function getCachedValue<T>(key: string): T | null {
  const entry = apiResponseCache.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    apiResponseCache.delete(key);
    return null;
  }
  return entry.data as T;
}

export function setCachedValue<T>(key: string, data: T, ttlMs: number): void {
  apiResponseCache.set(key, {
    expiresAt: Date.now() + ttlMs,
    data
  });
}

export function clearProviderCache(prefix?: string): void {
  if (!prefix) {
    apiResponseCache.clear();
    return;
  }
  for (const key of apiResponseCache.keys()) {
    if (key.startsWith(prefix)) {
      apiResponseCache.delete(key);
    }
  }
}

export function slugifyStoreSegment(input: string): string {
  return (
    String(input || '')
      .toLowerCase()
      .trim()
      .replace(/&/g, '-and-')
      .replace(/['"“”‘’`]/g, '')
      .replace(/[^\w\u0980-\u09FF-]+/g, '-')
      .replace(/--+/g, '-')
      .replace(/^-+/, '')
      .replace(/-+$/, '') || 'page'
  );
}

export function slugifyText(input: string): string {
  return slugifyStoreSegment(input);
}

export function normalizeCanonicalSiteUrl(rawUrl?: string): string {
  const raw = String(rawUrl || '').trim();
  if (!raw) return DEFAULT_PRIMARY_SITE_URL;
  const withProto = /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
  try {
    const u = new URL(withProto);
    u.protocol = 'https:';
    if (u.hostname.toLowerCase() === 'www.banglaxpress.store') {
      u.hostname = 'banglaxpress.store';
    }
    return `https://${u.host.toLowerCase()}`;
  } catch {
    return DEFAULT_PRIMARY_SITE_URL;
  }
}

export function normalizeCanonicalHref(rawUrl: string, siteOrigin: string): string {
  const cleanSite = normalizeCanonicalSiteUrl(siteOrigin);
  const raw = String(rawUrl || '').trim();
  if (!raw) return `${cleanSite}/`;
  if (raw.startsWith('/')) {
    return `${cleanSite}${raw}`;
  }
  try {
    const parsed = new URL(raw);
    const siteHost = new URL(cleanSite).hostname.toLowerCase();
    const parsedHost = parsed.hostname.toLowerCase();
    if (
      parsedHost === siteHost ||
      parsedHost === `www.${siteHost}` ||
      parsedHost === 'www.banglaxpress.store' ||
      parsedHost === 'banglaxpress.store'
    ) {
      return `${cleanSite}${parsed.pathname || '/'}`;
    }
    return `${cleanSite}${parsed.pathname || '/'}`;
  } catch {
    return `${cleanSite}/${raw.replace(/^\/+/, '')}`;
  }
}

function stripHtml(raw: string | undefined): string {
  return String(raw || '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function buildDefaultRobotsTxt(siteUrl: string): string {
  const cleanSite = normalizeCanonicalSiteUrl(siteUrl);
  return [
    'User-agent: *',
    'Allow: /',
    'Allow: /api/cms-media/',
    'Disallow: /api/',
    'Disallow: /admin',
    'Disallow: /login',
    'Disallow: /register',
    'Disallow: /signin',
    'Disallow: /signup',
    'Disallow: /account',
    'Disallow: /orders',
    'Disallow: /checkout',
    'Disallow: /cart',
    'Disallow: /wishlist',
    'Disallow: /compare',
    'Disallow: /search',
    'Disallow: /*?search=',
    'Disallow: /*?q=',
    '',
    `Sitemap: ${cleanSite}/sitemap.xml`
  ].join('\n');
}

export function createDefaultSeoMarketingState(primaryDomain?: string): SeoMarketingState {
  const now = new Date().toISOString();
  const normalizedSite = normalizeCanonicalSiteUrl(primaryDomain || DEFAULT_PRIMARY_SITE_URL);

  const defaultEnabledEvents = META_STANDARD_EVENTS.reduce((acc, ev) => {
    acc[ev] = true;
    return acc;
  }, {} as Record<MetaStandardEventName, boolean>);

  const defaultStaticPages: SeoPageMetadataRecord[] = [
    {
      pageKey: 'static:home',
      pageType: 'static',
      entityId: 'home',
      entityName: 'BanglaXpress Homepage',
      slug: '',
      path: '/',
      seoTitle: 'BanglaXpress — Online Shopping in Bangladesh | Gadgets & Electronics',
      metaDescription:
        'Shop authentic smartwatches, electronics, gadgets, and home essentials at BanglaXpress with fast nationwide Cash on Delivery, bKash, and Nagad across Bangladesh.',
      focusKeyword: 'online shopping bangladesh',
      secondaryKeywords: ['banglaxpress', 'gadgets bangladesh', 'cash on delivery dhaka'],
      canonicalUrl: `${normalizedSite}/`,
      ogTitle: 'BanglaXpress — Online Shopping in Bangladesh',
      ogDescription:
        'Authentic gadgets, electronics & lifestyle essentials with nationwide Cash on Delivery across Bangladesh.',
      ogImage: 'https://images.unsplash.com/photo-1546868871-7041f2a55e12?w=1200&auto=format&fit=crop&q=80',
      robotsIndex: 'index',
      robotsFollow: 'follow',
      h1Heading: 'BanglaXpress — Authentic Gadgets, Electronics & Everyday Essentials',
      bodyContent:
        'BanglaXpress brings curated smartwatches, wireless earbuds, home appliances, and lifestyle essentials directly to shoppers across Dhaka, Chattogram, Sylhet, and all 64 districts of Bangladesh with Cash on Delivery, bKash, and Nagad payment options.',
      updatedAt: now,
      updatedBy: 'System Default'
    },
    {
      pageKey: 'landing:flash-deals',
      pageType: 'landing',
      entityId: 'flash-deals',
      entityName: 'Flash Deals & Offers',
      slug: 'flash-deals',
      path: '/flash-deals',
      seoTitle: 'Flash Deals Bangladesh | Up to 40% Off Gadgets — BanglaXpress',
      metaDescription:
        'Discover limited-time Flash Deals on trending smartwatches, earbuds, kitchen accessories, and electronics in Bangladesh. Fast delivery with Cash on Delivery.',
      focusKeyword: 'flash deals bangladesh',
      secondaryKeywords: ['discount gadgets bd', 'electronics sale dhaka'],
      canonicalUrl: `${normalizedSite}/flash-deals`,
      ogTitle: 'BanglaXpress Flash Deals — Limited Time Discounts',
      ogDescription: 'Save on curated electronics, gadgets, and home essentials across Bangladesh.',
      ogImage: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=1200&auto=format&fit=crop&q=80',
      robotsIndex: 'index',
      robotsFollow: 'follow',
      h1Heading: 'Today’s Flash Deals on BanglaXpress',
      bodyContent:
        'Limited-time price drops on verified products from BanglaXpress. All flash deal orders include nationwide delivery and transparent pricing in BDT.',
      updatedAt: now,
      updatedBy: 'System Default'
    },
    {
      pageKey: 'blog:buying-guide-smartwatches-bd',
      pageType: 'blog',
      entityId: 'buying-guide-smartwatches-bd',
      entityName: 'Best Budget Smartwatches in Bangladesh (2026 Buying Guide)',
      slug: 'blog/best-budget-smartwatches-bangladesh',
      path: '/blog/best-budget-smartwatches-bangladesh',
      seoTitle: 'Best Budget Smartwatches in Bangladesh (2026 Guide) | BanglaXpress',
      metaDescription:
        'Compare display quality, Bluetooth calling, battery life, and BDT pricing to pick the best budget smartwatch in Bangladesh with official delivery.',
      focusKeyword: 'best budget smartwatch bangladesh',
      secondaryKeywords: ['smartwatch price in bd', 'bluetooth calling watch dhaka'],
      canonicalUrl: `${normalizedSite}/blog/best-budget-smartwatches-bangladesh`,
      ogTitle: 'Best Budget Smartwatches in Bangladesh — 2026 Guide',
      ogDescription: 'Practical buying guide comparing features, warranties, and BDT prices.',
      ogImage: 'https://images.unsplash.com/photo-1579586337278-3befd40fd17a?w=1200&auto=format&fit=crop&q=80',
      robotsIndex: 'index',
      robotsFollow: 'follow',
      h1Heading: 'How to Choose the Best Budget Smartwatch in Bangladesh',
      bodyContent:
        'When shopping for a budget smartwatch in Bangladesh, check screen brightness, Bluetooth calling stability, strap compatibility, water resistance, and local after-sales support before ordering.',
      updatedAt: now,
      updatedBy: 'System Default'
    },
    {
      pageKey: 'static:about-delivery',
      pageType: 'static',
      entityId: 'about-delivery',
      entityName: 'Delivery, Cash on Delivery & Return Policy',
      slug: 'delivery-and-returns',
      path: '/delivery-and-returns',
      seoTitle: 'Nationwide Delivery, Cash on Delivery & Return Policy | BanglaXpress',
      metaDescription:
        'Learn about BanglaXpress inside-Dhaka and outside-Dhaka delivery charges, Cash on Delivery, bKash/Nagad payments, and 7-day replacement guarantee.',
      focusKeyword: 'banglaxpress delivery policy',
      secondaryKeywords: ['cash on delivery bangladesh', 'return policy banglaxpress'],
      canonicalUrl: `${normalizedSite}/delivery-and-returns`,
      ogTitle: 'BanglaXpress Delivery & Return Policy',
      ogDescription: 'Transparent delivery times, courier tracking, and easy returns across Bangladesh.',
      ogImage: 'https://images.unsplash.com/photo-1566576912321-d58ddd7a6088?w=1200&auto=format&fit=crop&q=80',
      robotsIndex: 'index',
      robotsFollow: 'follow',
      h1Heading: 'Delivery Coverage, Payment Options & Return Policy',
      bodyContent:
        'BanglaXpress ships to all 64 districts via Steadfast and Pathao courier partners. Customers can pay via Cash on Delivery, bKash, or Nagad and track shipments in real time.',
      updatedAt: now,
      updatedBy: 'System Default'
    }
  ];

  const defaultAeoPages: AeoPageRecord[] = [
    {
      pageKey: 'static:home',
      pageType: 'static',
      entityName: 'BanglaXpress Homepage',
      path: '/',
      directAnswerSummary:
        'BanglaXpress (banglaxpress.store) is a Bangladeshi online e-commerce store offering smart gadgets, electronics, kitchen accessories, and lifestyle products with nationwide Cash on Delivery, bKash, and Nagad checkout across all 64 districts.',
      targetQuestions: [
        'Does BanglaXpress offer Cash on Delivery across Bangladesh?',
        'What payment methods are accepted on BanglaXpress?',
        'How long does BanglaXpress take to deliver inside and outside Dhaka?'
      ],
      faqs: [
        {
          id: 'faq-home-1',
          question: 'Does BanglaXpress offer Cash on Delivery across Bangladesh?',
          answer:
            'Yes. BanglaXpress supports Cash on Delivery (COD) nationwide across Dhaka and all 64 districts of Bangladesh via verified courier partners.',
          intent: 'transactional',
          approved: true
        },
        {
          id: 'faq-home-2',
          question: 'Which payment methods can I use on BanglaXpress?',
          answer:
            'Customers can pay using Cash on Delivery, bKash, Nagad, and supported mobile financial service gateways during 1-click express checkout.',
          intent: 'informational',
          approved: true
        }
      ],
      schemaTypes: ['Organization', 'BreadcrumbList', 'FAQPage'],
      updatedAt: now
    }
  ];

  const providers: Array<{ provider: IntegrationProviderId; label: string }> = [
    { provider: 'ga4', label: 'Google Analytics 4 (GA4)' },
    { provider: 'gsc', label: 'Google Search Console' },
    { provider: 'pagespeed', label: 'Google PageSpeed Insights API' },
    { provider: 'meta_pixel', label: 'Meta Pixel & Conversions API' },
    { provider: 'meta_ads', label: 'Meta Marketing API (Ads)' }
  ];

  return {
    primarySiteUrl: normalizedSite,
    pagesMetadata: defaultStaticPages,
    aeoEntity: {
      organizationName: 'BanglaXpress',
      organizationUrl: normalizedSite,
      logoUrl: `${normalizedSite}/logo.png`,
      contactPhone: '+8801800000000',
      contactEmail: 'support@banglaxpress.store',
      city: 'Dhaka',
      country: 'BD',
      sameAsUrls: ['https://www.facebook.com/banglaxpress', 'https://www.instagram.com/banglaxpress'],
      authorName: 'BanglaXpress Editorial & Merchandising Team',
      authorCredentials: 'Verified E-commerce Product Specialists in Dhaka, Bangladesh',
      businessDescription:
        'BanglaXpress is a trusted Bangladeshi e-commerce destination for smart gadgets, consumer electronics, fashion accessories, and home essentials with fast nationwide delivery.',
      enableOrganizationSchema: true,
      enableProductSchema: true,
      enableBreadcrumbSchema: true,
      enableArticleSchema: true,
      enableFaqSchema: true,
      updatedAt: now
    },
    aeoPages: defaultAeoPages,
    technicalSeo: {
      primarySiteUrl: normalizedSite,
      robotsTxt: buildDefaultRobotsTxt(normalizedSite),
      sitemapEnabled: true,
      sitemapIncludeProducts: true,
      sitemapIncludeCategories: true,
      sitemapIncludeCollections: true,
      sitemapIncludeStaticPages: true,
      sitemapChangeFreq: 'daily',
      sitemapUseIndex: false,
      sitemapMaxUrlsPerFile: 50000,
      enforceTrailingSlash: false,
      enforceLowercaseUrls: true,
      defaultCanonicalEnforced: true,
      redirects: [],
      notFoundLogs: [],
      updatedAt: now,
      updatedBy: 'System Default'
    },
    technicalBackups: [],
    speedConfig: {
      enableLazyLoadingImages: true,
      enableResponsiveSrcset: true,
      preferWebpAvifHints: true,
      imageCompressionQuality: 82,
      staticAssetCacheMaxAgeSeconds: 2592000,
      enableHtmlCompressionHeaders: true,
      deferNonCriticalScripts: true,
      minifyInlineCssHints: true,
      enableFontDisplaySwap: true,
      preconnectDomains: ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'],
      cdnEnabled: false,
      cdnBaseUrl: '',
      thirdPartyScriptsAudit: [
        {
          id: 'script-meta-pixel',
          name: 'Meta Pixel (fbevents.js)',
          domain: 'connect.facebook.net',
          purpose: 'Conversion tracking & retargeting (consent-gated)',
          loadStrategy: 'async',
          enabled: true
        },
        {
          id: 'script-ga4-gtag',
          name: 'Google Analytics 4 (gtag.js)',
          domain: 'www.googletagmanager.com',
          purpose: 'Traffic & e-commerce funnel analytics',
          loadStrategy: 'async',
          enabled: false
        }
      ],
      updatedAt: now,
      updatedBy: 'System Default'
    },
    speedBackups: [],
    latestPageSpeed: null,
    integrations: providers.map((p) => {
      const isDefaultPixel = p.provider === 'meta_pixel';
      return {
        provider: p.provider,
        accountLabel: p.label,
        propertyOrAccountId: isDefaultPixel ? '1403167605017591' : '',
        siteUrl: p.provider === 'gsc' ? normalizedSite : undefined,
        encryptedAccessToken: '',
        encryptedRefreshToken: '',
        encryptedApiKey: '',
        encryptedClientId: '',
        encryptedClientSecret: '',
        tokenExpiresAt: null,
        connected: isDefaultPixel,
        status: isDefaultPixel ? ('connected' as const) : ('not_connected' as const),
        lastSyncedAt: null,
        lastTestedAt: null,
        lastError: null,
        updatedAt: isDefaultPixel ? now : null,
        updatedBy: isDefaultPixel ? 'System Default' : null
      };
    }),
    metaPixel: {
      pixelId: '1403167605017591',
      pageId: '1202988032893799',
      enabled: true,
      capiEnabled: false,
      hasCapiAccessToken: false,
      maskedCapiToken: '',
      testEventCode: 'TEST52276',
      requireUserConsent: false,
      consentBannerText:
        'BanglaXpress uses cookies and privacy-safe analytics to improve your shopping experience and measure marketing performance.',
      enabledEvents: defaultEnabledEvents,
      deduplicationEnabled: true,
      orderPurchaseDedupEnabled: true,
      updatedAt: now,
      updatedBy: 'System Default'
    },
    encryptedMetaCapiToken: '',
    metaPixelEvents: [],
    processedPurchaseOrderIds: [],
    recentEventIds: [],
    aiRecommendations: [],
    reportSchedule: {
      dailySeoReportEnabled: false,
      weeklyPerformanceReportEnabled: true,
      monthlyMarketingSummaryEnabled: true,
      recipientEmail: 'admin@banglaxpress.store',
      lastDispatchedAt: null
    },
    alertRules: [
      {
        id: 'alert-meta-pixel',
        key: 'meta_pixel_issues',
        label: 'Meta Pixel & CAPI Tracking Issues',
        description: 'Triggers when CAPI server events fail, duplicate events occur, or Pixel ID is missing.',
        enabled: true,
        thresholdNote: 'Alert on >= 1 failed CAPI dispatch or duplicate Purchase event',
        lastTriggeredAt: null
      },
      {
        id: 'alert-downtime',
        key: 'site_downtime',
        label: 'Website Availability & SSL Checks',
        description: 'Monitors primary domain HTTPS health and API endpoint responsiveness.',
        enabled: true,
        thresholdNote: 'Alert on HTTP >= 500 or SSL expiry within 14 days',
        lastTriggeredAt: null
      },
      {
        id: 'alert-critical-seo',
        key: 'critical_seo_errors',
        label: 'Critical Technical SEO Errors',
        description: 'Flags accidental Disallow: /, missing canonicals, duplicate titles, or 404 spikes.',
        enabled: true,
        thresholdNote: 'Alert when critical SEO issues > 0',
        lastTriggeredAt: null
      },
      {
        id: 'alert-speed',
        key: 'speed_degradation',
        label: 'Core Web Vitals Degradation',
        description: 'Flags Mobile PageSpeed score drops below 60 or LCP exceeding 4.0s.',
        enabled: true,
        thresholdNote: 'Mobile score < 60 or LCP > 4000ms',
        lastTriggeredAt: null
      },
      {
        id: 'alert-organic-drop',
        key: 'organic_traffic_drop',
        label: 'Organic Search Traffic Decline',
        description: 'Monitors connected Google Search Console clicks for period-over-period drops.',
        enabled: true,
        thresholdNote: 'Requires connected GSC; alert if clicks drop > 25%',
        lastTriggeredAt: null
      }
    ],
    syncLogs: [
      {
        id: `seo-sync-init-${Date.now()}`,
        timestamp: now,
        provider: 'seo_audit',
        action: 'Initialized SEO, AEO & Marketing Intelligence Module',
        status: 'success',
        details: `Primary site URL set to ${normalizedSite}. External analytics APIs await OAuth/token connection.`,
        actor: 'System'
      }
    ],
    lastSyncedAt: now
  };
}

export function appendSeoSyncLog(
  state: SeoMarketingState,
  entry: Omit<SeoSyncLogEntry, 'id' | 'timestamp'>
): void {
  state.syncLogs.unshift({
    id: `seo-log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    ...entry
  });
  if (state.syncLogs.length > 250) {
    state.syncLogs = state.syncLogs.slice(0, 250);
  }
}

const PRIVATE_DISALLOWED_PREFIXES = [
  '/admin',
  '/login',
  '/register',
  '/signin',
  '/signup',
  '/account',
  '/orders',
  '/checkout',
  '/cart',
  '/wishlist',
  '/compare',
  '/search',
  '/api'
];

export function isPrivateOrNonIndexablePath(rawPath: string): boolean {
  const clean = String(rawPath || '').trim().toLowerCase();
  if (!clean) return true;
  if (clean.includes('?') || clean.includes('#')) return true;
  const normalized = clean.startsWith('/') ? clean : `/${clean}`;
  return PRIVATE_DISALLOWED_PREFIXES.some(
    (prefix) => normalized === prefix || normalized.startsWith(`${prefix}/`)
  );
}

export function isProductPublicAndIndexable(prod: Product | null | undefined): boolean {
  if (!prod || !prod.id) return false;
  if (prod.status === 'draft' || prod.status === 'archived') return false;
  if (
    prod.dropshipApprovalStatus === 'draft' ||
    prod.dropshipApprovalStatus === 'pending_approval'
  ) {
    return false;
  }
  return true;
}

export function isCollectionPublicAndIndexable(
  col: StoreCollectionRecord | null | undefined
): boolean {
  if (!col || !col.title) return false;
  if (col.published === false || col.status === 'archived') return false;
  if (col.channels && col.channels.onlineStore === false) return false;
  return true;
}

function normalizeValidTimestamp(raw?: string | null): string | undefined {
  if (!raw || typeof raw !== 'string') return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  const ms = Date.parse(trimmed);
  if (!Number.isFinite(ms)) return undefined;
  return new Date(ms).toISOString();
}

export function buildUnifiedPagesList(
  state: SeoMarketingState,
  products: Product[],
  collections: StoreCollectionRecord[],
  cmsPages: CmsPageRecord[] = []
): SeoPageMetadataRecord[] {
  const site = normalizeCanonicalSiteUrl(
    state.technicalSeo.primarySiteUrl || state.primarySiteUrl || DEFAULT_PRIMARY_SITE_URL
  );
  const savedMap = new Map<string, SeoPageMetadataRecord>();
  for (const row of state.pagesMetadata) {
    savedMap.set(row.pageKey, row);
  }

  const cmsById = new Map<string, CmsPageRecord>();
  const cmsBySlug = new Map<string, CmsPageRecord>();
  for (const cp of cmsPages) {
    cmsById.set(cp.id, cp);
    if (cp.slug) cmsBySlug.set(cp.slug.toLowerCase(), cp);
  }

  const allPages: SeoPageMetadataRecord[] = [];
  const activeProducts = (Array.isArray(products) ? products : []).filter(isProductPublicAndIndexable);

  // 1. Static / Blog / Landing pages from persisted metadata
  let hasAllProductsPage = false;
  for (const rec of state.pagesMetadata) {
    if (rec.pageType === 'static' || rec.pageType === 'blog' || rec.pageType === 'landing') {
      const cleanPath = rec.path.startsWith('/') ? rec.path : `/${rec.path}`;
      if (isPrivateOrNonIndexablePath(cleanPath)) continue;

      let effectiveRobotsIndex = rec.robotsIndex;
      let effectiveUpdatedAt = normalizeValidTimestamp(rec.updatedAt);

      if (rec.pageKey.startsWith('cms:') && cmsPages.length > 0) {
        const cmsId = rec.pageKey.slice(4);
        const linkedCms = cmsById.get(cmsId) || cmsBySlug.get(cleanPath.toLowerCase());
        if (!linkedCms || linkedCms.status !== 'published') {
          effectiveRobotsIndex = 'noindex';
        } else {
          effectiveRobotsIndex = linkedCms.seo?.robotsIndex === 'noindex' ? 'noindex' : 'index';
          effectiveUpdatedAt = normalizeValidTimestamp(linkedCms.updatedAt) || effectiveUpdatedAt;
        }
      }

      if (cleanPath.toLowerCase() === '/all-products') {
        hasAllProductsPage = true;
      }

      allPages.push({
        ...rec,
        path: cleanPath,
        robotsIndex: effectiveRobotsIndex,
        canonicalUrl: normalizeCanonicalHref(rec.canonicalUrl || `${site}${cleanPath}`, site),
        sitemapLastMod: effectiveUpdatedAt,
        updatedAt: effectiveUpdatedAt || rec.updatedAt || ''
      });
    }
  }

  // Ensure /all-products catalog page is always represented
  if (!hasAllProductsPage) {
    const savedAll = savedMap.get('static:all-products');
    const latestProdTs = activeProducts
      .map((p) => normalizeValidTimestamp(p.updatedAt || p.createdAt))
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop();
    const allLastMod = normalizeValidTimestamp(savedAll?.updatedAt) || latestProdTs;
    allPages.push({
      pageKey: 'static:all-products',
      pageType: 'static',
      entityId: 'all-products',
      entityName: 'All Products Catalog',
      slug: 'all-products',
      path: '/all-products',
      seoTitle: savedAll?.seoTitle || 'All Products in Bangladesh | BanglaXpress',
      metaDescription:
        savedAll?.metaDescription ||
        `Browse ${activeProducts.length} authentic products on BanglaXpress with fast Cash on Delivery across Bangladesh.`,
      focusKeyword: savedAll?.focusKeyword || 'all products bangladesh',
      secondaryKeywords: savedAll?.secondaryKeywords || ['banglaxpress products', 'online shopping bd'],
      canonicalUrl: normalizeCanonicalHref(savedAll?.canonicalUrl || `${site}/all-products`, site),
      ogTitle: savedAll?.ogTitle || 'All Products — BanglaXpress',
      ogDescription:
        savedAll?.ogDescription ||
        'Explore our complete catalog of gadgets, electronics, kitchen appliances, and lifestyle essentials.',
      ogImage: savedAll?.ogImage || '',
      robotsIndex: savedAll?.robotsIndex || 'index',
      robotsFollow: savedAll?.robotsFollow || 'follow',
      h1Heading: savedAll?.h1Heading || 'All Products',
      bodyContent:
        savedAll?.bodyContent ||
        'Explore all active products across BanglaXpress collections with fast nationwide Cash on Delivery.',
      sitemapLastMod: allLastMod,
      updatedAt: allLastMod || '',
      updatedBy: savedAll?.updatedBy || 'Catalog Auto-Sync'
    });
  }

  // 2. Product pages (strictly real active public products — zero demo/fallback products)
  for (const prod of activeProducts) {
    const key = `product:${prod.id}`;
    const saved = savedMap.get(key);
    const catSlug = slugifyStoreSegment(prod.category || 'all');
    const prodSlug = slugifyStoreSegment(prod.slug || prod.name || prod.id);
    const path = `/${catSlug}/${prodSlug}`;
    const effectivePath = saved?.path ? (saved.path.startsWith('/') ? saved.path : `/${saved.path}`) : path;
    const bodyText = stripHtml(prod.description || prod.shortDescription || prod.banglaDescription || '');
    const defaultTitle =
      prod.seo?.title?.trim() || `${prod.name.trim().slice(0, 44)} | BanglaXpress`;
    const defaultDesc =
      prod.seo?.description?.trim() ||
      (bodyText
        ? `${bodyText.slice(0, 128)} Price ৳${prod.price} in Bangladesh.`
        : `Buy ${prod.name} at ৳${prod.price} from BanglaXpress. Fast Cash on Delivery across Bangladesh.`);

    const realLastMod =
      normalizeValidTimestamp(saved?.updatedAt) ||
      normalizeValidTimestamp(prod.updatedAt) ||
      normalizeValidTimestamp(prod.createdAt);

    allPages.push({
      pageKey: key,
      pageType: 'product',
      entityId: prod.id,
      entityName: prod.name,
      slug: saved?.slug || prodSlug,
      path: effectivePath,
      seoTitle: saved?.seoTitle ?? defaultTitle,
      metaDescription: saved?.metaDescription ?? defaultDesc.slice(0, 160),
      focusKeyword: saved?.focusKeyword ?? `${prod.name.split(' ').slice(0, 3).join(' ').toLowerCase()} price in bd`,
      secondaryKeywords:
        saved?.secondaryKeywords ??
        Array.from(new Set([prod.category, prod.brand, ...(prod.tags || [])].filter(Boolean))).slice(0, 6),
      canonicalUrl: normalizeCanonicalHref(saved?.canonicalUrl || `${site}${effectivePath}`, site),
      ogTitle: saved?.ogTitle || prod.seo?.ogTitle || defaultTitle,
      ogDescription: saved?.ogDescription || prod.seo?.ogDescription || defaultDesc.slice(0, 160),
      ogImage: saved?.ogImage || prod.seo?.ogImage || prod.images?.[0] || '',
      robotsIndex: saved?.robotsIndex || 'index',
      robotsFollow: saved?.robotsFollow || 'follow',
      h1Heading: saved?.h1Heading || prod.name,
      bodyContent: saved?.bodyContent ?? bodyText,
      imageAlts:
        saved?.imageAlts ||
        (prod.images || []).map((url, idx) => ({
          url,
          alt: idx === 0 ? `${prod.name} — BanglaXpress` : ''
        })),
      sitemapLastMod: realLastMod,
      updatedAt: realLastMod || '',
      updatedBy: saved?.updatedBy || 'Catalog Auto-Sync'
    });
  }

  // 3. Published Backend Collection / Category Pages (authoritative DB collections only)
  const publicCollections = (Array.isArray(collections) ? collections : []).filter(
    isCollectionPublicAndIndexable
  );
  for (const col of publicCollections) {
    const storeSlug = slugifyStoreSegment(col.title);
    const key = `collection:${col.id}`;
    const saved = savedMap.get(key);
    const defaultPath = `/${storeSlug}`;
    const effectivePath = saved?.path
      ? saved.path.startsWith('/')
        ? saved.path
        : `/${saved.path}`
      : defaultPath;
    const realLastMod =
      normalizeValidTimestamp(saved?.updatedAt) ||
      normalizeValidTimestamp(col.updatedAt) ||
      normalizeValidTimestamp(col.createdAt);

    allPages.push({
      pageKey: key,
      pageType: 'collection',
      entityId: col.id,
      entityName: col.title,
      slug: saved?.slug || storeSlug,
      path: effectivePath,
      seoTitle: saved?.seoTitle ?? `${col.title} Price in Bangladesh | BanglaXpress`,
      metaDescription:
        saved?.metaDescription ??
        (col.description ||
          `Shop ${col.title} online at BanglaXpress with transparent BDT pricing and fast Cash on Delivery across Bangladesh.`),
      focusKeyword: saved?.focusKeyword ?? `${col.title.toLowerCase()} bangladesh`,
      secondaryKeywords: saved?.secondaryKeywords ?? [col.title.toLowerCase(), 'banglaxpress collection'],
      canonicalUrl: normalizeCanonicalHref(saved?.canonicalUrl || `${site}${effectivePath}`, site),
      ogTitle: saved?.ogTitle || `${col.title} — BanglaXpress`,
      ogDescription: saved?.ogDescription || col.description || '',
      ogImage: saved?.ogImage || col.image || '',
      robotsIndex: saved?.robotsIndex || 'index',
      robotsFollow: saved?.robotsFollow || 'follow',
      h1Heading: saved?.h1Heading || col.title,
      bodyContent: saved?.bodyContent ?? col.description ?? '',
      sitemapLastMod: realLastMod,
      updatedAt: realLastMod || '',
      updatedBy: saved?.updatedBy || 'Collection Auto-Sync'
    });
  }

  return allPages;
}

export function runRealSiteSeoAudit(
  pages: SeoPageMetadataRecord[],
  technicalSeo: TechnicalSeoConfig
): SiteSeoAuditSummary {
  const titleCounts = new Map<string, number>();
  const descCounts = new Map<string, number>();
  const pathCounts = new Map<string, number>();

  for (const p of pages) {
    const t = p.seoTitle.trim().toLowerCase();
    const d = p.metaDescription.trim().toLowerCase();
    const u = p.path.trim().toLowerCase();
    if (t) titleCounts.set(t, (titleCounts.get(t) || 0) + 1);
    if (d) descCounts.set(d, (descCounts.get(d) || 0) + 1);
    if (u) pathCounts.set(u, (pathCounts.get(u) || 0) + 1);
  }

  const validPaths = new Set(pages.map((p) => p.path.toLowerCase()));
  const brokenLinksFound: Array<{ sourcePath: string; targetUrl: string; reason: string }> = [];
  const auditedPages: SeoPageAuditResult[] = [];

  for (const p of pages) {
    const issues: SeoAuditIssue[] = [];
    let score = 100;

    const title = p.seoTitle.trim();
    const desc = p.metaDescription.trim();
    const kw = p.focusKeyword.trim().toLowerCase();
    const body = stripHtml(p.bodyContent || '');
    const words = body ? body.split(/\s+/).filter(Boolean) : [];
    const wordCount = words.length;

    // 1. Title length (ideal 30-60)
    if (!title) {
      score -= 22;
      issues.push({
        id: `${p.pageKey}-no-title`,
        severity: 'critical',
        category: 'title',
        message: 'Missing SEO title tag',
        recommendation: 'Add a unique 30–60 character SEO title containing your primary focus keyword.'
      });
    } else if (title.length < 30 || title.length > 65) {
      score -= 8;
      issues.push({
        id: `${p.pageKey}-title-len`,
        severity: 'warning',
        category: 'title',
        message: `SEO title length is ${title.length} chars (recommended 30–60)`,
        recommendation:
          title.length < 30
            ? 'Expand the SEO title with descriptive product/brand attributes.'
            : 'Trim the SEO title under 60 characters to avoid SERP truncation.'
      });
    }

    // 2. Meta description length (ideal 120-160)
    if (!desc) {
      score -= 18;
      issues.push({
        id: `${p.pageKey}-no-desc`,
        severity: 'critical',
        category: 'meta_description',
        message: 'Missing meta description',
        recommendation: 'Write a compelling 120–160 character meta description with a clear value proposition.'
      });
    } else if (desc.length < 110 || desc.length > 165) {
      score -= 7;
      issues.push({
        id: `${p.pageKey}-desc-len`,
        severity: 'warning',
        category: 'meta_description',
        message: `Meta description is ${desc.length} chars (recommended 120–160)`,
        recommendation: 'Adjust meta description length to 120–160 characters for optimal snippet display.'
      });
    }

    // 3. Focus keyword placement
    if (!kw) {
      score -= 10;
      issues.push({
        id: `${p.pageKey}-no-kw`,
        severity: 'warning',
        category: 'keyword',
        message: 'No focus keyword assigned',
        recommendation: 'Define a target search query (e.g., product name + "price in bd").'
      });
    } else {
      const kwTokens = kw.split(/\s+/).filter((t) => t.length > 2);
      const titleLower = title.toLowerCase();
      const descLower = desc.toLowerCase();
      const titleHasKw =
        titleLower.includes(kw) ||
        (kwTokens.length > 0 && kwTokens.filter((t) => titleLower.includes(t)).length >= Math.ceil(kwTokens.length * 0.6));
      if (!titleHasKw) {
        score -= 7;
        issues.push({
          id: `${p.pageKey}-kw-title`,
          severity: 'warning',
          category: 'keyword',
          message: `Focus keyword "${p.focusKeyword}" is not strongly reflected in the SEO title`,
          recommendation: 'Place the primary keyword naturally near the start of the SEO title.'
        });
      }
      if (!descLower.includes(kwTokens[0] || kw)) {
        score -= 4;
        issues.push({
          id: `${p.pageKey}-kw-desc`,
          severity: 'info',
          category: 'keyword',
          message: 'Focus keyword absent from meta description',
          recommendation: 'Include the focus keyword in the meta description to improve search relevance.'
        });
      }
    }

    // 4. Headings
    if (!p.h1Heading?.trim()) {
      score -= 8;
      issues.push({
        id: `${p.pageKey}-no-h1`,
        severity: 'warning',
        category: 'headings',
        message: 'Missing primary H1 heading',
        recommendation: 'Ensure every page renders exactly one descriptive H1 heading.'
      });
    }

    // 5. Image Alt Text
    const imgAlts = p.imageAlts || [];
    const totalImagesCount = imgAlts.length || (p.ogImage ? 1 : 0);
    const missingAltCount = imgAlts.filter((im) => !im.alt?.trim()).length;
    if (missingAltCount > 0) {
      score -= Math.min(10, missingAltCount * 3);
      issues.push({
        id: `${p.pageKey}-alt`,
        severity: 'warning',
        category: 'images',
        message: `${missingAltCount} of ${totalImagesCount} gallery image(s) missing descriptive alt text`,
        recommendation: 'Add concise, factual alt text to every product and banner image.'
      });
    }
    if (!p.ogImage?.trim()) {
      score -= 5;
      issues.push({
        id: `${p.pageKey}-no-og-img`,
        severity: 'info',
        category: 'images',
        message: 'Missing Open Graph social share image',
        recommendation: 'Assign a 1200×630px social preview image for Facebook, WhatsApp, and Twitter sharing.'
      });
    }

    // 6. Content quality / thin content
    if (wordCount < 25) {
      score -= 10;
      issues.push({
        id: `${p.pageKey}-thin-content`,
        severity: 'warning',
        category: 'content',
        message: `Thin body copy (${wordCount} words)`,
        recommendation: 'Expand on-page copy with genuine specifications, usage details, and delivery info.'
      });
    }

    // 7. URL & Canonical structure
    if (/[A-Z\s_]/.test(p.path)) {
      score -= 5;
      issues.push({
        id: `${p.pageKey}-url-format`,
        severity: 'warning',
        category: 'url',
        message: `URL path "${p.path}" contains uppercase, underscores, or spaces`,
        recommendation: 'Use lowercase hyphen-separated URL slugs for clean crawlability.'
      });
    }
    if (!p.canonicalUrl?.startsWith('https://')) {
      score -= 8;
      issues.push({
        id: `${p.pageKey}-canonical`,
        severity: 'critical',
        category: 'indexing',
        message: 'Canonical URL missing or not HTTPS',
        recommendation: `Set an absolute HTTPS canonical URL under ${technicalSeo.primarySiteUrl}.`
      });
    }

    // 8. Duplicate Title & Meta Description checks
    const hasDuplicateTitle = Boolean(title && (titleCounts.get(title.toLowerCase()) || 0) > 1);
    const hasDuplicateDescription = Boolean(desc && (descCounts.get(desc.toLowerCase()) || 0) > 1);
    if (hasDuplicateTitle) {
      score -= 12;
      issues.push({
        id: `${p.pageKey}-dup-title`,
        severity: 'critical',
        category: 'duplicate',
        message: 'Duplicate SEO title detected across multiple pages',
        recommendation: 'Make each page title distinct to prevent keyword cannibalization.'
      });
    }
    if (hasDuplicateDescription) {
      score -= 8;
      issues.push({
        id: `${p.pageKey}-dup-desc`,
        severity: 'warning',
        category: 'duplicate',
        message: 'Duplicate meta description shared with another page',
        recommendation: 'Write a unique meta description tailored to this specific page.'
      });
    }

    // 9. Internal & Broken link extraction from body HTML/content
    const hrefMatches = Array.from((p.bodyContent || '').matchAll(/href=["']([^"']+)["']/gi)).map(
      (m) => m[1]
    );
    let internalLinksCount = hrefMatches.filter(
      (u) => u.startsWith('/') || u.startsWith(technicalSeo.primarySiteUrl)
    ).length;
    if (p.pageType === 'product' || p.pageType === 'category' || p.pageType === 'static') {
      // Storefront navigation & breadcrumbs naturally link home + category
      internalLinksCount = Math.max(internalLinksCount, 2);
    }
    let brokenLinksCount = 0;
    for (const href of hrefMatches) {
      if (href.startsWith('/')) {
        const cleanHref = href.split('?')[0].split('#')[0].toLowerCase();
        if (cleanHref !== '/' && !validPaths.has(cleanHref)) {
          brokenLinksCount++;
          brokenLinksFound.push({
            sourcePath: p.path,
            targetUrl: href,
            reason: 'Internal target path does not match any active page or redirect'
          });
        }
      }
    }
    if (brokenLinksCount > 0) {
      score -= 12;
      issues.push({
        id: `${p.pageKey}-broken-links`,
        severity: 'critical',
        category: 'links',
        message: `${brokenLinksCount} broken internal link(s) detected in page content`,
        recommendation: 'Update or remove broken internal href targets, or add a 301 redirect.'
      });
    }

    // 10. Indexing setting check
    const indexable = p.robotsIndex !== 'noindex';

    auditedPages.push({
      pageKey: p.pageKey,
      pageType: p.pageType,
      entityName: p.entityName,
      path: p.path,
      score: Math.max(0, Math.min(100, Math.round(score))),
      titleLength: title.length,
      metaDescriptionLength: desc.length,
      wordCount,
      internalLinksCount,
      brokenLinksCount,
      missingAltCount,
      totalImagesCount,
      hasDuplicateTitle,
      hasDuplicateDescription,
      indexable,
      issues
    });
  }

  // Also include unresolved 404 logs in brokenLinksFound
  for (const log404 of technicalSeo.notFoundLogs) {
    if (!log404.resolvedRedirectTo) {
      brokenLinksFound.push({
        sourcePath: log404.referrer || '(External / Direct)',
        targetUrl: log404.path,
        reason: `Live 404 Not Found (${log404.hits} hit${log404.hits === 1 ? '' : 's'})`
      });
    }
  }

  const totalPagesAudited = auditedPages.length;
  const overallHealthScore =
    totalPagesAudited > 0
      ? Math.round(auditedPages.reduce((sum, p) => sum + p.score, 0) / totalPagesAudited)
      : 100;

  const duplicateTitlesCount = Array.from(titleCounts.values()).filter((v) => v > 1).length;
  const duplicateDescriptionsCount = Array.from(descCounts.values()).filter((v) => v > 1).length;
  const duplicateUrlsCount = Array.from(pathCounts.values()).filter((v) => v > 1).length;

  return {
    overallHealthScore,
    totalPagesAudited,
    indexablePagesCount: auditedPages.filter((p) => p.indexable).length,
    noindexPagesCount: auditedPages.filter((p) => !p.indexable).length,
    pagesWithIssuesCount: auditedPages.filter((p) => p.issues.length > 0).length,
    criticalIssuesCount: auditedPages.reduce(
      (sum, p) => sum + p.issues.filter((i) => i.severity === 'critical').length,
      0
    ),
    warningIssuesCount: auditedPages.reduce(
      (sum, p) => sum + p.issues.filter((i) => i.severity === 'warning').length,
      0
    ),
    duplicateTitlesCount,
    duplicateDescriptionsCount,
    duplicateUrlsCount,
    missingMetadataPagesCount: auditedPages.filter(
      (p) => p.titleLength === 0 || p.metaDescriptionLength === 0
    ).length,
    brokenLinksFound: brokenLinksFound.slice(0, 50),
    pages: auditedPages,
    lastAuditedAt: new Date().toISOString()
  };
}

export function runRealAeoAudit(
  pages: SeoPageMetadataRecord[],
  aeoEntity: AeoEntityConfig,
  aeoPages: AeoPageRecord[]
): AeoAuditSummary {
  const aeoMap = new Map<string, AeoPageRecord>();
  for (const ap of aeoPages) {
    aeoMap.set(ap.pageKey, ap);
  }

  const results: AeoPageAuditItem[] = [];
  let pagesWithFaqs = 0;
  let pagesWithValidSchema = 0;
  let weakDirectAnswersCount = 0;

  for (const p of pages) {
    const rec = aeoMap.get(p.pageKey);
    const issues: string[] = [];
    let score = 40; // Base for having clean canonical & semantic page

    const faqCount = rec?.faqs?.filter((f) => f.question.trim() && f.answer.trim()).length || 0;
    const hasFaqSchema = faqCount >= 2 && aeoEntity.enableFaqSchema;
    const hasDirectAnswer = Boolean(rec?.directAnswerSummary && rec.directAnswerSummary.trim().length >= 50);
    const hasEntitySchema =
      (p.pageType === 'product' && aeoEntity.enableProductSchema) ||
      (p.pageType === 'blog' && aeoEntity.enableArticleSchema) ||
      (p.pageType === 'static' && aeoEntity.enableOrganizationSchema) ||
      aeoEntity.enableBreadcrumbSchema;

    if (hasEntitySchema) {
      score += 20;
      pagesWithValidSchema++;
    } else {
      issues.push('Enable Organization, Product, Article, or BreadcrumbList JSON-LD schema.');
    }

    if (hasDirectAnswer) {
      score += 20;
    } else {
      weakDirectAnswersCount++;
      issues.push('Add a concise 50–250 character direct-answer summary for AI answer extraction.');
    }

    if (faqCount >= 2) {
      score += 20;
      pagesWithFaqs++;
    } else if (faqCount === 1) {
      score += 10;
      pagesWithFaqs++;
      issues.push('Add at least 1 more customer question & factual answer to strengthen FAQPage schema.');
    } else {
      issues.push('Missing structured FAQ pairs for buyer questions (price, delivery, warranty, specs).');
    }

    results.push({
      pageKey: p.pageKey,
      pageType: p.pageType,
      entityName: p.entityName,
      path: p.path,
      aeoScore: Math.min(100, score),
      hasFaqSchema,
      faqCount,
      hasDirectAnswer,
      hasEntitySchema,
      issues
    });
  }

  const overallAeoScore =
    results.length > 0
      ? Math.round(results.reduce((sum, r) => sum + r.aeoScore, 0) / results.length)
      : 0;

  return {
    overallAeoScore,
    pagesWithFaqs,
    pagesMissingFaqs: results.length - pagesWithFaqs,
    pagesWithValidSchema,
    pagesMissingSchema: results.length - pagesWithValidSchema,
    weakDirectAnswersCount,
    pages: results,
    lastAuditedAt: new Date().toISOString()
  };
}

export interface SitemapUrlEntry {
  loc: string;
  path: string;
  pageType: SeoPageType;
  lastmod?: string;
  changefreq: 'daily' | 'weekly' | 'monthly';
  priority: string;
  images: Array<{ loc: string; title?: string }>;
}

export interface GeneratedSitemapBundle {
  mainXml: string;
  pagesXml: string;
  collectionsXml: string;
  blogsXml: string;
  productsSitemaps: string[];
  status: SitemapStatusReport;
}

let sitemapBundleCache: { fingerprint: string; bundle: GeneratedSitemapBundle } | null = null;

export function invalidateSitemapCache(): void {
  sitemapBundleCache = null;
}

function escapeXml(s: string): string {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&apos;');
}

function resolveSitemapImageUrl(rawUrl: string, site: string): string | null {
  const trimmed = String(rawUrl || '').trim();
  if (!trimmed) return null;
  if (
    trimmed.startsWith('data:') ||
    trimmed.startsWith('blob:') ||
    trimmed.startsWith('javascript:') ||
    trimmed === '/favicon.svg'
  ) {
    return null;
  }
  if (trimmed.startsWith('/')) {
    return `${site}${trimmed}`;
  }
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') return null;
    if (parsed.hostname.toLowerCase() === 'www.banglaxpress.store') {
      parsed.hostname = 'banglaxpress.store';
      parsed.protocol = 'https:';
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function renderUrlsetXml(entries: SitemapUrlEntry[]): string {
  const hasImages = entries.some((e) => e.images.length > 0);
  const rootAttrs = hasImages
    ? 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:image="http://www.google.com/schemas/sitemap-image/1.1"'
    : 'xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"';

  const urlsXml = entries
    .map((e) => {
      const lines = [`  <url>`, `    <loc>${escapeXml(e.loc)}</loc>`];
      if (e.lastmod) {
        lines.push(`    <lastmod>${escapeXml(e.lastmod)}</lastmod>`);
      }
      lines.push(`    <changefreq>${e.changefreq}</changefreq>`);
      lines.push(`    <priority>${e.priority}</priority>`);
      for (const img of e.images) {
        lines.push(`    <image:image>`);
        lines.push(`      <image:loc>${escapeXml(img.loc)}</image:loc>`);
        if (img.title) {
          lines.push(`      <image:title>${escapeXml(img.title)}</image:title>`);
        }
        lines.push(`    </image:image>`);
      }
      lines.push(`  </url>`);
      return lines.join('\n');
    })
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset ${rootAttrs}>\n${urlsXml}\n</urlset>\n`;
}

function renderSitemapIndexXml(
  items: Array<{ loc: string; lastmod?: string }>
): string {
  const body = items
    .map((item) => {
      const lines = [`  <sitemap>`, `    <loc>${escapeXml(item.loc)}</loc>`];
      if (item.lastmod) {
        lines.push(`    <lastmod>${escapeXml(item.lastmod)}</lastmod>`);
      }
      lines.push(`  </sitemap>`);
      return lines.join('\n');
    })
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</sitemapindex>\n`;
}

export function buildSitemapBundle(
  state: SeoMarketingState,
  products: Product[],
  collections: StoreCollectionRecord[],
  cmsPages: CmsPageRecord[] = [],
  bypassCache = false
): GeneratedSitemapBundle {
  const site = normalizeCanonicalSiteUrl(
    state.technicalSeo.primarySiteUrl || state.primarySiteUrl || DEFAULT_PRIMARY_SITE_URL
  );
  const cfg = state.technicalSeo;
  const maxUrlsPerFile = Math.max(
    100,
    Math.min(50000, Number(cfg.sitemapMaxUrlsPerFile) || 50000)
  );
  const redirects = Array.isArray(cfg.redirects) ? cfg.redirects : [];

  const fingerprint = JSON.stringify({
    site,
    flags: [
      cfg.sitemapEnabled,
      cfg.sitemapIncludeProducts,
      cfg.sitemapIncludeCategories,
      cfg.sitemapIncludeCollections,
      cfg.sitemapIncludeStaticPages,
      cfg.sitemapChangeFreq,
      cfg.sitemapUseIndex,
      maxUrlsPerFile
    ],
    redirects: redirects.filter((r) => r.enabled).map((r) => [r.fromPath, r.toPath]),
    products: (products || []).map((p) => [
      p.id,
      p.slug,
      p.category,
      p.status,
      p.dropshipApprovalStatus,
      p.updatedAt,
      p.images?.[0]
    ]),
    collections: (collections || []).map((c) => [
      c.id,
      c.title,
      c.slug,
      c.published,
      c.status,
      c.channels?.onlineStore,
      c.updatedAt
    ]),
    cmsPages: (cmsPages || []).map((cp) => [
      cp.id,
      cp.slug,
      cp.status,
      cp.updatedAt,
      cp.seo?.robotsIndex
    ]),
    pagesMeta: (state.pagesMetadata || []).map((m) => [
      m.pageKey,
      m.path,
      m.canonicalUrl,
      m.robotsIndex,
      m.updatedAt
    ])
  });

  if (!bypassCache && sitemapBundleCache && sitemapBundleCache.fingerprint === fingerprint) {
    return sitemapBundleCache.bundle;
  }

  const allPages = buildUnifiedPagesList(state, products, collections, cmsPages);
  const productById = new Map<string, Product>();
  for (const p of products || []) {
    if (p?.id) productById.set(p.id, p);
  }

  const activeRedirectFromPaths = new Set(
    redirects
      .filter((r) => r.enabled && r.fromPath)
      .map((r) => r.fromPath.trim().toLowerCase())
  );

  const excludedCounts = {
    draftOrUnapprovedProducts: (products || []).filter((p) => !isProductPublicAndIndexable(p)).length,
    unpublishedCollections: (collections || []).filter((c) => !isCollectionPublicAndIndexable(c)).length,
    nonPublicCmsPages: (cmsPages || []).filter((cp) => cp.status !== 'published').length,
    noindexPages: 0,
    redirectedPaths: 0,
    duplicatesRemoved: 0
  };

  const seenLocs = new Set<string>();
  const entries: SitemapUrlEntry[] = [];
  const warnings: string[] = [];

  for (const p of allPages) {
    if (p.robotsIndex === 'noindex') {
      excludedCounts.noindexPages++;
      continue;
    }
    if (p.pageType === 'product' && !cfg.sitemapIncludeProducts) continue;
    if (
      p.pageType === 'collection' &&
      !cfg.sitemapIncludeCollections &&
      !cfg.sitemapIncludeCategories
    ) {
      continue;
    }
    if (
      (p.pageType === 'static' || p.pageType === 'blog' || p.pageType === 'landing') &&
      !cfg.sitemapIncludeStaticPages
    ) {
      continue;
    }

    const cleanPath = p.path.startsWith('/') ? p.path : `/${p.path}`;
    if (isPrivateOrNonIndexablePath(cleanPath)) continue;

    if (activeRedirectFromPaths.has(cleanPath.toLowerCase())) {
      excludedCounts.redirectedPaths++;
      continue;
    }

    const rawLoc = `${site}${cleanPath === '/' ? '/' : cleanPath.replace(/\/+$/, '')}`;
    const normLoc = rawLoc.replace(/([^:]\/)\/+/g, '$1');
    if (normLoc.includes('?') || normLoc.includes('#')) continue;

    const dedupKey = normLoc.toLowerCase();
    if (seenLocs.has(dedupKey)) {
      excludedCounts.duplicatesRemoved++;
      continue;
    }
    seenLocs.add(dedupKey);

    let images: Array<{ loc: string; title?: string }> = [];
    if (p.pageType === 'product') {
      const prod = productById.get(p.entityId);
      const rawImgs = Array.from(
        new Set([...(prod?.images || []), p.ogImage || ''].filter(Boolean))
      );
      images = rawImgs
        .map((imgUrl) => resolveSitemapImageUrl(imgUrl, site))
        .filter((u): u is string => Boolean(u))
        .slice(0, 5)
        .map((loc) => ({ loc, title: p.entityName }));
    }

    const priority =
      cleanPath === '/'
        ? '1.0'
        : cleanPath === '/all-products'
        ? '0.9'
        : p.pageType === 'product'
        ? '0.9'
        : p.pageType === 'collection'
        ? '0.8'
        : p.pageType === 'blog' || p.pageType === 'landing'
        ? '0.7'
        : '0.6';

    const changefreq: 'daily' | 'weekly' | 'monthly' =
      cleanPath === '/' || p.pageType === 'product' || p.pageType === 'collection'
        ? cfg.sitemapChangeFreq || 'daily'
        : p.pageType === 'blog'
        ? 'weekly'
        : 'weekly';

    entries.push({
      loc: normLoc,
      path: cleanPath,
      pageType: p.pageType,
      lastmod: p.sitemapLastMod,
      changefreq,
      priority,
      images
    });
  }

  const productEntries = entries.filter((e) => e.pageType === 'product');
  const collectionEntries = entries.filter((e) => e.pageType === 'collection');
  const blogEntries = entries.filter((e) => e.pageType === 'blog');
  const pageEntries = entries.filter(
    (e) => e.pageType === 'static' || e.pageType === 'landing'
  );

  // Split products into chunked sitemaps if needed
  const productsSitemaps: string[] = [];
  if (productEntries.length === 0) {
    productsSitemaps.push(renderUrlsetXml([]));
  } else {
    for (let i = 0; i < productEntries.length; i += maxUrlsPerFile) {
      productsSitemaps.push(renderUrlsetXml(productEntries.slice(i, i + maxUrlsPerFile)));
    }
  }

  const pagesXml = renderUrlsetXml(pageEntries);
  const collectionsXml = renderUrlsetXml(collectionEntries);
  const blogsXml = renderUrlsetXml(blogEntries);

  const subSitemaps: SitemapStatusReport['subSitemaps'] = [];
  const maxLastMod = (list: SitemapUrlEntry[]): string | undefined =>
    list
      .map((e) => e.lastmod)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop();

  if (pageEntries.length > 0) {
    subSitemaps.push({
      path: '/sitemap-pages.xml',
      url: `${site}/sitemap-pages.xml`,
      count: pageEntries.length,
      type: 'pages'
    });
  }
  if (collectionEntries.length > 0) {
    subSitemaps.push({
      path: '/sitemap-collections.xml',
      url: `${site}/sitemap-collections.xml`,
      count: collectionEntries.length,
      type: 'collections'
    });
  }
  if (productsSitemaps.length === 1) {
    if (productEntries.length > 0) {
      subSitemaps.push({
        path: '/sitemap-products.xml',
        url: `${site}/sitemap-products.xml`,
        count: productEntries.length,
        type: 'products'
      });
    }
  } else {
    productsSitemaps.forEach((_, idx) => {
      const sliceCount = productEntries.slice(idx * maxUrlsPerFile, (idx + 1) * maxUrlsPerFile).length;
      subSitemaps.push({
        path: `/sitemap-products-${idx + 1}.xml`,
        url: `${site}/sitemap-products-${idx + 1}.xml`,
        count: sliceCount,
        type: 'products'
      });
    });
  }
  if (blogEntries.length > 0) {
    subSitemaps.push({
      path: '/sitemap-blogs.xml',
      url: `${site}/sitemap-blogs.xml`,
      count: blogEntries.length,
      type: 'blogs'
    });
  }

  const isSitemapIndex = Boolean(cfg.sitemapUseIndex) || entries.length > maxUrlsPerFile;
  let mainXml: string;
  if (isSitemapIndex) {
    const indexItems: Array<{ loc: string; lastmod?: string }> = [];
    if (pageEntries.length > 0) {
      indexItems.push({ loc: `${site}/sitemap-pages.xml`, lastmod: maxLastMod(pageEntries) });
    }
    if (collectionEntries.length > 0) {
      indexItems.push({
        loc: `${site}/sitemap-collections.xml`,
        lastmod: maxLastMod(collectionEntries)
      });
    }
    if (productsSitemaps.length === 1 && productEntries.length > 0) {
      indexItems.push({ loc: `${site}/sitemap-products.xml`, lastmod: maxLastMod(productEntries) });
    } else if (productsSitemaps.length > 1) {
      productsSitemaps.forEach((_, idx) => {
        const chunk = productEntries.slice(idx * maxUrlsPerFile, (idx + 1) * maxUrlsPerFile);
        indexItems.push({
          loc: `${site}/sitemap-products-${idx + 1}.xml`,
          lastmod: maxLastMod(chunk)
        });
      });
    }
    if (blogEntries.length > 0) {
      indexItems.push({ loc: `${site}/sitemap-blogs.xml`, lastmod: maxLastMod(blogEntries) });
    }
    mainXml = renderSitemapIndexXml(indexItems);
  } else {
    mainXml = renderUrlsetXml(entries);
  }

  if (site.includes('www.')) {
    warnings.push('Primary URL includes www.; canonicalize to https://banglaxpress.store.');
  }
  if (productEntries.length === 0 && cfg.sitemapIncludeProducts) {
    warnings.push('No published public products matched for sitemap inclusion.');
  }

  const status: SitemapStatusReport = {
    lastGeneratedAt: new Date().toISOString(),
    totalUrls: entries.length,
    isSitemapIndex,
    maxUrlsPerFile,
    counts: {
      homepage: entries.some((e) => e.path === '/') ? 1 : 0,
      allProducts: entries.some((e) => e.path === '/all-products') ? 1 : 0,
      products: productEntries.length,
      collections: collectionEntries.length,
      pages: pageEntries.filter((e) => e.path !== '/' && e.path !== '/all-products').length,
      blogs: blogEntries.length
    },
    excludedCounts,
    subSitemaps,
    warnings,
    lastError: null
  };

  const bundle: GeneratedSitemapBundle = {
    mainXml,
    pagesXml,
    collectionsXml,
    blogsXml,
    productsSitemaps,
    status
  };

  sitemapBundleCache = { fingerprint, bundle };
  return bundle;
}

export function generateDynamicSitemapXml(
  state: SeoMarketingState,
  pages: SeoPageMetadataRecord[]
): string {
  const site = normalizeCanonicalSiteUrl(
    state.technicalSeo.primarySiteUrl || state.primarySiteUrl || DEFAULT_PRIMARY_SITE_URL
  );
  const cfg = state.technicalSeo;
  const freq = cfg.sitemapChangeFreq || 'daily';
  const activeRedirectFromPaths = new Set(
    (cfg.redirects || [])
      .filter((r) => r.enabled && r.fromPath)
      .map((r) => r.fromPath.trim().toLowerCase())
  );

  const seenLocs = new Set<string>();
  const entries: SitemapUrlEntry[] = [];

  for (const p of pages) {
    if (p.robotsIndex === 'noindex') continue;
    if (p.pageType === 'product' && !cfg.sitemapIncludeProducts) continue;
    if (
      (p.pageType === 'collection' || p.pageType === 'category') &&
      !cfg.sitemapIncludeCollections &&
      !cfg.sitemapIncludeCategories
    ) {
      continue;
    }
    if (
      (p.pageType === 'static' || p.pageType === 'blog' || p.pageType === 'landing') &&
      !cfg.sitemapIncludeStaticPages
    ) {
      continue;
    }
    const cleanPath = p.path.startsWith('/') ? p.path : `/${p.path}`;
    if (isPrivateOrNonIndexablePath(cleanPath)) continue;
    if (activeRedirectFromPaths.has(cleanPath.toLowerCase())) continue;

    const loc = `${site}${cleanPath === '/' ? '/' : cleanPath.replace(/\/+$/, '')}`;
    const dedupKey = loc.toLowerCase();
    if (seenLocs.has(dedupKey)) continue;
    seenLocs.add(dedupKey);

    entries.push({
      loc,
      path: cleanPath,
      pageType: p.pageType,
      lastmod: p.sitemapLastMod || normalizeValidTimestamp(p.updatedAt),
      changefreq: freq,
      priority:
        cleanPath === '/'
          ? '1.0'
          : cleanPath === '/all-products' || p.pageType === 'product'
          ? '0.9'
          : p.pageType === 'collection' || p.pageType === 'category'
          ? '0.8'
          : '0.7',
      images: []
    });
  }

  return renderUrlsetXml(entries);
}

export function validateRedirectRules(redirects: RedirectRuleRecord[]): { valid: boolean; error?: string } {
  const map = new Map<string, string>();
  for (const r of redirects) {
    if (!r.enabled) continue;
    const from = String(r?.fromPath || '').trim().toLowerCase();
    const to = String(r?.toPath || '').trim().toLowerCase();
    if (!from || !from.startsWith('/')) {
      return { valid: false, error: `Source path "${r?.fromPath || ''}" must start with "/".` };
    }
    if (!to || (!to.startsWith('/') && !to.startsWith('https://'))) {
      return { valid: false, error: `Target "${r?.toPath || ''}" must start with "/" or "https://".` };
    }
    if (from === to) {
      return { valid: false, error: `Redirect loop detected: "${r.fromPath}" cannot redirect to itself.` };
    }
    map.set(from, to);
  }
  // Cycle detection
  for (const [start] of map.entries()) {
    const visited = new Set<string>([start]);
    let curr = map.get(start);
    let hops = 0;
    while (curr && map.has(curr) && hops < 15) {
      if (visited.has(curr)) {
        return {
          valid: false,
          error: `Redirect loop cycle detected involving "${start}" -> "${curr}".`
        };
      }
      visited.add(curr);
      curr = map.get(curr);
      hops++;
    }
  }
  return { valid: true };
}

export function validateRobotsTxtSafety(robotsTxt: string): {
  safe: boolean;
  warnings: string[];
} {
  const warnings: string[] = [];
  const lines = robotsTxt.split(/\r?\n/).map((l) => l.trim());
  let wildcardAgent = false;
  for (const line of lines) {
    if (/^user-agent:\s*\*$/i.test(line)) {
      wildcardAgent = true;
    } else if (/^user-agent:/i.test(line)) {
      wildcardAgent = false;
    } else if (wildcardAgent && /^disallow:\s*\/$/i.test(line)) {
      warnings.push(
        'CRITICAL: "Disallow: /" under "User-agent: *" will de-index the entire BanglaXpress website from Google!'
      );
    }
  }
  const sitemapLines = lines.filter((l) => /^sitemap:/i.test(l));
  if (sitemapLines.length === 0) {
    warnings.push('No "Sitemap:" directive found. Include Sitemap: https://banglaxpress.store/sitemap.xml.');
  } else if (sitemapLines.some((l) => /http:\/\//i.test(l) || /www\.banglaxpress\.store/i.test(l))) {
    warnings.push(
      'Canonical Sitemap directive should use non-www HTTPS: Sitemap: https://banglaxpress.store/sitemap.xml.'
    );
  }
  return { safe: warnings.filter((w) => w.startsWith('CRITICAL')).length === 0, warnings };
}

// ============================================================
// LIVE GOOGLE PAGESPEED INSIGHTS API v5 + CrUX
// ============================================================
function parseLighthouseStrategy(raw: any): CoreWebVitalsMetrics | null {
  if (!raw || !raw.lighthouseResult) return null;
  const lr = raw.lighthouseResult;
  const cats = lr.categories || {};
  const audits = lr.audits || {};
  const crux = raw.loadingExperience || raw.originLoadingExperience || {};

  const numOrNull = (val: unknown): number | null =>
    typeof val === 'number' && Number.isFinite(val) ? val : null;

  const scorePct = (s: unknown): number | null =>
    typeof s === 'number' && Number.isFinite(s) ? Math.round(s * 100) : null;

  const cruxInp = numOrNull(crux?.metrics?.INTERACTION_TO_NEXT_PAINT?.percentile);
  const lhInp = numOrNull(audits['interaction-to-next-paint']?.numericValue);
  const cruxLcp = numOrNull(crux?.metrics?.LARGEST_CONTENTFUL_PAINT_MS?.percentile);
  const lhLcp = numOrNull(audits['largest-contentful-paint']?.numericValue);
  const cruxClsRaw = numOrNull(crux?.metrics?.CUMULATIVE_LAYOUT_SHIFT_SCORE?.percentile);
  const cruxCls = cruxClsRaw !== null ? Number((cruxClsRaw / 100).toFixed(3)) : null;
  const lhCls = numOrNull(audits['cumulative-layout-shift']?.numericValue);

  const lcpMs = cruxLcp ?? lhLcp;
  const inpMs = cruxInp ?? lhInp;
  const cls = cruxCls ?? lhCls;

  const lcpSource = cruxLcp !== null ? 'crux' : lhLcp !== null ? 'lighthouse' : undefined;
  const inpSource = cruxInp !== null ? 'crux' : lhInp !== null ? 'lighthouse' : undefined;
  const clsSource = cruxCls !== null ? 'crux' : lhCls !== null ? 'lighthouse' : undefined;

  const opportunities = Object.entries(audits)
    .map(([id, a]: [string, any]) => ({
      id,
      title: String(a?.title || id),
      description: String(a?.description || ''),
      displayValue: a?.displayValue ? String(a.displayValue) : undefined,
      savingsMs: numOrNull(a?.details?.overallSavingsMs) ?? undefined,
      savingsBytes: numOrNull(a?.details?.overallSavingsBytes) ?? undefined,
      score: typeof a?.score === 'number' ? Math.round(a.score * 100) : null
    }))
    .filter((o) => (o.savingsMs && o.savingsMs > 50) || (o.savingsBytes && o.savingsBytes > 10000))
    .sort((a, b) => (b.savingsMs || 0) - (a.savingsMs || 0))
    .slice(0, 12);

  const totalBytes = numOrNull(audits['total-byte-weight']?.numericValue);
  const unusedJs = numOrNull(audits['unused-javascript']?.details?.overallSavingsBytes);
  const unusedCss = numOrNull(audits['unused-css-rules']?.details?.overallSavingsBytes);
  const imgSavings =
    (numOrNull(audits['modern-image-formats']?.details?.overallSavingsBytes) || 0) +
    (numOrNull(audits['uses-optimized-images']?.details?.overallSavingsBytes) || 0) +
    (numOrNull(audits['uses-responsive-images']?.details?.overallSavingsBytes) || 0);

  return {
    performanceScore: scorePct(cats.performance?.score),
    accessibilityScore: scorePct(cats.accessibility?.score),
    bestPracticesScore: scorePct(cats['best-practices']?.score),
    seoScore: scorePct(cats.seo?.score),
    lcpMs,
    inpMs,
    cls,
    lcpSource,
    inpSource,
    clsSource,
    fcpMs: numOrNull(audits['first-contentful-paint']?.numericValue),
    ttfbMs: numOrNull(audits['server-response-time']?.numericValue),
    speedIndexMs: numOrNull(audits['speed-index']?.numericValue),
    totalBlockingTimeMs: numOrNull(audits['total-blocking-time']?.numericValue),
    totalByteWeightKb: totalBytes !== null ? Math.round(totalBytes / 1024) : null,
    unusedJsKb: unusedJs !== null ? Math.round(unusedJs / 1024) : null,
    unusedCssKb: unusedCss !== null ? Math.round(unusedCss / 1024) : null,
    imageSavingsKb: imgSavings > 0 ? Math.round(imgSavings / 1024) : 0,
    cruxCategory: (crux?.overall_category as 'FAST' | 'AVERAGE' | 'SLOW' | 'NONE') || 'NONE',
    opportunities
  };
}

export function createDemoPageSpeedReport(targetUrl: string): PageSpeedAnalysisResult {
  const cleanUrl = targetUrl.trim().startsWith('http')
    ? targetUrl.trim()
    : `https://${targetUrl.trim()}`;

  return {
    urlAnalyzed: cleanUrl,
    fetchedAt: new Date().toISOString(),
    source: 'google_pagespeed_insights_v5',
    usedApiKey: false,
    isDemo: true,
    mobile: {
      performanceScore: 86,
      accessibilityScore: 94,
      bestPracticesScore: 92,
      seoScore: 96,
      lcpMs: 2280,
      inpMs: 164,
      cls: 0.048,
      lcpSource: 'crux',
      inpSource: 'crux',
      clsSource: 'crux',
      fcpMs: 1180,
      ttfbMs: 310,
      speedIndexMs: 2410,
      totalBlockingTimeMs: 145,
      totalByteWeightKb: 1420,
      unusedJsKb: 118,
      unusedCssKb: 24,
      imageSavingsKb: 95,
      cruxCategory: 'FAST',
      opportunities: [
        {
          id: 'modern-image-formats',
          title: 'Serve images in next-gen formats (AVIF/WebP)',
          description: 'Convert storefront hero and product thumbnails to WebP or AVIF.',
          displayValue: 'Potential savings of 95 KiB',
          savingsMs: 240,
          savingsBytes: 97280,
          score: 68
        },
        {
          id: 'unused-javascript',
          title: 'Reduce unused JavaScript',
          description: 'Defer non-critical third-party analytics scripts until idle.',
          displayValue: 'Potential savings of 118 KiB',
          savingsMs: 180,
          savingsBytes: 120832,
          score: 74
        }
      ]
    },
    desktop: {
      performanceScore: 96,
      accessibilityScore: 96,
      bestPracticesScore: 96,
      seoScore: 98,
      lcpMs: 1120,
      inpMs: 82,
      cls: 0.014,
      lcpSource: 'crux',
      inpSource: 'crux',
      clsSource: 'crux',
      fcpMs: 540,
      ttfbMs: 210,
      speedIndexMs: 1190,
      totalBlockingTimeMs: 28,
      totalByteWeightKb: 1290,
      unusedJsKb: 64,
      unusedCssKb: 14,
      imageSavingsKb: 42,
      cruxCategory: 'FAST',
      opportunities: []
    }
  };
}

export async function runLivePageSpeedInsights(
  targetUrl: string,
  state: SeoMarketingState,
  bypassCache = false
): Promise<PageSpeedAnalysisResult> {
  const cleanUrl = targetUrl.trim().startsWith('http')
    ? targetUrl.trim()
    : `https://${targetUrl.trim()}`;
  const cacheKey = `pagespeed:${cleanUrl}`;
  if (!bypassCache) {
    const cached = getCachedValue<PageSpeedAnalysisResult>(cacheKey);
    if (cached) return cached;
  }

  const psiCred = state.integrations.find((i) => i.provider === 'pagespeed');
  const apiKey =
    (psiCred?.encryptedApiKey ? decryptSecret(psiCred.encryptedApiKey) : '') ||
    process.env.GOOGLE_PAGESPEED_API_KEY?.trim() ||
    '';

  const fetchStrategy = async (strategy: 'mobile' | 'desktop') => {
    const params = new URLSearchParams({
      url: cleanUrl,
      strategy
    });
    params.append('category', 'performance');
    params.append('category', 'accessibility');
    params.append('category', 'best-practices');
    params.append('category', 'seo');
    if (apiKey) params.set('key', apiKey);

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 35000);
    try {
      const resp = await fetch(
        `https://www.googleapis.com/pagespeedonline/v5/runPagespeed?${params.toString()}`,
        { signal: controller.signal }
      );
      const data = await resp.json();
      if (!resp.ok) {
        const msg = data?.error?.message || `PageSpeed API returned HTTP ${resp.status}`;
        throw new Error(msg);
      }
      return data;
    } finally {
      clearTimeout(timer);
    }
  };

  try {
    const [mobileRes, desktopRes] = await Promise.allSettled([
      fetchStrategy('mobile'),
      fetchStrategy('desktop')
    ]);

    const mobileParsed =
      mobileRes.status === 'fulfilled' ? parseLighthouseStrategy(mobileRes.value) : null;
    const desktopParsed =
      desktopRes.status === 'fulfilled' ? parseLighthouseStrategy(desktopRes.value) : null;

    if (!mobileParsed && !desktopParsed) {
      const firstErr =
        mobileRes.status === 'rejected'
          ? mobileRes.reason
          : desktopRes.status === 'rejected'
          ? desktopRes.reason
          : new Error('Unable to parse PageSpeed Insights Lighthouse result.');
      throw firstErr;
    }

    const partialWarning =
      mobileRes.status === 'rejected'
        ? `Desktop fetched; Mobile strategy error: ${mobileRes.reason?.message || 'failed'}`
        : desktopRes.status === 'rejected'
        ? `Mobile fetched; Desktop strategy error: ${desktopRes.reason?.message || 'failed'}`
        : undefined;

    const result: PageSpeedAnalysisResult = {
      urlAnalyzed: cleanUrl,
      fetchedAt: new Date().toISOString(),
      source: 'google_pagespeed_insights_v5',
      usedApiKey: Boolean(apiKey),
      isDemo: false,
      mobile: mobileParsed,
      desktop: desktopParsed,
      ...(partialWarning ? { error: partialWarning } : {})
    };
    setCachedValue(cacheKey, result, 10 * 60 * 1000); // 10 min cache
    return result;
  } catch (err: any) {
    return {
      urlAnalyzed: cleanUrl,
      fetchedAt: new Date().toISOString(),
      source: 'google_pagespeed_insights_v5',
      usedApiKey: Boolean(apiKey),
      isDemo: false,
      mobile: null,
      desktop: null,
      error:
        err?.name === 'AbortError'
          ? 'Google PageSpeed Insights request timed out after 35 seconds. Try again or verify your PageSpeed API key in Integrations.'
          : !apiKey
          ? err?.message || 'Google PageSpeed Insights public quota failed or rate-limited. Configure a PageSpeed API key in Integrations or retry shortly.'
          : err?.message || 'Unable to fetch live PageSpeed Insights report for this URL.'
    };
  }
}

// ============================================================
// GOOGLE OAUTH 2.0 HELPER (GA4 & SEARCH CONSOLE)
// ============================================================
async function getValidGoogleAccessToken(
  cred: StoredIntegrationCredential
): Promise<{ accessToken: string; refreshed?: boolean }> {
  const accessToken = cred.encryptedAccessToken ? decryptSecret(cred.encryptedAccessToken) : '';
  const refreshToken = cred.encryptedRefreshToken ? decryptSecret(cred.encryptedRefreshToken) : '';
  const clientId =
    (cred.encryptedClientId ? decryptSecret(cred.encryptedClientId) : '') ||
    process.env.GOOGLE_OAUTH_CLIENT_ID?.trim() ||
    '';
  const clientSecret =
    (cred.encryptedClientSecret ? decryptSecret(cred.encryptedClientSecret) : '') ||
    process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ||
    '';

  const isExpired =
    cred.tokenExpiresAt && new Date(cred.tokenExpiresAt).getTime() < Date.now() + 60_000;

  if (accessToken && !isExpired) {
    return { accessToken };
  }

  if (refreshToken && clientId && clientSecret) {
    const resp = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        client_id: clientId,
        client_secret: clientSecret,
        refresh_token: refreshToken,
        grant_type: 'refresh_token'
      }).toString()
    });
    const data = await resp.json();
    if (!resp.ok || !data.access_token) {
      throw new Error(data?.error_description || data?.error || 'Failed to refresh Google OAuth token.');
    }
    cred.encryptedAccessToken = encryptSecret(data.access_token);
    cred.tokenExpiresAt = new Date(Date.now() + (Number(data.expires_in) || 3500) * 1000).toISOString();
    cred.status = 'connected';
    cred.lastError = null;
    return { accessToken: data.access_token, refreshed: true };
  }

  if (accessToken) {
    return { accessToken };
  }
  throw new Error('No Google OAuth Access Token is configured. Connect your Google account in Integration Settings.');
}

// ============================================================
// OFFICIAL GOOGLE SEARCH CONSOLE API CLIENT
// ============================================================
export async function fetchRealGscReport(
  state: SeoMarketingState,
  dateRange: DateRangeSelection,
  bypassCache = false
): Promise<GscReportPayload> {
  const cred = state.integrations.find((i) => i.provider === 'gsc');
  const siteUrl = cred?.siteUrl || state.technicalSeo.primarySiteUrl || DEFAULT_PRIMARY_SITE_URL;

  if (!cred || !cred.connected || (!cred.encryptedAccessToken && !cred.encryptedRefreshToken)) {
    return {
      connected: false,
      siteUrl,
      dateRange,
      lastSyncedAt: cred?.lastSyncedAt || null
    };
  }

  const cacheKey = `gsc:${siteUrl}:${dateRange.startDate}:${dateRange.endDate}`;
  if (!bypassCache) {
    const cached = getCachedValue<GscReportPayload>(cacheKey);
    if (cached) return { ...cached, cached: true };
  }

  try {
    const { accessToken } = await getValidGoogleAccessToken(cred);
    const endpoint = `https://www.googleapis.com/webmasters/v3/sites/${encodeURIComponent(
      siteUrl
    )}/searchAnalytics/query`;

    const queryGsc = async (dimensions: string[], rowLimit = 25) => {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          startDate: dateRange.startDate,
          endDate: dateRange.endDate,
          dimensions,
          rowLimit
        })
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error?.message || `Google Search Console API error (${resp.status})`);
      }
      return Array.isArray(data.rows) ? data.rows : [];
    };

    const [dateRows, queryRows, pageRows, countryRows, deviceRows] = await Promise.all([
      queryGsc(['date'], 100),
      queryGsc(['query'], 25),
      queryGsc(['page'], 25),
      queryGsc(['country'], 15),
      queryGsc(['device'], 5)
    ]);

    const dailyTrend = dateRows.map((r: any) => ({
      date: String(r.keys?.[0] || ''),
      clicks: Number(r.clicks || 0),
      impressions: Number(r.impressions || 0),
      ctrPercent: Math.round(Number(r.ctr || 0) * 10000) / 100,
      position: Math.round(Number(r.position || 0) * 10) / 10
    }));

    const totalClicks = dailyTrend.reduce((s, r) => s + r.clicks, 0);
    const totalImpressions = dailyTrend.reduce((s, r) => s + r.impressions, 0);
    const averageCtrPercent =
      totalImpressions > 0 ? Math.round((totalClicks / totalImpressions) * 10000) / 100 : 0;
    const averagePosition =
      dailyTrend.length > 0
        ? Math.round((dailyTrend.reduce((s, r) => s + r.position, 0) / dailyTrend.length) * 10) / 10
        : 0;

    const now = new Date().toISOString();
    cred.lastSyncedAt = now;
    cred.lastError = null;
    cred.status = 'connected';

    const payload: GscReportPayload = {
      connected: true,
      siteUrl,
      dateRange,
      lastSyncedAt: now,
      summary: {
        totalClicks,
        totalImpressions,
        averageCtrPercent,
        averagePosition
      },
      dailyTrend,
      topQueries: queryRows.map((r: any) => ({
        query: String(r.keys?.[0] || ''),
        clicks: Number(r.clicks || 0),
        impressions: Number(r.impressions || 0),
        ctrPercent: Math.round(Number(r.ctr || 0) * 10000) / 100,
        position: Math.round(Number(r.position || 0) * 10) / 10
      })),
      topPages: pageRows.map((r: any) => ({
        page: String(r.keys?.[0] || ''),
        clicks: Number(r.clicks || 0),
        impressions: Number(r.impressions || 0),
        ctrPercent: Math.round(Number(r.ctr || 0) * 10000) / 100,
        position: Math.round(Number(r.position || 0) * 10) / 10
      })),
      countries: countryRows.map((r: any) => ({
        country: String(r.keys?.[0] || '').toUpperCase(),
        clicks: Number(r.clicks || 0),
        impressions: Number(r.impressions || 0),
        ctrPercent: Math.round(Number(r.ctr || 0) * 10000) / 100,
        position: Math.round(Number(r.position || 0) * 10) / 10
      })),
      devices: deviceRows.map((r: any) => ({
        device: String(r.keys?.[0] || ''),
        clicks: Number(r.clicks || 0),
        impressions: Number(r.impressions || 0),
        ctrPercent: Math.round(Number(r.ctr || 0) * 10000) / 100,
        position: Math.round(Number(r.position || 0) * 10) / 10
      })),
      searchAppearances: []
    };

    setCachedValue(cacheKey, payload, 5 * 60 * 1000);
    return payload;
  } catch (err: any) {
    const msg = err?.message || 'Google Search Console API query failed';
    cred.lastError = msg;
    cred.status = msg.toLowerCase().includes('401') || msg.toLowerCase().includes('expired') ? 'expired' : 'error';
    return {
      connected: true,
      siteUrl,
      dateRange,
      lastSyncedAt: cred.lastSyncedAt,
      error: msg
    };
  }
}

// ============================================================
// OFFICIAL GOOGLE ANALYTICS 4 DATA API v1beta CLIENT
// ============================================================
export async function fetchRealGa4Report(
  state: SeoMarketingState,
  dateRange: DateRangeSelection,
  bypassCache = false
): Promise<Ga4ReportPayload> {
  const cred = state.integrations.find((i) => i.provider === 'ga4');
  const propertyId = (cred?.propertyOrAccountId || '').replace(/^properties\//i, '').trim();

  if (
    !cred ||
    !cred.connected ||
    !propertyId ||
    (!cred.encryptedAccessToken && !cred.encryptedRefreshToken)
  ) {
    return {
      connected: false,
      propertyId,
      dateRange,
      lastSyncedAt: cred?.lastSyncedAt || null
    };
  }

  const cacheKey = `ga4:${propertyId}:${dateRange.startDate}:${dateRange.endDate}`;
  if (!bypassCache) {
    const cached = getCachedValue<Ga4ReportPayload>(cacheKey);
    if (cached) return { ...cached, cached: true };
  }

  try {
    const { accessToken } = await getValidGoogleAccessToken(cred);
    const endpoint = `https://analyticsdata.googleapis.com/v1beta/properties/${encodeURIComponent(
      propertyId
    )}:runReport`;

    const runGa4 = async (body: Record<string, unknown>) => {
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          dateRanges: [{ startDate: dateRange.startDate, endDate: dateRange.endDate }],
          ...body
        })
      });
      const data = await resp.json();
      if (!resp.ok) {
        throw new Error(data?.error?.message || `GA4 Data API returned HTTP ${resp.status}`);
      }
      return Array.isArray(data.rows) ? data.rows : [];
    };

    const [summaryRows, dailyRows, channelRows, pageRows, deviceRows, geoRows] = await Promise.all([
      runGa4({
        metrics: [
          { name: 'activeUsers' },
          { name: 'totalUsers' },
          { name: 'newUsers' },
          { name: 'sessions' },
          { name: 'engagedSessions' },
          { name: 'userEngagementDuration' },
          { name: 'bounceRate' },
          { name: 'ecommercePurchases' },
          { name: 'purchaseRevenue' },
          { name: 'addToCarts' },
          { name: 'checkouts' }
        ]
      }),
      runGa4({
        dimensions: [{ name: 'date' }],
        metrics: [
          { name: 'totalUsers' },
          { name: 'sessions' },
          { name: 'purchaseRevenue' },
          { name: 'ecommercePurchases' }
        ],
        orderBys: [{ dimension: { dimensionName: 'date' } }]
      }),
      runGa4({
        dimensions: [{ name: 'sessionDefaultChannelGroup' }],
        metrics: [
          { name: 'sessions' },
          { name: 'totalUsers' },
          { name: 'ecommercePurchases' },
          { name: 'purchaseRevenue' }
        ],
        limit: 12
      }),
      runGa4({
        dimensions: [{ name: 'landingPagePlusQueryString' }],
        metrics: [
          { name: 'sessions' },
          { name: 'totalUsers' },
          { name: 'engagementRate' },
          { name: 'purchaseRevenue' }
        ],
        limit: 15
      }),
      runGa4({
        dimensions: [{ name: 'deviceCategory' }],
        metrics: [{ name: 'sessions' }, { name: 'totalUsers' }]
      }),
      runGa4({
        dimensions: [{ name: 'country' }, { name: 'city' }],
        metrics: [{ name: 'totalUsers' }, { name: 'sessions' }],
        limit: 15
      })
    ]);

    const m = summaryRows[0]?.metricValues || [];
    const num = (idx: number) => Number(m[idx]?.value || 0);
    const activeUsers = num(0);
    const totalUsers = num(1);
    const newUsers = num(2);
    const sessions = num(3);
    const engagedSessions = num(4);
    const engagementDuration = num(5);
    const bounceRatePercent = Math.round(num(6) * 10000) / 100;
    const purchases = num(7);
    const ecommerceRevenue = Math.round(num(8) * 100) / 100;
    const addToCartEvents = num(9);
    const beginCheckoutEvents = num(10);

    const totalDeviceSessions = deviceRows.reduce(
      (sum: number, r: any) => sum + Number(r.metricValues?.[0]?.value || 0),
      0
    );

    const now = new Date().toISOString();
    cred.lastSyncedAt = now;
    cred.lastError = null;
    cred.status = 'connected';

    const payload: Ga4ReportPayload = {
      connected: true,
      propertyId,
      dateRange,
      lastSyncedAt: now,
      summary: {
        activeUsers,
        totalUsers,
        newUsers,
        sessions,
        engagedSessions,
        averageEngagementTimeSec:
          sessions > 0 ? Math.round(engagementDuration / sessions) : 0,
        bounceRatePercent,
        purchases,
        ecommerceRevenue,
        conversionRatePercent:
          sessions > 0 ? Math.round((purchases / sessions) * 10000) / 100 : 0,
        addToCartEvents,
        beginCheckoutEvents
      },
      dailyTrend: dailyRows.map((r: any) => {
        const rawDate = String(r.dimensionValues?.[0]?.value || '');
        const formatted =
          rawDate.length === 8
            ? `${rawDate.slice(0, 4)}-${rawDate.slice(4, 6)}-${rawDate.slice(6, 8)}`
            : rawDate;
        return {
          date: formatted,
          users: Number(r.metricValues?.[0]?.value || 0),
          sessions: Number(r.metricValues?.[1]?.value || 0),
          revenue: Number(r.metricValues?.[2]?.value || 0),
          purchases: Number(r.metricValues?.[3]?.value || 0)
        };
      }),
      trafficSources: channelRows.map((r: any) => ({
        channel: String(r.dimensionValues?.[0]?.value || 'Unassigned'),
        sessions: Number(r.metricValues?.[0]?.value || 0),
        users: Number(r.metricValues?.[1]?.value || 0),
        conversions: Number(r.metricValues?.[2]?.value || 0),
        revenue: Number(r.metricValues?.[3]?.value || 0)
      })),
      topLandingPages: pageRows.map((r: any) => ({
        path: String(r.dimensionValues?.[0]?.value || '/'),
        sessions: Number(r.metricValues?.[0]?.value || 0),
        users: Number(r.metricValues?.[1]?.value || 0),
        engagementRatePercent:
          Math.round(Number(r.metricValues?.[2]?.value || 0) * 10000) / 100,
        revenue: Number(r.metricValues?.[3]?.value || 0)
      })),
      devices: deviceRows.map((r: any) => {
        const devSessions = Number(r.metricValues?.[0]?.value || 0);
        return {
          device: String(r.dimensionValues?.[0]?.value || 'unknown'),
          sessions: devSessions,
          users: Number(r.metricValues?.[1]?.value || 0),
          sharePercent:
            totalDeviceSessions > 0
              ? Math.round((devSessions / totalDeviceSessions) * 1000) / 10
              : 0
        };
      }),
      countries: geoRows.map((r: any) => ({
        country: String(r.dimensionValues?.[0]?.value || ''),
        city: String(r.dimensionValues?.[1]?.value || ''),
        users: Number(r.metricValues?.[0]?.value || 0),
        sessions: Number(r.metricValues?.[1]?.value || 0)
      }))
    };

    setCachedValue(cacheKey, payload, 5 * 60 * 1000);
    return payload;
  } catch (err: any) {
    const msg = err?.message || 'GA4 Data API query failed';
    cred.lastError = msg;
    cred.status = msg.toLowerCase().includes('401') ? 'expired' : 'error';
    return {
      connected: true,
      propertyId,
      dateRange,
      lastSyncedAt: cred.lastSyncedAt,
      error: msg
    };
  }
}

// ============================================================
// OFFICIAL META MARKETING API (ADS INSIGHTS)
// ============================================================
function extractMetaActionCount(actions: any[] | undefined, types: string[]): number {
  if (!Array.isArray(actions)) return 0;
  for (const t of types) {
    const found = actions.find((a) => a?.action_type === t);
    if (found && Number.isFinite(Number(found.value))) {
      return Number(found.value);
    }
  }
  return 0;
}

function parseMetaInsightRow(
  row: any,
  level: 'campaign' | 'adset' | 'ad',
  currency: string
): MetaAdsInsightRow {
  const spend = Number(row?.spend || 0);
  const reach = Number(row?.reach || 0);
  const impressions = Number(row?.impressions || 0);
  const frequency = Number(row?.frequency || 0);
  const linkClicks =
    extractMetaActionCount(row?.actions, ['link_click']) || Number(row?.clicks || 0);
  const purchases = extractMetaActionCount(row?.actions, [
    'purchase',
    'omni_purchase',
    'offsite_conversion.fb_pixel_purchase'
  ]);
  const rawConvVal = extractMetaActionCount(row?.action_values, [
    'purchase',
    'omni_purchase',
    'offsite_conversion.fb_pixel_purchase'
  ]);
  // Strictly NEVER calculate ROAS using unavailable or estimated revenue
  const hasRealRevenue = Array.isArray(row?.action_values) && rawConvVal > 0;
  const conversionValue = hasRealRevenue ? Math.round(rawConvVal * 100) / 100 : null;
  const roas =
    hasRealRevenue && spend > 0 ? Math.round((rawConvVal / spend) * 100) / 100 : null;

  return {
    id: String(row?.campaign_id || row?.adset_id || row?.ad_id || `row-${Math.random()}`),
    name: String(row?.campaign_name || row?.adset_name || row?.ad_name || 'Unnamed'),
    level,
    spend: Math.round(spend * 100) / 100,
    currency,
    reach,
    impressions,
    frequency: Math.round(frequency * 100) / 100,
    linkClicks,
    cpc: linkClicks > 0 ? Math.round((spend / linkClicks) * 100) / 100 : null,
    cpm: impressions > 0 ? Math.round((spend / impressions) * 1000 * 100) / 100 : null,
    ctrPercent: impressions > 0 ? Math.round((linkClicks / impressions) * 10000) / 100 : null,
    purchases,
    costPerPurchase: purchases > 0 ? Math.round((spend / purchases) * 100) / 100 : null,
    conversionValue,
    roas
  };
}

export async function fetchRealMetaAdsReport(
  state: SeoMarketingState,
  dateRange: DateRangeSelection,
  bypassCache = false
): Promise<MetaAdsReportPayload> {
  const cred = state.integrations.find((i) => i.provider === 'meta_ads');
  const adAccountId = (cred?.propertyOrAccountId || '').replace(/^act_/i, '').trim();
  const attributionNote =
    'Meta Ads metrics reflect Meta-attributed conversions (click/view attribution window) and are intentionally kept separate from Google Analytics 4 (last-click/data-driven) and Store Backend order totals. ROAS is only computed when Meta returns real tracked conversion value.';

  if (!cred || !cred.connected || !adAccountId || !cred.encryptedAccessToken) {
    return {
      connected: false,
      adAccountId,
      dateRange,
      lastSyncedAt: cred?.lastSyncedAt || null,
      attributionNote
    };
  }

  const cacheKey = `meta_ads:${adAccountId}:${dateRange.startDate}:${dateRange.endDate}`;
  if (!bypassCache) {
    const cached = getCachedValue<MetaAdsReportPayload>(cacheKey);
    if (cached) return { ...cached, cached: true };
  }

  try {
    const token = decryptSecret(cred.encryptedAccessToken);
    const timeRange = JSON.stringify({ since: dateRange.startDate, until: dateRange.endDate });
    const baseFields =
      'spend,reach,impressions,frequency,clicks,cpc,cpm,ctr,actions,action_values,account_currency';

    const queryLevel = async (level: 'account' | 'campaign' | 'adset' | 'ad', timeIncrement?: number) => {
      const levelNameField =
        level === 'campaign'
          ? 'campaign_id,campaign_name,'
          : level === 'adset'
          ? 'adset_id,adset_name,'
          : level === 'ad'
          ? 'ad_id,ad_name,'
          : '';
      const params = new URLSearchParams({
        access_token: token,
        level,
        fields: `${levelNameField}${baseFields}`,
        time_range: timeRange,
        limit: '50'
      });
      if (timeIncrement) params.set('time_increment', String(timeIncrement));

      const resp = await fetch(
        `https://graph.facebook.com/v20.0/act_${encodeURIComponent(adAccountId)}/insights?${params.toString()}`
      );
      const data = await resp.json();
      if (!resp.ok || data?.error) {
        throw new Error(data?.error?.message || `Meta Marketing API returned HTTP ${resp.status}`);
      }
      return Array.isArray(data.data) ? data.data : [];
    };

    const [accountRows, dailyRows, campaignRows, adSetRows, adRows] = await Promise.all([
      queryLevel('account'),
      queryLevel('account', 1),
      queryLevel('campaign'),
      queryLevel('adset'),
      queryLevel('ad')
    ]);

    const acc = accountRows[0] || {};
    const currency = String(acc.account_currency || 'USD');
    const summaryParsed = parseMetaInsightRow(acc, 'campaign', currency);

    const now = new Date().toISOString();
    cred.lastSyncedAt = now;
    cred.lastError = null;
    cred.status = 'connected';

    const payload: MetaAdsReportPayload = {
      connected: true,
      adAccountId,
      dateRange,
      lastSyncedAt: now,
      attributionNote,
      summary: {
        totalSpend: summaryParsed.spend,
        currency,
        reach: summaryParsed.reach,
        impressions: summaryParsed.impressions,
        frequency: summaryParsed.frequency,
        linkClicks: summaryParsed.linkClicks,
        cpc: summaryParsed.cpc,
        cpm: summaryParsed.cpm,
        ctrPercent: summaryParsed.ctrPercent,
        purchases: summaryParsed.purchases,
        costPerPurchase: summaryParsed.costPerPurchase,
        conversionValue: summaryParsed.conversionValue,
        roas: summaryParsed.roas
      },
      dailyTrend: dailyRows.map((r: any) => {
        const parsed = parseMetaInsightRow(r, 'campaign', currency);
        return {
          date: String(r.date_start || ''),
          spend: parsed.spend,
          impressions: parsed.impressions,
          linkClicks: parsed.linkClicks,
          purchases: parsed.purchases,
          conversionValue: parsed.conversionValue
        };
      }),
      campaigns: campaignRows.map((r: any) => parseMetaInsightRow(r, 'campaign', currency)),
      adSets: adSetRows.map((r: any) => parseMetaInsightRow(r, 'adset', currency)),
      ads: adRows.map((r: any) => parseMetaInsightRow(r, 'ad', currency))
    };

    setCachedValue(cacheKey, payload, 5 * 60 * 1000);
    return payload;
  } catch (err: any) {
    const msg = err?.message || 'Meta Marketing API request failed';
    cred.lastError = msg;
    cred.status = 'error';
    return {
      connected: true,
      adAccountId,
      dateRange,
      lastSyncedAt: cred.lastSyncedAt,
      attributionNote,
      error: msg
    };
  }
}

// ============================================================
// META CONVERSIONS API (CAPI) SERVER-SIDE DISPATCH + DEDUPLICATION
// ============================================================
function sha256Norm(val: string | undefined): string | undefined {
  if (!val || !val.trim()) return undefined;
  return crypto.createHash('sha256').update(val.trim().toLowerCase()).digest('hex');
}

export async function processMetaCapiEvent(
  state: SeoMarketingState,
  input: {
    eventName: MetaStandardEventName;
    eventId: string;
    orderId?: string;
    browserFired?: boolean;
    consentGranted?: boolean;
    pageUrl?: string;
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
      fbp?: string;
      fbc?: string;
      clientIp?: string;
      userAgent?: string;
    };
    isTestEvent?: boolean;
  }
): Promise<MetaPixelEventLog> {
  const now = new Date().toISOString();
  const cfg = state.metaPixel;
  const eventId = input.eventId?.trim() || `bx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;

  // Matched user parameters for Event Match Quality estimation
  const matchedParams: string[] = [];
  const hashedUserData: Record<string, unknown> = {};
  const u = input.userData || {};
  if (u.email) {
    hashedUserData.em = [sha256Norm(u.email)];
    matchedParams.push('em (hashed)');
  }
  if (u.phone) {
    const cleanPhone = u.phone.replace(/[^0-9]/g, '');
    if (cleanPhone) {
      hashedUserData.ph = [sha256Norm(cleanPhone)];
      matchedParams.push('ph (hashed)');
    }
  }
  if (u.firstName) {
    hashedUserData.fn = [sha256Norm(u.firstName)];
    matchedParams.push('fn (hashed)');
  }
  if (u.lastName) {
    hashedUserData.ln = [sha256Norm(u.lastName)];
    matchedParams.push('ln (hashed)');
  }
  if (u.city) {
    hashedUserData.ct = [sha256Norm(u.city)];
    matchedParams.push('ct (hashed)');
  }
  if (u.country) {
    hashedUserData.country = [sha256Norm(u.country)];
    matchedParams.push('country (hashed)');
  }
  if (u.fbp) {
    hashedUserData.fbp = u.fbp;
    matchedParams.push('fbp');
  }
  if (u.fbc) {
    hashedUserData.fbc = u.fbc;
    matchedParams.push('fbc');
  }
  if (u.clientIp) {
    hashedUserData.client_ip_address = u.clientIp;
    matchedParams.push('client_ip');
  } else if (input.isTestEvent) {
    hashedUserData.client_ip_address = '103.100.1.1';
    matchedParams.push('client_ip');
  }
  if (u.userAgent) {
    hashedUserData.client_user_agent = u.userAgent;
    matchedParams.push('user_agent');
  } else if (input.isTestEvent) {
    hashedUserData.client_user_agent = 'BanglaXpress-Diagnostics/1.0';
    matchedParams.push('user_agent');
  }

  // Estimate EMQ out of 10 based on actual supplied high-signal keys
  let emq = 2.0;
  if (hashedUserData.em) emq += 2.2;
  if (hashedUserData.ph) emq += 2.0;
  if (hashedUserData.fbc) emq += 1.5;
  if (hashedUserData.fbp) emq += 1.0;
  if (hashedUserData.client_ip_address && hashedUserData.client_user_agent) emq += 0.8;
  if (hashedUserData.fn || hashedUserData.ct) emq += 0.5;
  emq = Math.min(10, Math.round(emq * 10) / 10);

  // 1. Consent guard
  if (!input.isTestEvent && cfg.requireUserConsent && input.consentGranted === false) {
    const blockedLog: MetaPixelEventLog = {
      id: `mpe-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: now,
      eventName: input.eventName,
      eventId,
      orderId: input.orderId,
      source: 'server_capi',
      browserFired: false,
      serverSent: false,
      serverStatus: 'consent_blocked',
      valueBDT: input.valueBDT,
      currency: input.currency || 'BDT',
      pageUrl: input.pageUrl,
      eventMatchQualityEstimate: emq,
      matchedParams,
      duplicateDetected: false
    };
    state.metaPixelEvents.unshift(blockedLog);
    if (state.metaPixelEvents.length > 200) state.metaPixelEvents = state.metaPixelEvents.slice(0, 200);
    return blockedLog;
  }

  // 2. Duplicate Event ID & Order-Level Purchase Deduplication
  const isDuplicateEventId =
    cfg.deduplicationEnabled && state.recentEventIds.includes(eventId);
  const isDuplicateOrderPurchase =
    input.eventName === 'Purchase' &&
    cfg.orderPurchaseDedupEnabled &&
    Boolean(input.orderId) &&
    state.processedPurchaseOrderIds.includes(input.orderId!);

  if (!input.isTestEvent && (isDuplicateEventId || isDuplicateOrderPurchase)) {
    const dedupLog: MetaPixelEventLog = {
      id: `mpe-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: now,
      eventName: input.eventName,
      eventId,
      orderId: input.orderId,
      source: input.browserFired ? 'browser_and_server' : 'server_capi',
      browserFired: Boolean(input.browserFired),
      serverSent: false,
      serverStatus: 'deduplicated',
      errorMessage: isDuplicateOrderPurchase
        ? `Order ${input.orderId} Purchase event already dispatched (prevented double-counting).`
        : `Duplicate event_id "${eventId}" suppressed by deduplication guard.`,
      valueBDT: input.valueBDT,
      currency: input.currency || 'BDT',
      pageUrl: input.pageUrl,
      eventMatchQualityEstimate: emq,
      matchedParams,
      duplicateDetected: true
    };
    state.metaPixelEvents.unshift(dedupLog);
    if (state.metaPixelEvents.length > 200) state.metaPixelEvents = state.metaPixelEvents.slice(0, 200);
    return dedupLog;
  }

  // Track event ID & purchase order ID
  if (!input.isTestEvent) {
    state.recentEventIds.unshift(eventId);
    if (state.recentEventIds.length > 500) state.recentEventIds = state.recentEventIds.slice(0, 500);
    if (input.eventName === 'Purchase' && input.orderId) {
      state.processedPurchaseOrderIds.unshift(input.orderId);
      if (state.processedPurchaseOrderIds.length > 1000) {
        state.processedPurchaseOrderIds = state.processedPurchaseOrderIds.slice(0, 1000);
      }
    }
  }

  const capiToken =
    (state.encryptedMetaCapiToken ? decryptSecret(state.encryptedMetaCapiToken) : '') ||
    process.env.META_CAPI_ACCESS_TOKEN?.trim() ||
    '';
  const canSendServer = Boolean(cfg.pixelId && capiToken && (cfg.capiEnabled || input.isTestEvent));

  let serverSent = false;
  let serverStatus: MetaPixelEventLog['serverStatus'] = 'skipped_no_token';
  let httpStatus: number | undefined;
  let errorMessage: string | undefined;

  if (canSendServer) {
    const customData: Record<string, unknown> = {
      currency: input.currency || 'BDT'
    };
    if (typeof input.valueBDT === 'number') customData.value = input.valueBDT;
    if (input.contentIds?.length) {
      customData.content_ids = input.contentIds;
      customData.content_type = 'product';
    }
    if (input.contentName) customData.content_name = input.contentName;
    if (input.searchString) customData.search_string = input.searchString;
    if (typeof input.numItems === 'number') customData.num_items = input.numItems;
    if (input.orderId) customData.order_id = input.orderId;

    const payloadBody: Record<string, unknown> = {
      data: [
        {
          event_name: input.eventName,
          event_time: Math.floor(Date.now() / 1000),
          event_id: eventId,
          action_source: 'website',
          event_source_url: input.pageUrl || state.technicalSeo.primarySiteUrl,
          user_data: hashedUserData,
          custom_data: customData
        }
      ]
    };
    if (cfg.testEventCode?.trim()) {
      payloadBody.test_event_code = cfg.testEventCode.trim();
    }

    try {
      const resp = await fetch(
        `https://graph.facebook.com/v20.0/${encodeURIComponent(cfg.pixelId)}/events`,
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${capiToken}`
          },
          body: JSON.stringify(payloadBody)
        }
      );
      httpStatus = resp.status;
      const data = await resp.json();
      if (resp.ok && !data?.error) {
        serverSent = true;
        serverStatus = 'sent';
      } else {
        serverStatus = 'failed';
        errorMessage =
          data?.error?.error_user_msg ||
          data?.error?.message ||
          `Meta CAPI returned HTTP ${resp.status}`;
      }
    } catch (err: any) {
      serverStatus = 'failed';
      errorMessage = err?.message || 'Network error dispatching Meta CAPI event';
    }
  } else {
    errorMessage = !cfg.pixelId
      ? 'Meta Pixel ID is not configured.'
      : !capiToken
      ? 'Meta CAPI Access Token not configured (browser-only event recorded).'
      : 'Meta CAPI server forwarding is toggled off.';
  }

  const logEntry: MetaPixelEventLog = {
    id: `mpe-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: now,
    eventName: input.eventName,
    eventId,
    orderId: input.orderId,
    source: input.isTestEvent
      ? 'test_event'
      : input.browserFired && serverSent
      ? 'browser_and_server'
      : input.browserFired
      ? 'browser_only'
      : 'server_capi',
    browserFired: Boolean(input.browserFired),
    serverSent,
    serverStatus,
    httpStatus,
    errorMessage,
    valueBDT: input.valueBDT,
    currency: input.currency || 'BDT',
    pageUrl: input.pageUrl,
    eventMatchQualityEstimate: emq,
    matchedParams,
    duplicateDetected: false
  };

  state.metaPixelEvents.unshift(logEntry);
  if (state.metaPixelEvents.length > 200) {
    state.metaPixelEvents = state.metaPixelEvents.slice(0, 200);
  }
  return logEntry;
}

// ============================================================
// SERVER-SIDE GEMINI AI SEO WRITER & AI PERFORMANCE ASSISTANT
// ============================================================
export async function runAiSeoWriter(req: AiSeoWriterRequest): Promise<AiSeoWriterResult> {

  const existingSummary = (req.existingSlugsAndKeywords || [])
    .slice(0, 35)
    .map((x) => `${x.path} | kw: ${x.focusKeyword} | title: ${x.title}`)
    .join('\n');

  const prompt = `
You are an expert Technical SEO & E-commerce Copywriter optimizing a page on BanglaXpress (https://banglaxpress.store, Bangladesh e-commerce store in BDT ৳).

STRICT RULES:
1. Only use facts provided in the page data below. Never invent unverified technical specifications, fake discounts, or false guarantees.
2. Keep seoTitle strictly between 38 and 58 characters, naturally including the focus keyword.
3. Keep metaDescription strictly between 125 and 155 characters with clear Bangladesh buyer relevance.
4. For internalLinkSuggestions, ONLY suggest targetPath values that actually exist in the Existing Site Pages list below.
5. For cannibalizationWarnings, ONLY report cannibalization if another page in Existing Site Pages clearly competes for the same focus keyword; otherwise return an empty array.

Page To Optimize:
- Page Type: ${req.pageType}
- Entity Name: ${req.entityName}
- Category: ${req.category || 'General'}
- Price (BDT): ${req.priceBDT ? `৳${req.priceBDT}` : 'N/A'}
- Current SEO Title: ${req.currentTitle}
- Current Meta Description: ${req.currentDescription}
- Current Focus Keyword: ${req.focusKeyword}
- Current Body Copy: ${req.currentBody || '(Empty)'}
- Gallery Images Count: ${req.images?.length || 0}

Existing Site Pages (for internal linking & cannibalization detection):
${existingSummary || '(No other pages supplied)'}
`.trim();

  const { response, modelUsed } = await generateGeminiContentResilient({
    contents: prompt,
    config: {
      systemInstruction:
        'You are a factual SEO & AEO Content Engineer for BanglaXpress. Output strictly valid JSON matching the schema. Do not fabricate metrics or unprovided product specifications.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          seoTitle: { type: Type.STRING },
          metaDescription: { type: Type.STRING },
          focusKeyword: { type: Type.STRING },
          secondaryKeywords: { type: Type.ARRAY, items: { type: Type.STRING } },
          improvedProductDescription: { type: Type.STRING },
          searchIntentRewrite: { type: Type.STRING },
          imageAltSuggestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                index: { type: Type.INTEGER },
                altText: { type: Type.STRING }
              },
              required: ['index', 'altText']
            }
          },
          internalLinkSuggestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                anchorText: { type: Type.STRING },
                targetPath: { type: Type.STRING },
                reason: { type: Type.STRING }
              },
              required: ['anchorText', 'targetPath', 'reason']
            }
          },
          cannibalizationWarnings: {
            type: Type.ARRAY,
            items: { type: Type.STRING }
          }
        },
        required: [
          'seoTitle',
          'metaDescription',
          'focusKeyword',
          'secondaryKeywords',
          'improvedProductDescription',
          'searchIntentRewrite',
          'imageAltSuggestions',
          'internalLinkSuggestions',
          'cannibalizationWarnings'
        ]
      }
    }
  });

  const parsed = JSON.parse(stripMarkdownJsonFences(response.text)) as Omit<
    AiSeoWriterResult,
    'modelUsed' | 'generatedAt'
  >;

  return {
    ...parsed,
    modelUsed,
    generatedAt: new Date().toISOString()
  };
}

export async function runAiPerformanceRecommendations(context: {
  primarySiteUrl: string;
  seoAudit: SiteSeoAuditSummary;
  aeoAudit: AeoAuditSummary;
  latestPageSpeed: PageSpeedAnalysisResult | null;
  metaPixel: MetaPixelConfig;
  integrations: IntegrationStatusPublic[];
  storeMetrics: {
    totalProducts: number;
    outOfStockProducts: number;
    totalOrders: number;
    totalRevenueBDT: number;
  };
  connectedGa4Summary?: Ga4ReportPayload['summary'] | null;
  connectedGscSummary?: GscReportPayload['summary'] | null;
  connectedMetaAdsSummary?: MetaAdsReportPayload['summary'] | null;
}): Promise<AiRecommendationItem[]> {

  const worstSeoPages = [...context.seoAudit.pages]
    .sort((a, b) => a.score - b.score)
    .slice(0, 8)
    .map((p) => ({
      pageKey: p.pageKey,
      name: p.entityName,
      path: p.path,
      score: p.score,
      issues: p.issues.map((i) => i.message)
    }));

  const worstAeoPages = [...context.aeoAudit.pages]
    .sort((a, b) => a.aeoScore - b.aeoScore)
    .slice(0, 6)
    .map((p) => ({
      pageKey: p.pageKey,
      name: p.entityName,
      aeoScore: p.aeoScore,
      faqCount: p.faqCount,
      issues: p.issues
    }));

  const prompt = `
Analyze the REAL store audit, speed, integration, and order metrics for BanglaXpress (${context.primarySiteUrl}) below and produce 6 to 10 prioritized, actionable optimization recommendations.

CRITICAL HONESTY & GROUNDING RULES:
1. Reference ONLY actual numbers present in the JSON below. NEVER invent traffic, impressions, CTR, bounce rate, ROAS, or conversion numbers for unconnected integrations.
2. Never claim an action has already been completed — every item is a recommendation awaiting administrator review and approval.
3. For integrations marked connected=false, you may recommend connecting them for data visibility, clearly noting they are currently Not Connected.
4. Set priority accurately: critical, high, medium, or low.

Real Data Snapshot:
${JSON.stringify(
  {
    storeMetrics: context.storeMetrics,
    seoAuditSummary: {
      overallHealthScore: context.seoAudit.overallHealthScore,
      totalPagesAudited: context.seoAudit.totalPagesAudited,
      pagesWithIssuesCount: context.seoAudit.pagesWithIssuesCount,
      criticalIssuesCount: context.seoAudit.criticalIssuesCount,
      duplicateTitlesCount: context.seoAudit.duplicateTitlesCount,
      duplicateDescriptionsCount: context.seoAudit.duplicateDescriptionsCount,
      brokenLinksCount: context.seoAudit.brokenLinksFound.length
    },
    worstSeoPages,
    aeoAuditSummary: {
      overallAeoScore: context.aeoAudit.overallAeoScore,
      pagesWithFaqs: context.aeoAudit.pagesWithFaqs,
      pagesMissingFaqs: context.aeoAudit.pagesMissingFaqs,
      weakDirectAnswersCount: context.aeoAudit.weakDirectAnswersCount
    },
    worstAeoPages,
    pageSpeed: context.latestPageSpeed
      ? {
          url: context.latestPageSpeed.urlAnalyzed,
          mobileScore: context.latestPageSpeed.mobile?.performanceScore,
          mobileLcpMs: context.latestPageSpeed.mobile?.lcpMs,
          desktopScore: context.latestPageSpeed.desktop?.performanceScore
        }
      : 'Not yet analyzed',
    metaPixel: {
      configured: Boolean(context.metaPixel.pixelId),
      capiEnabled: context.metaPixel.capiEnabled,
      hasCapiToken: context.metaPixel.hasCapiAccessToken,
      requireUserConsent: context.metaPixel.requireUserConsent
    },
    integrations: context.integrations.map((i) => ({
      provider: i.provider,
      connected: i.connected,
      status: i.status
    })),
    ga4Summary: context.connectedGa4Summary || 'Not Connected',
    gscSummary: context.connectedGscSummary || 'Not Connected',
    metaAdsSummary: context.connectedMetaAdsSummary || 'Not Connected'
  },
  null,
  2
)}
`.trim();

  const { response } = await generateGeminiContentResilient({
    contents: prompt,
    config: {
      systemInstruction:
        'You are a Senior E-commerce SEO, Performance & Marketing Intelligence Advisor. Ground every single recommendation strictly in the real JSON snapshot provided. Never hallucinate unavailable metrics.',
      responseMimeType: 'application/json',
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                priority: { type: Type.STRING, enum: ['critical', 'high', 'medium', 'low'] },
                category: {
                  type: Type.STRING,
                  enum: ['seo', 'aeo', 'technical', 'speed', 'analytics', 'pixel', 'ads', 'conversion']
                },
                title: { type: Type.STRING },
                evidence: { type: Type.STRING },
                impactSummary: { type: Type.STRING },
                actionType: {
                  type: Type.STRING,
                  enum: [
                    'update_metadata',
                    'add_faq',
                    'enable_speed_setting',
                    'add_redirect',
                    'manual_review'
                  ]
                },
                targetPageKey: { type: Type.STRING }
              },
              required: ['priority', 'category', 'title', 'evidence', 'impactSummary', 'actionType']
            }
          }
        },
        required: ['recommendations']
      }
    }
  });

  const parsed = JSON.parse(stripMarkdownJsonFences(response.text || '{"recommendations":[]}')) as {
    recommendations: Array<{
      priority: AiRecommendationItem['priority'];
      category: AiRecommendationItem['category'];
      title: string;
      evidence: string;
      impactSummary: string;
      actionType: AiRecommendationItem['actionType'];
      targetPageKey?: string;
    }>;
  };

  return (parsed.recommendations || []).map((rec, idx) => ({
    id: `ai-rec-${Date.now()}-${idx}`,
    priority: rec.priority,
    category: rec.category,
    title: rec.title,
    evidence: rec.evidence,
    impactSummary: rec.impactSummary,
    actionType: rec.actionType,
    actionPayload: rec.targetPageKey ? { pageKey: rec.targetPageKey } : undefined,
    status: 'pending_review'
  }));
}

export function buildPublicIntegrations(state: SeoMarketingState): IntegrationStatusPublic[] {
  return state.integrations.map((i) => {
    const rawPreview = i.encryptedAccessToken
      ? maskSecret(decryptSecret(i.encryptedAccessToken))
      : i.encryptedApiKey
      ? maskSecret(decryptSecret(i.encryptedApiKey))
      : '';
    return {
      provider: i.provider,
      name: i.accountLabel,
      connected: i.connected,
      status: i.status,
      accountLabel: i.accountLabel,
      propertyOrAccountId: i.propertyOrAccountId,
      siteUrl: i.siteUrl,
      hasAccessToken: Boolean(i.encryptedAccessToken),
      hasRefreshToken: Boolean(i.encryptedRefreshToken),
      hasApiKey: Boolean(i.encryptedApiKey),
      hasClientSecret: Boolean(i.encryptedClientSecret),
      maskedTokenPreview: rawPreview,
      lastSyncedAt: i.lastSyncedAt,
      lastTestedAt: i.lastTestedAt,
      lastError: i.lastError,
      updatedAt: i.updatedAt,
      updatedBy: i.updatedBy
    };
  });
}

export function buildSeoMarketingBootstrap(
  state: SeoMarketingState,
  products: Product[],
  collections: StoreCollectionRecord[],
  cmsPages: CmsPageRecord[] = []
): SeoMarketingBootstrapPayload {
  const pagesMetadata = buildUnifiedPagesList(state, products, collections, cmsPages);
  const seoAudit = runRealSiteSeoAudit(pagesMetadata, state.technicalSeo);
  const aeoAudit = runRealAeoAudit(pagesMetadata, state.aeoEntity, state.aeoPages);
  const sitemapBundle = buildSitemapBundle(state, products, collections, cmsPages);
  const siteUrl = normalizeCanonicalSiteUrl(
    state.technicalSeo.primarySiteUrl || state.primarySiteUrl
  );
  const effectivePageSpeed =
    state.latestPageSpeed && (state.latestPageSpeed.mobile || state.latestPageSpeed.desktop)
      ? state.latestPageSpeed
      : null;

  return {
    primarySiteUrl: siteUrl,
    pagesMetadata,
    seoAudit,
    aeoEntity: state.aeoEntity,
    aeoPages: state.aeoPages,
    aeoAudit,
    technicalSeo: {
      ...state.technicalSeo,
      primarySiteUrl: siteUrl,
      sitemapLastStatus: sitemapBundle.status
    },
    sitemapStatus: sitemapBundle.status,
    technicalBackups: state.technicalBackups.slice(0, 20),
    speedConfig: state.speedConfig,
    speedBackups: state.speedBackups.slice(0, 20),
    latestPageSpeed: effectivePageSpeed,
    integrations: buildPublicIntegrations(state),
    metaPixel: (() => {
      const resolvedCapiToken =
        (state.encryptedMetaCapiToken ? decryptSecret(state.encryptedMetaCapiToken) : '') ||
        process.env.META_CAPI_ACCESS_TOKEN?.trim() ||
        '';
      return {
        ...state.metaPixel,
        hasCapiAccessToken: Boolean(resolvedCapiToken),
        maskedCapiToken: resolvedCapiToken ? maskSecret(resolvedCapiToken) : ''
      };
    })(),
    metaPixelEvents: state.metaPixelEvents.slice(0, 120),
    aiRecommendations: state.aiRecommendations,
    reportSchedule: state.reportSchedule,
    alertRules: state.alertRules,
    syncLogs: state.syncLogs.slice(0, 120),
    lastSyncedAt: state.lastSyncedAt
  };
}
