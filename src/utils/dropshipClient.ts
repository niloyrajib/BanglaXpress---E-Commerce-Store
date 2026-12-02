import { DropshipPlatform, Order } from '../types';
import {
  AdminRole,
  BangladeshPricingBreakdown,
  DropshipBootstrapPayload,
  ExchangeRateRecord,
  ImportedProductRecord,
  PricingPreset,
  PricingRuleRecord,
  SupplierProductRecord,
  SyncIntervalOption
} from '../types/dropship';

import { adminFetch, getAdminProfile } from './adminAuth';

const ROLE_STORAGE_KEY = 'bx_dropship_active_role';

export function getStoredAdminRole(): AdminRole {
  try {
    const val = localStorage.getItem(ROLE_STORAGE_KEY) as AdminRole | null;
    if (val) return val;
  } catch {
    // ignore
  }
  return 'super_admin';
}

export function setStoredAdminRole(role: AdminRole): void {
  try {
    localStorage.setItem(ROLE_STORAGE_KEY, role);
  } catch {
    // ignore
  }
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  actorName?: string,
  roleOverride?: AdminRole
): Promise<T> {
  const role = roleOverride || getStoredAdminRole();
  const profile = getAdminProfile();
  const resolvedActor = actorName || profile?.displayName || profile?.username || 'AdminBX';
  const res = await adminFetch(url, {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      'x-admin-role': role,
      'x-admin-user': resolvedActor,
      ...(options.headers || {})
    }
  });
  const rawText = await res.text().catch(() => '');
  let data: any = {};
  if (rawText) {
    const trimmed = rawText.trim();
    if (!trimmed.startsWith('<')) {
      try {
        data = JSON.parse(trimmed);
      } catch {
        data = {};
      }
    }
  }
  if (!res.ok) {
    throw new Error(
      data?.error ||
        (res.status >= 500
          ? `Supplier API service error (HTTP ${res.status}). Your admin session remains active—please try again.`
          : `Request failed (HTTP ${res.status})`)
    );
  }
  return data as T;
}

