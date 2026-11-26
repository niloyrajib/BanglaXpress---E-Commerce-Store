import crypto from 'crypto';
import type {
  AdminCustomerAnalyticsData,
  AdminCustomerDetailPayload,
  AdminCustomerListItem,
  CustomerActivityLog,
  CustomerDashboardSummary,
  CustomerPortalSnapshot,
  CustomerPublicProfile
} from '../src/types/customer.ts';
import {
  isValidEmailAddress,
  sanitizePlainText,
  stripHeaderInjection
} from './contactEmailService.ts';
import type {
  CustomerDbRecord,
  DropshipDatabaseState
} from './db.ts';

// ============================================================================
// VALIDATION & NORMALIZATION
// ============================================================================
export function normalizeBangladeshMobile(raw: string): {
  valid: boolean;
  e164: string;
  local: string;
  error?: string;
} {
  const cleaned = String(raw || '')
    .trim()
    .replace(/[\s\-()]/g, '');

  if (!cleaned) {
    return { valid: false, e164: '', local: '', error: 'Mobile number is required.' };
  }

  let digits = cleaned.startsWith('+') ? cleaned.slice(1) : cleaned;
  if (!/^\d+$/.test(digits)) {
    return {
      valid: false,
      e164: '',
      local: '',
      error: 'Mobile number must contain digits only.'
    };
  }

  if (digits.startsWith('8801') && digits.length === 13) {
    digits = digits.slice(2); // 01XXXXXXXXX
  } else if (digits.startsWith('1') && digits.length === 10) {
    digits = `0${digits}`;
  }

  if (!/^01[3-9]\d{8}$/.test(digits)) {
    return {
      valid: false,
      e164: '',
      local: '',
      error: 'Enter a valid Bangladesh mobile number (e.g., 017XXXXXXXX or +88017XXXXXXXX).'
    };
  }

  return {
    valid: true,
    e164: `+88${digits}`,
    local: digits
  };
}

export function normalizeEmail(raw: string): string {
  return stripHeaderInjection(String(raw || '').trim().toLowerCase(), 160);
}

export function validateEmailStrict(raw: string): { valid: boolean; email: string; error?: string } {
  const email = normalizeEmail(raw);
  if (!email) {
    return { valid: false, email: '', error: 'Email address is required.' };
  }
  if (!isValidEmailAddress(email)) {
    return { valid: false, email: '', error: 'Please enter a valid email address.' };
  }
  return { valid: true, email };
}

export function validatePasswordStrength(password: string): { valid: boolean; error?: string } {
  const pw = String(password || '');
  if (pw.length < 8) {
    return { valid: false, error: 'Password must be at least 8 characters long.' };
  }
  if (pw.length > 128) {
    return { valid: false, error: 'Password must not exceed 128 characters.' };
  }
  if (!/[a-z]/.test(pw)) {
    return { valid: false, error: 'Password must contain at least one lowercase letter.' };
  }
  if (!/[A-Z]/.test(pw)) {
    return { valid: false, error: 'Password must contain at least one uppercase letter.' };
  }
  if (!/\d/.test(pw)) {
    return { valid: false, error: 'Password must contain at least one number.' };
  }
  return { valid: true };
}

// ============================================================================
// CRYPTOGRAPHIC PASSWORD & TOKEN SECURITY
// ============================================================================
export function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return `scrypt$${salt}$${derived}`;
}

export function verifyPassword(password: string, storedHash: string): boolean {
  if (!storedHash || !storedHash.startsWith('scrypt$')) return false;
  const parts = storedHash.split('$');
  if (parts.length !== 3) return false;
  const [, salt, hexDigest] = parts;
  if (!salt || !hexDigest) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const storedBuf = Buffer.from(hexDigest, 'hex');
    if (derived.length !== storedBuf.length) return false;
    return crypto.timingSafeEqual(derived, storedBuf);
  } catch {
    return false;
  }
}

export function hashTokenOrOtp(raw: string): string {
  return crypto.createHash('sha256').update(String(raw || '')).digest('hex');
}

export function generateOpaqueToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString('base64url');
}

export function generateNumericOtp(digits = 6): string {
  const min = Math.pow(10, digits - 1);
  const max = Math.pow(10, digits) - 1;
  return String(crypto.randomInt(min, max + 1));
}

export function generatePermanentCustomerId(db: DropshipDatabaseState): string {
  let candidate = '';
  do {
    const num = 10000 + crypto.randomInt(0, 90000);
    const suffix = crypto.randomBytes(2).toString('hex').toUpperCase();
    candidate = `BX-C-${num}${suffix}`;
  } while (db.customers.some((c) => c.id === candidate));
  return candidate;
}

