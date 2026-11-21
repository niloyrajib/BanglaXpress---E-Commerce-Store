import React, { useState } from 'react';
import {
  BarChart3,
  Search,
  Users,
  Clock,
  ShoppingBag,
  Globe,
  MousePointerClick,
  Eye,
  TrendingUp,
  Target,
  AlertCircle
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import type {
  DateRangeSelection,
  Ga4ReportPayload,
  GscReportPayload
} from '../../../types/seoMarketing';
import {
  DateRangeFilterBar,
  NotConnectedCard,
  exportRowsToCsv,
  triggerPrintReport
} from './shared';

// ============================================================
// MODULE 6: GOOGLE ANALYTICS 4 (GA4) DASHBOARD
// ============================================================
interface GoogleAnalyticsViewProps {
  report: Ga4ReportPayload | null;
  dateRange: DateRangeSelection;
  onChangeDateRange: (next: DateRangeSelection) => void;
  isSyncing: boolean;
  onSync: () => void;
  onOpenIntegrations: () => void;
}

export const GoogleAnalyticsView: React.FC<GoogleAnalyticsViewProps> = ({
  report,
  dateRange,
  onChangeDateRange,
  isSyncing,
  onSync,
  onOpenIntegrations
}) => {
  const isConnected = Boolean(report?.connected && !report?.error && report?.summary);

  const handleExportCsv = () => {
    if (!report?.topLandingPages?.length) return;
    exportRowsToCsv(
      `banglaxpress-ga4-${dateRange.startDate}.csv`,
      ['Landing Page', 'Sessions', 'Users', 'Engagement Rate %', 'Revenue'],
      report.topLandingPages.map((p) => [
        p.path,
        p.sessions,
        p.users,
        p.engagementRatePercent,
        p.revenue
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
          <BarChart3 className="w-5 h-5 text-[#006B3C]" />
          <span>Google Analytics 4 (GA4) Dashboard</span>
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">
          Official Google Analytics Data API v1beta metrics — active users, sessions, engagement,
          traffic sources, landing pages, devices, geography & e-commerce conversions.
        </p>
      </div>

      <DateRangeFilterBar
        value={dateRange}
        onChange={onChangeDateRange}
        onRefresh={onSync}
        isRefreshing={isSyncing}
        lastSyncedAt={report?.lastSyncedAt}
        onExportCsv={isConnected ? handleExportCsv : undefined}
        onPrintPdf={isConnected ? triggerPrintReport : undefined}
      />

      {!isConnected ? (
        <NotConnectedCard
          title="Google Analytics 4 (GA4) Data API"
          description="Connect your GA4 Property ID and Google OAuth 2.0 credentials on the server to display real visitor sessions, engagement time, traffic channels, device/geo breakdowns, and e-commerce purchases."
          requirements={[
            'GA4 Numeric Property ID (found in GA4 Admin → Property Details)',
            'Google OAuth 2.0 Access / Refresh Token with analytics.readonly scope',
            'Credentials are encrypted with AES-256-GCM server-side and never exposed to browser JS'
          ]}
          errorMessage={report?.error}
          onConnectClick={onOpenIntegrations}
        />
      ) : (
        <>
          {/* KPI Cards */}
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Total / New Users</span>
                <Users className="w-4 h-4 text-[#006B3C]" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.totalUsers.toLocaleString()}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                Active: {report!.summary!.activeUsers.toLocaleString()} · New:{' '}
                {report!.summary!.newUsers.toLocaleString()}
              </p>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Sessions & Engaged</span>
                <Globe className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.sessions.toLocaleString()}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                Engaged: {report!.summary!.engagedSessions.toLocaleString()} · Bounce:{' '}
                {report!.summary!.bounceRatePercent}%
              </p>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Avg Engagement Time</span>
                <Clock className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.averageEngagementTimeSec}s
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                Add to Cart: {report!.summary!.addToCartEvents} · Checkouts:{' '}
                {report!.summary!.beginCheckoutEvents}
              </p>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>GA4 E-Commerce Revenue</span>
                <ShoppingBag className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.ecommerceRevenue.toLocaleString()}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                {report!.summary!.purchases} purchases · CVR{' '}
                {report!.summary!.conversionRatePercent}%
              </p>
            </div>
          </div>

          {/* Daily Trend Chart */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
            <h2 className="text-sm font-bold text-gray-900 mb-3">
              Daily Users & Sessions (GA4 Property {report!.propertyId})
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={report!.dailyTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="sessions"
                    name="Sessions"
                    stroke="#006B3C"
                    fill="#006B3C"
                    fillOpacity={0.14}
                  />
                  <Area
                    type="monotone"
                    dataKey="users"
                    name="Users"
                    stroke="#2563eb"
                    fill="#2563eb"
                    fillOpacity={0.08}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Traffic Sources & Landing Pages */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs overflow-x-auto">
              <h2 className="text-sm font-bold text-gray-900 mb-3">Traffic Sources & Channels</h2>
              <table className="w-full text-xs text-left">
                <thead className="border-b border-gray-200 text-gray-500">
                  <tr>
                    <th className="py-2">Channel</th>
                    <th className="py-2 text-right">Sessions</th>
                    <th className="py-2 text-right">Users</th>
                    <th className="py-2 text-right">Purchases</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(report!.trafficSources || []).map((c) => (
                    <tr key={c.channel}>
                      <td className="py-2 font-semibold text-gray-900">{c.channel}</td>
                      <td className="py-2 text-right font-mono">{c.sessions}</td>
                      <td className="py-2 text-right font-mono">{c.users}</td>
                      <td className="py-2 text-right font-mono">{c.conversions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs overflow-x-auto">
              <h2 className="text-sm font-bold text-gray-900 mb-3">Top Landing Pages</h2>
              <table className="w-full text-xs text-left">
                <thead className="border-b border-gray-200 text-gray-500">
                  <tr>
                    <th className="py-2">Page Path</th>
                    <th className="py-2 text-right">Sessions</th>
                    <th className="py-2 text-right">Engagement %</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(report!.topLandingPages || []).map((lp) => (
                    <tr key={lp.path}>
                      <td className="py-2 font-mono text-gray-800 truncate max-w-[220px]">
                        {lp.path}
                      </td>
                      <td className="py-2 text-right font-mono">{lp.sessions}</td>
                      <td className="py-2 text-right font-mono">{lp.engagementRatePercent}%</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Device & Geo Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
              <h2 className="text-sm font-bold text-gray-900 mb-3">Device Breakdown</h2>
              <div className="h-48 w-full">
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={report!.devices || []}>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                    <XAxis dataKey="device" tick={{ fontSize: 11 }} />
                    <YAxis tick={{ fontSize: 11 }} />
                    <Tooltip />
                    <Bar dataKey="sessions" name="Sessions" fill="#006B3C" radius={[6, 6, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs overflow-x-auto">
              <h2 className="text-sm font-bold text-gray-900 mb-3">Geographic Breakdown</h2>
              <table className="w-full text-xs text-left">
                <thead className="border-b border-gray-200 text-gray-500">
                  <tr>
                    <th className="py-2">Country / City</th>
                    <th className="py-2 text-right">Users</th>
                    <th className="py-2 text-right">Sessions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(report!.countries || []).map((g, idx) => (
                    <tr key={idx}>
                      <td className="py-2 text-gray-800">
                        {g.country} {g.city && g.city !== '(not set)' ? `· ${g.city}` : ''}
                      </td>
                      <td className="py-2 text-right font-mono">{g.users}</td>
                      <td className="py-2 text-right font-mono">{g.sessions}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

// ============================================================
// MODULE 7: GOOGLE SEARCH CONSOLE DASHBOARD
// ============================================================
interface SearchConsoleViewProps {
  report: GscReportPayload | null;
  dateRange: DateRangeSelection;
  onChangeDateRange: (next: DateRangeSelection) => void;
  isSyncing: boolean;
  onSync: () => void;
  onOpenIntegrations: () => void;
}

export const SearchConsoleView: React.FC<SearchConsoleViewProps> = ({
  report,
  dateRange,
  onChangeDateRange,
  isSyncing,
  onSync,
  onOpenIntegrations
}) => {
  const [activeTable, setActiveTable] = useState<'queries' | 'pages' | 'countries' | 'devices'>(
    'queries'
  );
  const isConnected = Boolean(report?.connected && !report?.error && report?.summary);

  const handleExportCsv = () => {
    if (!report?.topQueries?.length) return;
    exportRowsToCsv(
      `banglaxpress-gsc-queries-${dateRange.startDate}.csv`,
      ['Query', 'Clicks', 'Impressions', 'CTR %', 'Avg Position'],
      report.topQueries.map((q) => [q.query, q.clicks, q.impressions, q.ctrPercent, q.position])
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
          <Search className="w-5 h-5 text-[#006B3C]" />
          <span>Google Search Console Dashboard</span>
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">
          Official Search Analytics API integration for{' '}
          <span className="font-mono font-semibold text-gray-700">
            {report?.siteUrl || 'https://banglaxpress.store'}
          </span>{' '}
          — clicks, impressions, CTR, rankings, queries, landing pages & device/country splits.
        </p>
      </div>

      <DateRangeFilterBar
        value={dateRange}
        onChange={onChangeDateRange}
        onRefresh={onSync}
        isRefreshing={isSyncing}
        lastSyncedAt={report?.lastSyncedAt}
        onExportCsv={isConnected ? handleExportCsv : undefined}
        onPrintPdf={isConnected ? triggerPrintReport : undefined}
      />

      {!isConnected ? (
        <NotConnectedCard
          title="Google Search Console API"
          description="Connect your verified Search Console property (https://banglaxpress.store or sc-domain:banglaxpress.store) using Google OAuth 2.0 to stream live search clicks, impressions, average CTR, keyword rankings, and landing page performance."
          requirements={[
            'Verified Google Search Console Site URL (e.g., https://banglaxpress.store/)',
            'Google OAuth 2.0 Access / Refresh Token with webmasters.readonly scope',
            'CSV & PDF export unlocked automatically once connected'
          ]}
          errorMessage={report?.error}
          onConnectClick={onOpenIntegrations}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Total Clicks</span>
                <MousePointerClick className="w-4 h-4 text-[#006B3C]" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.totalClicks.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Total Impressions</span>
                <Eye className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.totalImpressions.toLocaleString()}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Average CTR</span>
                <TrendingUp className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.averageCtrPercent}%
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Average Position</span>
                <Target className="w-4 h-4 text-violet-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                #{report!.summary!.averagePosition}
              </p>
            </div>
          </div>

          {/* Clicks & Impressions Chart */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
            <h2 className="text-sm font-bold text-gray-900 mb-3">
              Search Performance Trend ({report!.siteUrl})
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={report!.dailyTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="clicks"
                    name="Clicks"
                    stroke="#006B3C"
                    fill="#006B3C"
                    fillOpacity={0.14}
                  />
                  <Area
                    type="monotone"
                    dataKey="impressions"
                    name="Impressions"
                    stroke="#2563eb"
                    fill="#2563eb"
                    fillOpacity={0.08}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Dimension Breakdown Table */}
          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
            <div className="flex flex-wrap items-center gap-1.5">
              {(
                [
                  { id: 'queries', label: `Top Queries (${report!.topQueries?.length || 0})` },
                  { id: 'pages', label: `Top Pages (${report!.topPages?.length || 0})` },
                  { id: 'countries', label: `Countries (${report!.countries?.length || 0})` },
                  { id: 'devices', label: `Devices (${report!.devices?.length || 0})` }
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setActiveTable(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    activeTable === t.id
                      ? 'bg-[#006B3C] text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-gray-200 text-gray-500">
                  <tr>
                    <th className="py-2">Dimension</th>
                    <th className="py-2 text-right">Clicks</th>
                    <th className="py-2 text-right">Impressions</th>
                    <th className="py-2 text-right">CTR</th>
                    <th className="py-2 text-right">Avg Position</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {(activeTable === 'queries'
                    ? (report!.topQueries || []).map((r) => ({ ...r, label: r.query }))
                    : activeTable === 'pages'
                    ? (report!.topPages || []).map((r) => ({ ...r, label: r.page }))
                    : activeTable === 'countries'
                    ? (report!.countries || []).map((r) => ({ ...r, label: r.country }))
                    : (report!.devices || []).map((r) => ({ ...r, label: r.device }))
                  ).map((row, idx) => (
                    <tr key={idx} className="hover:bg-gray-50">
                      <td className="py-2 font-medium text-gray-900 max-w-md truncate">
                        {row.label}
                      </td>
                      <td className="py-2 text-right font-mono">{row.clicks}</td>
                      <td className="py-2 text-right font-mono">{row.impressions}</td>
                      <td className="py-2 text-right font-mono">{row.ctrPercent}%</td>
                      <td className="py-2 text-right font-mono">#{row.position}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 text-[11px] text-gray-600 flex items-center gap-2">
            <AlertCircle className="w-4 h-4 text-[#006B3C] shrink-0" />
            <span>
              Search Console data typically reflects a 24–48 hour Google processing window. All
              values shown above are fetched live from the Search Analytics API.
            </span>
          </div>
        </>
      )}
    </div>
  );
};
