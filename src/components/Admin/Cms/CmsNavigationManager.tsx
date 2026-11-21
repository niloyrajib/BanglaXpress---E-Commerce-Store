import React, { useMemo, useState } from 'react';
import {
  DndContext,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
  type DragEndEvent
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
  arrayMove
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  AlertTriangle,
  Check,
  Edit,
  ExternalLink,
  GripVertical,
  Link2,
  Plus,
  RefreshCw,
  Trash2,
  X
} from 'lucide-react';
import type {
  CmsAdminBootstrapPayload,
  CmsLinkValidationIssue,
  CmsNavigationLink,
  CmsNavMenuLocation,
  CmsPageRecord,
  CmsRoleCapabilities,
  CmsRoleId
} from '../../../types/cms';
import { CmsConfirmDialog, cmsApiFetch, notifyCmsStorefrontUpdated } from './CmsShared';

interface CmsNavigationManagerProps {
  links: CmsNavigationLink[];
  linkIssues: CmsLinkValidationIssue[];
  pages: CmsPageRecord[];
  role: CmsRoleId;
  capabilities: CmsRoleCapabilities;
  onBootstrapUpdate: (data: CmsAdminBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

const MENU_LOCATIONS: Array<{ id: CmsNavMenuLocation; label: string; group: string }> = [
  { id: 'footer_support', label: 'Footer: Customer Support', group: 'Footer' },
  { id: 'footer_policies', label: 'Footer: Policies & Info', group: 'Footer' },
  { id: 'footer_shopping', label: 'Footer: Shopping', group: 'Footer' },
  { id: 'footer_account', label: 'Footer: Account', group: 'Footer' },
  { id: 'header_main', label: 'Header Main Navigation', group: 'Header' },
  { id: 'header_category', label: 'Category Navigation', group: 'Header' },
  { id: 'header_promo', label: 'Promotional Header Links', group: 'Header' },
  { id: 'custom', label: 'Custom Links', group: 'Custom' }
];

interface SortableLinkRowProps {
  link: CmsNavigationLink;
  issue?: CmsLinkValidationIssue;
  parentLabel?: string;
  canManage: boolean;
  onEdit: (lnk: CmsNavigationLink) => void;
  onToggleActive: (lnk: CmsNavigationLink) => void;
  onDelete: (lnk: CmsNavigationLink) => void;
}

const SortableLinkRow: React.FC<SortableLinkRowProps> = ({
  link,
  issue,
  parentLabel,
  canManage,
  onEdit,
  onToggleActive,
  onDelete
}) => {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: link.id,
    disabled: !canManage
  });

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    zIndex: isDragging ? 20 : undefined
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`p-3.5 sm:px-5 bg-white flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
        isDragging ? 'shadow-xl ring-2 ring-rose-500 rounded-xl' : ''
      }`}
    >
      <div className="flex items-start sm:items-center gap-3 min-w-0 flex-1">
        <button
          type="button"
          {...attributes}
          {...listeners}
          disabled={!canManage}
          title="Drag to reorder"
          className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-grab active:cursor-grabbing disabled:opacity-30 shrink-0"
        >
          <GripVertical className="w-4 h-4" />
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-bold text-slate-900">{link.labelEn}</span>
            {link.labelBn && link.labelBn !== link.labelEn && (
              <span className="text-[11px] text-slate-500 font-medium">({link.labelBn})</span>
            )}
            <span
              className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                link.linkType === 'external'
                  ? 'bg-sky-50 text-sky-700 border border-sky-200'
                  : 'bg-slate-100 text-slate-700'
              }`}
            >
              {link.linkType === 'external' ? 'External' : 'Internal'}
            </span>
            {link.openInNewTab && (
              <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-slate-500">
                <ExternalLink className="w-2.5 h-2.5" /> New Tab
              </span>
            )}
            {parentLabel && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-violet-50 text-violet-700">
                Sub-item of: {parentLabel}
              </span>
            )}
            {!link.active && (
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-200 text-slate-600">
                Hidden
              </span>
            )}
          </div>

          <p className="text-[11px] font-mono text-emerald-700 mt-0.5 truncate">{link.url}</p>

          {issue && (
            <p className="mt-1 inline-flex items-center gap-1 text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-lg">
              <AlertTriangle className="w-3 h-3 shrink-0" />
              {issue.message}
            </p>
          )}
        </div>
      </div>

      <div className="flex items-center gap-1.5 shrink-0 pl-8 sm:pl-0">
        <button
          type="button"
          disabled={!canManage}
          onClick={() => onToggleActive(link)}
          className={`px-2.5 py-1 rounded-xl text-[11px] font-bold border cursor-pointer disabled:opacity-40 ${
            link.active
              ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
              : 'bg-slate-100 text-slate-600 border-slate-200'
          }`}
        >
          {link.active ? 'Active' : 'Inactive'}
        </button>

        <button
          type="button"
          disabled={!canManage}
          onClick={() => onEdit(link)}
          className="p-1.5 rounded-xl border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer disabled:opacity-40"
          title="Edit Link"
        >
          <Edit className="w-3.5 h-3.5" />
        </button>

        <button
          type="button"
          disabled={!canManage}
          onClick={() => onDelete(link)}
          className="p-1.5 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 cursor-pointer disabled:opacity-40"
          title="Delete Link"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );
};

export const CmsNavigationManager: React.FC<CmsNavigationManagerProps> = ({
  links,
  linkIssues,
  pages,
  role,
  capabilities,
  onBootstrapUpdate,
  showToast
}) => {
  const [activeLocation, setActiveLocation] = useState<CmsNavMenuLocation>('footer_support');
  const [editingLink, setEditingLink] = useState<Partial<CmsNavigationLink> | null>(null);
  const [pendingConfirmPayload, setPendingConfirmPayload] = useState<{
    payload: any;
    issues: CmsLinkValidationIssue[];
  } | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<CmsNavigationLink | null>(null);
  const [busy, setBusy] = useState(false);

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }));

  const locationLinks = useMemo(() => {
    return links
      .filter((l) => l.menuLocation === activeLocation)
      .sort((a, b) => a.sortOrder - b.sortOrder);
  }, [links, activeLocation]);

  const issueByLinkId = useMemo(() => {
    const map = new Map<string, CmsLinkValidationIssue>();
    linkIssues.forEach((iss) => map.set(iss.linkId, iss));
    return map;
  }, [linkIssues]);

  const handleSaveLink = async (payload: any, confirmBrokenLinks = false) => {
    setBusy(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        '/api/admin/cms/navigation',
        role,
        {
          method: 'POST',
          body: JSON.stringify({ ...payload, confirmBrokenLinks })
        }
      );

      if (res.status === 409 && res.requiresConfirmation) {
        setPendingConfirmPayload({ payload, issues: res.issues || [] });
        return;
      }

      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to save navigation link.');
        return;
      }

      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      setEditingLink(null);
      setPendingConfirmPayload(null);
      showToast(`Saved link "${payload.labelEn}".`);
    } finally {
      setBusy(false);
    }
  };

  const handleDragEnd = async (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = locationLinks.findIndex((i) => i.id === active.id);
    const newIndex = locationLinks.findIndex((i) => i.id === over.id);
    if (oldIndex < 0 || newIndex < 0) return;

    const reordered = arrayMove<CmsNavigationLink>(locationLinks, oldIndex, newIndex);
    const orderedIds = reordered.map((l) => l.id);

    const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
      '/api/admin/cms/navigation/reorder',
      role,
      {
        method: 'PUT',
        body: JSON.stringify({ orderedIds })
      }
    );
    if (!res.ok || !res.data) {
      showToast(res.error || 'Failed to reorder links.');
      return;
    }
    onBootstrapUpdate(res.data);
    notifyCmsStorefrontUpdated();
    showToast('Updated link display order on storefront.');
  };

  const handleValidateAll = async () => {
    const res = await cmsApiFetch('/api/admin/cms/navigation/validate', role);
    if (res.ok) {
      const count = Array.isArray(res.issues) ? res.issues.length : 0;
      showToast(
        count === 0
          ? 'All navigation & footer links verified cleanly!'
          : `Found ${count} link warning(s). Check highlighted rows.`
      );
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setBusy(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/navigation/${deleteTarget.id}`,
        role,
        { method: 'DELETE' }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to delete link.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast(`Removed "${deleteTarget.labelEn}".`);
      setDeleteTarget(null);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      {/* Global Broken Links Alert */}
      {linkIssues.length > 0 && (
        <div className="bg-amber-50 border border-amber-200 rounded-2xl p-4 flex items-start gap-3">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="flex-1 text-xs">
            <p className="font-bold text-amber-900">
              {linkIssues.length} Broken or Unpublished Navigation Link Issue(s) Detected
            </p>
            <ul className="mt-1 space-y-0.5 text-amber-800">
              {linkIssues.slice(0, 4).map((iss) => (
                <li key={iss.linkId}>
                  • <span className="font-semibold">{iss.label}</span> ({iss.url}): {iss.message}
                </li>
              ))}
            </ul>
          </div>
          <button
            type="button"
            onClick={handleValidateAll}
            className="px-3 py-1.5 rounded-xl bg-white border border-amber-300 text-xs font-bold text-amber-800 hover:bg-amber-100 cursor-pointer shrink-0 inline-flex items-center gap-1"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Re-check
          </button>
        </div>
      )}

      {/* Menu Section Selector Tabs */}
      <div className="bg-white p-3 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5">
          {MENU_LOCATIONS.map((loc) => {
            const count = links.filter((l) => l.menuLocation === loc.id).length;
            const issuesInLoc = links.filter(
              (l) => l.menuLocation === loc.id && issueByLinkId.has(l.id)
            ).length;
            return (
              <button
                key={loc.id}
                type="button"
                onClick={() => setActiveLocation(loc.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                  activeLocation === loc.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                <span>{loc.label}</span>
                <span className="text-[10px] opacity-80">({count})</span>
                {issuesInLoc > 0 && (
                  <span className="w-2 h-2 rounded-full bg-amber-400" title="Has link issues" />
                )}
              </button>
            );
          })}
        </div>

        <button
          type="button"
          disabled={!capabilities.canManageNavigation}
          onClick={() =>
            setEditingLink({
              menuLocation: activeLocation,
              labelEn: '',
              labelBn: '',
              url: '',
              linkType: 'internal',
              parentId: null,
              openInNewTab: false,
              active: true
            })
          }
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer shadow-xs disabled:opacity-40"
        >
          <Plus className="w-3.5 h-3.5" />
          Add Link to Section
        </button>
      </div>

      {/* Drag & Drop Link List */}
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden">
        <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div>
            <h3 className="text-xs font-black uppercase tracking-wider text-slate-900">
              {MENU_LOCATIONS.find((l) => l.id === activeLocation)?.label}
            </h3>
            <p className="text-[11px] text-slate-500">
              Drag handles to rearrange display order. Changes apply live to the website footer & header.
            </p>
          </div>
          <button
            type="button"
            onClick={handleValidateAll}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer"
          >
            <Link2 className="w-3.5 h-3.5" />
            Validate Links
          </button>
        </div>

        {locationLinks.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No links in this section yet. Click "Add Link to Section" to add one.
          </div>
        ) : (
          <DndContext sensors={sensors} collisionDetection={closestCenter} onDragEnd={handleDragEnd}>
            <SortableContext
              items={locationLinks.map((l) => l.id)}
              strategy={verticalListSortingStrategy}
            >
              <div className="divide-y divide-slate-100">
                {locationLinks.map((lnk) => (
                  <SortableLinkRow
                    key={lnk.id}
                    link={lnk}
                    issue={issueByLinkId.get(lnk.id)}
                    parentLabel={
                      lnk.parentId
                        ? links.find((p) => p.id === lnk.parentId)?.labelEn
                        : undefined
                    }
                    canManage={capabilities.canManageNavigation}
                    onEdit={(item) => setEditingLink(item)}
                    onToggleActive={(item) =>
                      handleSaveLink({ ...item, active: !item.active }, true)
                    }
                    onDelete={(item) => setDeleteTarget(item)}
                  />
                ))}
              </div>
            </SortableContext>
          </DndContext>
        )}
      </div>

      {/* Add / Edit Link Modal */}
      {editingLink && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full overflow-hidden">
            <div className="px-5 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">
                {editingLink.id ? 'Edit Navigation Link' : 'Add Navigation Link'}
              </h4>
              <button
                type="button"
                onClick={() => setEditingLink(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="p-5 space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Menu Section
                  </label>
                  <select
                    value={editingLink.menuLocation || activeLocation}
                    onChange={(e) =>
                      setEditingLink({
                        ...editingLink,
                        menuLocation: e.target.value as CmsNavMenuLocation
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white outline-none"
                  >
                    {MENU_LOCATIONS.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Quick Pick Existing CMS Page
                  </label>
                  <select
                    value=""
                    onChange={(e) => {
                      const p = pages.find((pg) => pg.slug === e.target.value);
                      if (p) {
                        setEditingLink({
                          ...editingLink,
                          url: p.slug,
                          labelEn: editingLink.labelEn || p.titleEn,
                          labelBn: editingLink.labelBn || p.titleBn,
                          linkType: 'internal'
                        });
                      }
                    }}
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white outline-none"
                  >
                    <option value="">— Pick a CMS Page —</option>
                    {pages.map((p) => (
                      <option key={p.id} value={p.slug}>
                        {p.titleEn} ({p.slug}) [{p.status}]
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Link Name (English) *
                  </label>
                  <input
                    type="text"
                    value={editingLink.labelEn || ''}
                    onChange={(e) => setEditingLink({ ...editingLink, labelEn: e.target.value })}
                    placeholder="e.g. Warranty Policy"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Link Name (বাংলা)
                  </label>
                  <input
                    type="text"
                    value={editingLink.labelBn || ''}
                    onChange={(e) => setEditingLink({ ...editingLink, labelBn: e.target.value })}
                    placeholder="যেমন: ওয়ারেন্টি পলিসি"
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Destination URL *
                  </label>
                  <input
                    type="text"
                    value={editingLink.url || ''}
                    onChange={(e) => setEditingLink({ ...editingLink, url: e.target.value })}
                    placeholder="/warranty-policy or https://..."
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Link Type
                  </label>
                  <select
                    value={editingLink.linkType || 'internal'}
                    onChange={(e) =>
                      setEditingLink({
                        ...editingLink,
                        linkType: e.target.value as 'internal' | 'external'
                      })
                    }
                    className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white outline-none"
                  >
                    <option value="internal">Internal Route</option>
                    <option value="external">External URL</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Parent Dropdown Menu (Optional)
                </label>
                <select
                  value={editingLink.parentId || ''}
                  onChange={(e) =>
                    setEditingLink({ ...editingLink, parentId: e.target.value || null })
                  }
                  className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white outline-none"
                >
                  <option value="">None (Top-level item)</option>
                  {links
                    .filter((l) => l.id !== editingLink.id && !l.parentId)
                    .map((l) => (
                      <option key={l.id} value={l.id}>
                        {l.labelEn} ({l.menuLocation})
                      </option>
                    ))}
                </select>
              </div>

              <div className="flex items-center gap-5 pt-1">
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={Boolean(editingLink.openInNewTab)}
                    onChange={(e) =>
                      setEditingLink({ ...editingLink, openInNewTab: e.target.checked })
                    }
                  />
                  Open in new tab
                </label>
                <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={editingLink.active !== false}
                    onChange={(e) => setEditingLink({ ...editingLink, active: e.target.checked })}
                  />
                  Active / Visible on storefront
                </label>
              </div>
            </div>

            <div className="px-5 py-3 bg-slate-50 border-t border-slate-200 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingLink(null)}
                className="px-4 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => handleSaveLink(editingLink, false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
              >
                <Check className="w-3.5 h-3.5" />
                Save Link
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Broken / Unpublished Link Confirmation Dialog */}
      <CmsConfirmDialog
        open={Boolean(pendingConfirmPayload)}
        title="Link Validation Warning"
        message="The link destination has validation warnings (for example, the target page is currently a draft/unpublished or missing). Do you still want to save this active link?"
        variant="warning"
        confirmLabel="Save Anyway"
        details={pendingConfirmPayload?.issues.map((i) => i.message) || []}
        busy={busy}
        onCancel={() => setPendingConfirmPayload(null)}
        onConfirm={() => handleSaveLink(pendingConfirmPayload?.payload, true)}
      />

      {/* Delete Link Confirmation */}
      <CmsConfirmDialog
        open={Boolean(deleteTarget)}
        title="Remove Navigation Link?"
        message={`Remove "${deleteTarget?.labelEn}" (${deleteTarget?.url}) from your website navigation?`}
        confirmLabel="Remove Link"
        busy={busy}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={handleDeleteConfirm}
      />
    </div>
  );
};
