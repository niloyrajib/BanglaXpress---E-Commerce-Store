export type SeoMarketingSubmenuTab =
  | 'seo_mkt_overview'
  | 'seo_mkt_manager'
  | 'seo_mkt_aeo'
  | 'seo_mkt_technical'
  | 'seo_mkt_speed'
  | 'seo_mkt_ga4'
  | 'seo_mkt_gsc'
  | 'seo_mkt_meta_pixel'
  | 'seo_mkt_meta_ads'
  | 'seo_mkt_intelligence'
  | 'seo_mkt_ai'
  | 'seo_mkt_reports';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | '7d'
  | '28d'
  | '30d'
  | '90d'
  | 'custom';

export interface DateRangeSelection {
  preset: DateRangePreset;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  comparePrevious?: boolean;
}

export type SeoPageType =
  | 'product'
  | 'category'
  | 'collection'
  | 'brand'
  | 'blog'
  | 'landing'
  | 'static';

export interface SeoPageMetadataRecord {
  pageKey: string; // e.g. "product:watch-t900", "category:gadgets", "static:home"
  pageType: SeoPageType;
  entityId: string;
  entityName: string;
  slug: string;
  path: string;
  seoTitle: string;
  metaDescription: string;
  focusKeyword: string;
  secondaryKeywords: string[];
  canonicalUrl: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  robotsIndex: 'index' | 'noindex';
  robotsFollow: 'follow' | 'nofollow';
  h1Heading?: string;
  bodyContent?: string;
  imageAlts?: Array<{ url: string; alt: string }>;
  sitemapLastMod?: string;
  updatedAt: string;
  updatedBy: string;
}

export interface SeoAuditIssue {
  id: string;
  severity: 'critical' | 'warning' | 'info';
  category:
    | 'title'
    | 'meta_description'
    | 'keyword'
    | 'headings'
    | 'images'
    | 'links'
    | 'duplicate'
    | 'url'
    | 'content'
    | 'indexing';
  message: string;
  recommendation: string;
}

export interface SeoPageAuditResult {
  pageKey: string;
  pageType: SeoPageType;
  entityName: string;
  path: string;
  score: number; // 0-100
  titleLength: number;
  metaDescriptionLength: number;
  wordCount: number;
  internalLinksCount: number;
  brokenLinksCount: number;
  missingAltCount: number;
  totalImagesCount: number;
  hasDuplicateTitle: boolean;
  hasDuplicateDescription: boolean;
  indexable: boolean;
  issues: SeoAuditIssue[];
}

export interface SiteSeoAuditSummary {
  overallHealthScore: number;
  totalPagesAudited: number;
  indexablePagesCount: number;
  noindexPagesCount: number;
  pagesWithIssuesCount: number;
  criticalIssuesCount: number;
  warningIssuesCount: number;
  duplicateTitlesCount: number;
  duplicateDescriptionsCount: number;
  duplicateUrlsCount: number;
  missingMetadataPagesCount: number;
  brokenLinksFound: Array<{ sourcePath: string; targetUrl: string; reason: string }>;
  pages: SeoPageAuditResult[];
  lastAuditedAt: string;
}

export interface AeoFaqItem {
  id: string;
  question: string;
  answer: string;
  intent: 'informational' | 'transactional' | 'comparison' | 'troubleshooting';
  approved: boolean;
}

export interface AeoEntityConfig {
  organizationName: string;
  organizationUrl: string;
  logoUrl: string;
  contactPhone: string;
  contactEmail: string;
  city: string;
  country: string;
  sameAsUrls: string[];
  authorName: string;
  authorCredentials: string;
  businessDescription: string;
  enableOrganizationSchema: boolean;
  enableProductSchema: boolean;
  enableBreadcrumbSchema: boolean;
  enableArticleSchema: boolean;
  enableFaqSchema: boolean;
  updatedAt: string;
}

