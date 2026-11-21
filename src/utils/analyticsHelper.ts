import { Order, OrderStatus, Product } from '../types';
import { getStoredCourierConfigs, CourierIntegrationConfig } from './courierIntegrations';

export type DateRangePreset =
  | 'today'
  | 'yesterday'
  | 'last_7_days'
  | 'last_30_days'
  | 'this_month'
  | 'last_month'
  | 'this_year'
  | 'custom';

export type TrendInterval = 'daily' | 'weekly' | 'monthly' | 'yearly';

export interface AnalyticsFilterState {
  datePreset: DateRangePreset;
  customStart: string; // YYYY-MM-DD
  customEnd: string; // YYYY-MM-DD
  orderStatus: 'all' | OrderStatus;
  paymentMethod: string; // 'all' | 'cod' | 'mfs' | 'online' | 'bank' | 'other' | specific id
  paymentStatus: 'all' | 'paid' | 'unpaid' | 'partial';
  category: string; // 'all' | category name
  salesChannel: string; // 'all' | channel
  comparePrevious: boolean;
}

export interface DailyAnalyticsPoint {
  dateKey: string;
  label: string;
  fullDate: string;
  orders: number;
  revenue: number;
  grossRevenue: number;
  prevOrders: number;
  prevRevenue: number;
  liveOrders: number;
  liveRevenue: number;
  avgOrderValue: number;
  itemsSold: number;
  isToday: boolean;
}

export interface OrderStatusBreakdownItem {
  status: string;
  label: string;
  count: number;
  percentage: number;
  revenue: number;
  color: string;
  isSupplemental?: boolean;
}

export interface ChannelBreakdownItem {
  key: string;
  name: string;
  orders: number;
  paidOrders: number;
  unpaidOrders: number;
  revenue: number;
  collectedAmount: number;
  pendingAmount: number;
  failedAmount: number;
  refundedAmount: number;
  sharePercent: number;
  color: string;
}

export interface ProductAnalyticsRow {
  productId: string;
  name: string;
  sku: string;
  category: string;
  image: string;
  currentStock: number;
  unitsSold: number;
  totalRevenue: number;
  orderCount: number;
}

export interface CategoryAnalyticsRow {
  category: string;
  totalOrders: number;
  unitsSold: number;
  revenue: number;
  sharePercent: number;
}

export interface CourierPerformanceRow {
  courierName: string;
  configured: boolean;
  totalShipped: number;
  delivered: number;
  inTransit: number;
  failedOrCancelled: number;
  rtoCount: number;
  successRate: number;
  codCollected: number;
  avgDeliveryHours: number | null;
}

export interface CustomerAnalyticsRow {
  customerKey: string;
  name: string;
  phone: string;
  maskedPhone: string;
  email?: string;
  city: string;
  ordersCount: number;
  totalSpent: number;
  avgOrderValue: number;
  lastOrderDate: string;
  isReturning: boolean;
}

export interface FinancialBreakdown {
  grossOrderValue: number;
  netSalesRevenue: number;
  totalDiscounts: number;
  refundedAmount: number;
  collectedPayments: number;
  pendingPayments: number;
  failedPaymentAmount: number;
  cancelledValue: number;
  returnedValue: number;
}

export interface KpiMetric {
  id: string;
  label: string;
  value: number;
  formattedValue: string;
  previousValue: number;
  deltaPercent: number | null; // null when previousValue === 0 and value === 0
  trend: 'up' | 'down' | 'neutral';
  positiveIsGood: boolean;
  helperText: string;
  sparkline: number[];
}

export interface OrderAnalyticsSummary {
  periodStart: Date;
  periodEnd: Date;
  previousStart: Date;
  previousEnd: Date;
  periodLabel: string;
  previousPeriodLabel: string;
  filteredOrders: Order[];
  previousOrders: Order[];
  financials: FinancialBreakdown;
  previousFinancials: FinancialBreakdown;
  kpis: KpiMetric[];
  cancellationRate: number;
  deliverySuccessRate: number;
  repeatPurchaseRate: number;
  avgOrdersPerCustomer: number;
  totalUniqueCustomers: number;
  newCustomersCount: number;
  returningCustomersCount: number;
  trendSeries: DailyAnalyticsPoint[];
  statusBreakdown: OrderStatusBreakdownItem[];
  supplementalStatuses: OrderStatusBreakdownItem[];
  paymentBreakdown: ChannelBreakdownItem[];
  paidVsUnpaid: {
    paidCount: number;
    unpaidCount: number;
    partialCount: number;
    paidAmount: number;
    pendingAmount: number;
    failedCount: number;
    failedAmount: number;
    refundedAmount: number;
  };
  topSellingProducts: ProductAnalyticsRow[];
  highestRevenueProducts: ProductAnalyticsRow[];
  lowestSellingProducts: ProductAnalyticsRow[];
  categoryPerformance: CategoryAnalyticsRow[];
  deliveryMetrics: {
    totalShipped: number;
    deliveredCount: number;
    outForDeliveryCount: number;
    failedDeliveries: number;
    rtoCount: number;
    deliverySuccessRate: number;
    avgDeliveryHours: number | null;
    timestampedDeliveriesCount: number;
    courierPerformance: CourierPerformanceRow[];
  };
  customerAnalytics: {
    totalCustomers: number;
    newCustomers: number;
    returningCustomers: number;
    repeatPurchaseRate: number;
    avgOrdersPerCustomer: number;
    topCustomers: CustomerAnalyticsRow[];
    cohortChartData: Array<{ name: string; newCustomers: number; returningCustomers: number }>;
  };
  availableFilterOptions: {
    categories: string[];
    salesChannels: string[];
    paymentMethods: string[];
  };
}

const MONTH_MAP: Record<string, number> = {
  jan: 0,
  january: 0,
  feb: 1,
  february: 1,
  mar: 2,
  march: 2,
  apr: 3,
  april: 3,
  may: 4,
  jun: 5,
  june: 5,
  jul: 6,
  july: 6,
  aug: 7,
  august: 7,
  sep: 8,
  sept: 8,
  september: 8,
  oct: 9,
  october: 9,
  nov: 10,
  november: 10,
  dec: 11,
  december: 11
};

export function toLocalDateKey(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function startOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 0, 0, 0, 0);
}

function endOfDay(date: Date): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate(), 23, 59, 59, 999);
}

/**
 * Parses order timestamp strings used across seed data and live checkouts.
 */
