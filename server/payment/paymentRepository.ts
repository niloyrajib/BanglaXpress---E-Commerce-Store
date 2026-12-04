import crypto from 'crypto';
import { readDb, writeDb, type DropshipDatabaseState } from '../db.ts';
import type {
  PaymentProviderId,
  PaymentTransactionRecord,
  PaymentTransactionStatus,
  PaymentWebhookEventRecord,
  PaymentWebhookProcessingStatus
} from './paymentTypes.ts';
import {
  normalizePaymentTransactions,
  normalizePaymentWebhookEvents
} from './paymentSecurity.ts';

export { normalizePaymentTransactions, normalizePaymentWebhookEvents };

/**
 * Concurrency Note (Milestone 1 — JSON Persistence):
 * `.data/banglaxpress-dropship-db.json` uses single-process synchronous read/temp-write/rename.
 * Idempotency-key and webhook-deduplication checks are atomic within a single Node.js process,
 * but concurrent multi-worker / multi-instance deployments require an external lock or
 * transactional database engine in a future scale milestone.
 */
export const PAYMENT_PERSISTENCE_CONCURRENCY_NOTE =
  'Single-process JSON file persistence: idempotency & webhook dedupe are atomic per Node.js process only (not multi-worker clustered).';

export function ensurePaymentCollections(db: DropshipDatabaseState): {
  transactions: PaymentTransactionRecord[];
  webhookEvents: PaymentWebhookEventRecord[];
} {
  if (!Array.isArray(db.payment_transactions)) {
    db.payment_transactions = [];
  }
  if (!Array.isArray(db.payment_webhook_events)) {
    db.payment_webhook_events = [];
  }
  return {
    transactions: db.payment_transactions,
    webhookEvents: db.payment_webhook_events
  };
}

export function createPaymentTransaction(
  record: PaymentTransactionRecord,
  dbOverride?: DropshipDatabaseState
): PaymentTransactionRecord {
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);

  if (record.idempotencyKey) {
    const existing = findTransactionByIdempotencyKey(record.idempotencyKey, db);
    if (existing) return existing;
  }

  db.payment_transactions.unshift(record);
  if (!dbOverride) {
    writeDb(db);
  }
  return record;
}

export function getPaymentTransactionById(
  idOrInternalId: string,
  dbOverride?: DropshipDatabaseState
): PaymentTransactionRecord | undefined {
  const key = String(idOrInternalId || '').trim();
  if (!key) return undefined;
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  return db.payment_transactions.find(
    (tx) => tx.id === key || tx.internalTransactionId === key
  );
}

export function getPaymentTransactionsByOrderId(
  orderId: string,
  dbOverride?: DropshipDatabaseState
): PaymentTransactionRecord[] {
  const cleanOrderId = String(orderId || '').trim();
  if (!cleanOrderId) return [];
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  return db.payment_transactions.filter((tx) => tx.orderId === cleanOrderId);
}

export function findZiniPayTransactionByReference(
  criteria: { valId?: string | null; invoiceId?: string | null },
  dbOverride?: DropshipDatabaseState
): PaymentTransactionRecord | undefined {
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  const cleanValId = String(criteria.valId || '').trim();
  const cleanInvoiceId = String(criteria.invoiceId || '').trim();

  if (cleanValId) {
    const byVal = db.payment_transactions.find(
      (tx) => tx.provider === 'zinipay' && tx.internalTransactionId === cleanValId
    );
    if (byVal) return byVal;
  }
  if (cleanInvoiceId) {
    return db.payment_transactions.find(
      (tx) =>
        tx.provider === 'zinipay' &&
        (tx.providerInvoiceId === cleanInvoiceId ||
          tx.providerReference === cleanInvoiceId)
    );
  }
  return undefined;
}

export function findTransactionByCallbackTokenHash(
  tokenHash: string,
  dbOverride?: DropshipDatabaseState
): PaymentTransactionRecord | undefined {
  const cleanHash = String(tokenHash || '').trim();
  if (!cleanHash) return undefined;
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  return db.payment_transactions.find((tx) => tx.callbackTokenHash === cleanHash);
}

export function findPaidTransactionByProviderTxnId(
  provider: PaymentProviderId,
  providerTxnId: string,
  excludeTransactionId?: string,
  dbOverride?: DropshipDatabaseState
): PaymentTransactionRecord | undefined {
  const cleanTxn = String(providerTxnId || '').trim();
  if (!cleanTxn) return undefined;
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  return db.payment_transactions.find(
    (tx) =>
      tx.provider === provider &&
      tx.status === 'paid' &&
      tx.providerTransactionId === cleanTxn &&
      tx.id !== excludeTransactionId
  );
}

