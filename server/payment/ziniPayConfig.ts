import type { AdminRole } from '../../src/types/dropship.ts';
import { appendAuditLog, readDb, writeDb } from '../db.ts';
import { sanitizePlainText } from '../contactEmailService.ts';
import {
  decryptPaymentCredential,
  encryptPaymentCredential,
  isKnownPlaceholderSandboxKey,
  maskPaymentCredential,
  validateZiniPayBaseUrl
} from './paymentSecurity.ts';
import type { ZiniPayConfigRecord } from './paymentTypes.ts';

export interface ResolvedZiniPayConfig {
  enabled: boolean;
  environment: 'sandbox' | 'live';
  apiBaseUrl: string;
  apiKey: string;
  keySource: 'database' | 'env' | 'none';
  webhookUrl: string;
  redirectUrl: string;
  cancelUrl: string;
  reconcileMinIntervalMs: number;
  reconcileSchedulerIntervalMs: number;
  updatedAt: string;
  isConfigured: boolean;
}

export interface MaskedZiniPayAdminConfig {
  provider: 'zinipay';
  displayName: string;
  enabled: boolean;
  environment: 'sandbox' | 'live';
  apiBaseUrl: string;
  apiKeyMasked: string;
  hasApiKey: boolean;
  keySource: 'database' | 'env' | 'none';
  webhookUrl: string;
  redirectUrl: string;
  cancelUrl: string;
  reconcileMinIntervalMs: number;
  isConfigured: boolean;
  updatedAt: string;
}

