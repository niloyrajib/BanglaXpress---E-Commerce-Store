import type { Order } from '../../../src/types.ts';
import { appendAuditLog, readDb, writeDb } from '../../db.ts';
import { sanitizePlainText } from '../../contactEmailService.ts';
import {
  findPaidTransactionByProviderTxnId,
  findWebhookEvent,
  findZiniPayTransactionByReference,
  getPaymentTransactionById,
  recordWebhookEvent,
  updatePaymentTransaction
} from '../paymentRepository.ts';
import {
  computeWebhookPayloadHash,
  isAllowedTransactionStatusTransition,
  isValidPaymentProvider,
  sanitizePaymentMethodLabel,
  sanitizePaymentReference
} from '../paymentSecurity.ts';
import type {
  PaymentProviderId,
  PaymentTransactionRecord,
  PaymentWebhookEventRecord,
  VerifyPaymentResult
} from '../paymentTypes.ts';
import { getPaymentProviderAdapter } from '../providers/providerInterface.ts';
import { getResolvedZiniPayConfig } from '../ziniPayConfig.ts';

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

// Single-flight verification lock keyed by canonical transaction ID to prevent overlapping API calls
const inFlightVerifications = new Map<
  string,
  Promise<VerifyPaymentResult & { transaction?: PaymentTransactionRecord; alreadyPaid?: boolean; skippedCooldown?: boolean }>
>();

const MAX_RECONCILE_ATTEMPTS = 8;

export async function verifyPaymentWithProvider(
  transactionId: string,
  options: {
    expectedOrderId?: string;
    forceBypassCooldown?: boolean;
  } = {}
): Promise<
  VerifyPaymentResult & {
    transaction?: PaymentTransactionRecord;
    alreadyPaid?: boolean;
    skippedCooldown?: boolean;
  }
