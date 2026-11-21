import type { DropshipPlatform } from '../types.ts';

export type SupplierCurrency = 'CNY' | 'USD' | 'BDT';

export type AdminRole =
  | 'super_admin'
  | 'product_manager'
  | 'inventory_manager'
  | 'order_manager'
  | 'finance_manager';

export interface RolePermissions {
  role: AdminRole;
  label: string;
  description: string;
  canManageConnections: boolean;
  canImportAndEditProducts: boolean;
  canPublishProducts: boolean;
  canSyncInventory: boolean;
  canManageOrders: boolean;
  canManagePricingAndFinance: boolean;
  canViewCredentialsMeta: boolean;
}

export type ConnectionStatus =
  | 'disconnected'
  | 'credentials_required'
  | 'connected'
  | 'error'
  | 'rate_limited';

export type AuthStatus =
  | 'unauthenticated'
  | 'api_key_configured'
  | 'oauth_token_active'
  | 'token_expired'
  | 'partner_approval_required';

export type ApiAvailability =
  | 'official_open_api'
  | 'official_partner_approval_required'
  | 'authorized_third_party_gateway';

export interface SupplierCapabilities {
  urlImport: boolean;
  idImport: boolean;
  keywordSearch: boolean;
  bulkFeed: boolean;
  livePriceSync: boolean;
  liveStockSync: boolean;
  variantSync: boolean;
  autoOrderSubmit: boolean;
  autoTrackingSync: boolean;
  supportedSyncIntervals: SyncIntervalOption[];
}

export type SyncIntervalOption = 'manual' | '15m' | '30m' | '1h' | '6h' | '12h' | '24h';

export interface SupplierRecord {
  id: DropshipPlatform;
  code: string;
  name: string;
  domain: string;
  region: string;
  defaultCurrency: 'USD' | 'CNY';
  logoText: string;
  accentColor: string;
  apiAvailability: ApiAvailability;
  developerPortalUrl: string;
  accountRequirements: string;
  requiredCredentialFields: Array<{
    key: 'apiKey' | 'appSecret' | 'accessToken' | 'partnerGatewayUrl' | 'accountId';
    label: string;
    placeholder: string;
    secret: boolean;
    required: boolean;
    helperText?: string;
  }>;
  rateLimitNote: string;
  capabilities: SupplierCapabilities;
}

export interface SupplierConnection {
  supplierId: DropshipPlatform;
  connectionStatus: ConnectionStatus;
  authStatus: AuthStatus;
  integrationProviderMode: 'official_api' | 'authorized_gateway' | 'manual_workflow';
  lastSyncAt: string | null;
  lastTestedAt: string | null;
  lastError: string | null;
  accountTier?: string;
  warehouseLocation?: string;
  defaultShippingMethod?: string;
  syncInterval: SyncIntervalOption;
  autoSyncEnabled: boolean;
  nextScheduledSyncAt: string | null;
  importedProductsCount: number;
  activeProductsCount: number;
  supplierOrdersCount: number;
}

export interface SupplierCredentialMasked {
  supplierId: DropshipPlatform;
  hasApiKey: boolean;
  hasAppSecret: boolean;
  hasAccessToken: boolean;
  maskedApiKey?: string;
  maskedAppSecret?: string;
  maskedAccessToken?: string;
  partnerGatewayUrl?: string;
  accountId?: string;
  tokenExpiresAt?: string | null;
  updatedAt: string;
  updatedBy: string;
}

export interface SupplierProductVariantRecord {
  id: string;
  supplierProductId: string;
  supplierVariantId: string;
  sku: string;
  title: string;
  options: Record<string, string>;
  supplierPrice: number;
  currency: SupplierCurrency;
  stockQty: number | null;
  stockConfirmed: boolean;
  image?: string;
  bxVariantId?: string;
}

export interface SupplierProductRecord {
  id: string;
  supplierId: DropshipPlatform;
  supplierName: string;
  supplierProductId: string;
  supplierProductUrl: string;
  title: string;
  originalTitle?: string;
  description: string;
  images: string[];
  videoUrl?: string;
  sku: string;
  originalPrice: number;
  currency: SupplierCurrency;
  availableStock: number | null;
  stockConfirmed: boolean;
  moq: number | null;
  weightGrams: number | null;
  dimensionsCm: string | null;
  processingTime: string | null;
  estimatedDelivery: string | null;
  shippingCostEstimated: number | null;
  shippingCostCurrency: SupplierCurrency;
  supplierRating: string | null;
  specifications: Record<string, string>;
  variants: SupplierProductVariantRecord[];
  dataSource: 'official_api' | 'authorized_gateway' | 'manual_entry';
  retrievedAt: string;
  isAvailable: boolean;
}

