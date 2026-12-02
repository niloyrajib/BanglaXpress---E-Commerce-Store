import React, { useEffect, useState } from 'react';
import {
  Sparkles,
  Check,
  X,
  AlertTriangle,
  Bell,
  FileDown,
  Printer,
  Save,
  Plug,
  ShieldCheck,
  RefreshCw,
  Trash2,
  ExternalLink,
  CheckCircle2,
  Clock
} from 'lucide-react';
import type { Order, Product } from '../../../types';
import type {
  AlertRuleConfig,
  Ga4ReportPayload,
  GscReportPayload,
  IntegrationProviderId,
  MetaAdsReportPayload,
  ReportScheduleConfig,
  SeoMarketingBootstrapPayload,
  SeoMarketingSubmenuTab
} from '../../../types/seoMarketing';
import { formatSyncTime, safeParseJsonResponse, triggerPrintReport } from './shared';
import { adminFetch } from '../../../utils/adminAuth';

// ============================================================
// MODULE 11: AI PERFORMANCE RECOMMENDATIONS ASSISTANT
// ============================================================
interface AiRecommendationsViewProps {
  bootstrap: SeoMarketingBootstrapPayload;
  orders: Order[];
  products: Product[];
  ga4Report: Ga4ReportPayload | null;
  gscReport: GscReportPayload | null;
  metaAdsReport: MetaAdsReportPayload | null;
  onBootstrapUpdated: (next: SeoMarketingBootstrapPayload) => void;
  onNavigateTab: (tab: SeoMarketingSubmenuTab) => void;
  onSelectPageToEdit: (pageKey: string) => void;
  showToast: (msg: string) => void;
}

