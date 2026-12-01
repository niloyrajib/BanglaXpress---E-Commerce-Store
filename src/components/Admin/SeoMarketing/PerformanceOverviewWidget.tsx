import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Gauge,
  Monitor,
  Plug,
  RefreshCw,
  Smartphone,
  Zap
} from 'lucide-react';
import type {
  CoreWebVitalsMetrics,
  PageSpeedAnalysisResult,
  SeoMarketingBootstrapPayload,
  SeoMarketingSubmenuTab
} from '../../../types/seoMarketing';
import { formatSyncTime, ScoreBadge } from './shared';
import { adminFetch } from '../../../utils/adminAuth';

interface PerformanceOverviewWidgetProps {
  bootstrap: SeoMarketingBootstrapPayload;
  onBootstrapUpdated: (next: SeoMarketingBootstrapPayload) => void;
  onNavigateTab: (tab: SeoMarketingSubmenuTab) => void;
  onOpenIntegrations: () => void;
  showToast: (msg: string) => void;
}

type CwvRating = 'good' | 'needs_improvement' | 'poor' | 'unavailable';

function rateLcp(ms: number | null): CwvRating {
  if (ms === null || !Number.isFinite(ms)) return 'unavailable';
  if (ms <= 2500) return 'good';
  if (ms <= 4000) return 'needs_improvement';
  return 'poor';
}

function rateInp(ms: number | null): CwvRating {
  if (ms === null || !Number.isFinite(ms)) return 'unavailable';
  if (ms <= 200) return 'good';
  if (ms <= 500) return 'needs_improvement';
  return 'poor';
}

function rateCls(val: number | null): CwvRating {
  if (val === null || !Number.isFinite(val)) return 'unavailable';
  if (val <= 0.1) return 'good';
  if (val <= 0.25) return 'needs_improvement';
  return 'poor';
}

const RATING_STYLES: Record<
  CwvRating,
  { badge: string; label: string; valueText: string; barColor: string }
> = {
  good: {
    badge: 'bg-emerald-50 text-emerald-800 border-emerald-200',
    label: 'Good',
    valueText: 'text-emerald-700',
    barColor: 'bg-emerald-500'
  },
  needs_improvement: {
    badge: 'bg-amber-50 text-amber-800 border-amber-200',
    label: 'Needs Improvement',
    valueText: 'text-amber-700',
    barColor: 'bg-amber-500'
  },
  poor: {
    badge: 'bg-rose-50 text-rose-800 border-rose-200',
    label: 'Poor',
    valueText: 'text-rose-700',
    barColor: 'bg-rose-500'
  },
  unavailable: {
    badge: 'bg-gray-100 text-gray-600 border-gray-200',
    label: 'No Field Data',
    valueText: 'text-gray-400',
    barColor: 'bg-gray-300'
  }
};

function fmtMs(ms: number | null | undefined): string {
  if (ms === null || ms === undefined || !Number.isFinite(ms)) return 'N/A';
  return ms >= 1000 ? `${(ms / 1000).toFixed(2)}s` : `${Math.round(ms)}ms`;
}

function getMetricFillPercent(value: number | null, goodMax: number, poorStart: number): number {
  if (value === null || !Number.isFinite(value)) return 0;
  const maxVisual = poorStart * 1.35;
  const ratio = Math.min(1, Math.max(0.06, value / maxVisual));
  return Math.round(ratio * 100);
}

