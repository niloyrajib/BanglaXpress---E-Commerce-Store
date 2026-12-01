export interface ProductOption {
  id: string;
  name: string;
  values: string[];
}

export interface ProductVariant {
  id: string;
  title: string;
  price: number;
  compareAtPrice?: number;
  sku: string;
  inventory: number;
  image?: string;
  options: Record<string, string>;
}

export interface BulkPricingTier {
  id?: string;
  minQuantity: number;
  discountPercent: number;
  label?: string;
}

export interface ProductMediaItem {
  id: string;
  mediaAssetId?: string;
  url: string;
  position: number;
  isCover?: boolean;
  source?: 'upload' | 'url' | 'library' | 'legacy';
}

export interface Product {
  id: string;
  name: string;
  banglaName?: string;
  slug: string;
  url?: string;
  category: string;
  subcategory?: string;
  price: number;
  originalPrice: number;
  discountPercent: number;
  rating: number;
  reviewCount: number;
  images: string[];
  mediaItems?: ProductMediaItem[];
  inStock: boolean;
  stockCount: number;
  soldCount: number;
  isFlashDeal?: boolean;
  flashDealEnd?: string;
  isFeatured?: boolean;
  isTrending?: boolean;
  badge?: string;
  brand: string;
  sku: string;
  shortDescription: string;
  description: string;
  banglaDescription?: string;
  features: string[];
  specifications: Record<string, string>;
  warranty: string;
  colors?: { name: string; hex: string }[];
  sizes?: string[];
  options?: ProductOption[];
  variants?: ProductVariant[];
  bulkPricingTiers?: BulkPricingTier[];
  tags: string[];

  // Full Shopify Admin Product Fields (1:1 with Shopify PDF specifications)
  status?: 'active' | 'draft' | 'archived';
  publishing?: string[];
  productType?: string;
  vendor?: string;
  allowedPaymentMethods?: string[];
  vendorPaymentNote?: string;
  requireAdvancePayment?: boolean;
  advanceAmount?: number;
  dropship?: DropshipSourceInfo;
  dropshipApprovalStatus?: 'draft' | 'pending_approval' | 'published';
  dropshipImportedRecordId?: string;
  collections?: string[];
  collectionId?: string;
  collectionIds?: string[];
  taxonomyCategory?: string;
  needsCollectionReview?: boolean;
  previousSlugs?: string[];
  previousPaths?: string[];
  themeTemplate?: string;
  costPerItem?: number;
  chargeTax?: boolean;
  inventoryTracked?: boolean;
  continueSellingWhenOutOfStock?: boolean;
  barcode?: string;
  isPhysicalProduct?: boolean;
  packageType?: string;
  weight?: number;
  weightUnit?: 'kg' | 'g' | 'lb' | 'oz';
  countryOfOrigin?: string;
  _isSummary?: boolean;
  hsCode?: string;
  categoryMetafields?: {
    color?: string[];
    material?: string;
    anglesSupported?: string;
    compatibleDevice?: string[];
    features?: string[];
    powerSource?: string;
    connectorGender?: string;
    wirelessChargingStandard?: string;
    vesaMountingPattern?: string;
    [key: string]: any;
  };
  productMetafields?: {
    specification?: string;
    warranty?: string;
    disclosures?: string;
    [key: string]: any;
  };
  variantMetafields?: {
    googleAgeGroup?: string;
    googleCondition?: string;
    googleGender?: string;
    googleMpn?: string;
    [key: string]: any;
  };
  seo?: {
    title?: string;
    description?: string;
    keywords?: string;
    ogTitle?: string;
    ogDescription?: string;
    ogImage?: string;
    twitterImage?: string;
    handle?: string;
    url?: string;
  };
  faqs?: Array<{ id: string; question: string; answer: string }>;
  createdAt?: string;
  updatedAt?: string;
}

export interface CartItem {
  id: string;
  product: Product;
  quantity: number;
  selectedColor?: string;
  selectedSize?: string;
  selectedOptions?: Record<string, string>;
  addedAt?: string;
  updatedAt?: string;
}

export type PaymentMethod = 'cod' | 'bkash' | 'nagad' | 'rocket' | string;

export interface CustomPaymentGateway {
  id: string;
  name: string;
  category: 'mfs' | 'card' | 'net_banking' | 'international' | 'custom';
  provider: string;
  description?: string;
  enabled: boolean;
  mode: 'sandbox' | 'live';
  iconBg: string;
  iconText: string;
  merchantId: string;
  apiKey: string;
  apiSecret?: string;
  endpointUrl: string;
  webhookUrl: string;
  currency: string;
  checkoutInstructions?: string;
  testStatus?: string;
  createdAt: string;
}