export const AiRecommendationsView: React.FC<AiRecommendationsViewProps> = ({
  bootstrap,
  orders,
  products,
  ga4Report,
  gscReport,
  metaAdsReport,
  onBootstrapUpdated,
  onNavigateTab,
  onSelectPageToEdit,
  showToast
}) => {
  const [isGenerating, setIsGenerating] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [priorityFilter, setPriorityFilter] = useState<'all' | 'critical' | 'high' | 'medium' | 'low'>('all');

  const handleGenerateRecommendations = async () => {
    setIsGenerating(true);
    setErrorMsg(null);
    try {
      const activeOrders = orders.filter((o) => o.status !== 'cancelled');
      const totalRevenueBDT = activeOrders.reduce((s, o) => s + (Number(o.total) || 0), 0);
      const res = await adminFetch('/api/admin/seo-marketing/ai/recommendations', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          storeMetrics: {
            totalProducts: products.length,
            outOfStockProducts: products.filter((p) => !p.inStock || p.stockCount <= 0).length,
            totalOrders: activeOrders.length,
            totalRevenueBDT
          },
          connectedGa4Summary: ga4Report?.connected && !ga4Report.error ? ga4Report.summary : null,
          connectedGscSummary: gscReport?.connected && !gscReport.error ? gscReport.summary : null,
          connectedMetaAdsSummary:
            metaAdsReport?.connected && !metaAdsReport.error ? metaAdsReport.summary : null
        })
      });
      const json = await safeParseJsonResponse(res);
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'AI Recommendations request failed.');
      }
      onBootstrapUpdated(json.data);
      showToast(`Generated ${json.recommendations?.length || 0} grounded AI recommendations!`);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Unable to generate AI recommendations.');
    } finally {
      setIsGenerating(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: 'approved' | 'dismissed') => {
    try {
      const res = await adminFetch(`/api/admin/seo-marketing/ai/recommendations/${id}/status`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      const json = await safeParseJsonResponse(res);
      if (!res.ok || !json.ok) throw new Error(json.error || 'Update failed');
      onBootstrapUpdated(json.data);
      showToast(
        status === 'approved'
          ? 'Recommendation approved! Open the linked module to review & apply changes.'
          : 'Recommendation dismissed.'
      );
    } catch (err: any) {
      showToast(err?.message || 'Could not update recommendation status.');
    }
  };

  const recs = bootstrap.aiRecommendations.filter((r) =>
    priorityFilter === 'all' ? true : r.priority === priorityFilter
  );

  const priorityBadge = (p: string) => {
    if (p === 'critical') return 'bg-rose-100 text-rose-800 border-rose-200';
    if (p === 'high') return 'bg-amber-100 text-amber-800 border-amber-200';
    if (p === 'medium') return 'bg-sky-100 text-sky-800 border-sky-200';
    return 'bg-gray-100 text-gray-700 border-gray-200';
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Sparkles className="w-5 h-5 text-indigo-600" />
            <span>AI SEO & Performance Recommendations</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Server-side AI assistant analyzing ONLY verified store catalog, orders, SEO/AEO audits,
            PageSpeed reports, and connected analytics. Never invents metrics or auto-modifies your
            site without approval.
          </p>
        </div>
        <button
          type="button"
          onClick={handleGenerateRecommendations}
          disabled={isGenerating}
          className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
        >
          <Sparkles className={`w-3.5 h-3.5 ${isGenerating ? 'animate-spin' : ''}`} />
          <span>{isGenerating ? 'Analyzing Live Store Data...' : 'Generate AI Recommendations'}</span>
        </button>
      </div>

      {errorMsg && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Filter Bar */}
      <div className="flex flex-wrap items-center gap-1.5">
        {(['all', 'critical', 'high', 'medium', 'low'] as const).map((lvl) => (
          <button
            key={lvl}
            type="button"
            onClick={() => setPriorityFilter(lvl)}
            className={`px-3 py-1 rounded-lg text-xs font-semibold uppercase cursor-pointer ${
              priorityFilter === lvl
                ? 'bg-gray-900 text-white'
                : 'bg-white border border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
          >
            {lvl}
          </button>
        ))}
      </div>

      {recs.length === 0 ? (
        <div className="bg-white border border-dashed border-gray-300 rounded-2xl p-8 text-center space-y-2">
          <Sparkles className="w-8 h-8 text-indigo-400 mx-auto" />
          <h3 className="text-sm font-bold text-gray-900">
            No AI Recommendations Generated Yet
          </h3>
          <p className="text-xs text-gray-500 max-w-md mx-auto">
            Click "Generate AI Recommendations" above to analyze your live store catalog, SEO/AEO
            audit issues, Core Web Vitals, Meta Pixel status, and any connected analytics APIs.
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {recs.map((rec) => (
            <div
              key={rec.id}
              className={`bg-white border rounded-xl p-4 shadow-xs space-y-2.5 ${
                rec.status === 'dismissed' ? 'opacity-60 border-gray-200' : 'border-gray-200'
              }`}
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className={`text-[10px] font-bold uppercase px-2 py-0.5 rounded border ${priorityBadge(
                        rec.priority
                      )}`}
                    >
                      {rec.priority}
                    </span>
                    <span className="text-[10px] font-bold uppercase px-2 py-0.5 rounded bg-gray-100 text-gray-700">
                      {rec.category}
                    </span>
                    {rec.status === 'approved' && (
                      <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 border border-emerald-200">
                        Approved
                      </span>
                    )}
                  </div>
                  <h3 className="text-sm font-bold text-gray-900">{rec.title}</h3>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {rec.actionPayload?.pageKey && (
                    <button
                      type="button"
                      onClick={() => onSelectPageToEdit(String(rec.actionPayload!.pageKey))}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold cursor-pointer"
                    >
                      Open Page
                    </button>
                  )}
                  {rec.category === 'speed' && (
                    <button
                      type="button"
                      onClick={() => onNavigateTab('seo_mkt_speed')}
                      className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold cursor-pointer"
                    >
                      Open Speed
                    </button>
                  )}
                  {rec.status === 'pending_review' && (
                    <>
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(rec.id, 'approved')}
                        className="px-2.5 py-1 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Check className="w-3.5 h-3.5" />
                        <span>Approve</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleUpdateStatus(rec.id, 'dismissed')}
                        className="p-1.5 rounded-lg border border-gray-200 hover:bg-gray-100 text-gray-500 cursor-pointer"
                        title="Dismiss"
                      >
                        <X className="w-3.5 h-3.5" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
                <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200">
                  <p className="text-[10px] font-bold uppercase text-gray-500">
                    Observed Evidence (Real Data)
                  </p>
                  <p className="text-gray-800 mt-0.5">{rec.evidence}</p>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50/50 border border-emerald-200/80">
                  <p className="text-[10px] font-bold uppercase text-emerald-700">
                    Recommended Action & Expected Impact
                  </p>
                  <p className="text-gray-800 mt-0.5">{rec.impactSummary}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

// ============================================================
// MODULES 12 & 13: REPORTS, ALERTS, INTEGRATIONS & SECURITY VAULT
// ============================================================
interface ReportsAlertsAndIntegrationsViewProps {
  bootstrap: SeoMarketingBootstrapPayload;
  initialSubTab?: 'reports' | 'integrations' | 'logs';
  onBootstrapUpdated: (next: SeoMarketingBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const ReportsAlertsAndIntegrationsView: React.FC<
  ReportsAlertsAndIntegrationsViewProps
> = ({ bootstrap, initialSubTab = 'reports', onBootstrapUpdated, showToast }) => {
  const [subTab, setSubTab] = useState<'reports' | 'integrations' | 'logs'>(initialSubTab);
  const [scheduleDraft, setScheduleDraft] = useState<ReportScheduleConfig>(bootstrap.reportSchedule);
  const [alertsDraft, setAlertsDraft] = useState<AlertRuleConfig[]>(bootstrap.alertRules);
  const [isSavingReports, setIsSavingReports] = useState(false);

  // Integration editing state
  const [editingProvider, setEditingProvider] = useState<IntegrationProviderId | null>(null);
  const [intForm, setIntForm] = useState({
    propertyOrAccountId: '',
    siteUrl: '',
    accessToken: '',
    refreshToken: '',
    apiKey: '',
    clientId: '',
    clientSecret: ''
  });
  const [isBusyProvider, setIsBusyProvider] = useState<string | null>(null);

  useEffect(() => {
    setSubTab(initialSubTab);
  }, [initialSubTab]);

  useEffect(() => {
    setScheduleDraft(bootstrap.reportSchedule);
    setAlertsDraft(bootstrap.alertRules);
  }, [bootstrap.reportSchedule, bootstrap.alertRules]);

  const handleSaveReportsAndAlerts = async () => {
    setIsSavingReports(true);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/reports-alerts', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          reportSchedule: scheduleDraft,
          alertRules: alertsDraft
        })
      });
      const json = await safeParseJsonResponse(res);
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to save');
      onBootstrapUpdated(json.data);
      showToast('Automated report schedule & alert rules saved!');
    } catch (err: any) {
      showToast(err?.message || 'Save failed.');
    } finally {
      setIsSavingReports(false);
    }
  };

  const openEditIntegration = (provider: IntegrationProviderId) => {
    const existing = bootstrap.integrations.find((i) => i.provider === provider);
    setEditingProvider(provider);
    setIntForm({
      propertyOrAccountId: existing?.propertyOrAccountId || '',
      siteUrl: existing?.siteUrl || bootstrap.primarySiteUrl,
      accessToken: '',
      refreshToken: '',
      apiKey: '',
      clientId: '',
      clientSecret: ''
    });
  };

  const handleSaveIntegration = async (provider: IntegrationProviderId) => {
    setIsBusyProvider(provider);
    try {
      const res = await adminFetch(`/api/admin/seo-marketing/integrations/${provider}/connect`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(intForm)
      });
      const json = await safeParseJsonResponse(res);
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to save credentials');
      onBootstrapUpdated(json.data);
      setEditingProvider(null);
      showToast('Credentials encrypted (AES-256-GCM) and saved on backend server!');
    } catch (err: any) {
      showToast(err?.message || 'Could not save integration credentials.');
    } finally {
      setIsBusyProvider(null);
    }
  };

  const handleTestIntegration = async (provider: IntegrationProviderId) => {
    setIsBusyProvider(provider);
    try {
      const res = await adminFetch(`/api/admin/seo-marketing/integrations/${provider}/test`, {
        method: 'POST'
      });
      const json = await safeParseJsonResponse(res);
      if (json.data) onBootstrapUpdated(json.data);
      showToast(json.message || (json.ok ? 'Connection verified!' : 'Connection test failed.'));
    } catch (err: any) {
      showToast(err?.message || 'Connection test failed.');
    } finally {
      setIsBusyProvider(null);
    }
  };

  const handleDisconnectIntegration = async (provider: IntegrationProviderId) => {
    setIsBusyProvider(provider);
    try {
      const res = await adminFetch(`/api/admin/seo-marketing/integrations/${provider}/disconnect`, {
        method: 'POST'
      });
      const json = await safeParseJsonResponse(res);
      if (json.data) onBootstrapUpdated(json.data);
      showToast('Integration disconnected and stored tokens wiped from encrypted vault.');
    } catch (err: any) {
      showToast(err?.message || 'Disconnect failed.');
    } finally {
      setIsBusyProvider(null);
    }
  };

  const handleDownloadCsvReport = async (reportType: 'seo_audit' | 'aeo_audit') => {
    try {
      const res = await adminFetch(`/api/admin/seo-marketing/reports/export?type=${reportType}`);
      if (!res.ok) throw new Error('Export failed');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `banglaxpress-${reportType}-${new Date().toISOString().slice(0, 10)}.csv`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err: any) {
      showToast(err?.message || 'Could not download CSV report.');
    }
  };

  const handleStartGoogleOAuth = async (provider: 'ga4' | 'gsc') => {
    try {
      const res = await adminFetch(
        `/api/admin/seo-marketing/integrations/google/oauth-url?provider=${provider}`
      );
      const json = await safeParseJsonResponse(res);
      if (!res.ok || !json.ok) {
        showToast(json.error || 'Save Google OAuth Client ID & Secret first.');
        return;
      }
      // Navigate via anchor link to avoid window.open restrictions
      const a = document.createElement('a');
      a.href = json.oauthUrl;
      a.target = '_blank';
      a.rel = 'noopener noreferrer';
      a.click();
    } catch (err: any) {
      showToast(err?.message || 'Could not build Google OAuth URL.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Bell className="w-5 h-5 text-[#006B3C]" />
            <span>Reports, Alerts & API Integrations</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Schedule automated SEO/performance reports, manage alert thresholds, export CSV/PDF, and
            securely configure OAuth 2.0 & API credentials on the server.
          </p>
        </div>

        <div className="flex items-center gap-1 bg-white border border-gray-200 p-1 rounded-lg shadow-xs">
          {(
            [
              { id: 'reports', label: 'Reports & Alerts' },
              { id: 'integrations', label: 'API Integrations & OAuth' },
              { id: 'logs', label: `Sync Logs (${bootstrap.syncLogs.length})` }
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setSubTab(t.id)}
              className={`px-3 py-1.5 rounded-md text-xs font-semibold cursor-pointer ${
                subTab === t.id
                  ? 'bg-[#006B3C] text-white'
                  : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* TAB 1: REPORTS & ALERTS */}
      {subTab === 'reports' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Report Schedules + Direct Exports */}
          <div className="lg:col-span-6 space-y-4">
            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-sm font-bold text-gray-900">Automated Reporting Schedule</h2>
                <button
                  type="button"
                  onClick={handleSaveReportsAndAlerts}
                  disabled={isSavingReports}
                  className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Save className="w-3.5 h-3.5" />
                  <span>{isSavingReports ? 'Saving...' : 'Save Settings'}</span>
                </button>
              </div>

              <div className="space-y-2.5 text-xs">
                <div>
                  <label className="block font-bold text-gray-700 mb-1">
                    Admin Recipient Email
                  </label>
                  <input
                    type="email"
                    value={scheduleDraft.recipientEmail}
                    onChange={(e) =>
                      setScheduleDraft({ ...scheduleDraft, recipientEmail: e.target.value })
                    }
                    className="w-full px-3 py-2 border border-gray-300 rounded-lg"
                  />
                </div>

                {(
                  [
                    { key: 'dailySeoReportEnabled', label: 'Daily SEO Health & Indexing Digest' },
                    {
                      key: 'weeklyPerformanceReportEnabled',
                      label: 'Weekly Core Web Vitals & Speed Report'
                    },
                    {
                      key: 'monthlyMarketingSummaryEnabled',
                      label: 'Monthly Marketing Intelligence & Ads Summary'
                    }
                  ] as const
                ).map((item) => (
                  <label
                    key={item.key}
                    className="flex items-center gap-2.5 p-3 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer font-semibold text-gray-800"
                  >
                    <input
                      type="checkbox"
                      checked={Boolean(scheduleDraft[item.key])}
                      onChange={(e) =>
                        setScheduleDraft({ ...scheduleDraft, [item.key]: e.target.checked })
                      }
                      className="accent-[#006B3C]"
                    />
                    <span>{item.label}</span>
                  </label>
                ))}
              </div>
            </div>

            {/* Instant Export Downloads */}
            <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
              <h2 className="text-sm font-bold text-gray-900">Instant Report Downloads (CSV & PDF)</h2>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void handleDownloadCsvReport('seo_audit')}
                  className="px-3.5 py-2 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Export Full SEO Audit (CSV)</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleDownloadCsvReport('aeo_audit')}
                  className="px-3.5 py-2 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FileDown className="w-3.5 h-3.5" />
                  <span>Export AEO Readiness (CSV)</span>
                </button>
                <button
                  type="button"
                  onClick={triggerPrintReport}
                  className="px-3.5 py-2 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-gray-800 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>Print / Save PDF Report</span>
                </button>
              </div>
            </div>
          </div>

          {/* Alert Rules */}
          <div className="lg:col-span-6 bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
            <h2 className="text-sm font-bold text-gray-900">Monitoring & Alert Rules</h2>
            <div className="space-y-2.5">
              {alertsDraft.map((rule, idx) => (
                <div
                  key={rule.id}
                  className="p-3 rounded-xl border border-gray-200 bg-gray-50 flex items-start justify-between gap-3 text-xs"
                >
                  <div className="space-y-0.5">
                    <p className="font-bold text-gray-900">{rule.label}</p>
                    <p className="text-[11px] text-gray-600">{rule.description}</p>
                    <p className="text-[10.5px] font-mono text-gray-400">{rule.thresholdNote}</p>
                  </div>
                  <input
                    type="checkbox"
                    checked={rule.enabled}
                    onChange={(e) => {
                      const next = [...alertsDraft];
                      next[idx] = { ...next[idx], enabled: e.target.checked };
                      setAlertsDraft(next);
                    }}
                    className="mt-1 accent-[#006B3C] cursor-pointer"
                  />
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: CENTRALIZED API INTEGRATIONS & ENCRYPTED CREDENTIALS VAULT */}
      {subTab === 'integrations' && (
        <div className="space-y-4">
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-950 flex items-start gap-2.5">
            <ShieldCheck className="w-4 h-4 text-[#006B3C] shrink-0 mt-0.5" />
            <p>
              <strong>Server-Side Encrypted Credential Vault:</strong> All Google OAuth 2.0 secrets,
              access/refresh tokens, Meta CAPI access tokens, Meta Ads tokens, and PageSpeed API keys
              are encrypted with AES-256-GCM on the BanglaXpress backend and are never exposed in
              client-side JavaScript.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {bootstrap.integrations.map((intg) => {
              const isEditing = editingProvider === intg.provider;
              const busy = isBusyProvider === intg.provider;
              return (
                <div
                  key={intg.provider}
                  className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
                        <Plug className="w-4 h-4 text-[#006B3C]" />
                        <span>{intg.name}</span>
                      </h3>
                      <p className="text-[11px] text-gray-500 mt-0.5">
                        {intg.propertyOrAccountId || intg.siteUrl || 'Not configured'}
                      </p>
                    </div>
                    <span
                      className={`text-[10.5px] font-bold px-2 py-0.5 rounded border ${
                        intg.connected
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                          : intg.status === 'error'
                          ? 'bg-rose-50 text-rose-800 border-rose-200'
                          : 'bg-amber-50 text-amber-800 border-amber-200'
                      }`}
                    >
                      {intg.connected ? 'Connected' : 'Not Connected'}
                    </span>
                  </div>

                  {intg.maskedTokenPreview && (
                    <p className="text-[11px] font-mono text-gray-500">
                      Stored secret: {intg.maskedTokenPreview}
                    </p>
                  )}

                  {intg.lastError && (
                    <p className="text-[11px] text-rose-700 bg-rose-50 border border-rose-200 rounded-lg p-2">
                      {intg.lastError}
                    </p>
                  )}

                  {isEditing ? (
                    <div className="space-y-2.5 pt-2 border-t border-gray-100 text-xs">
                      {intg.provider === 'gsc' && (
                        <div>
                          <label className="block font-bold text-gray-700 mb-1">
                            Search Console Site URL
                          </label>
                          <input
                            type="text"
                            value={intForm.siteUrl}
                            onChange={(e) => setIntForm({ ...intForm, siteUrl: e.target.value })}
                            placeholder="https://banglaxpress.store"
                            className="w-full px-3 py-1.5 border border-gray-300 rounded-lg font-mono"
                          />
                        </div>
                      )}

                      {(intg.provider === 'ga4' ||
                        intg.provider === 'meta_pixel' ||
                        intg.provider === 'meta_ads') && (
                        <div>
                          <label className="block font-bold text-gray-700 mb-1">
                            {intg.provider === 'ga4'
                              ? 'GA4 Property ID (Numeric)'
                              : intg.provider === 'meta_pixel'
                              ? 'Meta Pixel ID'
                              : 'Meta Ad Account ID (Numeric)'}
                          </label>
                          <input
                            type="text"
                            value={intForm.propertyOrAccountId}
                            onChange={(e) =>
                              setIntForm({ ...intForm, propertyOrAccountId: e.target.value })
                            }
                            placeholder="Enter numeric ID"
                            className="w-full px-3 py-1.5 border border-gray-300 rounded-lg font-mono"
                          />
                        </div>
                      )}

                      {intg.provider === 'pagespeed' ? (
                        <div>
                          <label className="block font-bold text-gray-700 mb-1">
                            Google PageSpeed Insights API Key (Optional for higher quota)
                          </label>
                          <input
                            type="password"
                            value={intForm.apiKey}
                            onChange={(e) => setIntForm({ ...intForm, apiKey: e.target.value })}
                            placeholder="AIza..."
                            className="w-full px-3 py-1.5 border border-gray-300 rounded-lg font-mono"
                          />
                        </div>
                      ) : (
                        <div>
                          <label className="block font-bold text-gray-700 mb-1">
                            OAuth / System User Access Token
                          </label>
                          <input
                            type="password"
                            value={intForm.accessToken}
                            onChange={(e) =>
                              setIntForm({ ...intForm, accessToken: e.target.value })
                            }
                            placeholder="Paste secure API token..."
                            className="w-full px-3 py-1.5 border border-gray-300 rounded-lg font-mono"
                          />
                        </div>
                      )}

                      {(intg.provider === 'ga4' || intg.provider === 'gsc') && (
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div>
                            <label className="block font-bold text-gray-700 mb-1">
                              OAuth Client ID (Optional)
                            </label>
                            <input
                              type="text"
                              value={intForm.clientId}
                              onChange={(e) => setIntForm({ ...intForm, clientId: e.target.value })}
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-mono"
                            />
                          </div>
                          <div>
                            <label className="block font-bold text-gray-700 mb-1">
                              OAuth Client Secret
                            </label>
                            <input
                              type="password"
                              value={intForm.clientSecret}
                              onChange={(e) =>
                                setIntForm({ ...intForm, clientSecret: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-mono"
                            />
                          </div>
                          <div className="sm:col-span-2">
                            <label className="block font-bold text-gray-700 mb-1">
                              OAuth Refresh Token (Optional)
                            </label>
                            <input
                              type="password"
                              value={intForm.refreshToken}
                              onChange={(e) =>
                                setIntForm({ ...intForm, refreshToken: e.target.value })
                              }
                              className="w-full px-2.5 py-1.5 border border-gray-300 rounded-lg font-mono"
                            />
                          </div>
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSaveIntegration(intg.provider)}
                          className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white font-bold cursor-pointer disabled:opacity-50"
                        >
                          {busy ? 'Saving...' : 'Save Encrypted'}
                        </button>
                        {(intg.provider === 'ga4' || intg.provider === 'gsc') && (
                          <button
                            type="button"
                            onClick={() => handleStartGoogleOAuth(intg.provider as 'ga4' | 'gsc')}
                            className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white font-bold inline-flex items-center gap-1 cursor-pointer"
                          >
                            <span>Launch Google OAuth</span>
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => setEditingProvider(null)}
                          className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 font-semibold cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-gray-100">
                      <button
                        type="button"
                        onClick={() => openEditIntegration(intg.provider)}
                        className="px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold cursor-pointer"
                      >
                        {intg.connected ? 'Configure' : 'Connect'}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => handleTestIntegration(intg.provider)}
                        className="px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 text-gray-800 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                      >
                        <RefreshCw className={`w-3 h-3 ${busy ? 'animate-spin' : ''}`} />
                        <span>Test Connection</span>
                      </button>
                      {intg.connected && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleDisconnectIntegration(intg.provider)}
                          className="px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer ml-auto"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>Disconnect</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: SYNC & AUDIT LOGS */}
      {subTab === 'logs' && (
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs overflow-x-auto">
          <h2 className="text-sm font-bold text-gray-900 mb-3 flex items-center gap-2">
            <Clock className="w-4 h-4 text-[#006B3C]" />
            <span>Integration & SEO Activity Logs</span>
          </h2>
          <table className="w-full text-xs text-left">
            <thead className="border-b border-gray-200 text-gray-500">
              <tr>
                <th className="py-2">Time</th>
                <th className="py-2">Module / API</th>
                <th className="py-2">Action</th>
                <th className="py-2">Status</th>
                <th className="py-2">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {bootstrap.syncLogs.map((log) => (
                <tr key={log.id} className="hover:bg-gray-50">
                  <td className="py-2 text-gray-500 whitespace-nowrap">
                    {formatSyncTime(log.timestamp)}
                  </td>
                  <td className="py-2 font-mono text-[11px] font-semibold text-gray-700">
                    {log.provider}
                  </td>
                  <td className="py-2 font-medium text-gray-900">{log.action}</td>
                  <td className="py-2">
                    <span
                      className={`inline-flex items-center gap-1 text-[10.5px] font-bold px-2 py-0.5 rounded ${
                        log.status === 'success'
                          ? 'bg-emerald-50 text-emerald-700'
                          : log.status === 'warning'
                          ? 'bg-amber-50 text-amber-700'
                          : 'bg-rose-50 text-rose-700'
                      }`}
                    >
                      {log.status === 'success' && <CheckCircle2 className="w-3 h-3" />}
                      {log.status}
                    </span>
                  </td>
                  <td className="py-2 text-gray-500 max-w-sm truncate">{log.details}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};
