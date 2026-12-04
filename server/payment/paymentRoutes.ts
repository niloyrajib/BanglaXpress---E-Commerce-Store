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
  listAdminPaymentTransactions
} from './paymentService.ts';

type GetActorFn = (req: Request) => {
  actor: string;
  role: AdminRole;
  permissions: RolePermissions;
};

const paymentCreateRateMap = new Map<string, number[]>();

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
  // Public safe health/capability endpoint for BanglaXpress Pay Milestone 1 (no secrets)
  app.get('/api/payments/health', (_req, res) => {
    try {
      return res.json(getPaymentHealthStatus());
    } catch (err) {
      return handlePaymentRouteError(res, err);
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

  // Retrieve single transaction safely (Owner customer OR authorized admin only)
  app.get('/api/payments/transactions/:id', (req, res) => {
    const adminSession = resolveAdminSession(req);
    const customerAuth = adminSession ? null : resolveAuthenticatedCustomer(req);

    if (!adminSession && !customerAuth?.customer) {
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
        customerId: customerAuth?.customer?.id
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
}
