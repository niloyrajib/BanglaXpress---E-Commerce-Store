import { adminFetch } from './adminAuth';

export interface CourierIntegrationConfig {
  id: 'steadfast' | 'pathao' | 'redx' | 'carrybee' | 'paperfly';
  name: string;
  tagline: string;
  badge: string;
  bgColor: string;
  configured: boolean;
  isSandbox?: boolean;
  apiKey: string;
  secretKey: string;
  email: string;
  password: string;
  baseUrl?: string;
  storeId?: string;
  webhookCallbackUrl: string;
  webhookAuthToken: string;
  autoConsignment: boolean;
  lastTestedAt?: string;
  lastTestStatus?: 'ok' | 'error' | null;
  lastTestMessage?: string;
  webhookEvents: {
    parcelDelivered: boolean;
    parcelCancelled: boolean;
    parcelReturned: boolean;
    statusChanged: boolean;
  };
  defaultSettings: {
    storeName: string;
    pickupThana: string;
    pickupDistrict: string;
    defaultWeightKg: number;
    defaultDeliveryType: 'regular' | 'express';
  };
}

export interface CourierDocumentSettings {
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
  updatedAt?: string;
}

export interface CustomerCourierFraudHistory {
  phone: string;
  totalParcels: number;
  delivered: number;
  cancelled: number;
  inProgress?: number;
  ratio: number;
  status: 'SAFE' | 'MODERATE' | 'HIGH_RISK' | 'NO_DATA';
  note?: string;
  checkedAt?: string;
  dataSource?: string;
  configuredExternalApis?: string[];
  breakdown: {
    courierId: 'steadfast' | 'pathao' | 'redx' | 'carrybee' | 'paperfly';
    courierName: string;
    apiConfigured?: boolean;
    totalParcels: number;
    delivered: number;
    cancelled: number;
    ratio: number;
  }[];
  recentOrders?: Array<{
    id: string;
    createdAt: string;
    total: number;
    status: string;
    courierName: string;
  }>;
}

const STORAGE_KEY_COURIER_CONFIGS = 'bx_courier_integration_configs_v2';

export const INITIAL_COURIER_CONFIGS: CourierIntegrationConfig[] = [
  {
    id: 'steadfast',
    name: 'SteadFast',
    tagline: 'Fast and reliable delivery service across Bangladesh.',
    badge: 'Not Configured',
    bgColor: '#edf5fd',
    configured: false,
    isSandbox: false,
    apiKey: '',
    secretKey: '',
    email: '',
    password: '',
    baseUrl: 'https://portal.packzy.com/api/v1',
    webhookCallbackUrl: 'https://banglaxpress.store/api/webhooks/courier/steadfast',
    webhookAuthToken: '',
    autoConsignment: false,
    webhookEvents: {
      parcelDelivered: true,
      parcelCancelled: true,
      parcelReturned: true,
      statusChanged: true
    },
    defaultSettings: {
      storeName: 'BanglaXpress Central',
      pickupThana: 'Rampura',
      pickupDistrict: 'Dhaka',
      defaultWeightKg: 0.5,
      defaultDeliveryType: 'regular'
    }
  },
  {
    id: 'pathao',
    name: 'Pathao',
    tagline: 'On-demand logistics and delivery platform in Bangladesh.',
    badge: 'Not Configured',
    bgColor: '#ffffff',
    configured: false,
    isSandbox: false,
    apiKey: '',
    secretKey: '',
    email: '',
    password: '',
    baseUrl: 'https://api-hermes.pathao.com',
    webhookCallbackUrl: 'https://banglaxpress.store/api/webhooks/courier/pathao',
    webhookAuthToken: '',
    autoConsignment: false,
    webhookEvents: {
      parcelDelivered: true,
      parcelCancelled: true,
      parcelReturned: true,
      statusChanged: true
    },
    defaultSettings: {
      storeName: 'BanglaXpress Hub',
      pickupThana: 'Banasree',
      pickupDistrict: 'Dhaka',
      defaultWeightKg: 1,
      defaultDeliveryType: 'express'
    }
  },
  {
    id: 'redx',
    name: 'RedX',
    tagline: 'Smart logistics solution for e-commerce businesses.',
    badge: 'Not Configured',
    bgColor: '#e31b23',
    configured: false,
    isSandbox: false,
    apiKey: '',
    secretKey: '',
    email: '',
    password: '',
    baseUrl: 'https://openapi.redx.com.bd/v1.0.0-beta',
    webhookCallbackUrl: 'https://banglaxpress.store/api/webhooks/courier/redx',
    webhookAuthToken: '',
    autoConsignment: false,
    webhookEvents: {
      parcelDelivered: true,
      parcelCancelled: true,
      parcelReturned: true,
      statusChanged: false
    },
    defaultSettings: {
      storeName: 'BanglaXpress RedX Dispatch',
      pickupThana: 'Rampura',
      pickupDistrict: 'Dhaka',
      defaultWeightKg: 0.5,
      defaultDeliveryType: 'regular'
    }
  },
  {
    id: 'carrybee',
    name: 'CarryBee',
    tagline: 'Efficient courier service for your business needs.',
    badge: 'Not Configured',
    bgColor: '#fbbd08',
    configured: false,
    isSandbox: false,
    apiKey: '',
    secretKey: '',
    email: '',
    password: '',
    baseUrl: 'https://api.carrybee.com.bd/v1',
    webhookCallbackUrl: 'https://banglaxpress.store/api/webhooks/courier/carrybee',
    webhookAuthToken: '',
    autoConsignment: false,
    webhookEvents: {
      parcelDelivered: true,
      parcelCancelled: true,
      parcelReturned: true,
      statusChanged: true
    },
    defaultSettings: {
      storeName: 'BanglaXpress CarryBee',
      pickupThana: 'East Rampura',
      pickupDistrict: 'Dhaka',
      defaultWeightKg: 0.5,
      defaultDeliveryType: 'regular'
    }
  }
];

