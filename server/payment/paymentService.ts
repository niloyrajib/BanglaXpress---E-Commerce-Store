import type { Order } from '../../src/types.ts';
import type { AdminRole } from '../../src/types/dropship.ts';
import { appendAuditLog, readDb, writeDb } from '../db.ts';
import {
  PAYMENT_PERSISTENCE_CONCURRENCY_NOTE,
  createPaymentTransaction,
  ensurePaymentCollections,
  findTransactionByIdempotencyKey,
  getPaymentTransactionById,
  getPaymentTransactionsByOrderId,
  listPaymentTransactions,
  updatePaymentTransaction
} from './paymentRepository.ts';
import {
  canCustomerAccessOrderPayment,
  generatePaymentTransactionIds,
  isAllowedTransactionStatusTransition,
  isValidPaymentProvider,
  isValidTransactionStatus,
  normalizePaymentCurrency,
  sanitizeIdempotencyKey,
  sanitizePaymentMethodLabel,
  sanitizePaymentReference,
  toSafePublicTransaction,
  validateAuthoritativeAmount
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
  return {
    ok: true,
    service: 'BanglaXpress Pay',
    milestone: 1,
    status: 'operational',
    liveGatewayExecutionEnabled: false,
    webhookEndpointsEnabled: false,
    persistenceMode: 'json_file',
    concurrencyLimitation: PAYMENT_PERSISTENCE_CONCURRENCY_NOTE,
    providers: listRegisteredPaymentProviders(),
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
  actorType: 'customer' | 'admin';
  customerId?: string;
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

  const rawProvider = input.provider === undefined || input.provider === null || input.provider === ''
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
      if (input.actorType === 'customer') {
        const linkedOrder = db.store_orders.find((o) => o.id === existingByIdem.orderId);
        if (!canCustomerAccessOrderPayment(linkedOrder, input.customerId)) {
          throw new PaymentServiceError(
            403,
            'PAYMENT_ACCESS_DENIED',
            'You do not have permission to access this payment transaction.'
          );
        }
      }
      return {
        deduplicated: true,
        transaction: toSafePublicTransaction(existingByIdem),
        record: existingByIdem,
        deferredLiveIntegration: !getPaymentProviderAdapter(existingByIdem.provider).isLiveIntegrationReady,
        message: 'Existing payment transaction returned for idempotency key.'
      };
    }
  }

  const order: Order | undefined = db.store_orders.find((o) => o.id === cleanOrderId);
  if (!order) {
    throw new PaymentServiceError(404, 'ORDER_NOT_FOUND', 'Order not found.');
  }

  if (input.actorType === 'customer') {
    if (!canCustomerAccessOrderPayment(order, input.customerId)) {
      throw new PaymentServiceError(
        403,
        'PAYMENT_ACCESS_DENIED',
        'You do not have permission to initiate payment for this order.'
      );
    }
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

  // Always compute/validate authoritative amount from server order record (never trust client amount)
  const amountCheck = validateAuthoritativeAmount(order.total, input.amount);
  if (!amountCheck.valid) {
    throw new PaymentServiceError(
      400,
      'AMOUNT_MISMATCH',
      amountCheck.error || 'Submitted amount does not match order total.'
    );
  }

  const cleanMethod = sanitizePaymentMethodLabel(input.paymentMethod || order.paymentMethod || 'manual');
  const cleanProviderRef = sanitizePaymentReference(
    input.providerReference ?? (order.trxId || null),
    120
  );

  // Prevent concurrent active pending transaction flooding on identical order + provider
  const activeExisting = getPaymentTransactionsByOrderId(order.id, db).find(
    (tx) =>
      tx.provider === provider &&
      (tx.status === 'pending' || tx.status === 'processing') &&
      (!tx.expiresAt || Date.parse(tx.expiresAt) > Date.now())
  );
  if (activeExisting && !idemCheck.value) {
    return {
      deduplicated: true,
      transaction: toSafePublicTransaction(activeExisting),
      record: activeExisting,
      deferredLiveIntegration: !getPaymentProviderAdapter(activeExisting.provider).isLiveIntegrationReady,
      message: 'Active pending payment transaction already exists for this order and provider.'
    };
  }

  const { id, internalTransactionId } = generatePaymentTransactionIds();
  const adapter = getPaymentProviderAdapter(provider);
  const initResult = await adapter.initializePayment({
    internalTransactionId,
    orderId: order.id,
    amount: amountCheck.amount,
    currency: currencyCheck.currency,
    paymentMethod: cleanMethod,
    providerReference: cleanProviderRef,
    customerEmail: order.customerEmail,
    customerPhone: order.phone
  });

  const now = new Date();
  const nowIso = now.toISOString();
  const expiresAtIso =
    provider === 'manual'
      ? null
      : new Date(now.getTime() + 30 * 60 * 1000).toISOString();

  // Enforce server-authoritative initial status: always pending/processing (never client-submitted paid)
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
    providerReference: initResult.providerReference || cleanProviderRef,
    paymentUrl: initResult.paymentUrl,
    idempotencyKey: idemCheck.value,
    failureReason: null,
    createdAt: nowIso,
    updatedAt: nowIso,
    expiresAt: expiresAtIso,
    verifiedAt: null
  };

  createPaymentTransaction(newRecord, db);
  appendAuditLog(db, {
    actor:
      input.actorType === 'admin'
        ? input.adminActor || 'Admin'
        : `customer:${input.customerId || 'unknown'}`,
    actorRole: input.actorType === 'admin' ? input.adminRole || 'super_admin' : 'order_manager',
    action: `Created payment transaction ${newRecord.internalTransactionId} (${provider}, ৳${newRecord.amount}) for order #${order.id}`,
    category: 'order',
    status: 'success',
    details: initResult.message
  });
  writeDb(db);

  return {
    deduplicated: false,
    transaction: toSafePublicTransaction(newRecord),
    record: newRecord,
    deferredLiveIntegration: initResult.deferredLiveIntegration,
    message: initResult.message
  };
}

export function getAuthorizedPaymentTransaction(input: {
  transactionId: string;
  isAdmin: boolean;
  canViewAll?: boolean;
  customerId?: string;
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
  if (!canCustomerAccessOrderPayment(linkedOrder, input.customerId)) {
    throw new PaymentServiceError(
      403,
      'PAYMENT_ACCESS_DENIED',
      'You do not have permission to view this payment transaction.'
    );
  }

  return toSafePublicTransaction(tx);
}

export function listAdminPaymentTransactions(filters: {
  status?: unknown;
  provider?: unknown;
  orderId?: unknown;
  page?: unknown;
  limit?: unknown;
}) {
  const status =
    filters.status !== undefined && filters.status !== '' && isValidTransactionStatus(filters.status)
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
        input.nextStatus === 'failed' || input.nextStatus === 'cancelled' || input.nextStatus === 'expired'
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
