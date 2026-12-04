import { sanitizePlainText } from '../../contactEmailService.ts';
import { readDb } from '../../db.ts';
import {
  extractZiniPayInvoiceId,
  isKnownPlaceholderSandboxKey,
  sanitizePaymentMethodLabel,
  sanitizePaymentReference,
  validateZiniPayBaseUrl,
  validateZiniPayPaymentUrl
} from '../paymentSecurity.ts';
import type {
  CallbackProcessInput,
  CallbackProcessResult,
  InitializePaymentInput,
  InitializePaymentResult,
  PaymentProviderAdapter,
  PaymentProviderId,
  VerifyPaymentInput,
  VerifyPaymentResult
} from '../paymentTypes.ts';
import { getResolvedZiniPayConfig } from '../ziniPayConfig.ts';

export type ZiniPayFetchFn = typeof fetch;

let customFetchOverride: ZiniPayFetchFn | null = null;

/**
 * Allows controlled automated integration tests to supply a deterministic HTTP transport
 * while keeping live production calls exclusively on native fetch -> https://api.zinipay.com.
 */
export function setZiniPayFetchImplementationForTests(fn: ZiniPayFetchFn | null): void {
  customFetchOverride = fn;
}

function getHttpFetch(): ZiniPayFetchFn {
  return customFetchOverride || fetch;
}

function appendQueryParam(baseUrl: string, key: string, value: string): string {
  try {
    const parsed = new URL(baseUrl);
    parsed.searchParams.set(key, value);
    return parsed.toString();
  } catch {
    const sep = baseUrl.includes('?') ? '&' : '?';
    return `${baseUrl}${sep}${encodeURIComponent(key)}=${encodeURIComponent(value)}`;
  }
}

export class ZiniPayAdapter implements PaymentProviderAdapter {
  readonly providerId: PaymentProviderId = 'zinipay';
  readonly displayName = 'ZiNi Pay';

  get isLiveIntegrationReady(): boolean {
    return getResolvedZiniPayConfig().isConfigured;
  }

  async initializePayment(input: InitializePaymentInput): Promise<InitializePaymentResult> {
    const config = getResolvedZiniPayConfig();
    if (!config.enabled) {
      throw new Error('ZiNi Pay gateway is currently disabled in payment settings.');
    }
    if (!config.apiKey) {
      throw new Error('ZiNi Pay API key is not configured on the server.');
    }
    if (config.environment === 'live' && isKnownPlaceholderSandboxKey(config.apiKey)) {
      throw new Error('Live ZiNi Pay mode cannot use a placeholder or example API key.');
    }

    const baseCheck = validateZiniPayBaseUrl(config.apiBaseUrl);
    if (!baseCheck.valid) {
      throw new Error(baseCheck.error || 'Invalid ZiNi Pay API base URL.');
    }

    const db = readDb();
    const order = db.store_orders.find((o) => o.id === input.orderId);
    if (!order) {
      throw new Error('Associated order not found.');
    }

    const authoritativeAmount = Math.round(Number(order.total) * 100) / 100;
    if (!Number.isFinite(authoritativeAmount) || authoritativeAmount <= 0) {
      throw new Error('Order total must be positive for ZiNi Pay invoice creation.');
    }

    const cleanCustomerName =
      sanitizePlainText(order.customerName || input.customerName || 'Customer', 80).trim() ||
      'Customer';
    const rawEmail = String(
      order.customerEmail ||
        order.registeredCustomerEmail ||
        input.customerEmail ||
        ''
    ).trim();
    const cleanCustomerEmail =
      /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)
        ? rawEmail.slice(0, 120)
        : 'customer@orders.banglaxpress.store';

    const compactMetadata = {
      order_id: String(order.id).slice(0, 64),
      customer_id: String(order.customerId || input.customerId || 'guest').slice(0, 64)
    };
    if (Buffer.byteLength(JSON.stringify(compactMetadata), 'utf8') > 512) {
      throw new Error('Payment metadata exceeds ZiNi Pay size limit.');
    }