export function maskWalletNumber(raw: string): string {
  const clean = sanitizePlainText(raw, 40).trim();
  if (!clean) return 'N/A';
  if (clean.length <= 4) return '••••';
  return `${clean.slice(0, 3)}••••${clean.slice(-3)}`;
}

// ============================================================================
// SANITIZATION & RECORD PROJECTION (Never expose passwordHash / tokens)
// ============================================================================
export function toPublicCustomerProfile(rec: CustomerDbRecord): CustomerPublicProfile {
  return {
    id: rec.id,
    fullName: rec.fullName,
    mobile: rec.mobile,
    mobileLocal: rec.mobileLocal,
    email: rec.email,
    emailVerified: Boolean(rec.emailVerified),
    mobileVerified: Boolean(rec.mobileVerified),
    isVerified: Boolean(rec.isVerified || rec.emailVerified || rec.mobileVerified),
    status: rec.status,
    suspendedReason: rec.suspendedReason,
    receiveMarketingSms: Boolean(rec.receiveMarketingSms),
    district: rec.district || 'Dhaka',
    termsAcceptedAt: rec.termsAcceptedAt,
    createdAt: rec.createdAt,
    updatedAt: rec.updatedAt,
    lastLoginAt: rec.lastLoginAt || null,
    loginCount: Number(rec.loginCount || 0)
  };
}

