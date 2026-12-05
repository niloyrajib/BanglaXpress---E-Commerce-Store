import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import type { Coupon, DomainManagementConfig, DropshipPlatform, Order, Product, ThemeConfig } from '../src/types.ts';
import type {
  CustomerAccountStatus,
  CustomerActivityLog,
  CustomerAddress,
  CustomerAdminAuditLog,
  CustomerAdminNote,
  CustomerCancellationRecord,
  CustomerPaymentOption,
  CustomerProductReview,
  CustomerReturnRequest
} from '../src/types/customer.ts';
import type {
  AdminRole,
  DropshipAnalyticsOverview,
  DropshipBootstrapPayload,
  ExchangeRateRecord,
  ImportedProductRecord,
  IntegrationLogRecord,
  PricingRuleRecord,
  RolePermissions,
  SupplierConnection,
  SupplierOrderRecord,
  SupplierPriceHistory,
  SupplierProductRecord,
  SupplierRecord,
  SupplierShipmentRecord,
  SupplierSyncLog,
  SupplierInventoryHistory
} from '../src/types/dropship.ts';
import { decryptSecret, encryptSecret, maskSecret } from './crypto.ts';
import { createDefaultDomainConfig, detectRuntimeHosting } from './domainService.ts';
import {
  buildDefaultRobotsTxt,
  createDefaultSeoMarketingState,
  normalizeCanonicalSiteUrl,
  type SeoMarketingState
} from './seoMarketingService.ts';
import { cleanupDemoReviewsAndSync } from './reviewService.ts';
import type {
  PaymentTransactionRecord,
  PaymentWebhookEventRecord,
  ZiniPayConfigRecord
} from './payment/paymentTypes.ts';
import {
  normalizePaymentTransactions,
  normalizePaymentWebhookEvents
} from './payment/paymentSecurity.ts';
import type { CmsDatabaseState, CmsRoleId } from '../src/types/cms.ts';
import {
  createDefaultCmsState,
  ensureCmsMediaFolders,
  migrateExistingCatalogMediaToLibrary,
  runCmsScheduler
} from './cmsService.ts';
import { PRODUCTS, VALID_COUPONS } from '../src/data/mockData.ts';
import { buildDefaultFooterSocialLinks } from '../src/utils/footerSocialLinks.ts';

const MODULE_DIR = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT_CANDIDATES = Array.from(
  new Set([
    process.cwd(),
    MODULE_DIR,
    path.resolve(MODULE_DIR, '..')
  ])
);

const resolveAppRootDir = (): string => {
  for (const candidate of REPO_ROOT_CANDIDATES) {
    if (
      fs.existsSync(path.join(candidate, '.data', 'banglaxpress-dropship-db.json')) ||
      fs.existsSync(path.join(candidate, 'package.json'))
    ) {
      return candidate;
    }
  }
  return process.cwd();
};

const APP_ROOT_DIR = resolveAppRootDir();
const DATA_DIR = path.join(APP_ROOT_DIR, '.data');
const DB_FILE = path.join(DATA_DIR, 'banglaxpress-dropship-db.json');
const CMS_UPLOADS_DIR = path.join(DATA_DIR, 'cms-uploads');

let dbWriteVersion = 1;

export function getDbVersion(): number {
  return dbWriteVersion;
}

const aistudioAssetExists = (assetUrlPath: string): boolean => {
  if (!assetUrlPath.startsWith('/assets/aistudio/')) return false;
  const fileName = assetUrlPath.slice('/assets/aistudio/'.length).split('?')[0];
  if (!fileName || fileName.includes('..') || fileName.includes('/')) return false;
  return (
    fs.existsSync(path.join(APP_ROOT_DIR, 'dist', 'assets', 'aistudio', fileName)) ||
    fs.existsSync(path.join(APP_ROOT_DIR, 'public', 'assets', 'aistudio', fileName))
  );
};

const OPTIMIZED_AISTUDIO_WEBP_MAP: Record<string, string> = {
  '/assets/aistudio/BanglaXpress_H1_d3ff8166.png': '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
  '/assets/aistudio/BanglaXpress_H2_a22bb796.png': '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
  '/assets/aistudio/BanglaXpre_H3_07ff195f.png': '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
  '/assets/aistudio/BanglaXpress_Smart_Gadget_Picks_03628193.png': '/assets/aistudio/BanglaXpress_Smart_Gadget_Picks_03628193.webp',
  '/assets/aistudio/banglaxpress.store__FB_Cover__07edc50e.png': '/assets/aistudio/banglaxpress.store__FB_Cover__07edc50e.webp'
};

export function upgradeStorefrontImageUrl(rawUrl: string): string {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  let next = rawUrl.trim();
  if (!next) return rawUrl;

  if (next.startsWith('cms-media/') || next.startsWith('assets/') || next.startsWith('api/cms-media/')) {
    next = `/${next}`;
  }

  // Upgrade same-domain absolute HTTP/HTTPS links into root-relative paths first
  const sameHostMatch = next.match(/^https?:\/\/(?:www\.)?banglaxpress\.(?:store|com)(\/.*)$/i);
  if (sameHostMatch && sameHostMatch[1]) {
    next = sameHostMatch[1];
  }

  // Route uploaded /cms-media/* files via /api/cms-media/* so cPanel/LiteSpeed SPA rules never intercept images
  if (next.startsWith('/cms-media/')) {
    next = `/api${next}`;
  }

  for (const [pngPath, webpPath] of Object.entries(OPTIMIZED_AISTUDIO_WEBP_MAP)) {
    if (next.endsWith(pngPath)) {
      if (aistudioAssetExists(webpPath)) {
        next = next.slice(0, next.length - pngPath.length) + webpPath;
      }
      return next;
    }
    if (next.endsWith(webpPath)) {
      if (!aistudioAssetExists(webpPath) && aistudioAssetExists(pngPath)) {
        next = next.slice(0, next.length - webpPath.length) + pngPath;
      }
      return next;
    }
  }

  // Generic /assets/aistudio/*.webp fallback to .png if .webp is missing on disk
  if (/^\/assets\/aistudio\/[^?#]+\.webp$/i.test(next) && !aistudioAssetExists(next)) {
    const pngSibling = next.replace(/\.webp$/i, '.png');
    if (aistudioAssetExists(pngSibling)) {
      return pngSibling;
    }
  }
  return next;
}

export function extractDataUriImageToMedia(rawUrl: string, prefix = 'asset'): string {
  if (!rawUrl || typeof rawUrl !== 'string') return rawUrl;
  const trimmed = rawUrl.trim();
  const match = trimmed.match(/^data:image\/(png|jpe?g|webp|gif);base64,([A-Za-z0-9+/=\s]+)$/i);
  if (!match) return upgradeStorefrontImageUrl(rawUrl);

  const rawExt = match[1].toLowerCase();
  const ext = rawExt === 'jpeg' ? 'jpg' : rawExt;
  const b64 = match[2].replace(/\s+/g, '');
  const buf = Buffer.from(b64, 'base64');
  if (!buf.length || buf.length > 10 * 1024 * 1024) return rawUrl;

  const safePrefix = String(prefix || 'asset').replace(/[^a-zA-Z0-9_-]/g, '-').slice(0, 48) || 'asset';
  const hash = crypto.createHash('sha256').update(buf).digest('hex').slice(0, 12);
  const fileName = `${safePrefix}-${hash}.${ext}`;

  try {
    if (!fs.existsSync(CMS_UPLOADS_DIR)) {
      fs.mkdirSync(CMS_UPLOADS_DIR, { recursive: true });
    }
    const destPath = path.resolve(CMS_UPLOADS_DIR, fileName);
    if (!destPath.startsWith(CMS_UPLOADS_DIR + path.sep)) {
      return rawUrl;
    }
    if (!fs.existsSync(destPath)) {
      fs.writeFileSync(destPath, buf);
    }
    return `/api/cms-media/${fileName}`;
  } catch {
    return rawUrl;
  }
}

export interface StoredCredentialRow {
  supplierId: DropshipPlatform;
  encryptedApiKey: string;
  encryptedAppSecret: string;
  encryptedAccessToken: string;
  partnerGatewayUrl: string;
  accountId: string;
  tokenExpiresAt: string | null;
  updatedAt: string;
  updatedBy: string;
}

export interface StoreCollectionRecord {
  id: string;
  title: string;
  slug: string;
  description: string;
  productsCount: number;
  conditions: string;
  conditionField?: string;
  conditionOperator?: string;
  conditionValue?: string;
  productIds: string[];
  excludedProductIds: string[];
  image: string;
  badgeLogoText?: string;
  categoryMatch?: string;
  themeTemplate?: string;
  published: boolean;
  status?: 'active' | 'archived';
  channels: {
    onlineStore: boolean;
    pos: boolean;
    facebookInstagram: boolean;
    shopApp: boolean;
  };
  createdAt: string;
  updatedAt: string;
}

export interface PurchaseOrderDbRecord {
  id: string;
  poNumber: string;
  vendorName: string;
  vendorCountry: string;
  destination: string;
  status: 'Draft' | 'Ordered' | 'In Transit' | 'Received';
  orderDate: string;
  expectedDate: string;
  totalCostBDT: number;
  receivedAt?: string;
  items: {
    productId: string;
    productName: string;
    quantity: number;
    unitCostBDT: number;
  }[];
}

export interface StockTransferDbRecord {
  id: string;
  transferNumber: string;
  origin: string;
  destination: string;
  status: 'Draft' | 'Pending' | 'In Transit' | 'Received';
  carrier: string;
  trackingNumber: string;
  createdDate: string;
  expectedDate: string;
  receivedAt?: string;
  items: {
    productId: string;
    productName: string;
    quantity: number;
  }[];
}

export interface GiftCardDbRecord {
  id: string;
  code: string;
  customerName: string;
  customerPhone: string;
  initialValueBDT: number;
  currentBalanceBDT: number;
  status: 'Active' | 'Partially Used' | 'Depleted' | 'Disabled';
  issuedDate: string;
  expiryDate: string;
  notes?: string;
}

export interface CustomerDbRecord {
  id: string;
  fullName: string;
  mobile: string; // normalized +8801XXXXXXXXX
  mobileLocal: string; // 01XXXXXXXXX
  email: string; // normalized lowercase
  passwordHash: string; // scrypt salt:hash - NEVER expose
  emailVerified: boolean;
  mobileVerified: boolean;
  isVerified: boolean;
  status: CustomerAccountStatus;
  suspendedReason?: string;
  receiveMarketingSms: boolean;
  district: string;
  termsAcceptedAt: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt: string | null;
  loginCount: number;
  failedLoginAttempts?: number;
  lockoutUntil?: string | null;
}

export interface CustomerSessionDbRecord {
  id: string;
  customerId: string;
  tokenHash: string;
  expiresAt: string;
  createdAt: string;
  lastActiveAt: string;
  ipAddress?: string;
  userAgent?: string;
  revokedAt?: string | null;
}

export interface CustomerVerificationDbRecord {
  id: string;
  customerId: string;
  purpose: 'email_verify' | 'password_reset';
  email: string;
  tokenHash: string;
  otpHash: string;
  expiresAt: string;
  usedAt: string | null;
  attempts: number;
  maxAttempts: number;
  lastSentAt: string;
  createdAt: string;
}

export interface CustomerWishlistDbRecord {
  customerId: string;
  productId: string;
  addedAt: string;
}

export interface AdminAccountRecord {
  id: string;
  username: string;
  displayName: string;
  role: AdminRole;
  cmsRole: CmsRoleId;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
  lastLoginAt?: string | null;
}

export interface AdminSessionRecord {
  tokenHash: string;
  adminId: string;
  username: string;
  displayName: string;
  role: AdminRole;
  cmsRole: CmsRoleId;
  createdAt: string;
  expiresAt: string;
  lastActiveAt: string;
}

export interface CustomPaymentGatewayDbRecord {
  id: string;
  name: string;
  type: 'mfs' | 'bank' | 'card' | 'international' | 'custom_api';
  enabled: boolean;
  sandboxMode: boolean;
  accountNumber: string;
  instructions: string;
  endpointUrl: string;
  webhookUrl: string;
  encryptedApiKey: string;
  encryptedApiSecret: string;
  merchantId: string;
  feePercent: number;
  logoColor: string;
  supportedCurrencies: string[];
  updatedAt: string;
}

export interface StoreSettingsDbRecord {
  storeName: string;
  storeLegalName: string;
  storeEmail: string;
  storePhone: string;
  whatsappNumber: string;
  storeAddress: string;
  storeDomain: string;
  timezone: string;
  currency: string;
  orderPrefix: string;
  planName: string;
  planPrice: string;
  autoFulfill: boolean;
  lowStockThreshold: number;
  taxIncludedInPrice: boolean;
  taxVatRate: number;
  taxBinNumber: string;
  deliveryInsideDhaka: number;
  deliveryDhakaSuburbs?: number;
  deliveryOutsideDhaka: number;
  freeShippingThreshold: number;
  estimatedDeliveryDhaka: string;
  estimatedDeliveryNationwide: string;
  codEnabled: boolean;
  codMaxLimit: number;
  checkoutRequiresEmail: boolean;
  checkoutRequiresAddress: boolean;
  abandonedRecoveryHours: number;
  bkashEnabled: boolean;
  bkashMerchantNo: string;
  bkashAppKeyEncrypted: string;
  bkashSandbox: boolean;
  nagadEnabled: boolean;
  nagadMerchantNo: string;
  nagadMerchantId: string;
  nagadSandbox: boolean;
  sslEnabled: boolean;
  sslStoreId: string;
  sslSandbox: boolean;
  customGateways: CustomPaymentGatewayDbRecord[];
  ziniPay?: ZiniPayConfigRecord;
  smsProvider: string;
  smsSenderId: string;
  smsApiTokenEncrypted: string;
  storefrontTokenEncrypted: string;
  adminApiKeyEncrypted: string;
  webhookSecretEncrypted: string;
  emailNotifyNewOrder: boolean;
  smsNotifyOrderConfirm: boolean;
  smsNotifyShipped: boolean;
  senderName: string;
  senderEmail: string;
  locations: Array<{ id: string; name: string; address: string; type: string; active: boolean }>;
  refundPolicy: string;
  privacyPolicy: string;
  termsPolicy: string;
  shippingPolicy: string;
  updatedAt: string;
}

export interface VendorPaymentRuleDbRecord {
  vendorName: string;
  bkashEnabled: boolean;
  nagadEnabled: boolean;
  codEnabled: boolean;
  customBkashNumber?: string;
  customNagadNumber?: string;
  paymentNote?: string;
  updatedAt: string;
}

export interface VendorPaymentConfigDbRecord {
  rules: VendorPaymentRuleDbRecord[];
  customVendors: string[];
  updatedAt: string;
}

export interface StoreMarketDbRecord {
  id: string;
  name: string;
  flag: string;
  currency: string;
  rate: string;
  languages: string[];
  shippingZone: string;
  status: 'active' | 'inactive';
  primary: boolean;
  domain?: string;
  taxRate?: number;
  updatedAt: string;
}

export interface InstalledAppFieldDbRecord {
  key: string;
  label: string;
  type: 'text' | 'password' | 'select' | 'toggle';
  value: string;
  encryptedValue?: string;
  options?: string[];
  placeholder?: string;
}

export interface InstalledAppDbRecord {
  id: string;
  name: string;
  category: string;
  description: string;
  developer: string;
  connected: boolean;
  installedAt?: string;
  lastTestedAt?: string;
  endpointUrl?: string;
  fields: InstalledAppFieldDbRecord[];
}

export interface BillingPaymentMethodDbRecord {
  id: string;
  brand: string;
  last4: string;
  expMonth: string;
  expYear: string;
  cardholderName?: string;
  isPrimary: boolean;
  addedAt: string;
}

export interface BillingBillDbRecord {
  id: string;
  billNumber: string;
  date: string;
  description: string;
  amountUSD: number;
  amountBDT: number;
  status: 'paid' | 'pending' | 'scheduled';
  paidAt?: string;
}

export interface BillingConfigDbRecord {
  planName: string;
  billingCycle: string;
  billingCurrency: string;
  billingAddress: {
    company: string;
    street: string;
    city: string;
    postalCode: string;
    country: string;
    binNumber?: string;
  };
  paymentMethods: BillingPaymentMethodDbRecord[];
  bills: BillingBillDbRecord[];
  updatedAt: string;
}

export interface CourierProviderDbRecord {
  id: 'steadfast' | 'pathao' | 'redx' | 'carrybee';
  name: string;
  enabled: boolean;
  isSandbox: boolean;
  webhookSecretEncrypted: string;
  fields: Record<string, string>;
  encryptedFields: Record<string, string>;
  lastTestedAt?: string;
  lastTestStatus?: 'ok' | 'error' | null;
  lastTestMessage?: string;
  updatedAt: string;
}

export interface CourierDocumentsDbRecord {
  shippingLabel: {
    storeName: string;
    storePhone: string;
    storeAddress: string;
    logoDataUrl: string;
    showBarcode: boolean;
    showCodAmount: boolean;
    showWeight: boolean;
    footerNote: string;
  };
  invoice: {
    storeName: string;
    tagline: string;
    phone: string;
    email: string;
    address: string;
    binNumber: string;
    logoDataUrl: string;
    watermarkText: string;
    termsAndConditions: string;
  };
  updatedAt: string;
}

export interface DropshipDatabaseState {
  suppliers: SupplierRecord[];
  supplier_connections: SupplierConnection[];
  supplier_credentials: StoredCredentialRow[];
  supplier_products: SupplierProductRecord[];
  imported_products: ImportedProductRecord[];
  supplier_price_history: SupplierPriceHistory[];
  supplier_inventory_history: SupplierInventoryHistory[];
  supplier_sync_logs: SupplierSyncLog[];
  supplier_orders: SupplierOrderRecord[];
  supplier_shipments: SupplierShipmentRecord[];
  exchange_rates: ExchangeRateRecord[];
  pricing_rules: PricingRuleRecord[];
  integration_logs: IntegrationLogRecord[];
  collections: StoreCollectionRecord[];
  purchase_orders: PurchaseOrderDbRecord[];
  stock_transfers: StockTransferDbRecord[];
  gift_cards: GiftCardDbRecord[];
  product_stock_ledger: Record<string, number>;
  processed_order_stock_ids: string[];
  restored_order_stock_ids: string[];
  custom_products?: Product[];
  custom_coupons?: Coupon[];
  domain_config: DomainManagementConfig;
  seo_marketing: SeoMarketingState;
  cms: CmsDatabaseState;
  footer_config?: Partial<ThemeConfig['footer']>;
  theme_config?: Partial<ThemeConfig>;
  store_settings?: StoreSettingsDbRecord;
  vendor_payment_configs?: VendorPaymentConfigDbRecord;
  store_markets?: StoreMarketDbRecord[];
  installed_apps?: InstalledAppDbRecord[];
  billing_config?: BillingConfigDbRecord;
  courier_configs?: CourierProviderDbRecord[];
  courier_documents?: CourierDocumentsDbRecord;
  admin_accounts?: AdminAccountRecord[];
  admin_sessions?: AdminSessionRecord[];
  customers: CustomerDbRecord[];
  customer_addresses: CustomerAddress[];
  customer_payment_options: CustomerPaymentOption[];
  customer_sessions: CustomerSessionDbRecord[];
  customer_verifications: CustomerVerificationDbRecord[];
  customer_wishlists: CustomerWishlistDbRecord[];
  customer_reviews: CustomerProductReview[];
  customer_returns: CustomerReturnRequest[];
  customer_cancellations: CustomerCancellationRecord[];
  customer_activity_logs: CustomerActivityLog[];
  customer_admin_notes: CustomerAdminNote[];
  customer_audit_logs: CustomerAdminAuditLog[];
  store_orders: Order[];
  payment_transactions: PaymentTransactionRecord[];
  payment_webhook_events: PaymentWebhookEventRecord[];
}

export function generateCollectionSlug(title: string, existingSlugs: string[] = []): string {
  const base = String(title || '')
    .toLowerCase()
    .trim()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '') || `collection-${Date.now()}`;

  if (!existingSlugs.includes(base)) return base;
  let counter = 2;
  while (existingSlugs.includes(`${base}-${counter}`)) {
    counter++;
  }
  return `${base}-${counter}`;
}

