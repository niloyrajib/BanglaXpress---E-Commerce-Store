import React, { useMemo, useState } from 'react';
import {
  BarChart2,
  Calendar,
  Download,
  TrendingUp,
  TrendingDown,
  Minus,
  RotateCcw,
  Info,
  Layers,
  AlertCircle,
  GitCompare,
  Database
} from 'lucide-react';
import {
  ResponsiveContainer,
  ComposedChart,
  AreaChart,
  BarChart,
  Area,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import { Order, OrderStatus, Product } from '../../../types';
import {
  AnalyticsFilterState,
  DateRangePreset,
  DailyAnalyticsPoint,
  TrendInterval,
  computeOrderAnalyticsDashboard,
  generateDemonstrationOrders,
  toLocalDateKey
} from '../../../utils/analyticsHelper';
import { exportAnalyticsReport } from '../../../utils/analyticsExport';
import {
  CustomerAnalyticsSection,
  DeliveryFulfilmentSection,
  OrderStatusAnalyticsSection,
  PaymentAnalyticsSection,
  ProductCategoryAnalyticsSection,
  RecentOrdersAnalyticsTable,
  ReportsAndFormulasSection
} from './AnalyticsSubSections';

interface ShopifyAnalyticsViewProps {
  orders: Order[];
  products: Product[];
  onSelectOrder?: (orderId: string) => void;
  showToast?: (msg: string) => void;
}

type TrendChartMode = 'combined' | 'revenue' | 'orders';
type AnalyticsFocusSection =
  | 'all'
  | 'status_payments'
  | 'products_categories'
  | 'delivery_customers'
  | 'recent_orders'
  | 'reports';

const DATE_PRESETS: Array<{ id: DateRangePreset; label: string }> = [
  { id: 'today', label: 'Today' },
  { id: 'yesterday', label: 'Yesterday' },
  { id: 'last_7_days', label: 'Last 7 Days' },
  { id: 'last_30_days', label: 'Last 30 Days' },
  { id: 'this_month', label: 'This Month' },
  { id: 'last_month', label: 'Last Month' },
  { id: 'this_year', label: 'This Year' },
  { id: 'custom', label: 'Custom Range' }
];

interface TrendTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: DailyAnalyticsPoint;
  }>;
  comparePrevious: boolean;
}

const TrendChartTooltip: React.FC<TrendTooltipProps> = ({
  active,
  payload,
  comparePrevious
}) => {
  if (!active || !payload || payload.length === 0) return null;
  const pt = payload[0]?.payload;
  if (!pt) return null;

  return (
    <div className="bg-slate-900 text-white rounded-xl p-3 shadow-xl border border-slate-700 text-xs min-w-[220px] space-y-1.5">
      <div className="flex items-center justify-between gap-2 border-b border-slate-700 pb-1.5">
        <span className="font-bold text-slate-100">{pt.fullDate}</span>
        {pt.isToday && (
          <span className="text-[10px] font-bold text-emerald-300">Today</span>
        )}
      </div>

      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-300">Net Sales Revenue:</span>
        <span className="font-mono tabular-nums font-bold text-emerald-300">
          ৳{pt.revenue.toLocaleString()}
        </span>
      </div>

      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-300">Gross Order Value:</span>
        <span className="font-mono tabular-nums text-slate-200">
          ৳{pt.grossRevenue.toLocaleString()}
        </span>
      </div>

      <div className="flex items-center justify-between gap-4">
        <span className="text-slate-300">Order Volume:</span>
        <span className="font-mono tabular-nums font-bold text-sky-300">
          {pt.orders} {pt.orders === 1 ? 'order' : 'orders'}
        </span>
      </div>

      <div className="flex items-center justify-between gap-4 text-[11px] text-slate-400 pt-1 border-t border-slate-800">
        <span>AOV / Units:</span>
        <span className="font-mono tabular-nums text-slate-200">
          ৳{pt.avgOrderValue.toLocaleString()} · {pt.itemsSold} units
        </span>
      </div>

      {comparePrevious && (
        <div className="pt-1 border-t border-slate-800 text-[11px] text-slate-400 flex items-center justify-between gap-3">
          <span>Prior Period:</span>
          <span className="font-mono tabular-nums text-slate-300">
            {pt.prevOrders} orders · ৳{pt.prevRevenue.toLocaleString()}
          </span>
        </div>
      )}
    </div>
  );
};