export const PerformanceOverviewWidget: React.FC<PerformanceOverviewWidgetProps> = ({
  bootstrap,
  onBootstrapUpdated,
  onNavigateTab,
  onOpenIntegrations,
  showToast
}) => {
  const [strategy, setStrategy] = useState<'mobile' | 'desktop'>('mobile');
  const [isFetching, setIsFetching] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);
  const hasAttemptedAutoFetchRef = useRef(false);

  const homepageUrl = bootstrap.primarySiteUrl || 'https://banglaxpress.store';
  const report: PageSpeedAnalysisResult | null = bootstrap.latestPageSpeed;

  const fetchHomepagePerformance = useCallback(
    async (forceRefresh: boolean, silentIfError = false) => {
      setIsFetching(true);
      if (forceRefresh) setFetchError(null);
      try {
        const qs = new URLSearchParams({
          url: homepageUrl,
          refresh: forceRefresh ? 'true' : 'false'
        }).toString();
        const res = await adminFetch(`/api/admin/seo-marketing/performance-overview?${qs}`);
        const json = await res.json();
        if (json?.data) {
          onBootstrapUpdated(json.data);
        }
        const apiErr: string | undefined = json?.report?.error || json?.error;
        if (!res.ok || !json?.ok) {
          const errMsg =
            apiErr || 'Google PageSpeed Insights API did not return Core Web Vitals.';
          setFetchError(errMsg);
          if (!silentIfError) {
            showToast(errMsg);
          }
        } else {
          setFetchError(null);
          if (forceRefresh) {
            const mScore = json?.report?.mobile?.performanceScore ?? 'N/A';
            const dScore = json?.report?.desktop?.performanceScore ?? 'N/A';
            showToast(`Homepage Core Web Vitals updated (Mobile: ${mScore}, Desktop: ${dScore})`);
          }
        }
      } catch (err: any) {
        const msg = err?.message || 'Unable to connect to PageSpeed Insights endpoint.';
        setFetchError(msg);
        if (!silentIfError) {
          showToast(msg);
        }
      } finally {
        setIsFetching(false);
      }
    },
    [homepageUrl, onBootstrapUpdated, showToast]
  );

  // Automatically fetch homepage Core Web Vitals when widget opens if no snapshot exists yet
  useEffect(() => {
    if (hasAttemptedAutoFetchRef.current) return;
    const hasMetrics = Boolean(report && (report.mobile || report.desktop));
    if (!hasMetrics) {
      hasAttemptedAutoFetchRef.current = true;
      void fetchHomepagePerformance(false, true);
    }
  }, [report, fetchHomepagePerformance]);

  const activeMetrics: CoreWebVitalsMetrics | null =
    strategy === 'mobile' ? report?.mobile || null : report?.desktop || null;

  const lcpRating = rateLcp(activeMetrics?.lcpMs ?? null);
  const inpRating = rateInp(activeMetrics?.inpMs ?? null);
  const clsRating = rateCls(activeMetrics?.cls ?? null);

  const activeRatings = [lcpRating, inpRating, clsRating].filter((r) => r !== 'unavailable');
  const overallAssessment: { label: string; style: string } =
    activeRatings.length === 0
      ? {
          label: 'Awaiting CWV Data',
          style: 'bg-gray-100 text-gray-600 border-gray-200'
        }
      : activeRatings.includes('poor')
      ? {
          label: 'Core Web Vitals: Poor',
          style: 'bg-rose-50 text-rose-800 border-rose-200'
        }
      : activeRatings.includes('needs_improvement')
      ? {
          label: 'Core Web Vitals: Needs Improvement',
          style: 'bg-amber-50 text-amber-800 border-amber-200'
        }
      : {
          label: 'Core Web Vitals: Passed',
          style: 'bg-emerald-50 text-emerald-800 border-emerald-200'
        };

  const displayedError = fetchError || report?.error || null;

  return (
    <section
      aria-label="Performance Overview"
      className="bg-white border border-gray-200 rounded-2xl p-5 shadow-xs space-y-4"
    >
      {/* Widget Header */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 pb-3 border-b border-gray-100">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-base font-bold text-gray-900 flex items-center gap-2">
              <Gauge className="w-4 h-4 text-[#006B3C]" />
              <span>Performance Overview</span>
            </h2>
            <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-emerald-50 text-[#006B3C] border border-emerald-200">
              Google PageSpeed Insights v5
            </span>
            {report?.isDemo && (
              <span className="text-[10px] font-bold uppercase tracking-wider px-2 py-0.5 rounded bg-indigo-50 text-indigo-700 border border-indigo-200">
                Demo Data
              </span>
            )}
            <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${overallAssessment.style}`}>
              {overallAssessment.label}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs text-gray-500">
            <span>Homepage Core Web Vitals (LCP, INP, CLS) for</span>
            <a
              href={homepageUrl}
              target="_blank"
              rel="noreferrer"
              className="font-mono font-semibold text-gray-800 hover:text-[#006B3C] inline-flex items-center gap-1"
            >
              <span>{report?.urlAnalyzed || homepageUrl}</span>
              <ExternalLink className="w-3 h-3" />
            </a>
            {report?.fetchedAt && (
              <span className="inline-flex items-center gap-1 text-[11px] text-gray-400">
                <Clock className="w-3 h-3" />
                <span>
                  {report.isDemo ? 'Demo Snapshot' : `Synced ${formatSyncTime(report.fetchedAt)}`} (
                  {report.usedApiKey ? 'PSI API Key' : report.isDemo ? 'Demo Mode' : 'Public PSI'})
                </span>
              </span>
            )}
          </div>
        </div>

        {/* Strategy Switch & Actions */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex items-center bg-gray-100 p-1 rounded-lg">
            <button
              type="button"
              onClick={() => setStrategy('mobile')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                strategy === 'mobile'
                  ? 'bg-white text-gray-900 shadow-2xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5 text-blue-600" />
              <span>Mobile</span>
              {report?.mobile?.performanceScore !== null &&
                report?.mobile?.performanceScore !== undefined && (
                  <span className="font-mono text-[11px] text-[#006B3C]">
                    {report.mobile.performanceScore}
                  </span>
                )}
            </button>
            <button
              type="button"
              onClick={() => setStrategy('desktop')}
              className={`px-2.5 py-1 rounded-md text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                strategy === 'desktop'
                  ? 'bg-white text-gray-900 shadow-2xs'
                  : 'text-gray-600 hover:text-gray-900'
              }`}
            >
              <Monitor className="w-3.5 h-3.5 text-[#006B3C]" />
              <span>Desktop</span>
              {report?.desktop?.performanceScore !== null &&
                report?.desktop?.performanceScore !== undefined && (
                  <span className="font-mono text-[11px] text-[#006B3C]">
                    {report.desktop.performanceScore}
                  </span>
                )}
            </button>
          </div>

          <button
            type="button"
            onClick={() => fetchHomepagePerformance(true, false)}
            disabled={isFetching}
            className="px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-2xs"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${isFetching ? 'animate-spin' : ''}`} />
            <span>{isFetching ? 'Fetching PSI...' : 'Refresh CWV'}</span>
          </button>

          <button
            type="button"
            onClick={() => onNavigateTab('seo_mkt_speed')}
            className="px-2.5 py-1.5 rounded-lg border border-gray-200 hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer"
          >
            Speed Optimizer →
          </button>
        </div>
      </div>

      {/* Demo Mode Notice or Live API Error Banner */}
      {report?.isDemo && !displayedError && (
        <div className="p-3 rounded-xl bg-indigo-50/70 border border-indigo-200 text-xs text-indigo-900 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
          <div className="flex items-start gap-2">
            <Activity className="w-4 h-4 text-indigo-600 shrink-0 mt-0.5" />
            <p>
              <strong>Demo Mode Active:</strong> Displaying sample homepage Core Web Vitals
              preview. When ready, add your Google PageSpeed Insights API key in Integrations to
              switch to live real-time telemetry.
            </p>
          </div>
          <button
            type="button"
            onClick={onOpenIntegrations}
            className="px-3 py-1.5 rounded-lg bg-white border border-indigo-200 hover:bg-indigo-100 text-indigo-800 font-bold text-xs inline-flex items-center gap-1 shrink-0 cursor-pointer"
          >
            <Plug className="w-3.5 h-3.5" />
            <span>Update with PSI Key</span>
          </button>
        </div>
      )}

      {displayedError && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <p className="font-bold">Google PageSpeed Insights API Notice</p>
              <p className="mt-0.5 text-amber-800">{displayedError}</p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => fetchHomepagePerformance(true, false)}
              disabled={isFetching}
              className="px-3 py-1.5 rounded-lg bg-white border border-amber-300 hover:bg-amber-100 text-amber-900 font-bold text-xs cursor-pointer disabled:opacity-50"
            >
              Retry Fetch
            </button>
            <button
              type="button"
              onClick={onOpenIntegrations}
              className="px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white font-bold text-xs inline-flex items-center gap-1 cursor-pointer"
            >
              <Plug className="w-3.5 h-3.5" />
              <span>Add PSI API Key</span>
            </button>
          </div>
        </div>
      )}

      {/* Initial Loading State */}
      {isFetching && !activeMetrics ? (
        <div className="py-10 flex flex-col items-center justify-center gap-2.5 text-gray-500 bg-gray-50/70 rounded-xl border border-dashed border-gray-200">
          <RefreshCw className="w-6 h-6 animate-spin text-[#006B3C]" />
          <p className="text-xs font-semibold text-gray-700">
            Fetching current Core Web Vitals (LCP, INP, CLS) from Google PageSpeed Insights...
          </p>
          <p className="text-[11px] text-gray-400 font-mono">{homepageUrl}</p>
        </div>
      ) : !activeMetrics ? (
        <div className="py-8 px-4 flex flex-col items-center justify-center gap-3 text-center bg-gray-50 rounded-xl border border-dashed border-gray-300">
          <Activity className="w-6 h-6 text-gray-400" />
          <div className="space-y-1 max-w-md">
            <p className="text-xs font-bold text-gray-800">
              No Homepage Core Web Vitals Snapshot Loaded Yet
            </p>
            <p className="text-[11px] text-gray-500">
              Click <strong>Refresh CWV</strong> to query Google PageSpeed Insights v5 directly for{' '}
              <span className="font-mono">{homepageUrl}</span>, or configure your PSI API key in
              Integrations if public quota is exhausted.
            </p>
          </div>
          <div className="grid grid-cols-3 gap-3 w-full max-w-lg pt-1">
            <div className="p-2.5 rounded-lg bg-white border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase">LCP</p>
              <p className="text-sm font-mono font-bold text-gray-400 mt-0.5">—</p>
            </div>
            <div className="p-2.5 rounded-lg bg-white border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase">INP</p>
              <p className="text-sm font-mono font-bold text-gray-400 mt-0.5">—</p>
            </div>
            <div className="p-2.5 rounded-lg bg-white border border-gray-200">
              <p className="text-[10px] font-bold text-gray-500 uppercase">CLS</p>
              <p className="text-sm font-mono font-bold text-gray-400 mt-0.5">—</p>
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* 3 Primary Core Web Vitals Cards: LCP, INP, CLS */}
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {/* LCP Card */}
            <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
                    LCP · Largest Contentful Paint
                  </p>
                  <p className="text-[11px] text-gray-500">Loading performance (Target ≤ 2.5s)</p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${RATING_STYLES[lcpRating].badge}`}
                >
                  {RATING_STYLES[lcpRating].label}
                </span>
              </div>

              <div className="flex items-baseline justify-between">
                <span className={`text-2xl font-extrabold font-mono ${RATING_STYLES[lcpRating].valueText}`}>
                  {fmtMs(activeMetrics.lcpMs)}
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                  {activeMetrics.lcpSource === 'crux' ? 'CrUX Field (28d)' : 'Lighthouse Lab'}
                </span>
              </div>

              <div className="h-1.5 w-full bg-gray-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${RATING_STYLES[lcpRating].barColor}`}
                  style={{ width: `${getMetricFillPercent(activeMetrics.lcpMs, 2500, 4000)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-gray-400 font-mono">
                <span>0s</span>
                <span>2.5s</span>
                <span>4.0s+</span>
              </div>
            </div>

            {/* INP Card */}
            <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
                    INP · Interaction to Next Paint
                  </p>
                  <p className="text-[11px] text-gray-500">Responsiveness (Target ≤ 200ms)</p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${RATING_STYLES[inpRating].badge}`}
                >
                  {RATING_STYLES[inpRating].label}
                </span>
              </div>

              <div className="flex items-baseline justify-between">
                <span className={`text-2xl font-extrabold font-mono ${RATING_STYLES[inpRating].valueText}`}>
                  {activeMetrics.inpMs !== null && Number.isFinite(activeMetrics.inpMs)
                    ? `${Math.round(activeMetrics.inpMs)}ms`
                    : 'N/A'}
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                  {activeMetrics.inpSource === 'lighthouse'
                    ? 'Lighthouse Lab'
                    : 'CrUX Field (28d)'}
                </span>
              </div>

              <div className="h-1.5 w-full bg-gray-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${RATING_STYLES[inpRating].barColor}`}
                  style={{ width: `${getMetricFillPercent(activeMetrics.inpMs, 200, 500)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-gray-400 font-mono">
                <span>0ms</span>
                <span>200ms</span>
                <span>500ms+</span>
              </div>
              {activeMetrics.inpMs === null && activeMetrics.totalBlockingTimeMs !== null && (
                <p className="text-[10px] text-gray-500">
                  CrUX field traffic unavailable · Lab TBT proxy:{' '}
                  <strong className="font-mono text-gray-700">
                    {Math.round(activeMetrics.totalBlockingTimeMs)}ms
                  </strong>
                </p>
              )}
            </div>

            {/* CLS Card */}
            <div className="rounded-xl border border-gray-200 bg-gray-50/60 p-4 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500">
                    CLS · Cumulative Layout Shift
                  </p>
                  <p className="text-[11px] text-gray-500">Visual stability (Target ≤ 0.10)</p>
                </div>
                <span
                  className={`text-[10px] font-bold px-2 py-0.5 rounded border shrink-0 ${RATING_STYLES[clsRating].badge}`}
                >
                  {RATING_STYLES[clsRating].label}
                </span>
              </div>

              <div className="flex items-baseline justify-between">
                <span className={`text-2xl font-extrabold font-mono ${RATING_STYLES[clsRating].valueText}`}>
                  {activeMetrics.cls !== null && Number.isFinite(activeMetrics.cls)
                    ? activeMetrics.cls.toFixed(3)
                    : 'N/A'}
                </span>
                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-600">
                  {activeMetrics.clsSource === 'crux' ? 'CrUX Field (28d)' : 'Lighthouse Lab'}
                </span>
              </div>

              <div className="h-1.5 w-full bg-gray-200 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all ${RATING_STYLES[clsRating].barColor}`}
                  style={{ width: `${getMetricFillPercent(activeMetrics.cls, 0.1, 0.25)}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] text-gray-400 font-mono">
                <span>0.00</span>
                <span>0.10</span>
                <span>0.25+</span>
              </div>
            </div>
          </div>

          {/* Supporting Lighthouse Diagnostic Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1 text-xs border-t border-gray-100">
            <div className="flex flex-wrap items-center gap-4 text-gray-600">
              <span className="inline-flex items-center gap-1.5">
                <Zap className="w-3.5 h-3.5 text-[#006B3C]" />
                <span>Performance:</span>
                <ScoreBadge score={activeMetrics.performanceScore} />
              </span>
              <span>
                FCP:{' '}
                <strong className="font-mono text-gray-900">{fmtMs(activeMetrics.fcpMs)}</strong>
              </span>
              <span>
                TTFB:{' '}
                <strong className="font-mono text-gray-900">{fmtMs(activeMetrics.ttfbMs)}</strong>
              </span>
              <span>
                TBT:{' '}
                <strong className="font-mono text-gray-900">
                  {fmtMs(activeMetrics.totalBlockingTimeMs)}
                </strong>
              </span>
              <span>
                Speed Index:{' '}
                <strong className="font-mono text-gray-900">
                  {fmtMs(activeMetrics.speedIndexMs)}
                </strong>
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-3 text-[11px] text-gray-500">
              <span className="inline-flex items-center gap-1">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                SEO: <strong className="text-gray-800">{activeMetrics.seoScore ?? 'N/A'}</strong>
              </span>
              <span>
                Accessibility:{' '}
                <strong className="text-gray-800">
                  {activeMetrics.accessibilityScore ?? 'N/A'}
                </strong>
              </span>
              <span>
                Best Practices:{' '}
                <strong className="text-gray-800">
                  {activeMetrics.bestPracticesScore ?? 'N/A'}
                </strong>
              </span>
            </div>
          </div>
        </>
      )}
    </section>
  );
};
