export type CmsPageStatus = 'draft' | 'published' | 'scheduled' | 'unpublished' | 'archived';

export type CmsPageTemplateId =
  | 'about_us'
  | 'contact_us'
  | 'return_policy'
  | 'privacy_policy'
  | 'terms'
  | 'delivery_policy'
  | 'faq'
  | 'warranty'
  | 'help_center'
  | 'custom_landing';

export type CmsLanguage = 'en' | 'bn';

export interface CmsPageSeo {
  seoTitleEn: string;
  seoTitleBn: string;
  metaDescriptionEn: string;
  metaDescriptionBn: string;
  focusKeyword: string;
  canonicalUrl: string;
  robotsIndex: 'index' | 'noindex';
  robotsFollow: 'follow' | 'nofollow';
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  imageAltText: string;
}

export interface CmsPageRevision {
  id: string;
  pageId: string;
  version: number;
  titleEn: string;
  titleBn: string;
  slug: string;
  descriptionEn: string;
  contentEn: string;
  contentBn: string;
  status: CmsPageStatus;
  seo: CmsPageSeo;
  editedBy: string;
  editedAt: string;
  summaryNote: string;
}

export interface CmsPageRecord {
  id: string;
  titleEn: string;
  titleBn: string;
  slug: string;
  slugBn?: string;
  descriptionEn: string;
  contentEn: string;
  contentBn: string;
  featuredImage: string;
  featuredImageAlt: string;
  category: string;
  author: string;
  status: CmsPageStatus;
  scheduledAt: string | null;
  templateId: CmsPageTemplateId;
  seo: CmsPageSeo;
  versions: CmsPageRevision[];
  versionCounter: number;
  isSystemPage?: boolean;
  previousSlugs: string[];
  createdAt: string;
  updatedAt: string;
  updatedBy: string;
}

export type CmsNavMenuLocation =
  | 'header_main'
  | 'header_category'
  | 'header_promo'
  | 'footer_support'
  | 'footer_policies'
  | 'footer_shopping'
  | 'footer_account'
  | 'custom';

