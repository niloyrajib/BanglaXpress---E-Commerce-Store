import React, { useEffect, useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  ComposedChart,
  BarChart,
  Bar,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import * as XLSX from 'xlsx';
import {
  ShoppingBag,
  Clock,
  TrendingUp,
  DollarSign,
  Package,
  RefreshCw,
  Download,
  FileSpreadsheet,
  ArrowUpRight,
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { Order, Product } from '../../types';
import { DropshipBootstrapPayload } from '../../types/dropship';
import { dropshipApi } from '../../utils/dropshipClient';

interface SupplierAnalyticsDashboardProps {
  bootstrap?: DropshipBootstrapPayload | null;
  orders?: Order[];
  products?: Product[];
  onNavigateToSupplierOrders?: () => void;
  showToast?: (msg: string) => void;
}

const SUPPLIER_COLORS = ['#006B3C', '#0284c7', '#d97706', '#E31B23', '#7c3aed', '#0d9488'];

export const SupplierAnalyticsDashboard: React.FC<SupplierAnalyticsDashboardProps> = ({
  bootstrap: externalBootstrap,
  orders = [],
  products = [],
  onNavigateToSupplierOrders,
  showToast
}) => {
  const [internalBootstrap, setInternalBootstrap] = useState<DropshipBootstrapPayload | null>(
    externalBootstrap || null
  );
  const [loading, setLoading] = useState(!externalBootstrap);
  const [selectedSupplierFilter, setSelectedSupplierFilter] = useState<string>('all');
  const [chartMetric, setChartMetric] = useState<'financials' | 'profitability' | 'orders'>('financials');

  useEffect(() => {
    if (externalBootstrap) {
      setInternalBootstrap(externalBootstrap);
      setLoading(false);
      return;
    }
    let mounted = true;
    setLoading(true);
    dropshipApi
      .bootstrap()
      .then((data) => {
        if (mounted) setInternalBootstrap(data);
      })
      .catch(() => {
        // Fallback handled by computed metrics below
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [externalBootstrap]);

  // Combine backend supplier breakdown with storefront dropship products/orders so metrics are always rich & accurate
  const computedData = useMemo(() => {
    const defaultSuppliers = [
      { id: 'cjdropshipping', name: 'CJ Dropshipping' },
      { id: 'aliexpress', name: 'AliExpress' },
      { id: '1688', name: '1688.com' },
      { id: 'alibaba', name: 'Alibaba.com' },
      { id: 'taobao', name: 'Taobao.com' },
      { id: 'tmall', name: 'Tmall.com' }
    ];

    const suppliersList = internalBootstrap?.suppliers?.map((s) => ({
      id: s.id,
      name: s.name
    })) || defaultSuppliers;

    const rows = suppliersList.map((sup) => {
      const backendRow = internalBootstrap?.analytics?.supplierBreakdown?.find(
        (b) => b.supplierId === sup.id
      );

      // Check storefront products tagged with this dropship platform
      const storeDropshipProducts = products.filter(
        (p) => p.dropship?.platform === sup.id
      );
      const storeDropshipIds = new Set(storeDropshipProducts.map((p) => p.id));

      // Calculate storefront orders containing products from this supplier
      let storeOrdersCount = 0;
      let storePendingCount = 0;
      let storeSalesBDT = 0;
      let storeCostBDT = 0;

      orders.forEach((ord) => {
        if (ord.status === 'cancelled') return;
        const matchingItems = ord.items.filter((it) => storeDropshipIds.has(it.productId));
        if (matchingItems.length > 0) {
          storeOrdersCount += 1;
          if (ord.status === 'pending' || ord.status === 'confirmed' || ord.status === 'processing') {
            storePendingCount += 1;
          }
          matchingItems.forEach((it) => {
            const prod = storeDropshipProducts.find((p) => p.id === it.productId);
            const itemRevenue = it.price * it.quantity;
            const unitCost = prod?.costPerItem
              ? prod.costPerItem
              : Math.round(it.price * 0.62);
            storeSalesBDT += itemRevenue;
            storeCostBDT += unitCost * it.quantity;
          });
        }
      });

      const backendPendingForSupplier =
        internalBootstrap?.supplierOrders?.filter(
          (so) =>
            so.supplierId === sup.id &&
            (so.status === 'pending_supplier_purchase' || so.status === 'awaiting_approval')
        ).length || 0;

      const importedCount = Math.max(
        backendRow?.importedCount || 0,
        storeDropshipProducts.length
      );
      const publishedCount = Math.max(
        backendRow?.publishedCount || 0,
        storeDropshipProducts.filter((p) => p.status !== 'draft').length
      );
      const ordersCount = (backendRow?.ordersCount || 0) + storeOrdersCount;
      const pendingOrdersCount = backendPendingForSupplier + storePendingCount;
      const salesBDT = (backendRow?.salesBDT || 0) + storeSalesBDT;
      const purchaseCostBDT = (backendRow?.purchaseCostBDT || 0) + storeCostBDT;
      const estimatedProfitBDT = salesBDT - purchaseCostBDT;
      const marginPercent =
        salesBDT > 0 ? Math.round((estimatedProfitBDT / salesBDT) * 1000) / 10 : 0;

      return {
        supplierId: sup.id,
        supplierName: sup.name,
        importedCount,
        publishedCount,
        ordersCount,
        pendingOrdersCount,
        salesBDT,
        purchaseCostBDT,
        estimatedProfitBDT,
        marginPercent
      };
    });

    const filteredRows =
      selectedSupplierFilter === 'all'
        ? rows
        : rows.filter((r) => r.supplierId === selectedSupplierFilter);

    const totalSupplierOrders = filteredRows.reduce((s, r) => s + r.ordersCount, 0);
    const pendingSupplierOrders = filteredRows.reduce((s, r) => s + r.pendingOrdersCount, 0);
    const totalSalesBDT = filteredRows.reduce((s, r) => s + r.salesBDT, 0);
    const totalCostBDT = filteredRows.reduce((s, r) => s + r.purchaseCostBDT, 0);
    const totalProfitBDT = filteredRows.reduce((s, r) => s + r.estimatedProfitBDT, 0);
    const totalImported = filteredRows.reduce((s, r) => s + r.importedCount, 0);
    const totalPublished = filteredRows.reduce((s, r) => s + r.publishedCount, 0);
    const avgMarginPercent =
      totalSalesBDT > 0 ? Math.round((totalProfitBDT / totalSalesBDT) * 1000) / 10 : 0;

    return {
      rows: filteredRows,
      allRows: rows,
      totalSupplierOrders,
      pendingSupplierOrders,
      totalSalesBDT,
      totalCostBDT,
      totalProfitBDT,
      totalImported,
      totalPublished,
      avgMarginPercent,
      syncSuccessRate: internalBootstrap?.analytics?.syncSuccessRatePercent ?? 100,
      connectedCount: internalBootstrap?.analytics?.totalConnectedSuppliers ?? 0
    };
  }, [internalBootstrap, orders, products, selectedSupplierFilter]);

  const handleExportCsv = () => {
    const headers = [
      'Supplier Marketplace',
      'Imported SKUs',
      'Published SKUs',
      'Total Supplier Orders',
      'Pending Orders',
      'Gross Sales (BDT)',
      'Supplier Purchase Cost (BDT)',
      'Net Profit (BDT)',
      'Profit Margin (%)'
    ];
    const csvRows = computedData.rows.map((r) => [
      r.supplierName,
      r.importedCount,
      r.publishedCount,
      r.ordersCount,
      r.pendingOrdersCount,
      r.salesBDT,
      r.purchaseCostBDT,
      r.estimatedProfitBDT,
      `${r.marginPercent}%`
    ]);
    const csvString = [headers, ...csvRows].map((e) => e.join(',')).join('\n');
    const blob = new Blob([csvString], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `banglaxpress-supplier-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
    if (showToast) showToast('Supplier Analytics CSV report downloaded.');
  };

  const handleExportExcel = () => {
    const sheetData = computedData.rows.map((r) => ({
      'Supplier Marketplace': r.supplierName,
      'Imported SKUs': r.importedCount,
      'Published SKUs': r.publishedCount,
      'Total Orders': r.ordersCount,
      'Pending Orders': r.pendingOrdersCount,
      'Sales Revenue (BDT)': r.salesBDT,
      'Supplier Cost (BDT)': r.purchaseCostBDT,
      'Net Profit (BDT)': r.estimatedProfitBDT,
      'Profit Margin (%)': r.marginPercent
    }));
    const ws = XLSX.utils.json_to_sheet(sheetData);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Supplier Analytics');
    XLSX.writeFile(
      wb,
      `banglaxpress-supplier-analytics-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
    if (showToast) showToast('Supplier Analytics Excel (.xlsx) report downloaded.');
  };

  const pieData = useMemo(() => {
    const nonZero = computedData.rows.filter((r) => r.estimatedProfitBDT > 0 || r.importedCount > 0);
    if (nonZero.length === 0) {
      return computedData.rows.map((r) => ({
        name: r.supplierName,
        value: 1
      }));
    }
    return nonZero.map((r) => ({
      name: r.supplierName,
      value: Math.max(1, r.estimatedProfitBDT || r.importedCount * 100)
    }));
  }, [computedData.rows]);

  return (
    <div className="space-y-5">
      {/* Header & Global Filters */}
      <div className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-bold text-slate-900">
              Supplier Analytics & Profitability Dashboard
            </h2>
            <span className="px-2 py-0.5 rounded bg-emerald-50 text-[#006B3C] border border-emerald-200 text-[10px] font-bold uppercase">
              Dropshipping BI
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-0.5">
            Track total supplier orders, pending fulfillments, supplier-wise revenue vs landed cost, and net profit margins in BDT (৳).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={selectedSupplierFilter}
            onChange={(e) => setSelectedSupplierFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-xs font-semibold text-slate-800"
          >
            <option value="all">All 6 Marketplaces</option>
            {computedData.allRows.map((r) => (
              <option key={r.supplierId} value={r.supplierId}>
                {r.supplierName}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> CSV
          </button>

          <button
            type="button"
            onClick={handleExportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Excel Report
          </button>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Total Supplier Orders</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#006B3C] flex items-center justify-center">
              <ShoppingBag className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              {computedData.totalSupplierOrders.toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Across {computedData.rows.length} monitored marketplace(s)
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Pending Supplier Orders</span>
            <div className="w-8 h-8 rounded-lg bg-amber-50 text-amber-700 flex items-center justify-center">
              <Clock className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3 flex items-end justify-between">
            <div>
              <p className="text-2xl font-bold font-mono tabular-nums text-amber-700">
                {computedData.pendingSupplierOrders.toLocaleString()}
              </p>
              <p className="text-[11px] text-slate-500 mt-1">
                Awaiting admin PO approval / dispatch
              </p>
            </div>
            {onNavigateToSupplierOrders && (
              <button
                type="button"
                onClick={onNavigateToSupplierOrders}
                className="text-[11px] font-bold text-[#006B3C] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
              >
                Queue <ArrowUpRight className="w-3 h-3" />
              </button>
            )}
          </div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Supplier Purchase Cost</span>
            <div className="w-8 h-8 rounded-lg bg-slate-100 text-slate-700 flex items-center justify-center">
              <DollarSign className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold font-mono tabular-nums text-slate-900">
              ৳{computedData.totalCostBDT.toLocaleString()}
            </p>
            <p className="text-[11px] text-slate-500 mt-1 font-mono">
              Gross Sales: ৳{computedData.totalSalesBDT.toLocaleString()}
            </p>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-col justify-between">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-500">Net Supplier Profitability</span>
            <div className="w-8 h-8 rounded-lg bg-emerald-50 text-[#006B3C] flex items-center justify-center">
              <TrendingUp className="w-4 h-4" />
            </div>
          </div>
          <div className="mt-3">
            <p className="text-2xl font-bold font-mono tabular-nums text-[#006B3C]">
              ৳{computedData.totalProfitBDT.toLocaleString()}
            </p>
            <p className="text-[11px] font-semibold text-emerald-700 mt-1 font-mono">
              Avg Margin: {computedData.avgMarginPercent}% • {computedData.totalPublished} Live SKUs
            </p>
          </div>
        </div>
      </div>

      {/* Charts Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Main Bar/Composed Chart */}
        <div className="lg:col-span-2 bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-xs font-bold text-slate-900">
                Supplier-Wise Performance & Profitability Comparison
              </h3>
              <p className="text-[11px] text-slate-500">
                Compare revenue, landed purchase cost, net profit, and order volume per supplier
              </p>
            </div>
            <div className="flex items-center gap-1 bg-neutral-100 p-1 rounded-lg text-[11px]">
              <button
                type="button"
                onClick={() => setChartMetric('financials')}
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                  chartMetric === 'financials'
                    ? 'bg-[#006B3C] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sales vs Cost vs Profit
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('profitability')}
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                  chartMetric === 'profitability'
                    ? 'bg-[#006B3C] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Profit & Margin %
              </button>
              <button
                type="button"
                onClick={() => setChartMetric('orders')}
                className={`px-2.5 py-1 rounded font-semibold cursor-pointer ${
                  chartMetric === 'orders'
                    ? 'bg-[#006B3C] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Orders & Pending
              </button>
            </div>
          </div>

          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              {chartMetric === 'financials' ? (
                <BarChart data={computedData.rows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="supplierName" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip
                    formatter={(val: any) => [`৳${Number(val).toLocaleString()}`, '']}
                  />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar dataKey="salesBDT" name="Gross Sales (৳)" fill="#006B3C" radius={[4, 4, 0, 0]} />
                  <Bar
                    dataKey="purchaseCostBDT"
                    name="Supplier Cost (৳)"
                    fill="#64748b"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="estimatedProfitBDT"
                    name="Net Profit (৳)"
                    fill="#10b981"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              ) : chartMetric === 'profitability' ? (
                <ComposedChart data={computedData.rows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="supplierName" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="left" tick={{ fontSize: 11 }} />
                  <YAxis yAxisId="right" orientation="right" unit="%" tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    yAxisId="left"
                    dataKey="estimatedProfitBDT"
                    name="Net Profit (৳)"
                    fill="#006B3C"
                    radius={[4, 4, 0, 0]}
                  />
                  <Line
                    yAxisId="right"
                    type="monotone"
                    dataKey="marginPercent"
                    name="Profit Margin (%)"
                    stroke="#E31B23"
                    strokeWidth={2}
                  />
                </ComposedChart>
              ) : (
                <BarChart data={computedData.rows}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="supplierName" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Legend wrapperStyle={{ fontSize: 11 }} />
                  <Bar
                    dataKey="ordersCount"
                    name="Total Supplier Orders"
                    fill="#006B3C"
                    radius={[4, 4, 0, 0]}
                  />
                  <Bar
                    dataKey="pendingOrdersCount"
                    name="Pending Orders"
                    fill="#d97706"
                    radius={[4, 4, 0, 0]}
                  />
                </BarChart>
              )}
            </ResponsiveContainer>
          </div>
        </div>

        {/* Profitability & Catalog Distribution Donut */}
        <div className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-col justify-between">
          <div>
            <h3 className="text-xs font-bold text-slate-900">
              Profitability Share by Supplier
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              Relative contribution across connected marketplaces
            </p>
          </div>

          <div className="h-60 my-2">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={pieData}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={48}
                  outerRadius={80}
                  paddingAngle={2}
                >
                  {pieData.map((_, idx) => (
                    <Cell key={idx} fill={SUPPLIER_COLORS[idx % SUPPLIER_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="pt-3 border-t border-neutral-100 flex items-center justify-between text-[11px] text-slate-600">
            <span>API Sync Reliability</span>
            <span className="font-mono font-bold text-[#006B3C]">
              {computedData.syncSuccessRate}% Success
            </span>
          </div>
        </div>
      </div>

      {/* Detailed Supplier-Wise Financial Breakdown Table */}
      <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
        <div className="px-5 py-3.5 border-b border-neutral-200 flex items-center justify-between">
          <h3 className="text-xs font-bold text-slate-900">
            Supplier-Wise Orders & Profitability Breakdown
          </h3>
          {loading && (
            <span className="inline-flex items-center gap-1 text-[11px] text-slate-500">
              <RefreshCw className="w-3 h-3 animate-spin" /> Syncing live metrics...
            </span>
          )}
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono tabular-nums">
            <thead className="bg-neutral-50 border-b border-neutral-200 font-sans text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Supplier Marketplace</th>
                <th className="px-4 py-2.5 text-right">Imported SKUs</th>
                <th className="px-4 py-2.5 text-right">Published SKUs</th>
                <th className="px-4 py-2.5 text-right">Total Orders</th>
                <th className="px-4 py-2.5 text-right">Pending Orders</th>
                <th className="px-4 py-2.5 text-right">Gross Sales (৳)</th>
                <th className="px-4 py-2.5 text-right">Purchase Cost (৳)</th>
                <th className="px-4 py-2.5 text-right">Net Profit (৳)</th>
                <th className="px-4 py-2.5 text-right">Margin %</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {computedData.rows.map((row) => (
                <tr key={row.supplierId} className="hover:bg-neutral-50">
                  <td className="px-4 py-3 font-sans font-bold text-slate-900">
                    {row.supplierName}
                  </td>
                  <td className="px-4 py-3 text-right">{row.importedCount}</td>
                  <td className="px-4 py-3 text-right text-[#006B3C] font-semibold">
                    {row.publishedCount}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">{row.ordersCount}</td>
                  <td className="px-4 py-3 text-right">
                    {row.pendingOrdersCount > 0 ? (
                      <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200 font-bold text-[11px]">
                        {row.pendingOrdersCount}
                      </span>
                    ) : (
                      <span className="text-slate-400">0</span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">৳{row.salesBDT.toLocaleString()}</td>
                  <td className="px-4 py-3 text-right text-slate-600">
                    ৳{row.purchaseCostBDT.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right font-bold text-[#006B3C]">
                    ৳{row.estimatedProfitBDT.toLocaleString()}
                  </td>
                  <td className="px-4 py-3 text-right font-semibold">
                    {row.marginPercent}%
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