export const ShopifyAnalyticsView: React.FC<ShopifyAnalyticsViewProps> = ({
  orders,
  products,
  onSelectOrder,
  showToast
}) => {
  const todayStr = toLocalDateKey(new Date());
  const thirtyDaysAgoStr = toLocalDateKey(new Date(Date.now() - 29 * 86400000));

  const [filters, setFilters] = useState<AnalyticsFilterState>({
    datePreset: 'last_30_days',
    customStart: thirtyDaysAgoStr,
    customEnd: todayStr,
    orderStatus: 'all',
    paymentMethod: 'all',
    paymentStatus: 'all',
    category: 'all',
    salesChannel: 'all',
    comparePrevious: true
  });

  const [interval, setInterval] = useState<TrendInterval>('daily');
  const [chartMode, setChartMode] = useState<TrendChartMode>('combined');
  const [focusSection, setFocusSection] = useState<AnalyticsFocusSection>('all');
  const [useDemoSimulation, setUseDemoSimulation] = useState<boolean>(false);

  const effectiveOrders = useMemo(() => {
    if (!useDemoSimulation) return orders;
    return generateDemonstrationOrders(products, orders, new Date());
  }, [orders, products, useDemoSimulation]);

  const summary = useMemo(
    () => computeOrderAnalyticsDashboard(effectiveOrders, products, filters, interval),
    [effectiveOrders, products, filters, interval]
  );

  const hasActiveDimensionFilters =
    filters.orderStatus !== 'all' ||
    filters.paymentMethod !== 'all' ||
    filters.paymentStatus !== 'all' ||
    filters.category !== 'all' ||
    filters.salesChannel !== 'all';

  const resetAllFilters = () => {
    setFilters({
      datePreset: 'last_30_days',
      customStart: thirtyDaysAgoStr,
      customEnd: todayStr,
      orderStatus: 'all',
      paymentMethod: 'all',
      paymentStatus: 'all',
      category: 'all',
      salesChannel: 'all',
      comparePrevious: true
    });
    setInterval('daily');
  };

  const handleQuickExport = (format: 'xlsx' | 'csv') => {
    const res = exportAnalyticsReport('daily_sales', format, summary);
    if (showToast) {
      showToast(`Exported ${res.filename}`);
    }
  };

  const formatCompactCurrency = (value: number) => {
    if (value >= 100000) return `৳${(value / 1000).toFixed(0)}k`;
    if (value >= 1000) return `৳${(value / 1000).toFixed(1)}k`;
    return `৳${value}`;
  };

  return (
    <div className="space-y-5 max-w-[1400px] mx-auto pb-8">
      {/* 1. DASHBOARD HEADER & GLOBAL CONTROLS */}
      <header className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-8 h-8 rounded-lg bg-[#006B3C] text-white flex items-center justify-center shrink-0">
                <BarChart2 className="w-4 h-4" />
              </div>
              <h1 className="text-xl font-bold tracking-tight text-slate-900">Order Analytics</h1>
              <span className="text-xs text-slate-400 font-medium">
                BanglaXpress · {summary.periodLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-1">
              Monitor your orders, sales performance and business growth.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Compare Period Toggle */}
            <button
              type="button"
              onClick={() =>
                setFilters((f) => ({ ...f, comparePrevious: !f.comparePrevious }))
              }
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                filters.comparePrevious
                  ? 'bg-emerald-50 border-[#006B3C]/40 text-[#006B3C]'
                  : 'bg-white border-neutral-300 text-slate-600 hover:bg-neutral-50'
              }`}
            >
              <GitCompare className="w-3.5 h-3.5" />
              <span>
                Compare: {filters.comparePrevious ? summary.previousPeriodLabel : 'Off'}
              </span>
            </button>

            {/* Demo Simulation Toggle (Transparent, opt-in only) */}
            <button
              type="button"
              onClick={() => setUseDemoSimulation((v) => !v)}
              className={`px-3 py-1.5 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap ${
                useDemoSimulation
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-neutral-300 text-slate-700 hover:bg-neutral-50'
              }`}
              title="Toggle 60-day simulated historical records alongside actual store orders"
            >
              <Database className="w-3.5 h-3.5" />
              <span>{useDemoSimulation ? 'Demo Data: On' : 'Actual Store Data'}</span>
            </button>

            <button
              type="button"
              onClick={() => handleQuickExport('xlsx')}
              className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Export Excel</span>
            </button>
          </div>
        </div>

        {/* Date Range Presets */}
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-neutral-100">
          <span className="text-xs font-semibold text-slate-500 inline-flex items-center gap-1 mr-1">
            <Calendar className="w-3.5 h-3.5" />
            Date Range:
          </span>
          {DATE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => setFilters((f) => ({ ...f, datePreset: preset.id }))}
              className={`px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                filters.datePreset === preset.id
                  ? 'bg-[#006B3C] text-white'
                  : 'bg-neutral-100 text-slate-700 hover:bg-neutral-200'
              }`}
            >
              {preset.label}
            </button>
          ))}

          {filters.datePreset === 'custom' && (
            <div className="flex items-center gap-2 ml-auto flex-wrap">
              <input
                type="date"
                value={filters.customStart}
                onChange={(e) => setFilters((f) => ({ ...f, customStart: e.target.value }))}
                className="px-2.5 py-1 border border-neutral-300 rounded-lg text-xs font-mono outline-none focus:border-[#006B3C]"
              />
              <span className="text-xs text-slate-400">to</span>
              <input
                type="date"
                value={filters.customEnd}
                onChange={(e) => setFilters((f) => ({ ...f, customEnd: e.target.value }))}
                className="px-2.5 py-1 border border-neutral-300 rounded-lg text-xs font-mono outline-none focus:border-[#006B3C]"
              />
            </div>
          )}
        </div>

        {/* Multi-Dimensional Filter Dropdowns */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 text-xs">
          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Order Status
            </label>
            <select
              value={filters.orderStatus}
              onChange={(e) =>
                setFilters((f) => ({ ...f, orderStatus: e.target.value as 'all' | OrderStatus }))
              }
              className="w-full px-2.5 py-1.5 border border-neutral-300 rounded-lg bg-white text-slate-800 outline-none focus:border-[#006B3C]"
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="confirmed">Confirmed</option>
              <option value="processing">Processing</option>
              <option value="shipped">Shipped</option>
              <option value="delivered">Delivered</option>
              <option value="cancelled">Cancelled</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Payment Method
            </label>
            <select
              value={filters.paymentMethod}
              onChange={(e) => setFilters((f) => ({ ...f, paymentMethod: e.target.value }))}
              className="w-full px-2.5 py-1.5 border border-neutral-300 rounded-lg bg-white text-slate-800 outline-none focus:border-[#006B3C]"
            >
              <option value="all">All Methods</option>
              <option value="cod">Cash on Delivery (COD)</option>
              <option value="mfs">Mobile Financial (bKash/Nagad/Rocket)</option>
              <option value="online">Online Payment</option>
              <option value="bank">Bank Payment</option>
              {summary.availableFilterOptions.paymentMethods
                .filter((m) => !['cod', 'bkash', 'nagad', 'rocket'].includes(m))
                .map((m) => (
                  <option key={m} value={m}>
                    {m.toUpperCase()}
                  </option>
                ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Payment Status
            </label>
            <select
              value={filters.paymentStatus}
              onChange={(e) =>
                setFilters((f) => ({
                  ...f,
                  paymentStatus: e.target.value as 'all' | 'paid' | 'unpaid' | 'partial'
                }))
              }
              className="w-full px-2.5 py-1.5 border border-neutral-300 rounded-lg bg-white text-slate-800 outline-none focus:border-[#006B3C]"
            >
              <option value="all">All Settlements</option>
              <option value="paid">Paid</option>
              <option value="unpaid">Unpaid / COD Pending</option>
              <option value="partial">Partial</option>
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Product Category
            </label>
            <select
              value={filters.category}
              onChange={(e) => setFilters((f) => ({ ...f, category: e.target.value }))}
              className="w-full px-2.5 py-1.5 border border-neutral-300 rounded-lg bg-white text-slate-800 outline-none focus:border-[#006B3C]"
            >
              <option value="all">All Categories</option>
              {summary.availableFilterOptions.categories.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-semibold text-slate-500 mb-1">
              Sales Channel
            </label>
            <select
              value={filters.salesChannel}
              onChange={(e) => setFilters((f) => ({ ...f, salesChannel: e.target.value }))}
              className="w-full px-2.5 py-1.5 border border-neutral-300 rounded-lg bg-white text-slate-800 outline-none focus:border-[#006B3C]"
            >
              <option value="all">All Channels</option>
              {summary.availableFilterOptions.salesChannels.map((ch) => (
                <option key={ch} value={ch}>
                  {ch}
                </option>
              ))}
            </select>
          </div>

          <div className="flex items-end">
            <button
              type="button"
              onClick={resetAllFilters}
              className="w-full py-1.5 px-3 rounded-lg border border-neutral-300 bg-neutral-50 hover:bg-neutral-100 text-slate-700 font-semibold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Filters</span>
            </button>
          </div>
        </div>
      </header>

      {/* Transparent Demonstration Data Notice */}
      {useDemoSimulation && (
        <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs text-amber-900">
          <div className="flex items-start sm:items-center gap-2">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              <strong>Demonstration Data Mode Active:</strong> Multi-month simulated historical orders are combined with live store records to demonstrate full analytics behavior.
            </span>
          </div>
          <button
            type="button"
            onClick={() => setUseDemoSimulation(false)}
            className="px-3 py-1 rounded-md bg-white border border-amber-300 text-amber-900 font-semibold hover:bg-amber-100 cursor-pointer shrink-0 self-start sm:self-auto"
          >
            Switch to Actual Orders
          </button>
        </div>
      )}

      {/* Section Focus Bar */}
      <nav className="flex items-center gap-1.5 overflow-x-auto pb-1 text-xs">
        {(
          [
            { id: 'all', label: 'Complete Dashboard' },
            { id: 'status_payments', label: 'Status & Payments' },
            { id: 'products_categories', label: 'Products & Categories' },
            { id: 'delivery_customers', label: 'Delivery & Customers' },
            { id: 'recent_orders', label: `Recent Orders (${summary.filteredOrders.length})` },
            { id: 'reports', label: 'Reports & Formulas' }
          ] as Array<{ id: AnalyticsFocusSection; label: string }>
        ).map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setFocusSection(tab.id)}
            className={`px-3 py-1.5 rounded-lg font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
              focusSection === tab.id
                ? 'bg-[#004F2D] text-white'
                : 'bg-white border border-neutral-200 text-slate-600 hover:text-slate-900 hover:bg-neutral-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </nav>

      {/* Financial Accuracy Breakdown Bar (Gross vs Net vs Discounts vs Refunds vs Collected) */}
      <section className="bg-white rounded-xl border border-neutral-200 p-4">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h2 className="text-xs font-bold text-slate-800 flex items-center gap-1.5">
            <Layers className="w-3.5 h-3.5 text-[#006B3C]" />
            <span>Financial Reconciliation ({summary.periodLabel})</span>
          </h2>
          <span
            className="text-[11px] text-slate-500 flex items-center gap-1"
            title="Net Sales Revenue = Gross Order Value - Discounts - Refunds. Cancelled orders are excluded from Net Sales."
          >
            <Info className="w-3.5 h-3.5" />
            Gross, Net, Discounts, Refunds &amp; Collected reconciled separately
          </span>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 text-xs">
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/80">
            <span className="text-[11px] text-slate-500 block">Gross Order Value</span>
            <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
              ৳{summary.financials.grossOrderValue.toLocaleString()}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/80">
            <span className="text-[11px] text-slate-500 block">Discounts Applied</span>
            <span className="text-sm font-bold font-mono tabular-nums text-amber-700">
              -৳{summary.financials.totalDiscounts.toLocaleString()}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/80">
            <span className="text-[11px] text-slate-500 block">Refunds Issued</span>
            <span className="text-sm font-bold font-mono tabular-nums text-[#E31B23]">
              -৳{summary.financials.refundedAmount.toLocaleString()}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-emerald-50/60 border border-[#006B3C]/25">
            <span className="text-[11px] text-[#004F2D] font-semibold block">Net Sales Revenue</span>
            <span className="text-sm font-bold font-mono tabular-nums text-[#006B3C]">
              ৳{summary.financials.netSalesRevenue.toLocaleString()}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/80">
            <span className="text-[11px] text-slate-500 block">Collected Payments</span>
            <span className="text-sm font-bold font-mono tabular-nums text-[#006B3C]">
              ৳{summary.financials.collectedPayments.toLocaleString()}
            </span>
          </div>
          <div className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/80">
            <span className="text-[11px] text-slate-500 block">Pending COD / Unpaid</span>
            <span className="text-sm font-bold font-mono tabular-nums text-slate-900">
              ৳{summary.financials.pendingPayments.toLocaleString()}
            </span>
          </div>
        </div>
      </section>

      {/* Empty Period Callout (when selected date range has 0 orders) */}
      {summary.filteredOrders.length === 0 && (
        <div className="bg-white rounded-xl border border-neutral-200 p-6 text-center space-y-3">
          <p className="text-sm font-bold text-slate-900">
            No orders found for {summary.periodLabel}
            {hasActiveDimensionFilters ? ' with the current filters' : ''}
          </p>
          <p className="text-xs text-slate-500 max-w-lg mx-auto">
            Your metrics accurately reflect 0 matching orders in this timeframe. Expand the date range or preview the 60-day demonstration dataset to explore trend charts across months.
          </p>
          <div className="flex items-center justify-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={resetAllFilters}
              className="px-3.5 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-slate-700 cursor-pointer"
            >
              View Last 30 Days
            </button>
            <button
              type="button"
              onClick={() => setUseDemoSimulation(true)}
              className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-semibold cursor-pointer"
            >
              Load Demonstration Dataset
            </button>
          </div>
        </div>
      )}

      {/* 2. 8 KEY PERFORMANCE INDICATORS (KPI CARDS) */}
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        {summary.kpis.map((kpi) => {
          const isPositiveDelta = kpi.deltaPercent !== null && kpi.deltaPercent > 0;
          const isNegativeDelta = kpi.deltaPercent !== null && kpi.deltaPercent < 0;
          const isFavorable =
            kpi.deltaPercent === null || kpi.deltaPercent === 0
              ? null
              : kpi.positiveIsGood
              ? isPositiveDelta
              : isNegativeDelta;

          const badgeColor =
            isFavorable === null
              ? 'text-slate-500 bg-neutral-100'
              : isFavorable
              ? 'text-[#006B3C] bg-emerald-50'
              : 'text-[#E31B23] bg-rose-50';

          const sparkStroke =
            isFavorable === false ? '#E31B23' : '#006B3C';

          const sparkData = kpi.sparkline.map((v, idx) => ({ idx, v }));

          return (
            <div
              key={kpi.id}
              className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-xs font-semibold text-slate-600 leading-snug">
                  {kpi.label}
                </span>
                {kpi.deltaPercent !== null && (
                  <span
                    className={`inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded text-[11px] font-mono font-bold tabular-nums shrink-0 ${badgeColor}`}
                    title={`Previous period (${summary.previousPeriodLabel}): ${kpi.previousValue.toLocaleString()}`}
                  >
                    {isPositiveDelta ? (
                      <TrendingUp className="w-3 h-3" />
                    ) : isNegativeDelta ? (
                      <TrendingDown className="w-3 h-3" />
                    ) : (
                      <Minus className="w-3 h-3" />
                    )}
                    {kpi.deltaPercent > 0 ? '+' : ''}
                    {kpi.deltaPercent}%
                  </span>
                )}
              </div>

              <div className="flex items-end justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 tracking-tight truncate">
                    {kpi.formattedValue}
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5 truncate" title={kpi.helperText}>
                    {kpi.helperText}
                  </p>
                </div>

                {/* Micro Sparkline */}
                <div className="w-16 h-9 shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={sparkData} margin={{ top: 2, right: 0, left: 0, bottom: 0 }}>
                      <Area
                        type="monotone"
                        dataKey="v"
                        stroke={sparkStroke}
                        strokeWidth={1.75}
                        fill={sparkStroke}
                        fillOpacity={0.12}
                        isAnimationActive={false}
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                </div>
              </div>
            </div>
          );
        })}
      </section>

      {/* 3. SALES & ORDER TREND ANALYTICS */}
      {focusSection === 'all' && (
        <section className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                Sales &amp; Order Trend Analytics
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Interactive {interval} breakdown of Net Sales Revenue (৳) and Order Volume
                {filters.comparePrevious ? ` compared against ${summary.previousPeriodLabel}` : ''}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Interval Switcher (Daily / Weekly / Monthly / Yearly) */}
              <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg border border-neutral-200 text-xs">
                {(['daily', 'weekly', 'monthly', 'yearly'] as TrendInterval[]).map((iv) => (
                  <button
                    key={iv}
                    type="button"
                    onClick={() => setInterval(iv)}
                    className={`px-2.5 py-1 rounded-md font-semibold capitalize transition-colors cursor-pointer ${
                      interval === iv
                        ? 'bg-white text-[#006B3C] shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {iv}
                  </button>
                ))}
              </div>

              {/* Chart Mode Switcher */}
              <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg border border-neutral-200 text-xs">
                {(
                  [
                    { id: 'combined', label: 'Revenue vs Orders' },
                    { id: 'revenue', label: 'Revenue Trend' },
                    { id: 'orders', label: 'Order Volume' }
                  ] as Array<{ id: TrendChartMode; label: string }>
                ).map((mode) => (
                  <button
                    key={mode.id}
                    type="button"
                    onClick={() => setChartMode(mode.id)}
                    className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      chartMode === mode.id
                        ? 'bg-white text-slate-900 shadow-2xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {mode.label}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Chart Legend */}
          <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
            {(chartMode === 'combined' || chartMode === 'revenue') && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-3 h-1 rounded-full bg-[#006B3C]" />
                Net Sales Revenue (৳)
              </span>
            )}
            {(chartMode === 'combined' || chartMode === 'orders') && (
              <span className="inline-flex items-center gap-1.5 font-medium">
                <span className="w-2.5 h-2.5 rounded-xs bg-[#E31B23]/20 border border-[#E31B23]" />
                Order Volume
              </span>
            )}
            {filters.comparePrevious && (
              <span className="inline-flex items-center gap-1.5 font-medium text-slate-500">
                <span className="w-3 h-0.5 border-t-2 border-dashed border-slate-400" />
                Previous Period ({summary.previousPeriodLabel})
              </span>
            )}
          </div>

          <div className="w-full h-[320px]">
            <ResponsiveContainer width="100%" height="100%">
              {chartMode === 'combined' ? (
                <ComposedChart
                  data={summary.trendSeries}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id="bxPrimaryRevGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#006B3C" stopOpacity={0.22} />
                      <stop offset="95%" stopColor="#006B3C" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    minTickGap={18}
                  />
                  <YAxis
                    yAxisId="revenue"
                    orientation="left"
                    tickFormatter={formatCompactCurrency}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    width={58}
                  />
                  <YAxis
                    yAxisId="orders"
                    orientation="right"
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#E31B23' }}
                    tickLine={false}
                    axisLine={false}
                    width={36}
                  />
                  <Tooltip
                    content={<TrendChartTooltip comparePrevious={filters.comparePrevious} />}
                  />
                  <Bar
                    yAxisId="orders"
                    dataKey="orders"
                    name="Order Volume"
                    fill="#E31B23"
                    fillOpacity={0.18}
                    stroke="#E31B23"
                    strokeWidth={1}
                    radius={[4, 4, 0, 0]}
                    barSize={summary.trendSeries.length > 20 ? 12 : 22}
                  />
                  {filters.comparePrevious && (
                    <Line
                      yAxisId="revenue"
                      type="monotone"
                      dataKey="prevRevenue"
                      name="Previous Revenue"
                      stroke="#94a3b8"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      dot={false}
                    />
                  )}
                  <Area
                    yAxisId="revenue"
                    type="monotone"
                    dataKey="revenue"
                    name="Net Revenue"
                    stroke="#006B3C"
                    strokeWidth={2.25}
                    fill="url(#bxPrimaryRevGrad)"
                    activeDot={{ r: 5, fill: '#006B3C', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </ComposedChart>
              ) : chartMode === 'revenue' ? (
                <AreaChart
                  data={summary.trendSeries}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <defs>
                    <linearGradient id="bxRevTrendGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#006B3C" stopOpacity={0.28} />
                      <stop offset="95%" stopColor="#006B3C" stopOpacity={0.02} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    minTickGap={18}
                  />
                  <YAxis
                    tickFormatter={formatCompactCurrency}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    width={58}
                  />
                  <Tooltip
                    content={<TrendChartTooltip comparePrevious={filters.comparePrevious} />}
                  />
                  {filters.comparePrevious && (
                    <Area
                      type="monotone"
                      dataKey="prevRevenue"
                      stroke="#94a3b8"
                      strokeWidth={1.75}
                      strokeDasharray="4 4"
                      fill="transparent"
                    />
                  )}
                  <Area
                    type="monotone"
                    dataKey="revenue"
                    stroke="#006B3C"
                    strokeWidth={2.5}
                    fill="url(#bxRevTrendGrad)"
                    activeDot={{ r: 5, fill: '#006B3C', stroke: '#ffffff', strokeWidth: 2 }}
                  />
                </AreaChart>
              ) : (
                <BarChart
                  data={summary.trendSeries}
                  margin={{ top: 8, right: 12, left: 0, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#e2e8f0" />
                  <XAxis
                    dataKey="label"
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={{ stroke: '#e2e8f0' }}
                    minTickGap={18}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 11, fill: '#64748b' }}
                    tickLine={false}
                    axisLine={false}
                    width={36}
                  />
                  <Tooltip
                    content={<TrendChartTooltip comparePrevious={filters.comparePrevious} />}
                  />
                  {filters.comparePrevious && (
                    <Bar
                      dataKey="prevOrders"
                      name="Previous Orders"
                      fill="#cbd5e1"
                      radius={[4, 4, 0, 0]}
                      barSize={summary.trendSeries.length > 20 ? 10 : 18}
                    />
                  )}
                  <Bar
                    dataKey="orders"
                    name="Current Orders"
                    fill="#006B3C"
                    radius={[4, 4, 0, 0]}
                    barSize={summary.trendSeries.length > 20 ? 12 : 22}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </section>
      )}

      {/* 4 & 5. ORDER STATUS ANALYTICS + PAYMENT ANALYTICS */}
      {(focusSection === 'all' || focusSection === 'status_payments') && (
        <div className="space-y-5">
          <OrderStatusAnalyticsSection
            summary={summary}
            activeStatusFilter={filters.orderStatus}
            onSelectStatusFilter={(status) =>
              setFilters((f) => ({ ...f, orderStatus: status }))
            }
          />
          <PaymentAnalyticsSection summary={summary} />
        </div>
      )}

      {/* 6. PRODUCT & CATEGORY ANALYTICS */}
      {(focusSection === 'all' || focusSection === 'products_categories') && (
        <ProductCategoryAnalyticsSection summary={summary} />
      )}

      {/* 7 & 8. DELIVERY & FULFILMENT + CUSTOMER ORDER ANALYTICS */}
      {(focusSection === 'all' || focusSection === 'delivery_customers') && (
        <div className="space-y-5">
          <DeliveryFulfilmentSection summary={summary} />
          <CustomerAnalyticsSection summary={summary} />
        </div>
      )}

      {/* 9. RECENT ORDERS TABLE */}
      {(focusSection === 'all' || focusSection === 'recent_orders') && (
        <RecentOrdersAnalyticsTable
          orders={summary.filteredOrders}
          onSelectOrder={onSelectOrder}
        />
      )}

      {/* 10 & 11. ADVANCED REPORTS (.xlsx / .csv) & CALCULATION FORMULAS */}
      {(focusSection === 'all' || focusSection === 'reports') && (
        <ReportsAndFormulasSection
          summary={summary}
          onReportExported={showToast}
        />
      )}
    </div>
  );
};