export interface AeoPageRecord {
  pageKey: string;
  pageType: SeoPageType;
  entityName: string;
  path: string;
  directAnswerSummary: string;
  targetQuestions: string[];
  faqs: AeoFaqItem[];
  schemaTypes: Array<'Organization' | 'Product' | 'BreadcrumbList' | 'Article' | 'FAQPage'>;
  customJsonLd?: string;
  updatedAt: string;
}

export interface AeoPageAuditItem {
  pageKey: string;
  pageType: SeoPageType;
  entityName: string;
  path: string;
  aeoScore: number; // 0-100
  hasFaqSchema: boolean;
  faqCount: number;
  hasDirectAnswer: boolean;
  hasEntitySchema: boolean;
  issues: string[];
}

export interface AeoAuditSummary {
  overallAeoScore: number;
  pagesWithFaqs: number;
  pagesMissingFaqs: number;
  pagesWithValidSchema: number;
  pagesMissingSchema: number;
  weakDirectAnswersCount: number;
  pages: AeoPageAuditItem[];
  lastAuditedAt: string;
}

export interface RedirectRuleRecord {
  id: string;
  fromPath: string;
  toPath: string;
  statusCode: 301 | 302;
  enabled: boolean;
  hits: number;
  createdAt: string;
  createdBy: string;
}

export interface NotFoundLogRecord {
  id: string;
  path: string;
  referrer: string;
  userAgent: string;
  hits: number;
  firstSeenAt: string;
  lastSeenAt: string;
  resolvedRedirectTo?: string;
}

export interface SitemapStatusReport {
  lastGeneratedAt: string;
  totalUrls: number;
  isSitemapIndex: boolean;
  maxUrlsPerFile: number;
  counts: {
    homepage: number;
    allProducts: number;
    products: number;
    collections: number;
    pages: number;
    blogs: number;
  };
  excludedCounts: {
    draftOrUnapprovedProducts: number;
    unpublishedCollections: number;
    nonPublicCmsPages: number;
    noindexPages: number;
    redirectedPaths: number;
    duplicatesRemoved: number;
  };
  subSitemaps: Array<{
    path: string;
    url: string;
    count: number;
    type: 'products' | 'collections' | 'pages' | 'blogs';
  }>;
  warnings: string[];
  lastError: string | null;
}

export interface TechnicalSeoConfig {
  primarySiteUrl: string; // e.g. https://banglaxpress.store
  robotsTxt: string;
  sitemapEnabled: boolean;
  sitemapIncludeProducts: boolean;
  sitemapIncludeCategories: boolean;
  sitemapIncludeCollections: boolean;
  sitemapIncludeStaticPages: boolean;
  sitemapChangeFreq: 'daily' | 'weekly' | 'monthly';
  sitemapUseIndex?: boolean;
  sitemapMaxUrlsPerFile?: number;
  sitemapLastStatus?: SitemapStatusReport;
  enforceTrailingSlash: boolean;
  enforceLowercaseUrls: boolean;
  defaultCanonicalEnforced: boolean;
  redirects: RedirectRuleRecord[];
  notFoundLogs: NotFoundLogRecord[];
  updatedAt: string;
  updatedBy: string;
}

export interface TechnicalSeoBackupSnapshot {
  id: string;
  createdAt: string;
  createdBy: string;
  reason: string;
  robotsTxt: string;
  sitemapEnabled: boolean;
  redirects: RedirectRuleRecord[];
}

export interface SpeedOptimizationConfig {
  enableLazyLoadingImages: boolean;
  enableResponsiveSrcset: boolean;
  preferWebpAvifHints: boolean;
  imageCompressionQuality: number; // 60-95
  staticAssetCacheMaxAgeSeconds: number;
  enableHtmlCompressionHeaders: boolean;
  deferNonCriticalScripts: boolean;
  minifyInlineCssHints: boolean;
  enableFontDisplaySwap: boolean;
  preconnectDomains: string[];
  cdnEnabled: boolean;
  cdnBaseUrl: string;
  thirdPartyScriptsAudit: Array<{
    id: string;
    name: string;
    domain: string;
    purpose: string;
    loadStrategy: 'async' | 'defer' | 'blocking';
    enabled: boolean;
  }>;
  updatedAt: string;
  updatedBy: string;
}