export function appendCustomerActivity(
  db: DropshipDatabaseState,
  entry: Omit<CustomerActivityLog, 'id' | 'createdAt'>
): void {
  db.customer_activity_logs.unshift({
    id: `cact-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    createdAt: new Date().toISOString(),
    ...entry
  });
  if (db.customer_activity_logs.length > 5000) {
    db.customer_activity_logs = db.customer_activity_logs.slice(0, 5000);
  }
}

export function appendCustomerAdminAudit(
  db: DropshipDatabaseState,
  entry: {
    adminId: string;
    adminName: string;
    customerId: string;
    action: string;
    details: string;
  }
): void {
  db.customer_audit_logs.unshift({
    id: `caud-${Date.now()}-${crypto.randomBytes(3).toString('hex')}`,
    timestamp: new Date().toISOString(),
    ...entry
  });
  if (db.customer_audit_logs.length > 5000) {
    db.customer_audit_logs = db.customer_audit_logs.slice(0, 5000);
  }
}

export function findCustomerByLoginIdentifier(
  db: DropshipDatabaseState,
  identifier: string
): CustomerDbRecord | undefined {
  const clean = String(identifier || '').trim();
  if (!clean) return undefined;

  if (clean.includes('@')) {
    const normEmail = normalizeEmail(clean);
    return db.customers.find((c) => c.email === normEmail && c.status !== 'archived');
  }

  const mob = normalizeBangladeshMobile(clean);
  if (mob.valid) {
    return db.customers.find(
      (c) => (c.mobile === mob.e164 || c.mobileLocal === mob.local) && c.status !== 'archived'
    );
  }

  return undefined;
}

// ============================================================================
// CUSTOMER PORTAL SNAPSHOT (Strict Ownership Scoping by customerId)
// ============================================================================
export function buildCustomerPortalSnapshot(
  db: DropshipDatabaseState,
  customer: CustomerDbRecord
): CustomerPortalSnapshot {
  const customerId = customer.id;
  const addresses = db.customer_addresses.filter((a) => a.customerId === customerId);
  const paymentOptions = db.customer_payment_options.filter((p) => p.customerId === customerId);
  const orders = db.store_orders
    .filter((o) => o.customerId === customerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const returns = db.customer_returns
    .filter((r) => r.customerId === customerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const cancellations = db.customer_cancellations
    .filter((c) => c.customerId === customerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const reviews = db.customer_reviews
    .filter((rev) => rev.customerId === customerId)
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
  const wishlistProductIds = db.customer_wishlists
    .filter((w) => w.customerId === customerId)
    .map((w) => w.productId);

  const pendingOrders = orders.filter(
    (o) => o.status === 'pending' || o.status === 'confirmed'
  ).length;
  const toShipOrders = orders.filter((o) => o.status === 'processing').length;
  const toReceiveOrders = orders.filter((o) => o.status === 'shipped').length;
  const completedOrders = orders.filter((o) => o.status === 'delivered').length;
  const cancelledOrders = orders.filter((o) => o.status === 'cancelled').length;
  const returnedOrders = returns.length;
  const lifetimeValue = orders
    .filter((o) => o.status !== 'cancelled')
    .reduce((sum, o) => sum + (Number(o.total) || 0), 0);

  const summary: CustomerDashboardSummary = {
    allOrders: orders.length,
    pendingOrders,
    toShipOrders,
    toReceiveOrders,
    completedOrders,
    cancelledOrders,
    returnedOrders,
    wishlistCount: wishlistProductIds.length,
    reviewsCount: reviews.length,
    addressesCount: addresses.length,
    paymentMethodsCount: paymentOptions.length,
    lifetimeValue
  };

  return {
    customer: toPublicCustomerProfile(customer),
    summary,
    addresses,
    paymentOptions,
    orders,
    returns,
    cancellations,
    reviews,
    wishlistProductIds
  };
}

// ============================================================================
// ADMIN CUSTOMER LISTING, DETAIL & ANALYTICS
// ============================================================================
export function toAdminCustomerListItem(
  db: DropshipDatabaseState,
  customer: CustomerDbRecord
): AdminCustomerListItem {
  const customerId = customer.id;
  const custOrders = db.store_orders.filter((o) => o.customerId === customerId);
  const validOrders = custOrders.filter((o) => o.status !== 'cancelled');
  const totalPurchaseValue = validOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
  const sortedOrders = [...custOrders].sort(
    (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
  );

  return {
    ...toPublicCustomerProfile(customer),
    totalOrders: custOrders.length,
    totalPurchaseValue,
    lastOrderDate: sortedOrders[0]?.createdAt || null,
    addressesCount: db.customer_addresses.filter((a) => a.customerId === customerId).length,
    reviewsCount: db.customer_reviews.filter((r) => r.customerId === customerId).length,
    returnsCount: db.customer_returns.filter((r) => r.customerId === customerId).length,
    wishlistCount: db.customer_wishlists.filter((w) => w.customerId === customerId).length
  };
}

export function buildAdminCustomerDetail(
  db: DropshipDatabaseState,
  customer: CustomerDbRecord
): AdminCustomerDetailPayload {
  const customerId = customer.id;
  const listItem = toAdminCustomerListItem(db, customer);
  const resetRecords = db.customer_verifications
    .filter((v) => v.customerId === customerId && v.purpose === 'password_reset')
    .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());

  const nowMs = Date.now();
  const hasPendingToken = resetRecords.some(
    (v) => !v.usedAt && new Date(v.expiresAt).getTime() > nowMs
  );

  return {
    customer: listItem,
    addresses: db.customer_addresses.filter((a) => a.customerId === customerId),
    paymentOptions: db.customer_payment_options.filter((p) => p.customerId === customerId),
    orders: db.store_orders
      .filter((o) => o.customerId === customerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    returns: db.customer_returns
      .filter((r) => r.customerId === customerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    cancellations: db.customer_cancellations
      .filter((c) => c.customerId === customerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    reviews: db.customer_reviews
      .filter((r) => r.customerId === customerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    wishlistProductIds: db.customer_wishlists
      .filter((w) => w.customerId === customerId)
      .map((w) => w.productId),
    activityLogs: db.customer_activity_logs
      .filter((a) => a.customerId === customerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    adminNotes: db.customer_admin_notes
      .filter((n) => n.customerId === customerId)
      .sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()),
    passwordResetStatus: {
      hasPendingToken,
      lastRequestedAt: resetRecords[0]?.createdAt || null
    }
  };
}

export function computeAdminCustomerAnalytics(
  db: DropshipDatabaseState,
  startDateIso?: string,
  endDateIso?: string
): AdminCustomerAnalyticsData {
  const now = new Date();
  const todayStr = now.toISOString().slice(0, 10);
  const monthPrefix = now.toISOString().slice(0, 7);

  const startMs = startDateIso ? new Date(startDateIso).getTime() : 0;
  const endMs = endDateIso ? new Date(endDateIso).getTime() + 86_399_999 : Number.MAX_SAFE_INTEGER;

  const allCustomers = db.customers;
  const rangeCustomers = allCustomers.filter((c) => {
    const t = new Date(c.createdAt).getTime();
    return t >= startMs && t <= endMs;
  });

  const nonArchived = allCustomers.filter((c) => c.status !== 'archived');
  const verifiedCustomers = nonArchived.filter((c) => c.isVerified || c.emailVerified || c.mobileVerified).length;
  const unverifiedCustomers = nonArchived.length - verifiedCustomers;
  const activeCustomers = allCustomers.filter((c) => c.status === 'active').length;
  const suspendedCustomers = allCustomers.filter((c) => c.status === 'suspended').length;
  const archivedCustomers = allCustomers.filter((c) => c.status === 'archived').length;

  const newToday = nonArchived.filter((c) => c.createdAt.slice(0, 10) === todayStr).length;
  const newThisMonth = nonArchived.filter((c) => c.createdAt.slice(0, 7) === monthPrefix).length;

  const ordersByCustomer = new Map<string, number>();
  let totalCustomerRevenue = 0;

  for (const ord of db.store_orders) {
    if (!ord.customerId) continue;
    if (ord.status === 'cancelled') continue;
    ordersByCustomer.set(ord.customerId, (ordersByCustomer.get(ord.customerId) || 0) + 1);
    totalCustomerRevenue += Number(ord.total) || 0;
  }

  let purchasingCustomers = 0;
  let repeatCustomers = 0;
  for (const cust of nonArchived) {
    const count = ordersByCustomer.get(cust.id) || 0;
    if (count >= 1) purchasingCustomers += 1;
    if (count >= 2) repeatCustomers += 1;
  }
  const customersWithoutOrders = Math.max(0, nonArchived.length - purchasingCustomers);

  // Daily registrations chart (last 14 days or within range)
  const dayCounts = new Map<string, number>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    dayCounts.set(d, 0);
  }
  for (const c of rangeCustomers) {
    const d = c.createdAt.slice(0, 10);
    dayCounts.set(d, (dayCounts.get(d) || 0) + 1);
  }
  const dailyRegistrations = Array.from(dayCounts.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, count]) => ({ date, count }));

  // Monthly growth chart (last 6 months)
  const monthBuckets = new Map<string, number>();
  for (let m = 5; m >= 0; m--) {
    const dt = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - m, 1));
    monthBuckets.set(dt.toISOString().slice(0, 7), 0);
  }
  for (const c of nonArchived) {
    const ym = c.createdAt.slice(0, 7);
    if (monthBuckets.has(ym)) {
      monthBuckets.set(ym, (monthBuckets.get(ym) || 0) + 1);
    }
  }
  let cumulative = nonArchived.filter((c) => {
    const firstMonth = Array.from(monthBuckets.keys())[0];
    return firstMonth ? c.createdAt.slice(0, 7) < firstMonth : false;
  }).length;
  const monthlyGrowth = Array.from(monthBuckets.entries()).map(([month, count]) => {
    cumulative += count;
    return { month, newCustomers: count, cumulative };
  });

  // District distribution
  const districtMap = new Map<string, number>();
  for (const c of nonArchived) {
    const dist = (c.district || 'Dhaka').trim() || 'Dhaka';
    districtMap.set(dist, (districtMap.get(dist) || 0) + 1);
  }
  const districtDistribution = Array.from(districtMap.entries())
    .map(([district, customers]) => ({ district, customers }))
    .sort((a, b) => b.customers - a.customers)
    .slice(0, 8);

  // Purchase activity (last 14 days)
  const purchaseActivityMap = new Map<string, { orders: number; revenue: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000).toISOString().slice(0, 10);
    purchaseActivityMap.set(d, { orders: 0, revenue: 0 });
  }
  for (const ord of db.store_orders) {
    if (!ord.customerId || ord.status === 'cancelled') continue;
    const d = new Date(ord.createdAt).toISOString().slice(0, 10);
    if (purchaseActivityMap.has(d)) {
      const prev = purchaseActivityMap.get(d)!;
      purchaseActivityMap.set(d, {
        orders: prev.orders + 1,
        revenue: prev.revenue + (Number(ord.total) || 0)
      });
    }
  }
  const purchaseActivity = Array.from(purchaseActivityMap.entries()).map(([date, vals]) => ({
    date,
    orders: vals.orders,
    revenue: vals.revenue
  }));

  const newPurchasing = Math.max(0, purchasingCustomers - repeatCustomers);

  return {
    metrics: {
      totalRegistered: nonArchived.length,
      newToday,
      newThisMonth,
      verifiedCustomers,
      unverifiedCustomers,
      activeCustomers,
      suspendedCustomers,
      archivedCustomers,
      purchasingCustomers,
      repeatCustomers,
      customersWithoutOrders,
      totalCustomerRevenue
    },
    charts: {
      dailyRegistrations,
      monthlyGrowth,
      verificationBreakdown: [
        { name: 'Verified', value: verifiedCustomers, color: '#006B3C' },
        { name: 'Unverified', value: unverifiedCustomers, color: '#F59E0B' }
      ],
      purchasingBreakdown: [
        { name: 'New Buyers (1 Order)', value: newPurchasing, color: '#0284C7' },
        { name: 'Repeat Buyers (2+)', value: repeatCustomers, color: '#006B3C' },
        { name: 'No Orders Yet', value: customersWithoutOrders, color: '#94A3B8' }
      ],
      districtDistribution,
      purchaseActivity
    }
  };
}