export function updatePaymentTransaction(
  idOrInternalId: string,
  patch: Partial<
    Pick<
      PaymentTransactionRecord,
      | 'status'
      | 'providerTransactionId'
      | 'providerInvoiceId'
      | 'providerReference'
      | 'providerPaymentMethod'
      | 'paymentMethod'
      | 'paymentUrl'
      | 'failureReason'
      | 'callbackTokenHash'
      | 'callbackTokenExpiresAt'
      | 'verificationAttempts'
      | 'lastVerificationAttemptAt'
      | 'expiresAt'
      | 'verifiedAt'
      | 'updatedAt'
    >
  >,
  dbOverride?: DropshipDatabaseState
): PaymentTransactionRecord | undefined {
  const key = String(idOrInternalId || '').trim();
  if (!key) return undefined;
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  const idx = db.payment_transactions.findIndex(
    (tx) => tx.id === key || tx.internalTransactionId === key
  );
  if (idx < 0) return undefined;

  const updated: PaymentTransactionRecord = {
    ...db.payment_transactions[idx],
    ...patch,
    updatedAt: patch.updatedAt || new Date().toISOString()
  };
  db.payment_transactions[idx] = updated;
  if (!dbOverride) {
    writeDb(db);
  }
  return updated;
}

export function findTransactionByIdempotencyKey(
  idempotencyKey: string,
  dbOverride?: DropshipDatabaseState
): PaymentTransactionRecord | undefined {
  const cleanKey = String(idempotencyKey || '').trim();
  if (!cleanKey) return undefined;
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  return db.payment_transactions.find((tx) => tx.idempotencyKey === cleanKey);
}

export function findWebhookEvent(
  criteria: {
    provider?: PaymentProviderId;
    eventReference?: string;
    payloadHash?: string;
  },
  dbOverride?: DropshipDatabaseState
): PaymentWebhookEventRecord | undefined {
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  return db.payment_webhook_events.find((evt) => {
    if (criteria.provider && evt.provider !== criteria.provider) return false;
    if (criteria.eventReference && evt.eventReference === criteria.eventReference) {
      return true;
    }
    if (criteria.payloadHash && evt.payloadHash === criteria.payloadHash) {
      return true;
    }
    return false;
  });
}

export function recordWebhookEvent(
  input: {
    id?: string;
    provider: PaymentProviderId;
    eventReference: string;
    transactionId: string | null;
    payloadHash: string;
    processingStatus: PaymentWebhookProcessingStatus;
    receivedAt?: string;
    processedAt?: string | null;
    errorMessage?: string | null;
  },
  dbOverride?: DropshipDatabaseState
): PaymentWebhookEventRecord {
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  const now = new Date().toISOString();
  const record: PaymentWebhookEventRecord = {
    id: input.id || `pay_wh_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
    provider: input.provider,
    eventReference: input.eventReference,
    transactionId: input.transactionId,
    payloadHash: input.payloadHash,
    processingStatus: input.processingStatus,
    receivedAt: input.receivedAt || now,
    processedAt: input.processedAt ?? null,
    errorMessage: input.errorMessage ?? null
  };
  db.payment_webhook_events.unshift(record);
  if (db.payment_webhook_events.length > 2000) {
    db.payment_webhook_events = db.payment_webhook_events.slice(0, 2000);
  }
  if (!dbOverride) {
    writeDb(db);
  }
  return record;
}

export function listPaymentTransactions(
  filters: {
    status?: PaymentTransactionStatus;
    provider?: PaymentProviderId;
    orderId?: string;
    page?: number;
    limit?: number;
  } = {},
  dbOverride?: DropshipDatabaseState
): {
  items: PaymentTransactionRecord[];
  total: number;
  page: number;
  limit: number;
} {
  const db = dbOverride || readDb();
  ensurePaymentCollections(db);
  let rows = [...db.payment_transactions];
  if (filters.status) {
    rows = rows.filter((tx) => tx.status === filters.status);
  }
  if (filters.provider) {
    rows = rows.filter((tx) => tx.provider === filters.provider);
  }
  if (filters.orderId) {
    rows = rows.filter((tx) => tx.orderId === filters.orderId);
  }
  rows.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));

  const limit = Math.max(1, Math.min(100, Number(filters.limit) || 25));
  const page = Math.max(1, Number(filters.page) || 1);
  const offset = (page - 1) * limit;
  return {
    items: rows.slice(offset, offset + limit),
    total: rows.length,
    page,
    limit
  };
}
