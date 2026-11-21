import React, { useMemo, useState } from 'react';
import {
  Archive,
  Check,
  Clock,
  Copy,
  Edit,
  ExternalLink,
  EyeOff,
  FilePlus2,
  Globe,
  History,
  LayoutTemplate,
  Plus,
  RotateCcw,
  Search,
  Send,
  Shield,
  Trash2,
  X
} from 'lucide-react';
import type {
  CmsAdminBootstrapPayload,
  CmsMediaAsset,
  CmsPageRecord,
  CmsPageRevision,
  CmsPageStatus,
  CmsPageTemplate,
  CmsRoleCapabilities,
  CmsRoleId
} from '../../../types/cms';
import { CmsRichTextEditor } from './CmsRichTextEditor';
import {
  CmsConfirmDialog,
  CmsStatusBadge,
  cmsApiFetch,
  formatCmsDate,
  notifyCmsStorefrontUpdated,
  toDatetimeLocalValue
} from './CmsShared';

interface CmsPagesManagerProps {
  pages: CmsPageRecord[];
  templates: CmsPageTemplate[];
  mediaAssets: CmsMediaAsset[];
  role: CmsRoleId;
  capabilities: CmsRoleCapabilities;
  onBootstrapUpdate: (data: CmsAdminBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const CmsPagesManager: React.FC<CmsPagesManagerProps> = ({
  pages,
  templates,
  mediaAssets,
  role,
  capabilities,
  onBootstrapUpdate,
  showToast
}) => {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [categoryFilter, setCategoryFilter] = useState<string>('all');

  // Editor state
  const [editingPage, setEditingPage] = useState<Partial<CmsPageRecord> | null>(null);
  const [isEditorOpen, setIsEditorOpen] = useState(false);
  const [saving, setSaving] = useState(false);

  // Template picker modal
  const [showTemplatesModal, setShowTemplatesModal] = useState(false);

  // Version History Drawer
  const [historyPage, setHistoryPage] = useState<CmsPageRecord | null>(null);

  // Schedule quick modal
  const [schedulePage, setSchedulePage] = useState<CmsPageRecord | null>(null);
  const [scheduleAtValue, setScheduleAtValue] = useState('');

  // Explicit Delete confirmation
  const [deleteTarget, setDeleteTarget] = useState<CmsPageRecord | null>(null);
  const [copiedSlugId, setCopiedSlugId] = useState<string | null>(null);

  const categories = useMemo(
    () => Array.from(new Set(pages.map((p) => p.category || 'General'))),
    [pages]
  );

  const filteredPages = useMemo(() => {
    const q = search.trim().toLowerCase();
    return pages.filter((p) => {
      if (statusFilter !== 'all' && p.status !== statusFilter) return false;
      if (categoryFilter !== 'all' && p.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        p.titleEn.toLowerCase().includes(q) ||
        p.titleBn.toLowerCase().includes(q) ||
        p.slug.toLowerCase().includes(q) ||
        p.descriptionEn.toLowerCase().includes(q)
      );
    });
  }, [pages, search, statusFilter, categoryFilter]);

  const handleSaveFromEditor = async (payload: any) => {
    setSaving(true);
    try {
      const isEdit = Boolean(payload.id);
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        isEdit ? `/api/admin/cms/pages/${payload.id}` : '/api/admin/cms/pages',
        role,
        {
          method: isEdit ? 'PUT' : 'POST',
          body: JSON.stringify(payload)
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to save page.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast(isEdit ? `Updated "${payload.titleEn}".` : `Created "${payload.titleEn}".`);
      setIsEditorOpen(false);
      setEditingPage(null);
    } finally {
      setSaving(false);
    }
  };

  const handleQuickStatus = async (
    page: CmsPageRecord,
    nextStatus: CmsPageStatus,
    scheduledAt?: string | null
  ) => {
    const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
      `/api/admin/cms/pages/${page.id}/status`,
      role,
      {
        method: 'POST',
        body: JSON.stringify({ status: nextStatus, scheduledAt: scheduledAt || null })
      }
    );
    if (!res.ok || !res.data) {
      showToast(res.error || 'Unable to change status.');
      return;
    }
    onBootstrapUpdate(res.data);
    notifyCmsStorefrontUpdated();
    showToast(`"${page.titleEn}" is now ${nextStatus}.`);
  };

  const handleDuplicate = async (page: CmsPageRecord) => {
    const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
      `/api/admin/cms/pages/${page.id}/duplicate`,
      role,
      { method: 'POST' }
    );
    if (!res.ok || !res.data) {
      showToast(res.error || 'Failed to duplicate page.');
      return;
    }
    onBootstrapUpdate(res.data);
    showToast(`Created a draft copy of "${page.titleEn}".`);
  };

  const handleRestoreVersion = async (page: CmsPageRecord, rev: CmsPageRevision) => {
    const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
      `/api/admin/cms/pages/${page.id}/restore-version/${rev.id}`,
      role,
      { method: 'POST' }
    );
    if (!res.ok || !res.data) {
      showToast(res.error || 'Failed to restore revision.');
      return;
    }
    onBootstrapUpdate(res.data);
    notifyCmsStorefrontUpdated();
    const updated = res.data.pages.find((p) => p.id === page.id) || null;
    setHistoryPage(updated);
    showToast(`Restored "${page.titleEn}" to Version #${rev.version}.`);
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget) return;
    setSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/pages/${deleteTarget.id}?confirm=true`,
        role,
        { method: 'DELETE' }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Unable to delete page.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast(`Deleted "${deleteTarget.titleEn}".`);
      setDeleteTarget(null);
    } finally {
      setSaving(false);
    }
  };

  if (isEditorOpen) {
    return (
      <CmsRichTextEditor
        initialPage={editingPage}
        allPages={pages}
        mediaAssets={mediaAssets}
        capabilities={capabilities}
        saving={saving}
        onCancel={() => {
          setIsEditorOpen(false);
          setEditingPage(null);
        }}
        onSave={handleSaveFromEditor}
      />
    );
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-sm">
            <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search pages by title, Bangla title, or slug..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 focus:border-slate-900 outline-none"
            />
          </div>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white outline-none font-semibold text-slate-700"
          >
            <option value="all">All Statuses ({pages.length})</option>
            <option value="published">Published</option>
            <option value="draft">Draft</option>
            <option value="scheduled">Scheduled</option>
            <option value="unpublished">Unpublished</option>
            <option value="archived">Archived</option>
          </select>

          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white outline-none font-semibold text-slate-700"
          >
            <option value="all">All Categories</option>
            {categories.map((c) => (
              <option key={c} value={c}>
                {c}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <button
            type="button"
            disabled={!capabilities.canCreateDrafts && !capabilities.canEditPages}
            onClick={() => setShowTemplatesModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-800 cursor-pointer disabled:opacity-50"
          >
            <LayoutTemplate className="w-3.5 h-3.5 text-rose-600" />
            Page Templates (10)
          </button>

          <button
            type="button"
            disabled={!capabilities.canCreateDrafts && !capabilities.canEditPages}
            onClick={() => {
              setEditingPage(null);
              setIsEditorOpen(true);
            }}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer shadow-xs disabled:opacity-50"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Page
          </button>
        </div>
      </div>

      {/* Pages Table */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
              Store Policy, Info & Landing Pages ({filteredPages.length})
            </h3>
            <p className="text-[11px] text-slate-500 mt-0.5">
              All 5 existing core policy pages are preserved. Published pages sync live with your storefront & sitemap.xml.
            </p>
          </div>
        </div>

        {filteredPages.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No pages match your current filter.
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {filteredPages.map((page) => (
              <div
                key={page.id}
                className="p-4 sm:px-5 flex flex-col xl:flex-row xl:items-center justify-between gap-4 hover:bg-slate-50/70 transition-colors"
              >
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setEditingPage(page);
                        setIsEditorOpen(true);
                      }}
                      className="text-sm font-bold text-slate-900 hover:text-rose-600 text-left cursor-pointer"
                    >
                      {page.titleEn}
                      {page.titleBn && page.titleBn !== page.titleEn ? (
                        <span className="ml-1.5 text-xs font-semibold text-slate-500">
                          ({page.titleBn})
                        </span>
                      ) : null}
                    </button>
                    {page.isSystemPage && (
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-indigo-50 text-indigo-700 border border-indigo-200">
                        <Shield className="w-2.5 h-2.5" />
                        Core Page
                      </span>
                    )}
                    <CmsStatusBadge status={page.status} scheduledAt={page.scheduledAt} />
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px]">
                    <span className="font-mono text-emerald-700 font-semibold">{page.slug}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(`https://banglaxpress.store${page.slug}`);
                        setCopiedSlugId(page.id);
                        setTimeout(() => setCopiedSlugId(null), 1500);
                      }}
                      className="text-slate-400 hover:text-slate-700 inline-flex items-center gap-0.5 cursor-pointer"
                      title="Copy full URL"
                    >
                      {copiedSlugId === page.id ? (
                        <Check className="w-3 h-3 text-emerald-600" />
                      ) : (
                        <Copy className="w-3 h-3" />
                      )}
                    </button>
                    <span className="text-slate-300">•</span>
                    <span className="text-slate-600 font-medium">{page.category}</span>
                    <span className="text-slate-300">•</span>
                    <span className="text-slate-500">
                      Updated {formatCmsDate(page.updatedAt)} by {page.updatedBy}
                    </span>
                    {page.status === 'scheduled' && page.scheduledAt && (
                      <>
                        <span className="text-slate-300">•</span>
                        <span className="text-sky-700 font-semibold">
                          Scheduled: {formatCmsDate(page.scheduledAt)}
                        </span>
                      </>
                    )}
                  </div>

                  {page.descriptionEn && (
                    <p className="text-xs text-slate-600 line-clamp-1">{page.descriptionEn}</p>
                  )}
                </div>

                {/* Action Buttons */}
                <div className="flex items-center gap-1.5 flex-wrap shrink-0">
                  <button
                    type="button"
                    onClick={() => {
                      setEditingPage(page);
                      setIsEditorOpen(true);
                    }}
                    disabled={!capabilities.canEditPages}
                    title="Edit in Bilingual Rich Text Editor"
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer disabled:opacity-40"
                  >
                    <Edit className="w-3.5 h-3.5" />
                    Edit
                  </button>

                  {page.status === 'published' && (
                    <a
                      href={page.slug}
                      target="_blank"
                      rel="noreferrer"
                      title="View Live on Storefront"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-700"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Live
                    </a>
                  )}

                  {capabilities.canPublishPages && page.status !== 'published' && (
                    <button
                      type="button"
                      onClick={() => handleQuickStatus(page, 'published')}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-emerald-200 bg-emerald-50 hover:bg-emerald-100 text-xs font-semibold text-emerald-700 cursor-pointer"
                    >
                      <Send className="w-3.5 h-3.5" />
                      Publish
                    </button>
                  )}

                  {capabilities.canPublishPages && page.status === 'published' && (
                    <button
                      type="button"
                      onClick={() => handleQuickStatus(page, 'unpublished')}
                      title="Unpublish (hide from storefront)"
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-amber-200 bg-amber-50 hover:bg-amber-100 text-xs font-semibold text-amber-700 cursor-pointer"
                    >
                      <EyeOff className="w-3.5 h-3.5" />
                      Unpublish
                    </button>
                  )}

                  {capabilities.canPublishPages && (
                    <button
                      type="button"
                      onClick={() => {
                        setSchedulePage(page);
                        setScheduleAtValue(
                          toDatetimeLocalValue(page.scheduledAt) ||
                            toDatetimeLocalValue(new Date(Date.now() + 3600 * 1000).toISOString())
                        );
                      }}
                      title="Schedule Publication"
                      className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-sky-50 hover:text-sky-700 text-slate-600 cursor-pointer"
                    >
                      <Clock className="w-3.5 h-3.5" />
                    </button>
                  )}

                  {capabilities.canPublishPages &&
                    (page.status === 'archived' ? (
                      <button
                        type="button"
                        onClick={() => handleQuickStatus(page, 'draft')}
                        title="Restore from Archive to Draft"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={() => handleQuickStatus(page, 'archived')}
                        title="Archive Page"
                        className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer"
                      >
                        <Archive className="w-3.5 h-3.5" />
                      </button>
                    ))}

                  <button
                    type="button"
                    onClick={() => handleDuplicate(page)}
                    disabled={!capabilities.canCreateDrafts && !capabilities.canEditPages}
                    title="Duplicate Page as Draft"
                    className="p-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 cursor-pointer disabled:opacity-40"
                  >
                    <FilePlus2 className="w-3.5 h-3.5" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setHistoryPage(page)}
                    title={`Version History (${page.versions.length})`}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
                  >
                    <History className="w-3.5 h-3.5" />
                    v{page.versionCounter}
                  </button>

                  <button
                    type="button"
                    disabled={!capabilities.canDeletePages}
                    onClick={() => setDeleteTarget(page)}
                    title={
                      capabilities.canDeletePages
                        ? 'Delete Page'
                        : `Role "${capabilities.label}" cannot delete pages`
                    }
                    className="p-1.5 rounded-xl border border-rose-200 bg-white hover:bg-rose-50 text-rose-600 cursor-pointer disabled:opacity-30"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* 10 Page Templates Picker Modal */}
      {showTemplatesModal && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[86vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Create Page from BanglaXpress Templates ({templates.length})
                </h3>
                <p className="text-[11px] text-slate-500">
                  Pick a ready-made bilingual template. Your existing pages remain completely untouched.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowTemplatesModal(false)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {templates.map((tpl) => (
                <div
                  key={tpl.id}
                  className="p-4 rounded-xl border border-slate-200 hover:border-slate-900 bg-slate-50/60 flex flex-col justify-between gap-3 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between gap-2">
                      <h4 className="text-xs font-bold text-slate-900">{tpl.name}</h4>
                      <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-white border border-slate-200 text-slate-600">
                        {tpl.category}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1">{tpl.description}</p>
                    <p className="text-[10px] font-mono text-emerald-700 mt-1.5">
                      Suggested slug: {tpl.defaultSlug}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setShowTemplatesModal(false);
                      setEditingPage({
                        titleEn: tpl.titleEn,
                        titleBn: tpl.titleBn,
                        slug: tpl.defaultSlug,
                        category: tpl.category,
                        descriptionEn: tpl.description,
                        contentEn: tpl.contentEn,
                        contentBn: tpl.contentBn,
                        templateId: tpl.id,
                        status: 'draft'
                      });
                      setIsEditorOpen(true);
                    }}
                    className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer"
                  >
                    Use This Template
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Version History & Rollback Drawer Modal */}
      {historyPage && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex justify-end">
          <div className="bg-white w-full max-w-lg h-full shadow-2xl border-l border-slate-200 flex flex-col">
            <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between bg-slate-50">
              <div>
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
                  <History className="w-4 h-4 text-rose-600" />
                  Version History — {historyPage.titleEn}
                </h3>
                <p className="text-[11px] text-slate-500">
                  Current Version: #{historyPage.versionCounter} · Select any snapshot to restore safely.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setHistoryPage(null)}
                className="p-1 text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-3">
              {historyPage.versions.length === 0 ? (
                <p className="text-xs text-slate-500 text-center py-8">
                  No historical revisions recorded yet.
                </p>
              ) : (
                historyPage.versions.map((rev) => (
                  <div
                    key={rev.id}
                    className="p-4 rounded-xl border border-slate-200 bg-white space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="px-2 py-0.5 rounded-lg bg-slate-900 text-white text-[11px] font-bold">
                          v{rev.version}
                        </span>
                        <CmsStatusBadge status={rev.status} />
                      </div>
                      <span className="text-[11px] text-slate-500">
                        {formatCmsDate(rev.editedAt)}
                      </span>
                    </div>
                    <p className="text-xs font-bold text-slate-900">{rev.titleEn}</p>
                    <p className="text-[11px] text-slate-600">
                      Edited by <span className="font-semibold">{rev.editedBy}</span> —{' '}
                      {rev.summaryNote}
                    </p>
                    <div
                      className="text-[11px] text-slate-500 bg-slate-50 border border-slate-100 rounded-lg p-2.5 max-h-24 overflow-hidden"
                      dangerouslySetInnerHTML={{
                        __html: rev.contentEn.slice(0, 260) + (rev.contentEn.length > 260 ? '...' : '')
                      }}
                    />
                    <div className="pt-1 flex justify-end">
                      <button
                        type="button"
                        disabled={!capabilities.canEditPages}
                        onClick={() => handleRestoreVersion(historyPage, rev)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-xs font-bold cursor-pointer disabled:opacity-40"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Restore This Version
                      </button>
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* Quick Schedule Modal */}
      {schedulePage && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-sm w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Schedule Publication</h4>
              <button
                type="button"
                onClick={() => setSchedulePage(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-600">
              Choose when <span className="font-bold">{schedulePage.titleEn}</span> should
              automatically publish to your live storefront.
            </p>
            <input
              type="datetime-local"
              value={scheduleAtValue}
              onChange={(e) => setScheduleAtValue(e.target.value)}
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setSchedulePage(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  if (!scheduleAtValue) return;
                  await handleQuickStatus(
                    schedulePage,
                    'scheduled',
                    new Date(scheduleAtValue).toISOString()
                  );
                  setSchedulePage(null);
                }}
                className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
              >
                Schedule Page
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Explicit Delete Confirmation Modal */}
      <CmsConfirmDialog
        open={Boolean(deleteTarget)}
        title="Permanently Delete Page?"
        message={`Are you sure you want to permanently delete "${deleteTarget?.titleEn}" (${deleteTarget?.slug})? This removes all page content and revision snapshots.`}
        confirmLabel="Yes, Delete Page"
        busy={saving}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
