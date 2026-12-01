import React, { useEffect, useState } from 'react';
import {
  Zap,
  Smartphone,
  Monitor,
  Play,
  RotateCcw,
  Save,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
  Gauge
} from 'lucide-react';
import type {
  CoreWebVitalsMetrics,
  SeoMarketingBootstrapPayload,
  SpeedOptimizationConfig
} from '../../../types/seoMarketing';
import { ScoreBadge, formatSyncTime } from './shared';
import { adminFetch } from '../../../utils/adminAuth';

interface SpeedOptimizerViewProps {
  bootstrap: SeoMarketingBootstrapPayload;
  onBootstrapUpdated: (next: SeoMarketingBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

const VitalsCard: React.FC<{
  title: string;
  icon: React.ReactNode;
  metrics: CoreWebVitalsMetrics | null;
}> = ({ title, icon, metrics }) => {
  const fmtMs = (v: number | null) =>
    v === null ? 'N/A' : v >= 1000 ? `${(v / 1000).toFixed(2)}s` : `${Math.round(v)}ms`;

  return (
    <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          {icon}
          <h3 className="text-sm font-bold text-gray-900">{title}</h3>
        </div>
        <ScoreBadge score={metrics?.performanceScore ?? null} label="Perf" />
      </div>

      {!metrics ? (
        <p className="text-xs text-gray-500 bg-gray-50 border border-dashed border-gray-300 rounded-xl p-5 text-center">
          Click "Run Live PageSpeed Analysis" above to fetch real Google PageSpeed Insights & CrUX
          Core Web Vitals.
        </p>
      ) : (
        <>
          <div className="grid grid-cols-3 gap-2.5 text-xs">
            <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase">LCP</p>
              <p className="text-sm font-bold font-mono text-gray-900 mt-0.5">
                {fmtMs(metrics.lcpMs)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase">INP (CrUX)</p>
              <p className="text-sm font-bold font-mono text-gray-900 mt-0.5">
                {fmtMs(metrics.inpMs)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase">CLS</p>
              <p className="text-sm font-bold font-mono text-gray-900 mt-0.5">
                {metrics.cls !== null ? metrics.cls.toFixed(3) : 'N/A'}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase">FCP</p>
              <p className="text-sm font-bold font-mono text-gray-900 mt-0.5">
                {fmtMs(metrics.fcpMs)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase">TTFB</p>
              <p className="text-sm font-bold font-mono text-gray-900 mt-0.5">
                {fmtMs(metrics.ttfbMs)}
              </p>
            </div>
            <div className="p-2.5 rounded-lg bg-gray-50 border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase">Page Weight</p>
              <p className="text-sm font-bold font-mono text-gray-900 mt-0.5">
                {metrics.totalByteWeightKb !== null ? `${metrics.totalByteWeightKb} KB` : 'N/A'}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-[11px] text-gray-600 pt-1">
            <span>Accessibility: {metrics.accessibilityScore ?? 'N/A'}</span>
            <span>·</span>
            <span>Best Practices: {metrics.bestPracticesScore ?? 'N/A'}</span>
            <span>·</span>
            <span>SEO: {metrics.seoScore ?? 'N/A'}</span>
            {metrics.unusedJsKb !== null && (
              <>
                <span>·</span>
                <span className="text-amber-700 font-semibold">
                  Unused JS: {metrics.unusedJsKb} KB
                </span>
              </>
            )}
          </div>

          {metrics.opportunities.length > 0 && (
            <div className="border-t border-gray-100 pt-3 space-y-1.5">
              <p className="text-[11px] font-bold text-gray-700 uppercase">
                Top Speed Opportunities
              </p>
              {metrics.opportunities.slice(0, 5).map((opp) => (
                <div
                  key={opp.id}
                  className="flex items-center justify-between gap-2 text-xs py-1 border-b border-gray-50 last:border-b-0"
                >
                  <span className="text-gray-800 truncate">{opp.title}</span>
                  <span className="font-mono text-[11px] text-amber-700 font-semibold shrink-0">
                    {opp.displayValue ||
                      (opp.savingsMs ? `-${Math.round(opp.savingsMs)}ms` : '')}
                  </span>
                </div>
              ))}
            </div>
          )}
        </>
      )}
    </div>
  );
};

export const SpeedOptimizerView: React.FC<SpeedOptimizerViewProps> = ({
  bootstrap,
  onBootstrapUpdated,
  showToast
}) => {
  const [targetUrl, setTargetUrl] = useState(
    bootstrap.latestPageSpeed?.urlAnalyzed || bootstrap.primarySiteUrl || 'https://banglaxpress.store'
  );
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [speedDraft, setSpeedDraft] = useState<SpeedOptimizationConfig>(bootstrap.speedConfig);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isSavingConfig, setIsSavingConfig] = useState(false);

  useEffect(() => {
    setSpeedDraft(bootstrap.speedConfig);
  }, [bootstrap.speedConfig]);

  const handleRunPageSpeed = async () => {
    setIsAnalyzing(true);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/speed/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl.trim(), bypassCache: true })
      });
      const json = await res.json();
      if (json.data) onBootstrapUpdated(json.data);
      if (!res.ok || !json.ok) {
        showToast(json.report?.error || json.error || 'PageSpeed Insights request returned an error.');
      } else {
        showToast(
          `Live PageSpeed analysis complete! Mobile: ${json.report?.mobile?.performanceScore ?? 'N/A'} · Desktop: ${json.report?.desktop?.performanceScore ?? 'N/A'}`
        );
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not reach PageSpeed Insights API.');
    } finally {
      setIsAnalyzing(false);
    }
  };

