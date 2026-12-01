import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileEdit,
  FileText,
  History,
  Image as ImageIcon,
  Layers,
  Link2,
  Megaphone,
  Navigation,
  RefreshCw,
  Search,
  Settings,
  Shield,
  Sparkles
} from 'lucide-react';
import type { CmsAdminBootstrapPayload, CmsRoleCapabilities, CmsRoleId } from '../../../types/cms';
import type { MediaItem } from './ShopifyMediaDetailEditor';
import { BX_CMS_UPDATED_EVENT, cmsApiFetch, formatCmsDate } from '../Cms/CmsShared';
import { CmsPagesManager } from '../Cms/CmsPagesManager';
import { CmsMediaLibrary } from '../Cms/CmsMediaLibrary';
import { CmsNavigationManager } from '../Cms/CmsNavigationManager';
import { CmsBannersManager, CmsPromotionsManager } from '../Cms/CmsBannersAndPromosManager';
import {
  CmsActivityHistoryPanel,
  CmsSeoSocialManager,
  CmsSettingsPanel,
  CmsSupportPanel
} from '../Cms/CmsSeoSupportSettingsActivity';

export type { MediaItem };

interface ShopifyContentViewProps {
  showToast?: (message: string) => void;
}

type CmsSectionTab =
  | 'pages'
  | 'media'
  | 'banners'
  | 'navigation'
  | 'promotions'
  | 'seo'
  | 'settings'
  | 'activity';

const DEFAULT_SUPER_ADMIN_CAP: CmsRoleCapabilities = {
  role: 'super_admin',
  label: 'Super Admin',
  description: 'Full access across all CMS modules',
  canCreateDrafts: true,
  canEditPages: true,
  canPublishPages: true,
  canDeletePages: true,
  canManageNavigation: true,
  canManageMedia: true,
  canDeleteMedia: true,
  canManageBanners: true,
  canManagePromotions: true,
  canManageSupportAndSettings: true
};

