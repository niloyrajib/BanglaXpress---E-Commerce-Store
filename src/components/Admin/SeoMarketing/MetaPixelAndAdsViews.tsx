import React, { useEffect, useState } from 'react';
import {
  Radio,
  Save,
  Send,
  ShieldCheck,
  AlertTriangle,
  CheckCircle2,
  Layers,
  DollarSign,
  Eye,
  MousePointerClick,
  ShoppingBag,
  Info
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
  MetaAdsInsightRow,
  MetaAdsReportPayload,
  MetaPixelConfig,
  MetaStandardEventName,
  SeoMarketingBootstrapPayload
} from '../../../types/seoMarketing';
import {
  DateRangeFilterBar,
  NotConnectedCard,
  exportRowsToCsv,
  formatSyncTime,
  triggerPrintReport
} from './shared';
import { adminFetch } from '../../../utils/adminAuth';

const STANDARD_EVENTS: MetaStandardEventName[] = [
  'PageView',
  'ViewContent',
  'Search',
  'AddToCart',
  'InitiateCheckout',
  'AddPaymentInfo',
  'Purchase',
  'Lead',
  'CompleteRegistration'
];

// ============================================================
// MODULE 8: META PIXEL & CONVERSIONS API (CAPI) MANAGER
// ============================================================
interface MetaPixelViewProps {
  bootstrap: SeoMarketingBootstrapPayload;
  onBootstrapUpdated: (next: SeoMarketingBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const MetaPixelView: React.FC<MetaPixelViewProps> = ({
  bootstrap,
  onBootstrapUpdated,
  showToast
}) => {
  const [draft, setDraft] = useState<MetaPixelConfig>(bootstrap.metaPixel);
  const [capiTokenInput, setCapiTokenInput] = useState('');
  const [testEventType, setTestEventType] = useState<MetaStandardEventName>('ViewContent');
  const [isSaving, setIsSaving] = useState(false);
  const [isTesting, setIsTesting] = useState(false);

  useEffect(() => {
    setDraft(bootstrap.metaPixel);
  }, [bootstrap.metaPixel]);

  const handleSave = async () => {
    setIsSaving(true);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/meta-pixel/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...draft,
          capiAccessToken: capiTokenInput.trim() || undefined
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Failed to save Meta Pixel config');
      onBootstrapUpdated(json.data);
      setCapiTokenInput('');
      showToast('Meta Pixel & Conversions API configuration saved (CAPI token encrypted server-side).');
    } catch (err: any) {
      showToast(err?.message || 'Save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleSendTestEvent = async () => {
    setIsTesting(true);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/meta-pixel/test-event', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ eventName: testEventType })
      });
      const json = await res.json();
      if (json.data) onBootstrapUpdated(json.data);
      if (json.ok) {
        showToast(`Test "${testEventType}" event delivered to Meta CAPI (HTTP ${json.eventLog?.httpStatus}).`);
      } else {
        showToast(json.eventLog?.errorMessage || 'Test event logged with CAPI warning.');
      }
    } catch (err: any) {
      showToast(err?.message || 'Test event dispatch failed.');
    } finally {
      setIsTesting(false);
    }
  };

  const events = bootstrap.metaPixelEvents || [];
  const sentCount = events.filter((e) => e.serverStatus === 'sent').length;
  const dedupCount = events.filter((e) => e.duplicateDetected).length;
  const failedCount = events.filter((e) => e.serverStatus === 'failed').length;
  const avgEmq =
    events.length > 0
      ? Math.round(
          (events.reduce((s, e) => s + (e.eventMatchQualityEstimate || 0), 0) / events.length) * 10
        ) / 10
      : null;