    const redirectUrl = input.callbackToken
      ? appendQueryParam(config.redirectUrl, 'cb', input.callbackToken)
      : config.redirectUrl;
    const cancelUrl = input.callbackToken
      ? appendQueryParam(config.cancelUrl, 'cb', input.callbackToken)
      : config.cancelUrl;

    const payload = {
      cus_name: cleanCustomerName,
      cus_email: cleanCustomerEmail,
      amount: authoritativeAmount,
      metadata: compactMetadata,
      redirect_url: redirectUrl,
      cancel_url: cancelUrl,
      val_id: input.internalTransactionId,
      webhook_url: config.webhookUrl
    };

    const transport = getHttpFetch();
    const endpoint = `${baseCheck.normalizedUrl}/v1/payment/create`;

    let response: Response;
    try {
      response = await transport(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'zini-api-key': config.apiKey
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(15_000)
      });
    } catch (err) {
      throw new Error(
        `Failed to reach ZiNi Pay invoice service: ${
          err instanceof Error ? err.message : 'Network error'
        }`
      );
    }

    let data: Record<string, unknown> | null = null;
    try {
      const parsed = (await response.json()) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      throw new Error(`ZiNi Pay returned non-JSON response (HTTP ${response.status}).`);
    }

    if (!response.ok || !data || data.status !== true) {
      const errMessage = sanitizePlainText(
        String(data?.message || data?.error || `HTTP ${response.status}`),
        200
      );
      throw new Error(`ZiNi Pay invoice creation failed: ${errMessage}`);
    }

    const urlCheck = validateZiniPayPaymentUrl(data.payment_url);
    if (!urlCheck.valid) {
      throw new Error(urlCheck.error || 'ZiNi Pay returned an invalid checkout URL.');
    }

    if (
      typeof data.val_id === 'string' &&
      data.val_id.trim() &&
      data.val_id.trim() !== input.internalTransactionId
    ) {
      throw new Error('ZiNi Pay invoice response val_id mismatch.');
    }

    const invoiceId = extractZiniPayInvoiceId(data.invoice_id, urlCheck.url);
    if (!invoiceId) {
      throw new Error('ZiNi Pay did not return a recognizable invoice identifier.');
    }

    return {
      ok: true,
      provider: this.providerId,
      status: 'pending',
      providerTransactionId: null,
      providerInvoiceId: invoiceId,
      providerReference: invoiceId,
      paymentUrl: urlCheck.url,
      deferredLiveIntegration: false,
      message:
        sanitizePlainText(String(data.message || 'ZiNi Pay invoice created.'), 160) ||
        'ZiNi Pay invoice created.'
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    const config = getResolvedZiniPayConfig();
    if (!config.apiKey) {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerTransactionId: input.transaction.providerTransactionId,
        providerInvoiceId: input.transaction.providerInvoiceId ?? null,
        providerReference: input.transaction.providerReference,
        deferredLiveIntegration: false,
        reason: 'ZiNi Pay API key is not configured on the server.'
      };
    }

    const invoiceId =
      sanitizePaymentReference(
        input.providerInvoiceId ||
          input.transaction.providerInvoiceId ||
          input.providerReference ||
          input.transaction.providerReference,
        120
      ) || '';

    if (!invoiceId) {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerTransactionId: input.transaction.providerTransactionId,
        providerInvoiceId: null,
        providerReference: input.transaction.providerReference,
        deferredLiveIntegration: false,
        reason: 'Missing stored ZiNi Pay invoice_id for verification.'
      };
    }

    const baseCheck = validateZiniPayBaseUrl(config.apiBaseUrl);
    if (!baseCheck.valid) {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerTransactionId: input.transaction.providerTransactionId,
        providerInvoiceId: invoiceId,
        providerReference: input.transaction.providerReference,
        deferredLiveIntegration: false,
        reason: baseCheck.error || 'Invalid ZiNi Pay API base URL.'
      };
    }

    const transport = getHttpFetch();
    const endpoint = `${baseCheck.normalizedUrl}/v1/payment/verify`;

    let response: Response;
    try {
      response = await transport(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'zini-api-key': config.apiKey
        },
        body: JSON.stringify({ invoice_id: invoiceId }),
        signal: AbortSignal.timeout(15_000)
      });
    } catch (err) {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerTransactionId: input.transaction.providerTransactionId,
        providerInvoiceId: invoiceId,
        providerReference: input.transaction.providerReference,
        deferredLiveIntegration: false,
        reason: `ZiNi Pay verification request failed: ${
          err instanceof Error ? err.message : 'Network error'
        }`
      };
    }

    let data: Record<string, unknown> | null = null;
    try {
      const parsed = (await response.json()) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        data = parsed as Record<string, unknown>;
      }
    } catch {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerTransactionId: input.transaction.providerTransactionId,
        providerInvoiceId: invoiceId,
        providerReference: input.transaction.providerReference,
        deferredLiveIntegration: false,
        reason: `ZiNi Pay verification returned non-JSON response (HTTP ${response.status}).`
      };
    }

    if (!response.ok || !data) {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerTransactionId: input.transaction.providerTransactionId,
        providerInvoiceId: invoiceId,
        providerReference: input.transaction.providerReference,
        deferredLiveIntegration: false,
        reason: `ZiNi Pay verification error (HTTP ${response.status}): ${sanitizePlainText(
          String(data?.message || data?.error || 'Request rejected'),
          160
        )}`
      };
    }

    const providerStatus = String(data.status || '')
      .trim()
      .toUpperCase();

    if (providerStatus === 'PENDING') {
      return {
        ok: true,
        verified: false,
        status: 'pending',
        providerStatus: 'PENDING',
        providerTransactionId: input.transaction.providerTransactionId,
        providerInvoiceId: invoiceId,
        providerReference: input.transaction.providerReference,
        providerPaymentMethod:
          typeof data.payment_method === 'string'
            ? sanitizePaymentMethodLabel(data.payment_method)
            : null,
        reportedAmount: Number.isFinite(Number(data.amount)) ? Number(data.amount) : null,
        deferredLiveIntegration: false,
        reason: 'Payment is still pending confirmation at ZiNi Pay.'
      };
    }

    if (providerStatus === 'FAILED') {
      return {
        ok: true,
        verified: false,
        status: 'failed',
        providerStatus: 'FAILED',
        providerTransactionId:
          sanitizePaymentReference(data.transaction_id, 120) ||
          input.transaction.providerTransactionId,
        providerInvoiceId: invoiceId,
        providerReference: input.transaction.providerReference,
        providerPaymentMethod:
          typeof data.payment_method === 'string'
            ? sanitizePaymentMethodLabel(data.payment_method)
            : null,
        reportedAmount: Number.isFinite(Number(data.amount)) ? Number(data.amount) : null,
        deferredLiveIntegration: false,
        reason: sanitizePlainText(
          String(data.message || 'Payment reported as FAILED by ZiNi Pay.'),
          180
        )
      };
    }

    if (providerStatus !== 'COMPLETED') {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerStatus: providerStatus || 'UNKNOWN',
        providerTransactionId: input.transaction.providerTransactionId,
        providerInvoiceId: invoiceId,
        providerReference: input.transaction.providerReference,
        deferredLiveIntegration: false,
        reason: `Unrecognized ZiNi Pay verification status "${providerStatus || 'EMPTY'}".`
      };
    }

    // Strict COMPLETED field matching (Phase 4 rules 1-8)
    const verifiedInvoiceId = sanitizePaymentReference(data.invoice_id, 120);
    if (!verifiedInvoiceId || verifiedInvoiceId !== invoiceId) {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerStatus: 'COMPLETED',
        providerTransactionId: null,
        providerInvoiceId: verifiedInvoiceId,
        providerReference: input.transaction.providerReference,
        deferredLiveIntegration: false,
        reason: 'Verified invoice_id does not match stored ZiNi Pay invoice.'
      };
    }

    const verifiedValId = sanitizePaymentReference(data.val_id, 120);
    if (!verifiedValId || verifiedValId !== input.transaction.internalTransactionId) {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerStatus: 'COMPLETED',
        providerTransactionId: null,
        providerInvoiceId: verifiedInvoiceId,
        providerReference: input.transaction.providerReference,
        deferredLiveIntegration: false,
        reason: 'Verified val_id does not match internal transaction reference.'
      };
    }

    const expectedAmount =
      typeof input.expectedAmount === 'number'
        ? input.expectedAmount
        : input.transaction.amount;
    const reportedAmount = Number(data.amount);
    if (
      !Number.isFinite(reportedAmount) ||
      reportedAmount <= 0 ||
      Math.abs(reportedAmount - expectedAmount) > 0.01
    ) {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerStatus: 'COMPLETED',
        providerTransactionId: null,
        providerInvoiceId: verifiedInvoiceId,
        providerReference: input.transaction.providerReference,
        reportedAmount: Number.isFinite(reportedAmount) ? reportedAmount : null,
        deferredLiveIntegration: false,
        reason: 'Verified payment amount does not match authoritative order total.'
      };
    }

    const providerTxnId = sanitizePaymentReference(data.transaction_id, 120);
    if (!providerTxnId) {
      return {
        ok: false,
        verified: false,
        status: input.transaction.status,
        providerStatus: 'COMPLETED',
        providerTransactionId: null,
        providerInvoiceId: verifiedInvoiceId,
        providerReference: input.transaction.providerReference,
        reportedAmount,
        deferredLiveIntegration: false,
        reason: 'ZiNi Pay COMPLETED response is missing provider transaction_id.'
      };
    }

    const actualMethod = sanitizePaymentMethodLabel(
      data.payment_method || input.transaction.paymentMethod || 'zinipay'
    );

    return {
      ok: true,
      verified: true,
      status: 'paid',
      providerStatus: 'COMPLETED',
      providerTransactionId: providerTxnId,
      providerInvoiceId: verifiedInvoiceId,
      providerReference: verifiedInvoiceId,
      providerPaymentMethod: actualMethod,
      reportedAmount,
      deferredLiveIntegration: false,
      reason: 'Payment verified as COMPLETED by ZiNi Pay.'
    };
  }

  async processCallback(input: CallbackProcessInput): Promise<CallbackProcessResult> {
    const raw =
      input.rawPayload && typeof input.rawPayload === 'object' && !Array.isArray(input.rawPayload)
        ? (input.rawPayload as Record<string, unknown>)
        : {};

    const invoiceId = sanitizePaymentReference(raw.invoice_id, 120);
    const valId = sanitizePaymentReference(raw.val_id, 120);
    const reportedStatus = sanitizePlainText(String(raw.status ?? ''), 40).trim() || null;

    if (!invoiceId && !valId) {
      return {
        ok: false,
        verified: false,
        status: 'failed',
        invoiceId: null,
        valId: null,
        reportedStatus,
        requiresServerVerification: false,
        deferredLiveIntegration: false,
        message: 'ZiNi Pay callback payload is missing invoice_id and val_id.'
      };
    }

    // Callback payloads are untrusted notifications; server verification via /v1/payment/verify is mandatory.
    return {
      ok: true,
      verified: false,
      status: 'received',
      invoiceId,
      valId,
      reportedStatus,
      requiresServerVerification: true,
      deferredLiveIntegration: false,
      message: 'ZiNi Pay callback notification validated; awaiting authoritative server-to-server verification.'
    };
  }
}

export const ziniPayAdapter = new ZiniPayAdapter();