interface ServerCourierRow {
  id: 'steadfast' | 'pathao' | 'redx' | 'carrybee';
  name: string;
  enabled: boolean;
  isSandbox: boolean;
  webhookUrl: string;
  webhookSecret: string;
  hasWebhookSecret: boolean;
  fields: Record<string, string>;
  secretFields: Record<string, string>;
  hasSecrets: Record<string, boolean>;
  lastTestedAt?: string;
  lastTestStatus?: 'ok' | 'error' | null;
  lastTestMessage?: string;
}

function mapServerCourierToUi(srv: ServerCourierRow): CourierIntegrationConfig {
  const base =
    INITIAL_COURIER_CONFIGS.find((c) => c.id === srv.id) || INITIAL_COURIER_CONFIGS[0];
  const hasAnyKey = Object.values(srv.hasSecrets || {}).some(Boolean);
  return {
    ...base,
    id: srv.id,
    name: srv.name || base.name,
    configured: Boolean(srv.enabled || hasAnyKey),
    badge: srv.enabled ? 'Connected' : hasAnyKey ? 'Configured (Paused)' : 'Not Configured',
    isSandbox: srv.isSandbox,
    apiKey: srv.secretFields.apiKey || srv.secretFields.clientId || srv.secretFields.apiToken || '',
    secretKey: srv.secretFields.secretKey || srv.secretFields.clientSecret || '',
    email: srv.fields.username || '',
    password: srv.secretFields.password || '',
    baseUrl: srv.fields.baseUrl || base.baseUrl,
    storeId: srv.fields.storeId || srv.fields.pickupStoreId || '',
    webhookCallbackUrl: srv.webhookUrl || base.webhookCallbackUrl,
    webhookAuthToken: srv.webhookSecret || '',
    lastTestedAt: srv.lastTestedAt,
    lastTestStatus: srv.lastTestStatus,
    lastTestMessage: srv.lastTestMessage
  };
}

export async function fetchAdminCourierConfigs(): Promise<{
  couriers: CourierIntegrationConfig[];
  documents?: CourierDocumentSettings;
}> {
  const res = await adminFetch('/api/admin/couriers', { cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to load courier configurations.');
  }
  const couriers: CourierIntegrationConfig[] = Array.isArray(data.couriers)
    ? data.couriers.map(mapServerCourierToUi)
    : INITIAL_COURIER_CONFIGS;
  saveStoredCourierConfigs(couriers);
  return { couriers, documents: data.documents };
}

export async function saveAdminCourierConfig(
  cfg: CourierIntegrationConfig
): Promise<CourierIntegrationConfig[]> {
  const secretFields: Record<string, string> = {};
  if (cfg.id === 'pathao') {
    secretFields.clientId = cfg.apiKey;
    secretFields.clientSecret = cfg.secretKey;
    secretFields.password = cfg.password;
  } else if (cfg.id === 'redx') {
    secretFields.apiToken = cfg.apiKey;
  } else {
    secretFields.apiKey = cfg.apiKey;
    secretFields.secretKey = cfg.secretKey;
  }
  const res = await adminFetch(`/api/admin/couriers/${encodeURIComponent(cfg.id)}`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      enabled: cfg.configured,
      isSandbox: Boolean(cfg.isSandbox),
      webhookSecret: cfg.webhookAuthToken,
      fields: {
        baseUrl: cfg.baseUrl || '',
        storeId: cfg.storeId || '',
        username: cfg.email || ''
      },
      secretFields
    })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to save courier configuration.');
  }
  const couriers = Array.isArray(data.couriers)
    ? data.couriers.map(mapServerCourierToUi)
    : [cfg];
  saveStoredCourierConfigs(couriers);
  return couriers;
}