export type PublishingWorkflowStatus = 'draft' | 'pending_approval' | 'published';

export type PricingPreset = 'fixed_markup' | 'percentage_markup' | 'cost_plus_profit' | 'custom';

export interface BangladeshPricingBreakdown {
  supplierPrice: number;
  supplierCurrency: SupplierCurrency;
  exchangeRateUsed: number;
  exchangeRateUpdatedAt: string;
  convertedCostBDT: number;
  internationalShippingBDT: number;
  domesticLogisticsBDT: number;
  customsDutyBDT: number;
  paymentProcessingFeeBDT: number;
  operationalCostBDT: number;
  estimatedLandedCostBDT: number;
  additionalCostsBDT: number;
  costBasisLabel: 'confirmed_api' | 'estimated_configured_rules';
  calculatedSellingPriceBDT: number;
  manualOverridePriceBDT: number | null;
  finalSellingPriceBDT: number;
  promotionalCompareAtBDT: number;
  expectedProfitBDT: number;
  profitMarginPercent: number;
  belowMinimumMargin: boolean;
}

export type FulfilmentModel = 'traditional_dropshipping' | 'sourcing_local_fulfilment';

export interface ImportedProductRecord {
  id: string;
  bxProductId: string | null;
  supplierProductRecordId: string;
  supplierId: DropshipPlatform;
  supplierProductId: string;
  supplierProductUrl: string;
  title: string;
  banglaTitle?: string;
  description: string;
  banglaDescription?: string;
  shortDescription: string;
  seoMetaTitle?: string;
  seoMetaDescription?: string;
  faqs: Array<{ id: string; question: string; answer: string }>;
  specifications: Record<string, string>;
  category: string;
  brand: string;
  sku: string;
  images: string[];
  thumbnailUrl: string;
  videoUrl?: string;
  tags: string[];
  variants: SupplierProductVariantRecord[];
  approvalStatus: PublishingWorkflowStatus;
  fulfilmentMethod?: FulfilmentModel;
  forwardingAgentName?: string;
  pricingPreset: PricingPreset;
  lockSellingPrice: boolean;
  pricing: BangladeshPricingBreakdown;
  stockPreference: 'sync_with_supplier' | 'manual_override';
  manualStockCount?: number;
  availableStock: number | null;
  syncStatus: 'never_synced' | 'synced' | 'sync_error' | 'unavailable';
  lastSyncedAt: string | null;
  syncErrorMessage?: string | null;
  createdAt: string;
  updatedAt: string;
  publishedAt: string | null;
  approvedBy?: string | null;
}

export interface ExchangeRateRecord {
  currency: 'USD' | 'CNY';
  rateToBDT: number;
  source: 'manual_admin' | 'fx_feed';
  updatedAt: string;
  updatedBy: string;
}

export interface PricingRuleRecord {
  id: string;
  name: string;
  scope: 'global' | 'supplier' | 'category';
  supplierId?: DropshipPlatform;
  category?: string;
  preset: PricingPreset;
  markupPercent: number;
  fixedMarkupBDT: number;
  targetProfitBDT: number;
  internationalShippingPerUnitBDT: number;
  domesticLogisticsBDT: number;
  customsDutyPercent: number;
  paymentProcessingPercent: number;
  operationalCostBDT: number;
  minimumProfitMarginPercent: number;
  roundToNearestBDT: 1 | 10 | 50 | 90;
  compareAtMultiplier: number;
  isActive: boolean;
  updatedAt: string;
}

export interface SupplierPriceHistory {
  id: string;
  importedProductId: string;
  supplierId: DropshipPlatform;
  previousPrice: number;
  currentPrice: number;
  currency: SupplierCurrency;
  bxPreviousSellingPrice: number;
  bxNewSellingPrice: number;
  priceUpdatedInStore: boolean;
  reason: string;
  recordedAt: string;
}

export interface SupplierInventoryHistory {
  id: string;
  importedProductId: string;
  supplierId: DropshipPlatform;
  previousStock: number | null;
  currentStock: number | null;
  becameUnavailable: boolean;
  recordedAt: string;
}

export interface SupplierSyncLog {
  id: string;
  supplierId: DropshipPlatform;
  trigger: 'manual' | 'scheduled';
  status: 'success' | 'partial' | 'failed';
  productsChecked: number;
  productsUpdated: number;
  unavailableDetected: number;
  errorCount: number;
  durationMs: number;
  message: string;
  startedAt: string;
  finishedAt: string;
}

