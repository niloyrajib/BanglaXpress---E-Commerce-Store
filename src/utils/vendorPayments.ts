import { VendorPaymentConfig, Product } from '../types';
import { adminFetch } from './adminAuth';

export const VENDOR_PAYMENT_RULES_STORAGE_KEY = 'banglaxpress_vendor_payment_rules';
export const VENDOR_PAYMENT_RULES_EVENT = 'vendor_payment_rules_updated';

export const DEFAULT_CHECKOUT_INSPECTION_NOTE =
  'অরিজিনাল সকল প্রোডাক্ট ডেলিভারির সময় চেক করে দেখে মূল্য পরিশোধ করুন।';

export const DEFAULT_VENDOR_PAYMENT_RULES: VendorPaymentConfig[] = [
  {
    vendor: 'Default',
    allowedPaymentMethods: ['cod', 'bkash', 'nagad', 'custom'],
    defaultPaymentMethod: 'cod',
    requireAdvancePayment: false,
    advanceAmount: 0,
    checkoutNote: DEFAULT_CHECKOUT_INSPECTION_NOTE,
    badgeText: 'Standard Store Policy',
    isActive: true
  },
  {
    vendor: 'Merrono',
    allowedPaymentMethods: ['cod', 'bkash', 'nagad'],
    defaultPaymentMethod: 'cod',
    requireAdvancePayment: false,
    advanceAmount: 0,
    checkoutNote: DEFAULT_CHECKOUT_INSPECTION_NOTE,
    badgeText: 'Merrono Certified',
    isActive: true
  },
  {
    vendor: 'Baseus',
    allowedPaymentMethods: ['cod', 'bkash', 'nagad', 'custom'],
    defaultPaymentMethod: 'cod',
    requireAdvancePayment: false,
    advanceAmount: 0,
    checkoutNote: DEFAULT_CHECKOUT_INSPECTION_NOTE,
    badgeText: 'Baseus Official',
    isActive: true
  },
  {
    vendor: 'Ultra Series',
    allowedPaymentMethods: ['cod', 'bkash', 'nagad'],
    defaultPaymentMethod: 'cod',
    requireAdvancePayment: false,
    advanceAmount: 0,
    checkoutNote: DEFAULT_CHECKOUT_INSPECTION_NOTE,
    badgeText: 'Verified Watch Vendor',
    isActive: true
  },
  {
    vendor: 'Remax',
    allowedPaymentMethods: ['cod', 'bkash', 'nagad'],
    defaultPaymentMethod: 'cod',
    requireAdvancePayment: false,
    advanceAmount: 0,
    checkoutNote: DEFAULT_CHECKOUT_INSPECTION_NOTE,
    badgeText: 'Remax Official',
    isActive: true
  },
  {
    vendor: 'BanglaXpress',
    allowedPaymentMethods: ['cod', 'bkash', 'nagad', 'custom'],
    defaultPaymentMethod: 'cod',
    requireAdvancePayment: false,
    advanceAmount: 0,
    checkoutNote: DEFAULT_CHECKOUT_INSPECTION_NOTE,
    badgeText: 'In-House Direct',
    isActive: true
  }
];

export interface ServerVendorPaymentRule {
  vendorName: string;
  bkashEnabled: boolean;
  nagadEnabled: boolean;
  codEnabled: boolean;
  customBkashNumber?: string;
  customNagadNumber?: string;
  paymentNote?: string;
  allowedPaymentMethods?: string[];
  defaultPaymentMethod?: string;
  requireAdvancePayment?: boolean;
  advanceAmount?: number;
  badgeText?: string;
  isActive?: boolean;
  updatedAt?: string;
}

function fromServerRule(rule: ServerVendorPaymentRule): VendorPaymentConfig {
  const allowed =
    Array.isArray(rule.allowedPaymentMethods) && rule.allowedPaymentMethods.length > 0
      ? rule.allowedPaymentMethods
      : [
          ...(rule.codEnabled ? ['cod'] : []),
          ...(rule.bkashEnabled ? ['bkash'] : []),
          ...(rule.nagadEnabled ? ['nagad'] : [])
        ];
  return {
    vendor: rule.vendorName,
    allowedPaymentMethods: allowed.length > 0 ? allowed : ['cod'],
    defaultPaymentMethod: rule.defaultPaymentMethod || allowed[0] || 'cod',
    requireAdvancePayment: Boolean(rule.requireAdvancePayment),
    advanceAmount: Number(rule.advanceAmount) || 0,
    customBkashNumber: rule.customBkashNumber,
    customNagadNumber: rule.customNagadNumber,
    checkoutNote: rule.paymentNote || DEFAULT_CHECKOUT_INSPECTION_NOTE,
    badgeText: rule.badgeText || `${rule.vendorName} Policy`,
    isActive: rule.isActive !== undefined ? Boolean(rule.isActive) : true
  };
}