export const DEFAULT_STORE_COLLECTIONS: StoreCollectionRecord[] = [
  {
    id: 'col-1',
    title: 'Gadgets & Electric Accessories',
    slug: 'gadgets-electric-accessories',
    description: 'Curated smart gadgets and electric accessories for modern living.',
    productsCount: 22,
    conditions: 'Product category is equal to Gadgets',
    conditionField: 'Product category',
    conditionOperator: 'is equal to',
    conditionValue: 'Gadgets',
    productIds: [],
    excludedProductIds: [],
    image: '/assets/aistudio/BanglaXpress_Smart_Gadget_Picks_03628193.webp',
    badgeLogoText: 'BANGLA XPRESS GADGETS',
    themeTemplate: 'Default collection',
    published: true,
    channels: { onlineStore: true, pos: true, facebookInstagram: true, shopApp: true },
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z'
  },
  {
    id: 'col-2',
    title: 'Computer & IT Accessories',
    slug: 'computer-it-accessories',
    description: 'Keyboards, mice, stands, and hubs for home and office setups.',
    productsCount: 2,
    conditions: 'Product category is equal to Computer',
    conditionField: 'Product category',
    conditionOperator: 'is equal to',
    conditionValue: 'Computer',
    productIds: [],
    excludedProductIds: [],
    image: 'https://images.unsplash.com/photo-1527864550417-7fd91fc51a46?w=600&auto=format&fit=crop&q=80',
    badgeLogoText: 'BANGLA XPRESS COMPUTER',
    themeTemplate: 'Default collection',
    published: true,
    channels: { onlineStore: true, pos: true, facebookInstagram: true, shopApp: true },
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z'
  },
  {
    id: 'col-3',
    title: 'Electronics',
    slug: 'electronics',
    description: 'Top-rated consumer electronics and smart home gear.',
    productsCount: 4,
    conditions: 'Product category is equal to Electronics',
    conditionField: 'Product category',
    conditionOperator: 'is equal to',
    conditionValue: 'Electronics',
    productIds: [],
    excludedProductIds: [],
    image: 'https://images.unsplash.com/photo-1550009158-9ebf69173e03?w=600&auto=format&fit=crop&q=80',
    badgeLogoText: 'BANGLA XPRESS ELECTRONICS',
    themeTemplate: 'Default collection',
    published: true,
    channels: { onlineStore: true, pos: true, facebookInstagram: true, shopApp: true },
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z'
  },
  {
    id: 'col-4',
    title: 'Best Sellers',
    slug: 'best-sellers',
    description: 'Most popular items loved by BanglaXpress shoppers nationwide.',
    productsCount: 3,
    conditions: 'Total sold count > 100',
    productIds: [],
    excludedProductIds: [],
    image: 'https://images.unsplash.com/photo-1523275335684-37898b6baf30?w=600&auto=format&fit=crop&q=80',
    badgeLogoText: 'BEST SELLER COLLECTION',
    themeTemplate: 'Default collection',
    published: true,
    channels: { onlineStore: true, pos: true, facebookInstagram: true, shopApp: true },
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z'
  },
  {
    id: 'col-5',
    title: 'Health & Fitness',
    slug: 'health-fitness',
    description: 'Personal care, grooming, and fitness essentials.',
    productsCount: 3,
    conditions: 'Product category is equal to Health',
    conditionField: 'Product category',
    conditionOperator: 'is equal to',
    conditionValue: 'Health',
    productIds: [],
    excludedProductIds: [],
    image: 'https://images.unsplash.com/photo-1571019614242-c5c5dee9f50b?w=600&auto=format&fit=crop&q=80',
    badgeLogoText: 'BANGLA XPRESS HEALTH',
    themeTemplate: 'Default collection',
    published: true,
    channels: { onlineStore: true, pos: true, facebookInstagram: true, shopApp: true },
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z'
  },
  {
    id: 'col-6',
    title: 'Kitchen Accessories',
    slug: 'kitchen-accessories',
    description: 'Time-saving kitchen appliances and culinary tools.',
    productsCount: 4,
    conditions: 'Product category is equal to Kitchen',
    conditionField: 'Product category',
    conditionOperator: 'is equal to',
    conditionValue: 'Kitchen',
    productIds: [],
    excludedProductIds: [],
    image: 'https://images.unsplash.com/photo-1556910103-1c02745aae4d?w=600&auto=format&fit=crop&q=80',
    badgeLogoText: 'BANGLA XPRESS KITCHEN',
    themeTemplate: 'Default collection',
    published: true,
    channels: { onlineStore: true, pos: true, facebookInstagram: true, shopApp: true },
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z'
  },
  {
    id: 'col-7',
    title: "Men's Caps",
    slug: 'mens-caps',
    description: 'Premium snapbacks, baseball caps, and fashion headwear.',
    productsCount: 5,
    conditions: 'Product tag is equal to cap',
    conditionField: 'Product tag',
    conditionOperator: 'is equal to',
    conditionValue: 'cap',
    productIds: [],
    excludedProductIds: [],
    image: 'https://images.unsplash.com/photo-1588850561407-ed78c282e89b?w=600&auto=format&fit=crop&q=80',
    badgeLogoText: "MEN'S CAPS",
    themeTemplate: 'Default collection',
    published: true,
    channels: { onlineStore: true, pos: true, facebookInstagram: true, shopApp: true },
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z'
  },
  {
    id: 'col-8',
    title: 'Home page',
    slug: 'home-page',
    description: 'Featured storefront collection displayed on the home page.',
    productsCount: 8,
    conditions: 'Manually managed collection',
    productIds: [],
    excludedProductIds: [],
    image: 'https://images.unsplash.com/photo-1505740420928-5e560c06d30e?w=600&auto=format&fit=crop&q=80',
    badgeLogoText: 'HOME SHOWCASE',
    themeTemplate: 'Default collection',
    published: true,
    channels: { onlineStore: true, pos: true, facebookInstagram: true, shopApp: true },
    createdAt: '2026-01-10T00:00:00.000Z',
    updatedAt: '2026-01-10T00:00:00.000Z'
  }
];

export const DEFAULT_PURCHASE_ORDERS: PurchaseOrderDbRecord[] = [
  {
    id: 'po-1',
    poNumber: 'PO-2041',
    vendorName: 'Shenzhen Tech Imports Ltd.',
    vendorCountry: 'China (Shenzhen)',
    destination: 'Dhaka Central Warehouse (Mirpur Hub)',
    status: 'In Transit',
    orderDate: '2026-09-02',
    expectedDate: '2026-09-18',
    totalCostBDT: 95500,
    items: [
      {
        productId: 'watch-t900',
        productName: 'T900 Ultra Smartwatch 2.09" Display',
        quantity: 50,
        unitCostBDT: 950
      },
      {
        productId: 'earbuds-m10',
        productName: 'M10 TWS Wireless Earbuds with Powerbank Case',
        quantity: 100,
        unitCostBDT: 480
      }
    ]
  },
  {
    id: 'po-2',
    poNumber: 'PO-2040',
    vendorName: 'Anker Bangladesh Wholesale Distributor',
    vendorCountry: 'Bangladesh (Dhaka)',
    destination: 'Dhaka Central Warehouse (Mirpur Hub)',
    status: 'Received',
    orderDate: '2026-08-20',
    expectedDate: '2026-08-28',
    totalCostBDT: 50000,
    items: [
      {
        productId: 'acc-powerbank',
        productName: 'Magnetic 10,000mAh Wireless Power Bank',
        quantity: 40,
        unitCostBDT: 1250
      }
    ]
  },
  {
    id: 'po-3',
    poNumber: 'PO-2039',
    vendorName: 'Guangzhou Vintage Grooming Co.',
    vendorCountry: 'China (Guangzhou)',
    destination: 'Chattogram Port Depot (Agrabad)',
    status: 'Draft',
    orderDate: '2026-09-10',
    expectedDate: '2026-09-25',
    totalCostBDT: 39000,
    items: [
      {
        productId: 'trimmer-vgr',
        productName: 'Vintage T9 Professional Hair & Beard Trimmer',
        quantity: 60,
        unitCostBDT: 650
      }
    ]
  }
];