> {
  const initialDb = readDb();
  const initialTx = getPaymentTransactionById(transactionId, initialDb);
  if (!initialTx) {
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

  if (options.expectedOrderId && initialTx.orderId !== options.expectedOrderId) {
    return {
      ok: false,
      verified: false,
      status: initialTx.status,
      providerTransactionId: initialTx.providerTransactionId,
      providerInvoiceId: initialTx.providerInvoiceId ?? null,
      providerReference: initialTx.providerReference,
      deferredLiveIntegration: false,
      reason: 'Transaction does not belong to the expected order.',
      transaction: initialTx
    };
  }

  const existingFlight = inFlightVerifications.get(initialTx.id);
  if (existingFlight) {
    return existingFlight;
  }

  const runPromise = executeAuthoritativeVerification(initialTx.id, options).finally(() => {
    inFlightVerifications.delete(initialTx.id);
  });
  inFlightVerifications.set(initialTx.id, runPromise);
  return runPromise;
}

async function executeAuthoritativeVerification(
  canonicalTxId: string,
  options: {
    expectedOrderId?: string;
    forceBypassCooldown?: boolean;
  }
): Promise<
  VerifyPaymentResult & {
    transaction?: PaymentTransactionRecord;
    alreadyPaid?: boolean;
    skippedCooldown?: boolean;
  }
> {
  const db = readDb();
  const tx = getPaymentTransactionById(canonicalTxId, db);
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
  if (options.expectedOrderId && tx.orderId !== options.expectedOrderId) {
    return {
      ok: false,
      verified: false,
      status: tx.status,
      providerTransactionId: tx.providerTransactionId,
      providerInvoiceId: tx.providerInvoiceId ?? null,
      providerReference: tx.providerReference,
      deferredLiveIntegration: false,
      reason: 'Transaction does not belong to the expected order.',
      transaction: tx
    };
  }

  // Idempotent return if already settled as paid
  if (tx.status === 'paid') {
    if (order && order.paymentStatus !== 'paid') {
      order.paymentStatus = 'paid';
      writeDb(db);
    }
    return {
      ok: true,
      verified: true,
      alreadyPaid: true,
      status: 'paid',
      providerStatus: 'COMPLETED',
      providerTransactionId: tx.providerTransactionId,
      providerInvoiceId: tx.providerInvoiceId ?? null,
      providerReference: tx.providerReference,
      providerPaymentMethod: tx.providerPaymentMethod ?? tx.paymentMethod,
      reportedAmount: tx.amount,
      deferredLiveIntegration: false,
      reason: 'Payment transaction is already verified and paid.',
      transaction: tx
    };
  }

  if (order && order.paymentStatus === 'paid') {
    return {
      ok: false,
      verified: false,
      status: tx.status,
      providerTransactionId: tx.providerTransactionId,
      providerInvoiceId: tx.providerInvoiceId ?? null,
      providerReference: tx.providerReference,
      deferredLiveIntegration: false,
      reason: 'Order is already marked paid by another transaction.',
      transaction: tx
    };
  }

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
        providerInvoiceId: tx.providerInvoiceId ?? null,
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
      providerInvoiceId: tx.providerInvoiceId ?? null,
      providerReference: tx.providerReference,
      deferredLiveIntegration: false,
      reason: integrity.reason || 'Transaction integrity verification failed.',
      transaction: tx
    };
  }

  if (!order) {
    return {
      ok: false,
      verified: false,
      status: tx.status,
      providerTransactionId: tx.providerTransactionId,
      providerReference: tx.providerReference,
      deferredLiveIntegration: false,
      reason: 'Linked order record not found.',
      transaction: tx
    };
  }

  if (order.status === 'cancelled') {
    return {
      ok: false,
      verified: false,
      status: tx.status,
      providerTransactionId: tx.providerTransactionId,
      providerInvoiceId: tx.providerInvoiceId ?? null,
      providerReference: tx.providerReference,
      deferredLiveIntegration: false,
      reason: 'Cannot settle payment for a cancelled order.',
      transaction: tx
    };
  }

  // Enforce configurable cooldown for automated retry loops (prevent excessive API calls)
  if (!options.forceBypassCooldown && tx.lastVerificationAttemptAt) {
    const ziniConfig = getResolvedZiniPayConfig();
    const lastMs = Date.parse(tx.lastVerificationAttemptAt);
    const attemptCount = Number(tx.verificationAttempts) || 0;
    const backoffFactor = Math.min(4, Math.max(1, attemptCount));
    const minWaitMs = ziniConfig.reconcileMinIntervalMs * backoffFactor;
    if (!Number.isNaN(lastMs) && Date.now() - lastMs < minWaitMs) {
      return {
        ok: true,
        verified: false,
        skippedCooldown: true,
        status: tx.status,
        providerTransactionId: tx.providerTransactionId,
        providerInvoiceId: tx.providerInvoiceId ?? null,
        providerReference: tx.providerReference,
        deferredLiveIntegration: false,
        reason: 'Skipped verification due to retry cooldown window.',
        transaction: tx
      };
    }
  }

  const nowIso = new Date().toISOString();
  const nextAttempts = (Number(tx.verificationAttempts) || 0) + 1;
  updatePaymentTransaction(
    tx.id,
    {
      verificationAttempts: nextAttempts,
      lastVerificationAttemptAt: nowIso
    },
    db
  );
  writeDb(db);

  const adapter = getPaymentProviderAdapter(tx.provider);
  const result = await adapter.verifyPayment({
    transaction: tx,
    providerTransactionId: tx.providerTransactionId,
    providerInvoiceId: tx.providerInvoiceId,
    providerReference: tx.providerReference,
    expectedAmount: order.total
  });

  // Re-read DB cleanly after external network I/O to avoid stale writes
  const postDb = readDb();
  const freshTx = getPaymentTransactionById(tx.id, postDb);
  const freshOrder = postDb.store_orders.find((o) => o.id === tx.orderId);

  if (!freshTx || !freshOrder) {
    return {
      ...result,
      verified: false
    };
  }

  // Guard against race where another path settled it while verifyPayment was in flight
  if (freshTx.status === 'paid') {
    return {
      ok: true,
      verified: true,
      alreadyPaid: true,
      status: 'paid',
      providerStatus: 'COMPLETED',
      providerTransactionId: freshTx.providerTransactionId,
      providerInvoiceId: freshTx.providerInvoiceId ?? null,
      providerReference: freshTx.providerReference,
      providerPaymentMethod: freshTx.providerPaymentMethod ?? freshTx.paymentMethod,
      reportedAmount: freshTx.amount,
      deferredLiveIntegration: false,
      reason: 'Payment already marked as paid.',
      transaction: freshTx
    };
  }

  if (result.verified && result.status === 'paid') {
    // Check duplicate provider transaction IDs across all paid records
    if (result.providerTransactionId) {
      const duplicateTxn = findPaidTransactionByProviderTxnId(
        freshTx.provider,
        result.providerTransactionId,
        freshTx.id,
        postDb
      );
      if (duplicateTxn) {
        appendAuditLog(postDb, {
          actor: `verify:${freshTx.provider}`,
          actorRole: 'super_admin',
          action: `Rejected duplicate provider transaction ID on #${freshOrder.id}`,
          category: 'security',
          status: 'warning',
          details: `Provider transaction ID ${result.providerTransactionId} is already bound to transaction ${duplicateTxn.internalTransactionId}.`
        });
        writeDb(postDb);
        return {
          ok: false,
          verified: false,
          status: freshTx.status,
          providerStatus: result.providerStatus,
          providerTransactionId: null,
          providerInvoiceId: freshTx.providerInvoiceId ?? null,
          providerReference: freshTx.providerReference,
          deferredLiveIntegration: false,
          reason: 'Provider transaction ID was already used by another paid transaction.',
          transaction: freshTx
        };
      }
    }

    if (!isAllowedTransactionStatusTransition(freshTx.status, 'paid')) {
      return {
        ok: false,
        verified: false,
        status: freshTx.status,
        providerTransactionId: freshTx.providerTransactionId,
        providerInvoiceId: freshTx.providerInvoiceId ?? null,
        providerReference: freshTx.providerReference,
        deferredLiveIntegration: false,
        reason: `Cannot transition transaction from "${freshTx.status}" to "paid".`,
        transaction: freshTx
      };
    }

    const settleIso = new Date().toISOString();
    const resolvedMethod = sanitizePaymentMethodLabel(
      result.providerPaymentMethod || freshTx.paymentMethod
    );

    const updatedTx = updatePaymentTransaction(
      freshTx.id,
      {
        status: 'paid',
        providerTransactionId: result.providerTransactionId,
        providerInvoiceId: result.providerInvoiceId || freshTx.providerInvoiceId || null,
        providerPaymentMethod: resolvedMethod,
        paymentMethod: resolvedMethod,
        failureReason: null,
        verifiedAt: settleIso,
        updatedAt: settleIso
      },
      postDb
    );

    // Sync order payment fields ONLY — strictly preserve order fulfilment status (`freshOrder.status`)
    const orderIdx = postDb.store_orders.findIndex((o) => o.id === freshOrder.id);
    if (orderIdx >= 0) {
      postDb.store_orders[orderIdx] = {
        ...postDb.store_orders[orderIdx],
        paymentStatus: 'paid',
        paymentMethod: resolvedMethod,
        trxId: result.providerTransactionId || postDb.store_orders[orderIdx].trxId,
        paymentFailed: false
      };
    }

    appendAuditLog(postDb, {
      actor: `verify:${freshTx.provider}`,
      actorRole: 'super_admin',
      action: `Verified payment ${freshTx.internalTransactionId} (${resolvedMethod}, ৳${freshTx.amount}) for order #${freshOrder.id}`,
      category: 'order',
      status: 'success',
      details: `Provider invoice ${result.providerInvoiceId || '-'}, provider txn ${result.providerTransactionId || '-'}; order fulfilment status preserved (${freshOrder.status}).`
    });
    writeDb(postDb);

    return {
      ...result,
      transaction: updatedTx || freshTx
    };
  }

  if (result.providerStatus === 'FAILED' && result.status === 'failed') {
    if (isAllowedTransactionStatusTransition(freshTx.status, 'failed')) {
      const updatedTx = updatePaymentTransaction(
        freshTx.id,
        {
          status: 'failed',
          providerTransactionId: result.providerTransactionId || freshTx.providerTransactionId,
          failureReason: result.reason,
          updatedAt: new Date().toISOString()
        },
        postDb
      );
      // Order remains unpaid, order.status preserved, stock untouched per Milestone 2 Phase 7
      const orderIdx = postDb.store_orders.findIndex((o) => o.id === freshOrder.id);
      if (orderIdx >= 0 && postDb.store_orders[orderIdx].paymentStatus !== 'paid') {
        postDb.store_orders[orderIdx] = {
          ...postDb.store_orders[orderIdx],
          paymentStatus: 'unpaid',
          paymentFailed: true
        };
      }
      appendAuditLog(postDb, {
        actor: `verify:${freshTx.provider}`,
        actorRole: 'super_admin',
        action: `Payment FAILED verified for ${freshTx.internalTransactionId} (order #${freshOrder.id})`,
        category: 'order',
        status: 'warning',
        details: `${result.reason} Order remains unpaid and active without automatic cancellation.`
      });
      writeDb(postDb);
      return {
        ...result,
        transaction: updatedTx || freshTx
      };
    }
  }

  // Pending or unverified/malformed: keep order unpaid and preserve current status
  if (!result.ok) {
    appendAuditLog(postDb, {
      actor: `verify:${freshTx.provider}`,
      actorRole: 'super_admin',
      action: `Payment verification incomplete for ${freshTx.internalTransactionId}`,
      category: 'security',
      status: 'warning',
      details: result.reason
    });
    writeDb(postDb);
  }

  return {
    ...result,
    transaction: freshTx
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
  verification?: VerifyPaymentResult & {
    transaction?: PaymentTransactionRecord;
    alreadyPaid?: boolean;
  };
  message: string;
}> {
  if (!isValidPaymentProvider(input.provider)) {
    throw new Error('Unsupported payment provider for webhook processing.');
  }

  const provider: PaymentProviderId = input.provider;
  const payloadHash = computeWebhookPayloadHash(input.rawPayload);

  const rawObj =
    input.rawPayload && typeof input.rawPayload === 'object' && !Array.isArray(input.rawPayload)
      ? (input.rawPayload as Record<string, unknown>)
      : {};
  const hintedRef = sanitizePaymentReference(
    rawObj.invoice_id || rawObj.val_id,
    80
  );
  const hintedStatus = sanitizePlainText(String(rawObj.status || ''), 32).trim();

  const cleanEventRef =
    sanitizePlainText(String(input.eventReference || ''), 128).trim() ||
    (hintedRef
      ? `${provider}_${hintedRef}_${hintedStatus || 'cb'}_${payloadHash.slice(0, 10)}`
      : `wh_${payloadHash.slice(0, 24)}`);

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

  // For live providers with server-to-server verification callbacks (e.g. ZiNi Pay),
  // match the stored internal transaction and call the authoritative verification endpoint.
  if (callbackResult.ok && callbackResult.requiresServerVerification && provider === 'zinipay') {
    const matchedTx = findZiniPayTransactionByReference(
      {
        valId: callbackResult.valId,
        invoiceId: callbackResult.invoiceId
      },
      db
    );

    if (!matchedTx) {
      const failedRecord = recordWebhookEvent(
        {
          provider,
          eventReference: cleanEventRef,
          transactionId: cleanTxId,
          payloadHash,
          processingStatus: 'failed',
          processedAt: new Date().toISOString(),
          errorMessage: 'Callback references an unknown transaction.'
        },
        db
      );
      appendAuditLog(db, {
        actor: `webhook:${provider}`,
        actorRole: 'super_admin',
        action: `Rejected unmatched ZiNi Pay callback (${cleanEventRef})`,
        category: 'security',
        status: 'warning',
        details: 'No internal transaction matched callback invoice_id or val_id.'
      });
      writeDb(db);
      return {
        ok: false,
        duplicate: false,
        event: failedRecord,
        message: 'Callback does not match any known payment transaction.'
      };
    }

    // Record callback event first so concurrent identical webhooks immediately dedupe cleanly
    const initialRecord = recordWebhookEvent(
      {
        provider,
        eventReference: cleanEventRef,
        transactionId: matchedTx.id,
        payloadHash,
        processingStatus: 'received',
        processedAt: null,
        errorMessage: null
      },
      db
    );
    writeDb(db);

    const verification = await verifyPaymentWithProvider(matchedTx.id, {
      forceBypassCooldown: true
    });

    const afterDb = readDb();
    const evtIdx = afterDb.payment_webhook_events.findIndex((e) => e.id === initialRecord.id);
    const finalizedStatus = verification.ok ? 'processed' : 'failed';
    if (evtIdx >= 0) {
      afterDb.payment_webhook_events[evtIdx] = {
        ...afterDb.payment_webhook_events[evtIdx],
        processingStatus: finalizedStatus,
        processedAt: new Date().toISOString(),
        errorMessage: verification.ok ? null : verification.reason
      };
    }
    appendAuditLog(afterDb, {
      actor: `webhook:${provider}`,
      actorRole: 'super_admin',
      action: `Processed ZiNi Pay webhook for ${matchedTx.internalTransactionId}`,
      category: 'security',
      status: verification.ok ? 'success' : 'warning',
      details: verification.reason
    });
    writeDb(afterDb);

    return {
      ok: verification.ok,
      duplicate: false,
      event: evtIdx >= 0 ? afterDb.payment_webhook_events[evtIdx] : initialRecord,
      verification,
      message: verification.reason
    };
  }

  // Non-verified stub or manual/deferred provider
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

let isReconcileSweepRunning = false;
let reconcileSchedulerTimer: ReturnType<typeof setInterval> | null = null;

export async function reconcilePendingZiniPayTransactions(options: {
  limit?: number;
  forceBypassCooldown?: boolean;
} = {}): Promise<{
  ok: boolean;
  alreadyRunning?: boolean;
  scanned: number;
  settled: number;
  failed: number;
  stillPending: number;
  skippedCooldown: number;
  errors: number;
}> {
  if (isReconcileSweepRunning) {
    return {
      ok: true,
      alreadyRunning: true,
      scanned: 0,
      settled: 0,
      failed: 0,
      stillPending: 0,
      skippedCooldown: 0,
      errors: 0
    };
  }

  const config = getResolvedZiniPayConfig();
  if (!config.isConfigured) {
    return {
      ok: true,
      scanned: 0,
      settled: 0,
      failed: 0,
      stillPending: 0,
      skippedCooldown: 0,
      errors: 0
    };
  }

  isReconcileSweepRunning = true;
  try {
    const db = readDb();
    const maxBatch = Math.max(1, Math.min(25, Number(options.limit) || 10));
    const candidates = (db.payment_transactions || [])
      .filter((tx) => {
        if (tx.provider !== 'zinipay') return false;
        if (tx.status !== 'pending' && tx.status !== 'processing') return false;
        if (!tx.providerInvoiceId && !tx.providerReference) return false;
        if ((Number(tx.verificationAttempts) || 0) >= MAX_RECONCILE_ATTEMPTS) return false;
        const ord = db.store_orders.find((o) => o.id === tx.orderId);
        if (!ord || ord.status === 'cancelled' || ord.paymentStatus === 'paid') return false;
        return true;
      })
      .slice(0, maxBatch);

    let settled = 0;
    let failed = 0;
    let stillPending = 0;
    let skippedCooldown = 0;
    let errors = 0;

    for (const tx of candidates) {
      const res = await verifyPaymentWithProvider(tx.id, {
        forceBypassCooldown: Boolean(options.forceBypassCooldown)
      });
      if (res.skippedCooldown) {
        skippedCooldown++;
      } else if (res.verified && res.status === 'paid') {
        settled++;
      } else if (res.status === 'failed' || res.status === 'expired') {
        failed++;
      } else if (res.ok) {
        stillPending++;
      } else {
        errors++;
      }
    }

    return {
      ok: true,
      scanned: candidates.length,
      settled,
      failed,
      stillPending,
      skippedCooldown,
      errors
    };
  } finally {
    isReconcileSweepRunning = false;
  }
}

export function startZiniPayReconciliationScheduler(): void {
  if (reconcileSchedulerTimer) return;
  const config = getResolvedZiniPayConfig();
  const intervalMs = Math.max(60_000, config.reconcileSchedulerIntervalMs || 300_000);
  reconcileSchedulerTimer = setInterval(() => {
    reconcilePendingZiniPayTransactions({ limit: 10, forceBypassCooldown: false }).catch(
      () => {}
    );
  }, intervalMs);
  if (typeof reconcileSchedulerTimer.unref === 'function') {
    reconcileSchedulerTimer.unref();
  }
}

export function stopZiniPayReconciliationScheduler(): void {
  if (reconcileSchedulerTimer) {
    clearInterval(reconcileSchedulerTimer);
    reconcileSchedulerTimer = null;
  }
}
