import * as XLSX from 'xlsx';
import { Order } from '../types';
import {
  OrderAnalyticsSummary,
  parseOrderDate,
  toLocalDateKey
} from './analyticsHelper';

export type AnalyticsReportType =
  | 'daily_sales'
  | 'monthly_sales'
  | 'product_performance'
  | 'category_performance'
  | 'payment_report'
  | 'order_status'
  | 'delivery_performance'
  | 'customer_purchase'
  | 'cancellation_return';

export interface ReportDefinition {
  id: AnalyticsReportType;
  label: string;
  description: string;
}

export const ANALYTICS_REPORTS: ReportDefinition[] = [
  {
    id: 'daily_sales',
    label: 'Daily Sales Report',
    description: 'Day-by-day orders, gross vs net revenue, AOV, and units sold'
  },
  {
    id: 'monthly_sales',
    label: 'Monthly Sales Report',
    description: 'Month-by-month revenue, discounts, refunds, and order totals'
  },
  {
    id: 'product_performance',
    label: 'Product Performance Report',
    description: 'SKU-level units sold, revenue, order counts, and current stock'
  },
  {
    id: 'category_performance',
    label: 'Category Performance Report',
    description: 'Category-wise order counts, units, revenue, and share %'
  },
  {
    id: 'payment_report',
    label: 'Payment Report',
    description: 'Method breakdown, collected vs pending payments, failed & refunded totals'
  },
  {
    id: 'order_status',
    label: 'Order Status Report',
    description: 'Status distribution, share %, and order value across lifecycle stages'
  },
  {
    id: 'delivery_performance',
    label: 'Delivery Performance Report',
    description: 'Courier-wise shipments, deliveries, RTO, success rate, and transit time'
  },
  {
    id: 'customer_purchase',
    label: 'Customer Purchase Report',
    description: 'Deduplicated buyer spend, order frequency, and new vs returning flags'
  },
  {
    id: 'cancellation_return',
    label: 'Cancellation & Return Report',
    description: 'Cancelled, failed delivery, and returned/refunded order details'
  }
];

function buildMonthlyRows(orders: Order[]) {
  const map = new Map<
    string,
    {
      Month: string;
      Total_Orders: number;
      Eligible_Orders: number;
      Cancelled_Orders: number;
      Gross_Value_BDT: number;
      Discounts_BDT: number;
      Refunds_BDT: number;
      Net_Revenue_BDT: number;
    }
  >();

  for (const o of orders) {
    const d = parseOrderDate(o.createdAt);
    if (!d) continue;
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    const label = d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
    const row = map.get(key) || {
      Month: label,
      Total_Orders: 0,
      Eligible_Orders: 0,
      Cancelled_Orders: 0,
      Gross_Value_BDT: 0,
      Discounts_BDT: 0,
      Refunds_BDT: 0,
      Net_Revenue_BDT: 0
    };

    const gross = (Number(o.subtotal) || 0) + (Number(o.deliveryCharge) || 0);
    const discount = (Number(o.discount) || 0) + (Number(o.bulkDiscount) || 0);
    const refund =
      Number(o.refundAmount) ||
      ((o.status === 'cancelled' || o.isReturned) && o.paymentStatus === 'paid'
        ? Number(o.total) || 0
        : 0);

    row.Total_Orders += 1;
    if (o.status === 'cancelled') {
      row.Cancelled_Orders += 1;
      row.Refunds_BDT += refund;
    } else {
      row.Eligible_Orders += 1;
      row.Gross_Value_BDT += gross;
      row.Discounts_BDT += discount;
      row.Refunds_BDT += refund;
      row.Net_Revenue_BDT += Math.max(0, gross - discount - refund);
    }
    map.set(key, row);
  }

  return Array.from(map.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([, val]) => val);
}