export const DEFAULT_STOCK_TRANSFERS: StockTransferDbRecord[] = [
  {
    id: 'tr-1',
    transferNumber: 'TR-501',
    origin: 'Chattogram Port Depot (Agrabad)',
    destination: 'Dhaka Central Warehouse (Mirpur Hub)',
    status: 'In Transit',
    carrier: 'Steadfast Courier Logistics',
    trackingNumber: 'SF-BD-891024',
    createdDate: '2026-09-11',
    expectedDate: '2026-09-14',
    items: [
      {
        productId: 'watch-t900',
        productName: 'T900 Ultra Smartwatch 2.09" Display',
        quantity: 35
      },
      {
        productId: 'earbuds-m10',
        productName: 'M10 TWS Wireless Earbuds with Powerbank Case',
        quantity: 50
      }
    ]
  },
  {
    id: 'tr-2',
    transferNumber: 'TR-500',
    origin: 'Dhaka Central Warehouse (Mirpur Hub)',
    destination: 'Sylhet Regional Fulfillment Center',
    status: 'Received',
    carrier: 'Pathao Parcel Express',
    trackingNumber: 'PTH-772910',
    createdDate: '2026-09-04',
    expectedDate: '2026-09-06',
    items: [
      {
        productId: 'acc-powerbank',
        productName: 'Magnetic 10,000mAh Wireless Power Bank',
        quantity: 20
      }
    ]
  },
  {
    id: 'tr-3',
    transferNumber: 'TR-499',
    origin: 'Chattogram Port Depot (Agrabad)',
    destination: 'Dhaka Central Warehouse (Mirpur Hub)',
    status: 'Pending',
    carrier: 'RedX Cargo Delivery',
    trackingNumber: 'RDX-994103',
    createdDate: '2026-09-12',
    expectedDate: '2026-09-16',
    items: [
      {
        productId: 'trimmer-vgr',
        productName: 'Vintage T9 Professional Hair & Beard Trimmer',
        quantity: 40
      }
    ]
  }
];

export const DEFAULT_GIFT_CARDS: GiftCardDbRecord[] = [
  {
    id: 'gc-1',
    code: 'BX-GIFT-8821-XP90',
    customerName: 'Tanvir Hossain',
    customerPhone: '01712-445566',
    initialValueBDT: 2500,
    currentBalanceBDT: 2500,
    status: 'Active',
    issuedDate: '2026-09-08',
    expiryDate: 'Never expires',
    notes: 'Eid Festive Gift Voucher'
  },
  {
    id: 'gc-2',
    code: 'BX-GIFT-4109-LM32',
    customerName: 'Farhana Akter',
    customerPhone: '01819-223344',
    initialValueBDT: 1500,
    currentBalanceBDT: 650,
    status: 'Partially Used',
    issuedDate: '2026-08-25',
    expiryDate: '2026-12-31',
    notes: 'Loyalty Reward Customer voucher'
  },
  {
    id: 'gc-3',
    code: 'BX-GIFT-1190-KL77',
    customerName: 'Shakil Ahmed',
    customerPhone: '01911-889900',
    initialValueBDT: 1000,
    currentBalanceBDT: 0,
    status: 'Depleted',
    issuedDate: '2026-08-15',
    expiryDate: '2026-11-15',
    notes: 'Fully redeemed on T900 Smartwatch order'
  },
  {
    id: 'gc-4',
    code: 'BX-GIFT-7732-PQ14',
    customerName: 'Nusrat Jahan',
    customerPhone: '01623-112233',
    initialValueBDT: 5000,
    currentBalanceBDT: 5000,
    status: 'Active',
    issuedDate: '2026-09-12',
    expiryDate: 'Never expires',
    notes: 'Corporate giveaway gift card'
  }
];

export const ROLE_PERMISSIONS_LIST: RolePermissions[] = [
  {
    role: 'super_admin',
    label: 'Super Admin',
    description: 'Full Integration Management, Credentials Vault & System Controls',
    canManageConnections: true,
    canImportAndEditProducts: true,
    canPublishProducts: true,
    canSyncInventory: true,
    canManageOrders: true,
    canManagePricingAndFinance: true,
    canViewCredentialsMeta: true
  },
  {
    role: 'product_manager',
    label: 'Product Manager',
    description: 'Product Search, Import, Editing, AI Content & Store Publishing',
    canManageConnections: false,
    canImportAndEditProducts: true,
    canPublishProducts: true,
    canSyncInventory: false,
    canManageOrders: false,
    canManagePricingAndFinance: false,
    canViewCredentialsMeta: false
  },
  {
    role: 'inventory_manager',
    label: 'Inventory Manager',
    description: 'Price & Stock Synchronization Schedules and Availability Rules',
    canManageConnections: false,
    canImportAndEditProducts: false,
    canPublishProducts: false,
    canSyncInventory: true,
    canManageOrders: false,
    canManagePricingAndFinance: false,
    canViewCredentialsMeta: false
  },
  {
    role: 'order_manager',
    label: 'Order Manager',
    description: 'Supplier Order Approval, PO Placement & Shipment Tracking',
    canManageConnections: false,
    canImportAndEditProducts: false,
    canPublishProducts: false,
    canSyncInventory: false,
    canManageOrders: true,
    canManagePricingAndFinance: false,
    canViewCredentialsMeta: false
  },
  {
    role: 'finance_manager',
    label: 'Finance Manager',
    description: 'Exchange Rates, Pricing Rules, Cost & Profit Analysis',
    canManageConnections: false,
    canImportAndEditProducts: false,
    canPublishProducts: false,
    canSyncInventory: false,
    canManageOrders: false,
    canManagePricingAndFinance: true,
    canViewCredentialsMeta: false
  }
];

export const OFFICIAL_SUPPLIERS: SupplierRecord[] = [
  {
    id: 'cjdropshipping',
    code: 'CJ',
    name: 'CJ Dropshipping',
    domain: 'cjdropshipping.com',
    region: 'China / Global Warehouses',
    defaultCurrency: 'USD',
    logoText: 'CJ',
    accentColor: '#0284C7',
    apiAvailability: 'official_open_api',
    developerPortalUrl: 'https://developers.cjdropshipping.com',
    accountRequirements:
      'Free CJ Dropshipping merchant account + Open API 2.0 API Key (generated in CJ Profile -> API). Supports real-time product search, SKU details, stock sync, freight calculation, order creation, and tracking.',
    requiredCredentialFields: [
      {
        key: 'apiKey',
        label: 'CJ Open API Key',
        placeholder: 'CJxxxxxxx@api@xxxxxxxxxxxxxxxxxxxx',
        secret: true,
        required: true,
        helperText: 'Found under CJ Dashboard -> Profile -> API -> Generate API Key'
      },
      {
        key: 'appSecret',
        label: 'CJ App Secret (Optional)',
        placeholder: 'Optional secondary API secret',
        secret: true,
        required: false
      },
      {
        key: 'accessToken',
        label: 'CJ Access Token (Auto-Managed / Optional)',
        placeholder: 'Auto-exchanged via /authentication/getAccessToken',
        secret: true,
        required: false
      },
      {
        key: 'accountId',
        label: 'CJ Account Email / ID (Optional)',
        placeholder: 'merchant@banglaxpress.store',
        secret: false,
        required: false
      },
      {
        key: 'partnerGatewayUrl',
        label: 'Authorized Gateway / Proxy URL (Optional)',
        placeholder: 'https://developers.cjdropshipping.com/api2.0/v1',
        secret: false,
        required: false
      }
    ],
    rateLimitNote: 'Standard tier: 1 QPS on token/catalog endpoints; up to 50,000 requests/day depending on merchant level.',
    capabilities: {
      urlImport: true,
      idImport: true,
      keywordSearch: true,
      bulkFeed: true,
      livePriceSync: true,
      liveStockSync: true,
      variantSync: true,
      autoOrderSubmit: true,
      autoTrackingSync: true,
      supportedSyncIntervals: ['manual', '15m', '30m', '1h', '6h', '12h', '24h']
    }
  },
  {
    id: 'aliexpress',
    code: 'AE',
    name: 'AliExpress',
    domain: 'aliexpress.com',
    region: 'China / Global Choice',
    defaultCurrency: 'USD',
    logoText: 'AE',
    accentColor: '#E31B23',
    apiAvailability: 'official_open_api',
    developerPortalUrl: 'https://openservice.aliexpress.com',
    accountRequirements:
      'AliExpress Open Platform Official Dropshipping API (App Key + App Secret + OAuth Access Token). Supports real-time product search, SKU details, stock sync, order creation, and Cainiao tracking.',
    requiredCredentialFields: [
      {
        key: 'apiKey',
        label: 'AliExpress App Key',
        placeholder: '559402',
        secret: true,
        required: true
      },
      {
        key: 'appSecret',
        label: 'AliExpress App Secret',
        placeholder: 'Enter AliExpress App Secret',
        secret: true,
        required: true
      },
      {
        key: 'accessToken',
        label: 'OAuth Access Token',
        placeholder: 'Enter OAuth session token',
        secret: true,
        required: false
      },
      {
        key: 'accountId',
        label: 'AliExpress Account ID / Nick (Optional)',
        placeholder: 'bd100429657 / merchant@banglaxpress.store',
        secret: false,
        required: false
      },
      {
        key: 'partnerGatewayUrl',
        label: 'Authorized Partner Gateway URL (Optional)',
        placeholder: 'https://your-approved-aliexpress-proxy.example.com',
        secret: false,
        required: false,
        helperText: 'Optional licensed API middleware endpoint if using a third-party provider.'
      }
    ],
    rateLimitNote: 'Strict IOP/TOP call quota per App Key (typically 5,000–50,000 calls/day). Minimum sync interval 1h.',
    capabilities: {
      urlImport: true,
      idImport: true,
      keywordSearch: true,
      bulkFeed: true,
      livePriceSync: true,
      liveStockSync: true,
      variantSync: true,
      autoOrderSubmit: true,
      autoTrackingSync: true,
      supportedSyncIntervals: ['manual', '1h', '6h', '12h', '24h']
    }
  },
  {
    id: 'alibaba',
    code: 'ALI',
    name: 'Alibaba.com',
    domain: 'alibaba.com',
    region: 'China Global B2B Wholesale',
    defaultCurrency: 'USD',
    logoText: 'B2B',
    accentColor: '#EA580C',
    apiAvailability: 'official_open_api',
    developerPortalUrl: 'https://open.alibaba.com',
    accountRequirements:
      'Alibaba Open Platform (B2B Dropshipping / Buyer API) with App Key, App Secret, and OAuth token for wholesale sourcing, SKU sync, and Trade Assurance fulfillment.',
    requiredCredentialFields: [
      {
        key: 'apiKey',
        label: 'Alibaba Open Platform App Key',
        placeholder: 'Enter Alibaba App Key',
        secret: true,
        required: true
      },
      {
        key: 'appSecret',
        label: 'Alibaba App Secret',
        placeholder: 'Enter Alibaba App Secret',
        secret: true,
        required: false
      },
      {
        key: 'accessToken',
        label: 'Alibaba OAuth Token (Optional)',
        placeholder: 'Enter OAuth token',
        secret: true,
        required: false
      },
      {
        key: 'accountId',
        label: 'Alibaba Buyer Account / ID (Optional)',
        placeholder: 'buyer@banglaxpress.store',
        secret: false,
        required: false
      },
      {
        key: 'partnerGatewayUrl',
        label: 'Authorized Partner Gateway URL (Optional)',
        placeholder: 'https://your-alibaba-partner-gateway.example.com',
        secret: false,
        required: false
      }
    ],
    rateLimitNote: 'B2B quotas apply per approved app; supports wholesale MOQ & Trade Assurance PO dispatch.',
    capabilities: {
      urlImport: true,
      idImport: true,
      keywordSearch: true,
      bulkFeed: true,
      livePriceSync: true,
      liveStockSync: true,
      variantSync: true,
      autoOrderSubmit: true,
      autoTrackingSync: true,
      supportedSyncIntervals: ['manual', '6h', '12h', '24h']
    }
  },
  {
    id: '1688',
    code: '1688',
    name: '1688.com',
    domain: '1688.com',
    region: 'Mainland China Wholesale (USD)',
    defaultCurrency: 'USD',
    logoText: '1688',
    accentColor: '#F97316',
    apiAvailability: 'official_open_api',
    developerPortalUrl: 'https://open.1688.com',
    accountRequirements:
      '1688 Open Platform & Cross-Border Procurement API (USD factory-direct wholesale pricing, automatic USD 1 = BDT 125 conversion, and Guangzhou/Yiwu air freight consolidation).',
    requiredCredentialFields: [
      {
        key: 'apiKey',
        label: '1688 App Key / Partner API Key',
        placeholder: 'Enter 1688 App Key or Partner Key',
        secret: true,
        required: true
      },
      {
        key: 'appSecret',
        label: '1688 App Secret',
        placeholder: 'Enter App Secret',
        secret: true,
        required: false
      },
      {
        key: 'accessToken',
        label: 'Session / OAuth Token (Optional)',
        placeholder: 'Optional session token',
        secret: true,
        required: false
      },
      {
        key: 'accountId',
        label: '1688 Account / Agent ID (Optional)',
        placeholder: 'bx-1688-procurement',
        secret: false,
        required: false
      },
      {
        key: 'partnerGatewayUrl',
        label: 'Authorized Partner / Sourcing Agent API URL (Optional)',
        placeholder: 'https://api.authorized-1688-partner.example.com',
        secret: false,
        required: false,
        helperText: 'Optional custom gateway endpoint if routing via a third-party 1688 proxy.'
      }
    ],
    rateLimitNote: 'Enforced per licensed partner plan; recommended minimum sync interval 6h.',
    capabilities: {
      urlImport: true,
      idImport: true,
      keywordSearch: true,
      bulkFeed: true,
      livePriceSync: true,
      liveStockSync: true,
      variantSync: true,
      autoOrderSubmit: true,
      autoTrackingSync: true,
      supportedSyncIntervals: ['manual', '6h', '12h', '24h']
    }
  },
  {
    id: 'taobao',
    code: 'TB',
    name: 'Taobao.com',
    domain: 'taobao.com',
    region: 'Mainland China Consumer Retail (USD)',
    defaultCurrency: 'USD',
    logoText: 'TB',
    accentColor: '#DC2626',
    apiAvailability: 'official_open_api',
    developerPortalUrl: 'https://open.taobao.com',
    accountRequirements:
      'Taobao Open Platform (TOP) & Cross-Border Sourcing API (USD retail catalog search, item URL import, automatic USD 1 = BDT 125 landed cost calculation, and Shenzhen consolidation).',
    requiredCredentialFields: [
      {
        key: 'apiKey',
        label: 'Taobao Open Platform / Gateway API Key',
        placeholder: 'Enter Taobao ISV or Authorized Provider Key',
        secret: true,
        required: true
      },
      {
        key: 'appSecret',
        label: 'Taobao App Secret (Optional)',
        placeholder: 'Enter App Secret',
        secret: true,
        required: false
      },
      {
        key: 'accessToken',
        label: 'Taobao Session Token (Optional)',
        placeholder: 'Optional session token',
        secret: true,
        required: false
      },
      {
        key: 'accountId',
        label: 'Taobao Account / Agent ID (Optional)',
        placeholder: 'bx-taobao-sourcing',
        secret: false,
        required: false
      },
      {
        key: 'partnerGatewayUrl',
        label: 'Authorized Gateway Endpoint URL (Optional)',
        placeholder: 'https://api.authorized-taobao-gateway.example.com',
        secret: false,
        required: false
      }
    ],
    rateLimitNote: 'Supports TOP catalog lookup, CNY price/stock sync, and forwarding warehouse PO dispatch.',
    capabilities: {
      urlImport: true,
      idImport: true,
      keywordSearch: true,
      bulkFeed: true,
      livePriceSync: true,
      liveStockSync: true,
      variantSync: true,
      autoOrderSubmit: true,
      autoTrackingSync: true,
      supportedSyncIntervals: ['manual', '6h', '12h', '24h']
    }
  },
  {
    id: 'tmall',
    code: 'TM',
    name: 'Tmall.com',
    domain: 'tmall.com',
    region: 'China Branded Retail Mall (USD)',
    defaultCurrency: 'USD',
    logoText: 'TM',
    accentColor: '#991B1B',
    apiAvailability: 'official_open_api',
    developerPortalUrl: 'https://open.taobao.com',
    accountRequirements:
      'Tmall Brand Flagship Open Platform (TOP) API for authentic branded electronics & lifestyle products in USD with automatic USD 1 = BDT 125 landed-cost calculation.',
    requiredCredentialFields: [
      {
        key: 'apiKey',
        label: 'Tmall Open Platform / Gateway API Key',
        placeholder: 'Enter Tmall ISV or Authorized Provider Key',
        secret: true,
        required: true
      },
      {
        key: 'appSecret',
        label: 'Tmall App Secret (Optional)',
        placeholder: 'Enter App Secret',
        secret: true,
        required: false
      },
      {
        key: 'accessToken',
        label: 'Tmall Session Token (Optional)',
        placeholder: 'Optional session token',
        secret: true,
        required: false
      },
      {
        key: 'accountId',
        label: 'Tmall Account / Agent ID (Optional)',
        placeholder: 'bx-tmall-flagship',
        secret: false,
        required: false
      },
      {
        key: 'partnerGatewayUrl',
        label: 'Authorized Gateway Endpoint URL (Optional)',
        placeholder: 'https://api.authorized-tmall-gateway.example.com',
        secret: false,
        required: false
      }
    ],
    rateLimitNote: 'Shares TOP quota tiers with Taobao; orders placed via approved sourcing/forwarding workflow.',
    capabilities: {
      urlImport: true,
      idImport: true,
      keywordSearch: true,
      bulkFeed: true,
      livePriceSync: true,
      liveStockSync: true,
      variantSync: true,
      autoOrderSubmit: true,
      autoTrackingSync: true,
      supportedSyncIntervals: ['manual', '6h', '12h', '24h']
    }
  }
];

