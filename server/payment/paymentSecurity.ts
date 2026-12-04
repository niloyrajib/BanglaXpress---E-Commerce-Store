import crypto from 'crypto';
import type { Order } from '../../src/types.ts';
import { decryptSecret, deriveHmacKey, encryptSecret, maskSecret } from '../crypto.ts';
import { sanitizePlainText } from '../contactEmailService.ts';
import type {
  PaymentProviderId,
  PaymentTransactionRecord,
  PaymentTransactionStatus,
  PaymentWebhookEventRecord,
  PaymentWebhookProcessingStatus,
  PublicPaymentTransaction
} from './paymentTypes.ts';

export const SUPPORTED_PAYMENT_PROVIDERS: readonly PaymentProviderId[] = [
  'zinipay',
  'banglaqr',
  'manual',
  'future_custom'
] as const;

export const SUPPORTED_TRANSACTION_STATUSES: readonly PaymentTransactionStatus[] = [
  'pending',
  'processing',
  'paid',
  'failed',
  'expired',
  'cancelled',
  'refunded'
] as const;

export const SUPPORTED_WEBHOOK_STATUSES: readonly PaymentWebhookProcessingStatus[] = [
  'received',
  'processed',
  'failed',
  'duplicate'
] as const;

export const ALLOWED_CURRENCIES = ['BDT'] as const;

export function isValidPaymentProvider(value: unknown): value is PaymentProviderId {
  return (
    typeof value === 'string' &&
    (SUPPORTED_PAYMENT_PROVIDERS as readonly string[]).includes(value)
  );
}

export function isValidTransactionStatus(value: unknown): value is PaymentTransactionStatus {
  return (
    typeof value === 'string' &&
    (SUPPORTED_TRANSACTION_STATUSES as readonly string[]).includes(value)
  );
}

export function isValidWebhookProcessingStatus(
  value: unknown
): value is PaymentWebhookProcessingStatus {
  return (
    typeof value === 'string' &&
    (SUPPORTED_WEBHOOK_STATUSES as readonly string[]).includes(value)
  );
}

export function normalizePaymentCurrency(value: unknown): {
  valid: boolean;
  currency: string;
  error?: string;
} {
  const raw = sanitizePlainText(String(value || 'BDT'), 12)
    .trim()
    .toUpperCase();
  if (!raw) {
    return { valid: true, currency: 'BDT' };
  }
  if (!(ALLOWED_CURRENCIES as readonly string[]).includes(raw)) {
    return {
      valid: false,
      currency: raw,
      error: `Unsupported currency "${raw}". Only BDT is accepted.`
    };
  }
  return { valid: true, currency: raw };
}

export function validateAuthoritativeAmount(
  orderTotal: number,
  clientSuppliedAmount?: unknown
): { valid: boolean; amount: number; error?: string } {
  const authoritative = Math.round(Number(orderTotal) * 100) / 100;
  if (!Number.isFinite(authoritative) || authoritative <= 0 || authoritative > 10_000_000) {
    return {
      valid: false,
      amount: 0,
      error: 'Order total is invalid for payment transaction processing.'
    };
  }

  if (clientSuppliedAmount !== undefined && clientSuppliedAmount !== null && clientSuppliedAmount !== '') {
    const supplied = Number(clientSuppliedAmount);
    if (!Number.isFinite(supplied) || supplied <= 0) {
      return {
        valid: false,
        amount: authoritative,
        error: 'Submitted payment amount must be a positive number.'
      };
    }
    if (Math.abs(supplied - authoritative) > 0.01) {
      return {
        valid: false,
        amount: authoritative,
        error: 'Payment amount does not match the authoritative order total.'
      };
    }
  }

  return { valid: true, amount: authoritative };
}