export interface VendorPaymentConfig {
  vendor: string; // e.g. "Merrono", "Baseus", "BanglaXpress", "Default"
  allowedPaymentMethods: ('cod' | 'bkash' | 'nagad' | 'custom' | string)[];
  defaultPaymentMethod?: string; // 'cod' | 'bkash' | 'nagad'
  requireAdvancePayment?: boolean;
  advanceAmount?: number; // e.g. 100 or 150 BDT
  customBkashNumber?: string;
  customNagadNumber?: string;
  checkoutNote?: string;
  advanceNote?: string;
  badgeText?: string;
  isActive: boolean;
}

export type DropshipPlatform =
  | '1688'
  | 'aliexpress'
  | 'alibaba'
  | 'cjdropshipping'
  | 'taobao'
  | 'tmall';

export interface DropshipSourceInfo {
  platform: DropshipPlatform;
  sourceUrl: string;
  sourceId?: string;
  supplierName?: string;
  sourceCurrency: 'USD' | 'CNY' | 'BDT';
  sourcePrice: number;
  originalPrice?: number;
  shippingCost?: number;
  shippingDays?: string;
  supplierRating?: number | string;
  ordersCount?: number | string;
  moq?: number;
  processingTime?: string;
  fulfilmentModel?: 'traditional_dropshipping' | 'sourcing_local_fulfilment';
  forwardingAgentName?: string;
  importedAt: string;
}

export type OrderStatus = 'pending' | 'confirmed' | 'processing' | 'shipped' | 'delivered' | 'cancelled';

export interface OrderItem {
  productId: string;
  name: string;
  image: string;
  price: number;
  originalUnitPrice?: number;
  bulkDiscountPercent?: number;
  bulkSavings?: number;
  quantity: number;
  color?: string;
  size?: string;
}

export interface Order {
  id: string; // e.g. BX-89312
  createdAt: string;
  customerName: string;
  phone: string;
  altPhone?: string;
  address: string;
  cityDivision: string; // 'Inside Dhaka' | 'Outside Dhaka'
  district: string;
  thanaZone?: string;
  deliveryCharge: number;
  items: OrderItem[];
  rawSubtotal?: number;
  bulkDiscount?: number;
  subtotal: number;
  discount: number;
  couponCode?: string;
  total: number;
  paymentMethod: PaymentMethod;
  paymentStatus: 'unpaid' | 'paid' | 'partial';
  trxId?: string;
  status: OrderStatus;
  courierName?: string;
  trackingNumber?: string;
  timeline: {
    status: OrderStatus;
    title: string;
    description?: string;
    timestamp: string;
    completed: boolean;
    label?: string;
  }[];
  customerNotes?: string;
  notes?: string;
  tags?: string[];
  vendor?: string;
  customerEmail?: string;
  customerId?: string;
  customerType?: 'registered' | 'guest';
  registeredCustomerName?: string;
  registeredCustomerEmail?: string;
  registeredCustomerMobile?: string;
  clientRequestId?: string;
  archived?: boolean;
  fulfillmentId?: string; // e.g. #1005-F1
  confirmationCode?: string; // e.g. #PJP0FA5N7
  shippingWeight?: number;
  salesChannel?: string;
  dispatchedAt?: string;
  deliveredAt?: string;
  outForDelivery?: boolean;
  isReturned?: boolean;
  returnReason?: string;
  refundAmount?: number;
  refundedAt?: string;
  paymentFailed?: boolean;
  deliveryFailed?: boolean;
}

export interface Category {
  id: string;
  name: string;
  banglaName: string;
  slug: string;
  iconName: string;
  image: string;
  itemCount: number;
  subcategories?: string[];
  link?: string;
  description?: string;
  published?: boolean;
  status?: 'active' | 'archived';
  collectionId?: string;
  conditionField?: string;
  conditionOperator?: string;
  conditionValue?: string;
  productIds?: string[];
  excludedProductIds?: string[];
}

export interface Review {
  id: string;
  productId: string;
  userName: string;
  rating: number;
  date: string;
  verified: boolean;
  location: string;
  comment: string;
}

export interface Coupon {
  code: string;
  discountType: 'percentage' | 'fixed';
  amount: number;
  minSpend: number;
  description: string;
  title?: string;
  expiryDate?: string;
  status?: 'active' | 'scheduled' | 'expired';
  usageLimit?: number;
  usageCount?: number;
  createdAt?: string;
}

export interface StoreNotice {
  id: string;
  text: string;
  linkText?: string;
  linkUrl?: string;
}

// ----------------------------------------------------
// SHOPIFY NO-CODE VISUAL THEME CUSTOMIZER INTERFACES
// ----------------------------------------------------
export interface HeroSlideConfig {
  id: string;
  badge: string;
  title: string;
  subtitle: string;
  priceText: string;
  regularPrice: string;
  discount: string;
  category: string;
  image: string;
  bgGradient: string;
  buttonText?: string;
  isFullBanner?: boolean;
}