function toServerRule(cfg: VendorPaymentConfig): ServerVendorPaymentRule {
  const methods = cfg.allowedPaymentMethods || [];
  return {
    vendorName: cfg.vendor,
    bkashEnabled: methods.includes('bkash'),
    nagadEnabled: methods.includes('nagad'),
    codEnabled: methods.includes('cod'),
    customBkashNumber: cfg.customBkashNumber,
    customNagadNumber: cfg.customNagadNumber,
    paymentNote: cfg.checkoutNote,
    allowedPaymentMethods: methods,
    defaultPaymentMethod: cfg.defaultPaymentMethod,
    requireAdvancePayment: cfg.requireAdvancePayment,
    advanceAmount: cfg.advanceAmount,
    badgeText: cfg.badgeText,
    isActive: cfg.isActive,
    updatedAt: new Date().toISOString()
  };
}

export function hydrateVendorPaymentRulesFromServer(
  rules: ServerVendorPaymentRule[] | undefined | null
): void {
  if (!Array.isArray(rules) || rules.length === 0) return;
  const converted = rules.map(fromServerRule);
  saveVendorPaymentConfigs(converted);
}

export async function fetchAdminVendorPayments(): Promise<{
  rules: VendorPaymentConfig[];
  customVendors: string[];
}> {
  const res = await adminFetch('/api/admin/vendor-payments', { cache: 'no-store' });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to load vendor payment rules from server.');
  }
  const rules = Array.isArray(data.rules)
    ? data.rules.map(fromServerRule)
    : DEFAULT_VENDOR_PAYMENT_RULES;
  const customVendors = Array.isArray(data.customVendors) ? data.customVendors : [];
  saveVendorPaymentConfigs(rules);
  try {
    localStorage.setItem('banglaxpress_custom_vendors', JSON.stringify(customVendors));
  } catch {
    // ignore
  }
  return { rules, customVendors };
}

export async function syncVendorPaymentConfigsToServer(
  configs: VendorPaymentConfig[],
  customVendors?: string[]
): Promise<{ rules: VendorPaymentConfig[]; customVendors: string[] }> {
  saveVendorPaymentConfigs(configs);
  let resolvedCustomVendors = customVendors;
  if (!resolvedCustomVendors) {
    try {
      const saved = localStorage.getItem('banglaxpress_custom_vendors');
      resolvedCustomVendors = saved ? JSON.parse(saved) : [];
    } catch {
      resolvedCustomVendors = [];
    }
  }
  const res = await adminFetch('/api/admin/vendor-payments', {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      rules: configs.map(toServerRule),
      customVendors: resolvedCustomVendors
    })
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to persist vendor payment rules.');
  }
  const rules = Array.isArray(data.rules) ? data.rules.map(fromServerRule) : configs;
  saveVendorPaymentConfigs(rules);
  return { rules, customVendors: Array.isArray(data.customVendors) ? data.customVendors : [] };
}

export async function resetVendorPaymentConfigsOnServer(): Promise<VendorPaymentConfig[]> {
  const res = await adminFetch('/api/admin/vendor-payments/reset', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' }
  });
  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.ok) {
    throw new Error(data?.error || 'Failed to reset vendor payment rules.');
  }
  const rules = Array.isArray(data.rules)
    ? data.rules.map(fromServerRule)
    : DEFAULT_VENDOR_PAYMENT_RULES;
  saveVendorPaymentConfigs(rules);
  try {
    localStorage.setItem('banglaxpress_custom_vendors', JSON.stringify([]));
  } catch {
    // ignore
  }
  return rules;
}