export function sanitizeIdempotencyKey(rawKey: unknown): {
  valid: boolean;
  value: string | null;
  error?: string;
} {
  if (rawKey === undefined || rawKey === null || rawKey === '') {
    return { valid: true, value: null };
  }
  if (typeof rawKey !== 'string') {
    return { valid: false, value: null, error: 'Idempotency key must be a string.' };
  }
  const trimmed = rawKey.trim();
  if (!trimmed) return { valid: true, value: null };
  if (trimmed.length < 8 || trimmed.length > 128) {
    return {
      valid: false,
      value: null,
      error: 'Idempotency key must be between 8 and 128 characters.'
    };
  }
  if (!/^[A-Za-z0-9_.:-]+$/.test(trimmed)) {
    return {
      valid: false,
      value: null,
      error: 'Idempotency key contains invalid characters.'
    };
  }
  return { valid: true, value: trimmed };
}

export function sanitizePaymentReference(rawRef: unknown, maxLen = 120): string | null {
  if (rawRef === undefined || rawRef === null) return null;
  const cleaned = sanitizePlainText(String(rawRef), maxLen).trim();
  return cleaned ? cleaned : null;
}

export function sanitizePaymentMethodLabel(rawMethod: unknown): string {
  const cleaned = sanitizePlainText(String(rawMethod || ''), 48)
    .trim()
    .toLowerCase();
  if (!cleaned) return 'manual';
  return cleaned.replace(/[^a-z0-9_-]/g, '_').slice(0, 48) || 'manual';
}

export function computeWebhookPayloadHash(payload: unknown): string {
  const serialized =
    typeof payload === 'string' ? payload : JSON.stringify(payload ?? {});
  return crypto.createHash('sha256').update(serialized).digest('hex');
}