export interface TrustBadgeConfig {
  id: string;
  title: string;
  subtitle: string;
  iconName: 'truck' | 'shield' | 'refresh' | 'phone' | 'zap' | 'check';
}

export type FooterSocialIconType =
  | 'facebook'
  | 'youtube'
  | 'instagram'
  | 'tiktok'
  | 'linkedin'
  | 'pinterest'
  | 'x'
  | 'whatsapp'
  | 'telegram'
  | 'globe';

export interface FooterSocialLink {
  id: string;
  platform: string;
  url: string;
  icon: FooterSocialIconType;
  enabled: boolean;
  order: number;
}

export interface ThemeConfig {
  themeName: string;
  lastSaved?: string;
  
  // Announcement Bar
  announcementBar: {
    enabled: boolean;
    text: string;
    phoneText: string;
    phone: string;
    whatsappText: string;
    whatsapp: string;
    bgColor: string;
    textColor: string;
  };

  // Header / Branding
  header: {
    storeName: string;
    storeTagline: string;
    logoUrl?: string;
    sticky: boolean;
  };

  // Hero Section
  hero: {
    enabled: boolean;
    autoplay: boolean;
    autoplaySpeed: number; // in seconds
    slides: HeroSlideConfig[];
  };

  // Trust Badges
  trustBadges: {
    enabled: boolean;
    badges: TrustBadgeConfig[];
  };

  // Flash Deals
  flashDeals: {
    enabled: boolean;
    title: string;
    badgeText: string;
    dealHours: number;
  };

  // Categories Grid
  categoriesSection: {
    enabled: boolean;
    title: string;
    subtitle: string;
    items?: Category[];
  };

  // Main Catalog
  catalogSection: {
    title: string;
    subtitle: string;
    columns: 2 | 3 | 4;
  };

  // Promo Banner / Callout
  promoBanner: {
    enabled: boolean;
    badge: string;
    title: string;
    subtitle: string;
    buttonText: string;
    buttonLink: string;
    bgGradient: string;
    image?: string;
  };

  // Reviews & FAQ
  reviewsSection: {
    enabled: boolean;
    title: string;
    subtitle: string;
  };

  // Footer
  footer: {
    aboutText: string;
    helpline: string;
    whatsapp?: string;
    email: string;
    address: string;
    copyrightText: string;
    // Column 1 Brand Logo & Slogan
    brandName?: string;
    brandSuffix?: string;
    logoUrl?: string;
    logoStyle?: 'badge' | 'transparent';
    showLogo?: boolean;
    // Column 1 Social Media Links
    socialLinks?: FooterSocialLink[];
    // Column 2: Popular Categories Title & Items
    categoriesTitle?: string;
    categoriesList?: Array<{ label: string; categoryName: string }>;
    // Column 3: Customer Care Title & Items
    customerCareTitle?: string;
    customerCareItems?: Array<{ label: string; iconType: 'truck' | 'refresh' | 'shield' | 'clock' | 'link' | 'phone' | 'user'; actionType?: 'track' | 'admin' | 'none'; url?: string }>;
    // Column 4: Payment Methods Title & Badges
    paymentTitle?: string;
    paymentMethods?: Array<{ name: string; colorScheme: string }>;
    // Couriers / Delivery Partners
    courierTitle?: string;
    couriersList?: string[];
    // Bottom Legal Links
    legalLinks?: Array<{ label: string; url?: string }>;
  };

  // Global Theme Styles
  styling: {
    primaryColor: string; // e.g. '#e11d48'
    accentColor: string;
    borderRadius: 'rounded-md' | 'rounded-lg' | 'rounded-xl' | 'rounded-2xl' | 'rounded-full';
  };

  // Dynamic CMS Block / Section Builder Order (FilamentPHP / Statamic inspired)
  sectionsOrder?: DynamicSectionItem[];

  // SEO & Social OpenGraph Meta Tags Configuration
  seo?: SEOConfig;
}

export interface SEOConfig {
  metaTitle: string;
  metaDescription: string;
  metaKeywords?: string;
  author?: string;
  canonicalUrl?: string;
  ogTitle: string;
  ogDescription: string;
  ogImage: string;
  ogType: 'website' | 'article' | 'product';
  twitterCard: 'summary' | 'summary_large_image';
  twitterCreator?: string;
  enableStructuredData?: boolean;
  structuredDataType?: 'OnlineStore' | 'Store' | 'Organization';
  customHeadCode?: string;
  lastUpdated?: string;
}

