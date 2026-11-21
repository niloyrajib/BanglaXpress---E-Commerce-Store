import React, { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Legend,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import * as XLSX from 'xlsx';
import {
  Plug,
  Package,
  AlertTriangle,
  ShoppingCart,
  TrendingUp,
  Download,
  FileSpreadsheet,
  ArrowRight,
  CheckCircle2,
  XCircle,
  RefreshCw,
  Sliders,
  Unplug
} from 'lucide-react';
import { DropshipBootstrapPayload } from '../../../types/dropship';
import { dropshipApi } from '../../../utils/dropshipClient';

export type DropshipSubmenuTab =
  | 'dropship_dashboard'
  | 'dropship_connect'
  | 'dropship_cj'
  | 'dropship_aliexpress'
  | 'dropship_import'
  | 'dropship_products'
  | 'dropship_sync'
  | 'dropship_orders'
  | 'dropship_tracking'
  | 'dropship_analytics'
  | 'dropship_history'
  | 'dropship_settings';

// =========================================================================
// 1. SUPPLIER DASHBOARD VIEW
// =========================================================================
interface DashboardProps {
  bootstrap: DropshipBootstrapPayload;
  onNavigateSubmenu: (tab: DropshipSubmenuTab) => void;
  onBootstrapUpdate?: (next: DropshipBootstrapPayload) => void;
  showToast?: (msg: string) => void;
}

export const SupplierDashboardView: React.FC<DashboardProps> = ({
  bootstrap,
  onNavigateSubmenu,
  onBootstrapUpdate,
  showToast
}) => {
  const { analytics } = bootstrap;
  const [busySupplier, setBusySupplier] = useState<string | null>(null);

  const draftCount = bootstrap.importedProducts.filter((p) => p.approvalStatus === 'draft').length;
  const pendingApprovalCount = bootstrap.importedProducts.filter(
    (p) => p.approvalStatus === 'pending_approval'
  ).length;

  const syncErrorsCount = useMemo(() => {
    const prodSyncErrors = bootstrap.importedProducts.filter(
      (p) => p.syncStatus === 'sync_error'
    ).length;
    const failedRuns = bootstrap.syncLogs.filter((l) => l.status === 'failed').length;
    return prodSyncErrors + failedRuns;
  }, [bootstrap.importedProducts, bootstrap.syncLogs]);

  const cjConn = bootstrap.connections.find((c) => c.supplierId === 'cjdropshipping')!;
  const aeConn = bootstrap.connections.find((c) => c.supplierId === 'aliexpress')!;
  const cjCred = bootstrap.credentials.find((c) => c.supplierId === 'cjdropshipping');
  const aeCred = bootstrap.credentials.find((c) => c.supplierId === 'aliexpress');

  const handleTest = async (supplierId: 'cjdropshipping' | 'aliexpress', label: string) => {
    setBusySupplier(`test_${supplierId}`);
    try {
      const res = await dropshipApi.testConnection(supplierId);
      if (onBootstrapUpdate) onBootstrapUpdate(res.bootstrap);
      if (showToast) showToast(`${label}: ${res.testResult.message}`);
    } catch (err: any) {
      if (showToast) showToast(err?.message || `Failed to test ${label}`);
    } finally {
      setBusySupplier(null);
    }
  };

  const handleSync = async (supplierId: 'cjdropshipping' | 'aliexpress', label: string) => {
    setBusySupplier(`sync_${supplierId}`);
    try {
      const res = await dropshipApi.runSyncNow(supplierId);
      if (onBootstrapUpdate) onBootstrapUpdate(res.bootstrap);
      if (showToast) showToast(`${label} Sync: ${res.syncLog.message}`);
    } catch (err: any) {
      if (showToast) showToast(err?.message || `Failed to synchronize ${label}`);
    } finally {
      setBusySupplier(null);
    }
  };

  const handleDisconnect = async (supplierId: 'cjdropshipping' | 'aliexpress', label: string) => {
    setBusySupplier(`disc_${supplierId}`);
    try {
      const res = await dropshipApi.disconnectSupplier(supplierId, false);
      if (onBootstrapUpdate) onBootstrapUpdate(res.bootstrap);
      if (showToast) showToast(`${label} marked disconnected.`);
    } catch (err: any) {
      if (showToast) showToast(err?.message || `Failed to disconnect ${label}`);
    } finally {
      setBusySupplier(null);
    }
  };

  return (
    <div className="space-y-5">
      {/* PRIMARY BANGLAXPRESS – SUPPLIER DASHBOARD CARD (CJ DROPSHIPPING & ALIEXPRESS) */}
      <div className="bg-white rounded-2xl border border-neutral-200 p-6 shadow-2xs space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-lg font-bold text-slate-900">
            BanglaXpress – Supplier Dashboard
          </h2>
          <span className="text-xs text-slate-500 font-mono">
            Real-time database & upstream API telemetry
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Card 1: CJ Dropshipping */}
          <div className="space-y-3">
            <div
              onClick={() => onNavigateSubmenu('dropship_cj')}
              className="h-44 rounded-2xl border border-neutral-200 bg-white shadow-xs flex items-center justify-center cursor-pointer hover:border-[#FF6600]/50 transition-all group"
            >
              <div className="w-28 h-28 rounded-md bg-[#FF6600] flex items-center justify-center shadow-xs group-hover:scale-105 transition-transform">
                <span className="text-white font-serif italic font-black text-5xl tracking-tighter select-none">
                  CJ
                </span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">CJ Dropshipping</h3>
                <button
                  type="button"
                  onClick={() => onNavigateSubmenu('dropship_cj')}
                  className="text-xs font-bold text-[#006B3C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Open CJ Workspace <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div>
                {cjConn.connectionStatus === 'connected' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-[#006B3C]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                  </span>
                ) : cjCred?.hasApiKey || cjConn.authStatus === 'api_key_configured' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-[#006B3C]">
                    Credential configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-neutral-100 text-slate-600">
                    Credentials required
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-600">
                {cjConn.connectionStatus === 'connected'
                  ? `Authenticated (${cjConn.accountTier || 'CJ Open API 2.0'}) • ${cjConn.importedProductsCount} imported • ${cjConn.activeProductsCount} active`
                  : cjConn.lastError
                  ? cjConn.lastError
                  : 'Awaiting live authentication test'}
              </p>

              <div className="text-[11px] text-slate-500 font-mono flex flex-wrap gap-x-3 gap-y-1 pt-1">
                <span>Auth: {cjConn.authStatus}</span>
                <span>•</span>
                <span>API Scope: Full Catalog, Stock & Orders</span>
                <span>•</span>
                <span>
                  Last Sync:{' '}
                  {cjConn.lastSyncAt ? new Date(cjConn.lastSyncAt).toLocaleTimeString() : 'Never'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-2">
                <button
                  type="button"
                  disabled={busySupplier === 'test_cjdropshipping'}
                  onClick={() => handleTest('cjdropshipping', 'CJ Dropshipping')}
                  className="px-2.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Plug className="w-3 h-3" />
                  {busySupplier === 'test_cjdropshipping' ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  disabled={busySupplier === 'sync_cjdropshipping'}
                  onClick={() => handleSync('cjdropshipping', 'CJ Dropshipping')}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${busySupplier === 'sync_cjdropshipping' ? 'animate-spin' : ''}`}
                  />
                  Synchronize
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSubmenu('dropship_connect')}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sliders className="w-3 h-3" />
                  Configure
                </button>
                <button
                  type="button"
                  disabled={busySupplier === 'disc_cjdropshipping'}
                  onClick={() => handleDisconnect('cjdropshipping', 'CJ Dropshipping')}
                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Unplug className="w-3 h-3" />
                  Disconnect
                </button>
              </div>
            </div>
          </div>

          {/* Card 2: AliExpress */}
          <div className="space-y-3">
            <div
              onClick={() => onNavigateSubmenu('dropship_aliexpress')}
              className="h-44 rounded-2xl border border-neutral-200 bg-white shadow-xs flex items-center justify-center cursor-pointer hover:border-[#E31B23]/50 transition-all group"
            >
              <div className="flex items-baseline select-none group-hover:scale-105 transition-transform">
                <span className="font-sans font-extrabold text-4xl tracking-tight text-[#F59E0B]">
                  Ali
                </span>
                <span className="font-sans font-extrabold text-4xl tracking-tight text-[#E31B23]">
                  Express
                </span>
                <span className="text-[10px] font-bold text-[#E31B23] ml-0.5 align-top">TM</span>
              </div>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-slate-900">AliExpress</h3>
                <button
                  type="button"
                  onClick={() => onNavigateSubmenu('dropship_aliexpress')}
                  className="text-xs font-bold text-[#006B3C] hover:underline inline-flex items-center gap-1 cursor-pointer"
                >
                  Open AliExpress Workspace <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              <div>
                {aeConn.connectionStatus === 'connected' ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-[#006B3C]">
                    <CheckCircle2 className="w-3.5 h-3.5" /> Connected
                  </span>
                ) : aeCred?.hasApiKey && aeCred?.hasAppSecret ? (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-emerald-100 text-[#006B3C]">
                    Credentials configured
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold bg-neutral-100 text-slate-600">
                    Credentials required
                  </span>
                )}
              </div>

              <p className="text-xs text-slate-600">
                {aeConn.connectionStatus === 'connected'
                  ? `Authenticated (${aeConn.accountTier || 'AliExpress Open Platform'})`
                  : aeConn.lastError
                  ? aeConn.lastError
                  : 'Awaiting live authentication test'}
              </p>

              <div className="text-[11px] text-slate-500 font-mono flex flex-wrap gap-x-3 gap-y-1 pt-1">
                <span>Auth: {aeConn.authStatus}</span>
                <span>•</span>
                <span>
                  API Permission:{' '}
                  {aeCred?.hasAccessToken
                    ? 'App Key + Secret + OAuth Session'
                    : 'App Key + Secret Configured (OAuth Session Optional)'}
                </span>
                <span>•</span>
                <span>
                  Last Sync:{' '}
                  {aeConn.lastSyncAt ? new Date(aeConn.lastSyncAt).toLocaleTimeString() : 'Never'}
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5 pt-2">
                <button
                  type="button"
                  disabled={busySupplier === 'test_aliexpress'}
                  onClick={() => handleTest('aliexpress', 'AliExpress')}
                  className="px-2.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Plug className="w-3 h-3" />
                  {busySupplier === 'test_aliexpress' ? 'Testing...' : 'Test Connection'}
                </button>
                <button
                  type="button"
                  disabled={busySupplier === 'sync_aliexpress'}
                  onClick={() => handleSync('aliexpress', 'AliExpress')}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <RefreshCw
                    className={`w-3 h-3 ${busySupplier === 'sync_aliexpress' ? 'animate-spin' : ''}`}
                  />
                  Synchronize
                </button>
                <button
                  type="button"
                  onClick={() => onNavigateSubmenu('dropship_connect')}
                  className="px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
                >
                  <Sliders className="w-3 h-3" />
                  Configure
                </button>
                <button
                  type="button"
                  disabled={busySupplier === 'disc_aliexpress'}
                  onClick={() => handleDisconnect('aliexpress', 'AliExpress')}
                  className="px-2.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                >
                  <Unplug className="w-3 h-3" />
                  Disconnect
                </button>
              </div>
            </div>
          </div>
        </div>

        {/* Supplier Management Live Database Counts */}
        <div className="pt-5 border-t border-neutral-200 space-y-3">
          <h3 className="text-sm font-bold text-slate-900">Supplier management</h3>
          <div className="divide-y divide-neutral-100 text-xs">
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-600">Imported Products</span>
              <span className="font-bold font-mono text-slate-900">
                {analytics.totalImportedProducts} ({analytics.activePublishedProducts} published,{' '}
                {draftCount} draft)
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-600">Pending Supplier Orders</span>
              <span className="font-bold font-mono text-slate-900">
                {analytics.pendingSupplierOrders} awaiting purchase ({analytics.totalDropshippingOrders}{' '}
                total)
              </span>
            </div>
            <div className="py-2.5 flex items-center justify-between">
              <span className="text-slate-600">Synchronization Errors</span>
              <span
                className={`font-bold font-mono ${
                  syncErrorsCount > 0 ? 'text-[#E31B23]' : 'text-[#006B3C]'
                }`}
              >
                {syncErrorsCount} errors (Sync success: {analytics.syncSuccessRatePercent}%)
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* Summary KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white rounded-xl border border-neutral-200 p-4">
          <span className="text-[11px] font-semibold text-slate-500">Connected Suppliers</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {analytics.totalConnectedSuppliers} / {bootstrap.suppliers.length}
          </p>
          <p className="text-[11px] text-[#006B3C] font-semibold mt-1">
            Sync Success: {analytics.syncSuccessRatePercent}%
          </p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4">
          <span className="text-[11px] font-semibold text-slate-500">Imported Catalog</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {analytics.totalImportedProducts}
          </p>
          <p className="text-[11px] text-slate-500 mt-1">
            {analytics.activePublishedProducts} Published • {draftCount} Draft • {pendingApprovalCount} Pending
          </p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4">
          <span className="text-[11px] font-semibold text-slate-500">Dropshipping Orders</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-slate-900 mt-1">
            {analytics.totalDropshippingOrders}
          </p>
          <p className="text-[11px] text-amber-700 font-semibold mt-1">
            {analytics.pendingSupplierOrders} awaiting approval / purchase
          </p>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4">
          <span className="text-[11px] font-semibold text-slate-500">Est. Dropship Profit</span>
          <p className="text-2xl font-bold font-mono tabular-nums text-[#006B3C] mt-1">
            ৳{analytics.estimatedGrossProfitBDT.toLocaleString()}
          </p>
          <p className="text-[11px] text-slate-500 mt-1 font-mono">
            Spend: ৳{analytics.totalSupplierPurchaseCostBDT.toLocaleString()}
          </p>
        </div>
      </div>

      {/* Supplier Matrix */}
      <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-bold text-slate-900">Marketplace Integration Status</h3>
          <button
            type="button"
            onClick={() => onNavigateSubmenu('dropship_connect')}
            className="text-xs font-bold text-[#006B3C] hover:underline inline-flex items-center gap-1 cursor-pointer"
          >
            Manage Connections <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          {bootstrap.suppliers.map((sup) => {
            const conn = bootstrap.connections.find((c) => c.supplierId === sup.id)!;
            return (
              <div
                key={sup.id}
                className="p-3.5 rounded-xl border border-neutral-200 bg-neutral-50/70 flex items-center justify-between gap-2 text-xs"
              >
                <div>
                  <p className="font-bold text-slate-900">{sup.name}</p>
                  <p className="text-[11px] text-slate-500">
                    {sup.defaultCurrency} • {conn.importedProductsCount} imported
                  </p>
                </div>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                    conn.connectionStatus === 'connected'
                      ? 'bg-emerald-50 text-[#006B3C] border border-emerald-200'
                      : 'bg-white text-slate-600 border border-neutral-200'
                  }`}
                >
                  {conn.connectionStatus.replace(/_/g, ' ')}
                </span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Quick Operational Shortcuts & Recent Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-2.5 text-xs">
          <h3 className="font-bold text-slate-900 mb-2">Quick Actions</h3>
          <button
            type="button"
            onClick={() => onNavigateSubmenu('dropship_import')}
            className="w-full py-2 px-3 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white font-bold text-left flex items-center justify-between cursor-pointer"
          >
            <span>Import New Supplier Product</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateSubmenu('dropship_products')}
            className="w-full py-2 px-3 rounded-lg border border-neutral-200 hover:bg-neutral-50 font-semibold text-slate-800 text-left flex items-center justify-between cursor-pointer"
          >
            <span>Review Approval Queue ({draftCount + pendingApprovalCount})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
          <button
            type="button"
            onClick={() => onNavigateSubmenu('dropship_orders')}
            className="w-full py-2 px-3 rounded-lg border border-neutral-200 hover:bg-neutral-50 font-semibold text-slate-800 text-left flex items-center justify-between cursor-pointer"
          >
            <span>Approve Supplier Orders ({analytics.pendingSupplierOrders})</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="lg:col-span-2 bg-white rounded-xl border border-neutral-200 p-5 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-xs font-bold text-slate-900">Recent Integration Audit Feed</h3>
            <button
              type="button"
              onClick={() => onNavigateSubmenu('dropship_history')}
              className="text-[11px] font-semibold text-[#006B3C] hover:underline cursor-pointer"
            >
              View All Logs
            </button>
          </div>
          {bootstrap.integrationLogs.length === 0 ? (
            <p className="text-xs text-slate-500 py-4">No integration actions recorded yet.</p>
          ) : (
            <div className="space-y-1.5 max-h-48 overflow-y-auto text-[11px]">
              {bootstrap.integrationLogs.slice(0, 8).map((log) => (
                <div
                  key={log.id}
                  className="flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg bg-neutral-50 border border-neutral-100"
                >
                  <div className="min-w-0">
                    <span className="font-bold text-slate-800">{log.action}: </span>
                    <span className="text-slate-600">{log.details}</span>
                  </div>
                  <span className="font-mono text-[10px] text-slate-400 shrink-0">
                    {new Date(log.timestamp).toLocaleTimeString()}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. SUPPLIER ANALYTICS VIEW (Recharts + Excel/CSV Export)
// =========================================================================
const PIE_COLORS = ['#006B3C', '#0284c7', '#f59e0b', '#e31b23', '#7c3aed', '#0d9488'];

export const SupplierAnalyticsView: React.FC<{ bootstrap: DropshipBootstrapPayload }> = ({
  bootstrap
}) => {
  const { analytics } = bootstrap;
  const chartData = analytics.supplierBreakdown.map((s) => ({
    name: s.supplierName,
    Sales: s.salesBDT,
    Cost: s.purchaseCostBDT,
    Profit: s.estimatedProfitBDT,
    Orders: s.ordersCount,
    Imported: s.importedCount
  }));

  const exportCsv = () => {
    const headers = [
      'Supplier',
      'Imported Products',
      'Published Products',
      'Orders',
      'Sales (BDT)',
      'Supplier Cost (BDT)',
      'Estimated Profit (BDT)'
    ];
    const rows = analytics.supplierBreakdown.map((r) => [
      r.supplierName,
      r.importedCount,
      r.publishedCount,
      r.ordersCount,
      r.salesBDT,
      r.purchaseCostBDT,
      r.estimatedProfitBDT
    ]);
    const csv = [headers, ...rows].map((row) => row.join(',')).join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `banglaxpress-supplier-analytics-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const exportExcel = () => {
    const ws = XLSX.utils.json_to_sheet(
      analytics.supplierBreakdown.map((r) => ({
        Supplier: r.supplierName,
        'Imported Products': r.importedCount,
        'Published Products': r.publishedCount,
        'Orders Count': r.ordersCount,
        'Sales (BDT)': r.salesBDT,
        'Supplier Cost (BDT)': r.purchaseCostBDT,
        'Estimated Profit (BDT)': r.estimatedProfitBDT
      }))
    );
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Supplier Analytics');
    XLSX.writeFile(
      wb,
      `banglaxpress-supplier-analytics-${new Date().toISOString().slice(0, 10)}.xlsx`
    );
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Supplier Performance & Profit Analytics</h2>
          <p className="text-xs text-slate-500">
            Financial performance, catalog utilization, API sync reliability, and downloadable reports across all 6 marketplaces.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" /> Export CSV
          </button>
          <button
            type="button"
            onClick={exportExcel}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" /> Export Excel
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 bg-white rounded-xl border border-neutral-200 p-5">
          <h3 className="text-xs font-bold text-slate-900 mb-3">
            Supplier-wise Sales, Purchase Cost & Profit (৳)
          </h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={chartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="name" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
                <Bar dataKey="Sales" fill="#006B3C" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Cost" fill="#94a3b8" radius={[4, 4, 0, 0]} />
                <Bar dataKey="Profit" fill="#10b981" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-5">
          <h3 className="text-xs font-bold text-slate-900 mb-3">Imported Catalog Share</h3>
          <div className="h-72">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={chartData.filter((d) => d.Imported > 0).length > 0 ? chartData.filter((d) => d.Imported > 0) : [{ name: 'No Imports Yet', Imported: 1 }]}
                  dataKey="Imported"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={50}
                  outerRadius={85}
                >
                  {chartData.map((_, i) => (
                    <Cell key={i} fill={PIE_COLORS[i % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs font-mono tabular-nums">
            <thead className="bg-neutral-50 border-b border-neutral-200 font-sans text-slate-600">
              <tr>
                <th className="px-4 py-2.5">Marketplace</th>
                <th className="px-4 py-2.5 text-right">Imported</th>
                <th className="px-4 py-2.5 text-right">Published</th>
                <th className="px-4 py-2.5 text-right">Orders</th>
                <th className="px-4 py-2.5 text-right">Customer Sales (৳)</th>
                <th className="px-4 py-2.5 text-right">Supplier Spend (৳)</th>
                <th className="px-4 py-2.5 text-right">Est. Profit (৳)</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-neutral-100">
              {analytics.supplierBreakdown.map((row) => (
                <tr key={row.supplierId} className="hover:bg-neutral-50">
                  <td className="px-4 py-2.5 font-sans font-bold text-slate-900">
                    {row.supplierName}
                  </td>
                  <td className="px-4 py-2.5 text-right">{row.importedCount}</td>
                  <td className="px-4 py-2.5 text-right">{row.publishedCount}</td>
                  <td className="px-4 py-2.5 text-right">{row.ordersCount}</td>
                  <td className="px-4 py-2.5 text-right">৳{row.salesBDT.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right">৳{row.purchaseCostBDT.toLocaleString()}</td>
                  <td className="px-4 py-2.5 text-right font-bold text-[#006B3C]">
                    ৳{row.estimatedProfitBDT.toLocaleString()}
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

// =========================================================================
// 3. IMPORT HISTORY & AUDIT LOGS VIEW
// =========================================================================
export const ImportHistoryView: React.FC<{ bootstrap: DropshipBootstrapPayload }> = ({
  bootstrap
}) => {
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  const logs = useMemo(() => {
    if (categoryFilter === 'all') return bootstrap.integrationLogs;
    return bootstrap.integrationLogs.filter((l) => l.category === categoryFilter);
  }, [bootstrap.integrationLogs, categoryFilter]);

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Import History & Security Audit Trail</h2>
          <p className="text-xs text-slate-500">
            Immutable chronological log of credential updates, API tests, imports, AI enrichments, publishes, and supplier orders.
          </p>
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs bg-white font-semibold"
        >
          <option value="all">All Event Categories</option>
          <option value="auth">Authentication</option>
          <option value="import">Product Imports</option>
          <option value="publish">Catalog Publishing</option>
          <option value="pricing">Pricing & FX</option>
          <option value="sync">Inventory Sync</option>
          <option value="order">Supplier Orders</option>
          <option value="tracking">Shipment Tracking</option>
          <option value="ai">Gemini AI Assistant</option>
        </select>
      </div>

      <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
        {logs.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No audit events logged for this filter yet.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">Timestamp</th>
                  <th className="px-4 py-2.5">Actor / Role</th>
                  <th className="px-4 py-2.5">Category</th>
                  <th className="px-4 py-2.5">Action</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {logs.map((log) => (
                  <tr key={log.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-2.5 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                      {new Date(log.timestamp).toLocaleString()}
                    </td>
                    <td className="px-4 py-2.5">
                      <span className="font-semibold text-slate-800">{log.actor}</span>{' '}
                      <span className="text-[10px] text-slate-500">({log.actorRole})</span>
                    </td>
                    <td className="px-4 py-2.5 uppercase font-mono text-[10px]">{log.category}</td>
                    <td className="px-4 py-2.5 font-semibold text-slate-800">{log.action}</td>
                    <td className="px-4 py-2.5">
                      <span
                        className={`inline-flex px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                          log.status === 'success'
                            ? 'bg-emerald-50 text-[#006B3C]'
                            : log.status === 'warning'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-rose-50 text-[#E31B23]'
                        }`}
                      >
                        {log.status}
                      </span>
                    </td>
                    <td className="px-4 py-2.5 text-slate-600">{log.details}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
