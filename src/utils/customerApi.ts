import type { Coupon, Order, OrderStatus } from '../types';
import type {
  AdminCustomerAnalyticsData,
  AdminCustomerDetailPayload,
  AdminCustomerListItem,
  CustomerAccountStatus,
  CustomerActivityLog,
  CustomerAdminAuditLog,
  CustomerPortalSnapshot
} from '../types/customer';
import { getAdminAuthHeaders, getAdminProfile } from './adminAuth';

// In-memory session token fallback alongside HttpOnly session cookie (never persisted to localStorage)
let inMemorySessionToken: string | null = null;

export function setCustomerInMemoryToken(token: string | null) {
  inMemorySessionToken = token && token.trim() ? token.trim() : null;
}

export function getCustomerInMemoryToken(): string | null {
  return inMemorySessionToken;
}

async function apiRequest<T>(
  url: string,
  options: RequestInit = {},
  extraHeaders: Record<string, string> = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'BanglaXpress-Client',
    ...(options.body ? { 'Content-Type': 'application/json' } : {}),
    ...extraHeaders
  };

  if (inMemorySessionToken && !headers['Authorization']) {
    headers['Authorization'] = `Bearer ${inMemorySessionToken}`;
  }

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...headers,
      ...(options.headers as Record<string, string> | undefined)
    }
  });

  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  const data = contentType.includes('application/json') ? await res.json() : null;

  if (!res.ok) {
    const err = new Error(data?.error || `Request failed (${res.status})`) as Error & {
      status?: number;
      code?: string;
      retryAfterSeconds?: number;
    };
    err.status = res.status;
    err.code = data?.code;
    err.retryAfterSeconds = data?.retryAfterSeconds;
    throw err;
  }

  return data as T;
}

function getAdminHeaders(): Record<string, string> {
  const profile = getAdminProfile();
  return getAdminAuthHeaders({
    'x-admin-user': profile?.displayName || profile?.username || 'AdminBX'
  });
}

// ============================================================================
// CUSTOMER AUTH & CAPABILITIES
// ============================================================================
export interface AuthCapabilitiesResponse {
  ok: boolean;
  emailConfigured: boolean;
  emailProvider: string;
  smsOtpConfigured: boolean;
  smsProviderHint: string;
}

export function fetchCustomerAuthCapabilities() {
  return apiRequest<AuthCapabilitiesResponse>('/api/customer/auth/capabilities', { method: 'GET' });
}

export interface CustomerAuthSuccessResponse {
  ok: boolean;
  sessionToken: string;
  snapshot: CustomerPortalSnapshot;
  emailDelivery?: {
    sent: boolean;
    provider: string;
    error: string | null;
  };
}