export const ShopifyContentView: React.FC<ShopifyContentViewProps> = ({
  showToast = (_msg: string) => {}
}) => {
  const [activeSection, setActiveSection] = useState<CmsSectionTab>('pages');
  const [settingsSubTab, setSettingsSubTab] = useState<'support' | 'system'>('support');
  const [activeRole, setActiveRole] = useState<CmsRoleId>('super_admin');
  const [bootstrap, setBootstrap] = useState<CmsAdminBootstrapPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        '/api/admin/cms/bootstrap',
        activeRole
      );
      if (!res.ok || !res.data) {
        setLoadError(res.error || 'Unable to load Content & Media Management data.');
        return;
      }
      setBootstrap(res.data);
    } catch {
      setLoadError('Network error connecting to BanglaXpress CMS API.');
    } finally {
      setLoading(false);
    }
  }, [activeRole]);

  useEffect(() => {
    loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    const handleCmsUpdated = () => {
      loadBootstrap();
    };
    window.addEventListener(BX_CMS_UPDATED_EVENT, handleCmsUpdated);
    return () => window.removeEventListener(BX_CMS_UPDATED_EVENT, handleCmsUpdated);
  }, [loadBootstrap]);

  const capabilities: CmsRoleCapabilities =
    bootstrap?.roles?.find((r) => r.role === activeRole) || DEFAULT_SUPER_ADMIN_CAP;

  const summary = bootstrap?.summary;

  const navTabs: Array<{
    id: CmsSectionTab;
    label: string;
    subtitle: string;
    badge?: string | number;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    {
      id: 'pages',
      label: 'Pages Management',
      subtitle: 'Create, edit, publish & schedule',
      badge: summary?.totalPages,
      icon: FileText
    },
    {
      id: 'media',
      label: 'Media Library',
      subtitle: 'Images, videos, PDFs & crop',
      badge: summary?.totalMediaFiles,
      icon: ImageIcon
    },
    {
      id: 'banners',
      label: 'Hero Banners',
      subtitle: 'Desktop, mobile & campaigns',
      badge: summary?.activeBanners,
      icon: Layers
    },
    {
      id: 'navigation',
      label: 'Navigation & Footer',
      subtitle: 'Drag-and-drop menu links',
      badge: summary?.brokenLinksCount ? `${summary.brokenLinksCount} issue` : bootstrap?.navigationLinks.length,
      icon: Navigation
    },
    {
      id: 'promotions',
      label: 'Promotional Content',
      subtitle: 'Offers, announcements & CTAs',
      badge: summary?.activePromotions,
      icon: Megaphone
    },
    {
      id: 'seo',
      label: 'SEO & Social Sharing',
      subtitle: 'Meta tags, canonical & SERP',
      icon: Search
    },
    {
      id: 'settings',
      label: 'Support & Settings',
      subtitle: 'FAQs, contact inbox & RBAC',
      badge:
        bootstrap?.contactSubmissions.filter((m) => m.status === 'new').length || undefined,
      icon: Settings
    },
    {
      id: 'activity',
      label: 'Activity History',
      subtitle: 'Who changed what and when',
      badge: bootstrap?.activityLogs.length,
      icon: History
    }
  ];

  return (
    <div className="space-y-5 pb-10">
      {/* Header Bar */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs p-4 sm:p-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-10 h-10 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center shrink-0">
            <ImageIcon className="w-5 h-5" />
          </div>
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg font-black text-slate-900 tracking-tight">
                Content & Media Management
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                Live DB Connected · https://banglaxpress.store
              </span>
            </div>
            <p className="text-xs text-slate-500 mt-0.5">
              Manage pages, media assets, hero banners, footer/header links, promotions, SEO & customer support from one unified CMS.
            </p>
          </div>
        </div>

        {/* RBAC Role Switcher + Refresh */}
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1.5 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <Shield className="w-3.5 h-3.5 text-rose-600" />
            <span className="text-[11px] font-bold text-slate-600">Active Role:</span>
            <select
              aria-label="Active CMS Role"
              value={activeRole}
              onChange={(e) => {
                setActiveRole(e.target.value as CmsRoleId);
                showToast(`Switched active CMS permission profile to "${e.target.value}".`);
              }}
              className="text-xs font-bold text-slate-900 bg-transparent outline-none cursor-pointer"
            >
              {(bootstrap?.roles || [DEFAULT_SUPER_ADMIN_CAP]).map((r) => (
                <option key={r.role} value={r.role}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={loadBootstrap}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Sync CMS
          </button>
        </div>
      </div>

      {/* 8 Real-DB Summary KPI Cards */}
      {summary && (
        <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-3">
          <button
            type="button"
            onClick={() => setActiveSection('pages')}
            className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-slate-400 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold text-slate-500">Total Pages</p>
            <p className="text-xl font-black text-slate-900 mt-1">{summary.totalPages}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">All records</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('pages')}
            className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-emerald-400 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold text-slate-500">Published</p>
            <p className="text-xl font-black text-emerald-700 mt-1">{summary.publishedPages}</p>
            <p className="text-[10px] text-emerald-600 mt-0.5 flex items-center gap-1">
              <CheckCircle2 className="w-3 h-3" /> Live on site
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('pages')}
            className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-violet-400 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold text-slate-500">Draft Pages</p>
            <p className="text-xl font-black text-violet-700 mt-1">{summary.draftPages}</p>
            <p className="text-[10px] text-violet-600 mt-0.5 flex items-center gap-1">
              <FileEdit className="w-3 h-3" /> In progress
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('pages')}
            className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-sky-400 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold text-slate-500">Scheduled</p>
            <p className="text-xl font-black text-sky-700 mt-1">{summary.scheduledPages}</p>
            <p className="text-[10px] text-sky-600 mt-0.5 flex items-center gap-1">
              <Clock className="w-3 h-3" /> Auto-publish
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('media')}
            className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-slate-400 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold text-slate-500">Media Files</p>
            <p className="text-xl font-black text-slate-900 mt-1">{summary.totalMediaFiles}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">Images, Video, PDF</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('banners')}
            className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-rose-400 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold text-slate-500">Active Banners</p>
            <p className="text-xl font-black text-rose-600 mt-1">{summary.activeBanners}</p>
            <p className="text-[10px] text-slate-400 mt-0.5">{summary.activePromotions} active promos</p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('navigation')}
            className={`bg-white rounded-2xl border p-3.5 text-left transition-colors cursor-pointer ${
              summary.brokenLinksCount > 0
                ? 'border-amber-300 bg-amber-50/40'
                : 'border-slate-200 hover:border-emerald-400'
            }`}
          >
            <p className="text-[11px] font-semibold text-slate-500">Broken Links</p>
            <p
              className={`text-xl font-black mt-1 ${
                summary.brokenLinksCount > 0 ? 'text-amber-700' : 'text-emerald-700'
              }`}
            >
              {summary.brokenLinksCount}
            </p>
            <p className="text-[10px] text-slate-500 mt-0.5 flex items-center gap-1">
              {summary.brokenLinksCount > 0 ? (
                <>
                  <AlertTriangle className="w-3 h-3 text-amber-600" /> Needs check
                </>
              ) : (
                <>
                  <Link2 className="w-3 h-3 text-emerald-600" /> All healthy
                </>
              )}
            </p>
          </button>

          <button
            type="button"
            onClick={() => setActiveSection('activity')}
            className="bg-white rounded-2xl border border-slate-200 p-3.5 text-left hover:border-slate-400 transition-colors cursor-pointer"
          >
            <p className="text-[11px] font-semibold text-slate-500">Recent Update</p>
            <p className="text-xs font-bold text-slate-900 mt-1 truncate">
              {summary.recentlyUpdatedPages[0]?.titleEn || 'All up to date'}
            </p>
            <p className="text-[10px] text-slate-400 mt-0.5 truncate">
              {summary.recentlyUpdatedPages[0]
                ? formatCmsDate(summary.recentlyUpdatedPages[0].updatedAt)
                : 'No updates'}
            </p>
          </button>
        </div>
      )}

      {/* Main Structured CMS Menu Bar */}
      <div className="grid grid-cols-2 sm:grid-cols-4 xl:grid-cols-8 gap-2">
        {navTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeSection === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveSection(tab.id)}
              className={`p-3 rounded-2xl border text-left transition-all cursor-pointer flex flex-col justify-between gap-1.5 ${
                active
                  ? 'bg-slate-900 border-slate-900 text-white shadow-sm'
                  : 'bg-white border-slate-200 text-slate-800 hover:border-slate-400'
              }`}
            >
              <div className="flex items-center justify-between gap-1">
                <Icon className={`w-4 h-4 ${active ? 'text-rose-400' : 'text-slate-600'}`} />
                {tab.badge !== undefined && (
                  <span
                    className={`px-1.5 py-0.5 rounded-full text-[10px] font-bold ${
                      active ? 'bg-white/15 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {tab.badge}
                  </span>
                )}
              </div>
              <div>
                <p className="text-xs font-bold leading-tight">{tab.label}</p>
                <p
                  className={`text-[10px] leading-tight mt-0.5 line-clamp-1 ${
                    active ? 'text-slate-300' : 'text-slate-400'
                  }`}
                >
                  {tab.subtitle}
                </p>
              </div>
            </button>
          );
        })}
      </div>

      {/* Loading / Error State */}
      {loadError && (
        <div className="bg-rose-50 border border-rose-200 rounded-2xl p-4 flex items-center justify-between text-xs text-rose-700 font-semibold">
          <span>{loadError}</span>
          <button
            type="button"
            onClick={loadBootstrap}
            className="px-3 py-1.5 rounded-xl bg-rose-600 text-white font-bold cursor-pointer"
          >
            Retry
          </button>
        </div>
      )}

      {!bootstrap && loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center text-xs text-slate-500">
          Loading BanglaXpress Content & Media Management System...
        </div>
      ) : bootstrap ? (
        <div>
          {activeSection === 'pages' && (
            <CmsPagesManager
              pages={bootstrap.pages}
              templates={bootstrap.templates}
              mediaAssets={bootstrap.mediaAssets}
              role={activeRole}
              capabilities={capabilities}
              onBootstrapUpdate={setBootstrap}
              showToast={showToast}
            />
          )}

          {activeSection === 'media' && (
            <CmsMediaLibrary
              mediaFolders={bootstrap.mediaFolders}
              mediaAssets={bootstrap.mediaAssets}
              role={activeRole}
              capabilities={capabilities}
              onBootstrapUpdate={setBootstrap}
              showToast={showToast}
            />
          )}

          {activeSection === 'banners' && (
            <CmsBannersManager
              banners={bootstrap.heroBanners}
              mediaAssets={bootstrap.mediaAssets}
              role={activeRole}
              capabilities={capabilities}
              onBootstrapUpdate={setBootstrap}
              showToast={showToast}
            />
          )}

          {activeSection === 'navigation' && (
            <CmsNavigationManager
              links={bootstrap.navigationLinks}
              linkIssues={bootstrap.linkIssues}
              pages={bootstrap.pages}
              role={activeRole}
              capabilities={capabilities}
              onBootstrapUpdate={setBootstrap}
              showToast={showToast}
            />
          )}

          {activeSection === 'promotions' && (
            <CmsPromotionsManager
              promotions={bootstrap.promotions}
              pages={bootstrap.pages}
              role={activeRole}
              capabilities={capabilities}
              onBootstrapUpdate={setBootstrap}
              showToast={showToast}
            />
          )}

          {activeSection === 'seo' && (
            <CmsSeoSocialManager
              pages={bootstrap.pages}
              seoAnalyses={bootstrap.seoAnalyses}
              role={activeRole}
              capabilities={capabilities}
              onBootstrapUpdate={setBootstrap}
              showToast={showToast}
            />
          )}

          {activeSection === 'settings' && (
            <div className="space-y-4">
              <div className="flex items-center gap-2 bg-white p-2 rounded-2xl border border-slate-200 w-fit">
                <button
                  type="button"
                  onClick={() => setSettingsSubTab('support')}
                  className={`px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    settingsSubTab === 'support'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Customer Support, FAQs & Contact Inbox (
                  {bootstrap.contactSubmissions.filter((m) => m.status === 'new').length} new)
                </button>
                <button
                  type="button"
                  onClick={() => setSettingsSubTab('system')}
                  className={`px-4 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                    settingsSubTab === 'system'
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  Content Settings & RBAC Matrix
                </button>
              </div>

              {settingsSubTab === 'support' ? (
                <CmsSupportPanel
                  support={bootstrap.support}
                  submissions={bootstrap.contactSubmissions}
                  emailTransportStatus={bootstrap.emailTransportStatus}
                  role={activeRole}
                  capabilities={capabilities}
                  onBootstrapUpdate={setBootstrap}
                  showToast={showToast}
                />
              ) : (
                <CmsSettingsPanel
                  settings={bootstrap.settings}
                  roles={bootstrap.roles}
                  activeRole={activeRole}
                  capabilities={capabilities}
                  onBootstrapUpdate={setBootstrap}
                  showToast={showToast}
                />
              )}
            </div>
          )}

          {activeSection === 'activity' && (
            <CmsActivityHistoryPanel logs={bootstrap.activityLogs} />
          )}
        </div>
      ) : null}
    </div>
  );
};
