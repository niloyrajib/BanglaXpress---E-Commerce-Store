import type { Order } from '../../src/types.ts';
import type { AdminRole } from '../../src/types/dropship.ts';
import { appendAuditLog, readDb, writeDb } from '../db.ts';
import {
  PAYMENT_PERSISTENCE_CONCURRENCY_NOTE,
  createPaymentTransaction,
  ensurePaymentCollections,
  findTransactionByCallbackTokenHash,
  findTransactionByIdempotencyKey,
  findZiniPayTransactionByReference,
  getPaymentTransactionById,
  getPaymentTransactionsByOrderId,
  listPaymentTransactions,
  updatePaymentTransaction
} from './paymentRepository.ts';
import {
  canCustomerAccessOrderPayment,
  generatePaymentTransactionIds,
  generateUnpredictableCallbackToken,
  hashCallbackToken,
  isAllowedTransactionStatusTransition,
  isValidPaymentProvider,
  isValidTransactionStatus,
  normalizePaymentCurrency,
  sanitizeIdempotencyKey,
  sanitizePaymentMethodLabel,
  sanitizePaymentReference,
  toSafePublicTransaction,
  validateAuthoritativeAmount,
  validateZiniPayPaymentUrl,
  verifyOrderPaymentCapabilityToken
} from './paymentSecurity.ts';
import type {
  PaymentProviderId,
  PaymentTransactionRecord,
  PaymentTransactionStatus,
  PublicPaymentTransaction
} from './paymentTypes.ts';
import {
  getPaymentProviderAdapter,
  listRegisteredPaymentProviders
} from './providers/providerInterface.ts';
import { verifyPaymentWithProvider } from './verification/paymentVerification.ts';
import { getMaskedZiniPayConfigForAdmin, getResolvedZiniPayConfig } from './ziniPayConfig.ts';

export class PaymentServiceError extends Error {
  statusCode: number;
  code: string;

  constructor(statusCode: number, code: string, message: string) {
    super(message);
    this.statusCode = statusCode;
    this.code = code;
  }
}

export function getPaymentHealthStatus() {
  const db = readDb();
  const { transactions, webhookEvents } = ensurePaymentCollections(db);
  const ziniAdminMeta = getMaskedZiniPayConfigForAdmin();
  return {
    ok: true,
    service: 'BanglaXpress Pay',
    milestone: 2,
    status: 'operational',
    liveGatewayExecutionEnabled: ziniAdminMeta.isConfigured,
    webhookEndpointsEnabled: true,
    persistenceMode: 'json_file',
    concurrencyLimitation: PAYMENT_PERSISTENCE_CONCURRENCY_NOTE,
    providers: listRegisteredPaymentProviders(),
    ziniPay: {
      enabled: ziniAdminMeta.enabled,
      environment: ziniAdminMeta.environment,
      isConfigured: ziniAdminMeta.isConfigured
    },
    stats: {
      totalTransactions: transactions.length,
      pendingTransactions: transactions.filter((t) => t.status === 'pending').length,
      paidTransactions: transactions.filter((t) => t.status === 'paid').length,
      totalWebhookEvents: webhookEvents.length
    },
    timestamp: new Date().toISOString()
  };
}