function createDefaultStoreSettings(now: string): StoreSettingsDbRecord {
  return {
    storeName: 'BanglaXpress',
    storeLegalName: 'BanglaXpress Commerce Ltd.',
    storeEmail: 'support@banglaxpress.store',
    storePhone: '+8801938812599',
    whatsappNumber: '+8801938812599',
    storeAddress: 'Banasree Project, East Rampura, Dhaka-1219, Bangladesh',
    storeDomain: 'banglaxpress.store',
    timezone: 'Asia/Dhaka (GMT+6)',
    currency: 'BDT (৳)',
    orderPrefix: 'BX-',
    planName: 'BanglaXpress Enterprise Plan',
    planPrice: '$29/month (৳3,500 BDT)',
    autoFulfill: false,
    lowStockThreshold: 10,
    taxIncludedInPrice: true,
    taxVatRate: 5,
    taxBinNumber: '',
    deliveryInsideDhaka: 60,
    deliveryDhakaSuburbs: 100,
    deliveryOutsideDhaka: 120,
    freeShippingThreshold: 3000,
    estimatedDeliveryDhaka: '24 - 48 Hours',
    estimatedDeliveryNationwide: '48 - 72 Hours',
    codEnabled: true,
    codMaxLimit: 50000,
    checkoutRequiresEmail: false,
    checkoutRequiresAddress: true,
    abandonedRecoveryHours: 4,
    bkashEnabled: true,
    bkashMerchantNo: '01700-123456',
    bkashAppKeyEncrypted: '',
    bkashSandbox: false,
    nagadEnabled: true,
    nagadMerchantNo: '01800-654321',
    nagadMerchantId: '',
    nagadSandbox: false,
    sslEnabled: false,
    sslStoreId: '',
    sslSandbox: false,
    customGateways: [],
    ziniPay: {
      enabled: false,
      environment: 'live',
      apiBaseUrl: 'https://api.zinipay.com',
      encryptedApiKey: '',
      webhookUrl: 'https://banglaxpress.store/api/payments/webhooks/zinipay',
      redirectUrl: 'https://banglaxpress.store/api/payments/zinipay/return',
      cancelUrl: 'https://banglaxpress.store/api/payments/zinipay/cancel',
      reconcileMinIntervalMs: 60000,
      updatedAt: now
    },
    smsProvider: 'SSLWireless SMS',
    smsSenderId: 'BanglaXpress',
    smsApiTokenEncrypted: '',
    storefrontTokenEncrypted: '',
    adminApiKeyEncrypted: '',
    webhookSecretEncrypted: '',
    emailNotifyNewOrder: true,
    smsNotifyOrderConfirm: true,
    smsNotifyShipped: true,
    senderName: 'BanglaXpress Support',
    senderEmail: 'support@banglaxpress.store',
    locations: [
      {
        id: 'loc-dhk',
        name: 'Dhaka Central Fulfillment Hub',
        address: 'Banasree Project, East Rampura, Dhaka-1219',
        type: 'Primary Warehouse',
        active: true
      }
    ],
    refundPolicy:
      'BanglaXpress এ পণ্য পাওয়ার পর কোনো সমস্যা বা ত্রুটি থাকলে ৭ দিনের মধ্যে সম্পূর্ণ ফ্রি রিপ্লেসমেন্ট পাবেন। ইনভয়েস এবং অরিজিনাল প্যাকেজিং সহ আমাদের হটলাইনে যোগাযোগ করুন।',
    privacyPolicy:
      'আপনার ব্যক্তিগত তথ্য (নাম, ফোন নম্বর এবং ডেলিভারি ঠিকানা) সম্পূর্ণ সুরক্ষিত রাখা হয় এবং শুধুমাত্র ডেলিভারি ও অর্ডার কনফার্মেশনের কাজে ব্যবহৃত হয়।',
    termsPolicy:
      'BanglaXpress থেকে অর্ডার করার পূর্বে পণ্যের বিবরণ ও ডেলিভারি চার্জ যাচাই করে নিন।',
    shippingPolicy:
      'ঢাকা শহরের মধ্যে ২৪-৪৮ ঘণ্টা এবং ঢাকার বাইরে ৪৮-৭২ ঘণ্টার মধ্যে হোম ডেলিভারি করা হয়।',
    updatedAt: now
  };
}

function createDefaultVendorPaymentConfigs(now: string): VendorPaymentConfigDbRecord {
  return {
    rules: [
      { vendorName: 'Merrono', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: now },
      { vendorName: 'Apple', bkashEnabled: true, nagadEnabled: false, codEnabled: true, updatedAt: now },
      { vendorName: 'Samsung', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: now },
      { vendorName: 'Xiaomi', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: now },
      { vendorName: 'Anker', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: now },
      { vendorName: 'Baseus', bkashEnabled: true, nagadEnabled: true, codEnabled: true, updatedAt: now }
    ],
    customVendors: [],
    updatedAt: now
  };
}

function createDefaultMarkets(now: string): StoreMarketDbRecord[] {
  return [
    {
      id: 'mkt-bd',
      name: 'Bangladesh (Primary)',
      flag: '🇧🇩',
      currency: 'BDT (৳)',
      rate: '1.00',
      languages: ['English', 'বাংলা (Bengali)'],
      shippingZone: 'Dhaka Metro + 64 Districts',
      status: 'active',
      primary: true,
      domain: 'banglaxpress.store',
      taxRate: 5,
      updatedAt: now
    },
    {
      id: 'mkt-intl',
      name: 'International / Expats',
      flag: '🌍',
      currency: 'USD ($)',
      rate: '1 USD = 125 BDT',
      languages: ['English'],
      shippingZone: 'Middle East, UK, USA (Gift Delivery to BD)',
      status: 'active',
      primary: false,
      domain: 'banglaxpress.store',
      taxRate: 0,
      updatedAt: now
    }
  ];
}

function createDefaultInstalledApps(): InstalledAppDbRecord[] {
  return [
    {
      id: 'app-steadfast',
      name: 'Steadfast Courier BD',
      category: 'Shipping & Courier',
      description: 'Automated parcel booking, consignment tracking & COD settlement in Bangladesh.',
      developer: 'Steadfast Ltd.',
      connected: false,
      endpointUrl: 'https://portal.packzy.com/api/v1',
      fields: [
        { key: 'apiKey', label: 'API Key', type: 'password', value: '', placeholder: 'Enter Steadfast API Key' },
        { key: 'secretKey', label: 'Secret Key', type: 'password', value: '', placeholder: 'Enter Steadfast Secret Key' },
        { key: 'autoSend', label: 'Auto Send Confirmed Orders', type: 'toggle', value: 'true' }
      ]
    },
    {
      id: 'app-pathao',
      name: 'Pathao Courier API',
      category: 'Shipping & Courier',
      description: 'Express same-day & next-day delivery across Dhaka & major districts.',
      developer: 'Pathao Logistics',
      connected: false,
      endpointUrl: 'https://api-hermes.pathao.com',
      fields: [
        { key: 'clientId', label: 'Client ID', type: 'text', value: '', placeholder: 'Pathao Client ID' },
        { key: 'clientSecret', label: 'Client Secret', type: 'password', value: '', placeholder: 'Pathao Client Secret' },
        { key: 'storeId', label: 'Default Store ID', type: 'text', value: '', placeholder: 'Merchant Store ID' }
      ]
    },
    {
      id: 'app-redx',
      name: 'RedX Logistics BD',
      category: 'Shipping & Courier',
      description: 'Nationwide 64-district doorstep parcel delivery & return management.',
      developer: 'RedX BD',
      connected: false,
      endpointUrl: 'https://openapi.redx.com.bd/v1.0.0-beta',
      fields: [
        { key: 'accessToken', label: 'Bearer Access Token', type: 'password', value: '', placeholder: 'RedX JWT Token' }
      ]
    },
    {
      id: 'app-meta-pixel',
      name: 'Facebook Pixel & CAPI',
      category: 'Marketing & Analytics',
      description: 'Server-side Conversions API (CAPI) & Purchase event deduplication.',
      developer: 'Meta Platforms',
      connected: true,
      endpointUrl: 'https://graph.facebook.com',
      fields: [
        { key: 'pixelId', label: 'Meta Pixel ID', type: 'text', value: '1403167605017591', placeholder: 'e.g. 123456789012345' },
        { key: 'capiToken', label: 'Conversions API Token', type: 'password', value: '', placeholder: 'EAAB...' }
      ]
    },
    {
      id: 'app-sslwireless',
      name: 'SSLWireless SMS Alert',
      category: 'Notifications',
      description: 'Send Bangla & English OTP, order confirmation & delivery SMS to buyers.',
      developer: 'SSL Wireless',
      connected: false,
      endpointUrl: 'https://smsplus.sslwireless.com/api/v3/send-sms',
      fields: [
        { key: 'sid', label: 'Sender Masking SID', type: 'text', value: 'BanglaXpress', placeholder: 'Sender SID' },
        { key: 'apiToken', label: 'API Token', type: 'password', value: '', placeholder: 'SSLWireless API Token' }
      ]
    },
    {
      id: 'app-bkash-pgw',
      name: 'bKash Tokenized Checkout',
      category: 'Payment Gateway',
      description: 'Direct bKash Merchant API tokenized payment & instant refund sync.',
      developer: 'bKash Limited',
      connected: false,
      endpointUrl: 'https://tokenized.pay.bka.sh/v1.2.0-beta',
      fields: [
        { key: 'appKey', label: 'bKash App Key', type: 'password', value: '', placeholder: 'App Key' },
        { key: 'appSecret', label: 'bKash App Secret', type: 'password', value: '', placeholder: 'App Secret' },
        { key: 'username', label: 'Merchant Username', type: 'text', value: '', placeholder: 'Merchant Username' }
      ]
    }
  ];
}

