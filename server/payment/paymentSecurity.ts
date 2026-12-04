import crypto from 'crypto';
import type { Order } from '../../src/types.ts';
import { decryptSecret, encryptSecret, maskSecret } from '../crypto.ts';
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
    providerReference: tx.providerReference,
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
      providerReference:
        typeof rec.providerReference === 'string' ? rec.providerReference : null,
      paymentUrl: typeof rec.paymentUrl === 'string' ? rec.paymentUrl : null,
      idempotencyKey: typeof rec.idempotencyKey === 'string' ? rec.idempotencyKey : null,
      failureReason: typeof rec.failureReason === 'string' ? rec.failureReason : null,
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

