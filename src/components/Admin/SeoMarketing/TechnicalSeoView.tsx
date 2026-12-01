import React, { useEffect, useState } from 'react';
import {
  Wrench,
  FileCode2,
  ShieldAlert,
  RotateCcw,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  ExternalLink,
  Save,
  Eye,
  RefreshCw
} from 'lucide-react';
import type {
  RedirectRuleRecord,
  SeoMarketingBootstrapPayload,
  TechnicalSeoConfig
} from '../../../types/seoMarketing';
import { formatSyncTime } from './shared';
import { adminFetch } from '../../../utils/adminAuth';

interface TechnicalSeoViewProps {
  bootstrap: SeoMarketingBootstrapPayload;
  onBootstrapUpdated: (next: SeoMarketingBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const TechnicalSeoView: React.FC<TechnicalSeoViewProps> = ({
  bootstrap,
  onBootstrapUpdated,
  showToast
}) => {
  const [draft, setDraft] = useState<TechnicalSeoConfig>(bootstrap.technicalSeo);
  const [newFromPath, setNewFromPath] = useState('');
  const [newToPath, setNewToPath] = useState('');
  const [newStatusCode, setNewStatusCode] = useState<301 | 302>(301);

  const [showPreviewConfirm, setShowPreviewConfirm] = useState(false);
  const [criticalWarning, setCriticalWarning] = useState<string[] | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [isRegeneratingSitemap, setIsRegeneratingSitemap] = useState(false);
  const [sitemapPreviewXml, setSitemapPreviewXml] = useState<string | null>(null);

  // JSON-LD Validator tool
  const [jsonLdInput, setJsonLdInput] = useState(() =>
    JSON.stringify(
      {
        '@context': 'https://schema.org',
        '@type': 'Organization',
        name: bootstrap.aeoEntity?.organizationName || 'BanglaXpress',
        url: bootstrap.primarySiteUrl || 'https://banglaxpress.store'
      },
      null,
      2
    )
  );
  const [jsonLdValidation, setJsonLdValidation] = useState<{
    valid: boolean;
    message: string;
  } | null>(null);

  useEffect(() => {
    if (bootstrap.technicalSeo) {
      setDraft(bootstrap.technicalSeo);
    }
  }, [bootstrap.technicalSeo]);

  const handleAddRedirect = () => {
    const from = newFromPath.trim();
    const to = newToPath.trim();
    if (!from.startsWith('/')) {
      showToast('Source path must start with "/" (e.g., /old-product).');
      return;
    }
    if (!to.startsWith('/') && !to.startsWith('https://')) {
      showToast('Destination must start with "/" or "https://".');
      return;
    }
    if (from.toLowerCase() === to.toLowerCase()) {
      showToast('Redirect loop prevented: source and destination paths cannot be identical.');
      return;
    }

    const rule: RedirectRuleRecord = {
      id: `redir-${Date.now()}`,
      fromPath: from,
      toPath: to,
      statusCode: newStatusCode,
      enabled: true,
      hits: 0,
      createdAt: new Date().toISOString(),
      createdBy: 'Admin'
    };
    setDraft({ ...draft, redirects: [rule, ...(Array.isArray(draft.redirects) ? draft.redirects : [])] });
    setNewFromPath('');
    setNewToPath('');
  };

  const handleCommitTechnicalSeo = async (confirmCritical = false) => {
    setIsSaving(true);
    setCriticalWarning(null);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/technical', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...draft,
          confirmCriticalRobotsChange: confirmCritical,
          changeReason: 'Admin Technical SEO update'
        })
      });
      const json = await res.json();
      if (res.status === 409 && json.requiresConfirmation) {
        setCriticalWarning(json.warnings || [json.error]);
        return;
      }
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to save Technical SEO settings');
      }
      onBootstrapUpdated(json.data);
      setShowPreviewConfirm(false);
      showToast('Technical SEO published! Previous snapshot saved for 1-click rollback.');
    } catch (err: any) {
      showToast(err?.message || 'Technical SEO save failed.');
    } finally {
      setIsSaving(false);
    }
  };

  const handleRollback = async (backupId: string) => {
    try {
      const res = await adminFetch(`/api/admin/seo-marketing/technical/rollback/${backupId}`, {
        method: 'POST'
      });
      const json = await res.json();
      if (!res.ok || !json.ok) throw new Error(json.error || 'Rollback failed');
      onBootstrapUpdated(json.data);
      showToast('Successfully rolled back Technical SEO to selected backup snapshot!');
    } catch (err: any) {
      showToast(err?.message || 'Rollback failed.');
    }
  };

  const handleLoadSitemapPreview = async () => {
    try {
      const res = await fetch('/sitemap.xml');
      const xml = await res.text();
      setSitemapPreviewXml(xml);
    } catch {
      showToast('Could not fetch live /sitemap.xml preview.');
    }
  };

  const handleRegenerateSitemap = async () => {
    setIsRegeneratingSitemap(true);
    try {
      const res = await adminFetch('/api/admin/seo-marketing/sitemap/regenerate', {
        method: 'POST'
      });
      const json = await res.json();
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to regenerate XML sitemap.');
      }
      if (json.data) {
        onBootstrapUpdated(json.data);
      }
      if (sitemapPreviewXml !== null) {
        const xmlRes = await fetch('/sitemap.xml');
        if (xmlRes.ok) {
          setSitemapPreviewXml(await xmlRes.text());
        }
      }
      showToast(
        `Sitemap regenerated: ${json.sitemapStatus?.totalUrls ?? 0} indexable URL(s) published.`
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed to regenerate sitemap.');
    } finally {
      setIsRegeneratingSitemap(false);
    }
  };

  const handleValidateJsonLd = () => {
    try {
      const parsed = JSON.parse(jsonLdInput);
      const hasContext = Boolean(parsed['@context']);
      const hasType = Boolean(parsed['@type']);
      if (!hasContext || !hasType) {
        setJsonLdValidation({
          valid: false,
          message: 'Valid JSON syntax, but missing required Schema.org "@context" or "@type" key.'
        });
      } else {
        setJsonLdValidation({
          valid: true,
          message: `Valid Schema.org JSON-LD detected (@type: ${parsed['@type']}).`
        });
      }
    } catch (err: any) {
      setJsonLdValidation({
        valid: false,
        message: `JSON syntax error: ${err?.message || 'Invalid JSON'}`
      });
    }
  };

  const audit = bootstrap.seoAudit;
  const sitemapStatus = bootstrap.sitemapStatus || draft.sitemapLastStatus;
  const subSitemaps = Array.isArray(sitemapStatus?.subSitemaps) ? sitemapStatus.subSitemaps : [];
  const excludedTotal = sitemapStatus?.excludedCounts
    ? (sitemapStatus.excludedCounts.draftOrUnapprovedProducts ?? 0) +
      (sitemapStatus.excludedCounts.unpublishedCollections ?? 0) +
      (sitemapStatus.excludedCounts.nonPublicCmsPages ?? 0) +
      (sitemapStatus.excludedCounts.noindexPages ?? 0) +
      (sitemapStatus.excludedCounts.redirectedPaths ?? 0) +
      (sitemapStatus.excludedCounts.duplicatesRemoved ?? 0)
    : 0;
  const totalPagesCount = sitemapStatus?.counts
    ? (sitemapStatus.counts.homepage ?? 0) +
      (sitemapStatus.counts.allProducts ?? 0) +
      (sitemapStatus.counts.pages ?? 0)
    : 0;
  const safeRedirects = Array.isArray(draft.redirects) ? draft.redirects : [];
  const safeNotFoundLogs = Array.isArray(draft.notFoundLogs) ? draft.notFoundLogs : [];
  const safeBackups = Array.isArray(bootstrap.technicalBackups) ? bootstrap.technicalBackups : [];
  const safePrimaryUrl = draft.primarySiteUrl || bootstrap.primarySiteUrl || 'https://banglaxpress.store';

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-gray-900 flex items-center gap-2">
            <Wrench className="w-5 h-5 text-[#006B3C]" />
            <span>Technical SEO & Site Audit</span>
          </h1>
          <p className="text-xs text-gray-500 mt-0.5">
            Dynamic XML sitemap, protected robots.txt editor, 301 redirect rules, 404 monitoring,
            HTTPS verification, structured data validator & rollback snapshots.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={handleLoadSitemapPreview}
            className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-xs font-semibold text-gray-700 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Eye className="w-3.5 h-3.5" />
            <span>Preview /sitemap.xml</span>
          </button>
          <button
            type="button"
            onClick={() => setShowPreviewConfirm(true)}
            className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer shadow-xs"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Preview & Publish Changes</span>
          </button>
        </div>
      </div>

      {/* Technical Health Check Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-xs">
          <p className="text-[11px] text-gray-500 font-medium">HTTPS / Canonical</p>
          <p className="text-xs font-bold text-emerald-700 mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            {safePrimaryUrl.startsWith('https://') ? 'HTTPS Enforced' : 'HTTP Warning'}
          </p>
          <p className="text-[10px] font-mono text-gray-400 truncate mt-0.5">
            {safePrimaryUrl}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-xs">
          <p className="text-[11px] text-gray-500 font-medium">Duplicate Titles / Desc</p>
          <p className="text-sm font-bold font-mono text-gray-900 mt-1">
            {audit?.duplicateTitlesCount ?? 0} / {audit?.duplicateDescriptionsCount ?? 0}
          </p>
          <p className="text-[10px] text-gray-400">Duplicate URLs: {audit?.duplicateUrlsCount ?? 0}</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-xs">
          <p className="text-[11px] text-gray-500 font-medium">Broken / 404 Links</p>
          <p className="text-sm font-bold font-mono text-amber-700 mt-1">
            {audit?.brokenLinksFound?.length ?? 0}
          </p>
          <p className="text-[10px] text-gray-400">
            404 hits logged: {safeNotFoundLogs.length}
          </p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-xs">
          <p className="text-[11px] text-gray-500 font-medium">Active Redirects</p>
          <p className="text-sm font-bold font-mono text-gray-900 mt-1">
            {safeRedirects.filter((r) => r.enabled).length}
          </p>
          <p className="text-[10px] text-gray-400">Loop protection active</p>
        </div>
        <div className="bg-white border border-gray-200 rounded-xl p-3.5 shadow-xs">
          <p className="text-[11px] text-gray-500 font-medium">Mobile Usability</p>
          <p className="text-xs font-bold text-emerald-700 mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" /> Responsive Viewport
          </p>
          <p className="text-[10px] text-gray-400">Tailwind mobile-first layout</p>
        </div>
      </div>

      {/* Preview & Confirmation Modal Banner */}
      {showPreviewConfirm && (
        <div className="bg-amber-50 border border-amber-300 rounded-xl p-4 space-y-3 shadow-xs">
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <ShieldAlert className="w-5 h-5 text-amber-700 shrink-0 mt-0.5" />
              <div className="text-xs text-amber-950">
                <p className="font-bold">Confirm Technical SEO Publication</p>
                <p className="mt-0.5">
                  Publishing updates live <code className="font-mono">/robots.txt</code>,{' '}
                  <code className="font-mono">/sitemap.xml</code>, and{' '}
                  {safeRedirects.length} redirect rule(s). An automatic rollback snapshot will be
                  saved first.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setShowPreviewConfirm(false)}
                className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-700 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSaving}
                onClick={() => handleCommitTechnicalSeo(false)}
                className="px-3.5 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                {isSaving ? 'Publishing...' : 'Confirm & Publish'}
              </button>
            </div>
          </div>

          {criticalWarning && (
            <div className="p-3 rounded-lg bg-rose-100 border border-rose-300 text-xs text-rose-900 space-y-2">
              <p className="font-bold">Critical Crawlability Warning Detected:</p>
              <ul className="list-disc pl-4">
                {criticalWarning.map((w, idx) => (
                  <li key={idx}>{w}</li>
                ))}
              </ul>
              <button
                type="button"
                onClick={() => handleCommitTechnicalSeo(true)}
                className="px-3 py-1 rounded-lg bg-rose-700 hover:bg-rose-800 text-white text-xs font-bold cursor-pointer"
              >
                I Understand — Override & Publish Anyway
              </button>
            </div>
          )}
        </div>
      )}

      {/* Sitemap & Robots.txt Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* XML Sitemap Configuration */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
              <FileCode2 className="w-4 h-4 text-[#006B3C]" />
              <span>Dynamic XML Sitemap (/sitemap.xml)</span>
            </h2>
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isRegeneratingSitemap}
                onClick={handleRegenerateSitemap}
                className="px-2.5 py-1 rounded-lg bg-[#006B3C] hover:bg-[#005530] text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3 h-3 ${isRegeneratingSitemap ? 'animate-spin' : ''}`}
                />
                <span>{isRegeneratingSitemap ? 'Regenerating...' : 'Regenerate Sitemap'}</span>
              </button>
              <a
                href="/sitemap.xml"
                target="_blank"
                rel="noreferrer"
                className="text-xs font-semibold text-[#006B3C] hover:underline inline-flex items-center gap-1"
              >
                <span>Open Live XML</span>
                <ExternalLink className="w-3 h-3" />
              </a>
            </div>
          </div>

          {sitemapStatus && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3 space-y-2 text-[11px]">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className={`px-2 py-0.5 rounded font-bold ${
                      draft.sitemapEnabled
                        ? 'bg-emerald-700 text-white'
                        : 'bg-gray-600 text-white'
                    }`}
                  >
                    {draft.sitemapEnabled ? 'ACTIVE' : 'DISABLED'}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-white border border-emerald-200 font-mono text-gray-800">
                    {sitemapStatus.isSitemapIndex ? '<sitemapindex>' : '<urlset>'}
                  </span>
                  <span className="font-bold text-gray-900">
                    {sitemapStatus.totalUrls ?? 0} Indexable URLs
                  </span>
                </div>
                <span className="text-[10px] text-gray-500">
                  Generated: {formatSyncTime(sitemapStatus.lastGeneratedAt)}
                </span>
              </div>

              <div className="grid grid-cols-5 gap-1.5 text-center">
                <div className="bg-white rounded-lg border border-gray-200 py-1.5 px-1">
                  <p className="font-mono font-bold text-gray-900">
                    {sitemapStatus.counts?.products ?? 0}
                  </p>
                  <p className="text-[10px] text-gray-500">Products</p>
                </div>
                <div className="bg-white rounded-lg border border-gray-200 py-1.5 px-1">
                  <p className="font-mono font-bold text-gray-900">
                    {sitemapStatus.counts?.collections ?? 0}
                  </p>
                  <p className="text-[10px] text-gray-500">Collections</p>
                </div>
                <div className="bg-white rounded-lg border border-gray-200 py-1.5 px-1">
                  <p className="font-mono font-bold text-gray-900">{totalPagesCount}</p>
                  <p className="text-[10px] text-gray-500">Pages</p>
                </div>
                <div className="bg-white rounded-lg border border-gray-200 py-1.5 px-1">
                  <p className="font-mono font-bold text-gray-900">
                    {sitemapStatus.counts?.blogs ?? 0}
                  </p>
                  <p className="text-[10px] text-gray-500">Blogs</p>
                </div>
                <div className="bg-white rounded-lg border border-gray-200 py-1.5 px-1">
                  <p className="font-mono font-bold text-amber-700">{excludedTotal}</p>
                  <p className="text-[10px] text-gray-500">Excluded</p>
                </div>
              </div>

              {subSitemaps.length > 0 && (
                <div className="flex flex-wrap items-center gap-1.5 pt-1">
                  <span className="text-[10px] font-semibold text-gray-600">Sub-sitemaps:</span>
                  {subSitemaps.map((sub) => (
                    <a
                      key={sub.path}
                      href={sub.path}
                      target="_blank"
                      rel="noreferrer"
                      className="px-2 py-0.5 rounded bg-white border border-gray-200 hover:border-[#006B3C] font-mono text-[10px] text-[#006B3C]"
                    >
                      {sub.path} ({sub.count})
                    </a>
                  ))}
                </div>
              )}

              {sitemapStatus.lastError && (
                <p className="text-[10px] text-rose-700 font-semibold">
                  Error: {sitemapStatus.lastError}
                </p>
              )}
              {Array.isArray(sitemapStatus.warnings) && sitemapStatus.warnings.length > 0 && (
                <p className="text-[10px] text-amber-700">
                  {sitemapStatus.warnings.join(' · ')}
                </p>
              )}
            </div>
          )}

          <div className="text-xs space-y-2.5">
            <div>
              <label className="block font-bold text-gray-700 mb-1">
                Primary Website URL (Canonical Non-WWW)
              </label>
              <input
                type="text"
                value={draft.primarySiteUrl}
                onChange={(e) => setDraft({ ...draft, primarySiteUrl: e.target.value })}
                className="w-full px-3 py-2 border border-gray-300 rounded-lg font-mono text-xs"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: 'sitemapEnabled', label: 'Enable /sitemap.xml' },
                  { key: 'sitemapIncludeProducts', label: 'Include Product Pages' },
                  { key: 'sitemapIncludeCategories', label: 'Include Category Pages' },
                  { key: 'sitemapIncludeCollections', label: 'Include Collections' },
                  { key: 'sitemapIncludeStaticPages', label: 'Include Blog & Static' },
                  { key: 'defaultCanonicalEnforced', label: 'Enforce Self Canonicals' },
                  { key: 'sitemapUseIndex', label: 'Serve Sitemap Index' }
                ] as const
              ).map((opt) => (
                <label
                  key={opt.key}
                  className="flex items-center gap-2 p-2 rounded-lg border border-gray-200 bg-gray-50 cursor-pointer font-medium text-gray-800"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(draft[opt.key])}
                    onChange={(e) => setDraft({ ...draft, [opt.key]: e.target.checked })}
                    className="accent-[#006B3C]"
                  />
                  <span>{opt.label}</span>
                </label>
              ))}
            </div>
          </div>

          {sitemapPreviewXml && (
            <div className="bg-slate-900 text-emerald-300 rounded-xl p-3 text-[10.5px] font-mono max-h-48 overflow-auto space-y-1.5">
              <div className="flex items-center justify-between text-[10px] text-slate-400">
                <span>Live /sitemap.xml preview</span>
                <button
                  type="button"
                  onClick={() => setSitemapPreviewXml(null)}
                  className="text-slate-300 hover:text-white underline cursor-pointer"
                >
                  Close
                </button>
              </div>
              <pre>{sitemapPreviewXml}</pre>
            </div>
          )}
        </div>

        {/* Protected Robots.txt Editor */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">
              Robots.txt Editor (Critical-File Protected)
            </h2>
            <a
              href="/robots.txt"
              target="_blank"
              rel="noreferrer"
              className="text-xs font-semibold text-[#006B3C] hover:underline inline-flex items-center gap-1"
            >
              <span>View /robots.txt</span>
              <ExternalLink className="w-3 h-3" />
            </a>
          </div>
          <textarea
            rows={8}
            value={draft.robotsTxt}
            onChange={(e) => setDraft({ ...draft, robotsTxt: e.target.value })}
            className="w-full p-3 border border-gray-300 rounded-xl font-mono text-xs bg-gray-50 focus:bg-white"
          />
          <p className="text-[11px] text-gray-500">
            Safety guard prevents accidental <code className="font-mono">Disallow: /</code> site
            de-indexing without explicit override confirmation.
          </p>
        </div>
      </div>

      {/* 301 Redirect Manager */}
      <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-sm font-bold text-gray-900">301 / 302 Redirect Rules Manager</h2>
            <p className="text-xs text-gray-500">
              Automatic loop prevention blocks self-redirects and circular redirect chains.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 text-xs">
          <input
            type="text"
            value={newFromPath}
            onChange={(e) => setNewFromPath(e.target.value)}
            placeholder="From path (e.g. /old-smartwatch)"
            className="sm:col-span-4 px-3 py-2 border border-gray-300 rounded-lg font-mono"
          />
          <input
            type="text"
            value={newToPath}
            onChange={(e) => setNewToPath(e.target.value)}
            placeholder="To path or HTTPS URL (e.g. /gadgets/t900-ultra)"
            className="sm:col-span-5 px-3 py-2 border border-gray-300 rounded-lg font-mono"
          />
          <select
            value={newStatusCode}
            onChange={(e) => setNewStatusCode(Number(e.target.value) === 302 ? 302 : 301)}
            className="sm:col-span-1 px-2 py-2 border border-gray-300 rounded-lg bg-white font-mono"
          >
            <option value={301}>301</option>
            <option value={302}>302</option>
          </select>
          <button
            type="button"
            onClick={handleAddRedirect}
            className="sm:col-span-2 px-3 py-2 rounded-lg bg-gray-900 hover:bg-black text-white font-bold inline-flex items-center justify-center gap-1 cursor-pointer"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>Add Rule</span>
          </button>
        </div>

        {safeRedirects.length === 0 ? (
          <p className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-lg p-3">
            No custom redirect rules configured yet.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-xs text-left">
              <thead className="border-b border-gray-200 text-gray-500">
                <tr>
                  <th className="py-2">From</th>
                  <th className="py-2">To</th>
                  <th className="py-2">Code</th>
                  <th className="py-2">Hits</th>
                  <th className="py-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-100">
                {safeRedirects.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2 font-mono text-gray-900">{r.fromPath}</td>
                    <td className="py-2 font-mono text-[#006B3C]">{r.toPath}</td>
                    <td className="py-2 font-mono font-bold">{r.statusCode}</td>
                    <td className="py-2 font-mono">{r.hits}</td>
                    <td className="py-2 text-right">
                      <button
                        type="button"
                        onClick={() =>
                          setDraft({
                            ...draft,
                            redirects: safeRedirects.filter((x) => x.id !== r.id)
                          })
                        }
                        className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Bottom Row: Structured Data Validator + Rollback Snapshots + Broken/404 Logs */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {/* Structured Data JSON-LD Validator */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold text-gray-900">Structured Data (JSON-LD) Validator</h2>
            <button
              type="button"
              onClick={handleValidateJsonLd}
              className="px-3 py-1 rounded-lg bg-gray-900 hover:bg-black text-white text-xs font-bold cursor-pointer"
            >
              Validate Schema
            </button>
          </div>
          <textarea
            rows={6}
            value={jsonLdInput}
            onChange={(e) => setJsonLdInput(e.target.value)}
            className="w-full p-3 border border-gray-300 rounded-lg font-mono text-[11px] bg-gray-50"
          />
          {jsonLdValidation && (
            <div
              className={`p-2.5 rounded-lg text-xs font-semibold flex items-center gap-2 ${
                jsonLdValidation.valid
                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                  : 'bg-rose-50 text-rose-800 border border-rose-200'
              }`}
            >
              {jsonLdValidation.valid ? (
                <CheckCircle2 className="w-4 h-4 shrink-0" />
              ) : (
                <AlertTriangle className="w-4 h-4 shrink-0" />
              )}
              <span>{jsonLdValidation.message}</span>
            </div>
          )}
        </div>

        {/* Backup Snapshots & Rollback History */}
        <div className="bg-white border border-gray-200 rounded-xl p-5 shadow-xs space-y-3">
          <h2 className="text-sm font-bold text-gray-900 flex items-center gap-1.5">
            <RotateCcw className="w-4 h-4 text-[#006B3C]" />
            <span>Technical SEO Rollback Snapshots ({safeBackups.length})</span>
          </h2>
          {safeBackups.length === 0 ? (
            <p className="text-xs text-gray-500 bg-gray-50 border border-gray-200 rounded-lg p-3">
              Automatic rollback snapshots are created each time you publish robots.txt or redirect
              changes.
            </p>
          ) : (
            <div className="divide-y divide-gray-100 max-h-52 overflow-y-auto">
              {safeBackups.map((bak) => (
                <div
                  key={bak.id}
                  className="py-2 flex items-center justify-between gap-2 text-xs"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-gray-800 truncate">{bak.reason}</p>
                    <p className="text-[11px] text-gray-400">
                      {formatSyncTime(bak.createdAt)} · by {bak.createdBy} · {bak.redirects?.length ?? 0}{' '}
                      redirects
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => handleRollback(bak.id)}
                    className="px-2.5 py-1 rounded-lg border border-gray-300 hover:bg-gray-100 text-xs font-bold text-gray-700 shrink-0 cursor-pointer"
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
