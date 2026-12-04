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

/**
 * Milestone 1 Provider Foundation Adapters.
 * Note: Live external gateway API endpoints, merchant signatures, and network calls
 * are intentionally deferred to future milestones once official provider specs
 * and credentials are configured.
 */

class ZiniPayFoundationAdapter implements PaymentProviderAdapter {
  readonly providerId: PaymentProviderId = 'zinipay';
  readonly displayName = 'ZiNi Pay';
  readonly isLiveIntegrationReady = false;

  async initializePayment(input: InitializePaymentInput): Promise<InitializePaymentResult> {
    return {
      ok: true,
      provider: this.providerId,
      status: 'pending',
      providerTransactionId: null,
      providerReference: input.providerReference || null,
      paymentUrl: null,
      deferredLiveIntegration: true,
      message:
        'ZiNi Pay foundation registered (Milestone 1). Live gateway initialization is deferred to Milestone 2.'
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    return {
      ok: false,
      verified: false,
      status: input.transaction.status,
      providerTransactionId: input.transaction.providerTransactionId,
      providerReference: input.transaction.providerReference,
      deferredLiveIntegration: true,
      reason:
        'ZiNi Pay live server-to-server verification is not enabled in Milestone 1.'
    };
  }

  async processCallback(_input: CallbackProcessInput): Promise<CallbackProcessResult> {
    return {
      ok: false,
      verified: false,
      status: 'failed',
      deferredLiveIntegration: true,
      message:
        'ZiNi Pay webhook signature verification will be enabled in Milestone 2 with official credentials.'
    };
  }
}

class BanglaQRFoundationAdapter implements PaymentProviderAdapter {
  readonly providerId: PaymentProviderId = 'banglaqr';
  readonly displayName = 'BanglaQR';
  readonly isLiveIntegrationReady = false;

  async initializePayment(input: InitializePaymentInput): Promise<InitializePaymentResult> {
    return {
      ok: true,
      provider: this.providerId,
      status: 'pending',
      providerTransactionId: null,
      providerReference: input.providerReference || null,
      paymentUrl: null,
      deferredLiveIntegration: true,
      message:
        'BanglaQR foundation registered (Milestone 1). Live QR generation and bank verification are deferred.'
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    return {
      ok: false,
      verified: false,
      status: input.transaction.status,
      providerTransactionId: input.transaction.providerTransactionId,
      providerReference: input.transaction.providerReference,
      deferredLiveIntegration: true,
      reason: 'BanglaQR live verification is not enabled in Milestone 1.'
    };
  }

  async processCallback(_input: CallbackProcessInput): Promise<CallbackProcessResult> {
    return {
      ok: false,
      verified: false,
      status: 'failed',
      deferredLiveIntegration: true,
      message: 'BanglaQR webhook verification is deferred until live acquirer integration.'
    };
  }
}

class ManualPaymentFoundationAdapter implements PaymentProviderAdapter {
  readonly providerId: PaymentProviderId = 'manual';
  readonly displayName = 'Manual MFS / Offline Verification';
  readonly isLiveIntegrationReady = true;

  async initializePayment(input: InitializePaymentInput): Promise<InitializePaymentResult> {
    return {
      ok: true,
      provider: this.providerId,
      status: 'pending',
      providerTransactionId: null,
      providerReference: input.providerReference || null,
      paymentUrl: null,
      deferredLiveIntegration: false,
      message:
        'Manual payment recorded as pending. Payment remains unpaid until authorized admin verification.'
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    const isAlreadyVerified =
      input.transaction.status === 'paid' && Boolean(input.transaction.verifiedAt);
    return {
      ok: isAlreadyVerified,
      verified: isAlreadyVerified,
      status: input.transaction.status,
      providerTransactionId: input.transaction.providerTransactionId,
      providerReference: input.transaction.providerReference,
      deferredLiveIntegration: false,
      reason: isAlreadyVerified
        ? 'Verified by authorized administrator.'
        : 'Manual transaction awaits authorized admin verification.'
    };
  }

  async processCallback(_input: CallbackProcessInput): Promise<CallbackProcessResult> {
    return {
      ok: false,
      verified: false,
      status: 'failed',
      deferredLiveIntegration: false,
      message: 'Manual payment provider does not accept automated external callbacks.'
    };
  }
}

class FutureCustomFoundationAdapter implements PaymentProviderAdapter {
  readonly providerId: PaymentProviderId = 'future_custom';
  readonly displayName = 'Future Custom Gateway';
  readonly isLiveIntegrationReady = false;

  async initializePayment(input: InitializePaymentInput): Promise<InitializePaymentResult> {
    return {
      ok: true,
      provider: this.providerId,
      status: 'pending',
      providerTransactionId: null,
      providerReference: input.providerReference || null,
      paymentUrl: null,
      deferredLiveIntegration: true,
      message: 'Custom gateway foundation registered; live execution deferred.'
    };
  }

  async verifyPayment(input: VerifyPaymentInput): Promise<VerifyPaymentResult> {
    return {
      ok: false,
      verified: false,
      status: input.transaction.status,
      providerTransactionId: input.transaction.providerTransactionId,
      providerReference: input.transaction.providerReference,
      deferredLiveIntegration: true,
      reason: 'Custom gateway verification is not enabled in Milestone 1.'
    };
  }

  async processCallback(_input: CallbackProcessInput): Promise<CallbackProcessResult> {
    return {
      ok: false,
      verified: false,
      status: 'failed',
      deferredLiveIntegration: true,
      message: 'Custom gateway callbacks are not enabled in Milestone 1.'
    };
  }
}

const ADAPTER_REGISTRY: Record<PaymentProviderId, PaymentProviderAdapter> = {
  zinipay: new ZiniPayFoundationAdapter(),
  banglaqr: new BanglaQRFoundationAdapter(),
  manual: new ManualPaymentFoundationAdapter(),
  future_custom: new FutureCustomFoundationAdapter()
};

export function getPaymentProviderAdapter(provider: PaymentProviderId): PaymentProviderAdapter {
  return ADAPTER_REGISTRY[provider];
}

export function listRegisteredPaymentProviders(): Array<{
  providerId: PaymentProviderId;
  displayName: string;
  isLiveIntegrationReady: boolean;
}> {
  return (Object.values(ADAPTER_REGISTRY) as PaymentProviderAdapter[]).map((adapter) => ({
    providerId: adapter.providerId,
    displayName: adapter.displayName,
    isLiveIntegrationReady: adapter.isLiveIntegrationReady
  }));
}
