import React, { useCallback, useEffect, useState } from 'react';
import { RefreshCw, AlertCircle } from 'lucide-react';
import type { Order, Product } from '../../../types';
import type {
  DateRangeSelection,
  Ga4ReportPayload,
  GscReportPayload,
  MetaAdsReportPayload,
  SeoMarketingBootstrapPayload,
  SeoMarketingSubmenuTab
} from '../../../types/seoMarketing';
import { buildDateRangeFromPreset, safeParseJsonResponse } from './shared';
import { SeoOverviewView } from './SeoOverviewView';
import { SeoManagerView } from './SeoManagerView';
import { AeoManagerView } from './AeoManagerView';
import { TechnicalSeoView } from './TechnicalSeoView';
import { SpeedOptimizerView } from './SpeedOptimizerView';
import { GoogleAnalyticsView, SearchConsoleView } from './GoogleAnalyticsAndGscViews';
import { MetaPixelView, MetaAdsReportsView } from './MetaPixelAndAdsViews';
import { MarketingIntelligenceView } from './MarketingIntelligenceView';
import {
  AiRecommendationsView,
  ReportsAlertsAndIntegrationsView
} from './AiAndReportsViews';
import { adminFetch } from '../../../utils/adminAuth';

interface SeoMarketingHubProps {
  activeSubmenu: SeoMarketingSubmenuTab;
  onSelectSubmenu: (tab: SeoMarketingSubmenuTab) => void;
  orders: Order[];
  products: Product[];
  showToast: (msg: string) => void;
}