  return (
    <div className="space-y-5">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Radio className="w-5 h-5 text-[#006B3C]" />
            <span>Meta Pixel & Conversions API (CAPI)</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Dual browser + server-side event tracking with shared{' '}
            <code className="font-mono">event_id</code> deduplication, order-level purchase lock,
            SHA-256 PII hashing & user consent compliance.
          </p>
        </div>
        <button
          type="button"
          onClick={handleSave}
          disabled={isSaving}
          className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
        >
          <Save className="w-3.5 h-3.5" />
          <span>{isSaving ? 'Saving...' : 'Save Pixel & CAPI Config'}</span>
        </button>
      </div>

      {/* Diagnostic KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-gray-500">Pixel Status</p>
          <p className="text-sm font-bold mt-1.5 flex items-center gap-1.5">
            {draft.pixelId && draft.enabled ? (
              <>
                <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                <span className="text-emerald-700 font-mono">{draft.pixelId}</span>
              </>
            ) : (
              <>
                <AlertTriangle className="w-4 h-4 text-amber-500" />
                <span className="text-amber-700">Not Configured</span>
              </>
            )}
          </p>
          <p className="text-[11px] text-gray-400 mt-1">
            {draft.pageId ? `Page ID: ${draft.pageId} · ` : ''}Server CAPI: {draft.capiEnabled && draft.hasCapiAccessToken ? 'Active' : 'Inactive'}
          </p>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-gray-500">CAPI Server Delivered</p>
          <p className="text-2xl font-bold font-mono text-gray-900 mt-1">{sentCount}</p>
          <p className="text-[11px] text-rose-600 mt-0.5">{failedCount} failed deliveries</p>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-gray-500">Duplicates Prevented</p>
          <p className="text-2xl font-bold font-mono text-gray-900 mt-1">{dedupCount}</p>
          <p className="text-[11px] text-emerald-700 mt-0.5">
            Order-level Purchase dedup: {draft.orderPurchaseDedupEnabled ? 'ON' : 'OFF'}
          </p>
        </div>

        <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
          <p className="text-xs text-gray-500">Est. Event Match Quality</p>
          <p className="text-2xl font-bold font-mono text-gray-900 mt-1">
            {avgEmq !== null ? `${avgEmq}/10` : 'N/A'}
          </p>
          <p className="text-[11px] text-gray-400 mt-0.5">Based on hashed em, ph, fbp, fbc, ip</p>
        </div>
      </div>

      {/* Config & Test Event Panel */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-7 bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-gray-900">Pixel ID, Page ID, CAPI Token & Consent</h2>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block font-bold text-gray-700 mb-1">Meta Pixel ID</label>
              <input
                type="text"
                value={draft.pixelId}
                onChange={(e) => setDraft({ ...draft, pixelId: e.target.value })}
                placeholder="e.g. 1403167605017591"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">Facebook Page ID</label>
              <input
                type="text"
                value={draft.pageId || ''}
                onChange={(e) => setDraft({ ...draft, pageId: e.target.value })}
                placeholder="e.g. 1202988032893799"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Test Event Code (Events Manager)
              </label>
              <input
                type="text"
                value={draft.testEventCode}
                onChange={(e) => setDraft({ ...draft, testEventCode: e.target.value })}
                placeholder="e.g. TEST52276"
                className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono"
              />
            </div>
            <div className="sm:col-span-3">
              <label className="block font-bold text-gray-700 mb-1">
                Conversions API Access Token (Stored Encrypted Server-Side Only)
              </label>
              <input
                type="password"
                value={capiTokenInput}
                onChange={(e) => setCapiTokenInput(e.target.value)}
                placeholder={
                  draft.hasCapiAccessToken
                    ? `Encrypted token stored (${draft.maskedCapiToken}) — paste new token to replace`
                    : 'Paste Meta Conversions API Access Token...'
                }
                className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={draft.enabled}
                onChange={(e) => setDraft({ ...draft, enabled: e.target.checked })}
                className="accent-[#006B3C]"
              />
              <span>Enable Browser Meta Pixel</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={draft.capiEnabled}
                onChange={(e) => setDraft({ ...draft, capiEnabled: e.target.checked })}
                className="accent-[#006B3C]"
              />
              <span>Enable Server Conversions API (CAPI)</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={draft.deduplicationEnabled}
                onChange={(e) => setDraft({ ...draft, deduplicationEnabled: e.target.checked })}
                className="accent-[#006B3C]"
              />
              <span>Shared event_id Deduplication</span>
            </label>
            <label className="flex items-center gap-2 p-2.5 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={draft.orderPurchaseDedupEnabled}
                onChange={(e) =>
                  setDraft({ ...draft, orderPurchaseDedupEnabled: e.target.checked })
                }
                className="accent-[#006B3C]"
              />
              <span>Order-Level Purchase Dedup Lock</span>
            </label>
            <label className="sm:col-span-2 flex items-center gap-2 p-2.5 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer font-semibold">
              <input
                type="checkbox"
                checked={draft.requireUserConsent}
                onChange={(e) => setDraft({ ...draft, requireUserConsent: e.target.checked })}
                className="accent-[#006B3C]"
              />
              <span>Require Visitor Cookie Consent Before Firing Pixel/CAPI</span>
            </label>
          </div>
        </div>

        {/* 9 Standard Events + Test Event Tool */}
        <div className="lg:col-span-5 bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
          <h2 className="text-sm font-bold text-gray-900">
            9 Standard E-Commerce Events (Browser + CAPI)
          </h2>
          <div className="grid grid-cols-2 gap-2 text-xs">
            {STANDARD_EVENTS.map((ev) => (
              <label
                key={ev}
                className="flex items-center gap-2 p-2 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={draft.enabledEvents?.[ev] !== false}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      enabledEvents: { ...draft.enabledEvents, [ev]: e.target.checked }
                    })
                  }
                  className="accent-[#006B3C]"
                />
                <span className="font-mono text-[11px] font-semibold text-gray-800">{ev}</span>
              </label>
            ))}
          </div>

          <div className="border-t border-gray-100 pt-3 space-y-2">
            <p className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
              <ShieldCheck className="w-3.5 h-3.5 text-[#006B3C]" />
              <span>Send Live Diagnostic Test Event</span>
            </p>
            <div className="flex items-center gap-2">
              <select
                value={testEventType}
                onChange={(e) => setTestEventType(e.target.value as MetaStandardEventName)}
                className="flex-1 px-2.5 py-1.5 border border-gray-300 rounded-lg text-xs font-mono bg-white"
              >
                {STANDARD_EVENTS.map((ev) => (
                  <option key={ev} value={ev}>
                    {ev}
                  </option>
                ))}
              </select>
              <button
                type="button"
                onClick={handleSendTestEvent}
                disabled={isTesting}
                className="px-3.5 py-1.5 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isTesting ? 'Sending...' : 'Send Test'}</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Live Event Activity Log */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
        <h2 className="text-sm font-bold text-gray-900">
          Live Pixel & CAPI Event Diagnostics Log ({events.length})
        </h2>
        {events.length === 0 ? (
          <p className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-lg p-4">
            No storefront or test events recorded yet. Configure your Pixel ID or click "Send Test"
            to verify browser/server event_id deduplication and Event Match Quality.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-gray-200 text-gray-500">
                <tr>
                  <th className="py-2">Time</th>
                  <th className="py-2">Event</th>
                  <th className="py-2">Event ID</th>
                  <th className="py-2">Browser / Server</th>
                  <th className="py-2">EMQ</th>
                  <th className="py-2">Status & Diagnostics</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {events.slice(0, 30).map((ev) => (
                  <tr key={ev.id} className="hover:bg-gray-50">
                    <td className="py-2 text-gray-500 whitespace-nowrap">
                      {formatSyncTime(ev.timestamp)}
                    </td>
                    <td className="py-2 font-mono font-bold text-gray-900">
                      {ev.eventName}
                      {ev.orderId && (
                        <span className="ml-1 text-[10px] text-blue-700">#{ev.orderId}</span>
                      )}
                    </td>
                    <td className="py-2 font-mono text-[10.5px] text-gray-500">{ev.eventId}</td>
                    <td className="py-2">
                      <span className="text-[10.5px] font-semibold text-gray-700">
                        Browser: {ev.browserFired ? 'Yes' : 'No'} · CAPI:{' '}
                        {ev.serverSent ? 'Sent' : 'No'}
                      </span>
                    </td>
                    <td className="py-2 font-mono font-bold text-emerald-700">
                      {ev.eventMatchQualityEstimate}/10
                    </td>
                    <td className="py-2">
                      <span
                        className={`text-[10.5px] font-bold px-2 py-0.5 rounded ${
                          ev.serverStatus === 'sent'
                            ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                            : ev.serverStatus === 'deduplicated'
                            ? 'bg-sky-50 text-sky-800 border border-sky-200'
                            : ev.serverStatus === 'failed'
                            ? 'bg-rose-50 text-rose-800 border border-rose-200'
                            : 'bg-amber-50 text-amber-800 border border-amber-200'
                        }`}
                      >
                        {ev.serverStatus}
                      </span>
                      {ev.errorMessage && (
                        <p className="text-[10.5px] text-gray-500 mt-0.5 max-w-xs truncate">
                          {ev.errorMessage}
                        </p>
                      )}
                    </td>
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

// ============================================================
// MODULE 9: META ADS PERFORMANCE REPORTS
// ============================================================
interface MetaAdsReportsViewProps {
  report: MetaAdsReportPayload | null;
  dateRange: DateRangeSelection;
  onChangeDateRange: (next: DateRangeSelection) => void;
  isSyncing: boolean;
  onSync: () => void;
  onOpenIntegrations: () => void;
}

export const MetaAdsReportsView: React.FC<MetaAdsReportsViewProps> = ({
  report,
  dateRange,
  onChangeDateRange,
  isSyncing,
  onSync,
  onOpenIntegrations
}) => {
  const [levelTab, setLevelTab] = useState<'campaigns' | 'adSets' | 'ads'>('campaigns');
  const isConnected = Boolean(report?.connected && !report?.error && report?.summary);

  const rows: MetaAdsInsightRow[] =
    levelTab === 'campaigns'
      ? report?.campaigns || []
      : levelTab === 'adSets'
      ? report?.adSets || []
      : report?.ads || [];

  const handleExportCsv = () => {
    if (!rows.length) return;
    exportRowsToCsv(
      `banglaxpress-meta-ads-${levelTab}-${dateRange.startDate}.csv`,
      [
        'Name',
        'Spend',
        'Reach',
        'Impressions',
        'Frequency',
        'Link Clicks',
        'CPC',
        'CPM',
        'CTR %',
        'Purchases',
        'Cost/Purchase',
        'Conversion Value',
        'ROAS'
      ],
      rows.map((r) => [
        r.name,
        r.spend,
        r.reach,
        r.impressions,
        r.frequency,
        r.linkClicks,
        r.cpc ?? 'N/A',
        r.cpm ?? 'N/A',
        r.ctrPercent ?? 'N/A',
        r.purchases,
        r.costPerPurchase ?? 'N/A',
        r.conversionValue ?? 'N/A',
        r.roas ?? 'N/A'
      ])
    );
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
          <Layers className="w-5 h-5 text-[#006B3C]" />
          <span>Meta Ads Performance Reports</span>
        </h1>
        <p className="text-xs text-gray-500 mt-0.5">
          Official Meta Marketing API insights across Campaigns, Ad Sets, and Ads — spend, reach,
          CPC/CPM/CTR, purchases, conversion value & verified ROAS.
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

      {/* Attribution Clarity Banner */}
      <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900 flex items-start gap-2.5">
        <Info className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
        <p>
          <strong>Attribution Policy:</strong>{' '}
          {report?.attributionNote ||
            'Meta-attributed conversions are strictly separated from Google Analytics 4 and Store Backend totals. ROAS is only computed when Meta returns verified tracked conversion value.'}
        </p>
      </div>

      {!isConnected ? (
        <NotConnectedCard
          title="Meta Marketing API (Ad Account Insights)"
          description="Connect your Meta Ad Account ID and System User Access Token (with ads_read permission) to view live Campaign, Ad Set, and Ad performance, spend, CPC/CPM, purchases, and verified ROAS."
          requirements={[
            'Meta Ad Account ID (numeric ID without act_ prefix)',
            'Meta Business System User Access Token with ads_read permission',
            'ROAS is displayed as N/A whenever real conversion revenue is not returned by Meta'
          ]}
          errorMessage={report?.error}
          onConnectClick={onOpenIntegrations}
        />
      ) : (
        <>
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Total Ad Spend</span>
                <DollarSign className="w-4 h-4 text-[#006B3C]" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.currency} {report!.summary!.totalSpend.toLocaleString()}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                CPM: {report!.summary!.cpm ?? 'N/A'} · CPC: {report!.summary!.cpc ?? 'N/A'}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Reach & Impressions</span>
                <Eye className="w-4 h-4 text-blue-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.impressions.toLocaleString()}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                Reach: {report!.summary!.reach.toLocaleString()} · Freq: {report!.summary!.frequency}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Link Clicks & CTR</span>
                <MousePointerClick className="w-4 h-4 text-indigo-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.linkClicks.toLocaleString()}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                CTR: {report!.summary!.ctrPercent !== null ? `${report!.summary!.ctrPercent}%` : 'N/A'}
              </p>
            </div>
            <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs">
              <div className="flex items-center justify-between text-xs text-gray-500">
                <span>Meta Purchases & ROAS</span>
                <ShoppingBag className="w-4 h-4 text-emerald-600" />
              </div>
              <p className="text-2xl font-bold font-mono text-gray-900 mt-2">
                {report!.summary!.roas !== null ? `${report!.summary!.roas}x` : 'N/A'}
              </p>
              <p className="text-[11px] text-gray-500 mt-1">
                {report!.summary!.purchases} purchases · Value:{' '}
                {report!.summary!.conversionValue !== null
                  ? `${report!.summary!.currency} ${report!.summary!.conversionValue.toLocaleString()}`
                  : 'Unavailable'}
              </p>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs">
            <h2 className="text-sm font-bold text-gray-900 mb-3">Daily Ad Spend & Link Clicks</h2>
            <div className="h-60 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={report!.dailyTrend || []}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                  <YAxis tick={{ fontSize: 11 }} />
                  <Tooltip />
                  <Area
                    type="monotone"
                    dataKey="spend"
                    name="Ad Spend"
                    stroke="#006B3C"
                    fill="#006B3C"
                    fillOpacity={0.14}
                  />
                  <Area
                    type="monotone"
                    dataKey="linkClicks"
                    name="Link Clicks"
                    stroke="#2563eb"
                    fill="#2563eb"
                    fillOpacity={0.08}
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
            <div className="flex items-center gap-1.5">
              {(
                [
                  { id: 'campaigns', label: `Campaigns (${report!.campaigns?.length || 0})` },
                  { id: 'adSets', label: `Ad Sets (${report!.adSets?.length || 0})` },
                  { id: 'ads', label: `Ads (${report!.ads?.length || 0})` }
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setLevelTab(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                    levelTab === t.id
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
                    <th className="py-2">Name</th>
                    <th className="py-2 text-right">Spend</th>
                    <th className="py-2 text-right">Impr.</th>
                    <th className="py-2 text-right">Clicks</th>
                    <th className="py-2 text-right">CTR</th>
                    <th className="py-2 text-right">Purchases</th>
                    <th className="py-2 text-right">ROAS</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100">
                  {rows.map((r) => (
                    <tr key={r.id} className="hover:bg-gray-50">
                      <td className="py-2 font-semibold text-gray-900">{r.name}</td>
                      <td className="py-2 text-right font-mono">{r.spend}</td>
                      <td className="py-2 text-right font-mono">{r.impressions}</td>
                      <td className="py-2 text-right font-mono">{r.linkClicks}</td>
                      <td className="py-2 text-right font-mono">
                        {r.ctrPercent !== null ? `${r.ctrPercent}%` : 'N/A'}
                      </td>
                      <td className="py-2 text-right font-mono">{r.purchases}</td>
                      <td className="py-2 text-right font-mono font-bold">
                        {r.roas !== null ? `${r.roas}x` : 'N/A'}
                      </td>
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