function getDefaultOrigin(primaryDomain?: string): string {
  const envUrl = String(process.env.APP_URL || '').trim().replace(/\/+$/, '');
  if (envUrl && /^https:\/\//i.test(envUrl) && !envUrl.includes('MY_APP_URL')) {
    return envUrl;
  }
  const cleanDomain = String(primaryDomain || 'banglaxpress.store')
    .replace(/^https?:\/\//i, '')
    .replace(/^www\./i, '')
    .replace(/\/.*$/, '')
    .trim();
  return `https://${cleanDomain || 'banglaxpress.store'}`;
}

export function getResolvedZiniPayConfig(): ResolvedZiniPayConfig {
  const db = readDb();
  const saved = db.store_settings?.ziniPay;
  const origin = getDefaultOrigin(db.domain_config?.primaryDomain);

  const dbApiKey = saved?.encryptedApiKey
    ? decryptPaymentCredential(saved.encryptedApiKey).trim()
    : '';
  const envApiKey = String(process.env.ZINIPAY_API_KEY || '').trim();
  const apiKey = dbApiKey || envApiKey;
  const keySource: 'database' | 'env' | 'none' = dbApiKey
    ? 'database'
    : envApiKey
    ? 'env'
    : 'none';

  const envEnabledRaw = String(process.env.ZINIPAY_ENABLED || '').trim().toLowerCase();
  const envEnabled =
    envEnabledRaw === 'true' ? true : envEnabledRaw === 'false' ? false : undefined;
  const enabled =
    typeof saved?.enabled === 'boolean'
      ? saved.enabled || Boolean(envEnabled && !dbApiKey && envApiKey)
      : Boolean(envEnabled);

  const envModeRaw = String(process.env.ZINIPAY_ENVIRONMENT || '').trim().toLowerCase();
  const environment: 'sandbox' | 'live' =
    saved?.environment === 'sandbox' || envModeRaw === 'sandbox' ? 'sandbox' : 'live';

  const rawBaseUrl =
    (saved?.apiBaseUrl && saved.apiBaseUrl.trim()) ||
    String(process.env.ZINIPAY_API_BASE_URL || '').trim() ||
    'https://api.zinipay.com';
  const baseCheck = validateZiniPayBaseUrl(rawBaseUrl);
  const apiBaseUrl = baseCheck.valid ? baseCheck.normalizedUrl : 'https://api.zinipay.com';

  const webhookUrl =
    (saved?.webhookUrl && saved.webhookUrl.trim()) ||
    String(process.env.ZINIPAY_WEBHOOK_URL || '').trim() ||
    `${origin}/api/payments/webhooks/zinipay`;
  const redirectUrl =
    (saved?.redirectUrl && saved.redirectUrl.trim()) ||
    String(process.env.ZINIPAY_REDIRECT_URL || '').trim() ||
    `${origin}/api/payments/zinipay/return`;
  const cancelUrl =
    (saved?.cancelUrl && saved.cancelUrl.trim()) ||
    String(process.env.ZINIPAY_CANCEL_URL || '').trim() ||
    `${origin}/api/payments/zinipay/cancel`;

  const envCooldown = Number(process.env.ZINIPAY_VERIFY_COOLDOWN_MS);
  const reconcileMinIntervalMs =
    Number.isFinite(envCooldown) && envCooldown >= 5_000
      ? Math.floor(envCooldown)
      : Number(saved?.reconcileMinIntervalMs) >= 5_000
      ? Math.floor(Number(saved?.reconcileMinIntervalMs))
      : 60_000;

  const envSchedulerMs = Number(process.env.ZINIPAY_RECONCILE_INTERVAL_MS);
  const reconcileSchedulerIntervalMs =
    Number.isFinite(envSchedulerMs) && envSchedulerMs >= 30_000
      ? Math.floor(envSchedulerMs)
      : 300_000;

  const isPlaceholderRejected =
    environment === 'live' && isKnownPlaceholderSandboxKey(apiKey);
  const isConfigured = Boolean(
    enabled && apiKey && apiKey.length >= 10 && !isPlaceholderRejected
  );

  return {
    enabled,
    environment,
    apiBaseUrl,
    apiKey,
    keySource,
    webhookUrl,
    redirectUrl,
    cancelUrl,
    reconcileMinIntervalMs,
    reconcileSchedulerIntervalMs,
    updatedAt: saved?.updatedAt || new Date().toISOString(),
    isConfigured
  };
}

export function getMaskedZiniPayConfigForAdmin(): MaskedZiniPayAdminConfig {
  const resolved = getResolvedZiniPayConfig();
  return {
    provider: 'zinipay',
    displayName: 'ZiNi Pay',
    enabled: resolved.enabled,
    environment: resolved.environment,
    apiBaseUrl: resolved.apiBaseUrl,
    apiKeyMasked: resolved.apiKey ? maskPaymentCredential(resolved.apiKey) : '',
    hasApiKey: Boolean(resolved.apiKey),
    keySource: resolved.keySource,
    webhookUrl: resolved.webhookUrl,
    redirectUrl: resolved.redirectUrl,
    cancelUrl: resolved.cancelUrl,
    reconcileMinIntervalMs: resolved.reconcileMinIntervalMs,
    isConfigured: resolved.isConfigured,
    updatedAt: resolved.updatedAt
  };
}

function validateCallbackOrWebhookUrl(rawUrl: unknown, label: string): string {
  const trimmed = sanitizePlainText(String(rawUrl || ''), 300).trim();
  if (!trimmed) return '';
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`${label} must be a valid URL.`);
  }
  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new Error(`${label} must use HTTPS or HTTP.`);
  }
  if (parsed.username || parsed.password) {
    throw new Error(`${label} must not embed credentials.`);
  }
  return parsed.toString();
}