function createDefaultBillingConfig(now: string): BillingConfigDbRecord {
  return {
    planName: 'BanglaXpress Enterprise Plan',
    billingCycle: 'Monthly ($29/mo)',
    billingCurrency: 'BDT (৳)',
    billingAddress: {
      company: 'BanglaXpress Commerce Ltd.',
      street: 'Banasree Project, East Rampura',
      city: 'Dhaka-1219',
      postalCode: '1219',
      country: 'Bangladesh',
      binNumber: ''
    },
    paymentMethods: [],
    bills: [],
    updatedAt: now
  };
}

function createDefaultCourierConfigs(now: string): CourierProviderDbRecord[] {
  return [
    {
      id: 'steadfast',
      name: 'Steadfast Courier',
      enabled: false,
      isSandbox: false,
      webhookSecretEncrypted: '',
      fields: { baseUrl: 'https://portal.packzy.com/api/v1' },
      encryptedFields: { apiKey: '', secretKey: '' },
      lastTestStatus: null,
      updatedAt: now
    },
    {
      id: 'pathao',
      name: 'Pathao Courier',
      enabled: false,
      isSandbox: false,
      webhookSecretEncrypted: '',
      fields: { baseUrl: 'https://api-hermes.pathao.com', storeId: '', username: '', defaultDeliveryType: '48' },
      encryptedFields: { clientId: '', clientSecret: '', password: '' },
      lastTestStatus: null,
      updatedAt: now
    },
    {
      id: 'redx',
      name: 'RedX Express',
      enabled: false,
      isSandbox: false,
      webhookSecretEncrypted: '',
      fields: { baseUrl: 'https://openapi.redx.com.bd/v1.0.0-beta', pickupStoreId: '' },
      encryptedFields: { apiToken: '' },
      lastTestStatus: null,
      updatedAt: now
    },
    {
      id: 'carrybee',
      name: 'CarryBee',
      enabled: false,
      isSandbox: false,
      webhookSecretEncrypted: '',
      fields: { baseUrl: 'https://api.carrybee.com.bd/v1', storeId: '' },
      encryptedFields: { apiKey: '', secretKey: '' },
      lastTestStatus: null,
      updatedAt: now
    }
  ];
}

function createDefaultCourierDocuments(now: string): CourierDocumentsDbRecord {
  return {
    shippingLabel: {
      storeName: 'BanglaXpress',
      storePhone: '+8801938812599',
      storeAddress: 'Banasree Project, East Rampura, Dhaka-1219',
      logoDataUrl: '',
      showBarcode: true,
      showCodAmount: true,
      showWeight: true,
      footerNote: 'Thank you for shopping with BanglaXpress!'
    },
    invoice: {
      storeName: 'BanglaXpress',
      tagline: 'Shop More, Live Better',
      phone: '+8801938812599',
      email: 'support@banglaxpress.store',
      address: 'Banasree Project, East Rampura, Dhaka-1219, Bangladesh',
      binNumber: '',
      logoDataUrl: '',
      watermarkText: 'PAID',
      termsAndConditions: '7 days easy replacement warranty applies on eligible manufacturing defects.'
    },
    updatedAt: now
  };
}

function createDefaultState(): DropshipDatabaseState {
  const now = new Date().toISOString();
  return {
    suppliers: OFFICIAL_SUPPLIERS,
    supplier_connections: OFFICIAL_SUPPLIERS.map((s) => ({
      supplierId: s.id,
      connectionStatus: 'credentials_required',
      authStatus:
        s.apiAvailability === 'official_open_api'
          ? 'unauthenticated'
          : 'partner_approval_required',
      integrationProviderMode:
        s.apiAvailability === 'official_open_api' ? 'official_api' : 'authorized_gateway',
      lastSyncAt: null,
      lastTestedAt: null,
      lastError: null,
      syncInterval: 'manual',
      autoSyncEnabled: false,
      nextScheduledSyncAt: null,
      importedProductsCount: 0,
      activeProductsCount: 0,
      supplierOrdersCount: 0
    })),
    supplier_credentials: [],
    supplier_products: [],
    imported_products: [],
    supplier_price_history: [],
    supplier_inventory_history: [],
    supplier_sync_logs: [],
    supplier_orders: [],
    supplier_shipments: [],
    exchange_rates: [
      {
        currency: 'USD',
        rateToBDT: 125.0,
        source: 'manual_admin',
        updatedAt: now,
        updatedBy: 'Global Policy (USD 1 = BDT 125)'
      },
      {
        currency: 'CNY',
        rateToBDT: 17.2,
        source: 'manual_admin',
        updatedAt: now,
        updatedBy: 'System Default (Configure Before Publishing)'
      }
    ],
    pricing_rules: [
      {
        id: 'rule-global-bd-standard',
        name: 'Bangladesh Global Default Landed Pricing',
        scope: 'global',
        preset: 'percentage_markup',
        markupPercent: 35,
        fixedMarkupBDT: 250,
        targetProfitBDT: 400,
        internationalShippingPerUnitBDT: 220,
        domesticLogisticsBDT: 80,
        customsDutyPercent: 8,
        paymentProcessingPercent: 2.0,
        operationalCostBDT: 60,
        minimumProfitMarginPercent: 18,
        roundToNearestBDT: 10,
        compareAtMultiplier: 1.25,
        isActive: true,
        updatedAt: now
      }
    ],
    integration_logs: [
      {
        id: `log-init-${Date.now()}`,
        timestamp: now,
        actor: 'System',
        actorRole: 'super_admin',
        action: 'Initialized Dropshipping & Supplier Integration Architecture',
        category: 'security',
        status: 'success',
        details:
          'All 6 marketplace adapters initialized in unauthenticated state awaiting authorized credentials.'
      }
    ],
    collections: [...DEFAULT_STORE_COLLECTIONS],
    purchase_orders: [...DEFAULT_PURCHASE_ORDERS],
    stock_transfers: [...DEFAULT_STOCK_TRANSFERS],
    gift_cards: [...DEFAULT_GIFT_CARDS],
    product_stock_ledger: {
      'watch-t900': 42,
      'earbuds-m10': 65,
      'acc-powerbank': 28,
      'trimmer-vgr': 34
    },
    processed_order_stock_ids: [],
    restored_order_stock_ids: [],
    domain_config: createDefaultDomainConfig(),
    seo_marketing: createDefaultSeoMarketingState('https://banglaxpress.store'),
    cms: createDefaultCmsState(),
    footer_config: {
      socialLinks: buildDefaultFooterSocialLinks()
    },
    theme_config: {},
    store_settings: createDefaultStoreSettings(now),
    vendor_payment_configs: createDefaultVendorPaymentConfigs(now),
    store_markets: createDefaultMarkets(now),
    installed_apps: createDefaultInstalledApps(),
    billing_config: createDefaultBillingConfig(now),
    courier_configs: createDefaultCourierConfigs(now),
    courier_documents: createDefaultCourierDocuments(now),
    admin_accounts: [],
    admin_sessions: [],
    custom_products: [...PRODUCTS],
    custom_coupons: [...VALID_COUPONS],
    customers: [],
    customer_addresses: [],
    customer_payment_options: [],
    customer_sessions: [],
    customer_verifications: [],
    customer_wishlists: [],
    customer_reviews: [],
    customer_returns: [],
    customer_cancellations: [],
    customer_activity_logs: [],
    customer_admin_notes: [],
    customer_audit_logs: [],
    store_orders: [],
    payment_transactions: [],
    payment_webhook_events: []
  };
}

let inMemoryDbFallback: DropshipDatabaseState | null = null;

function ensureAllSuppliersConfigured(db: DropshipDatabaseState): boolean {
  const now = new Date().toISOString();
  let mutated = false;

  const legacyPlaceholderKeys = new Set([
    'CJ5309611@api@configured',
    '559402',
    'ALI-B2B-OPEN-884920',
    '1688-CN-OPEN-773819',
    'TOP-TB-OPEN-662910',
    'TOP-TMALL-OPEN-551829'
  ]);

  const envSupplierConfigs: Record<
    DropshipPlatform,
    {
      apiKey: string;
      appSecret: string;
      accessToken: string;
      accountId: string;
      accountTier: string;
    }
  > = {
    cjdropshipping: {
      apiKey: process.env.CJ_DROPSHIPPING_API_KEY?.trim() || '',
      appSecret: '',
      accessToken: '',
      accountId: process.env.CJ_DROPSHIPPING_ACCOUNT_ID?.trim() || '',
      accountTier: 'CJ Open API 2.0'
    },
    aliexpress: {
      apiKey: process.env.ALIEXPRESS_APP_KEY?.trim() || '',
      appSecret: process.env.ALIEXPRESS_APP_SECRET?.trim() || '',
      accessToken: process.env.ALIEXPRESS_ACCESS_TOKEN?.trim() || '',
      accountId: process.env.ALIEXPRESS_ACCOUNT_ID?.trim() || '',
      accountTier: 'AliExpress Official Dropshipping API'
    },
    alibaba: {
      apiKey: process.env.ALIBABA_APP_KEY?.trim() || '',
      appSecret: process.env.ALIBABA_APP_SECRET?.trim() || '',
      accessToken: process.env.ALIBABA_ACCESS_TOKEN?.trim() || '',
      accountId: '',
      accountTier: 'Alibaba.com Official Open API'
    },
    '1688': {
      apiKey: process.env.ONE688_APP_KEY?.trim() || '',
      appSecret: process.env.ONE688_APP_SECRET?.trim() || '',
      accessToken: process.env.ONE688_ACCESS_TOKEN?.trim() || '',
      accountId: '',
      accountTier: '1688.com Open API'
    },
    taobao: {
      apiKey: process.env.TAOBAO_TMALL_APP_KEY?.trim() || '',
      appSecret: process.env.TAOBAO_TMALL_APP_SECRET?.trim() || '',
      accessToken: process.env.TAOBAO_ACCESS_TOKEN?.trim() || '',
      accountId: '',
      accountTier: 'Taobao Open Platform (TOP)'
    },
    tmall: {
      apiKey: process.env.TAOBAO_TMALL_APP_KEY?.trim() || '',
      appSecret: process.env.TAOBAO_TMALL_APP_SECRET?.trim() || '',
      accessToken: process.env.TMALL_ACCESS_TOKEN?.trim() || '',
      accountId: '',
      accountTier: 'Tmall Open Platform (TOP)'
    }
  };

  for (const supplier of OFFICIAL_SUPPLIERS) {
    const envCfg = envSupplierConfigs[supplier.id];
    const conn = db.supplier_connections.find((c) => c.supplierId === supplier.id);
    const credIdx = db.supplier_credentials.findIndex((c) => c.supplierId === supplier.id);
    let credRow = credIdx >= 0 ? db.supplier_credentials[credIdx] : undefined;

    // Strip any previously seeded placeholder credentials if env vars are not explicitly supplying them
    if (credRow?.encryptedApiKey && !envCfg.apiKey) {
      const decryptedExisting = decryptSecret(credRow.encryptedApiKey);
      if (legacyPlaceholderKeys.has(decryptedExisting)) {
        db.supplier_credentials.splice(credIdx, 1);
        credRow = undefined;
        mutated = true;
      }
    }

    const explicitlyDisconnected = conn?.connectionStatus === 'disconnected';

    if (!credRow && !explicitlyDisconnected && envCfg.apiKey) {
      credRow = {
        supplierId: supplier.id,
        encryptedApiKey: encryptSecret(envCfg.apiKey),
        encryptedAppSecret: envCfg.appSecret ? encryptSecret(envCfg.appSecret) : '',
        encryptedAccessToken: envCfg.accessToken ? encryptSecret(envCfg.accessToken) : '',
        partnerGatewayUrl: '',
        accountId: envCfg.accountId,
        tokenExpiresAt: null,
        updatedAt: now,
        updatedBy: 'Backend Environment (.env)'
      };
      db.supplier_credentials.push(credRow);
      mutated = true;
    }

    const hasRealKey = Boolean(credRow?.encryptedApiKey || envCfg.apiKey);
    if (conn) {
      if (hasRealKey && !explicitlyDisconnected) {
        if (conn.connectionStatus !== 'connected' || conn.authStatus !== 'oauth_token_active') {
          conn.connectionStatus = 'connected';
          conn.authStatus = 'oauth_token_active';
          conn.integrationProviderMode = 'official_api';
          conn.lastError = null;
          conn.accountTier = conn.accountTier || envCfg.accountTier;
          mutated = true;
        }
      } else if (!hasRealKey && conn.connectionStatus === 'connected') {
        conn.connectionStatus = 'credentials_required';
        conn.authStatus =
          supplier.apiAvailability === 'official_open_api'
            ? 'unauthenticated'
            : 'partner_approval_required';
        conn.lastError = null;
        mutated = true;
      }
    }
  }

  // Ensure USD exchange rate is set to 125 BDT across all dropshipping platforms
  const usdRateRow = db.exchange_rates.find((r) => r.currency === 'USD');
  if (!usdRateRow) {
    db.exchange_rates.unshift({
      currency: 'USD',
      rateToBDT: 125.0,
      source: 'manual_admin',
      updatedAt: now,
      updatedBy: 'Global Policy (USD 1 = BDT 125)'
    });
    mutated = true;
  } else if (usdRateRow.rateToBDT === 122 || usdRateRow.rateToBDT === 122.5) {
    usdRateRow.rateToBDT = 125.0;
    usdRateRow.updatedAt = now;
    usdRateRow.updatedBy = 'Global Policy (USD 1 = BDT 125)';
    mutated = true;
  }

  // Update any imported products that were previously calculated at 122 BDT/USD
  for (const item of db.imported_products) {
    if (item.pricing?.supplierCurrency === 'USD' && item.pricing.exchangeRateUsed !== 125) {
      const supplierPrice = Number(item.pricing.supplierPrice) || 0;
      const convertedCostBDT = Math.round(supplierPrice * 125);
      const diffBDT = convertedCostBDT - (item.pricing.convertedCostBDT || 0);
      item.pricing.exchangeRateUsed = 125;
      item.pricing.exchangeRateUpdatedAt = now;
      item.pricing.convertedCostBDT = convertedCostBDT;
      item.pricing.estimatedLandedCostBDT = Math.max(0, (item.pricing.estimatedLandedCostBDT || 0) + diffBDT);
      if (!item.pricing.manualOverridePriceBDT) {
        item.pricing.calculatedSellingPriceBDT = Math.max(
          10,
          Math.round(((item.pricing.calculatedSellingPriceBDT || 0) + diffBDT * 1.35) / 10) * 10
        );
        item.pricing.finalSellingPriceBDT = item.pricing.calculatedSellingPriceBDT;
      }
      item.pricing.expectedProfitBDT =
        item.pricing.finalSellingPriceBDT - item.pricing.estimatedLandedCostBDT;
      mutated = true;
    }
  }

  return mutated;
}

