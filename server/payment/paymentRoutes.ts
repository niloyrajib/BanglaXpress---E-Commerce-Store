import type { Express, Request, Response } from 'express';
import type { AdminRole, RolePermissions } from '../../src/types/dropship.ts';
import { resolveAdminSession } from '../adminAuth.ts';
import {
  checkSlidingRateLimit,
  getClientIp,
  resolveAuthenticatedCustomer
} from '../customerRoutes.ts';
import { ROLE_PERMISSIONS_LIST } from '../db.ts';
import {
  PaymentServiceError,
  createPaymentTransactionForOrder,
  getAuthorizedPaymentTransaction,
  getPaymentHealthStatus,
  handleZiniPayBrowserCancel,
  handleZiniPayBrowserReturn,
  initiateZiniPayPaymentForOrder,
  listAdminPaymentTransactions,
  verifyAuthorizedZiniPayPayment
} from './paymentService.ts';
import { validateSafeStoreRedirectPath } from './paymentSecurity.ts';
import {
  processWebhookEventSafely,
  reconcilePendingZiniPayTransactions
} from './verification/paymentVerification.ts';
import {
  getMaskedZiniPayConfigForAdmin,
  updateZiniPayConfigFromAdmin
} from './ziniPayConfig.ts';

type GetActorFn = (req: Request) => {
  actor: string;
  role: AdminRole;
  permissions: RolePermissions;
};

const paymentCreateRateMap = new Map<string, number[]>();
const paymentVerifyRateMap = new Map<string, number[]>();
const paymentWebhookRateMap = new Map<string, number[]>();

function canRoleManagePayments(role: AdminRole, permissions?: RolePermissions): boolean {
  if (role === 'super_admin' || role === 'order_manager' || role === 'finance_manager') {
    return true;
  }
  return Boolean(
    permissions?.canManageOrders ||
      permissions?.canManagePricingAndFinance ||
      permissions?.canManageConnections
  );
}

function verifyCookieOriginForPost(req: Request): boolean {
  if (req.header('x-requested-with')) return true;
  const authHeader = String(req.header('authorization') || '');
  if (/^Bearer\s+/i.test(authHeader)) return true;

  const expectedHost = String(req.header('x-forwarded-host') || req.header('host') || '')
    .split(',')[0]
    .trim()
    .toLowerCase();
  const originHeader = req.header('origin');
  if (originHeader) {
    try {
      return Boolean(expectedHost && new URL(originHeader).host.toLowerCase() === expectedHost);
    } catch {
      return false;
    }
  }
  return false;
}

function handlePaymentRouteError(res: Response, err: unknown) {
  if (err instanceof PaymentServiceError) {
    return res.status(err.statusCode).json({
      ok: false,
      code: err.code,
      error: err.message
    });
  }
  return res.status(500).json({
    ok: false,
    code: 'PAYMENT_INTERNAL_ERROR',
    error: err instanceof Error ? err.message : 'Unexpected payment service error.'
  });
}