export const dropshipApi = {
  bootstrap: (role?: AdminRole) =>
    apiRequest<DropshipBootstrapPayload>('/api/dropship/bootstrap', { method: 'GET' }, 'AdminBX', role),

  revealCredentials: (supplierId: DropshipPlatform) =>
    apiRequest<{
      supplierId: DropshipPlatform;
      apiKey: string;
      appSecret: string;
      accessToken: string;
      partnerGatewayUrl: string;
      accountId: string;
    }>(`/api/dropship/credentials/${supplierId}/reveal`, { method: 'GET' }),

  saveCredentials: (
    supplierId: DropshipPlatform,
    creds: {
      apiKey?: string;
      appSecret?: string;
      accessToken?: string;
      partnerGatewayUrl?: string;
      accountId?: string;
      name?: string;
      domain?: string;
      region?: string;
      defaultCurrency?: 'USD' | 'CNY';
      apiAvailability?:
        | 'official_open_api'
        | 'official_partner_approval_required'
        | 'authorized_third_party_gateway';
      developerPortalUrl?: string;
      accountRequirements?: string;
      rateLimitNote?: string;
      integrationProviderMode?: 'official_api' | 'authorized_gateway' | 'manual_workflow';
      accountTier?: string;
      warehouseLocation?: string;
      defaultShippingMethod?: string;
      syncInterval?: SyncIntervalOption;
      autoSyncEnabled?: boolean;
      exchangeRateToBDT?: number;
    }
  ) =>
    apiRequest<{
      success: boolean;
      testResult?: {
        connected: boolean;
        connectionStatus: string;
        authStatus: string;
        message: string;
        latencyMs: number;
      };
      bootstrap: DropshipBootstrapPayload;
    }>(
      `/api/dropship/credentials/${supplierId}`,
      { method: 'POST', body: JSON.stringify(creds) }
    ),

  testConnection: (supplierId: DropshipPlatform) =>
    apiRequest<{
      testResult: {
        connected: boolean;
        connectionStatus: string;
        authStatus: string;
        message: string;
        latencyMs: number;
      };
      bootstrap: DropshipBootstrapPayload;
    }>(`/api/dropship/connections/${supplierId}/test`, { method: 'POST' }),

  disconnectSupplier: (supplierId: DropshipPlatform, clearSecrets = false) =>
    apiRequest<{ bootstrap: DropshipBootstrapPayload }>(
      `/api/dropship/connections/${supplierId}/disconnect`,
      { method: 'POST', body: JSON.stringify({ clearSecrets }) }
    ),

  getAliExpressOAuthUrl: (redirectUri?: string) =>
    apiRequest<{ authorizeUrl: string; redirectUri: string; clientId: string }>(
      `/api/dropship/aliexpress/oauth-url${
        redirectUri ? `?redirectUri=${encodeURIComponent(redirectUri)}` : ''
      }`,
      { method: 'GET' }
    ),

  exchangeAliExpressOAuthCode: (codeOrCallbackUrl: string) =>
    apiRequest<{
      success: boolean;
      accountId?: string;
      tokenExpiresAt?: string | null;
      bootstrap: DropshipBootstrapPayload;
    }>('/api/dropship/aliexpress/oauth-exchange', {
      method: 'POST',
      body: JSON.stringify({ code: codeOrCallbackUrl })
    }),

  previewImport: (payload: {
    url?: string;
    supplierProductId?: string;
    supplierId?: DropshipPlatform;
  }) =>
    apiRequest<{
      supplierProduct: SupplierProductRecord;
      pricingPreview: BangladeshPricingBreakdown;
      detectedPlatform: DropshipPlatform;
    }>('/api/dropship/import/preview', { method: 'POST', body: JSON.stringify(payload) }),

  searchSupplierCatalog: (payload: {
    supplierId: DropshipPlatform;
    query: string;
    category?: string;
    page?: number;
    pageSize?: number;
  }) =>
    apiRequest<{
      results: Array<{
        supplierProduct: SupplierProductRecord;
        pricingPreview: BangladeshPricingBreakdown;
      }>;
      total: number;
      page: number;
      pageSize: number;
    }>('/api/dropship/import/search', { method: 'POST', body: JSON.stringify(payload) }),

  commitImport: (payload: {
    supplierProduct: SupplierProductRecord;
    category?: string;
    brand?: string;
    approvalStatus?: 'draft' | 'pending_approval';
    pricingPreset?: PricingPreset;
    manualOverridePriceBDT?: number | null;
  }) =>
    apiRequest<{
      importedProduct: ImportedProductRecord;
      bootstrap: DropshipBootstrapPayload;
    }>('/api/dropship/import/commit', { method: 'POST', body: JSON.stringify(payload) }),

  bulkImport: (payload: {
    items: Array<{ url?: string; supplierProductId?: string; supplierId?: DropshipPlatform }>;
    defaultCategory?: string;
  }) =>
    apiRequest<{
      report: Array<{
        input: string;
        supplierId: string;
        status: 'imported' | 'error';
        importedProductId?: string;
        title?: string;
        error?: string;
      }>;
      bootstrap: DropshipBootstrapPayload;
    }>('/api/dropship/import/bulk', { method: 'POST', body: JSON.stringify(payload) }),

  updateImportedProduct: (id: string, patch: Partial<ImportedProductRecord> & { manualOverridePriceBDT?: number | null }) =>
    apiRequest<{
      importedProduct: ImportedProductRecord;
      bootstrap: DropshipBootstrapPayload;
    }>(`/api/dropship/imported/${id}`, { method: 'PATCH', body: JSON.stringify(patch) }),

  deleteImportedProduct: (id: string) =>
    apiRequest<{ bootstrap: DropshipBootstrapPayload }>(
      `/api/dropship/imported/${id}`,
      { method: 'DELETE' }
    ),

  updateExchangeRates: (usdRate: number, cnyRate: number) =>
    apiRequest<{ bootstrap: DropshipBootstrapPayload }>(
      '/api/dropship/pricing/rates',
      { method: 'POST', body: JSON.stringify({ usdRate, cnyRate }) }
    ),

  savePricingRule: (rule: Partial<PricingRuleRecord>) =>
    apiRequest<{ rule: PricingRuleRecord; bootstrap: DropshipBootstrapPayload }>(
      '/api/dropship/pricing/rules',
      { method: 'POST', body: JSON.stringify(rule) }
    ),

  recalculateAllPrices: () =>
    apiRequest<{ updatedCount: number; bootstrap: DropshipBootstrapPayload }>(
      '/api/dropship/pricing/recalculate-all',
      { method: 'POST' }
    ),

  runSyncNow: (supplierId: DropshipPlatform) =>
    apiRequest<{ syncLog: any; bootstrap: DropshipBootstrapPayload }>(
      '/api/dropship/sync/run',
      { method: 'POST', body: JSON.stringify({ supplierId }) }
    ),

  updateSyncSchedule: (
    supplierId: DropshipPlatform,
    syncInterval: SyncIntervalOption,
    autoSyncEnabled: boolean
  ) =>
    apiRequest<{ bootstrap: DropshipBootstrapPayload }>(
      '/api/dropship/sync/schedule',
      { method: 'POST', body: JSON.stringify({ supplierId, syncInterval, autoSyncEnabled }) }
    ),

  syncStoreOrdersToQueue: (storeOrders: Order[]) =>
    apiRequest<{ createdCount: number; bootstrap: DropshipBootstrapPayload }>(
      '/api/dropship/orders/from-store',
      { method: 'POST', body: JSON.stringify({ storeOrders }) }
    ),

  approveAndSubmitOrder: (
    supplierOrderId: string,
    payload: {
      mode: 'api' | 'manual';
      manualExternalOrderId?: string;
      shippingAddress?: { customerName: string; phone: string; address: string; city: string };
      notes?: string;
    }
  ) =>
    apiRequest<{ supplierOrder: any; submitResult?: any; bootstrap: DropshipBootstrapPayload }>(
      `/api/dropship/orders/${supplierOrderId}/approve-and-submit`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  updateSupplierOrderStatus: (
    supplierOrderId: string,
    patch: { status?: string; externalSupplierOrderId?: string; notes?: string }
  ) =>
    apiRequest<{ supplierOrder: any; bootstrap: DropshipBootstrapPayload }>(
      `/api/dropship/orders/${supplierOrderId}`,
      { method: 'PATCH', body: JSON.stringify(patch) }
    ),

  saveTrackingInfo: (
    supplierOrderId: string,
    payload: {
      trackingNumber: string;
      courierName: string;
      shippingMethod: string;
      dispatchDate?: string;
      estimatedArrival?: string | null;
      currentStatus?: string;
      eventLocation?: string;
      eventDescription?: string;
    }
  ) =>
    apiRequest<{ bootstrap: DropshipBootstrapPayload }>(
      `/api/dropship/shipments/${supplierOrderId}/tracking`,
      { method: 'POST', body: JSON.stringify(payload) }
    ),

  refreshLiveTracking: (supplierOrderId: string) =>
    apiRequest<{ shipment: any; bootstrap: DropshipBootstrapPayload }>(
      `/api/dropship/shipments/${supplierOrderId}/refresh`,
      { method: 'POST' }
    ),

  runAiAssist: (payload: {
    task: 'full_enrichment' | 'translate_bn' | 'seo_only' | 'faqs_only';
    targetLanguage?: 'en' | 'bn' | 'both';
    supplierName: string;
    supplierTitle: string;
    supplierDescription: string;
    specifications: Record<string, string>;
    currency: string;
    supplierPrice: number;
  }) =>
    apiRequest<{
      suggestedTitleEn: string;
      suggestedTitleBn: string;
      shortDescriptionEn: string;
      seoDescriptionEn: string;
      banglaDescription: string;
      summarizedSpecifications: Record<string, string>;
      suggestedCategory: string;
      suggestedTags: string[];
      seoMetaTitle: string;
      seoMetaDescription: string;
      faqs: Array<{ question: string; answer: string }>;
      modelUsed: string;
    }>('/api/dropship/ai/assist', { method: 'POST', body: JSON.stringify(payload) })
};

export function previewBangladeshPricingClient(params: {
  supplierPrice: number;
  supplierCurrency: 'USD' | 'CNY' | 'BDT';
  rule: PricingRuleRecord;
  rates: ExchangeRateRecord[];
  presetOverride?: PricingPreset;
  manualOverridePriceBDT?: number | null;
}): BangladeshPricingBreakdown {
  const { supplierPrice, supplierCurrency, rule, rates, presetOverride, manualOverridePriceBDT = null } = params;
  const fxRow = rates.find((r) => r.currency === supplierCurrency);
  const fxRate = supplierCurrency === 'BDT' ? 1 : fxRow?.rateToBDT || (supplierCurrency === 'USD' ? 125 : 17.2);
  const convertedCostBDT = Math.round(supplierPrice * fxRate);
  const customsDutyBDT = Math.round((convertedCostBDT * rule.customsDutyPercent) / 100);
  const baseLanded =
    convertedCostBDT +
    rule.internationalShippingPerUnitBDT +
    rule.domesticLogisticsBDT +
    customsDutyBDT +
    rule.operationalCostBDT;

  const preset = presetOverride || rule.preset;
  let preFee = baseLanded;
  if (preset === 'fixed_markup') preFee = baseLanded + rule.fixedMarkupBDT;
  else if (preset === 'percentage_markup') preFee = baseLanded * (1 + rule.markupPercent / 100);
  else if (preset === 'cost_plus_profit') preFee = baseLanded + rule.targetProfitBDT;
  else preFee = baseLanded * (1 + rule.markupPercent / 100) + rule.fixedMarkupBDT;

  const gatewayFactor = Math.max(0.05, 1 - rule.paymentProcessingPercent / 100);
  const raw = preFee / gatewayFactor;
  const roundTo = rule.roundToNearestBDT;
  const roundFn = (val: number) =>
    roundTo === 50
      ? Math.max(50, Math.round(val / 50) * 50)
      : roundTo === 90
      ? Math.max(90, Math.floor(val / 100) * 100 + 90)
      : roundTo === 10
      ? Math.max(10, Math.round(val / 10) * 10)
      : Math.max(1, Math.round(val));

  const calculatedSellingPriceBDT = roundFn(raw);
  const finalSellingPriceBDT =
    manualOverridePriceBDT !== null && manualOverridePriceBDT > 0
      ? Math.round(manualOverridePriceBDT)
      : calculatedSellingPriceBDT;
  const paymentProcessingFeeBDT = Math.round(
    (finalSellingPriceBDT * rule.paymentProcessingPercent) / 100
  );
  const additionalCostsBDT =
    rule.internationalShippingPerUnitBDT +
    rule.domesticLogisticsBDT +
    customsDutyBDT +
    paymentProcessingFeeBDT +
    rule.operationalCostBDT;
  const estimatedLandedCostBDT = convertedCostBDT + additionalCostsBDT;
  const expectedProfitBDT = finalSellingPriceBDT - estimatedLandedCostBDT;
  const profitMarginPercent =
    finalSellingPriceBDT > 0
      ? Math.round((expectedProfitBDT / finalSellingPriceBDT) * 1000) / 10
      : 0;

  return {
    supplierPrice,
    supplierCurrency,
    exchangeRateUsed: fxRate,
    exchangeRateUpdatedAt: fxRow?.updatedAt || new Date().toISOString(),
    convertedCostBDT,
    internationalShippingBDT: rule.internationalShippingPerUnitBDT,
    domesticLogisticsBDT: rule.domesticLogisticsBDT,
    customsDutyBDT,
    paymentProcessingFeeBDT,
    operationalCostBDT: rule.operationalCostBDT,
    estimatedLandedCostBDT,
    additionalCostsBDT,
    costBasisLabel: 'estimated_configured_rules',
    calculatedSellingPriceBDT,
    manualOverridePriceBDT,
    finalSellingPriceBDT,
    promotionalCompareAtBDT: roundFn(finalSellingPriceBDT * Math.max(1.05, rule.compareAtMultiplier)),
    expectedProfitBDT,
    profitMarginPercent,
    belowMinimumMargin: profitMarginPercent < rule.minimumProfitMarginPercent
  };
}