export function updateZiniPayConfigFromAdmin(input: {
  enabled?: unknown;
  environment?: unknown;
  apiBaseUrl?: unknown;
  apiKey?: unknown;
  clearApiKey?: unknown;
  webhookUrl?: unknown;
  redirectUrl?: unknown;
  cancelUrl?: unknown;
  reconcileMinIntervalMs?: unknown;
  actor: string;
  role: AdminRole;
}): MaskedZiniPayAdminConfig {
  const db = readDb();
  const prev = db.store_settings?.ziniPay || {
    enabled: false,
    environment: 'live' as const,
    apiBaseUrl: 'https://api.zinipay.com',
    encryptedApiKey: '',
    webhookUrl: 'https://banglaxpress.store/api/payments/webhooks/zinipay',
    redirectUrl: 'https://banglaxpress.store/api/payments/zinipay/return',
    cancelUrl: 'https://banglaxpress.store/api/payments/zinipay/cancel',
    reconcileMinIntervalMs: 60000,
    updatedAt: new Date().toISOString()
  };

  const nextEnvironment: 'sandbox' | 'live' =
    input.environment === 'sandbox'
      ? 'sandbox'
      : input.environment === 'live'
      ? 'live'
      : prev.environment;

  let nextApiBaseUrl = prev.apiBaseUrl;
  if (input.apiBaseUrl !== undefined && String(input.apiBaseUrl).trim()) {
    const check = validateZiniPayBaseUrl(input.apiBaseUrl);
    if (!check.valid) {
      throw new Error(check.error || 'Invalid ZiNi Pay API Base URL.');
    }
    nextApiBaseUrl = check.normalizedUrl;
  }

  let nextEncryptedApiKey = prev.encryptedApiKey || '';
  if (input.clearApiKey === true) {
    nextEncryptedApiKey = '';
  } else if (input.apiKey !== undefined) {
    const rawKey = String(input.apiKey || '').trim();
    if (rawKey && !rawKey.includes('••••')) {
      if (nextEnvironment === 'live' && isKnownPlaceholderSandboxKey(rawKey)) {
        throw new Error(
          'Rejected documentation example/placeholder key for live ZiNi Pay configuration.'
        );
      }
      if (rawKey.length < 10) {
        throw new Error('ZiNi Pay API key appears too short.');
      }
      nextEncryptedApiKey = encryptPaymentCredential(rawKey);
    }
  }

  const nextWebhookUrl =
    input.webhookUrl !== undefined
      ? validateCallbackOrWebhookUrl(input.webhookUrl, 'Webhook URL') || prev.webhookUrl
      : prev.webhookUrl;
  const nextRedirectUrl =
    input.redirectUrl !== undefined
      ? validateCallbackOrWebhookUrl(input.redirectUrl, 'Redirect URL') || prev.redirectUrl
      : prev.redirectUrl;
  const nextCancelUrl =
    input.cancelUrl !== undefined
      ? validateCallbackOrWebhookUrl(input.cancelUrl, 'Cancel URL') || prev.cancelUrl
      : prev.cancelUrl;

  const rawInterval = Number(input.reconcileMinIntervalMs);
  const nextInterval =
    input.reconcileMinIntervalMs !== undefined && Number.isFinite(rawInterval)
      ? Math.max(5_000, Math.min(3_600_000, Math.floor(rawInterval)))
      : prev.reconcileMinIntervalMs;

  const nowIso = new Date().toISOString();
  const nextRecord: ZiniPayConfigRecord = {
    enabled: input.enabled !== undefined ? Boolean(input.enabled) : prev.enabled,
    environment: nextEnvironment,
    apiBaseUrl: nextApiBaseUrl,
    encryptedApiKey: nextEncryptedApiKey,
    webhookUrl: nextWebhookUrl,
    redirectUrl: nextRedirectUrl,
    cancelUrl: nextCancelUrl,
    reconcileMinIntervalMs: nextInterval,
    updatedAt: nowIso
  };

  if (db.store_settings) {
    db.store_settings.ziniPay = nextRecord;
    db.store_settings.updatedAt = nowIso;
  }

  appendAuditLog(db, {
    actor: input.actor,
    actorRole: input.role,
    action: `Updated ZiNi Pay configuration (Enabled: ${nextRecord.enabled ? 'Yes' : 'No'}, Env: ${nextRecord.environment})`,
    category: 'security',
    status: 'success',
    details: `Base URL: ${nextRecord.apiBaseUrl}; API Key updated: ${Boolean(input.apiKey && !String(input.apiKey).includes('••••')) || Boolean(input.clearApiKey)}`
  });
  writeDb(db);

  return getMaskedZiniPayConfigForAdmin();
}