export async function createPaymentTransactionForOrder(input: {
  orderId: unknown;
  provider?: unknown;
  paymentMethod?: unknown;
  amount?: unknown;
  currency?: unknown;
  idempotencyKey?: unknown;
  providerReference?: unknown;
  actorType: 'customer' | 'admin' | 'guest_capability';
  customerId?: string;
  paymentToken?: unknown;
  adminActor?: string;
  adminRole?: AdminRole;
}): Promise<{
  deduplicated: boolean;
  transaction: PublicPaymentTransaction;
  record: PaymentTransactionRecord;
  deferredLiveIntegration: boolean;
  message: string;
}> {
  const cleanOrderId = sanitizePaymentReference(input.orderId, 64);
  if (!cleanOrderId) {
    throw new PaymentServiceError(400, 'INVALID_ORDER_ID', 'Valid orderId is required.');
  }

  const rawProvider =
    input.provider === undefined || input.provider === null || input.provider === ''
      ? 'manual'
      : input.provider;
  if (!isValidPaymentProvider(rawProvider)) {
    throw new PaymentServiceError(
      400,
      'UNSUPPORTED_PAYMENT_PROVIDER',
      'Unsupported payment provider. Allowed providers: zinipay, banglaqr, manual, future_custom.'
    );
  }
  const provider: PaymentProviderId = rawProvider;

  const currencyCheck = normalizePaymentCurrency(input.currency);
  if (!currencyCheck.valid) {
    throw new PaymentServiceError(
      400,
      'INVALID_CURRENCY',
      currencyCheck.error || 'Unsupported payment currency.'
    );
  }

  const idemCheck = sanitizeIdempotencyKey(input.idempotencyKey);
  if (!idemCheck.valid) {
    throw new PaymentServiceError(
      400,
      'INVALID_IDEMPOTENCY_KEY',
      idemCheck.error || 'Invalid idempotency key.'
    );
  }

  const db = readDb();
  ensurePaymentCollections(db);

  const authorizeOrderAccess = (orderObj: Order | undefined): boolean => {
    if (input.actorType === 'admin') return true;
    if (input.customerId && canCustomerAccessOrderPayment(orderObj, input.customerId)) {
      return true;
    }
    if (
      input.paymentToken &&
      verifyOrderPaymentCapabilityToken(input.paymentToken, orderObj)
    ) {
      return true;
    }
    return false;
  };

  // Idempotency short-circuit within JSON DB
  if (idemCheck.value) {
    const existingByIdem = findTransactionByIdempotencyKey(idemCheck.value, db);
    if (existingByIdem) {
      if (existingByIdem.orderId !== cleanOrderId) {
        throw new PaymentServiceError(
          409,
          'IDEMPOTENCY_KEY_CONFLICT',
          'Idempotency key is already associated with a different order.'
        );
      }
      const linkedOrder = db.store_orders.find((o) => o.id === existingByIdem.orderId);
      if (!authorizeOrderAccess(linkedOrder)) {
        throw new PaymentServiceError(
          403,
          'PAYMENT_ACCESS_DENIED',
          'You do not have permission to access this payment transaction.'
        );
      }
      if (existingByIdem.paymentUrl && existingByIdem.provider === 'zinipay') {
        const checkUrl = validateZiniPayPaymentUrl(existingByIdem.paymentUrl);
        if (!checkUrl.valid) {
          throw new PaymentServiceError(
            502,
            'INVALID_PAYMENT_URL',
            'Stored payment checkout URL failed domain validation.'
          );
        }
      }
      return {
        deduplicated: true,
        transaction: toSafePublicTransaction(existingByIdem),
        record: existingByIdem,
        deferredLiveIntegration: !getPaymentProviderAdapter(existingByIdem.provider)
          .isLiveIntegrationReady,
        message: 'Existing payment transaction returned for idempotency key.'
      };
    }
  }

  const order: Order | undefined = db.store_orders.find((o) => o.id === cleanOrderId);
  if (!order) {
    throw new PaymentServiceError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  if (!authorizeOrderAccess(order)) {
    throw new PaymentServiceError(
      403,
      'PAYMENT_ACCESS_DENIED',
      'You do not have permission to initiate payment for this order.'
    );
  }

  if (order.status === 'cancelled') {
    throw new PaymentServiceError(
      409,
      'ORDER_NOT_PAYABLE',
      `Cannot initiate payment for a ${order.status} order.`
    );
  }
  if (order.paymentStatus === 'paid') {
    throw new PaymentServiceError(
      409,
      'ORDER_ALREADY_PAID',
      'Order is already marked as paid.'
    );
  }

  // Always compute/validate authoritative amount from server order record
  const amountCheck = validateAuthoritativeAmount(order.total, input.amount);
  if (!amountCheck.valid) {
    throw new PaymentServiceError(
      400,
      'AMOUNT_MISMATCH',
      amountCheck.error || 'Submitted amount does not match order total.'
    );
  }

  const cleanMethod = sanitizePaymentMethodLabel(
    input.paymentMethod || order.paymentMethod || (provider === 'zinipay' ? 'zinipay' : 'manual')
  );
  const cleanProviderRef = sanitizePaymentReference(
    input.providerReference ?? (order.trxId || null),
    120
  );

  // Reuse active pending transaction cleanly (prevents duplicate invoice creation on retries)
  const activeExisting = getPaymentTransactionsByOrderId(order.id, db).find(
    (tx) =>
      tx.provider === provider &&
      (tx.status === 'pending' || tx.status === 'processing') &&
      (!tx.expiresAt || Date.parse(tx.expiresAt) > Date.now()) &&
      (provider !== 'zinipay' || Boolean(tx.paymentUrl && tx.providerInvoiceId))
  );
  if (activeExisting) {
    if (provider === 'zinipay' && activeExisting.paymentUrl) {
      const checkUrl = validateZiniPayPaymentUrl(activeExisting.paymentUrl);
      if (!checkUrl.valid) {
        throw new PaymentServiceError(
          502,
          'INVALID_PAYMENT_URL',
          'Stored ZiNi Pay checkout URL failed domain validation.'
        );
      }
    }
    return {
      deduplicated: true,
      transaction: toSafePublicTransaction(activeExisting),
      record: activeExisting,
      deferredLiveIntegration: !getPaymentProviderAdapter(activeExisting.provider)
        .isLiveIntegrationReady,
      message: 'Active pending payment transaction reused.'
    };
  }

  const { id, internalTransactionId } = generatePaymentTransactionIds();
  const callbackCreds =
    provider === 'zinipay' ? generateUnpredictableCallbackToken() : null;

  const adapter = getPaymentProviderAdapter(provider);
  let initResult;
  try {
    initResult = await adapter.initializePayment({
      internalTransactionId,
      orderId: order.id,
      amount: amountCheck.amount,
      currency: currencyCheck.currency,
      paymentMethod: cleanMethod,
      providerReference: cleanProviderRef,
      customerName: order.customerName,
      customerEmail: order.customerEmail || order.registeredCustomerEmail,
      customerPhone: order.phone,
      customerId: order.customerId || null,
      callbackToken: callbackCreds?.rawToken || null
    });
  } catch (err) {
    throw new PaymentServiceError(
      502,
      'PROVIDER_INIT_FAILED',
      err instanceof Error ? err.message : 'Payment provider invoice initialization failed.'
    );
  }

  if (provider === 'zinipay' && initResult.paymentUrl) {
    const urlCheck = validateZiniPayPaymentUrl(initResult.paymentUrl);
    if (!urlCheck.valid) {
      throw new PaymentServiceError(
        502,
        'INVALID_PAYMENT_URL',
        urlCheck.error || 'ZiNi Pay returned an unsafe or invalid checkout URL.'
      );
    }
  }

  // Re-read DB after network I/O so concurrent edits aren't overwritten
  const freshDb = readDb();
  ensurePaymentCollections(freshDb);

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAtIso =
    provider === 'manual'
      ? null
      : new Date(now.getTime() + 60 * 60 * 1000).toISOString();

  const safeInitialStatus: PaymentTransactionStatus =
    initResult.status === 'processing' ? 'processing' : 'pending';

  const newRecord: PaymentTransactionRecord = {
    id,
    internalTransactionId,
    orderId: order.id,
    provider,
    amount: amountCheck.amount,
    currency: currencyCheck.currency,
    paymentMethod: cleanMethod,
    status: safeInitialStatus,
    providerTransactionId: initResult.providerTransactionId,
    providerInvoiceId: initResult.providerInvoiceId || null,
    providerReference: initResult.providerReference || cleanProviderRef,
    providerPaymentMethod: null,
    paymentUrl: initResult.paymentUrl,
    idempotencyKey: idemCheck.value,
    failureReason: null,
    callbackTokenHash: callbackCreds?.tokenHash || null,
    callbackTokenExpiresAt: callbackCreds?.expiresAt || null,
    verificationAttempts: 0,
    lastVerificationAttemptAt: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    expiresAt: expiresAtIso,
    verifiedAt: null
  };

  createPaymentTransaction(newRecord, freshDb);
  appendAuditLog(freshDb, {
    actor:
      input.actorType === 'admin'
        ? input.adminActor || 'Admin'
        : input.customerId
        ? `customer:${input.customerId}`
        : `guest:${order.id}`,
    actorRole: input.actorType === 'admin' ? input.adminRole || 'super_admin' : 'order_manager',
    action: `Created payment transaction ${newRecord.internalTransactionId} (${provider}, ৳${newRecord.amount}) for order #${order.id}`,
    category: 'order',
    status: 'success',
    details: initResult.message
  });
  writeDb(freshDb);

  return {
    deduplicated: false,
    transaction: toSafePublicTransaction(newRecord),
    record: newRecord,
    deferredLiveIntegration: initResult.deferredLiveIntegration,
    message: initResult.message
  };
}

export async function initiateZiniPayPaymentForOrder(input: {
  orderId: unknown;
  idempotencyKey?: unknown;
  actorType: 'customer' | 'admin' | 'guest_capability';
  customerId?: string;
  paymentToken?: unknown;
  adminActor?: string;
  adminRole?: AdminRole;
}): Promise<{
  ok: true;
  transactionId: string;
  paymentUrl: string;
  status: PaymentTransactionStatus;
  deduplicated: boolean;
}> {
  const ziniConfig = getResolvedZiniPayConfig();
  if (!ziniConfig.enabled) {
    throw new PaymentServiceError(
      503,
      'ZINIPAY_DISABLED',
      'ZiNi Pay online payment is currently disabled.'
    );
  }
  if (!ziniConfig.isConfigured) {
    throw new PaymentServiceError(
      503,
      'ZINIPAY_NOT_CONFIGURED',
      'ZiNi Pay API credentials are not configured on the server.'
    );
  }

  const created = await createPaymentTransactionForOrder({
    orderId: input.orderId,
    provider: 'zinipay',
    paymentMethod: 'zinipay',
    currency: 'BDT',
    idempotencyKey: input.idempotencyKey,
    actorType: input.actorType,
    customerId: input.customerId,
    paymentToken: input.paymentToken,
    adminActor: input.adminActor,
    adminRole: input.adminRole
  });

  const urlCheck = validateZiniPayPaymentUrl(created.transaction.paymentUrl);
  if (!urlCheck.valid) {
    throw new PaymentServiceError(
      502,
      'INVALID_PAYMENT_URL',
      urlCheck.error || 'Unable to generate a verified ZiNi Pay checkout URL.'
    );
  }

  return {
    ok: true,
    transactionId: created.transaction.internalTransactionId,
    paymentUrl: urlCheck.url,
    status: created.transaction.status,
    deduplicated: created.deduplicated
  };
}

export async function handleZiniPayBrowserReturn(input: {
  cbToken: unknown;
  invoiceId?: unknown;
  valId?: unknown;
}): Promise<{
  outcome: 'paid' | 'pending' | 'failed' | 'invalid';
  transactionRef?: string;
  reason: string;
}> {
  const rawToken = String(input.cbToken || '').trim();
  if (!rawToken || rawToken.length < 16) {
    return {
      outcome: 'invalid',
      reason: 'Missing or invalid payment return callback token.'
    };
  }

  const db = readDb();
  const tokenHash = hashCallbackToken(rawToken);
  const tx = findTransactionByCallbackTokenHash(tokenHash, db);
  if (!tx || tx.provider !== 'zinipay') {
    return {
      outcome: 'invalid',
      reason: 'Payment callback reference was not recognized.'
    };
  }

  if (tx.callbackTokenExpiresAt && Date.parse(tx.callbackTokenExpiresAt) <= Date.now()) {
    return {
      outcome: 'invalid',
      transactionRef: tx.internalTransactionId,
      reason: 'Payment callback link has expired.'
    };
  }

  const suppliedValId = sanitizePaymentReference(input.valId, 120);
  if (suppliedValId && suppliedValId !== tx.internalTransactionId) {
    return {
      outcome: 'invalid',
      reason: 'Callback val_id mismatch.'
    };
  }

  const suppliedInvoiceId = sanitizePaymentReference(input.invoiceId, 120);
  if (suppliedInvoiceId && tx.providerInvoiceId && suppliedInvoiceId !== tx.providerInvoiceId) {
    return {
      outcome: 'invalid',
      reason: 'Callback invoice_id mismatch.'
    };
  }

  // Always call authoritative server-side verification regardless of browser query parameters
  const verified = await verifyPaymentWithProvider(tx.id, {
    forceBypassCooldown: true
  });

  if (verified.verified && verified.status === 'paid') {
    return {
      outcome: 'paid',
      transactionRef: tx.internalTransactionId,
      reason: verified.reason
    };
  }
  if (verified.status === 'failed' || verified.status === 'expired' || verified.status === 'cancelled') {
    return {
      outcome: 'failed',
      transactionRef: tx.internalTransactionId,
      reason: verified.reason
    };
  }
  return {
    outcome: 'pending',
    transactionRef: tx.internalTransactionId,
    reason: verified.reason
  };
}

export async function handleZiniPayBrowserCancel(input: {
  cbToken: unknown;
  invoiceId?: unknown;
  valId?: unknown;
}): Promise<{
  cancelled: boolean;
  alreadyPaid: boolean;
  transactionRef?: string;
  reason: string;
}> {
  const rawToken = String(input.cbToken || '').trim();
  if (!rawToken || rawToken.length < 16) {
    return {
      cancelled: false,
      alreadyPaid: false,
      reason: 'Invalid cancel callback token.'
    };
  }

  const db = readDb();
  const tokenHash = hashCallbackToken(rawToken);
  const tx = findTransactionByCallbackTokenHash(tokenHash, db);
  if (!tx || tx.provider !== 'zinipay') {
    return {
      cancelled: false,
      alreadyPaid: false,
      reason: 'Payment transaction reference not found.'
    };
  }

  if (tx.status === 'paid') {
    return {
      cancelled: false,
      alreadyPaid: true,
      transactionRef: tx.internalTransactionId,
      reason: 'Payment was already verified as paid.'
    };
  }

  if (tx.callbackTokenExpiresAt && Date.parse(tx.callbackTokenExpiresAt) <= Date.now()) {
    return {
      cancelled: false,
      alreadyPaid: false,
      transactionRef: tx.internalTransactionId,
      reason: 'Payment cancel callback token expired.'
    };
  }

  if (tx.status === 'pending' || tx.status === 'processing') {
    updatePaymentTransaction(
      tx.id,
      {
        status: 'cancelled',
        failureReason: 'Customer cancelled ZiNi Pay checkout.',
        updatedAt: new Date().toISOString()
      },
      db
    );
    appendAuditLog(db, {
      actor: `customer:${tx.orderId}`,
      actorRole: 'order_manager',
      action: `Customer cancelled ZiNi Pay payment ${tx.internalTransactionId} (order #${tx.orderId})`,
      category: 'order',
      status: 'warning',
      details: 'Order remains unpaid and active without automatic cancellation.'
    });
    writeDb(db);
  }

  return {
    cancelled: true,
    alreadyPaid: false,
    transactionRef: tx.internalTransactionId,
    reason: 'Payment checkout cancelled.'
  };
}

export function getAuthorizedPaymentTransaction(input: {
  transactionId: string;
  isAdmin: boolean;
  canViewAll?: boolean;
  customerId?: string;
  paymentToken?: unknown;
}): PublicPaymentTransaction {
  const cleanId = sanitizePaymentReference(input.transactionId, 80);
  if (!cleanId) {
    throw new PaymentServiceError(400, 'INVALID_TRANSACTION_ID', 'Transaction ID is required.');
  }

  const db = readDb();
  const tx = getPaymentTransactionById(cleanId, db);
  if (!tx) {
    throw new PaymentServiceError(
      404,
      'TRANSACTION_NOT_FOUND',
      'Payment transaction not found.'
    );
  }

  if (input.isAdmin) {
    if (!input.canViewAll) {
      throw new PaymentServiceError(
        403,
        'ADMIN_PERMISSION_DENIED',
        'Admin role lacks permission to view payment transactions.'
      );
    }
    return toSafePublicTransaction(tx);
  }

  const linkedOrder = db.store_orders.find((o) => o.id === tx.orderId);
  const allowedCustomer = canCustomerAccessOrderPayment(linkedOrder, input.customerId);
  const allowedGuestToken = verifyOrderPaymentCapabilityToken(
    input.paymentToken,
    linkedOrder
  );

  if (!allowedCustomer && !allowedGuestToken) {
    throw new PaymentServiceError(
      403,
      'PAYMENT_ACCESS_DENIED',
      'You do not have permission to view this payment transaction.'
    );
  }

  return toSafePublicTransaction(tx);
}

export async function verifyAuthorizedZiniPayPayment(input: {
  transactionId?: unknown;
  invoiceId?: unknown;
  valId?: unknown;
  orderId?: unknown;
  isAdmin: boolean;
  canManagePayments?: boolean;
  customerId?: string;
  paymentToken?: unknown;
}) {
  const db = readDb();
  let tx: PaymentTransactionRecord | undefined;

  if (input.transactionId) {
    tx = getPaymentTransactionById(String(input.transactionId), db);
  }
  if (!tx && (input.valId || input.invoiceId)) {
    tx = findZiniPayTransactionByReference(
      {
        valId: sanitizePaymentReference(input.valId, 120),
        invoiceId: sanitizePaymentReference(input.invoiceId, 120)
      },
      db
    );
  }

  if (!tx) {
    throw new PaymentServiceError(
      404,
      'TRANSACTION_NOT_FOUND',
      'Payment transaction not found.'
    );
  }

  if (input.isAdmin) {
    if (!input.canManagePayments) {
      throw new PaymentServiceError(
        403,
        'ADMIN_PERMISSION_DENIED',
        'Your admin role lacks permission to verify payment transactions.'
      );
    }
  } else {
    const linkedOrder = db.store_orders.find((o) => o.id === tx.orderId);
    const allowedCustomer = canCustomerAccessOrderPayment(linkedOrder, input.customerId);
    const allowedGuestToken = verifyOrderPaymentCapabilityToken(
      input.paymentToken,
      linkedOrder
    );
    if (!allowedCustomer && !allowedGuestToken) {
      throw new PaymentServiceError(
        403,
        'PAYMENT_ACCESS_DENIED',
        'You do not have permission to verify this payment transaction.'
      );
    }
  }

  const verification = await verifyPaymentWithProvider(tx.id, {
    expectedOrderId: input.orderId ? sanitizePaymentReference(input.orderId, 64) || undefined : undefined,
    forceBypassCooldown: true
  });

  const latestDb = readDb();
  const latestTx = getPaymentTransactionById(tx.id, latestDb) || verification.transaction || tx;

  return {
    ok: verification.ok,
    verified: verification.verified,
    alreadyPaid: Boolean(verification.alreadyPaid),
    status: latestTx.status,
    providerStatus: verification.providerStatus,
    reason: verification.reason,
    transaction: toSafePublicTransaction(latestTx)
  };
}

export function listAdminPaymentTransactions(filters: {
  status?: unknown;
  provider?: unknown;
  orderId?: unknown;
  page?: unknown;
  limit?: unknown;
}) {
  const status =
    filters.status !== undefined &&
    filters.status !== '' &&
    isValidTransactionStatus(filters.status)
      ? filters.status
      : undefined;
  if (filters.status !== undefined && filters.status !== '' && !status) {
    throw new PaymentServiceError(400, 'INVALID_STATUS_FILTER', 'Invalid payment status filter.');
  }

  const provider =
    filters.provider !== undefined &&
    filters.provider !== '' &&
    isValidPaymentProvider(filters.provider)
      ? filters.provider
      : undefined;
  if (filters.provider !== undefined && filters.provider !== '' && !provider) {
    throw new PaymentServiceError(
      400,
      'INVALID_PROVIDER_FILTER',
      'Invalid payment provider filter.'
    );
  }

  const orderId = sanitizePaymentReference(filters.orderId, 64) || undefined;
  const result = listPaymentTransactions({
    status,
    provider,
    orderId,
    page: Number(filters.page) || 1,
    limit: Number(filters.limit) || 25
  });

  return {
    ok: true,
    transactions: result.items.map(toSafePublicTransaction),
    pagination: {
      total: result.total,
      page: result.page,
      limit: result.limit,
      totalPages: Math.max(1, Math.ceil(result.total / result.limit))
    }
  };
}

export function updateTransactionStatusByAdmin(input: {
  transactionId: string;
  nextStatus: PaymentTransactionStatus;
  failureReason?: string | null;
  providerTransactionId?: string | null;
  adminActor: string;
  adminRole: AdminRole;
  canManagePayments: boolean;
}): PublicPaymentTransaction {
  if (!input.canManagePayments) {
    throw new PaymentServiceError(
      403,
      'ADMIN_PERMISSION_DENIED',
      'Your admin role does not have permission to update payment transactions.'
    );
  }
  if (!isValidTransactionStatus(input.nextStatus)) {
    throw new PaymentServiceError(400, 'INVALID_STATUS', 'Invalid target transaction status.');
  }

  const db = readDb();
  const tx = getPaymentTransactionById(input.transactionId, db);
  if (!tx) {
    throw new PaymentServiceError(404, 'TRANSACTION_NOT_FOUND', 'Payment transaction not found.');
  }

  if (!isAllowedTransactionStatusTransition(tx.status, input.nextStatus)) {
    throw new PaymentServiceError(
      409,
      'INVALID_STATUS_TRANSITION',
      `Cannot transition payment transaction from "${tx.status}" to "${input.nextStatus}".`
    );
  }

  const nowIso = new Date().toISOString();
  const updated = updatePaymentTransaction(
    tx.id,
    {
      status: input.nextStatus,
      providerTransactionId:
        input.providerTransactionId !== undefined
          ? sanitizePaymentReference(input.providerTransactionId, 120)
          : tx.providerTransactionId,
      failureReason:
        input.nextStatus === 'failed' ||
        input.nextStatus === 'cancelled' ||
        input.nextStatus === 'expired'
          ? sanitizePaymentReference(input.failureReason, 240) || tx.failureReason
          : input.nextStatus === 'paid'
          ? null
          : tx.failureReason,
      verifiedAt: input.nextStatus === 'paid' ? tx.verifiedAt || nowIso : tx.verifiedAt,
      updatedAt: nowIso
    },
    db
  );

  // Sync order paymentStatus only — NEVER modify order fulfilment status (`order.status`)
  const orderIdx = db.store_orders.findIndex((o) => o.id === tx.orderId);
  if (orderIdx >= 0) {
    const nextOrderPaymentStatus = input.nextStatus === 'paid' ? 'paid' : 'unpaid';
    db.store_orders[orderIdx] = {
      ...db.store_orders[orderIdx],
      paymentStatus: nextOrderPaymentStatus
    };
  }

  appendAuditLog(db, {
    actor: input.adminActor,
    actorRole: input.adminRole,
    action: `Updated payment ${tx.internalTransactionId} (${tx.status} -> ${input.nextStatus})`,
    category: 'order',
    status: 'success',
    details: `Order #${tx.orderId} payment status synced without altering order fulfilment status.`
  });
  writeDb(db);

  return toSafePublicTransaction(updated!);
}
