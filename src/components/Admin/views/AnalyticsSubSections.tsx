import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import {
  CheckCircle2,
  CreditCard,
  ExternalLink,
  Eye,
  EyeOff,
  FileSpreadsheet,
  FileText,
  Info,
  Package,
  Search,
  Truck,
  Users,
  ChevronLeft,
  ChevronRight,
  ArrowUpDown,
  Clock
} from 'lucide-react';
import { Order, OrderStatus } from '../../../types';
import {
  OrderAnalyticsSummary,
  maskPhoneNumber,
  parseOrderDate
} from '../../../utils/analyticsHelper';
import {
  ANALYTICS_REPORTS,
  AnalyticsReportType,
  exportAnalyticsReport
} from '../../../utils/analyticsExport';

const STATUS_BADGE_STYLES: Record<string, { bg: string; text: string; label: string }> = {
  pending: { bg: 'bg-amber-50 border-amber-200', text: 'text-amber-800', label: 'Pending' },
  confirmed: { bg: 'bg-sky-50 border-sky-200', text: 'text-sky-800', label: 'Confirmed' },
  processing: { bg: 'bg-indigo-50 border-indigo-200', text: 'text-indigo-800', label: 'Processing' },
  shipped: { bg: 'bg-violet-50 border-violet-200', text: 'text-violet-800', label: 'Shipped' },
  delivered: { bg: 'bg-emerald-50 border-emerald-200', text: 'text-[#006B3C]', label: 'Delivered' },
  cancelled: { bg: 'bg-rose-50 border-rose-200', text: 'text-[#E31B23]', label: 'Cancelled' }
};

interface DonutTooltipProps {
  active?: boolean;
  payload?: ReadonlyArray<{
    payload?: {
      label: string;
      count: number;
      percentage: number;
      revenue: number;
    };
  }>;
}

const DonutTooltip: React.FC<DonutTooltipProps> = ({ active, payload }) => {
  if (!active || !payload || payload.length === 0) return null;
  const d = payload[0]?.payload;
  if (!d) return null;
  return (
    <div className="bg-slate-900 text-white rounded-lg px-3 py-2 shadow-lg border border-slate-700 text-xs space-y-1">
      <p className="font-semibold">{d.label}</p>
      <p className="text-slate-300 tabular-nums">
        Orders: <span className="font-mono font-bold text-white">{d.count}</span> ({d.percentage}%)
      </p>
      <p className="text-slate-300 tabular-nums">
        Value: <span className="font-mono font-bold text-emerald-300">৳{d.revenue.toLocaleString()}</span>
      </p>
    </div>
  );
};

/* ============================================================================
 * 4. ORDER STATUS ANALYTICS (Donut + Summary Cards + Click-to-Filter)
 * ==========================================================================*/
interface OrderStatusSectionProps {
  summary: OrderAnalyticsSummary;
  activeStatusFilter: 'all' | OrderStatus;
  onSelectStatusFilter: (status: 'all' | OrderStatus) => void;
}