function buildDailyRowsFromOrders(orders: Order[], summary: OrderAnalyticsSummary) {
  const byDay = new Map<
    string,
    {
      Date: string;
      Orders: number;
      Cancelled: number;
      Gross_Value_BDT: number;
      Discounts_BDT: number;
      Net_Revenue_BDT: number;
      Units_Sold: number;
    }
  >();

  for (const o of orders) {
    const d = parseOrderDate(o.createdAt);
    if (!d) continue;
    const key = toLocalDateKey(d);
    const row = byDay.get(key) || {
      Date: key,
      Orders: 0,
      Cancelled: 0,
      Gross_Value_BDT: 0,
      Discounts_BDT: 0,
      Net_Revenue_BDT: 0,
      Units_Sold: 0
    };
    const isCancelled = o.status === 'cancelled';
    const gross = (Number(o.subtotal) || 0) + (Number(o.deliveryCharge) || 0);
    const discount = (Number(o.discount) || 0) + (Number(o.bulkDiscount) || 0);
    const refund = Number(o.refundAmount) || 0;
    const units = o.items.reduce((s, it) => s + (Number(it.quantity) || 0), 0);

    row.Orders += 1;
    if (isCancelled) {
      row.Cancelled += 1;
    } else {
      row.Gross_Value_BDT += gross;
      row.Discounts_BDT += discount;
      row.Net_Revenue_BDT += Math.max(0, gross - discount - refund);
      row.Units_Sold += units;
    }
    byDay.set(key, row);
  }

  const sorted = Array.from(byDay.values()).sort((a, b) => a.Date.localeCompare(b.Date));
  if (sorted.length > 0) return sorted;

  // Fallback to summary trend points when zero orders exist so columns still render cleanly
  return summary.trendSeries.map((pt) => ({
    Date: pt.dateKey,
    Orders: pt.orders,
    Cancelled: 0,
    Gross_Value_BDT: pt.grossRevenue,
    Discounts_BDT: 0,
    Net_Revenue_BDT: pt.revenue,
    Units_Sold: pt.itemsSold
  }));
}

