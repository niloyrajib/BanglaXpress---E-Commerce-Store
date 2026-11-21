import React from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Globe,
  MousePointerClick,
  Search,
  TrendingUp,
  Eye,
  Target,
  Plug
} from 'lucide-react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip
} from 'recharts';
import type {
  DateRangeSelection,
  Ga4ReportPayload,
  GscReportPayload,
  SeoMarketingBootstrapPayload,
  SeoMarketingSubmenuTab
} from '../../../types/seoMarketing';
import { DateRangeFilterBar, ScoreBadge, formatSyncTime, exportRowsToCsv, triggerPrintReport } from './shared';

interface SeoOverviewViewProps {
  bootstrap: SeoMarketingBootstrapPayload;
  dateRange: DateRangeSelection;
  onChangeDateRange: (next: DateRangeSelection) => void;
  gscReport: GscReportPayload | null;
  ga4Report: Ga4ReportPayload | null;
  isSyncing: boolean;
  onSyncAll: () => void;
  onNavigateTab: (tab: SeoMarketingSubmenuTab) => void;
  onOpenIntegrations: () => void;
  onSelectPageToEdit: (pageKey: string) => void;
}

export const SeoOverviewView: React.FC<SeoOverviewViewProps> = ({
  bootstrap,
  dateRange,
  onChangeDateRange,
  gscReport,
  ga4Report,
  isSyncing,
  onSyncAll,
  onNavigateTab,
  onOpenIntegrations,
  onSelectPageToEdit
}) => {
  const audit = bootstrap.seoAudit;
  const gscConnected = Boolean(gscReport?.connected && !gscReport?.error && gscReport?.summary);
  const ga4Connected = Boolean(ga4Report?.connected && !ga4Report?.error && ga4Report?.summary);

  const pagesNeedingImprovement = [...audit.pages]
    .filter((p) => p.issues.length > 0)
    .sort((a, b) => a.score - b.score)
    .slice(0, 8);

  const handleExportCsv = () => {
    exportRowsToCsv(
      `banglaxpress-seo-overview-${dateRange.startDate}.csv`,
      ['Page Name', 'Type', 'Path', 'SEO Score', 'Indexable', 'Critical/Warning Issues'],
      audit.pages.map((p) => [
        p.entityName,
        p.pageType,
        p.path,
        p.score,
        p.indexable ? 'Index' : 'Noindex',
        p.issues.map((i) => i.message).join(' | ')
      ])
    );
  };

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Search className="w-5 h-5 text-[#006B3C]" />
            <span>SEO Overview Dashboard</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Live catalog SEO health for{' '}
            <span className="font-mono font-semibold text-gray-700">{bootstrap.primarySiteUrl}</span>{' '}
            combined with verified Google Search Console & GA4 telemetry.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onOpenIntegrations}
            className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-xs font-semibold text-gray-700 flex items-center gap-1.5 cursor-pointer"
          >
            <Plug className="w-3.5 h-3.5 text-[#006B3C]" />
            <span>Connect GSC / GA4</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigateTab('seo_mkt_manager')}
            className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <span>Open SEO Manager</span>
            <ArrowUpRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      <DateRangeFilterBar
        value={dateRange}
        onChange={onChangeDateRange}
        onRefresh={onSyncAll}
        isRefreshing={isSyncing}
        lastSyncedAt={gscReport?.lastSyncedAt || audit.lastAuditedAt}
        onExportCsv={handleExportCsv}
        onPrintPdf={triggerPrintReport}
      />

      {/* Top 7 Core KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        {/* 1. Overall SEO Health Score */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Overall SEO Health</span>
            <Activity className="w-4 h-4 text-[#006B3C]" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-gray-900">
              {audit.overallHealthScore}
            </span>
            <span className="text-xs text-gray-400">/ 100</span>
          </div>
          <p className="text-[11px] text-gray-500 mt-1">
            Audited {audit.totalPagesAudited} live pages ({formatSyncTime(audit.lastAuditedAt)})
          </p>
        </div>

        {/* 2. Total Indexable Pages */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Indexable Site Pages</span>
            <Globe className="w-4 h-4 text-blue-600" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-gray-900">
              {audit.indexablePagesCount}
            </span>
            <span className="text-[11px] text-gray-400">
              ({audit.noindexPagesCount} noindex)
            </span>
          </div>
          <p className="text-[11px] text-emerald-700 font-medium mt-1">
            Sitemap: {bootstrap.technicalSeo.sitemapEnabled ? 'Active (/sitemap.xml)' : 'Disabled'}
          </p>
        </div>

        {/* 3. Pages with SEO Issues */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Pages with SEO Issues</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="mt-2 flex items-baseline gap-2">
            <span className="text-2xl font-bold font-mono text-gray-900">
              {audit.pagesWithIssuesCount}
            </span>
            <span className="text-[11px] text-rose-600 font-semibold">
              {audit.criticalIssuesCount} critical
            </span>
          </div>
          <p className="text-[11px] text-gray-500 mt-1">
            {audit.warningIssuesCount} warnings · {audit.brokenLinksFound.length} broken/404 links
          </p>
        </div>

        {/* 4. Organic Search Clicks (GSC) */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Organic Search Clicks</span>
            <MousePointerClick className="w-4 h-4 text-indigo-600" />
          </div>
          {gscConnected ? (
            <>
              <div className="mt-2 text-2xl font-bold font-mono text-gray-900">
                {gscReport!.summary!.totalClicks.toLocaleString()}
              </div>
              <p className="text-[11px] text-gray-500 mt-1">
                GSC · {dateRange.startDate} to {dateRange.endDate}
              </p>
            </>
          ) : (
            <div className="mt-2">
              <span className="text-xs font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                GSC Not Connected
              </span>
              <p className="text-[11px] text-gray-400 mt-1.5">
                Connect Google Search Console to view real organic clicks.
              </p>
            </div>
          )}
        </div>

        {/* 5. Google Search Impressions */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Google Impressions</span>
            <Eye className="w-4 h-4 text-sky-600" />
          </div>
          {gscConnected ? (
            <>
              <div className="mt-2 text-2xl font-bold font-mono text-gray-900">
                {gscReport!.summary!.totalImpressions.toLocaleString()}
              </div>
              <p className="text-[11px] text-gray-500 mt-1">Verified Search Console impressions</p>
            </>
          ) : (
            <div className="mt-2">
              <span className="text-xs font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200">
                Not Connected
              </span>
            </div>
          )}
        </div>

        {/* 6. Average CTR */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Average CTR</span>
            <TrendingUp className="w-4 h-4 text-emerald-600" />
          </div>
          {gscConnected ? (
            <>
              <div className="mt-2 text-2xl font-bold font-mono text-gray-900">
                {gscReport!.summary!.averageCtrPercent}%
              </div>
              <p className="text-[11px] text-gray-500 mt-1">Clicks / Impressions ratio</p>
            </>
          ) : (
            <div className="mt-2">
              <span className="text-xs font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200">
                Not Connected
              </span>
            </div>
          )}
        </div>

        {/* 7. Average Search Position */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>Avg Search Position</span>
            <Target className="w-4 h-4 text-violet-600" />
          </div>
          {gscConnected ? (
            <>
              <div className="mt-2 text-2xl font-bold font-mono text-gray-900">
                #{gscReport!.summary!.averagePosition}
              </div>
              <p className="text-[11px] text-gray-500 mt-1">Lower is closer to #1 on Google</p>
            </>
          ) : (
            <div className="mt-2">
              <span className="text-xs font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200">
                Not Connected
              </span>
            </div>
          )}
        </div>

        {/* 8. GA4 Organic / Total Sessions */}
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <div className="flex items-center justify-between text-xs text-gray-500 font-medium">
            <span>GA4 Active Sessions</span>
            <CheckCircle2 className="w-4 h-4 text-teal-600" />
          </div>
          {ga4Connected ? (
            <>
              <div className="mt-2 text-2xl font-bold font-mono text-gray-900">
                {ga4Report!.summary!.sessions.toLocaleString()}
              </div>
              <p className="text-[11px] text-gray-500 mt-1">
                {ga4Report!.summary!.totalUsers.toLocaleString()} users · GA4 Property{' '}
                {ga4Report!.propertyId}
              </p>
            </>
          ) : (
            <div className="mt-2">
              <span className="text-xs font-bold px-2 py-0.5 rounded bg-gray-100 text-gray-600 border border-gray-200">
                GA4 Not Connected
              </span>
            </div>
          )}
        </div>
      </div>

      {/* Organic Traffic Trend Chart */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <div>
            <h2 className="text-sm font-bold text-gray-900">Organic Search Traffic Trend</h2>
            <p className="text-xs text-gray-500">
              Daily Google Search Console clicks & impressions (synced directly from Google API)
            </p>
          </div>
          {!gscConnected && (
            <button
              type="button"
              onClick={onOpenIntegrations}
              className="px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold cursor-pointer"
            >
              Connect Search Console
            </button>
          )}
        </div>

        {gscConnected && gscReport?.dailyTrend && gscReport.dailyTrend.length > 0 ? (
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={gscReport.dailyTrend}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                <YAxis tick={{ fontSize: 11 }} />
                <Tooltip />
                <Area
                  type="monotone"
                  dataKey="clicks"
                  name="Organic Clicks"
                  stroke="#006B3C"
                  fill="#006B3C"
                  fillOpacity={0.14}
                  strokeWidth={2}
                />
                <Area
                  type="monotone"
                  dataKey="impressions"
                  name="Impressions"
                  stroke="#2563eb"
                  fill="#2563eb"
                  fillOpacity={0.08}
                  strokeWidth={2}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        ) : (
          <div className="h-44 rounded-xl border border-dashed border-gray-300 bg-gray-50/70 flex flex-col items-center justify-center text-center px-4">
            <p className="text-xs font-bold text-gray-700">
              Google Search Console is Not Connected
            </p>
            <p className="text-xs text-gray-500 mt-1 max-w-md">
              BanglaXpress never generates simulated traffic graphs. Connect Google Search Console
              and GA4 via OAuth 2.0 in Integration Settings to chart real clicks and impressions.
            </p>
          </div>
        )}
      </div>

      {/* Top Performing Pages & Top Keywords (Connected GSC) + Pages Requiring SEO Improvement (Real Live Audit) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Top Performing Pages & Keywords from GSC */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">
              Top Search Keywords & Landing Pages
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('seo_mkt_gsc')}
              className="text-xs font-semibold text-[#006B3C] hover:underline cursor-pointer"
            >
              Full Search Console →
            </button>
          </div>

          {gscConnected && gscReport?.topQueries?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full text-xs text-left">
                <thead className="border-b border-gray-200 text-gray-500">
                  <tr>
                    <th className="py-2 font-semibold">Query</th>
                    <th className="py-2 font-semibold text-right">Clicks</th>
                    <th className="py-2 font-semibold text-right">Impr.</th>
                    <th className="py-2 font-semibold text-right">Pos.</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {gscReport.topQueries.slice(0, 8).map((q) => (
                    <tr key={q.query} className="hover:bg-gray-50">
                      <td className="py-2 font-medium text-gray-900">{q.query}</td>
                      <td className="py-2 text-right font-mono">{q.clicks}</td>
                      <td className="py-2 text-right font-mono">{q.impressions}</td>
                      <td className="py-2 text-right font-mono">#{q.position}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-600 space-y-2">
              <p className="font-semibold text-gray-800">
                Top performing keywords & search pages require Google Search Console.
              </p>
              <p>
                Once connected, top-performing search queries, CTR, and landing page rankings for{' '}
                <span className="font-mono">{bootstrap.primarySiteUrl}</span> populate here
                automatically.
              </p>
              <button
                type="button"
                onClick={onOpenIntegrations}
                className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 hover:bg-gray-100 text-xs font-bold text-gray-800 cursor-pointer"
              >
                Connect Google Search Console
              </button>
            </div>
          )}
        </div>

        {/* Pages Requiring SEO Improvement (100% Real Catalog Audit) */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-sm font-bold text-gray-900">
                Pages Requiring SEO Improvement
              </h2>
              <p className="text-[11px] text-gray-500">
                Real-time audit across products, categories, collections, brands & static pages
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('seo_mkt_manager')}
              className="text-xs font-semibold text-[#006B3C] hover:underline cursor-pointer"
            >
              Fix in SEO Manager →
            </button>
          </div>

          {pagesNeedingImprovement.length === 0 ? (
            <div className="p-6 text-center text-xs text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-xl">
              All audited pages passed SEO metadata and structure checks!
            </div>
          ) : (
            <div className="divide-y divide-gray-100">
              {pagesNeedingImprovement.map((p) => (
                <div
                  key={p.pageKey}
                  className="py-2.5 flex items-center justify-between gap-3 hover:bg-gray-50 px-2 rounded-lg"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] uppercase font-bold px-1.5 py-0.5 rounded bg-gray-100 text-gray-600">
                        {p.pageType}
                      </span>
                      <span className="text-xs font-semibold text-gray-900 truncate">
                        {p.entityName}
                      </span>
                    </div>
                    <p className="text-[11px] text-gray-500 truncate mt-0.5">
                      {p.issues[0]?.message || 'Needs optimization'}
                    </p>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <ScoreBadge score={p.score} />
                    <button
                      type="button"
                      onClick={() => onSelectPageToEdit(p.pageKey)}
                      className="px-2.5 py-1 rounded-lg bg-gray-900 hover:bg-black text-white text-[11px] font-bold cursor-pointer"
                    >
                      Optimize
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