export interface CmsNavigationLink {
  id: string;
  menuLocation: CmsNavMenuLocation;
  labelEn: string;
  labelBn: string;
  url: string;
  linkType: 'internal' | 'external';
  parentId: string | null;
  displayPosition: string;
  sortOrder: number;
  openInNewTab: boolean;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CmsMediaFolder =
  | 'Product Images'
  | 'Category Images'
  | 'Hero Banners'
  | 'Promotional Images'
  | 'Blog Images'
  | 'Policy Documents'
  | 'General Website Media'
  | (string & {});

export interface CmsMediaFolderRecord {
  id: string;
  name: string;
  slug: string;
  isSystem: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface CmsMediaAsset {
  id: string;
  name: string;
  url: string;
  mimeType: string;
  sizeBytes: number;
  sizeFormatted: string;
  dimensions: string;
  folder: CmsMediaFolder;
  altText: string;
  title: string;
  description: string;
  optimized: boolean;
  uploadedAt: string;
  uploadedBy: string;
  contentHash?: string;
  focalPoint?: { x: number; y: number };
}

export interface CmsMediaUsageItem {
  sourceType: 'product' | 'category' | 'page' | 'banner' | 'promotion' | 'seo';
  sourceId: string;
  sourceName: string;
  field: string;
}

export type CmsBannerPlacement = 'homepage' | 'category' | 'promotional' | 'campaign';

export interface CmsHeroBanner {
  id: string;
  placement: CmsBannerPlacement;
  categorySlug?: string;
  badge: string;
  badgeColor: string;
  titleEn: string;
  titleBn: string;
  subtitleEn: string;
  subtitleBn: string;
  desktopImageUrl: string;
  mobileImageUrl: string;
  ctaTextEn: string;
  ctaTextBn: string;
  ctaUrl: string;
  sortOrder: number;
  startAt: string | null;
  endAt: string | null;
  active: boolean;
  createdAt: string;
  updatedAt: string;
}

export type CmsPromotionSectionType =
  | 'announcement_bar'
  | 'homepage_section'
  | 'special_offer_banner'
  | 'discount_campaign'
  | 'seasonal_campaign'
  | 'featured_section'
  | 'landing_cta';

export interface CmsPromotionItem {
  id: string;
  sectionType: CmsPromotionSectionType;
  badge: string;
  titleEn: string;
  titleBn: string;
  subtitleEn: string;
  subtitleBn: string;
  bannerImageUrl: string;
  ctaTextEn: string;
  ctaTextBn: string;
  ctaUrl: string;
  targetType: 'product' | 'category' | 'page' | 'campaign' | 'url';
  targetValue: string;
  bgGradient: string;
  startAt: string | null;
  endAt: string | null;
  active: boolean;
  sortOrder: number;
  updatedAt: string;
}

export interface CmsFaqItem {
  id: string;
  questionEn: string;
  questionBn: string;
  answerEn: string;
  answerBn: string;
  category: string;
  active: boolean;
  sortOrder: number;
}

export interface CmsSupportSettings {
  phone: string;
  whatsapp: string;
  email: string;
  addressEn: string;
  addressBn: string;
  businessHoursEn: string;
  businessHoursBn: string;
  facebookUrl: string;
  instagramUrl: string;
  youtubeUrl: string;
  contactFormEnabled: boolean;
  contactRecipientEmail: string;
  faqs: CmsFaqItem[];
  updatedAt: string;
}

export type CmsContactInquiryStatus = 'new' | 'in_progress' | 'resolved' | 'archived' | 'read';

export type CmsEmailDeliveryStatus = 'sent' | 'pending' | 'failed';

export type CmsEmailProviderName = 'resend' | 'sendgrid' | 'mailgun' | 'smtp' | 'none';

export interface CmsEmailDeliveryAttempt {
  attemptNumber: number;
  attemptedAt: string;
  provider: CmsEmailProviderName;
  status: 'sent' | 'failed';
  messageId?: string;
  error?: string;
  triggeredBy: 'submission' | 'auto_retry' | 'admin_retry';
}

export interface CmsContactAdminReply {
  id: string;
  sentAt: string;
  sentBy: string;
  toEmail: string;
  subject: string;
  body: string;
  provider: CmsEmailProviderName;
  status: 'sent' | 'failed';
  messageId?: string;
  error?: string;
}

export interface CmsEmailTransportStatus {
  configured: boolean;
  activeProvider: CmsEmailProviderName;
  recipientEmail: string;
  senderEmail: string;
  websiteUrl: string;
  missingEnvHint: string;
}

export interface CmsContactSubmission {
  id: string;
  name: string;
  email: string;
  phone: string;
  subject: string;
  message: string;
  createdAt: string;
  updatedAt?: string;
  status: CmsContactInquiryStatus;
  recipientEmail?: string;
  sourceWebsite?: string;
  emailDeliveryStatus?: CmsEmailDeliveryStatus;
  emailProvider?: CmsEmailProviderName;
  emailMessageId?: string;
  emailLastError?: string | null;
  emailSentAt?: string | null;
  retryCount?: number;
  nextRetryAt?: string | null;
  deliveryAttempts?: CmsEmailDeliveryAttempt[];
  adminReplies?: CmsContactAdminReply[];
  idempotencyKey?: string;
}

export interface CmsSettings {
  defaultLanguage: CmsLanguage;
  fallbackLanguage: CmsLanguage;
  enableScheduledPublishing: boolean;
  sanitizeHtmlStrict: boolean;
  autoCreate301OnSlugChange: boolean;
  updatedAt: string;
}

export interface CmsPageTemplate {
  id: CmsPageTemplateId;
  name: string;
  category: string;
  description: string;
  defaultSlug: string;
  titleEn: string;
  titleBn: string;
  contentEn: string;
  contentBn: string;
}

export type CmsRoleId =
  | 'super_admin'
  | 'content_manager'
  | 'editor'
  | 'media_manager'
  | 'marketing_manager';

export interface CmsRoleCapabilities {
  role: CmsRoleId;
  label: string;
  description: string;
  canCreateDrafts: boolean;
  canEditPages: boolean;
  canPublishPages: boolean;
  canDeletePages: boolean;
  canManageNavigation: boolean;
  canManageMedia: boolean;
  canDeleteMedia: boolean;
  canManageBanners: boolean;
  canManagePromotions: boolean;
  canManageSupportAndSettings: boolean;
}

export interface CmsActivityLog {
  id: string;
  actor: string;
  actorRole: string;
  module: 'pages' | 'media' | 'banners' | 'navigation' | 'promotions' | 'seo' | 'support' | 'settings';
  action: string;
  details: string;
  timestamp: string;
}

export interface CmsLinkValidationIssue {
  linkId: string;
  label: string;
  menuLocation: CmsNavMenuLocation;
  url: string;
  issueType:
    | 'broken_internal'
    | 'invalid_url'
    | 'unpublished_target'
    | 'redirect_error'
    | 'duplicate_link';
  severity: 'error' | 'warning';
  message: string;
}

export interface CmsPageSeoAnalysis {
  pageId: string;
  score: number;
  issues: Array<{
    severity: 'critical' | 'warning';
    code: string;
    message: string;
    recommendation: string;
  }>;
}

export interface CmsSummaryStats {
  totalPages: number;
  publishedPages: number;
  draftPages: number;
  scheduledPages: number;
  unpublishedPages: number;
  archivedPages: number;
  totalMediaFiles: number;
  activeBanners: number;
  activePromotions: number;
  brokenLinksCount: number;
  recentlyUpdatedPages: Array<{
    id: string;
    titleEn: string;
    slug: string;
    status: CmsPageStatus;
    updatedAt: string;
    updatedBy: string;
  }>;
}

export interface CmsDatabaseState {
  pages: CmsPageRecord[];
  navigationLinks: CmsNavigationLink[];
  mediaFolders?: CmsMediaFolderRecord[];
  mediaAssets: CmsMediaAsset[];
  heroBanners: CmsHeroBanner[];
  promotions: CmsPromotionItem[];
  support: CmsSupportSettings;
  contactSubmissions: CmsContactSubmission[];
  settings: CmsSettings;
  activityLogs: CmsActivityLog[];
}

export interface CmsAdminBootstrapPayload {
  summary: CmsSummaryStats;
  pages: CmsPageRecord[];
  templates: CmsPageTemplate[];
  navigationLinks: CmsNavigationLink[];
  linkIssues: CmsLinkValidationIssue[];
  seoAnalyses: Record<string, CmsPageSeoAnalysis>;
  mediaFolders: CmsMediaFolderRecord[];
  mediaAssets: CmsMediaAsset[];
  heroBanners: CmsHeroBanner[];
  promotions: CmsPromotionItem[];
  support: CmsSupportSettings;
  contactSubmissions: CmsContactSubmission[];
  emailTransportStatus?: CmsEmailTransportStatus;
  settings: CmsSettings;
  activityLogs: CmsActivityLog[];
  roles: CmsRoleCapabilities[];
}

export interface CmsPublicStorefrontPayload {
  pages: Array<{
    id: string;
    titleEn: string;
    titleBn: string;
    slug: string;
    slugBn?: string;
    descriptionEn: string;
    contentEn: string;
    contentBn: string;
    featuredImage: string;
    featuredImageAlt: string;
    category: string;
    templateId: CmsPageTemplateId;
    seo: CmsPageSeo;
    updatedAt: string;
  }>;
  navigationLinks: CmsNavigationLink[];
  heroBanners: CmsHeroBanner[];
  promotions: CmsPromotionItem[];
  support: CmsSupportSettings;
  settings: CmsSettings;
  redirects: Array<{ fromPath: string; toPath: string }>;
}