export async function testAdminCourierConnection(
  courierId: string,
  baseUrl?: string
): Promise<{ ok: boolean; message: string; couriers?: CourierIntegrationConfig[] }> {
  const res = await adminFetch(`/api/admin/couriers/${encodeURIComponent(courierId)}/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ baseUrl })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Courier API connectivity test failed.');
  }
  return {
    ok: true,
    message: data.message || 'Courier gateway reachable'
  };
}

export async function saveAdminCourierDocuments(
  docs: Partial<CourierDocumentSettings>
): Promise<CourierDocumentSettings> {
  const res = await adminFetch('/api/admin/couriers/documents', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(docs)
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to save document templates.');
  }
  return data.documents;
}

export const getStoredCourierConfigs = (): CourierIntegrationConfig[] => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY_COURIER_CONFIGS);
    if (!raw) return INITIAL_COURIER_CONFIGS;
    const parsed = JSON.parse(raw);
    return INITIAL_COURIER_CONFIGS.map((init) => {
      const match = parsed.find((p: CourierIntegrationConfig) => p.id === init.id);
      return match ? { ...init, ...match, apiKey: '', secretKey: '', password: '' } : init;
    });
  } catch {
    return INITIAL_COURIER_CONFIGS;
  }
};

export const saveStoredCourierConfigs = (configs: CourierIntegrationConfig[]) => {
  try {
    const safe = configs.map((c) => ({ ...c, apiKey: '', secretKey: '', password: '' }));
    localStorage.setItem(STORAGE_KEY_COURIER_CONFIGS, JSON.stringify(safe));
  } catch {
    // ignore
  }
};

export const getEmptyCourierFraudHistory = (phoneInput: string): CustomerCourierFraudHistory => ({
  phone: phoneInput || '01XXXXXXXXX',
  totalParcels: 0,
  delivered: 0,
  cancelled: 0,
  inProgress: 0,
  ratio: 0,
  status: 'NO_DATA',
  note: 'Run fraud check to inspect real store order history.',
  breakdown: INITIAL_COURIER_CONFIGS.map((c) => ({
    courierId: c.id,
    courierName: c.name,
    apiConfigured: c.configured,
    totalParcels: 0,
    delivered: 0,
    cancelled: 0,
    ratio: 0
  }))
});

export const fetchCustomerCourierFraudHistory = async (
  phoneInput: string
): Promise<CustomerCourierFraudHistory> => {
  const res = await adminFetch('/api/admin/couriers/fraud-check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ phone: phoneInput })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok || !data.report) {
    throw new Error(data?.error || 'Unable to run courier fraud check.');
  }
  const r = data.report;
  const statusMap: Record<string, CustomerCourierFraudHistory['status']> = {
    low: 'SAFE',
    medium: 'MODERATE',
    high: 'HIGH_RISK',
    critical: 'HIGH_RISK',
    no_data: 'NO_DATA'
  };
  return {
    phone: r.phone,
    totalParcels: Number(r.totalParcels) || 0,
    delivered: Number(r.delivered) || 0,
    cancelled: Number(r.cancelled) || 0,
    inProgress: Number(r.inProgress) || 0,
    ratio: Number(r.successRate) || 0,
    status: statusMap[r.riskLevel] || 'NO_DATA',
    note: r.recommendation,
    checkedAt: r.checkedAt,
    dataSource: r.dataSource,
    configuredExternalApis: r.configuredExternalApis || [],
    breakdown: Array.isArray(r.couriers)
      ? r.couriers.map((c: any) => ({
          courierId: c.courierId,
          courierName: c.courierName,
          apiConfigured: Boolean(c.apiConfigured),
          totalParcels: Number(c.totalParcels) || 0,
          delivered: Number(c.delivered) || 0,
          cancelled: Number(c.cancelled) || 0,
          ratio: Number(c.successRate) || 0
        }))
      : [],
    recentOrders: Array.isArray(r.recentOrders) ? r.recentOrders : []
  };
};

// Backwards-compatible synchronous stub (zero fake generated data)
export const checkCustomerCourierFraudHistory = (
  phoneInput: string
): CustomerCourierFraudHistory => getEmptyCourierFraudHistory(phoneInput);