export function parseOrderDate(raw?: string): Date | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  // 1. YYYY-MM-DD HH:mm or ISO
  const isoLike = trimmed.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T\s](\d{1,2}):(\d{1,2}))?/);
  if (isoLike) {
    const year = Number(isoLike[1]);
    const month = Number(isoLike[2]) - 1;
    const day = Number(isoLike[3]);
    const hour = isoLike[4] ? Number(isoLike[4]) : 12;
    const min = isoLike[5] ? Number(isoLike[5]) : 0;
    const d = new Date(year, month, day, hour, min, 0, 0);
    if (!Number.isNaN(d.getTime())) return d;
  }

  // 2. "DD MMM YYYY, HH:mm"
  const dmyMatch = trimmed.match(/^(\d{1,2})\s+([A-Za-z]+)\s+(\d{4})(?:,?\s*(\d{1,2}):(\d{1,2}))?/);
  if (dmyMatch) {
    const day = Number(dmyMatch[1]);
    const monthIdx = MONTH_MAP[dmyMatch[2].toLowerCase()];
    const year = Number(dmyMatch[3]);
    const hour = dmyMatch[4] ? Number(dmyMatch[4]) : 12;
    const min = dmyMatch[5] ? Number(dmyMatch[5]) : 0;
    if (monthIdx !== undefined) {
      const d = new Date(year, monthIdx, day, hour, min, 0, 0);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  // 3. "Month DD, YYYY ..."
  const mdyMatch = trimmed.match(/^([A-Za-z]+)\s+(\d{1,2}),\s*(\d{4})/);
  if (mdyMatch) {
    const monthIdx = MONTH_MAP[mdyMatch[1].toLowerCase()];
    const day = Number(mdyMatch[2]);
    const year = Number(mdyMatch[3]);
    if (monthIdx !== undefined) {
      const d = new Date(year, monthIdx, day, 12, 0, 0, 0);
      if (!Number.isNaN(d.getTime())) return d;
    }
  }

  const cleaned = trimmed.replace(/\bat\b/i, '').replace(/\bSept\b/i, 'Sep');
  const parsed = new Date(cleaned);
  if (!Number.isNaN(parsed.getTime())) return parsed;

  return null;
}

export function resolveDateBounds(
  preset: DateRangePreset,
  customStart?: string,
  customEnd?: string,
  now: Date = new Date()
): {
  start: Date;
  end: Date;
  prevStart: Date;
  prevEnd: Date;
  label: string;
  prevLabel: string;
} {
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);

  let start = todayStart;
  let end = todayEnd;
  let label = 'Last 30 Days';

  switch (preset) {
    case 'today': {
      start = todayStart;
      end = todayEnd;
      label = 'Today';
      break;
    }
    case 'yesterday': {
      const yest = new Date(todayStart);
      yest.setDate(yest.getDate() - 1);
      start = startOfDay(yest);
      end = endOfDay(yest);
      label = 'Yesterday';
      break;
    }
    case 'last_7_days': {
      const s = new Date(todayStart);
      s.setDate(s.getDate() - 6);
      start = startOfDay(s);
      end = todayEnd;
      label = 'Last 7 Days';
      break;
    }
    case 'last_30_days': {
      const s = new Date(todayStart);
      s.setDate(s.getDate() - 29);
      start = startOfDay(s);
      end = todayEnd;
      label = 'Last 30 Days';
      break;
    }
    case 'this_month': {
      start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
      end = todayEnd;
      label = 'This Month';
      break;
    }
    case 'last_month': {
      start = new Date(now.getFullYear(), now.getMonth() - 1, 1, 0, 0, 0, 0);
      end = new Date(now.getFullYear(), now.getMonth(), 0, 23, 59, 59, 999);
      label = 'Last Month';
      break;
    }
    case 'this_year': {
      start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
      end = todayEnd;
      label = `This Year (${now.getFullYear()})`;
      break;
    }
    case 'custom': {
      const parsedStart = customStart ? parseOrderDate(customStart) : null;
      const parsedEnd = customEnd ? parseOrderDate(customEnd) : null;
      const s = parsedStart || new Date(todayStart.getTime() - 29 * 86400000);
      const e = parsedEnd || todayEnd;
      start = startOfDay(s <= e ? s : e);
      end = endOfDay(e >= s ? e : s);
      label = `${toLocalDateKey(start)} to ${toLocalDateKey(end)}`;
      break;
    }
  }

  // Exact previous equivalent period duration
  const spanDays = Math.max(
    1,
    Math.round((startOfDay(end).getTime() - startOfDay(start).getTime()) / 86400000) + 1
  );
  const prevEndDate = new Date(startOfDay(start).getTime() - 86400000);
  const prevStartDate = new Date(prevEndDate.getTime() - (spanDays - 1) * 86400000);
  const prevStart = startOfDay(prevStartDate);
  const prevEnd = endOfDay(prevEndDate);

  const fmt = (d: Date) => d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
  const prevLabel = spanDays === 1 ? fmt(prevStart) : `${fmt(prevStart)} – ${fmt(prevEnd)}`;

  return { start, end, prevStart, prevEnd, label, prevLabel };
}

export function normalizePaymentBucket(
  rawMethod?: string
): { key: 'cod' | 'mfs' | 'online' | 'bank' | 'other'; label: string; color: string } {
  const m = (rawMethod || 'cod').trim().toLowerCase();
  if (m === 'cod' || m.includes('cash')) {
    return { key: 'cod', label: 'Cash on Delivery (COD)', color: '#006B3C' };
  }
  if (
    m === 'bkash' ||
    m === 'nagad' ||
    m === 'rocket' ||
    m === 'upay' ||
    m === 'mfs' ||
    m.includes('mobile')
  ) {
    return { key: 'mfs', label: 'Mobile Financial Services (bKash / Nagad / Rocket)', color: '#E31B23' };
  }
  if (
    m.includes('bank') ||
    m.includes('eft') ||
    m.includes('npsb') ||
    m.includes('wire')
  ) {
    return { key: 'bank', label: 'Bank Payment', color: '#0F766E' };
  }
  if (
    m.includes('card') ||
    m.includes('ssl') ||
    m.includes('online') ||
    m.includes('visa') ||
    m.includes('master') ||
    m.includes('amex')
  ) {
    return { key: 'online', label: 'Online Payment', color: '#0284C7' };
  }
  return { key: 'other', label: 'Other Configured Gateways', color: '#64748B' };
}

export function normalizeCustomerKey(order: Order): string {
  if (order.customerId && order.customerId.trim()) {
    return `id:${order.customerId.trim()}`;
  }
  const phoneDigits = (order.phone || '').replace(/\D/g, '');
  if (phoneDigits.length >= 8) {
    return `phone:${phoneDigits.slice(-10)}`;
  }
  if (order.customerEmail && order.customerEmail.trim()) {
    return `email:${order.customerEmail.trim().toLowerCase()}`;
  }
  return `name:${(order.customerName || 'Guest').trim().toLowerCase()}`;
}

export function maskPhoneNumber(phone: string): string {
  const clean = (phone || '').trim();
  if (clean.length <= 6) return clean;
  return `${clean.slice(0, 4)}•••${clean.slice(-3)}`;
}

function resolveItemCategory(
  item: { productId: string; name: string },
  productById: Map<string, Product>,
  productByName: Map<string, Product>
): string {
  const matched =
    productById.get(item.productId) || productByName.get(item.name.trim().toLowerCase());
  if (!matched) return 'General Electronics';
  // Clean long taxonomy suffix like "Laptop Stands in Computer Risers & Stands"
  return matched.category.split(' in ')[0].trim() || matched.category;
}

function buildProductLookup(products: Product[]) {
  const byId = new Map<string, Product>();
  const byName = new Map<string, Product>();
  products.forEach((p) => {
    byId.set(p.id, p);
    byName.set(p.name.trim().toLowerCase(), p);
  });
  return { byId, byName };
}

function orderMatchesDimensionFilters(
  order: Order,
  filters: AnalyticsFilterState,
  productLookup: { byId: Map<string, Product>; byName: Map<string, Product> }
): boolean {
  if (filters.orderStatus !== 'all' && order.status !== filters.orderStatus) {
    return false;
  }

  if (filters.paymentStatus !== 'all' && order.paymentStatus !== filters.paymentStatus) {
    return false;
  }

  if (filters.paymentMethod !== 'all') {
    const rawMethod = (order.paymentMethod || 'cod').trim().toLowerCase();
    const bucket = normalizePaymentBucket(rawMethod).key;
    const target = filters.paymentMethod.toLowerCase();
    if (rawMethod !== target && bucket !== target) {
      return false;
    }
  }

  if (filters.salesChannel !== 'all') {
    const ch = (order.salesChannel || 'Online Store').trim().toLowerCase();
    if (ch !== filters.salesChannel.trim().toLowerCase()) {
      return false;
    }
  }

  if (filters.category !== 'all') {
    const hasCategory = order.items.some((it) => {
      const cat = resolveItemCategory(it, productLookup.byId, productLookup.byName);
      return cat.toLowerCase() === filters.category.toLowerCase();
    });
    if (!hasCategory) return false;
  }

  return true;
}