export async function registerCustomerAccount(payload: {
  fullName: string;
  mobile: string;
  email: string;
  password: string;
  confirmPassword: string;
  acceptTerms: boolean;
  district: string;
  receiveMarketingSms: boolean;
  website?: string;
  formLoadedAt?: number;
}): Promise<CustomerAuthSuccessResponse> {
  const res = await apiRequest<CustomerAuthSuccessResponse>('/api/customer/auth/register', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  if (res.sessionToken) setCustomerInMemoryToken(res.sessionToken);
  return res;
}

export async function loginCustomerAccount(payload: {
  identifier: string;
  password: string;
  rememberMe: boolean;
}): Promise<CustomerAuthSuccessResponse> {
  const res = await apiRequest<CustomerAuthSuccessResponse>('/api/customer/auth/login', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
  if (res.sessionToken) setCustomerInMemoryToken(res.sessionToken);
  return res;
}

export async function restoreCustomerSession(): Promise<{
  ok: boolean;
  authenticated: boolean;
  snapshot: CustomerPortalSnapshot | null;
}> {
  return apiRequest('/api/customer/auth/me', { method: 'GET', cache: 'no-store' });
}

export async function logoutCustomerAccount(): Promise<void> {
  try {
    await apiRequest('/api/customer/auth/logout', { method: 'POST' });
  } finally {
    setCustomerInMemoryToken(null);
  }
}

export function resendEmailVerification() {
  return apiRequest<{ ok: boolean; alreadyVerified?: boolean; message: string }>(
    '/api/customer/auth/verify-email/resend',
    { method: 'POST' }
  );
}

export function confirmEmailVerification(payload: { token?: string; otpCode?: string }) {
  return apiRequest<{ ok: boolean; message: string; customer: CustomerPortalSnapshot['customer'] }>(
    '/api/customer/auth/verify-email/confirm',
    {
      method: 'POST',
      body: JSON.stringify(payload)
    }
  );
}

export function requestForgotPassword(identifier: string) {
  return apiRequest<{ ok: boolean; cooldownSeconds?: number; message: string }>(
    '/api/customer/auth/forgot-password',
    {
      method: 'POST',
      body: JSON.stringify({ identifier })
    }
  );
}

export function verifyResetCode(payload: { token?: string; email?: string; otpCode?: string }) {
  return apiRequest<{ ok: boolean; email: string }>('/api/customer/auth/verify-reset-code', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function completeResetPassword(payload: {
  token?: string;
  email?: string;
  otpCode?: string;
  newPassword: string;
  confirmPassword: string;
}) {
  return apiRequest<{ ok: boolean; message: string }>('/api/customer/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

// ============================================================================
// CUSTOMER PORTAL ACTIONS (STRICTLY AUTHENTICATED OWNER)
// ============================================================================
export function fetchCustomerPortalSnapshot() {
  return apiRequest<{ ok: boolean; snapshot: CustomerPortalSnapshot }>('/api/customer/portal', {
    method: 'GET',
    cache: 'no-store'
  });
}

export function updateCustomerProfile(payload: {
  fullName: string;
  email: string;
  mobile: string;
  district: string;
  receiveMarketingSms: boolean;
}) {
  return apiRequest<{ ok: boolean; message: string; snapshot: CustomerPortalSnapshot }>(
    '/api/customer/profile',
    {
      method: 'PUT',
      body: JSON.stringify(payload)
    }
  );
}

export function changeCustomerPassword(payload: {
  currentPassword: string;
  newPassword: string;
  confirmPassword: string;
}) {
  return apiRequest<{ ok: boolean; message: string }>('/api/customer/password', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function addCustomerAddress(payload: {
  label: 'Home' | 'Office' | 'Other';
  fullName: string;
  phone: string;
  address: string;
  city: string;
  division: string;
  district: string;
  isDefaultShipping?: boolean;
  isDefaultBilling?: boolean;
}) {
  return apiRequest<{ ok: boolean; snapshot: CustomerPortalSnapshot }>('/api/customer/addresses', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function updateCustomerAddress(
  id: string,
  payload: Partial<{
    label: 'Home' | 'Office' | 'Other';
    fullName: string;
    phone: string;
    address: string;
    city: string;
    division: string;
    district: string;
    isDefaultShipping: boolean;
    isDefaultBilling: boolean;
  }>
) {
  return apiRequest<{ ok: boolean; snapshot: CustomerPortalSnapshot }>(
    `/api/customer/addresses/${encodeURIComponent(id)}`,
    {
      method: 'PUT',
      body: JSON.stringify(payload)
    }
  );
}

export function deleteCustomerAddress(id: string) {
  return apiRequest<{ ok: boolean; snapshot: CustomerPortalSnapshot }>(
    `/api/customer/addresses/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
}

export function addCustomerPaymentOption(payload: {
  type: 'bkash' | 'nagad' | 'rocket' | 'card' | 'cod';
  label: string;
  accountNumber: string;
  isDefault?: boolean;
}) {
  return apiRequest<{ ok: boolean; snapshot: CustomerPortalSnapshot }>('/api/customer/payments', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function deleteCustomerPaymentOption(id: string) {
  return apiRequest<{ ok: boolean; snapshot: CustomerPortalSnapshot }>(
    `/api/customer/payments/${encodeURIComponent(id)}`,
    { method: 'DELETE' }
  );
}

export function toggleCustomerWishlist(productId: string) {
  return apiRequest<{ ok: boolean; added: boolean; snapshot: CustomerPortalSnapshot }>(
    '/api/customer/wishlist/toggle',
    {
      method: 'POST',
      body: JSON.stringify({ productId })
    }
  );
}

export function cancelCustomerOrder(orderId: string, reason: string) {
  return apiRequest<{ ok: boolean; order: Order; snapshot: CustomerPortalSnapshot }>(
    `/api/customer/orders/${encodeURIComponent(orderId)}/cancel`,
    {
      method: 'POST',
      body: JSON.stringify({ reason })
    }
  );
}

export function submitCustomerReturn(payload: {
  orderId: string;
  reason: string;
  details: string;
}) {
  return apiRequest<{ ok: boolean; snapshot: CustomerPortalSnapshot }>('/api/customer/returns', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function submitCustomerReview(payload: {
  orderId: string;
  productId: string;
  rating: number;
  comment: string;
}) {
  return apiRequest<{ ok: boolean; snapshot: CustomerPortalSnapshot }>('/api/customer/reviews', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

// ============================================================================
// STORE ORDERS PERSISTENCE SYNC
// ============================================================================
export function persistStoreOrder(order: Order) {
  return apiRequest<{
    ok: boolean;
    deduplicated?: boolean;
    order: Order;
    orderPaymentToken?: string;
  }>('/api/orders', {
    method: 'POST',
    body: JSON.stringify({ order })
  });
}

export function initiateZiniPayCheckout(payload: {
  orderId: string;
  idempotencyKey?: string;
  paymentToken?: string;
}) {
  return apiRequest<{
    ok: boolean;
    transactionId: string;
    paymentUrl: string;
    status: string;
    deduplicated?: boolean;
  }>('/api/payments/zinipay/initiate', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function verifyZiniPayStatus(payload: {
  transactionId?: string;
  invoiceId?: string;
  valId?: string;
  orderId?: string;
  paymentToken?: string;
}) {
  return apiRequest<{
    ok: boolean;
    verified: boolean;
    alreadyPaid?: boolean;
    status: string;
    providerStatus?: string;
    reason: string;
    transaction?: {
      id: string;
      internalTransactionId: string;
      orderId: string;
      status: string;
      amount: number;
      currency: string;
      providerPaymentMethod?: string | null;
      verifiedAt?: string | null;
    };
  }>('/api/payments/zinipay/verify', {
    method: 'POST',
    body: JSON.stringify(payload)
  });
}

export function fetchStoreOrders() {
  return apiRequest<{ ok: boolean; orders: Order[] }>('/api/orders', {
    method: 'GET',
    cache: 'no-store'
  });
}

export function fetchAdminStoreOrders() {
  return apiRequest<{ ok: boolean; orders: Order[] }>(
    '/api/admin/orders',
    { method: 'GET', cache: 'no-store' },
    getAdminHeaders()
  );
}

export function fetchStoreCoupons() {
  return apiRequest<{ ok: boolean; coupons: Coupon[] | null }>('/api/coupons', {
    method: 'GET',
    cache: 'no-store'
  });
}

export function syncStoreCoupons(coupons: Coupon[]) {
  return apiRequest<{ ok: boolean; count: number; coupons: Coupon[] }>(
    '/api/coupons/sync',
    {
      method: 'POST',
      body: JSON.stringify({ coupons })
    },
    getAdminHeaders()
  );
}

export function syncAdminOrderStatus(orderId: string, status: OrderStatus) {
  return apiRequest<{ ok: boolean; updated: boolean; order?: Order }>(
    `/api/admin/orders/${encodeURIComponent(orderId)}/status`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status })
    },
    getAdminHeaders()
  );
}

// ============================================================================
// SHOP ADMIN PANEL – CUSTOMER MANAGEMENT APIs
// ============================================================================
export function fetchAdminCustomerAnalytics(params?: { startDate?: string; endDate?: string }) {
  const qs = new URLSearchParams();
  if (params?.startDate) qs.set('startDate', params.startDate);
  if (params?.endDate) qs.set('endDate', params.endDate);
  const query = qs.toString() ? `?${qs.toString()}` : '';
  return apiRequest<{
    ok: boolean;
    analytics: AdminCustomerAnalyticsData;
    emailConfigured: boolean;
    emailProvider: string;
    smsOtpConfigured: boolean;
  }>(`/api/admin/customers/analytics${query}`, { method: 'GET', cache: 'no-store' }, getAdminHeaders());
}

export function fetchAdminCustomersList(params: {
  q?: string;
  segment?: 'all' | 'verified' | 'unverified' | 'active' | 'suspended' | 'archived';
  verification?: 'all' | 'verified' | 'unverified';
  status?: 'all' | 'active' | 'suspended' | 'archived';
  district?: string;
  minOrders?: string | number;
  minSpent?: string | number;
  dateFrom?: string;
  dateTo?: string;
  sortBy?: 'createdAt' | 'fullName' | 'totalOrders' | 'totalPurchaseValue' | 'lastLoginAt';
  sortDir?: 'asc' | 'desc';
  page?: number;
  limit?: number;
}) {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== '') {
      qs.set(k, String(v));
    }
  });
  return apiRequest<{
    ok: boolean;
    customers: AdminCustomerListItem[];
    total: number;
    page: number;
    limit: number;
    totalPages: number;
    availableDistricts: string[];
  }>(`/api/admin/customers?${qs.toString()}`, { method: 'GET', cache: 'no-store' }, getAdminHeaders());
}

export function fetchAdminCustomerExport(segment = 'all') {
  return apiRequest<{ ok: boolean; rows: Array<Record<string, string | number>> }>(
    `/api/admin/customers/export?segment=${encodeURIComponent(segment)}`,
    { method: 'GET', cache: 'no-store' },
    getAdminHeaders()
  );
}

export function fetchAdminCustomerActivity(q = '') {
  const qs = q.trim() ? `?q=${encodeURIComponent(q.trim())}` : '';
  return apiRequest<{
    ok: boolean;
    activities: Array<CustomerActivityLog & { customerName: string; customerEmail: string }>;
    audits: CustomerAdminAuditLog[];
  }>(`/api/admin/customers/activity${qs}`, { method: 'GET', cache: 'no-store' }, getAdminHeaders());
}

export function fetchAdminCustomerDetail(id: string) {
  return apiRequest<{ ok: boolean; detail: AdminCustomerDetailPayload }>(
    `/api/admin/customers/${encodeURIComponent(id)}`,
    { method: 'GET', cache: 'no-store' },
    getAdminHeaders()
  );
}

export function adminUpdateCustomerProfile(
  id: string,
  payload: Partial<{
    fullName: string;
    mobile: string;
    email: string;
    district: string;
    receiveMarketingSms: boolean;
  }>
) {
  return apiRequest<{ ok: boolean; detail: AdminCustomerDetailPayload }>(
    `/api/admin/customers/${encodeURIComponent(id)}`,
    {
      method: 'PATCH',
      body: JSON.stringify(payload)
    },
    getAdminHeaders()
  );
}

export function adminChangeCustomerStatus(
  id: string,
  status: CustomerAccountStatus,
  reason?: string
) {
  return apiRequest<{ ok: boolean; detail: AdminCustomerDetailPayload }>(
    `/api/admin/customers/${encodeURIComponent(id)}/status`,
    {
      method: 'POST',
      body: JSON.stringify({ status, reason })
    },
    getAdminHeaders()
  );
}

export function adminSendCustomerPasswordReset(id: string) {
  return apiRequest<{ ok: boolean; message: string; detail: AdminCustomerDetailPayload }>(
    `/api/admin/customers/${encodeURIComponent(id)}/send-reset`,
    { method: 'POST' },
    getAdminHeaders()
  );
}

export function adminAddCustomerNote(id: string, note: string) {
  return apiRequest<{ ok: boolean; detail: AdminCustomerDetailPayload }>(
    `/api/admin/customers/${encodeURIComponent(id)}/notes`,
    {
      method: 'POST',
      body: JSON.stringify({ note })
    },
    getAdminHeaders()
  );
}

export function adminUpdateReturnRequestStatus(
  returnId: string,
  status: 'requested' | 'approved' | 'rejected' | 'refunded',
  adminNote?: string
) {
  return apiRequest<{ ok: boolean; detail: AdminCustomerDetailPayload | null }>(
    `/api/admin/customers/returns/${encodeURIComponent(returnId)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({ status, adminNote })
    },
    getAdminHeaders()
  );
}

export function adminDeleteCustomerAccount(id: string) {
  return apiRequest<{ ok: boolean }>(
    `/api/admin/customers/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    getAdminHeaders()
  );
}
