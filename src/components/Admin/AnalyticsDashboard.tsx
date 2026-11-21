import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  Area,
  BarChart,
  Bar,
  PieChart,
  Pie,
  Cell,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import {
  BarChart3,
  ShoppingBag,
  TrendingUp,
  CreditCard,
  Package,
  Calendar,
  ArrowUpRight,
  Layers,
  Download,
  FileSpreadsheet,
  Filter,
  RotateCcw,
  CheckCircle2
} from 'lucide-react';
import { INITIAL_ORDERS, PRODUCTS } from '../../data/mockData';
import { Order, OrderStatus, Product } from '../../types';
import { parseOrderDate, toLocalDateKey } from '../../utils/analyticsHelper';
import {
  DashboardExportDataset,
  exportDashboardReport
} from '../../utils/analyticsExport';

export interface AnalyticsDashboardProps {
  orders?: Order[];
  products?: Product[];
  onSelectOrder?: (orderId: string) => void;
  onOpenDetailedAnalytics?: () => void;
  showToast?: (msg: string) => void;
}

type RangeOption = 7 | 14 | 30 | 'all';
type TrendChartView = 'combined' | 'volume' | 'revenue';
type ProductMetricSource = 'orders' | 'catalog';

interface DailyPoint {
  dateKey: string;
  label: string;
  fullDate: string;
  orders: number;
  revenue: number;
  grossRevenue: number;
  unitsSold: number;
}

interface PaymentMethodStat {
  key: string;
  name: string;
  orders: number;
  revenue: number;
  paidAmount: number;
  pendingAmount: number;
  sharePercent: number;
  color: string;
}

interface TopProductStat {
  id: string;
  name: string;
  shortName: string;
  sku: string;
  category: string;
  image: string;
  unitsSold: number;
  revenue: number;
  orderCount: number;
}

const PAYMENT_STYLE_MAP: Record<string, { label: string; color: string }> = {
  cod: { label: 'Cash on Delivery (COD)', color: '#006B3C' },
  bkash: { label: 'bKash', color: '#E2136E' },
  nagad: { label: 'Nagad', color: '#F97316' },
  rocket: { label: 'Rocket', color: '#8B5CF6' },
  card: { label: 'Card / Online', color: '#0284C7' },
  bank: { label: 'Bank Transfer', color: '#0F766E' },
  online: { label: 'Online Payment', color: '#0284C7' }
};

interface TrendTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: DailyPoint;
  }>;
}

const DailyTrendTooltip: React.FC<TrendTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-slate-900 text-white rounded-xl p-3 shadow-xl border border-slate-700 text-xs min-w-[195px] space-y-1.5">
      <p className="font-bold text-slate-100 border-b border-slate-700 pb-1">{pt.fullDate}</p>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-300">Daily Orders:</span>
        <span className="font-mono font-bold tabular-nums text-rose-300">
          {pt.orders} {pt.orders === 1 ? 'order' : 'orders'}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-300">Net Revenue:</span>
        <span className="font-mono font-bold tabular-nums text-emerald-300">
          ৳{pt.revenue.toLocaleString()}
        </span>
      </div>
      <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400">
        <span>Units Sold:</span>
        <span className="font-mono tabular-nums text-slate-200">{pt.unitsSold}</span>
      </div>
    </div>
  );
};

interface PaymentTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: PaymentMethodStat;
  }>;
}

const PaymentPieTooltip: React.FC<PaymentTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="bg-slate-900 text-white rounded-lg px-3 py-2 shadow-lg border border-slate-700 text-xs space-y-1">
      <p className="font-bold">{item.name}</p>
      <p className="text-slate-300 font-mono tabular-nums">
        {item.orders} orders · {item.sharePercent}%
      </p>
      <p className="text-emerald-300 font-mono font-bold tabular-nums">
        ৳{item.revenue.toLocaleString()}
      </p>
    </div>
  );
};

interface ProductTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: TopProductStat;
  }>;
}

