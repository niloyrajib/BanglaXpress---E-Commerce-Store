import { adminFetch } from './adminAuth';

export interface AppIntegrationSetting {
  id: string;
  name: string;
  category: string;
  description: string;
  status: 'Connected' | 'Configuring' | 'Disabled';
  iconBg: string;
  iconText: string;
  apiKey: string;
  hasSecret?: boolean;
  endpoint: string;
  live: boolean;
  enabled: boolean;
  lastTestedAt?: string;
}

export const APPS_SETTINGS_STORAGE_KEY = 'banglaxpress_installed_apps';
export const APPS_SETTINGS_UPDATED_EVENT = 'bx_apps_settings_updated';

export const DEFAULT_INTEGRATION_APPS: AppIntegrationSetting[] = [
  {
    id: 'app-steadfast',
    name: 'Steadfast Courier API',
    category: 'Shipping & Courier',
    description:
      'Automated parcel booking, consignment tracking & COD settlement in Bangladesh.',
    status: 'Disabled',
    iconBg: 'bg-emerald-600',
    iconText: 'St',
    apiKey: '',
    hasSecret: false,
    endpoint: 'https://portal.packzy.com/api/v1',
    live: false,
    enabled: false
  },
  {
    id: 'app-pathao',
    name: 'Pathao Courier API',
    category: 'Shipping & Courier',
    description: 'Express same-day & next-day delivery across Dhaka & major districts.',
    status: 'Disabled',
    iconBg: 'bg-[#E41E26]',
    iconText: 'Pt',
    apiKey: '',
    hasSecret: false,
    endpoint: 'https://api-hermes.pathao.com',
    live: false,
    enabled: false
  },
  {
    id: 'app-redx',
    name: 'RedX Logistics BD',
    category: 'Shipping & Courier',
    description: 'Nationwide 64-district doorstep parcel delivery & return management.',
    status: 'Disabled',
    iconBg: 'bg-rose-600',
    iconText: 'Rx',
    apiKey: '',
    hasSecret: false,
    endpoint: 'https://openapi.redx.com.bd/v1.0.0-beta',
    live: false,
    enabled: false
  },
  {
    id: 'app-meta-pixel',
    name: 'Facebook Pixel & CAPI',
    category: 'Marketing & Analytics',
    description: 'Server-side Conversions API (CAPI) & Purchase event deduplication.',
    status: 'Disabled',
    iconBg: 'bg-indigo-600',
    iconText: 'FB',
    apiKey: '',
    hasSecret: false,
    endpoint: 'https://graph.facebook.com',
    live: false,
    enabled: false
  },
  {
    id: 'app-sslwireless',
    name: 'SSLWireless SMS Alert',
    category: 'Notifications',
    description: 'Send Bangla & English OTP, order confirmation & delivery SMS to buyers.',
    status: 'Disabled',
    iconBg: 'bg-blue-600',
    iconText: 'SMS',
    apiKey: '',
    hasSecret: false,
    endpoint: 'https://smsplus.sslwireless.com/api/v3/send-sms',
    live: false,
    enabled: false
  },
  {
    id: 'app-bkash-pgw',
    name: 'bKash Tokenized Checkout',
    category: 'Payment Gateway',
    description: 'Direct bKash Merchant API tokenized payment & instant refund sync.',
    status: 'Disabled',
    iconBg: 'bg-[#D12053]',
    iconText: 'bK',
    apiKey: '',
    hasSecret: false,
    endpoint: 'https://tokenized.pay.bka.sh/v1.2.0-beta',
    live: false,
    enabled: false
  }
];

interface ServerAppField {
  key: string;
  label: string;
  type: 'text' | 'password' | 'select' | 'toggle';
  value: string;
  hasSecret?: boolean;
  options?: string[];
  placeholder?: string;
}

interface ServerInstalledApp {
  id: string;
  name: string;
  category: string;
  description: string;
  developer?: string;
  connected: boolean;
  lastTestedAt?: string;
  endpointUrl?: string;
  fields: ServerAppField[];
}

function getAppVisuals(id: string, name: string): { iconBg: string; iconText: string } {
  const found = DEFAULT_INTEGRATION_APPS.find((d) => d.id === id);
  if (found) return { iconBg: found.iconBg, iconText: found.iconText };
  if (id.includes('nagad')) return { iconBg: 'bg-[#F7931E]', iconText: 'Ng' };
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() || '')
    .join('');
  return { iconBg: 'bg-slate-700', iconText: initials || 'AP' };
}