export interface SpeedBackupSnapshot {
  id: string;
  createdAt: string;
  createdBy: string;
  reason: string;
  config: Omit<SpeedOptimizationConfig, 'updatedAt' | 'updatedBy'>;
}

export interface CoreWebVitalsMetrics {
  performanceScore: number | null; // 0-100
  accessibilityScore: number | null;
  bestPracticesScore: number | null;
  seoScore: number | null;
  lcpMs: number | null; // Largest Contentful Paint
  inpMs: number | null; // Interaction to Next Paint (from CrUX if available)
  cls: number | null; // Cumulative Layout Shift
  fcpMs: number | null; // First Contentful Paint
  ttfbMs: number | null; // Time to First Byte
  speedIndexMs: number | null;
  totalBlockingTimeMs: number | null;
  totalByteWeightKb: number | null;
  unusedJsKb: number | null;
  unusedCssKb: number | null;
  imageSavingsKb: number | null;
  cruxCategory?: 'FAST' | 'AVERAGE' | 'SLOW' | 'NONE';
  lcpSource?: 'crux' | 'lighthouse';
  inpSource?: 'crux' | 'lighthouse';
  clsSource?: 'crux' | 'lighthouse';
  opportunities: Array<{
    id: string;
    title: string;
    description: string;
    displayValue?: string;
    savingsMs?: number;
    savingsBytes?: number;
    score: number | null;
  }>;
}

export interface PageSpeedAnalysisResult {
  urlAnalyzed: string;
  fetchedAt: string;
  source: 'google_pagespeed_insights_v5';
  usedApiKey: boolean;
  isDemo?: boolean;
  mobile: CoreWebVitalsMetrics | null;
  desktop: CoreWebVitalsMetrics | null;
  error?: string;
}

export type IntegrationProviderId =
  | 'ga4'
  | 'gsc'
  | 'pagespeed'
  | 'meta_pixel'
  | 'meta_ads';

export interface IntegrationStatusPublic {
  provider: IntegrationProviderId;
  name: string;
  connected: boolean;
  status: 'connected' | 'not_connected' | 'error' | 'expired';
  accountLabel: string;
  propertyOrAccountId: string;
  siteUrl?: string;
  hasAccessToken: boolean;
  hasRefreshToken: boolean;
  hasApiKey: boolean;
  hasClientSecret: boolean;
  maskedTokenPreview: string;
  lastSyncedAt: string | null;
  lastTestedAt: string | null;
  lastError: string | null;
  updatedAt: string | null;
  updatedBy: string | null;
}

export type MetaStandardEventName =
  | 'PageView'
  | 'ViewContent'
  | 'Search'
  | 'AddToCart'
  | 'InitiateCheckout'
  | 'AddPaymentInfo'
  | 'Purchase'
  | 'Lead'
  | 'CompleteRegistration';

export interface MetaPixelConfig {
  pixelId: string;
  pageId?: string;
  enabled: boolean;
  capiEnabled: boolean;
  hasCapiAccessToken: boolean;
  maskedCapiToken: string;
  testEventCode: string;
  requireUserConsent: boolean;
  consentBannerText: string;
  enabledEvents: Record<MetaStandardEventName, boolean>;
  deduplicationEnabled: boolean;
  orderPurchaseDedupEnabled: boolean;
  updatedAt: string;
  updatedBy: string;
}