export const SeoMarketingHub: React.FC<SeoMarketingHubProps> = ({
  activeSubmenu,
  onSelectSubmenu,
  orders,
  products,
  showToast
}) => {
  const [bootstrap, setBootstrap] = useState<SeoMarketingBootstrapPayload | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [dateRange, setDateRange] = useState<DateRangeSelection>(() =>
    buildDateRangeFromPreset('30d')
  );
  const [ga4Report, setGa4Report] = useState<Ga4ReportPayload | null>(null);
  const [gscReport, setGscReport] = useState<GscReportPayload | null>(null);
  const [metaAdsReport, setMetaAdsReport] = useState<MetaAdsReportPayload | null>(null);
  const [isSyncingReports, setIsSyncingReports] = useState(false);

  const [selectedSeoPageKey, setSelectedSeoPageKey] = useState<string | null>(null);
  const [reportsInitialSubTab, setReportsInitialSubTab] = useState<
    'reports' | 'integrations' | 'logs'
  >('reports');

  const fetchBootstrap = useCallback(async () => {
    try {
      const res = await adminFetch('/api/admin/seo-marketing/bootstrap');
      const json = await safeParseJsonResponse(res);
      if (!res.ok || !json.ok) {
        throw new Error(json.error || 'Failed to load SEO & Marketing dashboard');
      }
      setBootstrap(json.data);
      setLoadError(null);
    } catch (err: any) {
      setLoadError(err?.message || 'Unable to reach SEO & Marketing backend.');
    } finally {
      setIsLoading(false);
    }
  }, []);

  const fetchConnectedReports = useCallback(
    async (range: DateRangeSelection, forceRefresh = false) => {
      setIsSyncingReports(true);
      const qs = new URLSearchParams({
        preset: range.preset,
        startDate: range.startDate,
        endDate: range.endDate,
        refresh: forceRefresh ? 'true' : 'false'
      }).toString();

      try {
        const [gscRes, ga4Res, metaRes] = await Promise.all([
          adminFetch(`/api/admin/seo-marketing/gsc/report?${qs}`).then((r) => r.json()).catch(() => null),
          adminFetch(`/api/admin/seo-marketing/ga4/report?${qs}`).then((r) => r.json()).catch(() => null),
          adminFetch(`/api/admin/seo-marketing/meta-ads/report?${qs}`).then((r) => r.json()).catch(() => null)
        ]);
        if (gscRes?.report) setGscReport(gscRes.report);
        if (ga4Res?.report) setGa4Report(ga4Res.report);
        if (metaRes?.report) setMetaAdsReport(metaRes.report);
      } finally {
        setIsSyncingReports(false);
      }
    },
    []
  );

  useEffect(() => {
    fetchBootstrap();
  }, [fetchBootstrap]);

  useEffect(() => {
    fetchConnectedReports(dateRange, false);
  }, [dateRange, fetchConnectedReports]);

  const handleSyncAll = async () => {
    setIsSyncingReports(true);
    try {
      await adminFetch('/api/admin/seo-marketing/audit/run', { method: 'POST' })
        .then((r) => r.json())
        .then((json) => {
          if (json?.data) setBootstrap(json.data);
        });
      await fetchConnectedReports(dateRange, true);
      showToast('SEO audit & connected marketing sources synchronized!');
    } finally {
      setIsSyncingReports(false);
    }
  };

  const handleOpenIntegrations = () => {
    setReportsInitialSubTab('integrations');
    onSelectSubmenu('seo_mkt_reports');
  };

  const handleSelectPageToEdit = (pageKey: string) => {
    setSelectedSeoPageKey(pageKey);
    onSelectSubmenu('seo_mkt_manager');
  };

  if (isLoading) {
    return (
      <div className="max-w-7xl mx-auto py-16 flex flex-col items-center justify-center gap-3 text-gray-500">
        <RefreshCw className="w-6 h-6 animate-spin text-[#006B3C]" />
        <p className="text-xs font-semibold">Loading BanglaXpress SEO & Marketing Intelligence...</p>
      </div>
    );
  }

  if (loadError || !bootstrap) {
    return (
      <div className="max-w-2xl mx-auto my-10 bg-white border border-rose-200 rounded-2xl p-6 text-center space-y-3">
        <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
        <p className="text-sm font-bold text-gray-900">Could not load SEO & Marketing Hub</p>
        <p className="text-xs text-gray-600">{loadError}</p>
        <button
          type="button"
          onClick={fetchBootstrap}
          className="px-4 py-2 rounded-lg bg-[#006B3C] text-white text-xs font-bold cursor-pointer"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="max-w-7xl mx-auto pb-10">
      {activeSubmenu === 'seo_mkt_overview' && (
        <SeoOverviewView
          bootstrap={bootstrap}
          dateRange={dateRange}
          onChangeDateRange={setDateRange}
          gscReport={gscReport}
          ga4Report={ga4Report}
          isSyncing={isSyncingReports}
          onSyncAll={handleSyncAll}
          onNavigateTab={onSelectSubmenu}
          onOpenIntegrations={handleOpenIntegrations}
          onSelectPageToEdit={handleSelectPageToEdit}
        />
      )}

      {activeSubmenu === 'seo_mkt_manager' && (
        <SeoManagerView
          bootstrap={bootstrap}
          initialSelectedPageKey={selectedSeoPageKey}
          onBootstrapUpdated={setBootstrap}
          showToast={showToast}
        />
      )}

      {activeSubmenu === 'seo_mkt_aeo' && (
        <AeoManagerView
          bootstrap={bootstrap}
          onBootstrapUpdated={setBootstrap}
          showToast={showToast}
        />
      )}

      {activeSubmenu === 'seo_mkt_technical' && (
        <TechnicalSeoView
          bootstrap={bootstrap}
          onBootstrapUpdated={setBootstrap}
          showToast={showToast}
        />
      )}

      {activeSubmenu === 'seo_mkt_speed' && (
        <SpeedOptimizerView
          bootstrap={bootstrap}
          onBootstrapUpdated={setBootstrap}
          showToast={showToast}
        />
      )}

      {activeSubmenu === 'seo_mkt_ga4' && (
        <GoogleAnalyticsView
          report={ga4Report}
          dateRange={dateRange}
          onChangeDateRange={setDateRange}
          isSyncing={isSyncingReports}
          onSync={() => fetchConnectedReports(dateRange, true)}
          onOpenIntegrations={handleOpenIntegrations}
        />
      )}

      {activeSubmenu === 'seo_mkt_gsc' && (
        <SearchConsoleView
          report={gscReport}
          dateRange={dateRange}
          onChangeDateRange={setDateRange}
          isSyncing={isSyncingReports}
          onSync={() => fetchConnectedReports(dateRange, true)}
          onOpenIntegrations={handleOpenIntegrations}
        />
      )}

      {activeSubmenu === 'seo_mkt_meta_pixel' && (
        <MetaPixelView
          bootstrap={bootstrap}
          onBootstrapUpdated={setBootstrap}
          showToast={showToast}
        />
      )}

      {activeSubmenu === 'seo_mkt_meta_ads' && (
        <MetaAdsReportsView
          report={metaAdsReport}
          dateRange={dateRange}
          onChangeDateRange={setDateRange}
          isSyncing={isSyncingReports}
          onSync={() => fetchConnectedReports(dateRange, true)}
          onOpenIntegrations={handleOpenIntegrations}
        />
      )}

      {activeSubmenu === 'seo_mkt_intelligence' && (
        <MarketingIntelligenceView
          bootstrap={bootstrap}
          onBootstrapUpdated={setBootstrap}
          showToast={showToast}
          orders={orders}
          products={products}
          dateRange={dateRange}
          onChangeDateRange={setDateRange}
          ga4Report={ga4Report}
          gscReport={gscReport}
          metaAdsReport={metaAdsReport}
          isSyncing={isSyncingReports}
          onSyncAll={handleSyncAll}
          onNavigateTab={onSelectSubmenu}
          onOpenIntegrations={handleOpenIntegrations}
        />
      )}

      {activeSubmenu === 'seo_mkt_ai' && (
        <AiRecommendationsView
          bootstrap={bootstrap}
          orders={orders}
          products={products}
          ga4Report={ga4Report}
          gscReport={gscReport}
          metaAdsReport={metaAdsReport}
          onBootstrapUpdated={setBootstrap}
          onNavigateTab={onSelectSubmenu}
          onSelectPageToEdit={handleSelectPageToEdit}
          showToast={showToast}
        />
      )}

      {activeSubmenu === 'seo_mkt_reports' && (
        <ReportsAlertsAndIntegrationsView
          bootstrap={bootstrap}
          initialSubTab={reportsInitialSubTab}
          onBootstrapUpdated={setBootstrap}
          showToast={showToast}
        />
      )}
    </div>
  );
};