export type SupplierOrderWorkflowStatus =
  | 'pending_supplier_purchase'
  | 'awaiting_approval'
  | 'supplier_order_submitted'
  | 'supplier_processing'
  | 'shipped'
  | 'in_transit'
  | 'delivered'
  | 'cancelled'
  | 'refund_requested'
  | 'refunded';

export interface SupplierOrderItemRecord {
  id: string;
  supplierOrderId: string;
  importedProductId: string;
  bxProductId: string;
  supplierProductId: string;
  supplierVariantId?: string;
  sku: string;
  productName: string;
  variantLabel?: string;
  image?: string;
  quantity: number;
  supplierUnitPrice: number;
  supplierCurrency: SupplierCurrency;
  convertedUnitCostBDT: number;
  bxSellingUnitPriceBDT: number;
}

export interface SupplierOrderRecord {
  id: string;
  bxOrderId: string;
  customerName: string;
  shippingCityDistrict: string;
  supplierId: DropshipPlatform;
  supplierName: string;
  externalSupplierOrderId: string | null;
  status: SupplierOrderWorkflowStatus;
  submissionMode: 'api_supported' | 'manual_purchasing_required';
  supplierSubtotal: number;
  supplierShippingFee: number;
  supplierCurrency: SupplierCurrency;
  exchangeRateUsed: number;
  totalSupplierCostBDT: number;
  bxCustomerTotalBDT: number;
  estimatedGrossProfitBDT: number;
  items: SupplierOrderItemRecord[];
  approvedBy: string | null;
  approvedAt: string | null;
  submittedAt: string | null;
  notes?: string;
  lastError?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface SupplierTrackingEventRecord {
  id: string;
  shipmentId: string;
  timestamp: string;
  location: string;
  statusLabel: string;
  description: string;
  source: 'supplier_api' | 'manual_entry';
}

export interface SupplierShipmentRecord {
  id: string;
  supplierOrderId: string;
  bxOrderId: string;
  externalSupplierOrderId: string | null;
  supplierId: DropshipPlatform;
  supplierName: string;
  trackingNumber: string;
  courierName: string;
  shippingMethod: string;
  dispatchDate: string | null;
  estimatedArrival: string | null;
  currentStatus: 'label_created' | 'picked_up' | 'in_transit' | 'customs_clearance' | 'out_for_delivery' | 'delivered' | 'exception';
  trackingSource: 'supplier_api' | 'manual_entry';
  events: SupplierTrackingEventRecord[];
  updatedAt: string;
}

export interface IntegrationLogRecord {
  id: string;
  timestamp: string;
  actor: string;
  actorRole: AdminRole;
  supplierId?: DropshipPlatform;
  action: string;
  category: 'auth' | 'import' | 'publish' | 'pricing' | 'sync' | 'order' | 'tracking' | 'ai' | 'security';
  status: 'success' | 'warning' | 'error';
  details: string;
}

export interface DropshipAnalyticsOverview {
  totalConnectedSuppliers: number;
  totalImportedProducts: number;
  activePublishedProducts: number;
  outOfStockOrUnavailableProducts: number;
  totalDropshippingOrders: number;
  pendingSupplierOrders: number;
  totalSupplierPurchaseCostBDT: number;
  estimatedGrossProfitBDT: number;
  syncSuccessRatePercent: number;
  failedApiRequests: number;
  supplierBreakdown: Array<{
    supplierId: DropshipPlatform;
    supplierName: string;
    importedCount: number;
    publishedCount: number;
    ordersCount: number;
    salesBDT: number;
    purchaseCostBDT: number;
    estimatedProfitBDT: number;
  }>;
}

export interface DropshipBootstrapPayload {
  suppliers: SupplierRecord[];
  connections: SupplierConnection[];
  credentials: SupplierCredentialMasked[];
  importedProducts: ImportedProductRecord[];
  priceHistory: SupplierPriceHistory[];
  inventoryHistory: SupplierInventoryHistory[];
  syncLogs: SupplierSyncLog[];
  supplierOrders: SupplierOrderRecord[];
  shipments: SupplierShipmentRecord[];
  exchangeRates: ExchangeRateRecord[];
  pricingRules: PricingRuleRecord[];
  integrationLogs: IntegrationLogRecord[];
  analytics: DropshipAnalyticsOverview;
  roles: RolePermissions[];
}