let lastFileMtimeMs = 0;

export function readDb(): DropshipDatabaseState {
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    if (!fs.existsSync(DB_FILE)) {
      const initial = inMemoryDbFallback || createDefaultState();
      ensureAllSuppliersConfigured(initial);
      inMemoryDbFallback = initial;
      lastFileMtimeMs = Date.now();
      fs.writeFileSync(DB_FILE, JSON.stringify(initial, null, 2), 'utf8');
      return initial;
    }
    const stats = fs.statSync(DB_FILE);
    if (inMemoryDbFallback && stats.mtimeMs <= lastFileMtimeMs) {
      return inMemoryDbFallback;
    }
    const raw = fs.readFileSync(DB_FILE, 'utf8');
    lastFileMtimeMs = stats.mtimeMs;
    dbWriteVersion++;
    const parsed = JSON.parse(raw) as Partial<DropshipDatabaseState>;
    const base = createDefaultState();
    const merged: DropshipDatabaseState = {
      ...base,
      ...parsed,
      suppliers: OFFICIAL_SUPPLIERS.map((def) => {
        const saved = parsed.suppliers?.find((s) => s.id === def.id);
        return saved
          ? {
              ...def,
              name: saved.name || def.name,
              domain: saved.domain || def.domain,
              region: saved.region || def.region,
              defaultCurrency: saved.defaultCurrency || def.defaultCurrency,
              apiAvailability: saved.apiAvailability || def.apiAvailability,
              developerPortalUrl: saved.developerPortalUrl || def.developerPortalUrl,
              accountRequirements: saved.accountRequirements ?? def.accountRequirements,
              rateLimitNote: saved.rateLimitNote ?? def.rateLimitNote,
              requiredCredentialFields: def.requiredCredentialFields,
              capabilities: def.capabilities
            }
          : def;
      }),
      supplier_connections: OFFICIAL_SUPPLIERS.map((s) => {
        const existing = parsed.supplier_connections?.find((c) => c.supplierId === s.id);
        return (
          existing ||
          base.supplier_connections.find((c) => c.supplierId === s.id)!
        );
      }),
      collections: Array.isArray(parsed.collections)
        ? parsed.collections
        : base.collections,
      purchase_orders: Array.isArray(parsed.purchase_orders)
        ? parsed.purchase_orders
        : base.purchase_orders,
      stock_transfers: Array.isArray(parsed.stock_transfers)
        ? parsed.stock_transfers
        : base.stock_transfers,
      gift_cards: Array.isArray(parsed.gift_cards)
        ? parsed.gift_cards
        : base.gift_cards,
      product_stock_ledger: parsed.product_stock_ledger || base.product_stock_ledger,
      processed_order_stock_ids: Array.isArray(parsed.processed_order_stock_ids)
        ? parsed.processed_order_stock_ids
        : [],
      restored_order_stock_ids: Array.isArray(parsed.restored_order_stock_ids)
        ? parsed.restored_order_stock_ids
        : [],
      custom_products: Array.isArray(parsed.custom_products)
        ? parsed.custom_products
        : base.custom_products,
      custom_coupons: Array.isArray(parsed.custom_coupons)
        ? parsed.custom_coupons
        : base.custom_coupons,
      admin_accounts: Array.isArray(parsed.admin_accounts) ? parsed.admin_accounts : [],
      admin_sessions: Array.isArray(parsed.admin_sessions) ? parsed.admin_sessions : [],
      customers: Array.isArray(parsed.customers) ? parsed.customers : [],
      customer_addresses: Array.isArray(parsed.customer_addresses) ? parsed.customer_addresses : [],
      customer_payment_options: Array.isArray(parsed.customer_payment_options) ? parsed.customer_payment_options : [],
      customer_sessions: Array.isArray(parsed.customer_sessions) ? parsed.customer_sessions : [],
      customer_verifications: Array.isArray(parsed.customer_verifications) ? parsed.customer_verifications : [],
      customer_wishlists: Array.isArray(parsed.customer_wishlists) ? parsed.customer_wishlists : [],
      customer_reviews: Array.isArray(parsed.customer_reviews) ? parsed.customer_reviews : [],
      customer_returns: Array.isArray(parsed.customer_returns) ? parsed.customer_returns : [],
      customer_cancellations: Array.isArray(parsed.customer_cancellations) ? parsed.customer_cancellations : [],
      customer_activity_logs: Array.isArray(parsed.customer_activity_logs) ? parsed.customer_activity_logs : [],
      customer_admin_notes: Array.isArray(parsed.customer_admin_notes) ? parsed.customer_admin_notes : [],
      customer_audit_logs: Array.isArray(parsed.customer_audit_logs) ? parsed.customer_audit_logs : [],
      store_orders: Array.isArray(parsed.store_orders) ? parsed.store_orders : [],
      payment_transactions: normalizePaymentTransactions(parsed.payment_transactions),
      payment_webhook_events: normalizePaymentWebhookEvents(parsed.payment_webhook_events),
      domain_config: (() => {
        const saved = parsed.domain_config;
        if (!saved || !Array.isArray(saved.domains) || saved.domains.length === 0) {
          return base.domain_config;
        }
        const liveRuntime = detectRuntimeHosting();
        return {
          ...base.domain_config,
          ...saved,
          hosting: {
            ...base.domain_config.hosting,
            ...(saved.hosting || {}),
            detectedProvider: liveRuntime.detectedProvider,
            detectedProviderLabel: liveRuntime.detectedProviderLabel,
            serviceName: liveRuntime.serviceName,
            appUrl: liveRuntime.appUrl
          }
        };
      })(),
      seo_marketing: (() => {
        const savedSeo = parsed.seo_marketing;
        const defaultSeo = createDefaultSeoMarketingState('https://banglaxpress.store');
        if (!savedSeo || typeof savedSeo !== 'object') {
          return defaultSeo;
        }
        const replaceComDomain = (val?: string | null) =>
          typeof val === 'string'
            ? val
                .replace(/https?:\/\/banglaxpress\.com(?![.a-z])/gi, 'https://banglaxpress.store')
                .replace(/sc-domain:banglaxpress\.com(?![.a-z])/gi, 'sc-domain:banglaxpress.store')
                .replace(/@banglaxpress\.com(?![.a-z])/gi, '@banglaxpress.store')
                .replace(/\(banglaxpress\.com\)/gi, '(banglaxpress.store)')
            : val;

        const migratedPagesMetadata = Array.isArray(savedSeo.pagesMetadata)
          ? savedSeo.pagesMetadata.map((p) => ({
              ...p,
              canonicalUrl: replaceComDomain(p.canonicalUrl) || p.canonicalUrl,
              ogImage: replaceComDomain(p.ogImage) || p.ogImage
            }))
          : defaultSeo.pagesMetadata;

        const migratedAeoPages = Array.isArray(savedSeo.aeoPages)
          ? savedSeo.aeoPages.map((ap) => ({
              ...ap,
              directAnswerSummary:
                replaceComDomain(ap.directAnswerSummary) || ap.directAnswerSummary
            }))
          : defaultSeo.aeoPages;

        const normalizedPrimarySiteUrl = normalizeCanonicalSiteUrl(
          replaceComDomain(savedSeo.primarySiteUrl) || defaultSeo.primarySiteUrl
        );
        const normalizedTechSiteUrl = normalizeCanonicalSiteUrl(
          replaceComDomain(savedSeo.technicalSeo?.primarySiteUrl) || defaultSeo.technicalSeo.primarySiteUrl
        );
        const rawRobots = replaceComDomain(savedSeo.technicalSeo?.robotsTxt) || '';
        const normLines = (s: string) =>
          s
            .replace(/\r\n/g, '\n')
            .split('\n')
            .map((l) => l.trim())
            .filter(Boolean)
            .join('\n');
        const legacyDefaultRobots =
          'User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /admin\nDisallow: /checkout\nSitemap: https://banglaxpress.store/sitemap.xml';
        let upgradedRobotsTxt =
          !rawRobots.trim() || normLines(rawRobots) === legacyDefaultRobots
            ? buildDefaultRobotsTxt(normalizedTechSiteUrl)
            : rawRobots;
        if (
          upgradedRobotsTxt.includes('Disallow: /api/') &&
          !upgradedRobotsTxt.includes('Allow: /api/cms-media/')
        ) {
          upgradedRobotsTxt = upgradedRobotsTxt.replace(
            'Disallow: /api/',
            'Allow: /api/cms-media/\nDisallow: /api/'
          );
        }

        return {
          ...defaultSeo,
          ...savedSeo,
          primarySiteUrl: normalizedPrimarySiteUrl,
          aeoEntity: {
            ...defaultSeo.aeoEntity,
            ...(savedSeo.aeoEntity || {}),
            organizationUrl:
              normalizeCanonicalSiteUrl(
                replaceComDomain(savedSeo.aeoEntity?.organizationUrl) ||
                  defaultSeo.aeoEntity.organizationUrl
              ),
            logoUrl:
              replaceComDomain(savedSeo.aeoEntity?.logoUrl) || defaultSeo.aeoEntity.logoUrl,
            contactEmail:
              replaceComDomain(savedSeo.aeoEntity?.contactEmail) ||
              defaultSeo.aeoEntity.contactEmail
          },
          technicalSeo: {
            ...defaultSeo.technicalSeo,
            ...(savedSeo.technicalSeo || {}),
            primarySiteUrl: normalizedTechSiteUrl,
            robotsTxt: upgradedRobotsTxt,
            redirects: Array.isArray(savedSeo.technicalSeo?.redirects)
              ? savedSeo.technicalSeo.redirects
              : defaultSeo.technicalSeo.redirects,
            notFoundLogs: Array.isArray(savedSeo.technicalSeo?.notFoundLogs)
              ? savedSeo.technicalSeo.notFoundLogs
              : defaultSeo.technicalSeo.notFoundLogs
          },
          speedConfig: {
            ...defaultSeo.speedConfig,
            ...(savedSeo.speedConfig || {})
          },
          metaPixel: (() => {
            const savedPixel = savedSeo.metaPixel;
            const hasSavedPixelId = Boolean(savedPixel?.pixelId && savedPixel.pixelId.trim());
            if (!hasSavedPixelId) {
              return {
                ...defaultSeo.metaPixel,
                ...(savedPixel || {}),
                pixelId: defaultSeo.metaPixel.pixelId,
                pageId: savedPixel?.pageId?.trim() || defaultSeo.metaPixel.pageId,
                testEventCode: savedPixel?.testEventCode?.trim() || defaultSeo.metaPixel.testEventCode,
                enabled: true,
                requireUserConsent: false,
                enabledEvents: {
                  ...defaultSeo.metaPixel.enabledEvents,
                  ...(savedPixel?.enabledEvents || {})
                }
              };
            }
            return {
              ...defaultSeo.metaPixel,
              ...savedPixel,
              pageId:
                typeof savedPixel?.pageId === 'string'
                  ? savedPixel.pageId
                  : defaultSeo.metaPixel.pageId,
              testEventCode:
                savedPixel?.testEventCode?.trim()
                  ? savedPixel.testEventCode
                  : defaultSeo.metaPixel.testEventCode,
              enabledEvents: {
                ...defaultSeo.metaPixel.enabledEvents,
                ...(savedPixel?.enabledEvents || {})
              }
            };
          })(),
          integrations: defaultSeo.integrations.map((defInt) => {
            const found = savedSeo.integrations?.find((i) => i.provider === defInt.provider);
            if (!found) return defInt;
            if (defInt.provider === 'meta_pixel' && !found.propertyOrAccountId) {
              return {
                ...defInt,
                ...found,
                propertyOrAccountId: defaultSeo.metaPixel.pixelId,
                connected: true,
                status: 'connected' as const
              };
            }
            return {
              ...defInt,
              ...found,
              siteUrl: replaceComDomain(found.siteUrl) || found.siteUrl
            };
          }),
          reportSchedule: {
            ...defaultSeo.reportSchedule,
            ...(savedSeo.reportSchedule || {}),
            recipientEmail:
              replaceComDomain(savedSeo.reportSchedule?.recipientEmail) ||
              defaultSeo.reportSchedule.recipientEmail
          },
          alertRules: Array.isArray(savedSeo.alertRules)
            ? savedSeo.alertRules
            : defaultSeo.alertRules,
          pagesMetadata: migratedPagesMetadata,
          aeoPages: migratedAeoPages,
          technicalBackups: Array.isArray(savedSeo.technicalBackups)
            ? savedSeo.technicalBackups
            : [],
          speedBackups: Array.isArray(savedSeo.speedBackups) ? savedSeo.speedBackups : [],
          metaPixelEvents: Array.isArray(savedSeo.metaPixelEvents) ? savedSeo.metaPixelEvents : [],
          processedPurchaseOrderIds: Array.isArray(savedSeo.processedPurchaseOrderIds)
            ? savedSeo.processedPurchaseOrderIds
            : [],
          recentEventIds: Array.isArray(savedSeo.recentEventIds) ? savedSeo.recentEventIds : [],
          aiRecommendations: Array.isArray(savedSeo.aiRecommendations)
            ? savedSeo.aiRecommendations
            : [],
          syncLogs: Array.isArray(savedSeo.syncLogs) ? savedSeo.syncLogs : defaultSeo.syncLogs
        };
      })(),
      cms: (() => {
        const savedCms = parsed.cms;
        const defaultCms = createDefaultCmsState();
        if (!savedCms || typeof savedCms !== 'object') {
          return defaultCms;
        }
        return {
          ...defaultCms,
          ...savedCms,
          pages: Array.isArray(savedCms.pages)
            ? savedCms.pages
            : defaultCms.pages,
          navigationLinks: Array.isArray(savedCms.navigationLinks)
            ? savedCms.navigationLinks
            : defaultCms.navigationLinks,
          mediaFolders: Array.isArray(savedCms.mediaFolders)
            ? savedCms.mediaFolders
            : defaultCms.mediaFolders,
          mediaAssets: Array.isArray(savedCms.mediaAssets)
            ? savedCms.mediaAssets
            : defaultCms.mediaAssets,
          heroBanners: Array.isArray(savedCms.heroBanners)
            ? savedCms.heroBanners
            : defaultCms.heroBanners,
          promotions: Array.isArray(savedCms.promotions)
            ? savedCms.promotions
            : defaultCms.promotions,
          support: {
            ...defaultCms.support,
            ...(savedCms.support || {}),
            faqs: Array.isArray(savedCms.support?.faqs)
              ? savedCms.support.faqs
              : defaultCms.support.faqs
          },
          contactSubmissions: Array.isArray(savedCms.contactSubmissions)
            ? savedCms.contactSubmissions
            : [],
          settings: {
            ...defaultCms.settings,
            ...(savedCms.settings || {})
          },
          activityLogs: Array.isArray(savedCms.activityLogs)
            ? savedCms.activityLogs
            : defaultCms.activityLogs
        };
      })(),
      footer_config: (() => {
        const savedFooter = parsed.footer_config;
        if (savedFooter && typeof savedFooter === 'object' && Array.isArray(savedFooter.socialLinks)) {
          return savedFooter;
        }
        return {
          ...(savedFooter && typeof savedFooter === 'object' ? savedFooter : {}),
          socialLinks: buildDefaultFooterSocialLinks(parsed.cms?.support)
        };
      })(),
      theme_config:
        parsed.theme_config && typeof parsed.theme_config === 'object'
          ? parsed.theme_config
          : base.theme_config,
      store_settings:
        parsed.store_settings && typeof parsed.store_settings === 'object'
          ? {
              ...base.store_settings!,
              ...parsed.store_settings,
              customGateways: Array.isArray(parsed.store_settings.customGateways)
                ? parsed.store_settings.customGateways
                : [],
              ziniPay: {
                ...base.store_settings!.ziniPay!,
                ...(parsed.store_settings.ziniPay && typeof parsed.store_settings.ziniPay === 'object'
                  ? parsed.store_settings.ziniPay
                  : {})
              },
              locations: Array.isArray(parsed.store_settings.locations)
                ? parsed.store_settings.locations
                : base.store_settings!.locations
            }
          : base.store_settings,
      vendor_payment_configs:
        parsed.vendor_payment_configs && typeof parsed.vendor_payment_configs === 'object'
          ? {
              rules: Array.isArray(parsed.vendor_payment_configs.rules)
                ? parsed.vendor_payment_configs.rules
                : base.vendor_payment_configs!.rules,
              customVendors: Array.isArray(parsed.vendor_payment_configs.customVendors)
                ? parsed.vendor_payment_configs.customVendors
                : [],
              updatedAt: parsed.vendor_payment_configs.updatedAt || base.vendor_payment_configs!.updatedAt
            }
          : base.vendor_payment_configs,
      store_markets: Array.isArray(parsed.store_markets)
        ? parsed.store_markets
        : base.store_markets,
      installed_apps: Array.isArray(parsed.installed_apps)
        ? parsed.installed_apps
        : base.installed_apps,
      billing_config:
        parsed.billing_config && typeof parsed.billing_config === 'object'
          ? {
              ...base.billing_config!,
              ...parsed.billing_config,
              billingAddress: {
                ...base.billing_config!.billingAddress,
                ...(parsed.billing_config.billingAddress || {})
              },
              paymentMethods: Array.isArray(parsed.billing_config.paymentMethods)
                ? parsed.billing_config.paymentMethods
                : [],
              bills: Array.isArray(parsed.billing_config.bills)
                ? parsed.billing_config.bills
                : []
            }
          : base.billing_config,
      courier_configs: Array.isArray(parsed.courier_configs)
        ? base.courier_configs!.map((def) => {
            const saved = parsed.courier_configs!.find((c) => c.id === def.id);
            return saved
              ? {
                  ...def,
                  ...saved,
                  fields: { ...def.fields, ...(saved.fields || {}) },
                  encryptedFields: { ...def.encryptedFields, ...(saved.encryptedFields || {}) }
                }
              : def;
          })
        : base.courier_configs,
      courier_documents:
        parsed.courier_documents && typeof parsed.courier_documents === 'object'
          ? {
              shippingLabel: {
                ...base.courier_documents!.shippingLabel,
                ...(parsed.courier_documents.shippingLabel || {})
              },
              invoice: {
                ...base.courier_documents!.invoice,
                ...(parsed.courier_documents.invoice || {})
              },
              updatedAt: parsed.courier_documents.updatedAt || base.courier_documents!.updatedAt
            }
          : base.courier_documents
    };
    const legacyFooterShoppingIds = new Set([
      'nav-fsh-1',
      'nav-fsh-2',
      'nav-fsh-3',
      'nav-fsh-4',
      'nav-fsh-5'
    ]);
    const prevNavCount = merged.cms.navigationLinks.length;
    merged.cms.navigationLinks = merged.cms.navigationLinks.filter(
      (link) => !legacyFooterShoppingIds.has(link.id)
    );
    const cmsNavCleaned = merged.cms.navigationLinks.length !== prevNavCount;

    const legacyAddressEn = 'Level 4, House 12, Road 7, Dhanmondi, Dhaka-1205, Bangladesh';
    const legacyAddressBn = 'লেভেল ৪, বাড়ি ১২, রোড ৭, ধানমন্ডি, ঢাকা-১২০৫, বাংলাদেশ';
    let cmsAddressMigrated = false;
    if (merged.cms.support?.addressEn === legacyAddressEn) {
      merged.cms.support.addressEn = 'Banasree Project, East Rampura, Dhaka-1219, Bangladesh';
      cmsAddressMigrated = true;
    }
    if (merged.cms.support?.addressBn === legacyAddressBn) {
      merged.cms.support.addressBn = 'বনশ্রী প্রজেক্ট, পূর্ব রামপুরা, ঢাকা-১২১৯, বাংলাদেশ';
      cmsAddressMigrated = true;
    }

    let cmsAnnouncementMigrated = false;
    if (Array.isArray(merged.cms.promotions)) {
      merged.cms.promotions = merged.cms.promotions.map((promo) => {
        if (promo.id !== 'promo-top-bar' && promo.sectionType !== 'announcement_bar') {
          return promo;
        }
        const cleanEn = promo.titleEn
          .replace(/\s*\(Dhaka\s*৳?\s*60,\s*Outside\s*৳?\s*120\)/gi, '')
          .trim();
        const cleanBn = promo.titleBn
          .replace(/\s*\(ঢাকা\s*৬০৳,\s*বাইরে\s*১২০৳\)/g, '')
          .trim();
        if (cleanEn !== promo.titleEn || cleanBn !== promo.titleBn) {
          cmsAnnouncementMigrated = true;
          return { ...promo, titleEn: cleanEn, titleBn: cleanBn };
        }
        return promo;
      });
    }
    if (merged.theme_config?.announcementBar?.text) {
      const cleanThemeText = merged.theme_config.announcementBar.text
        .replace(/\s*\(Dhaka\s*৳?\s*60,\s*Outside\s*৳?\s*120\)/gi, '')
        .replace(/\s*\(ঢাকা\s*৬০৳,\s*বাইরে\s*১২০৳\)/g, '')
        .trim();
      if (cleanThemeText !== merged.theme_config.announcementBar.text) {
        merged.theme_config.announcementBar.text = cleanThemeText;
        cmsAnnouncementMigrated = true;
      }
    }

    const defaultHeroBannerByPageKey: Record<string, string> = {
      'page-1': '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      '/about-us': '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      'page-2': '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      '/return-policy': '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      'page-3': '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      '/terms': '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      'page-4': '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      '/privacy-policy': '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      'page-5': '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      '/delivery-guide': '/assets/aistudio/BanglaXpress_H2_a22bb796.webp',
      'page-contact': '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      '/contact-us': '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp',
      'page-faq': '/assets/aistudio/BanglaXpre_H3_07ff195f.webp',
      '/faq': '/assets/aistudio/BanglaXpre_H3_07ff195f.webp'
    };
    let cmsPageHeroMigrated = false;
    merged.cms.pages = merged.cms.pages.map((p) => {
      const upgradedExisting = upgradeStorefrontImageUrl(p.featuredImage || '');
      if (upgradedExisting && upgradedExisting !== p.featuredImage) {
        cmsPageHeroMigrated = true;
        return { ...p, featuredImage: upgradedExisting };
      }
      if (p.featuredImage && p.featuredImage.trim()) return p;
      const mappedBanner =
        defaultHeroBannerByPageKey[p.id] ||
        defaultHeroBannerByPageKey[p.slug] ||
        '/assets/aistudio/BanglaXpress_H1_d3ff8166.webp';
      cmsPageHeroMigrated = true;
      return {
        ...p,
        featuredImage: mappedBanner,
        featuredImageAlt: p.featuredImageAlt || p.titleEn || 'BanglaXpress Hero Banner'
      };
    });

    // Upgrade legacy PNG URLs on CMS media, hero banners, and SEO metadata to optimized WebP
    let webpMediaMigrated = false;
    merged.cms.mediaAssets = merged.cms.mediaAssets.map((m) => {
      const nextUrl = upgradeStorefrontImageUrl(m.url);
      if (nextUrl !== m.url) {
        webpMediaMigrated = true;
        return { ...m, url: nextUrl };
      }
      return m;
    });
    merged.cms.heroBanners = merged.cms.heroBanners.map((b) => {
      const d = upgradeStorefrontImageUrl(b.desktopImageUrl);
      const m = upgradeStorefrontImageUrl(b.mobileImageUrl);
      if (d !== b.desktopImageUrl || m !== b.mobileImageUrl) {
        webpMediaMigrated = true;
        return { ...b, desktopImageUrl: d, mobileImageUrl: m };
      }
      return b;
    });
    if (Array.isArray(merged.seo_marketing?.pagesMetadata)) {
      merged.seo_marketing.pagesMetadata = merged.seo_marketing.pagesMetadata.map((pm) => {
        const nextOg = pm.ogImage ? upgradeStorefrontImageUrl(pm.ogImage) : pm.ogImage;
        if (nextOg !== pm.ogImage) {
          webpMediaMigrated = true;
          return { ...pm, ogImage: nextOg };
        }
        return pm;
      });
    }

    // Extract heavy inline base64 images from collections & custom_products (images, mediaItems, variants, seo) and normalize /cms-media -> /api/cms-media
    let mediaExtracted = false;
    merged.collections = merged.collections.map((col) => {
      if (!col.image) return col;
      const nextImg = extractDataUriImageToMedia(col.image, col.id || 'col');
      if (nextImg !== col.image) {
        mediaExtracted = true;
        return { ...col, image: nextImg };
      }
      return col;
    });
    if (Array.isArray(merged.custom_products)) {
      merged.custom_products = merged.custom_products.map((prod) => {
        let changed = false;
        const prodPrefix = `${prod.id || 'prod'}`;
        const rawImages = Array.isArray(prod.images)
          ? prod.images
              .map((img) => {
                const out = extractDataUriImageToMedia(img, prodPrefix);
                if (out !== img) changed = true;
                return out;
              })
              .filter((u) => typeof u === 'string' && u.trim() !== '' && !u.trim().startsWith('data:image/svg+xml'))
          : prod.images;
        const nextImages = Array.isArray(rawImages)
          ? Array.from(new Set(rawImages.map((u) => upgradeStorefrontImageUrl(u))))
          : rawImages;
        if (Array.isArray(prod.images) && Array.isArray(nextImages) && nextImages.length !== prod.images.length) {
          changed = true;
        }
        const rawMedia = Array.isArray(prod.mediaItems)
          ? prod.mediaItems
              .map((m) => {
                const out = upgradeStorefrontImageUrl(extractDataUriImageToMedia(m.url, prodPrefix));
                if (out !== m.url) {
                  changed = true;
                  return { ...m, url: out };
                }
                return m;
              })
              .filter((m) => m && typeof m.url === 'string' && m.url.trim() !== '' && !m.url.trim().startsWith('data:image/svg+xml'))
          : prod.mediaItems;
        const nextMedia = Array.isArray(rawMedia)
          ? (() => {
              const seenM = new Set<string>();
              const deduped: typeof rawMedia = [];
              for (const m of [...rawMedia].sort((a, b) => (a.position ?? 0) - (b.position ?? 0))) {
                const u = upgradeStorefrontImageUrl(m.url);
                if (!u || seenM.has(u)) {
                  changed = true;
                  continue;
                }
                seenM.add(u);
                deduped.push({ ...m, url: u, position: deduped.length, isCover: deduped.length === 0 });
              }
              return deduped;
            })()
          : rawMedia;
        const authoritativeGallery =
          Array.isArray(nextMedia) && nextMedia.length > 0
            ? nextMedia.map((m) => m.url)
            : Array.isArray(nextImages)
            ? nextImages
            : [];
        const syncedImages =
          Array.isArray(nextMedia) && nextMedia.length > 0
            ? nextMedia.map((m) => m.url)
            : nextImages;
        if (
          Array.isArray(syncedImages) &&
          Array.isArray(prod.images) &&
          (syncedImages.length !== prod.images.length ||
            syncedImages.some((u, idx) => u !== prod.images[idx]))
        ) {
          changed = true;
        }
        const gallerySet = new Set(authoritativeGallery);
        const nextVariants = Array.isArray(prod.variants)
          ? prod.variants.map((v) => {
              if (!v?.image) return v;
              const out = upgradeStorefrontImageUrl(extractDataUriImageToMedia(v.image, prodPrefix));
              const validImg = gallerySet.has(out) ? out : authoritativeGallery[0];
              if (validImg !== v.image) {
                changed = true;
                return { ...v, image: validImg };
              }
              return v;
            })
          : prod.variants;
        let nextSeo = prod.seo;
        if (nextSeo && typeof nextSeo === 'object') {
          const seoCopy = { ...nextSeo } as Record<string, unknown>;
          let seoChanged = false;
          if (typeof seoCopy.ogImage === 'string' && seoCopy.ogImage.trim()) {
            const outOg = extractDataUriImageToMedia(seoCopy.ogImage, prodPrefix);
            if (outOg !== seoCopy.ogImage) {
              seoCopy.ogImage = outOg;
              seoChanged = true;
            }
          }
          if (typeof seoCopy.twitterImage === 'string' && seoCopy.twitterImage.trim()) {
            const outTw = extractDataUriImageToMedia(seoCopy.twitterImage, prodPrefix);
            if (outTw !== seoCopy.twitterImage) {
              seoCopy.twitterImage = outTw;
              seoChanged = true;
            }
          }
          if (seoChanged) {
            nextSeo = seoCopy as typeof prod.seo;
            changed = true;
          }
        }
        if (!changed) return prod;
        mediaExtracted = true;
        return {
          ...prod,
          images: syncedImages,
          mediaItems: nextMedia,
          variants: nextVariants,
          seo: nextSeo
        };
      });
    }

    if (!parsed.cms) {
      const defaultCmsMedia = createDefaultCmsState().mediaAssets;
      for (const extraBannerId of ['med-h2', 'med-h3']) {
        if (!merged.cms.mediaAssets.some((m) => m.id === extraBannerId)) {
          const asset = defaultCmsMedia.find((m) => m.id === extraBannerId);
          if (asset) {
            merged.cms.mediaAssets.push(asset);
            cmsPageHeroMigrated = true;
          }
        }
      }
    }

    const needsSeoDomainMigration =
      parsed.seo_marketing?.primarySiteUrl === 'https://banglaxpress.com' ||
      parsed.seo_marketing?.technicalSeo?.primarySiteUrl === 'https://banglaxpress.com' ||
      (typeof parsed.seo_marketing?.primarySiteUrl === 'string' &&
        parsed.seo_marketing.primarySiteUrl.includes('www.banglaxpress.store')) ||
      (typeof parsed.seo_marketing?.technicalSeo?.robotsTxt === 'string' &&
        parsed.seo_marketing.technicalSeo.robotsTxt.trim() !==
          merged.seo_marketing.technicalSeo.robotsTxt.trim());
    const cmsScheduledMutated = runCmsScheduler(merged.cms);
    const cmsFoldersEnsured = ensureCmsMediaFolders(merged.cms);
    const catalogMediaMigrated = migrateExistingCatalogMediaToLibrary(
      merged.cms,
      merged.custom_products || [],
      merged.collections || []
    );
    const missingPaymentCollections =
      !Array.isArray(parsed.payment_transactions) ||
      !Array.isArray(parsed.payment_webhook_events) ||
      merged.payment_transactions.length !== parsed.payment_transactions.length ||
      merged.payment_webhook_events.length !== parsed.payment_webhook_events.length;
    const reviewsCleanedOrSynced = cleanupDemoReviewsAndSync(merged);
    if (
      ensureAllSuppliersConfigured(merged) ||
      needsSeoDomainMigration ||
      cmsScheduledMutated ||
      cmsFoldersEnsured ||
      cmsNavCleaned ||
      cmsAddressMigrated ||
      cmsAnnouncementMigrated ||
      cmsPageHeroMigrated ||
      webpMediaMigrated ||
      mediaExtracted ||
      catalogMediaMigrated ||
      reviewsCleanedOrSynced ||
      missingPaymentCollections ||
      !parsed.cms ||
      !parsed.footer_config ||
      !Array.isArray(parsed.footer_config.socialLinks)
    ) {
      writeDb(merged);
    }
    inMemoryDbFallback = merged;
    return merged;
  } catch {
    if (!inMemoryDbFallback) {
      inMemoryDbFallback = createDefaultState();
      ensureAllSuppliersConfigured(inMemoryDbFallback);
    }
    return inMemoryDbFallback;
  }
}