export interface MetaPixelEventLog {
  id: string;
  timestamp: string;
  eventName: MetaStandardEventName;
  eventId: string;
  orderId?: string;
  source: 'browser_and_server' | 'server_capi' | 'browser_only' | 'test_event';
  browserFired: boolean;
  serverSent: boolean;
  serverStatus: 'sent' | 'skipped_no_token' | 'deduplicated' | 'failed' | 'consent_blocked';
  httpStatus?: number;
  errorMessage?: string;
  valueBDT?: number;
  currency?: string;
  pageUrl?: string;
  eventMatchQualityEstimate: number; // 0-10 based on matched hashed user parameters present
  matchedParams: string[];
  duplicateDetected: boolean;
}

export interface Ga4ReportPayload {
  connected: boolean;
  propertyId: string;
  dateRange: DateRangeSelection;
  lastSyncedAt: string | null;
  cached?: boolean;
  error?: string;
  summary?: {
    activeUsers: number;
    totalUsers: number;
    newUsers: number;
    sessions: number;
    engagedSessions: number;
    averageEngagementTimeSec: number;
    bounceRatePercent: number;
    purchases: number;
    ecommerceRevenue: number;
    conversionRatePercent: number;
    addToCartEvents: number;
    beginCheckoutEvents: number;
  };
  dailyTrend?: Array<{
    date: string;
    users: number;
    sessions: number;
    revenue: number;
    purchases: number;
  }>;
  trafficSources?: Array<{
    channel: string;
    sessions: number;
    users: number;
    conversions: number;
    revenue: number;
  }>;
  topLandingPages?: Array<{
    path: string;
    sessions: number;
    users: number;
    engagementRatePercent: number;
    revenue: number;
  }>;
  devices?: Array<{
    device: string;
    sessions: number;
    users: number;
    sharePercent: number;
  }>;
  countries?: Array<{
    country: string;
    city?: string;
    users: number;
    sessions: number;
  }>;
}

export interface GscReportPayload {
  connected: boolean;
  siteUrl: string;
  dateRange: DateRangeSelection;
  lastSyncedAt: string | null;
  cached?: boolean;
  error?: string;
  summary?: {
    totalClicks: number;
    totalImpressions: number;
    averageCtrPercent: number;
    averagePosition: number;
  };
  dailyTrend?: Array<{
    date: string;
    clicks: number;
    impressions: number;
    ctrPercent: number;
    position: number;
  }>;
  topQueries?: Array<{
    query: string;
    clicks: number;
    impressions: number;
    ctrPercent: number;
    position: number;
  }>;
  topPages?: Array<{
    page: string;
    clicks: number;
    impressions: number;
    ctrPercent: number;
    position: number;
  }>;
  countries?: Array<{
    country: string;
    clicks: number;
    impressions: number;
    ctrPercent: number;
    position: number;
  }>;
  devices?: Array<{
    device: string;
    clicks: number;
    impressions: number;
    ctrPercent: number;
    position: number;
  }>;
  searchAppearances?: Array<{
    appearance: string;
    clicks: number;
    impressions: number;
  }>;
}

export interface MetaAdsInsightRow {
  id: string;
  name: string;
  level: 'campaign' | 'adset' | 'ad';
  status?: string;
  spend: number;
  currency: string;
  reach: number;
  impressions: number;
  frequency: number;
  linkClicks: number;
  cpc: number | null;
  cpm: number | null;
  ctrPercent: number | null;
  purchases: number;
  costPerPurchase: number | null;
  conversionValue: number | null;
  roas: number | null; // null if conversionValue is unavailable or spend is 0
}

export interface MetaAdsReportPayload {
  connected: boolean;
  adAccountId: string;
  dateRange: DateRangeSelection;
  lastSyncedAt: string | null;
  cached?: boolean;
  error?: string;
  attributionNote: string;
  summary?: {
    totalSpend: number;
    currency: string;
    reach: number;
    impressions: number;
    frequency: number;
    linkClicks: number;
    cpc: number | null;
    cpm: number | null;
    ctrPercent: number | null;
    purchases: number;
    costPerPurchase: number | null;
    conversionValue: number | null;
    roas: number | null;
  };
  dailyTrend?: Array<{
    date: string;
    spend: number;
    impressions: number;
    linkClicks: number;
    purchases: number;
    conversionValue: number | null;
  }>;
  campaigns?: MetaAdsInsightRow[];
  adSets?: MetaAdsInsightRow[];
  ads?: MetaAdsInsightRow[];
}