export function registerPaymentRoutes(app: Express, getRequestActor: GetActorFn): void {
  // Public safe health/capability endpoint for BanglaXpress Pay (no secrets)
  app.get('/api/payments/health', (_req, res) => {
    try {
      return res.json(getPaymentHealthStatus());
    } catch (err) {
      return handlePaymentRouteError(res, err);
    }
  });

  // Initiate ZiNi Pay hosted invoice payment for an unpaid order (Customer, Admin, or signed guest order capability token)
  app.post('/api/payments/zinipay/initiate', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkSlidingRateLimit(paymentCreateRateMap, `zini-init:${ip}`, 25, 180)) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many payment initiation attempts. Please wait a moment and try again.'
      });
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const adminSession = resolveAdminSession(req);
    const customerAuth = adminSession ? null : resolveAuthenticatedCustomer(req);
    const paymentToken =
      body.paymentToken || req.header('x-order-payment-token') || undefined;

    if (adminSession) {
      if (!verifyCookieOriginForPost(req)) {
        return res.status(403).json({
          ok: false,
          code: 'CSRF_ORIGIN_MISMATCH',
          error: 'Cross-origin cookie request rejected.'
        });
      }
      const actorInfo = getRequestActor(req);
      const perms =
        ROLE_PERMISSIONS_LIST.find((r) => r.role === adminSession.role) || actorInfo.permissions;
      if (!canRoleManagePayments(adminSession.role, perms)) {
        return res.status(403).json({
          ok: false,
          code: 'ADMIN_PERMISSION_DENIED',
          error: 'Your admin role does not have permission to initiate ZiNi Pay payments.'
        });
      }
    } else if (!customerAuth?.customer && !paymentToken) {
      return res.status(customerAuth?.errorStatus || 401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        error:
          customerAuth?.errorMessage ||
          'Authentication or a valid order payment token is required.'
      });
    } else if (customerAuth?.customer && !verifyCookieOriginForPost(req) && !paymentToken) {
      return res.status(403).json({
        ok: false,
        code: 'CSRF_ORIGIN_MISMATCH',
        error: 'Cross-origin cookie request rejected.'
      });
    }

    try {
      const headerIdempotencyKey =
        req.header('idempotency-key') || req.header('Idempotency-Key');
      const result = await initiateZiniPayPaymentForOrder({
        orderId: body.orderId,
        idempotencyKey: body.idempotencyKey ?? headerIdempotencyKey,
        actorType: adminSession
          ? 'admin'
          : customerAuth?.customer
          ? 'customer'
          : 'guest_capability',
        customerId: customerAuth?.customer?.id,
        paymentToken,
        adminActor: adminSession?.username,
        adminRole: adminSession?.role
      });
      return res.status(result.deduplicated ? 200 : 201).json(result);
    } catch (err) {
      return handlePaymentRouteError(res, err);
    }
  });

  // Authoritative server verification for ZiNi Pay transaction (Customer, Admin, or order capability token)
  app.post('/api/payments/zinipay/verify', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkSlidingRateLimit(paymentVerifyRateMap, `zini-verify:${ip}`, 30, 240)) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many payment verification requests. Please wait a moment.'
      });
    }

    const body = (req.body || {}) as Record<string, unknown>;
    const adminSession = resolveAdminSession(req);
    const customerAuth = adminSession ? null : resolveAuthenticatedCustomer(req);
    const paymentToken =
      body.paymentToken || req.header('x-order-payment-token') || undefined;

    if (!adminSession && !customerAuth?.customer && !paymentToken) {
      return res.status(customerAuth?.errorStatus || 401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        error:
          customerAuth?.errorMessage ||
          'Authentication or an order payment token is required to verify payment.'
      });
    }

    try {
      const perms = adminSession
        ? ROLE_PERMISSIONS_LIST.find((r) => r.role === adminSession.role)
        : undefined;
      const result = await verifyAuthorizedZiniPayPayment({
        transactionId: body.transactionId,
        invoiceId: body.invoiceId ?? body.invoice_id,
        valId: body.valId ?? body.val_id,
        orderId: body.orderId,
        isAdmin: Boolean(adminSession),
        canManagePayments: adminSession ? canRoleManagePayments(adminSession.role, perms) : false,
        customerId: customerAuth?.customer?.id,
        paymentToken
      });
      return res.json(result);
    } catch (err) {
      return handlePaymentRouteError(res, err);
    }
  });

  // ZiNi Pay asynchronous webhook notification (treated as notification only — triggers server verification)
  app.post('/api/payments/webhooks/zinipay', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkSlidingRateLimit(paymentWebhookRateMap, `zini-wh:${ip}`, 90, 900)) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Webhook rate limit exceeded.'
      });
    }

    if (!req.body || typeof req.body !== 'object' || Array.isArray(req.body)) {
      return res.status(400).json({
        ok: false,
        code: 'INVALID_WEBHOOK_PAYLOAD',
        error: 'Webhook payload must be a JSON or form object.'
      });
    }

    try {
      const result = await processWebhookEventSafely({
        provider: 'zinipay',
        rawPayload: req.body,
        headers: req.headers as Record<string, string | string[] | undefined>
      });

      const isUnmatchedOrMalformed =
        !result.ok &&
        !result.duplicate &&
        (!result.verification ||
          result.event?.errorMessage === 'Callback references an unknown transaction.');

      if (isUnmatchedOrMalformed) {
        return res.status(400).json({
          ok: false,
          code: 'INVALID_WEBHOOK_NOTIFICATION',
          duplicate: result.duplicate,
          error: result.message
        });
      }

      return res.status(200).json({
        ok: result.ok,
        duplicate: result.duplicate,
        status: result.verification?.status,
        verified: Boolean(result.verification?.verified),
        message: result.message
      });
    } catch (err) {
      return handlePaymentRouteError(res, err);
    }
  });

  // Browser return redirect handler after ZiNi Pay checkout (verifies server-side before redirecting safely)
  app.get('/api/payments/zinipay/return', async (req, res) => {
    try {
      const result = await handleZiniPayBrowserReturn({
        cbToken: req.query.cb,
        invoiceId: req.query.invoice_id ?? req.query.invoiceId,
        valId: req.query.val_id ?? req.query.valId
      });

      const txParam = result.transactionRef
        ? `&tx=${encodeURIComponent(result.transactionRef)}`
        : '';
      const rawTarget =
        result.outcome === 'paid' || result.outcome === 'pending'
          ? `/payment/success?status=${encodeURIComponent(result.outcome)}${txParam}`
          : `/payment/cancel?status=${encodeURIComponent(result.outcome)}${txParam}`;

      const safeRedirect = validateSafeStoreRedirectPath(rawTarget, '/payment/cancel?status=invalid');
      return res.redirect(302, safeRedirect);
    } catch {
      return res.redirect(302, '/payment/cancel?status=error');
    }
  });

  // Browser cancel redirect handler from ZiNi Pay checkout (safely marks pending attempt cancelled, never cancels order)
  app.get('/api/payments/zinipay/cancel', async (req, res) => {
    try {
      const result = await handleZiniPayBrowserCancel({
        cbToken: req.query.cb,
        invoiceId: req.query.invoice_id ?? req.query.invoiceId,
        valId: req.query.val_id ?? req.query.valId
      });

      const txParam = result.transactionRef
        ? `&tx=${encodeURIComponent(result.transactionRef)}`
        : '';
      const rawTarget = result.alreadyPaid
        ? `/payment/success?status=paid${txParam}`
        : `/payment/cancel?status=cancelled${txParam}`;

      const safeRedirect = validateSafeStoreRedirectPath(rawTarget, '/payment/cancel?status=cancelled');
      return res.redirect(302, safeRedirect);
    } catch {
      return res.redirect(302, '/payment/cancel?status=cancelled');
    }
  });

  // Create payment transaction for an existing order (Authenticated customer owning order OR authorized admin)
  app.post('/api/payments/transactions', async (req, res) => {
    const ip = getClientIp(req);
    if (!checkSlidingRateLimit(paymentCreateRateMap, `pay-create:${ip}`, 30, 240)) {
      return res.status(429).json({
        ok: false,
        code: 'RATE_LIMITED',
        error: 'Too many payment initialization attempts. Please wait a moment and try again.'
      });
    }

    const adminSession = resolveAdminSession(req);
    const customerAuth = adminSession ? null : resolveAuthenticatedCustomer(req);

    if (adminSession) {
      if (!verifyCookieOriginForPost(req)) {
        return res.status(403).json({
          ok: false,
          code: 'CSRF_ORIGIN_MISMATCH',
          error: 'Cross-origin cookie request rejected.'
        });
      }
      const actorInfo = getRequestActor(req);
      const perms =
        ROLE_PERMISSIONS_LIST.find((r) => r.role === adminSession.role) || actorInfo.permissions;
      if (!canRoleManagePayments(adminSession.role, perms)) {
        return res.status(403).json({
          ok: false,
          code: 'ADMIN_PERMISSION_DENIED',
          error: 'Your admin role does not have permission to create payment transactions.'
        });
      }
    } else if (!customerAuth?.customer) {
      return res.status(customerAuth?.errorStatus || 401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        error:
          customerAuth?.errorMessage ||
          'Authentication required to initialize a payment transaction.'
      });
    }

    try {
      const body = req.body || {};
      const headerIdempotencyKey =
        req.header('idempotency-key') || req.header('Idempotency-Key');
      const result = await createPaymentTransactionForOrder({
        orderId: body.orderId,
        provider: body.provider,
        paymentMethod: body.paymentMethod,
        amount: body.amount,
        currency: body.currency,
        idempotencyKey: body.idempotencyKey ?? headerIdempotencyKey,
        providerReference: body.providerReference,
        actorType: adminSession ? 'admin' : 'customer',
        customerId: customerAuth?.customer?.id,
        adminActor: adminSession?.username,
        adminRole: adminSession?.role
      });

      return res.status(result.deduplicated ? 200 : 201).json({
        ok: true,
        deduplicated: result.deduplicated,
        deferredLiveIntegration: result.deferredLiveIntegration,
        message: result.message,
        transaction: result.transaction
      });
    } catch (err) {
      return handlePaymentRouteError(res, err);
    }
  });

  // Retrieve single transaction safely (Owner customer, guest order capability token, OR authorized admin)
  app.get('/api/payments/transactions/:id', (req, res) => {
    const adminSession = resolveAdminSession(req);
    const customerAuth = adminSession ? null : resolveAuthenticatedCustomer(req);
    const paymentToken =
      req.header('x-order-payment-token') ||
      (typeof req.query.paymentToken === 'string' ? req.query.paymentToken : undefined);

    if (!adminSession && !customerAuth?.customer && !paymentToken) {
      return res.status(customerAuth?.errorStatus || 401).json({
        ok: false,
        code: 'UNAUTHORIZED',
        error: customerAuth?.errorMessage || 'Authentication required to inspect transaction.'
      });
    }

    try {
      const perms = adminSession
        ? ROLE_PERMISSIONS_LIST.find((r) => r.role === adminSession.role)
        : undefined;
      const transaction = getAuthorizedPaymentTransaction({
        transactionId: String(req.params.id || ''),
        isAdmin: Boolean(adminSession),
        canViewAll: adminSession ? canRoleManagePayments(adminSession.role, perms) : false,
        customerId: customerAuth?.customer?.id,
        paymentToken
      });
      return res.json({
        ok: true,
        transaction
      });
    } catch (err) {
      return handlePaymentRouteError(res, err);
    }
  });

  // Admin payment transaction inspection list (protected by /api/admin middleware + explicit RBAC check)
  app.get('/api/admin/payments/transactions', (req, res) => {
    const { role, permissions } = getRequestActor(req);
    if (!canRoleManagePayments(role, permissions)) {
      return res.status(403).json({
        ok: false,
        code: 'ADMIN_PERMISSION_DENIED',
        error: 'Your admin role does not have permission to view payment transactions.'
      });
    }

    try {
      const payload = listAdminPaymentTransactions({
        status: req.query.status,
        provider: req.query.provider,
        orderId: req.query.orderId,
        page: req.query.page,
        limit: req.query.limit
      });
      return res.json(payload);
    } catch (err) {
      return handlePaymentRouteError(res, err);
    }
  });

  // Admin ZiNi Pay configuration read (returns masked key metadata only)
  app.get('/api/admin/payments/zinipay/config', (req, res) => {
    const { role, permissions } = getRequestActor(req);
    if (!permissions.canManageConnections && !canRoleManagePayments(role, permissions)) {
      return res.status(403).json({
        ok: false,
        code: 'ADMIN_PERMISSION_DENIED',
        error: 'Unauthorized to view ZiNi Pay payment gateway settings.'
      });
    }
    try {
      return res.json({
        ok: true,
        config: getMaskedZiniPayConfigForAdmin()
      });
    } catch (err) {
      return handlePaymentRouteError(res, err);
    }
  });

  // Admin ZiNi Pay configuration update (encrypts API key at rest; never returns plaintext)
  app.put('/api/admin/payments/zinipay/config', (req, res) => {
    const { actor, role, permissions } = getRequestActor(req);
    if (role !== 'super_admin' && !permissions.canManageConnections) {
      return res.status(403).json({
        ok: false,
        code: 'ADMIN_PERMISSION_DENIED',
        error: 'Only Super Admin or Connection Managers can update ZiNi Pay credentials.'
      });
    }
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const config = updateZiniPayConfigFromAdmin({
        enabled: body.enabled,
        environment: body.environment,
        apiBaseUrl: body.apiBaseUrl,
        apiKey: body.apiKey,
        clearApiKey: body.clearApiKey,
        webhookUrl: body.webhookUrl,
        redirectUrl: body.redirectUrl,
        cancelUrl: body.cancelUrl,
        reconcileMinIntervalMs: body.reconcileMinIntervalMs,
        actor,
        role
      });
      return res.json({
        ok: true,
        config
      });
    } catch (err) {
      return res.status(400).json({
        ok: false,
        code: 'ZINIPAY_CONFIG_INVALID',
        error: err instanceof Error ? err.message : 'Invalid ZiNi Pay configuration.'
      });
    }
  });

  // Admin manual pending ZiNi Pay reconciliation trigger
  app.post('/api/admin/payments/zinipay/reconcile', async (req, res) => {
    const { role, permissions } = getRequestActor(req);
    if (!canRoleManagePayments(role, permissions)) {
      return res.status(403).json({
        ok: false,
        code: 'ADMIN_PERMISSION_DENIED',
        error: 'Your admin role does not have permission to run payment reconciliation.'
      });
    }
    try {
      const body = (req.body || {}) as Record<string, unknown>;
      const summary = await reconcilePendingZiniPayTransactions({
        limit: body.limit !== undefined ? Number(body.limit) : undefined,
        forceBypassCooldown: Boolean(body.force)
      });
      return res.json(summary);
    } catch (err) {
      return handlePaymentRouteError(res, err);
    }
  });
}