export type DynamicSectionType =
  | 'hero'
  | 'trustBadges'
  | 'flashDeals'
  | 'categoriesSection'
  | 'catalogSection'
  | 'promoBanner'
  | 'reviewsSection'
  | 'featureGrid'
  | 'faqAccordion'
  | 'videoBanner'
  | 'newsletter';

export interface DynamicSectionItem {
  id: string;
  type: DynamicSectionType;
  title: string;
  enabled: boolean;
  customData?: {
    badge?: string;
    subtitle?: string;
    description?: string;
    buttonText?: string;
    buttonLink?: string;
    image?: string;
    videoUrl?: string;
    videoTitle?: string;
    bgGradient?: string;
    bgColor?: string;
    textColor?: string;
    features?: Array<{
      id: string;
      title: string;
      desc: string;
      icon: string;
    }>;
    faqs?: Array<{
      id: string;
      question: string;
      answer: string;
    }>;
    [key: string]: any;
  };
}

export interface AbandonedCartItem {
  productId: string;
  name: string;
  image: string;
  price: number;
  quantity: number;
  color?: string;
  size?: string;
}

export interface AbandonedCart {
  id: string; // e.g. AB-10023
  email: string;
  customerName?: string;
  phone?: string;
  cityDivision?: string;
  items: AbandonedCartItem[];
  subtotal: number;
  createdAt: string;
  lastActiveAt: string;
  recoveryStatus: 'unrecovered' | 'scheduled' | 'email_sent' | 'recovered';
  emailSentAt?: string;
  scheduledSendAt?: string;
  recoveryEmailCount?: number;
  recoveryCouponCode?: string;
  recoveryDiscountPercent?: number;
  draftSubject?: string;
  draftBody?: string;
  source?: 'cart' | 'checkout';
  thresholdFlaggedAt?: string;
}

export interface AbandonedCartSchedulerConfig {
  enabled: boolean;
  thresholdMinutes: number; // default 120 (2 hours)
  defaultDiscountPercent: number;
  defaultCouponPrefix: string;
  autoGenerateDrafts: boolean;
  lastScanAt?: string;
}

// ----------------------------------------------------
// CUSTOM DOMAINS, DNS & SSL CONFIGURATION INTERFACES
// ----------------------------------------------------
export type HostingProviderType =
  | 'google_cloud_run'
  | 'shopify'
  | 'vercel'
  | 'cloudflare'
  | 'custom_server';

export type DnsRecordStatus = 'verified' | 'pending' | 'error';

export type SslCertificateStatus = 'active' | 'pending' | 'provisioning' | 'error' | 'expired';

export interface DomainDnsRecord {
  id: string;
  type: 'A' | 'AAAA' | 'CNAME' | 'TXT';
  host: string;
  fqdn: string;
  expectedValue: string;
  expectedValues?: string[];
  actualValues: string[];
  status: DnsRecordStatus;
  purpose: 'routing' | 'www_alias' | 'ownership_verification';
  message: string;
  checkedAt: string | null;
}

export interface DomainSslInfo {
  status: SslCertificateStatus;
  httpsEnabled: boolean;
  autoRenew: boolean;
  httpToHttpsRedirect: boolean;
  protocol?: string | null;
  issuer?: string | null;
  subjectCn?: string | null;
  sanDomains?: string[];
  validFrom?: string | null;
  expiresAt?: string | null;
  daysUntilExpiry?: number | null;
  authorized?: boolean;
  errorMessage?: string | null;
  lastCheckedAt?: string | null;
  provisioningNote?: string | null;
}

export interface StoreDomainRecord {
  id: string;
  domain: string;
  role: 'primary' | 'secondary' | 'shopify_fallback';
  status: 'verified' | 'pending' | 'error';
  ownershipVerified: boolean;
  verificationToken: string;
  redirectToPrimary: boolean;
  redirectType: 301 | 302;
  dnsRecords: DomainDnsRecord[];
  ssl: DomainSslInfo;
  lastDnsCheckedAt: string | null;
  propagationHint?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface HostingEnvironmentInfo {
  detectedProvider: HostingProviderType;
  detectedProviderLabel: string;
  configuredProvider: HostingProviderType;
  serviceName?: string;
  appUrl?: string;
  customServerIp?: string;
  customCnameTarget?: string;
  autoSslSupported: boolean;
  autoRenewSupported: boolean;
  registrarApiConnected: boolean;
  dnsGuideNote: string;
}

export interface DomainManagementConfig {
  primaryDomainId: string;
  primaryDomain: string;
  enforceHttps: boolean;
  httpToHttpsRedirect: boolean;
  autoRenewSsl: boolean;
  hosting: HostingEnvironmentInfo;
  domains: StoreDomainRecord[];
  updatedAt: string;
  updatedBy: string;
}