export function getVendorPaymentConfigs(): VendorPaymentConfig[] {
  try {
    const raw = localStorage.getItem(VENDOR_PAYMENT_RULES_STORAGE_KEY);
    if (!raw) {
      return DEFAULT_VENDOR_PAYMENT_RULES;
    }
    const parsed: VendorPaymentConfig[] = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length === 0) {
      return DEFAULT_VENDOR_PAYMENT_RULES;
    }
    return parsed.map((item) => ({
      ...item,
      checkoutNote: item.checkoutNote || DEFAULT_CHECKOUT_INSPECTION_NOTE
    }));
  } catch {
    return DEFAULT_VENDOR_PAYMENT_RULES;
  }
}

export function saveVendorPaymentConfigs(configs: VendorPaymentConfig[]): void {
  try {
    localStorage.setItem(VENDOR_PAYMENT_RULES_STORAGE_KEY, JSON.stringify(configs));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent(VENDOR_PAYMENT_RULES_EVENT, { detail: configs }));
    }
  } catch {
    // ignore storage quota errors
  }
}

export function upsertVendorPaymentConfig(config: VendorPaymentConfig): VendorPaymentConfig[] {
  const current = getVendorPaymentConfigs();
  const existingIdx = current.findIndex(
    (c) => c.vendor.trim().toLowerCase() === config.vendor.trim().toLowerCase()
  );

  let updated: VendorPaymentConfig[];
  if (existingIdx >= 0) {
    updated = [...current];
    updated[existingIdx] = { ...updated[existingIdx], ...config };
  } else {
    updated = [...current, config];
  }

  saveVendorPaymentConfigs(updated);
  return updated;
}

export function deleteVendorPaymentConfig(vendorName: string): VendorPaymentConfig[] {
  const current = getVendorPaymentConfigs();
  if (vendorName.toLowerCase() === 'default') return current;
  const updated = current.filter(
    (c) => c.vendor.trim().toLowerCase() !== vendorName.trim().toLowerCase()
  );
  saveVendorPaymentConfigs(updated);
  return updated;
}

export function getPaymentConfigForVendor(
  vendorName?: string,
  productOverride?: {
    allowedPaymentMethods?: string[];
    vendorPaymentNote?: string;
    requireAdvancePayment?: boolean;
    advanceAmount?: number;
  }
): VendorPaymentConfig {
  const configs = getVendorPaymentConfigs();
  const targetVendor = (vendorName || '').trim();

  if (productOverride?.allowedPaymentMethods && productOverride.allowedPaymentMethods.length > 0) {
    return {
      vendor: targetVendor || 'Product Override',
      allowedPaymentMethods: productOverride.allowedPaymentMethods,
      defaultPaymentMethod: productOverride.allowedPaymentMethods[0] || 'cod',
      requireAdvancePayment: productOverride.requireAdvancePayment,
      advanceAmount: productOverride.advanceAmount,
      checkoutNote: productOverride.vendorPaymentNote,
      isActive: true
    };
  }

  if (targetVendor) {
    const matched = configs.find(
      (c) => c.isActive && c.vendor.trim().toLowerCase() === targetVendor.toLowerCase()
    );
    if (matched) return matched;
  }

  const defaultRule = configs.find((c) => c.vendor.trim().toLowerCase() === 'default');
  if (defaultRule) return defaultRule;

  return DEFAULT_VENDOR_PAYMENT_RULES[0];
}

export function extractAllVendors(products: Product[], customVendorsList?: string[]): string[] {
  const set = new Set<string>();
  set.add('BanglaXpress');
  set.add('Merrono');
  set.add('Baseus');
  set.add('Remax');
  set.add('Ultra Series');
  set.add('Lenovo');
  set.add('Vintage');

  products.forEach((p) => {
    if (p.vendor?.trim()) set.add(p.vendor.trim());
    if (p.brand?.trim()) set.add(p.brand.trim());
  });

  if (Array.isArray(customVendorsList)) {
    customVendorsList.forEach((v) => {
      if (v?.trim()) set.add(v.trim());
    });
  } else {
    try {
      const saved = localStorage.getItem('banglaxpress_custom_vendors');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          parsed.forEach((v: string) => {
            if (v?.trim()) set.add(v.trim());
          });
        }
      }
    } catch {
      // ignore
    }
  }

  return Array.from(set);
}