export const OrderStatusAnalyticsSection: React.FC<OrderStatusSectionProps> = ({
  summary,
  activeStatusFilter,
  onSelectStatusFilter
}) => {
  const totalOrders = summary.filteredOrders.length;
  const nonZeroDonutData = summary.statusBreakdown.filter((s) => s.count > 0);

  return (
    <section className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Order Status Analytics</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Distribution across configured BanglaXpress order statuses and fulfilment flags. Click a status card to filter orders.
          </p>
        </div>
        {activeStatusFilter !== 'all' && (
          <button
            type="button"
            onClick={() => onSelectStatusFilter('all')}
            className="px-3 py-1.5 rounded-lg border border-neutral-200 text-xs font-semibold text-slate-700 hover:bg-neutral-50 cursor-pointer whitespace-nowrap shrink-0 self-start sm:self-auto"
          >
            Clear Status Filter ({activeStatusFilter})
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-center">
        {/* Donut Chart */}
        <div className="lg:col-span-4 h-[230px] relative flex items-center justify-center">
          {nonZeroDonutData.length === 0 ? (
            <div className="text-center text-xs text-slate-400 py-10">
              No orders in this period
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={nonZeroDonutData}
                  dataKey="count"
                  nameKey="label"
                  cx="50%"
                  cy="50%"
                  innerRadius={58}
                  outerRadius={86}
                  paddingAngle={2}
                >
                  {nonZeroDonutData.map((entry) => (
                    <Cell
                      key={entry.status}
                      fill={entry.color}
                      className="cursor-pointer outline-none"
                      onClick={() =>
                        onSelectStatusFilter(
                          activeStatusFilter === entry.status
                            ? 'all'
                            : (entry.status as OrderStatus)
                        )
                      }
                    />
                  ))}
                </Pie>
                <Tooltip content={<DonutTooltip />} />
              </PieChart>
            </ResponsiveContainer>
          )}
          {nonZeroDonutData.length > 0 && (
            <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
              <span className="text-xl font-bold font-mono tabular-nums text-slate-900">
                {totalOrders}
              </span>
              <span className="text-[11px] text-slate-500">Orders</span>
            </div>
          )}
        </div>

        {/* Status Summary Grid */}
        <div className="lg:col-span-8 space-y-3">
          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
            {summary.statusBreakdown.map((item) => {
              const isSelected = activeStatusFilter === item.status;
              return (
                <button
                  key={item.status}
                  type="button"
                  onClick={() =>
                    onSelectStatusFilter(
                      isSelected ? 'all' : (item.status as OrderStatus)
                    )
                  }
                  className={`text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                    isSelected
                      ? 'border-[#006B3C] bg-emerald-50/40 ring-1 ring-[#006B3C]'
                      : 'border-neutral-200 bg-white hover:bg-neutral-50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-700 flex items-center gap-1.5">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: item.color }}
                      />
                      {item.label}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-500">
                      {item.percentage}%
                    </span>
                  </div>
                  <div className="mt-1.5 flex items-baseline justify-between gap-2">
                    <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
                      {item.count}
                    </span>
                    <span className="text-[11px] font-mono tabular-nums text-slate-600">
                      ৳{item.revenue.toLocaleString()}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Supplemental Lifecycle Flags (Out for Delivery, Returned, Refunded) */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-neutral-100">
            {summary.supplementalStatuses.map((sup) => (
              <div
                key={sup.status}
                className="p-2.5 rounded-lg bg-neutral-50 border border-neutral-200/80 flex items-center justify-between gap-2"
              >
                <div>
                  <span className="text-[11px] font-semibold text-slate-600 block">
                    {sup.label}
                  </span>
                  <span className="text-xs font-mono font-bold tabular-nums text-slate-900">
                    {sup.count} orders ({sup.percentage}%)
                  </span>
                </div>
                <span className="text-xs font-mono font-semibold tabular-nums text-slate-700">
                  ৳{sup.revenue.toLocaleString()}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>
    </section>
  );
};

/* ============================================================================
 * 5. PAYMENT ANALYTICS
 * ==========================================================================*/
interface PaymentSectionProps {
  summary: OrderAnalyticsSummary;
}

export const PaymentAnalyticsSection: React.FC<PaymentSectionProps> = ({ summary }) => {
  const { paidVsUnpaid, paymentBreakdown } = summary;

  return (
    <section className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <CreditCard className="w-4 h-4 text-[#006B3C]" />
            <span>Payment Analytics</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Channel performance across COD, Mobile Financial Services, Online Payments, Bank transfers, and settlement status.
          </p>
        </div>
      </div>

      {/* Paid vs Unpaid / Pending / Failed / Refunded Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200/80">
          <span className="text-[11px] text-slate-600 font-medium block">Paid Orders</span>
          <span className="text-lg font-bold font-mono tabular-nums text-[#006B3C]">
            {paidVsUnpaid.paidCount}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 block">
            Collected: ৳{paidVsUnpaid.paidAmount.toLocaleString()}
          </span>
        </div>

        <div className="p-3 rounded-lg bg-amber-50/50 border border-amber-200/80">
          <span className="text-[11px] text-slate-600 font-medium block">Unpaid / COD Pending</span>
          <span className="text-lg font-bold font-mono tabular-nums text-amber-700">
            {paidVsUnpaid.unpaidCount + paidVsUnpaid.partialCount}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 block">
            Pending: ৳{paidVsUnpaid.pendingAmount.toLocaleString()}
          </span>
        </div>

        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-600 font-medium block">Successful Collected</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
            ৳{paidVsUnpaid.paidAmount.toLocaleString()}
          </span>
          <span className="text-[11px] text-slate-500 block">Verified paid settlements</span>
        </div>

        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-600 font-medium block">Failed Transactions</span>
          <span className="text-lg font-bold font-mono tabular-nums text-[#E31B23]">
            {paidVsUnpaid.failedCount}
          </span>
          <span className="text-[11px] font-mono tabular-nums text-slate-600 block">
            ৳{paidVsUnpaid.failedAmount.toLocaleString()}
          </span>
        </div>

        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 col-span-2 lg:col-span-1">
          <span className="text-[11px] text-slate-600 font-medium block">Refunded Amount</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
            ৳{paidVsUnpaid.refundedAmount.toLocaleString()}
          </span>
          <span className="text-[11px] text-slate-500 block">Deducted from Net Sales</span>
        </div>
      </div>

      {/* Chart + Method Breakdown Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-5 h-[220px]">
          {paymentBreakdown.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-neutral-200 rounded-lg">
              No payment records in selected range
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={paymentBreakdown}
                layout="vertical"
                margin={{ top: 4, right: 16, left: 4, bottom: 4 }}
              >
                <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="#f1f5f9" />
                <XAxis
                  type="number"
                  tickFormatter={(v) => `৳${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  tick={{ fontSize: 10.5, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <YAxis
                  type="category"
                  dataKey="key"
                  tickFormatter={(v) => String(v).toUpperCase()}
                  tick={{ fontSize: 11, fill: '#334155', fontWeight: 600 }}
                  axisLine={false}
                  tickLine={false}
                  width={56}
                />
                <Tooltip
                  formatter={(value) => [`৳${Number(value ?? 0).toLocaleString()}`, 'Volume']}
                />
                <Bar dataKey="revenue" radius={[0, 5, 5, 0]} barSize={22}>
                  {paymentBreakdown.map((ch) => (
                    <Cell key={ch.key} fill={ch.color} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="lg:col-span-7 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-slate-500 font-semibold">
                <th className="py-2 pr-3">Payment Method</th>
                <th className="py-2 px-2 text-right">Orders</th>
                <th className="py-2 px-2 text-right">Share</th>
                <th className="py-2 px-2 text-right">Collected</th>
                <th className="py-2 pl-2 text-right">Pending</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {paymentBreakdown.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-slate-400">
                    No transactions match your filters
                  </td>
                </tr>
              ) : (
                paymentBreakdown.map((row) => (
                  <tr key={row.key} className="hover:bg-neutral-50/70">
                    <td className="py-2.5 pr-3 font-medium text-slate-800 flex items-center gap-2">
                      <span
                        className="w-2.5 h-2.5 rounded-sm shrink-0"
                        style={{ backgroundColor: row.color }}
                      />
                      <span>{row.name}</span>
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                      {row.orders}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-700">
                      {row.sharePercent}%
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#006B3C]">
                      ৳{row.collectedAmount.toLocaleString()}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-amber-700">
                      ৳{row.pendingAmount.toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};

/* ============================================================================
 * 6. PRODUCT & CATEGORY ANALYTICS
 * ==========================================================================*/
interface ProductCategorySectionProps {
  summary: OrderAnalyticsSummary;
}

export const ProductCategoryAnalyticsSection: React.FC<ProductCategorySectionProps> = ({
  summary
}) => {
  const [productView, setProductView] = useState<'top_selling' | 'highest_revenue' | 'lowest_selling'>('top_selling');

  const productRows =
    productView === 'top_selling'
      ? summary.topSellingProducts
      : productView === 'highest_revenue'
      ? summary.highestRevenueProducts
      : summary.lowestSellingProducts;

  return (
    <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
      {/* Product Table (7 cols) */}
      <section className="lg:col-span-7 bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900">Product Performance</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Calculated from catalog SKUs matched against filtered order line items.
            </p>
          </div>
          <div className="inline-flex items-center p-1 bg-neutral-100 rounded-lg border border-neutral-200 text-xs self-start sm:self-auto">
            {(
              [
                { id: 'top_selling', label: 'Top 10 Sold' },
                { id: 'highest_revenue', label: 'Top Revenue' },
                { id: 'lowest_selling', label: 'Lowest Selling' }
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setProductView(tab.id)}
                className={`px-2.5 py-1 rounded-md font-semibold whitespace-nowrap transition-colors cursor-pointer ${
                  productView === tab.id
                    ? 'bg-white text-[#006B3C] shadow-2xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-slate-500 font-semibold">
                <th className="py-2 pr-3">Product</th>
                <th className="py-2 px-2">SKU</th>
                <th className="py-2 px-2">Category</th>
                <th className="py-2 px-2 text-right">Units</th>
                <th className="py-2 px-2 text-right">Orders</th>
                <th className="py-2 pl-2 text-right">Revenue</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {productRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No products available in catalog
                  </td>
                </tr>
              ) : (
                productRows.map((p) => (
                  <tr key={p.productId} className="hover:bg-neutral-50/70">
                    <td className="py-2.5 pr-3">
                      <div className="flex items-center gap-2.5 max-w-[230px]">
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
                        <span className="font-semibold text-slate-900 truncate" title={p.name}>
                          {p.name}
                        </span>
                      </div>
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {p.sku}
                    </td>
                    <td className="py-2.5 px-2 text-slate-600 truncate max-w-[120px]">
                      {p.category}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-slate-900">
                      {p.unitsSold}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums text-slate-600">
                      {p.orderCount}
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono tabular-nums font-bold text-[#006B3C]">
                      ৳{p.totalRevenue.toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Category Performance Chart & Table (5 cols) */}
      <section className="lg:col-span-5 bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Category Performance</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Revenue contribution, orders, and units sold across catalog categories.
          </p>
        </div>

        <div className="h-[190px]">
          {summary.categoryPerformance.length === 0 ? (
            <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-neutral-200 rounded-lg">
              No category sales in selected period
            </div>
          ) : (
            <ResponsiveContainer width="100%" height="100%">
              <BarChart
                data={summary.categoryPerformance.slice(0, 6)}
                margin={{ top: 6, right: 8, left: -12, bottom: 0 }}
              >
                <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                <XAxis
                  dataKey="category"
                  tick={{ fontSize: 10, fill: '#64748b' }}
                  tickFormatter={(v) => String(v).slice(0, 12)}
                  axisLine={{ stroke: '#e2e8f0' }}
                  tickLine={false}
                />
                <YAxis
                  tickFormatter={(v) => `৳${v >= 1000 ? `${(v / 1000).toFixed(0)}k` : v}`}
                  tick={{ fontSize: 10.5, fill: '#64748b' }}
                  axisLine={false}
                  tickLine={false}
                />
                <Tooltip
                  formatter={(value) => [`৳${Number(value ?? 0).toLocaleString()}`, 'Revenue']}
                />
                <Bar dataKey="revenue" fill="#006B3C" radius={[4, 4, 0, 0]} barSize={26} />
              </BarChart>
            </ResponsiveContainer>
          )}
        </div>

        <div className="divide-y divide-neutral-100 text-xs">
          {summary.categoryPerformance.map((cat) => (
            <div key={cat.category} className="py-2 flex items-center justify-between gap-2">
              <div className="min-w-0">
                <p className="font-semibold text-slate-800 truncate">{cat.category}</p>
                <p className="text-[11px] text-slate-500 font-mono tabular-nums">
                  {cat.totalOrders} orders · {cat.unitsSold} units
                </p>
              </div>
              <div className="text-right shrink-0">
                <p className="font-mono font-bold tabular-nums text-slate-900">
                  ৳{cat.revenue.toLocaleString()}
                </p>
                <p className="text-[11px] font-mono tabular-nums text-[#006B3C]">
                  {cat.sharePercent}% share
                </p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};

/* ============================================================================
 * 7. DELIVERY & FULFILMENT ANALYTICS
 * ==========================================================================*/
export const DeliveryFulfilmentSection: React.FC<{ summary: OrderAnalyticsSummary }> = ({
  summary
}) => {
  const { deliveryMetrics } = summary;

  return (
    <section className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Truck className="w-4 h-4 text-[#006B3C]" />
            <span>Delivery &amp; Fulfilment Analytics</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Courier-wise dispatch performance, RTO rates, and delivery duration metrics.
          </p>
        </div>
        <span className="text-xs font-mono tabular-nums text-slate-600">
          Success Rate: <strong className="text-[#006B3C]">{deliveryMetrics.deliverySuccessRate}%</strong>
        </span>
      </div>

      {/* 6 Delivery Metric Tiles */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-500 block">Total Shipped</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
            {deliveryMetrics.totalShipped}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200">
          <span className="text-[11px] text-slate-600 block">Delivered</span>
          <span className="text-lg font-bold font-mono tabular-nums text-[#006B3C]">
            {deliveryMetrics.deliveredCount}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-500 block">Failed Deliveries</span>
          <span className="text-lg font-bold font-mono tabular-nums text-[#E31B23]">
            {deliveryMetrics.failedDeliveries}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-500 block">Returned to Origin (RTO)</span>
          <span className="text-lg font-bold font-mono tabular-nums text-amber-700">
            {deliveryMetrics.rtoCount}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-500 block">Delivery Success Rate</span>
          <span className="text-lg font-bold font-mono tabular-nums text-[#006B3C]">
            {deliveryMetrics.deliverySuccessRate}%
          </span>
        </div>
        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-500 flex items-center gap-1">
            <Clock className="w-3 h-3" />
            Avg Delivery Time
          </span>
          {deliveryMetrics.avgDeliveryHours !== null ? (
            <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
              {deliveryMetrics.avgDeliveryHours} hrs
            </span>
          ) : (
            <span
              className="text-xs font-semibold text-slate-500 block mt-1"
              title="Delivery duration is only calculated when both dispatch and delivery timestamps are recorded."
            >
              N/A (No timestamps)
            </span>
          )}
        </div>
      </div>

      {/* Courier-Wise Performance Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-neutral-200 text-slate-500 font-semibold">
              <th className="py-2 pr-3">Courier Partner</th>
              <th className="py-2 px-2">Integration</th>
              <th className="py-2 px-2 text-right">Shipped</th>
              <th className="py-2 px-2 text-right">Delivered</th>
              <th className="py-2 px-2 text-right">In Transit</th>
              <th className="py-2 px-2 text-right">RTO / Failed</th>
              <th className="py-2 px-2 text-right">Success Rate</th>
              <th className="py-2 px-2 text-right">COD Collected</th>
              <th className="py-2 pl-2 text-right">Avg Transit</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {deliveryMetrics.courierPerformance.map((c) => (
              <tr key={c.courierName} className="hover:bg-neutral-50/70">
                <td className="py-2.5 pr-3 font-semibold text-slate-900">{c.courierName}</td>
                <td className="py-2.5 px-2 text-[11px] text-slate-600">
                  {c.configured ? (
                    <span className="text-[#006B3C] font-semibold">API Active</span>
                  ) : (
                    <span className="text-slate-400">Manual / Standard</span>
                  )}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums">{c.totalShipped}</td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold text-[#006B3C]">
                  {c.delivered}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums">{c.inTransit}</td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums text-[#E31B23]">
                  {c.rtoCount + c.failedOrCancelled}
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums font-semibold">
                  {c.successRate}%
                </td>
                <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                  ৳{c.codCollected.toLocaleString()}
                </td>
                <td className="py-2.5 pl-2 text-right font-mono tabular-nums text-slate-600">
                  {c.avgDeliveryHours !== null ? `${c.avgDeliveryHours}h` : 'N/A'}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
};

/* ============================================================================
 * 8. CUSTOMER ORDER ANALYTICS
 * ==========================================================================*/
export const CustomerAnalyticsSection: React.FC<{ summary: OrderAnalyticsSummary }> = ({
  summary
}) => {
  const { customerAnalytics } = summary;
  const [revealPhones, setRevealPhones] = useState(false);

  return (
    <section className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#006B3C]" />
            <span>Customer Order Analytics</span>
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Deduplicated by unique customer ID / phone / email — repeat purchases are never double-counted as new customers.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setRevealPhones((v) => !v)}
          className="px-3 py-1.5 rounded-lg border border-neutral-200 text-xs font-semibold text-slate-700 hover:bg-neutral-50 inline-flex items-center gap-1.5 cursor-pointer self-start sm:self-auto"
        >
          {revealPhones ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
          <span>{revealPhones ? 'Mask Contact Numbers' : 'Reveal Full Contact'}</span>
        </button>
      </div>

      {/* Customer Metrics Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-500 block">Total Unique Customers</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
            {customerAnalytics.totalCustomers}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-500 block">New Customers</span>
          <span className="text-lg font-bold font-mono tabular-nums text-sky-700">
            {customerAnalytics.newCustomers}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-emerald-50/50 border border-emerald-200">
          <span className="text-[11px] text-slate-600 block">Returning Customers</span>
          <span className="text-lg font-bold font-mono tabular-nums text-[#006B3C]">
            {customerAnalytics.returningCustomers}
          </span>
        </div>
        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200">
          <span className="text-[11px] text-slate-500 block">Repeat Purchase Rate</span>
          <span className="text-lg font-bold font-mono tabular-nums text-[#006B3C]">
            {customerAnalytics.repeatPurchaseRate}%
          </span>
        </div>
        <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 col-span-2 sm:col-span-1">
          <span className="text-[11px] text-slate-500 block">Avg Orders / Customer</span>
          <span className="text-lg font-bold font-mono tabular-nums text-slate-900">
            {customerAnalytics.avgOrdersPerCustomer}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* New vs Returning Chart */}
        <div className="lg:col-span-5 space-y-2">
          <h3 className="text-xs font-bold text-slate-700">New vs Returning Customers</h3>
          <div className="h-[220px]">
            {customerAnalytics.cohortChartData.length === 0 ? (
              <div className="h-full flex items-center justify-center text-xs text-slate-400 border border-dashed border-neutral-200 rounded-lg">
                No customer activity in period
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={customerAnalytics.cohortChartData}
                  margin={{ top: 8, right: 8, left: -18, bottom: 0 }}
                >
                  <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
                  <XAxis
                    dataKey="name"
                    tick={{ fontSize: 10, fill: '#64748b' }}
                    axisLine={{ stroke: '#e2e8f0' }}
                    tickLine={false}
                  />
                  <YAxis
                    allowDecimals={false}
                    tick={{ fontSize: 10.5, fill: '#64748b' }}
                    axisLine={false}
                    tickLine={false}
                  />
                  <Tooltip />
                  <Bar
                    dataKey="newCustomers"
                    name="New Customers"
                    stackId="a"
                    fill="#0EA5E9"
                    radius={[0, 0, 0, 0]}
                  />
                  <Bar
                    dataKey="returningCustomers"
                    name="Returning Customers"
                    stackId="a"
                    fill="#006B3C"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>

        {/* Top 10 Customers Table */}
        <div className="lg:col-span-7 overflow-x-auto">
          <h3 className="text-xs font-bold text-slate-700 mb-2">
            Top 10 Customers by Purchase Value
          </h3>
          <table className="w-full text-left text-xs">
            <thead>
              <tr className="border-b border-neutral-200 text-slate-500 font-semibold">
                <th className="py-2 pr-3">Customer</th>
                <th className="py-2 px-2">Contact</th>
                <th className="py-2 px-2">Type</th>
                <th className="py-2 px-2 text-right">Orders</th>
                <th className="py-2 px-2 text-right">AOV</th>
                <th className="py-2 pl-2 text-right">Total Spend</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {customerAnalytics.topCustomers.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-6 text-center text-slate-400">
                    No customer orders in selected period
                  </td>
                </tr>
              ) : (
                customerAnalytics.topCustomers.map((c) => (
                  <tr key={c.customerKey} className="hover:bg-neutral-50/70">
                    <td className="py-2 pr-3">
                      <span className="font-semibold text-slate-900 block">{c.name}</span>
                      <span className="text-[11px] text-slate-400">{c.city}</span>
                    </td>
                    <td className="py-2 px-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {revealPhones ? c.phone : maskPhoneNumber(c.phone)}
                    </td>
                    <td className="py-2 px-2 text-[11px] font-medium">
                      <span className={c.isReturning ? 'text-[#006B3C]' : 'text-sky-700'}>
                        {c.isReturning ? 'Returning' : 'New'}
                      </span>
                    </td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums">{c.ordersCount}</td>
                    <td className="py-2 px-2 text-right font-mono tabular-nums text-slate-600">
                      ৳{c.avgOrderValue.toLocaleString()}
                    </td>
                    <td className="py-2 pl-2 text-right font-mono tabular-nums font-bold text-[#006B3C]">
                      ৳{c.totalSpent.toLocaleString()}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </section>
  );
};

/* ============================================================================
 * 9. RECENT ORDERS TABLE (Search, Filter, Sort, Pagination, Open Order Detail)
 * ==========================================================================*/
interface RecentOrdersTableProps {
  orders: Order[];
  onSelectOrder?: (orderId: string) => void;
}

export const RecentOrdersAnalyticsTable: React.FC<RecentOrdersTableProps> = ({
  orders,
  onSelectOrder
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<'all' | OrderStatus>('all');
  const [payFilter, setPayFilter] = useState<'all' | 'paid' | 'unpaid' | 'partial'>('all');
  const [sortBy, setSortBy] = useState<'date_desc' | 'date_asc' | 'amount_desc' | 'amount_asc'>('date_desc');
  const [page, setPage] = useState(1);
  const pageSize = 8;

  const processedOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    const filtered = orders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (payFilter !== 'all' && o.paymentStatus !== payFilter) return false;
      if (q) {
        const hitId = o.id.toLowerCase().includes(q);
        const hitName = o.customerName.toLowerCase().includes(q);
        const hitPhone = (o.phone || '').toLowerCase().includes(q);
        if (!hitId && !hitName && !hitPhone) return false;
      }
      return true;
    });

    return [...filtered].sort((a, b) => {
      if (sortBy === 'amount_desc') return (Number(b.total) || 0) - (Number(a.total) || 0);
      if (sortBy === 'amount_asc') return (Number(a.total) || 0) - (Number(b.total) || 0);
      const da = parseOrderDate(a.createdAt)?.getTime() || 0;
      const db = parseOrderDate(b.createdAt)?.getTime() || 0;
      return sortBy === 'date_asc' ? da - db : db - da;
    });
  }, [orders, search, statusFilter, payFilter, sortBy]);

  const totalPages = Math.max(1, Math.ceil(processedOrders.length / pageSize));
  const safePage = Math.min(page, totalPages);
  const visibleOrders = processedOrders.slice((safePage - 1) * pageSize, safePage * pageSize);

  return (
    <section className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div>
          <h2 className="text-sm font-bold text-slate-900">Recent Orders</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Search, sort, and inspect filtered orders. Click any order to open the full Order Detail page.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(1);
              }}
              placeholder="Search ID, customer, phone..."
              className="pl-8 pr-3 py-1.5 border border-neutral-300 rounded-lg outline-none focus:border-[#006B3C] w-52"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => {
              setStatusFilter(e.target.value as 'all' | OrderStatus);
              setPage(1);
            }}
            className="px-2.5 py-1.5 border border-neutral-300 rounded-lg bg-white outline-none focus:border-[#006B3C]"
          >
            <option value="all">All Statuses</option>
            <option value="pending">Pending</option>
            <option value="confirmed">Confirmed</option>
            <option value="processing">Processing</option>
            <option value="shipped">Shipped</option>
            <option value="delivered">Delivered</option>
            <option value="cancelled">Cancelled</option>
          </select>

          <select
            value={payFilter}
            onChange={(e) => {
              setPayFilter(e.target.value as 'all' | 'paid' | 'unpaid' | 'partial');
              setPage(1);
            }}
            className="px-2.5 py-1.5 border border-neutral-300 rounded-lg bg-white outline-none focus:border-[#006B3C]"
          >
            <option value="all">All Payments</option>
            <option value="paid">Paid</option>
            <option value="unpaid">Unpaid</option>
            <option value="partial">Partial</option>
          </select>

          <button
            type="button"
            onClick={() =>
              setSortBy((prev) =>
                prev === 'date_desc'
                  ? 'amount_desc'
                  : prev === 'amount_desc'
                  ? 'amount_asc'
                  : prev === 'amount_asc'
                  ? 'date_asc'
                  : 'date_desc'
              )
            }
            className="px-2.5 py-1.5 border border-neutral-300 rounded-lg bg-white hover:bg-neutral-50 text-slate-700 font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <ArrowUpDown className="w-3.5 h-3.5" />
            <span>
              {sortBy === 'date_desc'
                ? 'Newest First'
                : sortBy === 'date_asc'
                ? 'Oldest First'
                : sortBy === 'amount_desc'
                ? 'Amount High-Low'
                : 'Amount Low-High'}
            </span>
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead>
            <tr className="border-b border-neutral-200 text-slate-500 font-semibold">
              <th className="py-2.5 pr-3">Order ID</th>
              <th className="py-2.5 px-2">Order Date</th>
              <th className="py-2.5 px-2">Customer Name</th>
              <th className="py-2.5 px-2">Phone Number</th>
              <th className="py-2.5 px-2 text-right">Items</th>
              <th className="py-2.5 px-2 text-right">Order Amount</th>
              <th className="py-2.5 px-2">Payment Method</th>
              <th className="py-2.5 px-2">Payment Status</th>
              <th className="py-2.5 px-2">Order Status</th>
              <th className="py-2.5 pl-2 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {visibleOrders.length === 0 ? (
              <tr>
                <td colSpan={10} className="py-8 text-center text-slate-400">
                  No orders found matching these criteria.
                </td>
              </tr>
            ) : (
              visibleOrders.map((ord) => {
                const st = STATUS_BADGE_STYLES[ord.status] || STATUS_BADGE_STYLES.pending;
                const totalItems = ord.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);
                return (
                  <tr
                    key={ord.id}
                    onClick={() => onSelectOrder && onSelectOrder(ord.id)}
                    className={`hover:bg-neutral-50/80 transition-colors ${
                      onSelectOrder ? 'cursor-pointer' : ''
                    }`}
                  >
                    <td className="py-2.5 pr-3 font-mono font-bold text-[#006B3C] whitespace-nowrap">
                      #{ord.id.replace(/^#/, '')}
                    </td>
                    <td className="py-2.5 px-2 text-slate-600 whitespace-nowrap font-mono text-[11px]">
                      {ord.createdAt}
                    </td>
                    <td className="py-2.5 px-2 font-semibold text-slate-900 whitespace-nowrap">
                      {ord.customerName}
                    </td>
                    <td className="py-2.5 px-2 font-mono text-[11px] text-slate-600 whitespace-nowrap">
                      {maskPhoneNumber(ord.phone)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums">
                      {totalItems}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono tabular-nums font-bold text-slate-900">
                      ৳{ord.total.toLocaleString()}
                    </td>
                    <td className="py-2.5 px-2 uppercase font-mono text-[11px] text-slate-700">
                      {ord.paymentMethod}
                    </td>
                    <td className="py-2.5 px-2 text-[11px] font-semibold">
                      <span
                        className={
                          ord.paymentStatus === 'paid'
                            ? 'text-[#006B3C]'
                            : ord.paymentStatus === 'partial'
                            ? 'text-sky-700'
                            : 'text-amber-700'
                        }
                      >
                        {ord.paymentStatus === 'paid'
                          ? 'Paid'
                          : ord.paymentStatus === 'partial'
                          ? 'Partial'
                          : 'Unpaid'}
                      </span>
                    </td>
                    <td className="py-2.5 px-2">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded border text-[11px] font-semibold ${st.bg} ${st.text}`}
                      >
                        {st.label}
                      </span>
                    </td>
                    <td className="py-2.5 pl-2 text-right">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (onSelectOrder) onSelectOrder(ord.id);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-neutral-200 text-slate-700 hover:border-[#006B3C] hover:text-[#006B3C] text-[11px] font-semibold cursor-pointer whitespace-nowrap"
                      >
                        <span>View Order</span>
                        <ExternalLink className="w-3 h-3" />
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      <div className="pt-2 border-t border-neutral-100 flex items-center justify-between text-xs text-slate-600">
        <span className="font-mono tabular-nums">
          Showing {processedOrders.length === 0 ? 0 : (safePage - 1) * pageSize + 1}–
          {Math.min(safePage * pageSize, processedOrders.length)} of {processedOrders.length} orders
        </span>
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={safePage <= 1}
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            className="p-1.5 rounded-lg border border-neutral-200 disabled:opacity-40 hover:bg-neutral-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronLeft className="w-3.5 h-3.5" />
          </button>
          <span className="px-2 font-mono tabular-nums">
            Page {safePage} / {totalPages}
          </span>
          <button
            type="button"
            disabled={safePage >= totalPages}
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            className="p-1.5 rounded-lg border border-neutral-200 disabled:opacity-40 hover:bg-neutral-50 cursor-pointer disabled:cursor-not-allowed"
          >
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};

/* ============================================================================
 * 10 & 11. ADVANCED REPORTS (.xlsx / .csv) & CALCULATION FORMULAS
 * ==========================================================================*/
interface ReportsSectionProps {
  summary: OrderAnalyticsSummary;
  onReportExported?: (msg: string) => void;
}

export const ReportsAndFormulasSection: React.FC<ReportsSectionProps> = ({
  summary,
  onReportExported
}) => {
  const [recentExport, setRecentExport] = useState<string | null>(null);

  const handleDownload = (id: AnalyticsReportType, format: 'xlsx' | 'csv') => {
    const res = exportAnalyticsReport(id, format, summary);
    const msg = `Downloaded ${res.filename} (${res.rowCount} rows)`;
    setRecentExport(msg);
    if (onReportExported) onReportExported(msg);
    setTimeout(() => setRecentExport(null), 3500);
  };

  const formulas = [
    {
      title: 'Average Order Value (AOV)',
      formula: 'Net Eligible Order Revenue / Number of Eligible (Non-Cancelled) Orders',
      treatment: 'Excludes cancelled orders; discounts and refunds are deducted from Net Sales Revenue.'
    },
    {
      title: 'Order & Revenue Growth Rate',
      formula: '((Current Period - Previous Equivalent Period) / Previous Period) × 100',
      treatment: 'Guarded against zero previous period (returns 0% if both 0, +100% when scaling from 0).'
    },
    {
      title: 'Delivery Success Rate',
      formula: '(Delivered Orders / Orders Eligible for Delivery) × 100',
      treatment: 'Eligible pool includes shipped, delivered, RTO, and failed delivery orders.'
    },
    {
      title: 'Cancellation & Return Handling',
      formula: 'Cancellation Rate = (Cancelled Orders / Total Orders) × 100',
      treatment: 'Cancelled orders are excluded from Net Sales Revenue; paid cancellations & returns count under Refunds.'
    },
    {
      title: 'Repeat Purchase Rate',
      formula: '(Returning Unique Customers / Total Unique Customers) × 100',
      treatment: 'Customers deduplicated by unique ID, normalized phone, or email across full store history.'
    },
    {
      title: 'Gross vs Net vs Collected Payments',
      formula: 'Net Sales = Gross Order Value - Discounts - Refunds',
      treatment: 'Collected Payments sums only paid transactions net of refunds; unpaid COD stays in Pending Payments.'
    }
  ];

  return (
    <div className="space-y-5">
      {/* Advanced Reports Export Center */}
      <section className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-bold text-slate-900 flex items-center gap-2">
              <FileSpreadsheet className="w-4 h-4 text-[#006B3C]" />
              <span>Advanced Reports &amp; Exports</span>
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Download filtered reports in Excel (.xlsx) or CSV (.csv) for period{' '}
              <strong className="text-slate-700">{summary.periodLabel}</strong>.
            </p>
          </div>
          {recentExport && (
            <span className="inline-flex items-center gap-1.5 text-xs font-semibold text-[#006B3C]">
              <CheckCircle2 className="w-4 h-4" />
              {recentExport}
            </span>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
          {ANALYTICS_REPORTS.map((rep) => (
            <div
              key={rep.id}
              className="p-3.5 rounded-lg border border-neutral-200 bg-neutral-50/40 flex flex-col justify-between gap-3"
            >
              <div>
                <h3 className="text-xs font-bold text-slate-900">{rep.label}</h3>
                <p className="text-[11px] text-slate-500 mt-0.5 leading-relaxed">
                  {rep.description}
                </p>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleDownload(rep.id, 'xlsx')}
                  className="flex-1 py-1.5 px-2.5 rounded-md bg-[#006B3C] hover:bg-[#004F2D] text-white text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileSpreadsheet className="w-3.5 h-3.5" />
                  <span>Excel (.xlsx)</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleDownload(rep.id, 'csv')}
                  className="flex-1 py-1.5 px-2.5 rounded-md border border-neutral-300 bg-white hover:bg-neutral-50 text-slate-700 text-[11px] font-semibold inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer whitespace-nowrap"
                >
                  <FileText className="w-3.5 h-3.5" />
                  <span>CSV (.csv)</span>
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Calculation Methodology & Audit Definitions */}
      <section className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Info className="w-4 h-4 text-[#006B3C]" />
          <h2 className="text-sm font-bold text-slate-900">
            Business Calculation Definitions &amp; Data Treatment
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3 text-xs">
          {formulas.map((f) => (
            <div key={f.title} className="p-3 rounded-lg border border-neutral-200 bg-neutral-50/50 space-y-1">
              <p className="font-bold text-slate-900">{f.title}</p>
              <p className="font-mono text-[11px] text-[#006B3C]">{f.formula}</p>
              <p className="text-[11px] text-slate-600 leading-relaxed">{f.treatment}</p>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
