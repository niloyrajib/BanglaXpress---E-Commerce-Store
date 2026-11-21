import type { DropshipPlatform } from '../../src/types.ts';
import type {
  AuthStatus,
  ConnectionStatus,
  SupplierOrderRecord,
  SupplierProductRecord,
  SupplierTrackingEventRecord
} from '../../src/types/dropship.ts';

export interface DecryptedCredentials {
  apiKey: string;
  appSecret: string;
  accessToken: string;
  partnerGatewayUrl: string;
  accountId: string;
  tokenExpiresAt: string | null;
}

export interface AdapterTestResult {
  connected: boolean;
  connectionStatus: ConnectionStatus;
  authStatus: AuthStatus;
  message: string;
  latencyMs: number;
  accountTier?: string;
  refreshedAccessToken?: string;
  tokenExpiresAt?: string | null;
}

export interface AdapterSearchResult {
  products: SupplierProductRecord[];
  total: number;
  page: number;
  pageSize: number;
}

export interface AdapterOrderSubmitResult {
  submitted: boolean;
  externalSupplierOrderId?: string;
  statusMessage: string;
  manualRequired?: boolean;
}

export interface AdapterTrackingResult {
  trackingNumber: string;
  courierName: string;
  currentStatus:
    | 'label_created'
    | 'picked_up'
    | 'in_transit'
    | 'customs_clearance'
    | 'out_for_delivery'
    | 'delivered'
    | 'exception';
  estimatedArrival: string | null;
  events: Omit<SupplierTrackingEventRecord, 'id' | 'shipmentId'>[];
}

export class SupplierIntegrationError extends Error {
  code:
    | 'CREDENTIALS_MISSING'
    | 'PARTNER_APPROVAL_REQUIRED'
    | 'OPERATION_UNSUPPORTED'
    | 'UPSTREAM_API_ERROR'
    | 'RATE_LIMITED'
    | 'NOT_FOUND'
    | 'INVALID_INPUT';
  statusCode: number;

  constructor(
    code: SupplierIntegrationError['code'],
    message: string,
    statusCode = 400
  ) {
    super(message);
    this.code = code;
    this.statusCode = statusCode;
    this.name = 'SupplierIntegrationError';
  }
}

export interface SupplierAdapter {
  supplierId: DropshipPlatform;
  testConnection(creds: DecryptedCredentials): Promise<AdapterTestResult>;
  fetchProductByUrlOrId(
    input: { url?: string; supplierProductId?: string },
    creds: DecryptedCredentials
  ): Promise<SupplierProductRecord>;
  searchProducts(
    input: { query: string; category?: string; page?: number; pageSize?: number },
    creds: DecryptedCredentials
  ): Promise<AdapterSearchResult>;
  syncProductPriceAndStock(
    supplierProductId: string,
    creds: DecryptedCredentials
  ): Promise<SupplierProductRecord>;
  submitOrder(
    order: SupplierOrderRecord,
    shippingAddress: {
      customerName: string;
      phone: string;
      address: string;
      city: string;
      countryCode: string;
    },
    creds: DecryptedCredentials
  ): Promise<AdapterOrderSubmitResult>;
  getShipmentTracking(
    trackingNumber: string,
    creds: DecryptedCredentials
  ): Promise<AdapterTrackingResult>;
}