export function buildReportRows(
  reportType: AnalyticsReportType,
  summary: OrderAnalyticsSummary
): Array<Record<string, string | number>> {
  const orders = summary.filteredOrders;

  switch (reportType) {
    case 'daily_sales':
      return buildDailyRowsFromOrders(orders, summary);

    case 'monthly_sales': {
      const rows = buildMonthlyRows(orders);
      return rows.length > 0
        ? rows
        : [
            {
              Month: summary.periodLabel,
              Total_Orders: 0,
              Eligible_Orders: 0,
              Cancelled_Orders: 0,
              Gross_Value_BDT: 0,
              Discounts_BDT: 0,
              Refunds_BDT: 0,
              Net_Revenue_BDT: 0
            }
          ];
    }

    case 'product_performance': {
      const map = new Map<string, Record<string, string | number>>();
      [...summary.topSellingProducts, ...summary.lowestSellingProducts].forEach((p) => {
        if (!map.has(p.productId)) {
          map.set(p.productId, {
            Product_ID: p.productId,
            SKU: p.sku,
            Product_Name: p.name,
            Category: p.category,
            Units_Sold: p.unitsSold,
            Total_Revenue_BDT: p.totalRevenue,
            Orders_Count: p.orderCount,
            Current_Stock: p.currentStock
          });
        }
      });
      return Array.from(map.values()).sort(
        (a, b) => Number(b.Units_Sold) - Number(a.Units_Sold)
      );
    }

    case 'category_performance':
      return summary.categoryPerformance.map((c) => ({
        Category: c.category,
        Total_Orders: c.totalOrders,
        Units_Sold: c.unitsSold,
        Revenue_BDT: c.revenue,
        Revenue_Share_Pct: c.sharePercent
      }));

    case 'payment_report':
      return summary.paymentBreakdown.map((p) => ({
        Payment_Channel: p.name,
        Total_Orders: p.orders,
        Paid_Orders: p.paidOrders,
        Unpaid_Orders: p.unpaidOrders,
        Gross_Volume_BDT: p.revenue,
        Collected_BDT: p.collectedAmount,
        Pending_BDT: p.pendingAmount,
        Failed_BDT: p.failedAmount,
        Refunded_BDT: p.refundedAmount,
        Share_Pct: p.sharePercent
      }));

    case 'order_status':
      return [...summary.statusBreakdown, ...summary.supplementalStatuses].map((s) => ({
        Status: s.label,
        Type: s.isSupplemental ? 'Lifecycle Flag' : 'Configured Status',
        Orders_Count: s.count,
        Distribution_Pct: s.percentage,
        Order_Value_BDT: s.revenue
      }));

    case 'delivery_performance':
      return summary.deliveryMetrics.courierPerformance.map((c) => ({
        Courier_Partner: c.courierName,
        Integration_Status: c.configured ? 'Configured' : 'Manual / Default',
        Total_Shipped: c.totalShipped,
        Delivered: c.delivered,
        In_Transit: c.inTransit,
        RTO_Returned: c.rtoCount,
        Failed_or_Cancelled: c.failedOrCancelled,
        Success_Rate_Pct: c.successRate,
        COD_Collected_BDT: c.codCollected,
        Avg_Delivery_Hours: c.avgDeliveryHours !== null ? c.avgDeliveryHours : 'N/A (Missing timestamps)'
      }));

    case 'customer_purchase':
      return summary.customerAnalytics.topCustomers.map((c) => ({
        Customer_ID: c.customerKey,
        Customer_Name: c.name,
        Phone_Masked: c.maskedPhone,
        City: c.city,
        Customer_Type: c.isReturning ? 'Returning' : 'New',
        Orders_Count: c.ordersCount,
        Total_Spend_BDT: c.totalSpent,
        Average_Order_Value_BDT: c.avgOrderValue,
        Last_Order_Date: c.lastOrderDate
      }));

    case 'cancellation_return': {
      const affected = orders.filter(
        (o) =>
          o.status === 'cancelled' ||
          Boolean(o.isReturned) ||
          Boolean(o.deliveryFailed) ||
          (Number(o.refundAmount) || 0) > 0
      );
      if (affected.length === 0) {
        return [
          {
            Order_ID: 'None',
            Date: summary.periodLabel,
            Customer: 'No cancellations or returns in selected range',
            Order_Status: '-',
            Returned: 'No',
            Delivery_Failed: 'No',
            Order_Total_BDT: 0,
            Refund_Amount_BDT: 0,
            Reason: '-'
          }
        ];
      }
      return affected.map((o) => ({
        Order_ID: o.id,
        Date: o.createdAt,
        Customer: o.customerName,
        Order_Status: o.status,
        Returned: o.isReturned ? 'Yes' : 'No',
        Delivery_Failed: o.deliveryFailed ? 'Yes' : 'No',
        Order_Total_BDT: o.total,
        Refund_Amount_BDT: o.refundAmount || (o.paymentStatus === 'paid' ? o.total : 0),
        Reason: o.returnReason || o.customerNotes || 'Customer / Courier cancellation'
      }));
    }
  }
}