export interface AiSeoWriterRequest {
  pageKey: string;
  pageType: SeoPageType;
  entityName: string;
  currentTitle: string;
  currentDescription: string;
  currentBody: string;
  focusKeyword: string;
  category?: string;
  priceBDT?: number;
  images?: string[];
  existingSlugsAndKeywords?: Array<{ path: string; focusKeyword: string; title: string }>;
}

export interface AiSeoWriterResult {
  seoTitle: string;
  metaDescription: string;
  focusKeyword: string;
  secondaryKeywords: string[];
  improvedProductDescription: string;
  searchIntentRewrite: string;
  imageAltSuggestions: Array<{ index: number; altText: string }>;
  internalLinkSuggestions: Array<{ anchorText: string; targetPath: string; reason: string }>;
  cannibalizationWarnings: string[];
  modelUsed: string;
  generatedAt: string;
}

export interface AiRecommendationItem {
  id: string;
  priority: 'critical' | 'high' | 'medium' | 'low';
  category: 'seo' | 'aeo' | 'technical' | 'speed' | 'analytics' | 'pixel' | 'ads' | 'conversion';
  title: string;
  evidence: string;
  impactSummary: string;
  actionType:
    | 'update_metadata'
    | 'add_faq'
    | 'enable_speed_setting'
    | 'add_redirect'
    | 'manual_review';
  actionPayload?: Record<string, unknown>;
  status: 'pending_review' | 'approved' | 'dismissed';
  appliedAt?: string;
}

export interface ReportScheduleConfig {
  dailySeoReportEnabled: boolean;
  weeklyPerformanceReportEnabled: boolean;
  monthlyMarketingSummaryEnabled: boolean;
  recipientEmail: string;
  lastDispatchedAt: string | null;
}

export interface AlertRuleConfig {
  id: string;
  key:
    | 'meta_pixel_issues'
    | 'site_downtime'
    | 'critical_seo_errors'
    | 'speed_degradation'
    | 'organic_traffic_drop';
  label: string;
  description: string;
  enabled: boolean;
  thresholdNote: string;
  lastTriggeredAt: string | null;
}

export interface SeoSyncLogEntry {
  id: string;
  timestamp: string;
  provider: IntegrationProviderId | 'seo_audit' | 'speed_optimizer' | 'technical_seo' | 'ai_assistant';
  action: string;
  status: 'success' | 'warning' | 'error';
  details: string;
  actor: string;
}

export interface SeoMarketingBootstrapPayload {
  primarySiteUrl: string;
  pagesMetadata: SeoPageMetadataRecord[];
  seoAudit: SiteSeoAuditSummary;
  aeoEntity: AeoEntityConfig;
  aeoPages: AeoPageRecord[];
  aeoAudit: AeoAuditSummary;
  technicalSeo: TechnicalSeoConfig;
  technicalBackups: TechnicalSeoBackupSnapshot[];
  sitemapStatus?: SitemapStatusReport;
  speedConfig: SpeedOptimizationConfig;
  speedBackups: SpeedBackupSnapshot[];
  latestPageSpeed: PageSpeedAnalysisResult | null;
  integrations: IntegrationStatusPublic[];
  metaPixel: MetaPixelConfig;
  metaPixelEvents: MetaPixelEventLog[];
  aiRecommendations: AiRecommendationItem[];
  reportSchedule: ReportScheduleConfig;
  alertRules: AlertRuleConfig[];
  syncLogs: SeoSyncLogEntry[];
  lastSyncedAt: string;
}
