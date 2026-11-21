import React, { useMemo } from 'react';
import {
  LayoutDashboard,
  ShoppingCart,
  TrendingUp,
  Search,
  Zap,
  Users,
  DollarSign,
  Target,
  Activity,
  Info,
  Plug,
  ArrowUpRight
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import type { Order, Product } from '../../../types';
import type {
  DateRangeSelection,
  Ga4ReportPayload,
  GscReportPayload,
  MetaAdsReportPayload,
  SeoMarketingBootstrapPayload,
  SeoMarketingSubmenuTab
} from '../../../types/seoMarketing';
import {
  DateRangeFilterBar,
  exportRowsToCsv,
  triggerPrintReport
} from './shared';
import { PerformanceOverviewWidget } from './PerformanceOverviewWidget';

interface MarketingIntelligenceViewProps {
  bootstrap: SeoMarketingBootstrapPayload;
  onBootstrapUpdated: (next: SeoMarketingBootstrapPayload) => void;
  showToast: (msg: string) => void;
  orders: Order[];
  products: Product[];
  dateRange: DateRangeSelection;
  onChangeDateRange: (next: DateRangeSelection) => void;
  ga4Report: Ga4ReportPayload | null;
  gscReport: GscReportPayload | null;
  metaAdsReport: MetaAdsReportPayload | null;
  isSyncing: boolean;
  onSyncAll: () => void;
  onNavigateTab: (tab: SeoMarketingSubmenuTab) => void;
  onOpenIntegrations: () => void;
}

const PIE_COLORS = ['#006B3C', '#2563eb', '#d97706', '#7c3aed', '#e11d48'];

export const MarketingIntelligenceView: React.FC<MarketingIntelligenceViewProps> = ({
  bootstrap,
  onBootstrapUpdated,
  showToast,
  orders,
  products,
  dateRange,
  onChangeDateRange,
  ga4Report,
  gscReport,
  metaAdsReport,
  isSyncing,
  onSyncAll,
  onNavigateTab,
  onOpenIntegrations
}) => {
  // 100% Real Store Backend Metrics (Orders & Products)
  const storeStats = useMemo(() => {
    const activeOrders = orders.filter((o) => o.status !== 'cancelled');
    const totalRevenueBDT = activeOrders.reduce((sum, o) => sum + (Number(o.total) || 0), 0);
    const totalOrders = activeOrders.length;
    const aovBDT = totalOrders > 0 ? Math.round(totalRevenueBDT / totalOrders) : 0;

    // Group store orders by date label for revenue chart
    const byDate = new Map<string, { date: string; revenueBDT: number; orders: number }>();
    for (const o of activeOrders) {
      const label = o.date || 'Recent';
      const existing = byDate.get(label) || { date: label, revenueBDT: 0, orders: 0 };
      existing.revenueBDT += Number(o.total) || 0;
      existing.orders += 1;
      byDate.set(label, existing);
    }

    // Payment / Channel mix from real store orders
    const byPayment = new Map<string, number>();
    for (const o of activeOrders) {
      const key = (o.paymentMethod || 'cod').toUpperCase();
      byPayment.set(key, (byPayment.get(key) || 0) + (Number(o.total) || 0));
    }

    return {
      totalRevenueBDT,
      totalOrders,
      aovBDT,
      totalProducts: products.length,
      dailyRevenueSeries: Array.from(byDate.values()).slice(-14),
      paymentMixSeries: Array.from(byPayment.entries()).map(([name, value]) => ({ name, value }))
    };
  }, [orders, products]);

  const ga4Live = Boolean(ga4Report?.connected && !ga4Report?.error && ga4Report?.summary);
  const gscLive = Boolean(gscReport?.connected && !gscReport?.error && gscReport?.summary);
  const metaLive = Boolean(metaAdsReport?.connected && !metaAdsReport?.error && metaAdsReport?.summary);

  const handleExportMasterCsv = () => {
    exportRowsToCsv(
      `banglaxpress-marketing-intelligence-${dateRange.startDate}.csv`,
      ['Metric Source', 'Metric', 'Value'],
      [
        ['Store Backend (Live)', 'Total Active Orders', storeStats.totalOrders],
        ['Store Backend (Live)', 'Total Revenue (BDT)', storeStats.totalRevenueBDT],
        ['Store Backend (Live)', 'Average Order Value (BDT)', storeStats.aovBDT],
        ['Live SEO Audit', 'SEO Health Score', `${bootstrap.seoAudit.overallHealthScore}/100`],
        ['Live AEO Audit', 'AEO Readiness Score', `${bootstrap.aeoAudit.overallAeoScore}/100`],
        [
          'Google PageSpeed',
          'Mobile Performance Score',
          bootstrap.latestPageSpeed?.mobile?.performanceScore ?? 'Not Run'
        ],
        [
          'Google PageSpeed',
          'Homepage Mobile LCP (ms)',
          bootstrap.latestPageSpeed?.mobile?.lcpMs ?? 'N/A'
        ],
        [
          'Google PageSpeed',
          'Homepage Mobile INP (ms)',
          bootstrap.latestPageSpeed?.mobile?.inpMs ?? 'N/A'
        ],
        [
          'Google PageSpeed',
          'Homepage Mobile CLS',
          bootstrap.latestPageSpeed?.mobile?.cls ?? 'N/A'
        ],
        [
          'Google Analytics 4',
          'Total Visitors',
          ga4Live ? ga4Report!.summary!.totalUsers : 'Not Connected'
        ],
        [
          'Google Search Console',
          'Organic Clicks',
          gscLive ? gscReport!.summary!.totalClicks : 'Not Connected'
        ],
        [
          'Meta Marketing API',
          'Ad Spend',
          metaLive
            ? `${metaAdsReport!.summary!.currency} ${metaAdsReport!.summary!.totalSpend}`
            : 'Not Connected'
        ],
        [
          'Meta Marketing API',
          'Meta-Attributed ROAS',
          metaLive && metaAdsReport!.summary!.roas !== null
            ? `${metaAdsReport!.summary!.roas}x`
            : 'Not Connected / Unavailable'
        ]
      ]
    );
  };

  return (
    <div className="space-y-5">
      {/* Highlighted Master Header */}
      <div className="bg-gradient-to-r from-[#0b291e] via-[#006B3C] to-[#0f4c31] text-white rounded-2xl p-5 sm:p-6 shadow-md">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="flex items-center gap-2">
              <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded bg-white/15 border border-white/25">
                Unified Master View
              </span>
              <span className="text-[11px] font-mono text-emerald-200">
                {bootstrap.primarySiteUrl}
              </span>
            </div>
            <h1 className="text-xl sm:text-2xl font-bold flex items-center gap-2">
              <LayoutDashboard className="w-5 h-5 text-emerald-300" />
              <span>BanglaXpress Marketing Intelligence</span>
            </h1>
            <p className="text-xs text-emerald-100 max-w-2xl">
              Combines live Store Backend revenue & orders, on-site SEO/AEO health, PageSpeed Core
              Web Vitals, and official GA4, Search Console & Meta Ads telemetry in one executive
              screen.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={onOpenIntegrations}
              className="px-3.5 py-2 rounded-lg bg-white text-gray-900 hover:bg-emerald-50 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
            >
              <Plug className="w-3.5 h-3.5 text-[#006B3C]" />
              <span>Manage API Connections</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('seo_mkt_ai')}
              className="px-3.5 py-2 rounded-lg bg-white/15 hover:bg-white/25 border border-white/25 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>AI Recommendations</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </div>

      <DateRangeFilterBar
        value={dateRange}
        onChange={onChangeDateRange}
        onRefresh={onSyncAll}
        isRefreshing={isSyncing}
        lastSyncedAt={bootstrap.lastSyncedAt}
        onExportCsv={handleExportMasterCsv}
        onPrintPdf={triggerPrintReport}
      />

      {/* Non-Overlapping Attribution Safeguard Banner */}
      <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-start gap-2">
        <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <p>
          <strong>Attribution Integrity:</strong> Store Backend orders/revenue, GA4 e-commerce
          attribution, and Meta-attributed ad conversions are each labeled by their authoritative
          source and are never summed together across overlapping attribution models.
        </p>
      </div>

      {/* 12 Master KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3.5">
        {/* 1. Store Backend Revenue */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500">
            <span>Store Backend Revenue</span>
            <span className="px-1.5 py-0.2 rounded bg-emerald-50 text-emerald-700 text-[9.5px] font-bold">
              LIVE DB
            </span>
          </div>
          <p className="text-xl font-bold font-mono text-gray-900 mt-2">
            ৳{storeStats.totalRevenueBDT.toLocaleString()}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">From verified store orders</p>
        </div>

        {/* 2. Store Orders */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500">
            <span>Total Store Orders</span>
            <ShoppingCart className="w-4 h-4 text-[#006B3C]" />
          </div>
          <p className="text-xl font-bold font-mono text-gray-900 mt-2">
            {storeStats.totalOrders.toLocaleString()}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            {storeStats.totalProducts} active catalog products
          </p>
        </div>

        {/* 3. Average Order Value */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500">
            <span>Average Order Value (AOV)</span>
            <TrendingUp className="w-4 h-4 text-blue-600" />
          </div>
          <p className="text-xl font-bold font-mono text-gray-900 mt-2">
            ৳{storeStats.aovBDT.toLocaleString()}
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">Store Backend BDT average</p>
        </div>

        {/* 4. SEO Health Score */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500">
            <span>SEO & AEO Health</span>
            <Activity className="w-4 h-4 text-[#006B3C]" />
          </div>
          <p className="text-xl font-bold font-mono text-gray-900 mt-2">
            {bootstrap.seoAudit.overallHealthScore}/100
          </p>
          <p className="text-[11px] text-gray-500 mt-0.5">
            AEO Readiness: {bootstrap.aeoAudit.overallAeoScore}/100
          </p>
        </div>

        {/* 5. Website Speed Score */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500">
            <span>Website Speed (Mobile / Desk)</span>
            <Zap className="w-4 h-4 text-amber-500" />
          </div>
          <p className="text-xl font-bold font-mono text-gray-900 mt-2">
            {bootstrap.latestPageSpeed?.mobile?.performanceScore ?? '—'} /{' '}
            {bootstrap.latestPageSpeed?.desktop?.performanceScore ?? '—'}
          </p>
          <button
            type="button"
            onClick={() => onNavigateTab('seo_mkt_speed')}
            className="text-[11px] text-[#006B3C] font-semibold hover:underline mt-0.5 cursor-pointer"
          >
            {bootstrap.latestPageSpeed ? 'View Core Web Vitals →' : 'Run PageSpeed Scan →'}
          </button>
        </div>

        {/* 6. Total Visitors (GA4) */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500">
            <span>Total Visitors (GA4)</span>
            <Users className="w-4 h-4 text-sky-600" />
          </div>
          {ga4Live ? (
            <>
              <p className="text-xl font-bold font-mono text-gray-900 mt-2">
                {ga4Report!.summary!.totalUsers.toLocaleString()}
              </p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                CVR: {ga4Report!.summary!.conversionRatePercent}%
              </p>
            </>
          ) : (
            <p className="text-xs font-bold text-amber-700 mt-2.5">Not Connected (GA4)</p>
          )}
        </div>

        {/* 7. Organic Traffic Clicks (GSC) */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500">
            <span>Organic Search Clicks (GSC)</span>
            <Search className="w-4 h-4 text-indigo-600" />
          </div>
          {gscLive ? (
            <>
              <p className="text-xl font-bold font-mono text-gray-900 mt-2">
                {gscReport!.summary!.totalClicks.toLocaleString()}
              </p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Impr: {gscReport!.summary!.totalImpressions.toLocaleString()} · Avg #
                {gscReport!.summary!.averagePosition}
              </p>
            </>
          ) : (
            <p className="text-xs font-bold text-amber-700 mt-2.5">Not Connected (GSC)</p>
          )}
        </div>

        {/* 8. Paid Ad Spend & ROAS (Meta Ads) */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-[11px] font-semibold text-gray-500">
            <span>Meta Ad Spend & ROAS</span>
            <DollarSign className="w-4 h-4 text-rose-600" />
          </div>
          {metaLive ? (
            <>
              <p className="text-xl font-bold font-mono text-gray-900 mt-2">
                {metaAdsReport!.summary!.currency}{' '}
                {metaAdsReport!.summary!.totalSpend.toLocaleString()}
              </p>
              <p className="text-[11px] text-gray-500 mt-0.5">
                Meta ROAS:{' '}
                {metaAdsReport!.summary!.roas !== null ? `${metaAdsReport!.summary!.roas}x` : 'N/A'}{' '}
                · {metaAdsReport!.summary!.purchases} purchases
              </p>
            </>
          ) : (
            <p className="text-xs font-bold text-amber-700 mt-2.5">Not Connected (Meta Ads)</p>
          )}
        </div>
      </div>

      {/* Homepage Core Web Vitals Performance Overview (Google PageSpeed Insights v5) */}
      <PerformanceOverviewWidget
        bootstrap={bootstrap}
        onBootstrapUpdated={onBootstrapUpdated}
        onNavigateTab={onNavigateTab}
        onOpenIntegrations={onOpenIntegrations}
        showToast={showToast}
      />

      {/* Interactive Charts Row: Store Revenue Trend + Payment/Channel Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
          <div className="flex items-center justify-between mb-3">
            <div>
              <h2 className="text-sm font-bold text-gray-900">
                Store Backend Revenue & Order Volume (BDT)
              </h2>
              <p className="text-[11px] text-gray-500">
                Live revenue computed directly from BanglaXpress store orders
              </p>
            </div>
            <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
              Verified Store Data
            </span>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={storeStats.dailyRevenueSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Bar
                  dataKey="revenueBDT"
                  name="Revenue (৳)"
                  fill="#006B3C"
                  radius={[6, 6, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-4 bg-white border border-gray-200 rounded-xl p-5 shadow-xs flex flex-col">
          <h2 className="text-sm font-bold text-gray-900 mb-1">
            Store Checkout Payment Distribution
          </h2>
          <p className="text-[11px] text-gray-500 mb-3">Revenue share by payment method</p>
          <div className="h-52 w-full flex-1">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={storeStats.paymentMixSeries}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  innerRadius={45}
                  outerRadius={75}
                  paddingAngle={3}
                >
                  {storeStats.paymentMixSeries.map((_, idx) => (
                    <Cell key={idx} fill={PIE_COLORS[idx % PIE_COLORS.length]} />
                  ))}
                </Pie>
                <Tooltip />
              </PieChart>
            </ResponsiveContainer>
          </div>
          <div className="flex flex-wrap gap-2 justify-center pt-2">
            {storeStats.paymentMixSeries.map((entry, idx) => (
              <span key={entry.name} className="text-[11px] text-gray-600 flex items-center gap-1">
                <span
                  className="w-2.5 h-2.5 rounded-full inline-block"
                  style={{ backgroundColor: PIE_COLORS[idx % PIE_COLORS.length] }}
                />
                {entry.name}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Connected Integrations Status Matrix */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
        <div className="flex items-center justify-between mb-3">
          <h2 className="text-sm font-bold text-gray-900 flex items-center gap-2">
            <Target className="w-4 h-4 text-[#006B3C]" />
            <span>Marketing Data Sources Connection Status</span>
          </h2>
          <button
            type="button"
            onClick={onOpenIntegrations}
            className="text-xs font-bold text-[#006B3C] hover:underline cursor-pointer"
          >
            Configure OAuth & API Keys →
          </button>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {bootstrap.integrations.map((intg) => (
            <div
              key={intg.provider}
              className="p-3 rounded-xl border border-gray-200 bg-gray-50 flex flex-col justify-between gap-2"
            >
              <div>
                <p className="text-xs font-bold text-gray-900">{intg.name}</p>
                <p className="text-[11px] text-gray-500 mt-0.5 truncate">
                  {intg.propertyOrAccountId || intg.siteUrl || 'Not configured'}
                </p>
              </div>
              <span
                className={`self-start text-[10px] font-bold px-2 py-0.5 rounded border ${
                  intg.connected
                    ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                    : 'bg-amber-50 text-amber-800 border-amber-200'
                }`}
              >
                {intg.connected ? 'Connected' : 'Not Connected'}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
