export type PaymentProviderId = 'zinipay' | 'banglaqr' | 'manual' | 'future_custom';

export type PaymentTransactionStatus =
  | 'pending'
  | 'processing'
  | 'paid'
  | 'failed'
  | 'expired'
  | 'cancelled'
  | 'refunded';

export type PaymentWebhookProcessingStatus =
  | 'received'
  | 'processed'
  | 'failed'
  | 'duplicate';

export interface PaymentTransactionRecord {
  id: string;
  internalTransactionId: string;
  orderId: string;
  provider: PaymentProviderId;
  amount: number;
  currency: string;
  paymentMethod: string;
  status: PaymentTransactionStatus;
  providerTransactionId: string | null;
  providerInvoiceId?: string | null;
  providerReference: string | null;
  providerPaymentMethod?: string | null;
  paymentUrl: string | null;
  idempotencyKey: string | null;
  failureReason: string | null;
  callbackTokenHash?: string | null;
  callbackTokenExpiresAt?: string | null;
  verificationAttempts?: number;
  lastVerificationAttemptAt?: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  verifiedAt: string | null;
}

export interface PaymentWebhookEventRecord {
  id: string;
  provider: PaymentProviderId;
  eventReference: string;
  transactionId: string | null;
  payloadHash: string;
  processingStatus: PaymentWebhookProcessingStatus;
  receivedAt: string;
  processedAt: string | null;
  errorMessage: string | null;
}

export interface PublicPaymentTransaction {
  id: string;
  internalTransactionId: string;
  orderId: string;
  provider: PaymentProviderId;
  amount: number;
  currency: string;
  paymentMethod: string;
  status: PaymentTransactionStatus;
  providerInvoiceId?: string | null;
  providerReference: string | null;
  providerPaymentMethod?: string | null;
  paymentUrl: string | null;
  failureReason: string | null;
  createdAt: string;
  updatedAt: string;
  expiresAt: string | null;
  verifiedAt: string | null;
}

export interface ZiniPayConfigRecord {
  enabled: boolean;
  environment: 'sandbox' | 'live';
  apiBaseUrl: string;
  encryptedApiKey: string;
  webhookUrl: string;
  redirectUrl: string;
  cancelUrl: string;
  reconcileMinIntervalMs: number;
  updatedAt: string;
}

export interface InitializePaymentInput {
  internalTransactionId: string;
  orderId: string;
  amount: number;
  currency: string;
  paymentMethod: string;
  providerReference?: string | null;
  customerName?: string;
  customerEmail?: string;
  customerPhone?: string;
  customerId?: string | null;
  callbackToken?: string | null;
}

export interface InitializePaymentResult {
  ok: boolean;
  provider: PaymentProviderId;
  status: PaymentTransactionStatus;
  providerTransactionId: string | null;
  providerInvoiceId?: string | null;
  providerReference: string | null;
  paymentUrl: string | null;
  deferredLiveIntegration: boolean;
  message: string;
}

export interface VerifyPaymentInput {
  transaction: PaymentTransactionRecord;
  providerTransactionId?: string | null;
  providerInvoiceId?: string | null;
  providerReference?: string | null;
  expectedAmount?: number;
}

export type ZiniPayProviderStatus = 'PENDING' | 'COMPLETED' | 'FAILED';

export interface VerifyPaymentResult {
  ok: boolean;
  verified: boolean;
  status: PaymentTransactionStatus;
  providerStatus?: ZiniPayProviderStatus | string;
  providerTransactionId: string | null;
  providerInvoiceId?: string | null;
  providerReference: string | null;
  providerPaymentMethod?: string | null;
  reportedAmount?: number | null;
  deferredLiveIntegration: boolean;
  reason: string;
}

export interface CallbackProcessInput {
  provider: PaymentProviderId;
  eventReference: string;
  transactionId: string | null;
  rawPayload: unknown;
  headers?: Record<string, string | string[] | undefined>;
}

export interface CallbackProcessResult {
  ok: boolean;
  verified: boolean;
  status: PaymentWebhookProcessingStatus;
  suggestedTransactionStatus?: PaymentTransactionStatus;
  invoiceId?: string | null;
  valId?: string | null;
  reportedStatus?: string | null;
  requiresServerVerification?: boolean;
  deferredLiveIntegration: boolean;
  message: string;
}

export interface PaymentProviderAdapter {
  readonly providerId: PaymentProviderId;
  readonly displayName: string;
  readonly isLiveIntegrationReady: boolean;
  initializePayment(input: InitializePaymentInput): Promise<InitializePaymentResult>;
  verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult>;
  processCallback(input: CallbackProcessInput): Promise<CallbackProcessResult>;
}