function escapeCsvCell(value: string | number | undefined): string {
  const str = String(value ?? '');
  if (str.includes(',') || str.includes('"') || str.includes('\n')) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function exportAnalyticsReport(
  reportType: AnalyticsReportType,
  format: 'csv' | 'xlsx',
  summary: OrderAnalyticsSummary
): { filename: string; rowCount: number } {
  const rows = buildReportRows(reportType, summary);
  const dateSlug = `${toLocalDateKey(summary.periodStart)}_to_${toLocalDateKey(summary.periodEnd)}`;
  const baseName = `banglaxpress-${reportType.replace(/_/g, '-')}-${dateSlug}`;

  if (format === 'csv') {
    const headers = rows.length > 0 ? Object.keys(rows[0]) : ['Report', 'Period'];
    const csvLines = [
      headers.join(','),
      ...rows.map((r) => headers.map((h) => escapeCsvCell(r[h])).join(','))
    ];
    const blob = new Blob([csvLines.join('\n')], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${baseName}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    return { filename: `${baseName}.csv`, rowCount: rows.length };
  }

  // Real Excel .xlsx export via SheetJS
  const worksheet = XLSX.utils.json_to_sheet(rows);
  const workbook = XLSX.utils.book_new();
  const sheetTitle = ANALYTICS_REPORTS.find((r) => r.id === reportType)?.label.slice(0, 31) || 'Report';
  XLSX.utils.book_append_sheet(workbook, worksheet, sheetTitle);
  XLSX.writeFile(workbook, `${baseName}.xlsx`);
  return { filename: `${baseName}.xlsx`, rowCount: rows.length };
}

export type DashboardExportDataset =
  | 'overview'
  | 'daily_trends'
  | 'top_products'
  | 'payment_methods'
  | 'filtered_orders';

export interface DashboardExportPayload {
  filterMeta: {
    rangeSlug: string;
    rangeLabel: string;
    statusFilter: string;
    paymentFilter: string;
    productSource: 'orders' | 'catalog';
  };
  kpis: {
    totalOrders: number;
    activeOrdersCount: number;
    deliveredCount: number;
    netRevenue: number;
    grossValue: number;
    totalDiscounts: number;
    avgOrderValue: number;
    unitsSold: number;
    collectedAmount: number;
  };
  dailySeries: Array<{
    dateKey: string;
    fullDate: string;
    orders: number;
    revenue: number;
    grossRevenue: number;
    unitsSold: number;
  }>;
  topProducts: Array<{
    id: string;
    sku: string;
    name: string;
    category: string;
    unitsSold: number;
    revenue: number;
    orderCount: number;
  }>;
  paymentDistribution: Array<{
    name: string;
    orders: number;
    sharePercent: number;
    revenue: number;
    paidAmount: number;
    pendingAmount: number;
  }>;
  filteredOrders: Order[];
}

function triggerCsvDownload(csvContent: string, filename: string) {
  const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.setAttribute('download', filename);
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}

function rowsToCsvString(rows: Array<Record<string, string | number>>): string {
  if (rows.length === 0) return '';
  const headers = Object.keys(rows[0]);
  return [
    headers.join(','),
    ...rows.map((r) => headers.map((h) => escapeCsvCell(r[h])).join(','))
  ].join('\n');
}

function maskPhone(phone?: string): string {
  if (!phone) return '-';
  const cleaned = phone.trim();
  if (cleaned.length <= 4) return cleaned;
  return `${cleaned.slice(0, 3)}****${cleaned.slice(-4)}`;
}

export function exportDashboardReport(
  dataset: DashboardExportDataset,
  format: 'csv' | 'xlsx',
  payload: DashboardExportPayload
): { filename: string; rowCount: number } {
  const { filterMeta, kpis, dailySeries, topProducts, paymentDistribution, filteredOrders } = payload;

  const summaryRows: Array<Record<string, string | number>> = [
    { Metric: 'Generated At', Value: new Date().toLocaleString() },
    { Metric: 'Date Range Filter', Value: filterMeta.rangeLabel },
    { Metric: 'Order Status Filter', Value: filterMeta.statusFilter === 'all' ? 'All Statuses' : filterMeta.statusFilter },
    { Metric: 'Payment Method Filter', Value: filterMeta.paymentFilter === 'all' ? 'All Payment Methods' : filterMeta.paymentFilter.toUpperCase() },
    { Metric: 'Top Products Source', Value: filterMeta.productSource === 'orders' ? 'Filtered Orders' : 'Catalog Totals' },
    { Metric: 'Total Orders', Value: kpis.totalOrders },
    { Metric: 'Active (Non-Cancelled) Orders', Value: kpis.activeOrdersCount },
    { Metric: 'Delivered Orders', Value: kpis.deliveredCount },
    { Metric: 'Gross Order Value (BDT)', Value: kpis.grossValue },
    { Metric: 'Total Discounts (BDT)', Value: kpis.totalDiscounts },
    { Metric: 'Net Sales Revenue (BDT)', Value: kpis.netRevenue },
    { Metric: 'Average Order Value (BDT)', Value: kpis.avgOrderValue },
    { Metric: 'Total Units Sold', Value: kpis.unitsSold },
    { Metric: 'Collected Payments (BDT)', Value: kpis.collectedAmount }
  ];

  const dailyRows: Array<Record<string, string | number>> =
    dailySeries.length > 0
      ? dailySeries.map((pt) => ({
          Date: pt.dateKey,
          Day_Label: pt.fullDate,
          Daily_Orders: pt.orders,
          Units_Sold: pt.unitsSold,
          Gross_Value_BDT: pt.grossRevenue,
          Net_Revenue_BDT: pt.revenue
        }))
      : [
          {
            Date: filterMeta.rangeLabel,
            Day_Label: 'No daily records matching selected filters',
            Daily_Orders: 0,
            Units_Sold: 0,
            Gross_Value_BDT: 0,
            Net_Revenue_BDT: 0
          }
        ];

  const productRows: Array<Record<string, string | number>> =
    topProducts.length > 0
      ? topProducts.map((p, index) => ({
          Rank: index + 1,
          SKU: p.sku,
          Product_Name: p.name,
          Category: p.category,
          Source: filterMeta.productSource === 'orders' ? 'Filtered Orders' : 'Catalog Totals',
          Units_Sold: p.unitsSold,
          Orders_Count: p.orderCount,
          Revenue_BDT: p.revenue
        }))
      : [
          {
            Rank: '-',
            SKU: '-',
            Product_Name: 'No product sales matching selected filters',
            Category: '-',
            Source: filterMeta.productSource === 'orders' ? 'Filtered Orders' : 'Catalog Totals',
            Units_Sold: 0,
            Orders_Count: 0,
            Revenue_BDT: 0
          }
        ];

  const paymentRows: Array<Record<string, string | number>> =
    paymentDistribution.length > 0
      ? paymentDistribution.map((pm) => ({
          Payment_Method: pm.name,
          Orders_Count: pm.orders,
          Revenue_Share_Pct: pm.sharePercent,
          Total_Volume_BDT: pm.revenue,
          Paid_Collected_BDT: pm.paidAmount,
          Pending_Unpaid_BDT: pm.pendingAmount
        }))
      : [
          {
            Payment_Method: 'No payment records matching selected filters',
            Orders_Count: 0,
            Revenue_Share_Pct: 0,
            Total_Volume_BDT: 0,
            Paid_Collected_BDT: 0,
            Pending_Unpaid_BDT: 0
          }
        ];

  const orderRows: Array<Record<string, string | number>> =
    filteredOrders.length > 0
      ? filteredOrders.map((o) => ({
          Order_ID: o.id,
          Created_At: o.createdAt,
          Customer_Name: o.customerName,
          Phone: maskPhone(o.phone),
          District: o.district || o.cityDivision || '-',
          Items_Count: o.items.reduce((sum, item) => sum + (Number(item.quantity) || 0), 0),
          Payment_Method: o.paymentMethod.toUpperCase(),
          Payment_Status: o.paymentStatus,
          Order_Status: o.status,
          Subtotal_BDT: Number(o.subtotal) || 0,
          Discounts_BDT: (Number(o.discount) || 0) + (Number(o.bulkDiscount) || 0),
          Delivery_Charge_BDT: Number(o.deliveryCharge) || 0,
          Total_BDT: Number(o.total) || 0
        }))
      : [
          {
            Order_ID: 'None',
            Created_At: filterMeta.rangeLabel,
            Customer_Name: 'No orders matching selected filters',
            Phone: '-',
            City: '-',
            Items_Count: 0,
            Payment_Method: '-',
            Payment_Status: '-',
            Order_Status: '-',
            Subtotal_BDT: 0,
            Discounts_BDT: 0,
            Delivery_Charge_BDT: 0,
            Total_BDT: 0
          }
        ];

  const statusSlug = filterMeta.statusFilter === 'all' ? 'all-status' : filterMeta.statusFilter;
  const paymentSlug = filterMeta.paymentFilter === 'all' ? 'all-pay' : filterMeta.paymentFilter;
  const dateTag = toLocalDateKey(new Date());
  const baseName = `banglaxpress-${dataset.replace(/_/g, '-')}-${filterMeta.rangeSlug}-${statusSlug}-${paymentSlug}-${dateTag}`;

  if (format === 'csv') {
    if (dataset === 'overview') {
      const sections = [
        `SECTION: DASHBOARD SUMMARY & ACTIVE FILTERS\n${rowsToCsvString(summaryRows)}`,
        `SECTION: DAILY ORDER VOLUME & REVENUE TRENDS\n${rowsToCsvString(dailyRows)}`,
        `SECTION: TOP-SELLING PRODUCTS\n${rowsToCsvString(productRows)}`,
        `SECTION: PAYMENT METHOD DISTRIBUTION\n${rowsToCsvString(paymentRows)}`,
        `SECTION: FILTERED ORDERS\n${rowsToCsvString(orderRows)}`
      ];
      const filename = `${baseName}.csv`;
      triggerCsvDownload(sections.join('\n\n'), filename);
      const totalCount =
        dailySeries.length + topProducts.length + paymentDistribution.length + filteredOrders.length;
      return { filename, rowCount: totalCount || summaryRows.length };
    }

    const singleRows =
      dataset === 'daily_trends'
        ? dailyRows
        : dataset === 'top_products'
        ? productRows
        : dataset === 'payment_methods'
        ? paymentRows
        : orderRows;

    const filterBanner = [
      `# BanglaXpress Analytics Export (${dataset.replace(/_/g, ' ')})`,
      `# Date Range: ${filterMeta.rangeLabel} | Order Status: ${filterMeta.statusFilter} | Payment Method: ${filterMeta.paymentFilter}`
    ].join('\n');

    const filename = `${baseName}.csv`;
    triggerCsvDownload(`${filterBanner}\n${rowsToCsvString(singleRows)}`, filename);
    return { filename, rowCount: singleRows.length };
  }

  // Excel (.xlsx) Export via SheetJS
  const workbook = XLSX.utils.book_new();
  if (dataset === 'overview') {
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), 'Summary & Filters');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(dailyRows), 'Daily Trends');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(productRows), 'Top Products');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(paymentRows), 'Payment Methods');
    XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(orderRows), 'Filtered Orders');
    const filename = `${baseName}.xlsx`;
    XLSX.writeFile(workbook, filename);
    const totalCount =
      dailySeries.length + topProducts.length + paymentDistribution.length + filteredOrders.length;
    return { filename, rowCount: totalCount || summaryRows.length };
  }

  const singleConfig =
    dataset === 'daily_trends'
      ? { rows: dailyRows, sheet: 'Daily Trends' }
      : dataset === 'top_products'
      ? { rows: productRows, sheet: 'Top Products' }
      : dataset === 'payment_methods'
      ? { rows: paymentRows, sheet: 'Payment Methods' }
      : { rows: orderRows, sheet: 'Filtered Orders' };

  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(singleConfig.rows), singleConfig.sheet);
  XLSX.utils.book_append_sheet(workbook, XLSX.utils.json_to_sheet(summaryRows), 'Applied Filters');
  const filename = `${baseName}.xlsx`;
  XLSX.writeFile(workbook, filename);
  return { filename, rowCount: singleConfig.rows.length };
}