function mapServerAppToUi(srv: ServerInstalledApp): AppIntegrationSetting {
  const { iconBg, iconText } = getAppVisuals(srv.id, srv.name);
  const primaryKeyField =
    srv.fields.find((f) => f.type === 'password') || srv.fields[0];
  return {
    id: srv.id,
    name: srv.name,
    category: srv.category,
    description: srv.description,
    status: srv.connected ? 'Connected' : primaryKeyField?.value ? 'Configuring' : 'Disabled',
    iconBg,
    iconText,
    apiKey: primaryKeyField?.value || '',
    hasSecret: Boolean(primaryKeyField?.hasSecret || primaryKeyField?.value),
    endpoint: srv.endpointUrl || '',
    live: Boolean(srv.connected),
    enabled: Boolean(srv.connected),
    lastTestedAt: srv.lastTestedAt
  };
}

function mapUiAppToServer(app: AppIntegrationSetting): ServerInstalledApp {
  return {
    id: app.id,
    name: app.name,
    category: app.category,
    description: app.description,
    connected: app.enabled && app.status === 'Connected',
    endpointUrl: app.endpoint,
    fields: [
      {
        key: 'apiKey',
        label: 'API Key / Secret Token',
        type: 'password',
        value: app.apiKey || ''
      }
    ]
  };
}

export async function fetchAdminIntegrationApps(): Promise<AppIntegrationSetting[]> {
  const res = await adminFetch('/api/admin/apps', { cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to load apps from server.');
  }
  const mapped: AppIntegrationSetting[] = Array.isArray(data.apps)
    ? data.apps.map(mapServerAppToUi)
    : DEFAULT_INTEGRATION_APPS;
  try {
    // Store non-secret UI status metadata only
    const safeSnapshot = mapped.map((a) => ({ ...a, apiKey: '' }));
    localStorage.setItem(APPS_SETTINGS_STORAGE_KEY, JSON.stringify(safeSnapshot));
  } catch {
    // ignore
  }
  return mapped;
}

export async function saveAdminIntegrationApps(
  apps: AppIntegrationSetting[]
): Promise<AppIntegrationSetting[]> {
  const res = await adminFetch('/api/admin/apps', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ apps: apps.map(mapUiAppToServer) })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to save apps configuration.');
  }
  const mapped: AppIntegrationSetting[] = Array.isArray(data.apps)
    ? data.apps.map(mapServerAppToUi)
    : apps;
  saveIntegrationApps(mapped);
  return mapped;
}

export async function testAdminIntegrationApp(
  appId: string,
  endpointUrl: string
): Promise<{ ok: boolean; status?: number; latencyMs?: number; message: string }> {
  const res = await adminFetch(`/api/admin/apps/${encodeURIComponent(appId)}/test`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ endpointUrl })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Endpoint connectivity check failed.');
  }
  return {
    ok: true,
    status: data.status,
    latencyMs: data.latencyMs,
    message: data.message || `Endpoint reachable (HTTP ${data.status})`
  };
}

export async function deleteAdminIntegrationApp(
  appId: string
): Promise<AppIntegrationSetting[]> {
  const res = await adminFetch(`/api/admin/apps/${encodeURIComponent(appId)}`, {
    method: 'DELETE'
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to remove/disconnect app.');
  }
  const mapped: AppIntegrationSetting[] = Array.isArray(data.apps)
    ? data.apps.map(mapServerAppToUi)
    : [];
  saveIntegrationApps(mapped);
  return mapped;
}

export function getStoredIntegrationApps(): AppIntegrationSetting[] {
  try {
    const raw = localStorage.getItem(APPS_SETTINGS_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) {
        return parsed.map((item) => ({
          ...item,
          apiKey: '',
          enabled: item.enabled !== undefined ? item.enabled : item.status === 'Connected'
        }));
      }
    }
  } catch {
    // ignore
  }
  return DEFAULT_INTEGRATION_APPS;
}

export function saveIntegrationApps(apps: AppIntegrationSetting[]): void {
  try {
    const safe = apps.map((a) => ({ ...a, apiKey: '' }));
    localStorage.setItem(APPS_SETTINGS_STORAGE_KEY, JSON.stringify(safe));
    window.dispatchEvent(new Event(APPS_SETTINGS_UPDATED_EVENT));
  } catch {
    // ignore
  }
}