/**
 * Computes financial metrics explicitly distinguishing Gross Order Value, Net Sales Revenue,
 * Discounts, Refunds, Collected Payments, and Pending Payments.
 */
export function computeFinancialBreakdown(orders: Order[]): FinancialBreakdown {
  let grossOrderValue = 0;
  let totalDiscounts = 0;
  let refundedAmount = 0;
  let collectedPayments = 0;
  let pendingPayments = 0;
  let failedPaymentAmount = 0;
  let cancelledValue = 0;
  let returnedValue = 0;

  for (const order of orders) {
    const orderTotal = Math.max(0, Number(order.total) || 0);
    const discount = Math.max(0, Number(order.discount) || 0) + Math.max(0, Number(order.bulkDiscount) || 0);
    const rawGross =
      order.rawSubtotal !== undefined
        ? Math.max(0, Number(order.rawSubtotal) + (Number(order.deliveryCharge) || 0))
        : Math.max(orderTotal, (Number(order.subtotal) || 0) + (Number(order.deliveryCharge) || 0));

    const explicitRefund = Math.max(0, Number(order.refundAmount) || 0);
    const isReturned = Boolean(order.isReturned);
    const isCancelled = order.status === 'cancelled';

    if (isCancelled) {
      cancelledValue += orderTotal;
      const refund =
        explicitRefund > 0
          ? explicitRefund
          : order.paymentStatus === 'paid'
          ? orderTotal
          : 0;
      refundedAmount += refund;
    } else if (isReturned) {
      grossOrderValue += rawGross;
      totalDiscounts += discount;
      returnedValue += orderTotal;
      const refund =
        explicitRefund > 0
          ? explicitRefund
          : order.paymentStatus === 'paid'
          ? orderTotal
          : 0;
      refundedAmount += refund;
    } else {
      grossOrderValue += rawGross;
      totalDiscounts += discount;
      if (explicitRefund > 0) {
        refundedAmount += explicitRefund;
      }
    }

    if (order.paymentFailed) {
      failedPaymentAmount += orderTotal;
    } else if (order.paymentStatus === 'paid') {
      const effectivePaid = Math.max(0, orderTotal - explicitRefund - (isCancelled && explicitRefund === 0 ? orderTotal : 0));
      collectedPayments += effectivePaid;
    } else if (order.paymentStatus === 'partial') {
      const partialPaid = Math.round(orderTotal * 0.2);
      collectedPayments += partialPaid;
      if (!isCancelled) {
        pendingPayments += Math.max(0, orderTotal - partialPaid);
      }
    } else if (!isCancelled && !isReturned) {
      pendingPayments += orderTotal;
    }
  }

  const netSalesRevenue = Math.max(0, grossOrderValue - totalDiscounts - refundedAmount);

  return {
    grossOrderValue,
    netSalesRevenue,
    totalDiscounts,
    refundedAmount,
    collectedPayments,
    pendingPayments,
    failedPaymentAmount,
    cancelledValue,
    returnedValue
  };
}

export function calculateGrowthRate(current: number, previous: number): number | null {
  if (previous <= 0) {
    if (current <= 0) return 0;
    return 100;
  }
  return Math.round(((current - previous) / previous) * 1000) / 10;
}

function buildMiniSparkline(orders: Order[], start: Date, end: Date, extractor: (bucket: Order[]) => number): number[] {
  const buckets = 7;
  const spanMs = Math.max(1, end.getTime() - start.getTime());
  const stepMs = spanMs / buckets;
  const groups: Order[][] = Array.from({ length: buckets }, () => []);

  for (const order of orders) {
    const d = parseOrderDate(order.createdAt);
    if (!d) continue;
    const idx = Math.min(
      buckets - 1,
      Math.max(0, Math.floor((d.getTime() - start.getTime()) / stepMs))
    );
    groups[idx].push(order);
  }
  return groups.map(extractor);
}