const ProductBarTooltip: React.FC<ProductTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const item = payload[0]?.payload;
  if (!item) return null;

  return (
    <div className="bg-slate-900 text-white rounded-lg px-3 py-2 shadow-lg border border-slate-700 text-xs space-y-1 max-w-[240px]">
      <p className="font-bold leading-snug">{item.name}</p>
      <p className="text-slate-300 font-mono tabular-nums">
        Units Sold: <strong className="text-white">{item.unitsSold}</strong>
      </p>
      <p className="text-emerald-300 font-mono font-bold tabular-nums">
        Revenue: ৳{item.revenue.toLocaleString()}
      </p>
    </div>
  );
};

export const AnalyticsDashboard: React.FC<AnalyticsDashboardProps> = ({
  orders = INITIAL_ORDERS,
  products = PRODUCTS,
  onSelectOrder,
  onOpenDetailedAnalytics,
  showToast
}) => {
  const [range, setRange] = useState<RangeOption>(30);
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [paymentFilter, setPaymentFilter] = useState<string>('all');
  const [trendView, setTrendView] = useState<TrendChartView>('combined');
  const [productSource, setProductSource] = useState<ProductMetricSource>('orders');
  const [exportDataset, setExportDataset] = useState<DashboardExportDataset>('overview');
  const [lastExportNotice, setLastExportNotice] = useState<{
    filename: string;
    format: 'CSV' | 'Excel';
    rowCount: number;
  } | null>(null);

  // Determine anchor date
  const referenceNow = useMemo(() => new Date(), []);

  const availablePaymentMethods = useMemo(() => {
    const keys = new Set<string>(['cod', 'bkash', 'nagad', 'rocket', 'card', 'bank']);
    orders.forEach((o) => {
      if (o.paymentMethod) {
        keys.add(o.paymentMethod.trim().toLowerCase());
      }
    });
    return Array.from(keys).map((key) => ({
      key,
      label: PAYMENT_STYLE_MAP[key]?.label || key.toUpperCase()
    }));
  }, [orders]);

  // Filter orders by selected window, order status, and payment method
  const filteredOrders = useMemo(() => {
    const cutoff =
      range === 'all'
        ? null
        : new Date(
            referenceNow.getFullYear(),
            referenceNow.getMonth(),
            referenceNow.getDate() - (range - 1),
            0,
            0,
            0,
            0
          );

    return orders.filter((order) => {
      if (cutoff) {
        const parsed = parseOrderDate(order.createdAt);
        if (!parsed || parsed < cutoff) return false;
      }
      if (statusFilter !== 'all' && order.status !== statusFilter) {
        return false;
      }
      if (
        paymentFilter !== 'all' &&
        (order.paymentMethod || 'cod').trim().toLowerCase() !== paymentFilter
      ) {
        return false;
      }
      return true;
    });
  }, [orders, range, statusFilter, paymentFilter, referenceNow]);

  // 1. Daily Order Volume & Revenue Trends Series
  const dailySeries = useMemo<DailyPoint[]>(() => {
    const bucketMap = new Map<string, { orders: number; revenue: number; grossRevenue: number; unitsSold: number }>();

    for (const order of filteredOrders) {
      const parsed = parseOrderDate(order.createdAt);
      if (!parsed) continue;
      const key = toLocalDateKey(parsed);
      const cur = bucketMap.get(key) || { orders: 0, revenue: 0, grossRevenue: 0, unitsSold: 0 };
      const isCancelled = order.status === 'cancelled';
      const units = order.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
      const net = isCancelled
        ? 0
        : Math.max(0, (Number(order.total) || 0) - (Number(order.refundAmount) || 0));
      const gross = isCancelled
        ? 0
        : (Number(order.subtotal) || 0) + (Number(order.deliveryCharge) || 0);

      bucketMap.set(key, {
        orders: cur.orders + 1,
        revenue: cur.revenue + net,
        grossRevenue: cur.grossRevenue + gross,
        unitsSold: cur.unitsSold + (isCancelled ? 0 : units)
      });
    }

    if (range === 'all') {
      const sortedKeys = Array.from(bucketMap.keys()).sort();
      return sortedKeys.map((key) => {
        const d = parseOrderDate(key) || new Date();
        const stats = bucketMap.get(key)!;
        return {
          dateKey: key,
          label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
          fullDate: d.toLocaleDateString('en-GB', {
            weekday: 'short',
            day: 'numeric',
            month: 'short',
            year: 'numeric'
          }),
          ...stats
        };
      });
    }

    const points: DailyPoint[] = [];
    for (let i = range - 1; i >= 0; i--) {
      const d = new Date(
        referenceNow.getFullYear(),
        referenceNow.getMonth(),
        referenceNow.getDate() - i,
        12,
        0,
        0,
        0
      );
      const key = toLocalDateKey(d);
      const stats = bucketMap.get(key) || { orders: 0, revenue: 0, grossRevenue: 0, unitsSold: 0 };
      points.push({
        dateKey: key,
        label: d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
        fullDate: d.toLocaleDateString('en-GB', {
          weekday: 'short',
          day: 'numeric',
          month: 'short',
          year: 'numeric'
        }),
        ...stats
      });
    }
    return points;
  }, [filteredOrders, range, referenceNow]);

  // KPI Metrics computed strictly from filteredOrders
  const kpis = useMemo(() => {
    const activeOrders = filteredOrders.filter((o) => o.status !== 'cancelled');
    const totalOrders = filteredOrders.length;
    const netRevenue = activeOrders.reduce(
      (sum, o) => sum + Math.max(0, (Number(o.total) || 0) - (Number(o.refundAmount) || 0)),
      0
    );
    const grossValue = activeOrders.reduce(
      (sum, o) => sum + (Number(o.subtotal) || 0) + (Number(o.deliveryCharge) || 0),
      0
    );
    const totalDiscounts = activeOrders.reduce(
      (sum, o) => sum + (Number(o.discount) || 0) + (Number(o.bulkDiscount) || 0),
      0
    );
    const unitsSold = activeOrders.reduce(
      (sum, o) => sum + o.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0),
      0
    );
    const avgOrderValue =
      activeOrders.length > 0 ? Math.round(netRevenue / activeOrders.length) : 0;
    const deliveredCount = filteredOrders.filter((o) => o.status === 'delivered').length;
    const collectedAmount = filteredOrders
      .filter((o) => o.paymentStatus === 'paid' && o.status !== 'cancelled')
      .reduce((sum, o) => sum + (Number(o.total) || 0), 0);

    return {
      totalOrders,
      activeOrdersCount: activeOrders.length,
      netRevenue,
      grossValue,
      totalDiscounts,
      unitsSold,
      avgOrderValue,
      deliveredCount,
      collectedAmount
    };
  }, [filteredOrders]);

  // 2. Top-Selling Products (either from filtered orders or catalog soldCount totals)
  const topProducts = useMemo<TopProductStat[]>(() => {
    const productById = new Map<string, Product>();
    const productByName = new Map<string, Product>();
    products.forEach((p) => {
      productById.set(p.id, p);
      productByName.set(p.name.trim().toLowerCase(), p);
    });

    if (productSource === 'catalog') {
      return [...products]
        .map((p) => ({
          id: p.id,
          name: p.name,
          shortName: p.name.length > 22 ? `${p.name.slice(0, 22)}...` : p.name,
          sku: p.sku,
          category: p.category.split(' in ')[0].trim(),
          image: p.images?.[0] || '',
          unitsSold: p.soldCount || 0,
          revenue: (p.soldCount || 0) * p.price,
          orderCount: p.soldCount || 0
        }))
        .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
        .slice(0, 6);
    }

    const agg = new Map<string, TopProductStat>();
    const eligible = filteredOrders.filter((o) => o.status !== 'cancelled');

    for (const order of eligible) {
      const seenInOrder = new Set<string>();
      for (const item of order.items) {
        const matched =
          productById.get(item.productId) ||
          productByName.get(item.name.trim().toLowerCase());
        const key = matched?.id || item.productId || item.name;
        const qty = Math.max(0, Number(item.quantity) || 0);
        const rev = Math.max(0, (Number(item.price) || 0) * qty);

        const existing = agg.get(key) || {
          id: key,
          name: item.name,
          shortName: item.name.length > 22 ? `${item.name.slice(0, 22)}...` : item.name,
          sku: matched?.sku || 'SKU-N/A',
          category: matched ? matched.category.split(' in ')[0].trim() : 'General',
          image: item.image || matched?.images?.[0] || '',
          unitsSold: 0,
          revenue: 0,
          orderCount: 0
        };

        existing.unitsSold += qty;
        existing.revenue += rev;
        if (!seenInOrder.has(key)) {
          existing.orderCount += 1;
          seenInOrder.add(key);
        }
        agg.set(key, existing);
      }
    }

    return Array.from(agg.values())
      .sort((a, b) => b.unitsSold - a.unitsSold || b.revenue - a.revenue)
      .slice(0, 6);
  }, [filteredOrders, products, productSource]);

  // 3. Payment Method Distribution
  const paymentDistribution = useMemo<PaymentMethodStat[]>(() => {
    const totalVolume = filteredOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
    const map = new Map<string, PaymentMethodStat>();

    for (const order of filteredOrders) {
      const raw = (order.paymentMethod || 'cod').trim().toLowerCase();
      const meta = PAYMENT_STYLE_MAP[raw] || {
        label: raw.toUpperCase(),
        color: '#64748B'
      };
      const cur = map.get(raw) || {
        key: raw,
        name: meta.label,
        orders: 0,
        revenue: 0,
        paidAmount: 0,
        pendingAmount: 0,
        sharePercent: 0,
        color: meta.color
      };

      const amt = Number(order.total) || 0;
      cur.orders += 1;
      cur.revenue += amt;
      if (order.paymentStatus === 'paid') {
        cur.paidAmount += amt;
      } else if (order.status !== 'cancelled') {
        cur.pendingAmount += amt;
      }
      map.set(raw, cur);
    }

    return Array.from(map.values())
      .map((item) => ({
        ...item,
        sharePercent:
          totalVolume > 0 ? Math.round((item.revenue / totalVolume) * 1000) / 10 : 0
      }))
      .sort((a, b) => b.revenue - a.revenue);
  }, [filteredOrders]);

  const formatCompactCurrency = (v: number) => {
    if (v >= 100000) return `৳${(v / 1000).toFixed(0)}k`;
    if (v >= 1000) return `৳${(v / 1000).toFixed(1)}k`;
    return `৳${v}`;
  };

  const hasCustomFilters = range !== 30 || statusFilter !== 'all' || paymentFilter !== 'all';

  const handleResetFilters = () => {
    setRange(30);
    setStatusFilter('all');
    setPaymentFilter('all');
  };

  const handleDownloadReport = (format: 'csv' | 'xlsx') => {
    const rangeLabel = range === 'all' ? 'All Time' : `Last ${range} Days`;
    const rangeSlug = range === 'all' ? 'all-time' : `${range}d`;

    const result = exportDashboardReport(exportDataset, format, {
      filterMeta: {
        rangeSlug,
        rangeLabel,
        statusFilter,
        paymentFilter,
        productSource
      },
      kpis,
      dailySeries,
      topProducts,
      paymentDistribution,
      filteredOrders
    });

    const formatLabel = format === 'csv' ? 'CSV' : 'Excel';
    setLastExportNotice({
      filename: result.filename,
      format: formatLabel,
      rowCount: result.rowCount
    });
    if (showToast) {
      showToast(`${formatLabel} report downloaded: ${result.filename}`);
    }
  };

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto pb-6">
      {/* Top Header, Filters & Report Export Bar */}
      <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#006B3C] text-white flex items-center justify-center shrink-0">
              <BarChart3 className="w-4 h-4" />
            </div>
            <div>
              <h1 className="text-lg font-bold text-slate-900 leading-tight">
                Analytics Dashboard
              </h1>
              <p className="text-xs text-slate-500">
                Daily order volume, revenue trends, top-selling products, and payment method distribution.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg border border-neutral-200 text-xs">
              <Calendar className="w-3.5 h-3.5 text-slate-500 ml-2 mr-1.5" />
              {(
                [
                  { id: 7, label: '7D' },
                  { id: 14, label: '14D' },
                  { id: 30, label: '30D' },
                  { id: 'all', label: 'All Time' }
                ] as Array<{ id: RangeOption; label: string }>
              ).map((opt) => (
                <button
                  key={String(opt.id)}
                  type="button"
                  onClick={() => setRange(opt.id)}
                  className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                    range === opt.id
                      ? 'bg-white text-[#006B3C] shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>

            {onOpenDetailedAnalytics && (
              <button
                type="button"
                onClick={onOpenDetailedAnalytics}
                className="px-3.5 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
              >
                <span>Full Order Analytics</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Filter & Export Controls Toolbar */}
        <div className="pt-3 border-t border-neutral-100 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          {/* Active Dashboard Filters */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="inline-flex items-center gap-1 font-semibold text-slate-500 mr-1">
              <Filter className="w-3.5 h-3.5" />
              Filters:
            </span>

            <select
              aria-label="Filter by order status"
              value={statusFilter}
              onChange={(e) => setStatusFilter(e.target.value as 'all' | OrderStatus)}
              className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#006B3C]/20 focus:border-[#006B3C]"
            >
              <option value="all">All Order Statuses</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="processing">Processing</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>

            <select
              aria-label="Filter by payment method"
              value={paymentFilter}
              onChange={(e) => setPaymentFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-neutral-50 text-slate-800 font-medium focus:outline-none focus:ring-2 focus:ring-[#006B3C]/20 focus:border-[#006B3C]"
            >
              <option value="all">All Payment Methods</option>
              {availablePaymentMethods.map((pm) => (
                <option key={pm.key} value={pm.key}>
                  {pm.label}
                </option>
              ))}
            </select>

            {hasCustomFilters && (
              <button
                type="button"
                onClick={handleResetFilters}
                className="px-2.5 py-1.5 rounded-lg text-xs font-semibold text-slate-600 hover:text-slate-900 hover:bg-neutral-100 inline-flex items-center gap-1 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3 h-3" />
                Reset
              </button>
            )}

            <span className="text-[11px] font-mono text-slate-500 ml-1">
              ({filteredOrders.length} {filteredOrders.length === 1 ? 'order' : 'orders'} matched)
            </span>
          </div>

          {/* CSV / Excel Report Download Controls */}
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Select report dataset to download"
              value={exportDataset}
              onChange={(e) => setExportDataset(e.target.value as DashboardExportDataset)}
              className="px-2.5 py-1.5 rounded-lg border border-neutral-200 bg-white text-slate-800 font-semibold focus:outline-none focus:ring-2 focus:ring-[#006B3C]/20 focus:border-[#006B3C]"
            >
              <option value="overview">Full Dashboard Report (All Sections)</option>
              <option value="daily_trends">Daily Order Volume &amp; Revenue</option>
              <option value="top_products">Top-Selling Products</option>
              <option value="payment_methods">Payment Method Distribution</option>
              <option value="filtered_orders">Filtered Orders List</option>
            </select>

            <button
              type="button"
              onClick={() => handleDownloadReport('csv')}
              className="px-3 py-1.5 rounded-lg border border-neutral-200 bg-white hover:bg-neutral-50 text-slate-800 font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5 text-slate-600" />
              <span>Export CSV</span>
            </button>

            <button
              type="button"
              onClick={() => handleDownloadReport('xlsx')}
              className="px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>Export Excel (.xlsx)</span>
            </button>
          </div>
        </div>

        {lastExportNotice && (
          <div className="flex items-center justify-between gap-2 bg-emerald-50 border border-emerald-200 text-emerald-900 rounded-lg px-3 py-2 text-xs">
            <div className="flex items-center gap-2 min-w-0">
              <CheckCircle2 className="w-4 h-4 text-[#006B3C] shrink-0" />
              <span className="truncate">
                Downloaded <strong>{lastExportNotice.format}</strong> report:{' '}
                <span className="font-mono">{lastExportNotice.filename}</span> ({lastExportNotice.rowCount}{' '}
                {lastExportNotice.rowCount === 1 ? 'record' : 'records'} exported with active filters)
              </span>
            </div>
            <button
              type="button"
              onClick={() => setLastExportNotice(null)}
              className="text-[11px] font-semibold text-emerald-700 hover:text-emerald-900 shrink-0 cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
      </div>

      {/* 4 Core KPI Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-xl border border-neutral-200 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Total Orders</span>
            <ShoppingBag className="w-4 h-4 text-[#E31B23]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            {kpis.totalOrders.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500">
            {kpis.activeOrdersCount} active · {kpis.deliveredCount} delivered
          </p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Net Sales Revenue</span>
            <TrendingUp className="w-4 h-4 text-[#006B3C]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#006B3C]">
            ৳{kpis.netRevenue.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500 font-mono tabular-nums">
            Gross ৳{kpis.grossValue.toLocaleString()} · Disc ৳{kpis.totalDiscounts.toLocaleString()}
          </p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Average Order Value</span>
            <Layers className="w-4 h-4 text-sky-600" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            ৳{kpis.avgOrderValue.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500">
            {kpis.unitsSold} total units sold
          </p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 space-y-1.5">
          <div className="flex items-center justify-between text-xs text-slate-500 font-semibold">
            <span>Collected Payments</span>
            <CreditCard className="w-4 h-4 text-[#006B3C]" />
          </div>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
            ৳{kpis.collectedAmount.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500">
            Verified paid order settlements
          </p>
        </div>
      </div>

      {/* Primary Chart: Daily Order Volume & Revenue Trends (Recharts) */}
      <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold text-slate-900">
              Daily Order Volume &amp; Revenue Trends
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Built from store order timestamps showing order counts and net revenue in BDT (৳).
            </p>
          </div>

          <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg border border-neutral-200 text-xs self-start sm:self-auto">
            {(
              [
                { id: 'combined', label: 'Combined View' },
                { id: 'volume', label: 'Daily Order Volume' },
                { id: 'revenue', label: 'Revenue Trend' }
              ] as Array<{ id: TrendChartView; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setTrendView(tab.id)}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                  trendView === tab.id
                    ? 'bg-white text-slate-900 shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
          {(trendView === 'combined' || trendView === 'revenue') && (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-3 h-1 rounded-full bg-[#006B3C]" />
              Net Revenue (৳)
            </span>
          )}
          {(trendView === 'combined' || trendView === 'volume') && (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="w-2.5 h-2.5 rounded-xs bg-[#E31B23]/20 border border-[#E31B23]" />
              Daily Order Volume
            </span>
          )}
        </div>

        <div className="w-full h-[300px]">
          {dailySeries.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-neutral-200 rounded-lg">
              No orders recorded in this timeframe.
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              {trendView === 'combined' ? (
                <ComposedChart data={dailySeries} margin={{ top: 8, right: 10, left: 0, bottom: 2 }}>
                  <defs>
                    <linearGradient id="adRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#006B3C" stopOpacity={0.25} />
                      <stop offset="95%" stopColor="#006B3C" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    yAxisId="rev"
                    orientation="left"
                    tickFormatter={formatCompactCurrency}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <YAxis
                    yAxisId="ord"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#E31B23' }}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <Tooltip content={<DailyTrendTooltip />} />
                  <Bar
                    yAxisId="ord"
                    dataKey="orders"
                    fill="#E31B23"
                    fillOpacity={0.22}
                    stroke="#E31B23"
                    strokeWidth={1}
                    radius={[4, 4, 0, 0]}
                    barSize={range === 7 ? 24 : 14}
                  />
                  <Area
                    yAxisId="rev"
                    type="monotone"
                    dataKey="revenue"
                    stroke="#006B3C"
                    strokeWidth={2.5}
                    fill="url(#adRevGrad)"
                    activeDot={{ r: 5, fill: '#006B3C', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </ComposedChart>
              ) : trendView === 'volume' ? (
                <BarChart data={dailySeries} margin={{ top: 8, right: 10, left: 0, bottom: 2 }}>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={32}
                  />
                  <Tooltip content={<DailyTrendTooltip />} />
                  <Bar
                    dataKey="orders"
                    fill="#E31B23"
                    radius={[4, 4, 0, 0]}
                    barSize={range === 7 ? 26 : 16}
                  />
                </BarChart>
              ) : (
                <AreaChart data={dailySeries} margin={{ top: 8, right: 10, left: 0, bottom: 2 }}>
                  <defs>
                    <linearGradient id="adRevOnlyGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#006B3C" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#006B3C" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                    minTickGap={16}
                  />
                  <YAxis
                    tickFormatter={formatCompactCurrency}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                    width={54}
                  />
                  <Tooltip content={<DailyTrendTooltip />} />
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#006B3C"
                    strokeWidth={2.5}
                    fill="url(#adRevOnlyGrad)"
                    activeDot={{ r: 5, fill: '#006B3C', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </AreaChart>
              )}
            </ResponsiveContainer>
          )}
        </div>
      </div>

      {/* Bottom Grid: Top-Selling Products & Payment Method Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Top-Selling Products (7 cols) */}
        <div className="lg:col-span-7 bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-slate-900">Top-Selling Products</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Ranked by units sold and net revenue contribution.
              </p>
            </div>
            <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg border border-neutral-200 text-xs self-start sm:self-auto">
              <button
                type="button"
                onClick={() => setProductSource('orders')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                  productSource === 'orders'
                    ? 'bg-white text-[#006B3C] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                From Orders
              </button>
              <button
                type="button"
                onClick={() => setProductSource('catalog')}
                className={`px-2.5 py-1 rounded-md font-semibold cursor-pointer ${
                  productSource === 'catalog'
                    ? 'bg-white text-[#006B3C] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Catalog Totals
              </button>
            </div>
          </div>

          {topProducts.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-neutral-200 rounded-lg">
              No product sales found in this period.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Recharts Horizontal Bar Chart of Top Products */}
              <div className="h-[190px]">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart
                    data={topProducts}
                    layout="vertical"
                    margin={{ top: 0, right: 16, left: 6, bottom: 0 }}
                  >
                    <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                    <XAxis
                      type="number"
                      allowDecimals={false}
                      tick={{ fontSize: 10.5, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      type="category"
                      dataKey="shortName"
                      width={130}
                      tick={{ fontSize: 10.5, fill: '#334155' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <Tooltip content={<ProductBarTooltip />} />
                    <Bar dataKey="unitsSold" fill="#006B3C" radius={[0, 4, 4, 0]} barSize={18} />
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {/* Ranked Product List */}
              <div className="divide-y divide-neutral-100 text-xs">
                {topProducts.map((p, idx) => (
                  <div key={p.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="font-mono font-bold text-slate-400 w-5 shrink-0">
                        {String(idx + 1).padStart(2, '0')}
                      </span>
                      {p.image ? (
                        <img
                          src={p.image}
                          alt={p.name}
                          referrerPolicy="no-referrer"
                          className="w-8 h-8 rounded-md object-cover border border-neutral-200 shrink-0 bg-neutral-100"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-md border border-neutral-200 bg-neutral-100 flex items-center justify-center shrink-0 text-slate-400">
                          <Package className="w-4 h-4" />
                        </div>
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{p.name}</p>
                        <p className="text-[11px] text-slate-500 font-mono">
                          {p.sku} · {p.category}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0">
                      <p className="font-mono font-bold tabular-nums text-[#006B3C]">
                        ৳{p.revenue.toLocaleString()}
                      </p>
                      <p className="text-[11px] font-mono tabular-nums text-slate-500">
                        {p.unitsSold} units sold
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Payment Method Distribution (5 cols) */}
        <div className="lg:col-span-5 bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Payment Method Distribution</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Order volume and revenue split by checkout payment gateway.
            </p>
          </div>

          {paymentDistribution.length === 0 ? (
            <div className="py-12 text-center text-xs text-slate-400 border border-dashed border-neutral-200 rounded-lg">
              No payment records in this timeframe.
            </div>
          ) : (
            <div className="space-y-4">
              {/* Recharts Donut Chart */}
              <div className="h-[210px] relative flex items-center justify-center">
                <ResponsiveContainer width="100%" height="100%">
                  <PieChart>
                    <Pie
                      data={paymentDistribution}
                      dataKey="revenue"
                      nameKey="name"
                      cx="50%"
                      cy="50%"
                      innerRadius={54}
                      outerRadius={82}
                      paddingAngle={2}
                    >
                      {paymentDistribution.map((entry) => (
                        <Cell key={entry.key} fill={entry.color} />
                      ))}
                    </Pie>
                    <Tooltip content={<PaymentPieTooltip />} />
                  </PieChart>
                </ResponsiveContainer>
                <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
                  <span className="text-[10px] font-semibold text-slate-500">Total Volume</span>
                  <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
                    ৳{paymentDistribution.reduce((s, p) => s + p.revenue, 0).toLocaleString()}
                  </span>
                </div>
              </div>

              {/* Channel Breakdown Bars */}
              <div className="space-y-3">
                {paymentDistribution.map((ch) => (
                  <div key={ch.key} className="space-y-1">
                    <div className="flex items-center justify-between text-xs font-semibold text-slate-800">
                      <span className="flex items-center gap-2 truncate pr-2">
                        <span
                          className="w-2.5 h-2.5 rounded-sm shrink-0"
                          style={{ backgroundColor: ch.color }}
                        />
                        {ch.name}
                      </span>
                      <span className="font-mono tabular-nums shrink-0">{ch.sharePercent}%</span>
                    </div>
                    <div className="w-full h-2 bg-neutral-100 rounded-full overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${Math.max(4, ch.sharePercent)}%`,
                          backgroundColor: ch.color
                        }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] font-mono tabular-nums text-slate-500">
                      <span>{ch.orders} orders</span>
                      <span>
                        ৳{ch.revenue.toLocaleString()} (Paid: ৳{ch.paidAmount.toLocaleString()})
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Compact Recent Orders Quick Access */}
      {onSelectOrder && filteredOrders.length > 0 && (
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-slate-900">Recent Orders Snapshot</h2>
            <span className="text-xs font-mono text-slate-500">
              Latest {Math.min(5, filteredOrders.length)} of {filteredOrders.length} orders
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead>
                <tr className="border-b border-neutral-200 text-slate-500 font-semibold">
                  <th className="py-2 pr-3">Order ID</th>
                  <th className="py-2 px-2">Customer</th>
                  <th className="py-2 px-2">Date</th>
                  <th className="py-2 px-2">Payment</th>
                  <th className="py-2 px-2">Status</th>
                  <th className="py-2 pl-2 text-right">Amount</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredOrders.slice(0, 5).map((ord) => (
                  <tr
                    key={ord.id}
                    onClick={() => onSelectOrder(ord.id)}
                    className="hover:bg-neutral-50 cursor-pointer"
                  >
                    <td className="py-2.5 pr-3 font-mono font-bold text-[#006B3C]">#{ord.id}</td>
                    <td className="py-2.5 px-2 font-semibold text-slate-900">{ord.customerName}</td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-500">{ord.createdAt}</td>
                    <td className="py-2.5 px-2 uppercase font-mono text-[11px] text-slate-600">
                      {ord.paymentMethod} · {ord.paymentStatus}
                    </td>
                    <td className="py-2.5 px-2 capitalize font-semibold text-slate-700">{ord.status}</td>
                    <td className="py-2.5 pl-2 text-right font-mono font-bold tabular-nums text-slate-900">
                      ৳{ord.total.toLocaleString()}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
};