export function generatePaymentTransactionIds(): {
  id: string;
  internalTransactionId: string;
} {
  const randomHex = crypto.randomBytes(6).toString('hex').toUpperCase();
  const stamp = Date.now().toString(36).toUpperCase();
  return {
    id: `pay_tx_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    internalTransactionId: `BXP-${stamp}-${randomHex}`
  };
}

export function canCustomerAccessOrderPayment(
  order: Order | undefined,
  customerId: string | null | undefined
): boolean {
  if (!order || !customerId) return false;
  return Boolean(order.customerId && order.customerId === customerId);
}

const ALLOWED_TRANSITIONS: Record<PaymentTransactionStatus, readonly PaymentTransactionStatus[]> = {
  pending: ['processing', 'paid', 'failed', 'expired', 'cancelled'],
  processing: ['paid', 'failed', 'expired', 'cancelled'],
  paid: ['refunded'],
  failed: ['pending'],
  expired: ['pending'],
  cancelled: [],
  refunded: []
};

export function isAllowedTransactionStatusTransition(
  fromStatus: PaymentTransactionStatus,
  toStatus: PaymentTransactionStatus
): boolean {
  if (fromStatus === toStatus) return true;
  return (ALLOWED_TRANSITIONS[fromStatus] || []).includes(toStatus);
}

export function toSafePublicTransaction(
  tx: PaymentTransactionRecord
): PublicPaymentTransaction {
  return {
    id: tx.id,
    internalTransactionId: tx.internalTransactionId,
    orderId: tx.orderId,
    provider: tx.provider,
    amount: tx.amount,
    currency: tx.currency,
    paymentMethod: tx.paymentMethod,
    status: tx.status,
    providerInvoiceId: tx.providerInvoiceId ?? null,
    providerReference: tx.providerReference,
    providerPaymentMethod: tx.providerPaymentMethod ?? null,
    paymentUrl: tx.paymentUrl,
    failureReason: tx.failureReason,
    createdAt: tx.createdAt,
    updatedAt: tx.updatedAt,
    expiresAt: tx.expiresAt,
    verifiedAt: tx.verifiedAt
  };
}

// Reuse existing AES-256-GCM encryption utilities cleanly for future provider secrets
export function encryptPaymentCredential(plaintext: string | undefined | null): string {
  return encryptSecret(plaintext);
}

export function decryptPaymentCredential(ciphertext: string | undefined | null): string {
  return decryptSecret(ciphertext);
}

export function maskPaymentCredential(secret: string | undefined | null): string {
  return maskSecret(secret);
}

export function normalizePaymentTransactions(raw: unknown): PaymentTransactionRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: PaymentTransactionRecord[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (
      typeof rec.id !== 'string' ||
      !rec.id.trim() ||
      typeof rec.internalTransactionId !== 'string' ||
      !rec.internalTransactionId.trim() ||
      typeof rec.orderId !== 'string' ||
      !rec.orderId.trim() ||
      !isValidPaymentProvider(rec.provider) ||
      typeof rec.amount !== 'number' ||
      !Number.isFinite(rec.amount) ||
      !isValidTransactionStatus(rec.status)
    ) {
      continue;
    }
    if (seenIds.has(rec.id)) continue;
    seenIds.add(rec.id);
    valid.push({
      id: rec.id,
      internalTransactionId: rec.internalTransactionId,
      orderId: rec.orderId,
      provider: rec.provider,
      amount: rec.amount,
      currency: typeof rec.currency === 'string' && rec.currency.trim() ? rec.currency : 'BDT',
      paymentMethod:
        typeof rec.paymentMethod === 'string' && rec.paymentMethod.trim()
          ? rec.paymentMethod
          : 'manual',
      status: rec.status,
      providerTransactionId:
        typeof rec.providerTransactionId === 'string' ? rec.providerTransactionId : null,
      providerInvoiceId:
        typeof rec.providerInvoiceId === 'string' ? rec.providerInvoiceId : null,
      providerReference:
        typeof rec.providerReference === 'string' ? rec.providerReference : null,
      providerPaymentMethod:
        typeof rec.providerPaymentMethod === 'string' ? rec.providerPaymentMethod : null,
      paymentUrl: typeof rec.paymentUrl === 'string' ? rec.paymentUrl : null,
      idempotencyKey: typeof rec.idempotencyKey === 'string' ? rec.idempotencyKey : null,
      failureReason: typeof rec.failureReason === 'string' ? rec.failureReason : null,
      callbackTokenHash:
        typeof rec.callbackTokenHash === 'string' ? rec.callbackTokenHash : null,
      callbackTokenExpiresAt:
        typeof rec.callbackTokenExpiresAt === 'string' ? rec.callbackTokenExpiresAt : null,
      verificationAttempts:
        typeof rec.verificationAttempts === 'number' && Number.isFinite(rec.verificationAttempts)
          ? rec.verificationAttempts
          : 0,
      lastVerificationAttemptAt:
        typeof rec.lastVerificationAttemptAt === 'string'
          ? rec.lastVerificationAttemptAt
          : null,
      createdAt:
        typeof rec.createdAt === 'string' && rec.createdAt
          ? rec.createdAt
          : new Date().toISOString(),
      updatedAt:
        typeof rec.updatedAt === 'string' && rec.updatedAt
          ? rec.updatedAt
          : new Date().toISOString(),
      expiresAt: typeof rec.expiresAt === 'string' ? rec.expiresAt : null,
      verifiedAt: typeof rec.verifiedAt === 'string' ? rec.verifiedAt : null
    });
  }
  return valid;
}

export function normalizePaymentWebhookEvents(raw: unknown): PaymentWebhookEventRecord[] {
  if (!Array.isArray(raw)) return [];
  const valid: PaymentWebhookEventRecord[] = [];
  const seenIds = new Set<string>();
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const rec = item as Record<string, unknown>;
    if (
      typeof rec.id !== 'string' ||
      !rec.id.trim() ||
      !isValidPaymentProvider(rec.provider) ||
      typeof rec.eventReference !== 'string' ||
      !rec.eventReference.trim() ||
      typeof rec.payloadHash !== 'string' ||
      !rec.payloadHash.trim() ||
      !isValidWebhookProcessingStatus(rec.processingStatus)
    ) {
      continue;
    }
    if (seenIds.has(rec.id)) continue;
    seenIds.add(rec.id);
    valid.push({
      id: rec.id,
      provider: rec.provider,
      eventReference: rec.eventReference,
      transactionId: typeof rec.transactionId === 'string' ? rec.transactionId : null,
      payloadHash: rec.payloadHash,
      processingStatus: rec.processingStatus,
      receivedAt:
        typeof rec.receivedAt === 'string' && rec.receivedAt
          ? rec.receivedAt
          : new Date().toISOString(),
      processedAt: typeof rec.processedAt === 'string' ? rec.processedAt : null,
      errorMessage: typeof rec.errorMessage === 'string' ? rec.errorMessage : null
    });
  }
  return valid;
}

// ---------- ZiNi Pay Security & URL / Token Helpers ----------

function isPrivateOrLoopbackHost(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/^\[|\]$/g, '');
  if (
    !host ||
    host === 'localhost' ||
    host.endsWith('.localhost') ||
    host.endsWith('.local') ||
    host === '::1'
  ) {
    return true;
  }
  if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
    const parts = host.split('.').map(Number);
    if (parts[0] === 127 || parts[0] === 10 || parts[0] === 0) return true;
    if (parts[0] === 169 && parts[1] === 254) return true;
    if (parts[0] === 172 && parts[1] >= 16 && parts[1] <= 31) return true;
    if (parts[0] === 192 && parts[1] === 168) return true;
  }
  return false;
}

export function validateZiniPayBaseUrl(rawUrl: unknown): {
  valid: boolean;
  normalizedUrl: string;
  error?: string;
} {
  const raw = String(rawUrl || 'https://api.zinipay.com').trim().replace(/\/+$/, '');
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') {
      return {
        valid: false,
        normalizedUrl: raw,
        error: 'ZiNi Pay API Base URL must use HTTPS.'
      };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, normalizedUrl: raw, error: 'API URL must not contain credentials.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLoopbackHost(host)) {
      return { valid: false, normalizedUrl: raw, error: 'Private or loopback API hosts are not allowed.' };
    }
    if (host !== 'zinipay.com' && !host.endsWith('.zinipay.com')) {
      return {
        valid: false,
        normalizedUrl: raw,
        error: 'API Base URL must point to an official zinipay.com domain.'
      };
    }
    return { valid: true, normalizedUrl: `${parsed.origin}${parsed.pathname}`.replace(/\/+$/, '') };
  } catch {
    return { valid: false, normalizedUrl: raw, error: 'Invalid ZiNi Pay API Base URL.' };
  }
}

export function validateZiniPayPaymentUrl(rawUrl: unknown): {
  valid: boolean;
  url: string;
  error?: string;
} {
  const raw = String(rawUrl || '').trim();
  if (!raw) {
    return { valid: false, url: '', error: 'ZiNi Pay returned an empty payment URL.' };
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== 'https:') {
      return { valid: false, url: '', error: 'Payment checkout URL must use HTTPS.' };
    }
    if (parsed.username || parsed.password) {
      return { valid: false, url: '', error: 'Payment checkout URL must not embed credentials.' };
    }
    const host = parsed.hostname.toLowerCase();
    if (isPrivateOrLoopbackHost(host)) {
      return { valid: false, url: '', error: 'Rejected non-public payment checkout host.' };
    }
    if (host !== 'zinipay.com' && !host.endsWith('.zinipay.com')) {
      return {
        valid: false,
        url: '',
        error: `Unexpected payment checkout domain "${host}". Expected zinipay.com.`
      };
    }
    return { valid: true, url: parsed.toString() };
  } catch {
    return { valid: false, url: '', error: 'Malformed ZiNi Pay payment URL.' };
  }
}

export function extractZiniPayInvoiceId(
  explicitInvoiceId: unknown,
  paymentUrl?: string | null
): string | null {
  if (typeof explicitInvoiceId === 'string' && explicitInvoiceId.trim()) {
    const cleaned = sanitizePlainText(explicitInvoiceId, 120).trim();
    if (/^[A-Za-z0-9_.-]{4,120}$/.test(cleaned)) {
      return cleaned;
    }
  }
  if (paymentUrl) {
    try {
      const parsed = new URL(paymentUrl);
      const segments = parsed.pathname.split('/').filter(Boolean);
      const tail = segments[segments.length - 1];
      if (tail && /^[A-Za-z0-9_.-]{4,120}$/.test(tail)) {
        return tail;
      }
    } catch {
      return null;
    }
  }
  return null;
}

export function isKnownPlaceholderSandboxKey(apiKey: string): boolean {
  const normalized = String(apiKey || '').trim().toLowerCase();
  if (!normalized) return false;
  const knownPlaceholders = new Set([
    'your_api_key',
    'your_zini_api_key',
    'zini_test_key',
    'sandbox_test_key',
    'demo_api_key',
    '1234567890'
  ]);
  return (
    knownPlaceholders.has(normalized) ||
    normalized.startsWith('your_') ||
    normalized.includes('example') ||
    normalized.includes('placeholder')
  );
}

export function generateUnpredictableCallbackToken(): {
  rawToken: string;
  tokenHash: string;
  expiresAt: string;
} {
  const rawToken = crypto.randomBytes(24).toString('base64url');
  const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');
  const expiresAt = new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString();
  return { rawToken, tokenHash, expiresAt };
}

export function hashCallbackToken(rawToken: string): string {
  return crypto.createHash('sha256').update(String(rawToken || '')).digest('hex');
}

export function validateSafeStoreRedirectPath(
  rawUrl: unknown,
  fallbackPath: string
): string {
  const fallback = fallbackPath.startsWith('/') ? fallbackPath : '/';
  const raw = String(rawUrl || '').trim();
  if (!raw) return fallback;
  if (raw.startsWith('/') && !raw.startsWith('//')) {
    return raw.slice(0, 300);
  }
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      const host = parsed.hostname.toLowerCase();
      if (
        host === 'banglaxpress.store' ||
        host.endsWith('.banglaxpress.store') ||
        host.endsWith('.run.app')
      ) {
        return `${parsed.origin}${parsed.pathname}`;
      }
    }
  } catch {
    // fallback safely
  }
  return fallback;
}

function getCapabilitySigningKey(): Buffer {
  const envKey = String(
    process.env.PAYMENT_CAPABILITY_SECRET || ''
  ).trim();
  if (envKey.length >= 16) {
    return crypto.createHash('sha256').update(`bx-cap:${envKey}`).digest();
  }
  return deriveHmacKey('order-payment-capability-v1');
}

export function signOrderPaymentCapabilityToken(order: {
  id: string;
  phone: string;
}): string {
  const exp = Date.now() + 24 * 60 * 60 * 1000;
  const phoneTail = String(order.phone || '').replace(/\D/g, '').slice(-4);
  const payload = Buffer.from(
    JSON.stringify({ oid: order.id, pt: phoneTail, exp }),
    'utf8'
  ).toString('base64url');
  const sig = crypto
    .createHmac('sha256', getCapabilitySigningKey())
    .update(payload)
    .digest('base64url');
  return `${payload}.${sig}`;
}

export function verifyOrderPaymentCapabilityToken(
  token: unknown,
  order: Order | undefined
): boolean {
  if (!order || typeof token !== 'string' || !token.includes('.')) return false;
  const [payloadB64, sigB64] = token.split('.');
  if (!payloadB64 || !sigB64) return false;
  try {
    const expectedSig = crypto
      .createHmac('sha256', getCapabilitySigningKey())
      .update(payloadB64)
      .digest('base64url');
    const a = Buffer.from(sigB64);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;

    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as {
      oid?: string;
      pt?: string;
      exp?: number;
    };
    if (!parsed || parsed.oid !== order.id) return false;
    if (!parsed.exp || parsed.exp < Date.now()) return false;
    const expectedTail = String(order.phone || '').replace(/\D/g, '').slice(-4);
    return Boolean(expectedTail && parsed.pt === expectedTail);
  } catch {
    return false;
  }
}


