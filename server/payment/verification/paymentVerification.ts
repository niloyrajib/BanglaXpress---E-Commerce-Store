import type { Order } from '../../../src/types.ts';
import { appendAuditLog, readDb, writeDb } from '../../db.ts';
import { sanitizePlainText } from '../../contactEmailService.ts';
import {
  findWebhookEvent,
  getPaymentTransactionById,
  recordWebhookEvent,
  updatePaymentTransaction
} from '../paymentRepository.ts';
import {
  computeWebhookPayloadHash,
  isAllowedTransactionStatusTransition,
  isValidPaymentProvider
} from '../paymentSecurity.ts';
import type {
  PaymentProviderId,
  PaymentTransactionRecord,
  PaymentWebhookEventRecord,
  VerifyPaymentResult
} from '../paymentTypes.ts';
import { getPaymentProviderAdapter } from '../providers/providerInterface.ts';

export interface TransactionIntegrityResult {
  valid: boolean;
  expired: boolean;
  reason?: string;
}

export function verifyTransactionIntegrity(
  order: Order | undefined,
  tx: PaymentTransactionRecord | undefined
): TransactionIntegrityResult {
  if (!tx) {
    return { valid: false, expired: false, reason: 'Payment transaction record not found.' };
  }
  if (!order || order.id !== tx.orderId) {
    return { valid: false, expired: false, reason: 'Linked order record not found for payment.' };
  }
  if (Math.abs(Number(order.total) - Number(tx.amount)) > 0.01) {
    return {
      valid: false,
      expired: false,
      reason: 'Payment amount does not match authoritative order total.'
    };
  }
  if (String(tx.currency || '').toUpperCase() !== 'BDT') {
    return {
      valid: false,
      expired: false,
      reason: `Unsupported transaction currency "${tx.currency}".`
    };
  }
  if (tx.expiresAt) {
    const expiresMs = Date.parse(tx.expiresAt);
    if (!Number.isNaN(expiresMs) && expiresMs <= Date.now() && tx.status === 'pending') {
      return { valid: false, expired: true, reason: 'Payment transaction has expired.' };
    }
  }
  return { valid: true, expired: false };
}

export async function verifyPaymentWithProvider(
  transactionId: string
): Promise<VerifyPaymentResult & { transaction?: PaymentTransactionRecord }> {
  const db = readDb();
  const tx = getPaymentTransactionById(transactionId, db);
  if (!tx) {
    return {
      ok: false,
      verified: false,
      status: 'failed',
      providerTransactionId: null,
      providerReference: null,
      deferredLiveIntegration: false,
      reason: 'Payment transaction not found.'
    };
  }

  const order = db.store_orders.find((o) => o.id === tx.orderId);
  const integrity = verifyTransactionIntegrity(order, tx);
  if (!integrity.valid) {
    if (integrity.expired && isAllowedTransactionStatusTransition(tx.status, 'expired')) {
      const expiredTx = updatePaymentTransaction(
        tx.id,
        { status: 'expired', failureReason: integrity.reason || 'Transaction expired.' },
        db
      );
      writeDb(db);
      return {
        ok: false,
        verified: false,
        status: 'expired',
        providerTransactionId: tx.providerTransactionId,
        providerReference: tx.providerReference,
        deferredLiveIntegration: false,
        reason: integrity.reason || 'Payment transaction expired.',
        transaction: expiredTx || tx
      };
    }
    return {
      ok: false,
      verified: false,
      status: tx.status,
      providerTransactionId: tx.providerTransactionId,
      providerReference: tx.providerReference,
      deferredLiveIntegration: false,
      reason: integrity.reason || 'Transaction integrity verification failed.',
      transaction: tx
    };
  }

  const adapter = getPaymentProviderAdapter(tx.provider);
  const result = await adapter.verifyPayment({
    transaction: tx,
    providerTransactionId: tx.providerTransactionId,
    providerReference: tx.providerReference
  });

  return {
    ...result,
    transaction: tx
  };
}

export async function processWebhookEventSafely(input: {
  provider: unknown;
  eventReference?: unknown;
  transactionId?: unknown;
  rawPayload: unknown;
  headers?: Record<string, string | string[] | undefined>;
}): Promise<{
  ok: boolean;
  duplicate: boolean;
  event: PaymentWebhookEventRecord;
  message: string;
}> {
  if (!isValidPaymentProvider(input.provider)) {
    throw new Error('Unsupported payment provider for webhook processing.');
  }

  const provider: PaymentProviderId = input.provider;
  const payloadHash = computeWebhookPayloadHash(input.rawPayload);
  const cleanEventRef =
    sanitizePlainText(String(input.eventReference || ''), 128).trim() ||
    `wh_${payloadHash.slice(0, 24)}`;
  const cleanTxId =
    sanitizePlainText(String(input.transactionId || ''), 80).trim() || null;

  const db = readDb();
  const existing = findWebhookEvent(
    {
      provider,
      eventReference: cleanEventRef,
      payloadHash
    },
    db
  );

  if (existing) {
    const duplicateRecord = recordWebhookEvent(
      {
        provider,
        eventReference: cleanEventRef,
        transactionId: cleanTxId || existing.transactionId,
        payloadHash,
        processingStatus: 'duplicate',
        processedAt: new Date().toISOString(),
        errorMessage: `Duplicate webhook event ignored (original event: ${existing.id}).`
      },
      db
    );
    appendAuditLog(db, {
      actor: `webhook:${provider}`,
      actorRole: 'super_admin',
      action: `Ignored duplicate payment webhook (${provider}: ${cleanEventRef})`,
      category: 'security',
      status: 'warning',
      details: `Duplicate webhook payload hash ${payloadHash.slice(0, 12)} safely skipped.`
    });
    writeDb(db);
    return {
      ok: true,
      duplicate: true,
      event: duplicateRecord,
      message: 'Duplicate webhook event safely ignored.'
    };
  }

  const adapter = getPaymentProviderAdapter(provider);
  const callbackResult = await adapter.processCallback({
    provider,
    eventReference: cleanEventRef,
    transactionId: cleanTxId,
    rawPayload: input.rawPayload,
    headers: input.headers
  });

  // Never trust unverified callback payloads or advance payment to 'paid' without verified signature
  const recorded = recordWebhookEvent(
    {
      provider,
      eventReference: cleanEventRef,
      transactionId: cleanTxId,
      payloadHash,
      processingStatus: callbackResult.verified ? 'processed' : 'failed',
      processedAt: new Date().toISOString(),
      errorMessage: callbackResult.verified ? null : callbackResult.message
    },
    db
  );

  appendAuditLog(db, {
    actor: `webhook:${provider}`,
    actorRole: 'super_admin',
    action: `Webhook event logged (${provider}: ${cleanEventRef})`,
    category: 'security',
    status: callbackResult.verified ? 'success' : 'warning',
    details: callbackResult.message
  });
  writeDb(db);

  return {
    ok: callbackResult.ok && callbackResult.verified,
    duplicate: false,
    event: recorded,
    message: callbackResult.message
  };
}