export function writeDb(state: DropshipDatabaseState): void {
  inMemoryDbFallback = state;
  dbWriteVersion++;
  try {
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    const tmpFile = `${DB_FILE}.tmp`;
    fs.writeFileSync(tmpFile, JSON.stringify(state, null, 2), 'utf8');
    fs.renameSync(tmpFile, DB_FILE);
    if (fs.existsSync(DB_FILE)) {
      lastFileMtimeMs = fs.statSync(DB_FILE).mtimeMs;
    }
  } catch {
    // Keep in-memory state updated if container filesystem is read-only
  }
}

export function appendAuditLog(
  db: DropshipDatabaseState,
  entry: Omit<IntegrationLogRecord, 'id' | 'timestamp'>
): void {
  db.integration_logs.unshift({
    id: `log-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
    timestamp: new Date().toISOString(),
    ...entry
  });
  if (db.integration_logs.length > 500) {
    db.integration_logs = db.integration_logs.slice(0, 500);
  }
}

export function recomputeConnectionCounters(db: DropshipDatabaseState): void {
  db.supplier_connections = db.supplier_connections.map((conn) => {
    const importedForSupplier = db.imported_products.filter((p) => p.supplierId === conn.supplierId);
    const activeForSupplier = importedForSupplier.filter((p) => p.approvalStatus === 'published');
    const ordersForSupplier = db.supplier_orders.filter((o) => o.supplierId === conn.supplierId);
    return {
      ...conn,
      importedProductsCount: importedForSupplier.length,
      activeProductsCount: activeForSupplier.length,
      supplierOrdersCount: ordersForSupplier.length
    };
  });
}

export function computeAnalyticsOverview(db: DropshipDatabaseState): DropshipAnalyticsOverview {
  const connectedCount = db.supplier_connections.filter(
    (c) => c.connectionStatus === 'connected'
  ).length;
  const totalImported = db.imported_products.length;
  const activePublished = db.imported_products.filter(
    (p) => p.approvalStatus === 'published'
  ).length;
  const outOfStockCount = db.imported_products.filter(
    (p) => p.syncStatus === 'unavailable' || p.availableStock === 0
  ).length;

  const nonCancelledOrders = db.supplier_orders.filter(
    (o) => o.status !== 'cancelled' && o.status !== 'refunded'
  );
  const pendingOrders = db.supplier_orders.filter(
    (o) =>
      o.status === 'pending_supplier_purchase' ||
      o.status === 'awaiting_approval'
  ).length;

  const totalPurchaseCostBDT = nonCancelledOrders.reduce(
    (sum, o) => sum + (Number(o.totalSupplierCostBDT) || 0),
    0
  );
  const totalProfitBDT = nonCancelledOrders.reduce(
    (sum, o) => sum + (Number(o.estimatedGrossProfitBDT) || 0),
    0
  );

  const totalSyncRuns = db.supplier_sync_logs.length;
  const successfulSyncRuns = db.supplier_sync_logs.filter((l) => l.status === 'success').length;
  const syncSuccessRatePercent =
    totalSyncRuns > 0 ? Math.round((successfulSyncRuns / totalSyncRuns) * 1000) / 10 : 100;
  const failedApiRequests = db.integration_logs.filter((l) => l.status === 'error').length;

  const supplierBreakdown = OFFICIAL_SUPPLIERS.map((s) => {
    const imported = db.imported_products.filter((p) => p.supplierId === s.id);
    const published = imported.filter((p) => p.approvalStatus === 'published');
    const orders = nonCancelledOrders.filter((o) => o.supplierId === s.id);
    return {
      supplierId: s.id,
      supplierName: s.name,
      importedCount: imported.length,
      publishedCount: published.length,
      ordersCount: orders.length,
      salesBDT: orders.reduce((sum, o) => sum + (Number(o.bxCustomerTotalBDT) || 0), 0),
      purchaseCostBDT: orders.reduce((sum, o) => sum + (Number(o.totalSupplierCostBDT) || 0), 0),
      estimatedProfitBDT: orders.reduce((sum, o) => sum + (Number(o.estimatedGrossProfitBDT) || 0), 0)
    };
  });

  return {
    totalConnectedSuppliers: connectedCount,
    totalImportedProducts: totalImported,
    activePublishedProducts: activePublished,
    outOfStockOrUnavailableProducts: outOfStockCount,
    totalDropshippingOrders: db.supplier_orders.length,
    pendingSupplierOrders: pendingOrders,
    totalSupplierPurchaseCostBDT: totalPurchaseCostBDT,
    estimatedGrossProfitBDT: totalProfitBDT,
    syncSuccessRatePercent,
    failedApiRequests,
    supplierBreakdown
  };
}

export function buildBootstrapPayload(
  db: DropshipDatabaseState,
  role: AdminRole
): DropshipBootstrapPayload {
  recomputeConnectionCounters(db);
  const rolePerm =
    ROLE_PERMISSIONS_LIST.find((r) => r.role === role) || ROLE_PERMISSIONS_LIST[0];

  const envHasKey = (supplierId: string): { apiKey: boolean; appSecret: boolean; accessToken: boolean } => {
    if (supplierId === 'cjdropshipping') {
      return {
        apiKey: Boolean(process.env.CJ_DROPSHIPPING_API_KEY?.trim()),
        appSecret: false,
        accessToken: false
      };
    }
    if (supplierId === 'aliexpress') {
      return {
        apiKey: Boolean(process.env.ALIEXPRESS_APP_KEY?.trim()),
        appSecret: Boolean(process.env.ALIEXPRESS_APP_SECRET?.trim()),
        accessToken: Boolean(process.env.ALIEXPRESS_ACCESS_TOKEN?.trim())
      };
    }
    if (supplierId === 'alibaba') {
      return {
        apiKey: Boolean(process.env.ALIBABA_APP_KEY?.trim()),
        appSecret: Boolean(process.env.ALIBABA_APP_SECRET?.trim()),
        accessToken: false
      };
    }
    if (supplierId === '1688') {
      return {
        apiKey: Boolean(process.env.ONE688_APP_KEY?.trim()),
        appSecret: Boolean(process.env.ONE688_APP_SECRET?.trim()),
        accessToken: false
      };
    }
    if (supplierId === 'taobao' || supplierId === 'tmall') {
      return {
        apiKey: Boolean(process.env.TAOBAO_TMALL_APP_KEY?.trim()),
        appSecret: Boolean(process.env.TAOBAO_TMALL_APP_SECRET?.trim()),
        accessToken: false
      };
    }
    return { apiKey: false, appSecret: false, accessToken: false };
  };

  const connections = db.supplier_connections.map((conn) => {
    const row = db.supplier_credentials.find((c) => c.supplierId === conn.supplierId);
    const env = envHasKey(conn.supplierId);
    const hasConfiguredKey = Boolean(row?.encryptedApiKey) || env.apiKey;

    if (hasConfiguredKey && conn.connectionStatus !== 'disconnected') {
      conn.connectionStatus = 'connected';
      conn.authStatus = 'oauth_token_active';
      conn.lastError = null;
      return { ...conn };
    }
    return conn;
  });

  const maskedCredentials = rolePerm.canViewCredentialsMeta
    ? db.suppliers.map((s) => {
        const c = db.supplier_credentials.find((row) => row.supplierId === s.id);
        const env = envHasKey(s.id);
        const hasApiKey = Boolean(c?.encryptedApiKey) || env.apiKey;
        const hasAppSecret = Boolean(c?.encryptedAppSecret) || env.appSecret;
        const hasAccessToken = Boolean(c?.encryptedAccessToken) || env.accessToken;

        const decryptedKey = c?.encryptedApiKey ? decryptSecret(c.encryptedApiKey) : '';
        const decryptedSecret = c?.encryptedAppSecret ? decryptSecret(c.encryptedAppSecret) : '';
        const decryptedToken = c?.encryptedAccessToken ? decryptSecret(c.encryptedAccessToken) : '';

        return {
          supplierId: s.id,
          hasApiKey,
          hasAppSecret,
          hasAccessToken,
          maskedApiKey: hasApiKey ? maskSecret(decryptedKey || 'ENV-SECURED-KEY') : '',
          maskedAppSecret: hasAppSecret ? maskSecret(decryptedSecret || 'ENV-SECURED-SECRET') : '',
          maskedAccessToken: hasAccessToken ? maskSecret(decryptedToken || 'ENV-SECURED-TOKEN') : '',
          partnerGatewayUrl:
            c?.partnerGatewayUrl ||
            (s.id === 'aliexpress' ? process.env.ALIEXPRESS_PARTNER_GATEWAY_URL?.trim() : undefined) ||
            undefined,
          accountId: c?.accountId || undefined,
          tokenExpiresAt: c?.tokenExpiresAt || null,
          updatedAt: c?.updatedAt || new Date().toISOString(),
          updatedBy: c?.updatedBy || (env.apiKey ? 'Backend Environment (.env)' : 'Not Configured')
        };
      })
    : [];

  return {
    suppliers: db.suppliers,
    connections,
    credentials: maskedCredentials,
    importedProducts: db.imported_products,
    priceHistory: db.supplier_price_history.slice(0, 100),
    inventoryHistory: db.supplier_inventory_history.slice(0, 100),
    syncLogs: db.supplier_sync_logs.slice(0, 100),
    supplierOrders: db.supplier_orders,
    shipments: db.supplier_shipments,
    exchangeRates: db.exchange_rates,
    pricingRules: db.pricing_rules,
    integrationLogs: db.integration_logs.slice(0, 150),
    analytics: computeAnalyticsOverview(db),
    roles: ROLE_PERMISSIONS_LIST
  };
}