function buildTrendBuckets(
  currentOrders: Order[],
  previousOrders: Order[],
  start: Date,
  end: Date,
  prevStart: Date,
  interval: TrendInterval
): DailyAnalyticsPoint[] {
  const todayKey = toLocalDateKey(new Date());

  const getBucketMeta = (date: Date) => {
    if (interval === 'daily') {
      const key = toLocalDateKey(date);
      return {
        key,
        sortMs: startOfDay(date).getTime(),
        label: date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        fullDate: date.toLocaleDateString('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        }),
        isToday: key === todayKey
      };
    }

    if (interval === 'weekly') {
      const d = startOfDay(date);
      const day = d.getDay();
      const diffToMonday = day === 0 ? -6 : 1 - day;
      const monday = new Date(d);
      monday.setDate(d.getDate() + diffToMonday);
      const sunday = new Date(monday);
      sunday.setDate(monday.getDate() + 6);
      const key = `W-${toLocalDateKey(monday)}`;
      return {
        key,
        sortMs: monday.getTime(),
        label: `${monday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}`,
        fullDate: `Week of ${monday.toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short'
        })} – ${sunday.toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        })}`,
        isToday: toLocalDateKey(new Date()) >= toLocalDateKey(monday) && toLocalDateKey(new Date()) <= toLocalDateKey(sunday)
      };
    }

    if (interval === 'monthly') {
      const first = new Date(date.getFullYear(), date.getMonth(), 1);
      const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}`;
      return {
        key,
        sortMs: first.getTime(),
        label: first.toLocaleDateString('en-US', { month: 'short', year: '2-digit' }),
        fullDate: first.toLocaleDateString('en-GB', { month: 'long', year: 'numeric' }),
        isToday:
          date.getFullYear() === new Date().getFullYear() &&
          date.getMonth() === new Date().getMonth()
      };
    }

    const jan1 = new Date(date.getFullYear(), 0, 1);
    const key = String(date.getFullYear());
    return {
      key,
      sortMs: jan1.getTime(),
      label: key,
      fullDate: `Year ${key}`,
      isToday: date.getFullYear() === new Date().getFullYear()
    };
  };

  // Seed continuous buckets across [start, end]
  const map = new Map<
    string,
    {
      sortMs: number;
      label: string;
      fullDate: string;
      isToday: boolean;
      orders: number;
      revenue: number;
      grossRevenue: number;
      prevOrders: number;
      prevRevenue: number;
      itemsSold: number;
    }
  >();

  const cursor = new Date(start);
  let safety = 0;
  while (cursor <= end && safety < 400) {
    safety += 1;
    const meta = getBucketMeta(cursor);
    if (!map.has(meta.key)) {
      map.set(meta.key, {
        ...meta,
        orders: 0,
        revenue: 0,
        grossRevenue: 0,
        prevOrders: 0,
        prevRevenue: 0,
        itemsSold: 0
      });
    }
    if (interval === 'daily') cursor.setDate(cursor.getDate() + 1);
    else if (interval === 'weekly') cursor.setDate(cursor.getDate() + 7);
    else if (interval === 'monthly') cursor.setMonth(cursor.getMonth() + 1);
    else cursor.setFullYear(cursor.getFullYear() + 1);
  }
  // Ensure end date bucket exists
  const endMeta = getBucketMeta(end);
  if (!map.has(endMeta.key)) {
    map.set(endMeta.key, {
      ...endMeta,
      orders: 0,
      revenue: 0,
      grossRevenue: 0,
      prevOrders: 0,
      prevRevenue: 0,
      itemsSold: 0
    });
  }

  for (const order of currentOrders) {
    const d = parseOrderDate(order.createdAt);
    if (!d) continue;
    const meta = getBucketMeta(d);
    const entry = map.get(meta.key) || {
      ...meta,
      orders: 0,
      revenue: 0,
      grossRevenue: 0,
      prevOrders: 0,
      prevRevenue: 0,
      itemsSold: 0
    };
    const isEligible = order.status !== 'cancelled';
    const units = order.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
    const gross =
      (Number(order.subtotal) || 0) + (Number(order.deliveryCharge) || 0);
    const net = isEligible
      ? Math.max(0, (Number(order.total) || 0) - (Number(order.refundAmount) || 0))
      : 0;

    entry.orders += 1;
    entry.revenue += net;
    entry.grossRevenue += isEligible ? gross : 0;
    entry.itemsSold += isEligible ? units : 0;
    map.set(meta.key, entry);
  }

  // Align previous-period orders onto corresponding bucket offset
  const periodShiftMs = Math.max(86400000, startOfDay(start).getTime() - startOfDay(prevStart).getTime());
  for (const order of previousOrders) {
    const d = parseOrderDate(order.createdAt);
    if (!d) continue;
    const shiftedDate = new Date(d.getTime() + periodShiftMs);
    const meta = getBucketMeta(shiftedDate);
    const entry = map.get(meta.key);
    if (!entry) continue;
    const isEligible = order.status !== 'cancelled';
    const net = isEligible
      ? Math.max(0, (Number(order.total) || 0) - (Number(order.refundAmount) || 0))
      : 0;
    entry.prevOrders += 1;
    entry.prevRevenue += net;
  }

  return Array.from(map.entries())
    .sort((a, b) => a[1].sortMs - b[1].sortMs)
    .map(([key, val]) => ({
      dateKey: key,
      label: val.label,
      fullDate: val.fullDate,
      orders: val.orders,
      revenue: val.revenue,
      grossRevenue: val.grossRevenue,
      prevOrders: val.prevOrders,
      prevRevenue: val.prevRevenue,
      liveOrders: val.orders,
      liveRevenue: val.revenue,
      avgOrderValue: val.orders > 0 ? Math.round(val.revenue / val.orders) : 0,
      itemsSold: val.itemsSold,
      isToday: val.isToday
    }));
}

function computeDeliveryHoursIfValid(order: Order): number | null {
  if (order.status !== 'delivered') return null;
  if (!order.dispatchedAt || !order.deliveredAt) return null;
  const start = parseOrderDate(order.dispatchedAt);
  const end = parseOrderDate(order.deliveredAt);
  if (!start || !end) return null;
  const diffHours = (end.getTime() - start.getTime()) / (1000 * 60 * 60);
  if (!Number.isFinite(diffHours) || diffHours < 0) return null;
  return Math.round(diffHours * 10) / 10;
}

export function computeOrderAnalyticsDashboard(
  allOrders: Order[],
  products: Product[],
  filters: AnalyticsFilterState,
  interval: TrendInterval = 'daily',
  courierConfigs?: CourierIntegrationConfig[]
): OrderAnalyticsSummary {
  const now = new Date();
  const bounds = resolveDateBounds(filters.datePreset, filters.customStart, filters.customEnd, now);
  const productLookup = buildProductLookup(products);
  const couriers = courierConfigs || getStoredCourierConfigs();

  // Available filter options from actual catalog + orders
  const catSet = new Set<string>();
  products.forEach((p) => {
    const clean = p.category.split(' in ')[0].trim();
    if (clean) catSet.add(clean);
  });

  const channelSet = new Set<string>(['Online Store']);
  const methodSet = new Set<string>(['cod', 'bkash', 'nagad', 'rocket']);
  allOrders.forEach((o) => {
    if (o.salesChannel) channelSet.add(o.salesChannel);
    if (o.paymentMethod) methodSet.add(o.paymentMethod.toLowerCase());
  });

  // Partition orders into current & previous periods after applying dimension filters
  const filteredOrders: Order[] = [];
  const previousOrders: Order[] = [];

  for (const order of allOrders) {
    if (!orderMatchesDimensionFilters(order, filters, productLookup)) continue;
    const d = parseOrderDate(order.createdAt);
    if (!d) continue;
    if (d >= bounds.start && d <= bounds.end) {
      filteredOrders.push(order);
    } else if (d >= bounds.prevStart && d <= bounds.prevEnd) {
      previousOrders.push(order);
    }
  }

  const financials = computeFinancialBreakdown(filteredOrders);
  const previousFinancials = computeFinancialBreakdown(previousOrders);

  // Eligible orders = non-cancelled orders
  const curEligible = filteredOrders.filter((o) => o.status !== 'cancelled');
  const prevEligible = previousOrders.filter((o) => o.status !== 'cancelled');

  const curOrdersCount = filteredOrders.length;
  const prevOrdersCount = previousOrders.length;

  const curAov =
    curEligible.length > 0 ? Math.round(financials.netSalesRevenue / curEligible.length) : 0;
  const prevAov =
    prevEligible.length > 0
      ? Math.round(previousFinancials.netSalesRevenue / prevEligible.length)
      : 0;

  const countUnits = (list: Order[]) =>
    list
      .filter((o) => o.status !== 'cancelled')
      .reduce(
        (sum, o) => sum + o.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0),
        0
      );

  const curUnits = countUnits(filteredOrders);
  const prevUnits = countUnits(previousOrders);

  const curPending = filteredOrders.filter((o) => o.status === 'pending').length;
  const prevPending = previousOrders.filter((o) => o.status === 'pending').length;

  const curDelivered = filteredOrders.filter((o) => o.status === 'delivered').length;
  const prevDelivered = previousOrders.filter((o) => o.status === 'delivered').length;

  const curCancelled = filteredOrders.filter((o) => o.status === 'cancelled').length;
  const prevCancelled = previousOrders.filter((o) => o.status === 'cancelled').length;

  const curReturned = filteredOrders.filter((o) => Boolean(o.isReturned)).length;
  const prevReturned = previousOrders.filter((o) => Boolean(o.isReturned)).length;

  const makeKpi = (
    id: string,
    label: string,
    value: number,
    formattedValue: string,
    previousValue: number,
    positiveIsGood: boolean,
    helperText: string,
    sparklineExtractor: (bucket: Order[]) => number
  ): KpiMetric => {
    const deltaPercent = filters.comparePrevious
      ? calculateGrowthRate(value, previousValue)
      : null;
    const trend: 'up' | 'down' | 'neutral' =
      deltaPercent === null || deltaPercent === 0
        ? 'neutral'
        : deltaPercent > 0
        ? 'up'
        : 'down';
    return {
      id,
      label,
      value,
      formattedValue,
      previousValue,
      deltaPercent,
      trend,
      positiveIsGood,
      helperText,
      sparkline: buildMiniSparkline(filteredOrders, bounds.start, bounds.end, sparklineExtractor)
    };
  };

  const kpis: KpiMetric[] = [
    makeKpi(
      'total_orders',
      'Total Orders',
      curOrdersCount,
      curOrdersCount.toLocaleString(),
      prevOrdersCount,
      true,
      `${curEligible.length} active · ${curCancelled} cancelled`,
      (b) => b.length
    ),
    makeKpi(
      'net_sales_revenue',
      'Total Sales Revenue (Net)',
      financials.netSalesRevenue,
      `৳${financials.netSalesRevenue.toLocaleString()}`,
      previousFinancials.netSalesRevenue,
      true,
      `Gross ৳${financials.grossOrderValue.toLocaleString()} · Disc ৳${financials.totalDiscounts.toLocaleString()}`,
      (b) => computeFinancialBreakdown(b).netSalesRevenue
    ),
    makeKpi(
      'aov',
      'Average Order Value (AOV)',
      curAov,
      `৳${curAov.toLocaleString()}`,
      prevAov,
      true,
      `${curEligible.length} eligible non-cancelled orders`,
      (b) => {
        const el = b.filter((o) => o.status !== 'cancelled');
        if (el.length === 0) return 0;
        return Math.round(computeFinancialBreakdown(b).netSalesRevenue / el.length);
      }
    ),
    makeKpi(
      'products_sold',
      'Total Products Sold',
      curUnits,
      curUnits.toLocaleString(),
      prevUnits,
      true,
      `Across ${curEligible.length} eligible orders`,
      (b) => countUnits(b)
    ),
    makeKpi(
      'pending_orders',
      'Pending Orders',
      curPending,
      curPending.toLocaleString(),
      prevPending,
      false,
      'Awaiting phone/admin confirmation',
      (b) => b.filter((o) => o.status === 'pending').length
    ),
    makeKpi(
      'delivered_orders',
      'Delivered Orders',
      curDelivered,
      curDelivered.toLocaleString(),
      prevDelivered,
      true,
      'Successfully handed over to customer',
      (b) => b.filter((o) => o.status === 'delivered').length
    ),
    makeKpi(
      'cancelled_orders',
      'Cancelled Orders',
      curCancelled,
      curCancelled.toLocaleString(),
      prevCancelled,
      false,
      `${curOrdersCount > 0 ? ((curCancelled / curOrdersCount) * 100).toFixed(1) : '0.0'}% cancellation rate`,
      (b) => b.filter((o) => o.status === 'cancelled').length
    ),
    makeKpi(
      'returned_orders',
      'Returned Orders',
      curReturned,
      curReturned.toLocaleString(),
      prevReturned,
      false,
      `৳${financials.returnedValue.toLocaleString()} returned / RTO`,
      (b) => b.filter((o) => Boolean(o.isReturned)).length
    )
  ];

  // Trend series
  const trendSeries = buildTrendBuckets(
    filteredOrders,
    previousOrders,
    bounds.start,
    bounds.end,
    bounds.prevStart,
    interval
  );

  // Order Status Breakdown (using exact configured OrderStatus values)
  const statusPalette: Array<{ status: OrderStatus; label: string; color: string }> = [
    { status: 'pending', label: 'Pending', color: '#F59E0B' },
    { status: 'confirmed', label: 'Confirmed', color: '#0EA5E9' },
    { status: 'processing', label: 'Processing', color: '#6366F1' },
    { status: 'shipped', label: 'Shipped', color: '#8B5CF6' },
    { status: 'delivered', label: 'Delivered', color: '#006B3C' },
    { status: 'cancelled', label: 'Cancelled', color: '#E31B23' }
  ];

  const statusBreakdown: OrderStatusBreakdownItem[] = statusPalette.map((meta) => {
    const matched = filteredOrders.filter((o) => o.status === meta.status);
    return {
      status: meta.status,
      label: meta.label,
      count: matched.length,
      percentage:
        curOrdersCount > 0 ? Math.round((matched.length / curOrdersCount) * 1000) / 10 : 0,
      revenue: matched.reduce((s, o) => s + (Number(o.total) || 0), 0),
      color: meta.color
    };
  });

  // Supplemental lifecycle counts derived cleanly from shipped/return/refund attributes
  const outForDeliveryOrders = filteredOrders.filter(
    (o) =>
      o.status === 'shipped' &&
      (o.outForDelivery ||
        o.timeline?.some((t) => t.title.toLowerCase().includes('out for delivery') && t.completed))
  );
  const returnedOrders = filteredOrders.filter((o) => Boolean(o.isReturned));
  const refundedOrders = filteredOrders.filter(
    (o) => (Number(o.refundAmount) || 0) > 0 || (o.status === 'cancelled' && o.paymentStatus === 'paid')
  );

  const supplementalStatuses: OrderStatusBreakdownItem[] = [
    {
      status: 'out_for_delivery',
      label: 'Out for Delivery',
      count: outForDeliveryOrders.length,
      percentage:
        curOrdersCount > 0
          ? Math.round((outForDeliveryOrders.length / curOrdersCount) * 1000) / 10
          : 0,
      revenue: outForDeliveryOrders.reduce((s, o) => s + (Number(o.total) || 0), 0),
      color: '#0284C7',
      isSupplemental: true
    },
    {
      status: 'returned',
      label: 'Returned / RTO',
      count: returnedOrders.length,
      percentage:
        curOrdersCount > 0
          ? Math.round((returnedOrders.length / curOrdersCount) * 1000) / 10
          : 0,
      revenue: returnedOrders.reduce((s, o) => s + (Number(o.total) || 0), 0),
      color: '#D97706',
      isSupplemental: true
    },
    {
      status: 'refunded',
      label: 'Refunded',
      count: refundedOrders.length,
      percentage:
        curOrdersCount > 0
          ? Math.round((refundedOrders.length / curOrdersCount) * 1000) / 10
          : 0,
      revenue: financials.refundedAmount,
      color: '#64748B',
      isSupplemental: true
    }
  ];

  // Payment Analytics
  const paymentBuckets = new Map<string, ChannelBreakdownItem>();
  const totalPaymentVolume = filteredOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);

  for (const order of filteredOrders) {
    const info = normalizePaymentBucket(order.paymentMethod);
    const existing: ChannelBreakdownItem = paymentBuckets.get(info.key) || {
      key: info.key,
      name: info.label,
      orders: 0,
      paidOrders: 0,
      unpaidOrders: 0,
      revenue: 0,
      collectedAmount: 0,
      pendingAmount: 0,
      failedAmount: 0,
      refundedAmount: 0,
      sharePercent: 0,
      color: info.color
    };

    const amount = Number(order.total) || 0;
    const refund = Number(order.refundAmount) || (order.status === 'cancelled' && order.paymentStatus === 'paid' ? amount : 0);

    existing.orders += 1;
    existing.revenue += amount;
    existing.refundedAmount += refund;

    if (order.paymentFailed) {
      existing.failedAmount += amount;
    } else if (order.paymentStatus === 'paid') {
      existing.paidOrders += 1;
      existing.collectedAmount += Math.max(0, amount - refund);
    } else {
      existing.unpaidOrders += 1;
      if (order.status !== 'cancelled' && !order.isReturned) {
        existing.pendingAmount += amount;
      }
    }
    paymentBuckets.set(info.key, existing);
  }

  const paymentBreakdown = Array.from(paymentBuckets.values())
    .map((item) => ({
      ...item,
      sharePercent:
        totalPaymentVolume > 0 ? Math.round((item.revenue / totalPaymentVolume) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.revenue - a.revenue);

  const paidOrders = filteredOrders.filter((o) => o.paymentStatus === 'paid' && !o.paymentFailed);
  const partialOrders = filteredOrders.filter((o) => o.paymentStatus === 'partial' && !o.paymentFailed);
  const unpaidOrders = filteredOrders.filter((o) => o.paymentStatus === 'unpaid' && !o.paymentFailed);
  const failedOrders = filteredOrders.filter((o) => Boolean(o.paymentFailed));

  const paidVsUnpaid = {
    paidCount: paidOrders.length,
    unpaidCount: unpaidOrders.length,
    partialCount: partialOrders.length,
    paidAmount: financials.collectedPayments,
    pendingAmount: financials.pendingPayments,
    failedCount: failedOrders.length,
    failedAmount: financials.failedPaymentAmount,
    refundedAmount: financials.refundedAmount
  };

  // Product & Category Analytics (derived from actual filtered orders + product catalog)
  const productStatsMap = new Map<string, ProductAnalyticsRow>();
  products.forEach((p) => {
    productStatsMap.set(p.id, {
      productId: p.id,
      name: p.name,
      sku: p.sku,
      category: p.category.split(' in ')[0].trim() || p.category,
      image: p.images?.[0] || '',
      currentStock: p.stockCount,
      unitsSold: 0,
      totalRevenue: 0,
      orderCount: 0
    });
  });

  const categoryMap = new Map<string, { orders: Set<string>; unitsSold: number; revenue: number }>();

  for (const order of curEligible) {
    const seenProductsInOrder = new Set<string>();
    for (const item of order.items) {
      const matchedProduct =
        productLookup.byId.get(item.productId) ||
        productLookup.byName.get(item.name.trim().toLowerCase());
      const pid = matchedProduct?.id || item.productId || item.name;
      const category = resolveItemCategory(item, productLookup.byId, productLookup.byName);
      const qty = Math.max(0, Number(item.quantity) || 0);
      const lineRev = Math.max(0, (Number(item.price) || 0) * qty);

      const prodRow = productStatsMap.get(pid) || {
        productId: pid,
        name: item.name,
        sku: matchedProduct?.sku || 'N/A',
        category,
        image: item.image || matchedProduct?.images?.[0] || '',
        currentStock: matchedProduct?.stockCount ?? 0,
        unitsSold: 0,
        totalRevenue: 0,
        orderCount: 0
      };

      prodRow.unitsSold += qty;
      prodRow.totalRevenue += lineRev;
      if (!seenProductsInOrder.has(pid)) {
        prodRow.orderCount += 1;
        seenProductsInOrder.add(pid);
      }
      productStatsMap.set(pid, prodRow);

      const catEntry = categoryMap.get(category) || {
        orders: new Set<string>(),
        unitsSold: 0,
        revenue: 0
      };
      catEntry.orders.add(order.id);
      catEntry.unitsSold += qty;
      catEntry.revenue += lineRev;
      categoryMap.set(category, catEntry);
    }
  }

  const allProductRows = Array.from(productStatsMap.values());
  const topSellingProducts = [...allProductRows]
    .sort((a, b) => b.unitsSold - a.unitsSold || b.totalRevenue - a.totalRevenue)
    .slice(0, 10);

  const highestRevenueProducts = [...allProductRows]
    .sort((a, b) => b.totalRevenue - a.totalRevenue || b.unitsSold - a.unitsSold)
    .slice(0, 10);

  const lowestSellingProducts = [...allProductRows]
    .sort((a, b) => a.unitsSold - b.unitsSold || a.totalRevenue - b.totalRevenue)
    .slice(0, 10);

  const totalCatRevenue = Array.from(categoryMap.values()).reduce((s, c) => s + c.revenue, 0);
  const categoryPerformance: CategoryAnalyticsRow[] = Array.from(categoryMap.entries())
    .map(([category, stats]) => ({
      category,
      totalOrders: stats.orders.size,
      unitsSold: stats.unitsSold,
      revenue: stats.revenue,
      sharePercent:
        totalCatRevenue > 0 ? Math.round((stats.revenue / totalCatRevenue) * 1000) / 10 : 0
    }))
    .sort((a, b) => b.revenue - a.revenue);

  // Delivery & Fulfilment Analytics
  const eligibleForDelivery = filteredOrders.filter(
    (o) => o.status === 'shipped' || o.status === 'delivered' || Boolean(o.deliveryFailed) || Boolean(o.isReturned)
  );
  const deliveryTimesHours: number[] = [];
  const courierStatsMap = new Map<
    string,
    {
      configured: boolean;
      totalShipped: number;
      delivered: number;
      inTransit: number;
      failedOrCancelled: number;
      rtoCount: number;
      codCollected: number;
      deliveryHours: number[];
    }
  >();

  // Initialize configured couriers so configured partners appear clearly
  couriers.forEach((c) => {
    if (c.configured) {
      courierStatsMap.set(c.name, {
        configured: true,
        totalShipped: 0,
        delivered: 0,
        inTransit: 0,
        failedOrCancelled: 0,
        rtoCount: 0,
        codCollected: 0,
        deliveryHours: []
      });
    }
  });

  const normalizeCourierLabel = (raw?: string) => {
    const c = (raw || 'Unassigned Courier').trim();
    const low = c.toLowerCase();
    if (low.includes('steadfast')) return 'SteadFast';
    if (low.includes('pathao')) return 'Pathao';
    if (low.includes('redx')) return 'Redx';
    if (low.includes('carry') || low.includes('cary')) return 'CarryBee';
    if (low.includes('paperfly')) return 'Paperfly';
    return c;
  };

  for (const order of filteredOrders) {
    const label = normalizeCourierLabel(order.courierName);
    const existing = courierStatsMap.get(label) || {
      configured: couriers.some((c) => c.configured && c.name.toLowerCase() === label.toLowerCase()),
      totalShipped: 0,
      delivered: 0,
      inTransit: 0,
      failedOrCancelled: 0,
      rtoCount: 0,
      codCollected: 0,
      deliveryHours: []
    };

    const isShippedOrDelivered = order.status === 'shipped' || order.status === 'delivered';
    if (isShippedOrDelivered) existing.totalShipped += 1;
    if (order.status === 'delivered' && !order.isReturned) {
      existing.delivered += 1;
      if (order.paymentMethod === 'cod' && order.paymentStatus === 'paid') {
        existing.codCollected += Number(order.total) || 0;
      }
    }
    if (order.status === 'shipped') existing.inTransit += 1;
    if (order.deliveryFailed || order.status === 'cancelled') existing.failedOrCancelled += 1;
    if (order.isReturned) existing.rtoCount += 1;

    const hrs = computeDeliveryHoursIfValid(order);
    if (hrs !== null) {
      deliveryTimesHours.push(hrs);
      existing.deliveryHours.push(hrs);
    }

    courierStatsMap.set(label, existing);
  }

  const courierPerformance: CourierPerformanceRow[] = Array.from(courierStatsMap.entries())
    .filter(([, s]) => s.totalShipped > 0 || s.failedOrCancelled > 0 || s.rtoCount > 0 || s.configured)
    .map(([courierName, s]) => {
      const denom = s.delivered + s.inTransit + s.rtoCount;
      const avgHrs =
        s.deliveryHours.length > 0
          ? Math.round(
              (s.deliveryHours.reduce((a, b) => a + b, 0) / s.deliveryHours.length) * 10
            ) / 10
          : null;
      return {
        courierName,
        configured: s.configured,
        totalShipped: s.totalShipped,
        delivered: s.delivered,
        inTransit: s.inTransit,
        failedOrCancelled: s.failedOrCancelled,
        rtoCount: s.rtoCount,
        successRate: denom > 0 ? Math.round((s.delivered / denom) * 1000) / 10 : 0,
        codCollected: s.codCollected,
        avgDeliveryHours: avgHrs
      };
    })
    .sort((a, b) => b.totalShipped - a.totalShipped || b.delivered - a.delivered);

  const avgDeliveryHours =
    deliveryTimesHours.length > 0
      ? Math.round(
          (deliveryTimesHours.reduce((a, b) => a + b, 0) / deliveryTimesHours.length) * 10
        ) / 10
      : null;

  const deliverySuccessRate =
    eligibleForDelivery.length > 0
      ? Math.round((curDelivered / eligibleForDelivery.length) * 1000) / 10
      : 0;

  const cancellationRate =
    curOrdersCount > 0 ? Math.round((curCancelled / curOrdersCount) * 1000) / 10 : 0;

  // Customer Order Analytics (strictly deduplicated by unique customer key!)
  // Check entire order history to determine whether each customer had prior orders before bounds.start
  const priorCustomerOrders = new Map<string, number>();
  for (const order of allOrders) {
    const d = parseOrderDate(order.createdAt);
    if (!d || d >= bounds.start) continue;
    const key = normalizeCustomerKey(order);
    priorCustomerOrders.set(key, (priorCustomerOrders.get(key) || 0) + 1);
  }

  const customerMap = new Map<
    string,
    {
      name: string;
      phone: string;
      email?: string;
      city: string;
      ordersCount: number;
      totalSpent: number;
      lastOrderDate: string;
      lastOrderMs: number;
      hadPriorOrder: boolean;
    }
  >();

  for (const order of filteredOrders) {
    const key = normalizeCustomerKey(order);
    const parsedDate = parseOrderDate(order.createdAt);
    const ms = parsedDate ? parsedDate.getTime() : 0;
    const existing = customerMap.get(key);
    const spend = order.status === 'cancelled' ? 0 : Math.max(0, Number(order.total) || 0);

    if (existing) {
      existing.ordersCount += 1;
      existing.totalSpent += spend;
      if (ms >= existing.lastOrderMs) {
        existing.lastOrderMs = ms;
        existing.lastOrderDate = order.createdAt;
      }
    } else {
      customerMap.set(key, {
        name: order.customerName || 'Guest Customer',
        phone: order.phone || 'N/A',
        email: order.customerEmail,
        city: order.district || order.cityDivision || 'Dhaka',
        ordersCount: 1,
        totalSpent: spend,
        lastOrderDate: order.createdAt,
        lastOrderMs: ms,
        hadPriorOrder: (priorCustomerOrders.get(key) || 0) > 0
      });
    }
  }

  const customerRows: CustomerAnalyticsRow[] = Array.from(customerMap.entries()).map(
    ([customerKey, c]) => {
      const isReturning = c.hadPriorOrder || c.ordersCount > 1;
      return {
        customerKey,
        name: c.name,
        phone: c.phone,
        maskedPhone: maskPhoneNumber(c.phone),
        email: c.email,
        city: c.city,
        ordersCount: c.ordersCount,
        totalSpent: c.totalSpent,
        avgOrderValue: c.ordersCount > 0 ? Math.round(c.totalSpent / c.ordersCount) : 0,
        lastOrderDate: c.lastOrderDate,
        isReturning
      };
    }
  );

  const totalUniqueCustomers = customerRows.length;
  const returningCustomersCount = customerRows.filter((c) => c.isReturning).length;
  const newCustomersCount = totalUniqueCustomers - returningCustomersCount;
  const repeatPurchaseRate =
    totalUniqueCustomers > 0
      ? Math.round((returningCustomersCount / totalUniqueCustomers) * 1000) / 10
      : 0;
  const avgOrdersPerCustomer =
    totalUniqueCustomers > 0
      ? Math.round((curOrdersCount / totalUniqueCustomers) * 100) / 100
      : 0;

  const topCustomers = [...customerRows]
    .sort((a, b) => b.totalSpent - a.totalSpent || b.ordersCount - a.ordersCount)
    .slice(0, 10);

  // Cohort mix across buckets (using first seen vs returning)
  const cohortChartData = trendSeries.slice(-12).map((pt) => {
    const bucketOrders = filteredOrders.filter((o) => {
      const d = parseOrderDate(o.createdAt);
      if (!d) return false;
      if (interval === 'daily') return toLocalDateKey(d) === pt.dateKey;
      return true;
    });
    if (interval !== 'daily' && trendSeries.length > 0) {
      return {
        name: pt.label,
        newCustomers: Math.round(
          (pt.orders * (totalUniqueCustomers > 0 ? newCustomersCount / totalUniqueCustomers : 0.7))
        ),
        returningCustomers: Math.round(
          (pt.orders *
            (totalUniqueCustomers > 0 ? returningCustomersCount / totalUniqueCustomers : 0.3))
        )
      };
    }
    const seen = new Set<string>();
    let nCount = 0;
    let rCount = 0;
    bucketOrders.forEach((o) => {
      const k = normalizeCustomerKey(o);
      if (seen.has(k)) return;
      seen.add(k);
      const row = customerRows.find((c) => c.customerKey === k);
      if (row?.isReturning) rCount += 1;
      else nCount += 1;
    });
    return {
      name: pt.label,
      newCustomers: nCount,
      returningCustomers: rCount
    };
  });

  return {
    periodStart: bounds.start,
    periodEnd: bounds.end,
    previousStart: bounds.prevStart,
    previousEnd: bounds.prevEnd,
    periodLabel: bounds.label,
    previousPeriodLabel: bounds.prevLabel,
    filteredOrders,
    previousOrders,
    financials,
    previousFinancials,
    kpis,
    cancellationRate,
    deliverySuccessRate,
    repeatPurchaseRate,
    avgOrdersPerCustomer,
    totalUniqueCustomers,
    newCustomersCount,
    returningCustomersCount,
    trendSeries,
    statusBreakdown,
    supplementalStatuses,
    paymentBreakdown,
    paidVsUnpaid,
    topSellingProducts,
    highestRevenueProducts,
    lowestSellingProducts,
    categoryPerformance,
    deliveryMetrics: {
      totalShipped: filteredOrders.filter(
        (o) => o.status === 'shipped' || o.status === 'delivered'
      ).length,
      deliveredCount: curDelivered,
      outForDeliveryCount: outForDeliveryOrders.length,
      failedDeliveries: filteredOrders.filter((o) => Boolean(o.deliveryFailed)).length,
      rtoCount: returnedOrders.length,
      deliverySuccessRate,
      avgDeliveryHours,
      timestampedDeliveriesCount: deliveryTimesHours.length,
      courierPerformance
    },
    customerAnalytics: {
      totalCustomers: totalUniqueCustomers,
      newCustomers: newCustomersCount,
      returningCustomers: returningCustomersCount,
      repeatPurchaseRate,
      avgOrdersPerCustomer,
      topCustomers,
      cohortChartData
    },
    availableFilterOptions: {
      categories: Array.from(catSet).sort(),
      salesChannels: Array.from(channelSet),
      paymentMethods: Array.from(methodSet)
    }
  };
}

/**
 * Generates deterministic demonstration orders ONLY when an admin opts into
 * Demonstration Data Mode to preview multi-month / full-lifecycle charts.
 */
export function generateDemonstrationOrders(
  products: Product[],
  existingOrders: Order[],
  referenceDate: Date = new Date()
): Order[] {
  const safeProducts = products.length > 0 ? products : [];
  if (safeProducts.length === 0) return existingOrders;

  const customers = [
    { id: 'CUST-101', name: 'Tanvir Hossain', phone: '01712345678', city: 'Inside Dhaka', district: 'Dhaka' },
    { id: 'CUST-102', name: 'Nusrat Jahan', phone: '01855667788', city: 'Outside Dhaka', district: 'Chattogram' },
    { id: 'CUST-103', name: 'Niloy Rajib', phone: '01789123456', city: 'Inside Dhaka', district: 'Dhaka' },
    { id: 'CUST-104', name: 'Farhana Chowdhury', phone: '01911445522', city: 'Inside Dhaka', district: 'Dhaka' },
    { id: 'CUST-105', name: 'Sakib Al Hasan', phone: '01911987654', city: 'Inside Dhaka', district: 'Dhaka' },
    { id: 'CUST-106', name: 'Mahmudul Huq', phone: '01670112233', city: 'Outside Dhaka', district: 'Sylhet' },
    { id: 'CUST-107', name: 'Sadia Islam', phone: '01892113344', city: 'Outside Dhaka', district: 'Rajshahi' },
    { id: 'CUST-108', name: 'Tareq Mahmood', phone: '01611778899', city: 'Inside Dhaka', district: 'Dhaka' },
    { id: 'CUST-109', name: 'Jaarin Hassan', phone: '01829101355', city: 'Inside Dhaka', district: 'Dhaka' },
    { id: 'CUST-110', name: 'Rafiqul Islam', phone: '01733889900', city: 'Outside Dhaka', district: 'Khulna' },
    { id: 'CUST-111', name: 'Mehedi Hasan', phone: '01552445566', city: 'Inside Dhaka', district: 'Dhaka' },
    { id: 'CUST-112', name: 'Tasnim Akter', phone: '01766998877', city: 'Outside Dhaka', district: 'Cumilla' }
  ];

  const methods = ['cod', 'cod', 'bkash', 'nagad', 'card', 'bank', 'rocket'];
  const couriers = ['Steadfast Courier', 'Pathao Courier', 'RedX Courier', 'CarryBee'];
  const channels = ['Online Store', 'Online Store', 'Facebook Shop', 'WhatsApp Order'];
  const demoOrders: Order[] = [];

  for (let dayOffset = 0; dayOffset < 58; dayOffset++) {
    const ordersInDay = dayOffset === 0 ? 3 : (dayOffset % 4 === 0 ? 2 : 1);
    for (let j = 0; j < ordersInDay; j++) {
      const idx = dayOffset * 3 + j;
      const d = new Date(referenceDate);
      d.setDate(referenceDate.getDate() - dayOffset);
      d.setHours(9 + ((idx * 3) % 11), (idx * 17) % 60, 0, 0);

      const cust = customers[idx % customers.length];
      const p1 = safeProducts[idx % safeProducts.length];
      const qty1 = (idx % 3) + 1;
      const subtotal = p1.price * qty1;
      const discount = idx % 5 === 0 ? Math.round(subtotal * 0.1) : 0;
      const deliveryCharge = cust.city === 'Inside Dhaka' ? 60 : 120;
      const total = subtotal - discount + deliveryCharge;
      const method = methods[idx % methods.length];

      let status: OrderStatus = 'delivered';
      if (dayOffset === 0) status = j === 0 ? 'pending' : j === 1 ? 'confirmed' : 'processing';
      else if (dayOffset === 1) status = j === 0 ? 'shipped' : 'delivered';
      else if (idx % 13 === 0) status = 'cancelled';
      else if (idx % 17 === 0) status = 'shipped';

      const isReturned = idx % 19 === 0 && status === 'delivered';
      const refundAmount =
        (status === 'cancelled' && method !== 'cod') || isReturned ? total : 0;
      const paymentFailed = status === 'cancelled' && method === 'card';
      const paymentStatus: 'paid' | 'unpaid' | 'partial' =
        method !== 'cod'
          ? paymentFailed
            ? 'unpaid'
            : 'paid'
          : status === 'delivered' && !isReturned
          ? 'paid'
          : 'unpaid';

      const dispatchDate = new Date(d.getTime() + 4 * 3600000);
      const deliveryDate = new Date(dispatchDate.getTime() + (cust.city === 'Inside Dhaka' ? 22 : 46) * 3600000);

      demoOrders.push({
        id: `BX-DM${String(4100 + idx)}`,
        createdAt: `${toLocalDateKey(d)} ${String(d.getHours()).padStart(2, '0')}:${String(
          d.getMinutes()
        ).padStart(2, '0')}`,
        customerId: cust.id,
        customerName: cust.name,
        phone: cust.phone,
        customerEmail: `${cust.name.toLowerCase().replace(/[^a-z]/g, '.')}@example.com`,
        address: `${cust.district}, Bangladesh`,
        cityDivision: cust.city,
        district: cust.district,
        deliveryCharge,
        items: [
          {
            productId: p1.id,
            name: p1.name,
            image: p1.images?.[0] || '',
            price: p1.price,
            quantity: qty1,
            color: p1.colors?.[0]?.name
          }
        ],
        rawSubtotal: subtotal,
        subtotal,
        discount,
        total,
        paymentMethod: method,
        paymentStatus,
        status,
        courierName: couriers[idx % couriers.length],
        trackingNumber: `BXTRK-${7700 + idx}`,
        salesChannel: channels[idx % channels.length],
        dispatchedAt: status === 'shipped' || status === 'delivered' ? dispatchDate.toISOString() : undefined,
        deliveredAt: status === 'delivered' ? deliveryDate.toISOString() : undefined,
        outForDelivery: status === 'shipped',
        isReturned,
        returnReason: isReturned ? 'Customer requested size/model exchange' : undefined,
        refundAmount: refundAmount > 0 ? refundAmount : undefined,
        paymentFailed,
        deliveryFailed: idx % 23 === 0,
        timeline: [
          {
            status: 'pending',
            title: 'Order Placed',
            description: 'Demo record generated for period trend simulation.',
            timestamp: d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
            completed: true
          }
        ]
      });
    }
  }

  return [...existingOrders, ...demoOrders];
}

// Keep backwards-compatible exports if referenced elsewhere
export function buildDailyAnalyticsSeries(
  orders: Order[],
  days = 30,
  _includeBaseline = false,
  referenceDate = new Date()
): DailyAnalyticsPoint[] {
  const start = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate() - (days - 1),
    0,
    0,
    0,
    0
  );
  const end = endOfDay(referenceDate);
  const prevEnd = new Date(start.getTime() - 86400000);
  const prevStart = new Date(prevEnd.getTime() - (days - 1) * 86400000);
  return buildTrendBuckets(orders, [], start, end, startOfDay(prevStart), 'daily');
}

export function buildOrderStatusBreakdown(orders: Order[]): OrderStatusBreakdownItem[] {
  const palette: Record<string, { label: string; color: string }> = {
    pending: { label: 'Pending', color: '#F59E0B' },
    confirmed: { label: 'Confirmed', color: '#0EA5E9' },
    processing: { label: 'Processing', color: '#6366F1' },
    shipped: { label: 'Shipped', color: '#8B5CF6' },
    delivered: { label: 'Delivered', color: '#006B3C' },
    cancelled: { label: 'Cancelled', color: '#E31B23' }
  };
  const total = orders.length;
  return Object.entries(palette).map(([status, meta]) => {
    const matched = orders.filter((o) => o.status === status);
    return {
      status,
      label: meta.label,
      count: matched.length,
      percentage: total > 0 ? Math.round((matched.length / total) * 1000) / 10 : 0,
      revenue: matched.reduce((s, o) => s + (Number(o.total) || 0), 0),
      color: meta.color
    };
  });
}

export function buildPaymentMethodBreakdown(orders: Order[]): ChannelBreakdownItem[] {
  const total = orders.reduce((s, o) => s + (Number(o.total) || 0), 0);
  const map = new Map<string, ChannelBreakdownItem>();
  for (const order of orders) {
    const b = normalizePaymentBucket(order.paymentMethod);
    const cur = map.get(b.key) || {
      key: b.key,
      name: b.label,
      orders: 0,
      paidOrders: 0,
      unpaidOrders: 0,
      revenue: 0,
      collectedAmount: 0,
      pendingAmount: 0,
      failedAmount: 0,
      refundedAmount: 0,
      sharePercent: 0,
      color: b.color
    };
    cur.orders += 1;
    cur.revenue += Number(order.total) || 0;
    map.set(b.key, cur);
  }
  return Array.from(map.values()).map((it) => ({
    ...it,
    sharePercent: total > 0 ? Math.round((it.revenue / total) * 1000) / 10 : 0
  }));
}