  const handleApplySpeedConfig = async () => {
    setIsSavingConfig(true);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/speed/config', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          config: speedDraft,
          changeReason: 'Speed Optimizer settings update'
        })
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Save failed');
      onBootstrapUpdated(json.data);
      setShowConfirmModal(false);
      showToast('Speed optimization settings applied & rollback snapshot saved!');
    } catch (err: any) {
      showToast(err?.message || 'Failed to apply speed config.');
    } finally {
      setIsSavingConfig(false);
    }
  };

  const handleRollbackSpeed = async (backupId: string) => {
    try {
      const res = await adminFetch(`/api/admin/seo-marketing/speed/rollback/${backupId}`, {
        method: 'POST'
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Rollback failed');
      onBootstrapUpdated(json.data);
      showToast('Rolled back Speed Optimizer configuration successfully!');
    } catch (err: any) {
      showToast(err?.message || 'Rollback failed.');
    }
  };

  const report = bootstrap.latestPageSpeed;

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Zap className="w-5 h-5 text-[#006B3C]" />
            <span>Website Speed & Core Web Vitals Optimizer</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Live Google PageSpeed Insights v5 + CrUX telemetry for Mobile & Desktop, plus safe
            performance controls with automatic rollback backups.
          </p>
        </div>
      </div>

      {/* Live Analyzer Bar */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-xs flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
        <div className="flex-1 flex items-center gap-2">
          <Gauge className="w-4 h-4 text-[#006B3C] shrink-0" />
          <input
            type="text"
            value={targetUrl}
            onChange={(e) => setTargetUrl(e.target.value)}
            placeholder="https://banglaxpress.store"
            className="flex-1 px-3 py-2 border border-gray-300 rounded-lg text-xs font-mono"
          />
        </div>
        <button
          type="button"
          onClick={handleRunPageSpeed}
          disabled={isAnalyzing}
          className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-xs"
        >
          <Play className="w-3.5 h-3.5" />
          <span>{isAnalyzing ? 'Analyzing Mobile & Desktop...' : 'Run Live PageSpeed Analysis'}</span>
        </button>
      </div>

      {report?.error && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Live PageSpeed API Notice ({report.urlAnalyzed})</p>
            <p className="mt-0.5">{report.error}</p>
          </div>
        </div>
      )}

      {report && !report.error && (
        <p className="text-[11px] text-gray-500">
          {report.isDemo
            ? 'Demo Core Web Vitals preview for '
            : 'Last verified Google PageSpeed Insights scan for '}
          <span className="font-mono font-semibold text-gray-700">{report.urlAnalyzed}</span>:{' '}
          {formatSyncTime(report.fetchedAt)} (
          {report.usedApiKey
            ? 'Authenticated PSI Key'
            : report.isDemo
            ? 'Demo Mode — Connect PSI Key in Integrations for live telemetry'
            : 'Public PSI Endpoint'}
          )
        </p>
      )}

      {/* Separate Mobile & Desktop Reports */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <VitalsCard
          title="Mobile Core Web Vitals"
          icon={<Smartphone className="w-4 h-4 text-blue-600" />}
          metrics={report?.mobile || null}
        />
        <VitalsCard
          title="Desktop Core Web Vitals"
          icon={<Monitor className="w-4 h-4 text-[#006B3C]" />}
          metrics={report?.desktop || null}
        />
      </div>

      {/* Preview -> Confirm Banner for Speed Changes */}
      {showConfirmModal && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-start gap-2.5 text-xs text-amber-950">
            <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Preview & Confirm Speed Configuration</p>
              <p className="mt-0.5">
                Lazy-load images: <strong>{speedDraft.enableLazyLoadingImages ? 'ON' : 'OFF'}</strong>{' '}
                · WebP/AVIF hints: <strong>{speedDraft.preferWebpAvifHints ? 'ON' : 'OFF'}</strong> ·
                Cache TTL: <strong>{speedDraft.staticAssetCacheMaxAgeSeconds}s</strong> · CDN:{' '}
                <strong>{speedDraft.cdnEnabled ? speedDraft.cdnBaseUrl || 'Enabled' : 'Off'}</strong>.
                A backup snapshot will be created before applying.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowConfirmModal(false)}
              className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-700 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={isSavingConfig}
              onClick={handleApplySpeedConfig}
              className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
            >
              {isSavingConfig ? 'Applying...' : 'Confirm & Apply'}
            </button>
          </div>
        </div>
      )}

      {/* Practical Optimization Controls + Rollback Snapshots */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-8 bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
          <div className="flex items-center justify-between border-b border-gray-100 pb-3">
            <h2 className="text-sm font-bold text-gray-900">
              Practical Speed & Delivery Optimizations
            </h2>
            <button
              type="button"
              onClick={() => setShowConfirmModal(true)}
              className="px-3.5 py-1.5 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Preview & Save Settings</span>
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
            {(
              [
                {
                  key: 'enableLazyLoadingImages',
                  label: 'Lazy Load Below-the-Fold Images',
                  desc: 'Defers offscreen product images to accelerate LCP.'
                },
                {
                  key: 'enableResponsiveSrcset',
                  label: 'Responsive Image Sizing (srcset)',
                  desc: 'Serves viewport-appropriate dimensions on mobile.'
                },
                {
                  key: 'preferWebpAvifHints',
                  label: 'WebP / AVIF Format Negotiation',
                  desc: 'Prefers next-gen compressed image formats.'
                },
                {
                  key: 'enableHtmlCompressionHeaders',
                  label: 'HTTP Compression & Caching Hints',
                  desc: 'Sets static Cache-Control & compression directives.'
                },
                {
                  key: 'deferNonCriticalScripts',
                  label: 'Defer Non-Critical JS Execution',
                  desc: 'Prevents third-party tags from blocking first paint.'
                },
                {
                  key: 'enableFontDisplaySwap',
                  label: 'Font Optimization (font-display: swap)',
                  desc: 'Prevents invisible text flash during webfont load.'
                }
              ] as const
            ).map((opt) => (
              <label
                key={opt.key}
                className="flex items-start gap-2.5 p-3 rounded-xl border border-gray-200 bg-gray-50/70 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={Boolean(speedDraft[opt.key])}
                  onChange={(e) =>
                    setSpeedDraft({ ...speedDraft, [opt.key]: e.target.checked })
                  }
                  className="mt-0.5 accent-[#006B3C]"
                />
                <div>
                  <p className="font-bold text-gray-900">{opt.label}</p>
                  <p className="text-[11px] text-gray-500 mt-0.5">{opt.desc}</p>
                </div>
              </label>
            ))}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs pt-2 border-t border-gray-100">
            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Image Quality ({speedDraft.imageCompressionQuality}%)
              </label>
              <input
                type="range"
                min={60}
                max={95}
                value={speedDraft.imageCompressionQuality}
                onChange={(e) =>
                  setSpeedDraft({
                    ...speedDraft,
                    imageCompressionQuality: Number(e.target.value)
                  })
                }
                className="w-full accent-[#006B3C]"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Browser Cache Max-Age (sec)
              </label>
              <input
                type="number"
                value={speedDraft.staticAssetCacheMaxAgeSeconds}
                onChange={(e) =>
                  setSpeedDraft({
                    ...speedDraft,
                    staticAssetCacheMaxAgeSeconds: Number(e.target.value) || 86400
                  })
                }
                className="w-full px-3 py-1.5 border border-gray-300 rounded-lg font-mono"
              />
            </div>
            <div>
              <label className="block font-bold text-gray-700 mb-1">CDN Base URL (Optional)</label>
              <input
                type="text"
                value={speedDraft.cdnBaseUrl}
                onChange={(e) =>
                  setSpeedDraft({
                    ...speedDraft,
                    cdnBaseUrl: e.target.value,
                    cdnEnabled: Boolean(e.target.value.trim())
                  })
                }
                placeholder="https://cdn.banglaxpress.store"
                className="w-full px-3 py-1.5 border border-gray-300 rounded-lg font-mono"
              />
            </div>
          </div>

          {/* Third-Party Script Audit Table */}
          <div className="border-t border-gray-100 pt-3">
            <p className="text-xs font-bold text-gray-800 mb-2">Third-Party Script Loading Audit</p>
            <div className="space-y-2">
              {speedDraft.thirdPartyScriptsAudit.map((sc) => (
                <div
                  key={sc.id}
                  className="p-2.5 rounded-lg border border-gray-200 bg-gray-50 flex items-center justify-between gap-3 text-xs"
                >
                  <div>
                    <p className="font-semibold text-gray-900">{sc.name}</p>
                    <p className="text-[11px] text-gray-500">
                      {sc.domain} · {sc.purpose}
                    </p>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 border border-emerald-200 font-mono text-[10px] font-bold uppercase">
                    {sc.loadStrategy}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Speed Rollback Snapshots */}
        <div className="lg:col-span-4 bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
            <RotateCcw className="w-4 h-4 text-[#006B3C]" />
            <span>Speed Rollback History ({bootstrap.speedBackups.length})</span>
          </h2>
          {bootstrap.speedBackups.length === 0 ? (
            <div className="p-4 rounded-xl bg-gray-50 border border-gray-200 text-xs text-gray-500 flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 text-[#006B3C] shrink-0 mt-0.5" />
              <span>
                Every time you save Speed Optimizer settings, a full snapshot is stored here so you
                can revert safely in one click.
              </span>
            </div>
          ) : (
            <div className="divide-y divide-gray-100 max-h-80 overflow-y-auto">
              {bootstrap.speedBackups.map((bak) => (
                <div key={bak.id} className="py-2.5 flex items-center justify-between gap-2 text-xs">
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-800 truncate">{bak.reason}</p>
                    <p className="text-[11px] text-gray-400">
                      {formatSyncTime(bak.createdAt)} · {bak.createdBy}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRollbackSpeed(bak.id)}
                    className="px-2.5 py-1 rounded-lg border border-gray-300 hover:bg-gray-100 text-xs font-bold text-gray-700 cursor-pointer shrink-0"
                  >
                    Rollback
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
