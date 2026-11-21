import React, { useMemo, useRef, useState } from 'react';
import {
  Check,
  Copy,
  Edit,
  FileText,
  Film,
  FolderOpen,
  Link2,
  RefreshCw,
  Search,
  SlidersHorizontal,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import type {
  CmsAdminBootstrapPayload,
  CmsMediaAsset,
  CmsMediaFolder,
  CmsMediaUsageItem,
  CmsRoleCapabilities,
  CmsRoleId
} from '../../../types/cms';
import {
  ShopifyMediaDetailEditor,
  type MediaItem
} from '../views/ShopifyMediaDetailEditor';
import { CmsConfirmDialog, cmsApiFetch, formatCmsDate, notifyCmsStorefrontUpdated } from './CmsShared';

interface CmsMediaLibraryProps {
  mediaAssets: CmsMediaAsset[];
  role: CmsRoleId;
  capabilities: CmsRoleCapabilities;
  onBootstrapUpdate: (data: CmsAdminBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

const FOLDERS: CmsMediaFolder[] = [
  'Product Images',
  'Category Images',
  'Hero Banners',
  'Promotional Images',
  'Blog Images',
  'Policy Documents',
  'General Website Media'
];

function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

export const CmsMediaLibrary: React.FC<CmsMediaLibraryProps> = ({
  mediaAssets,
  role,
  capabilities,
  onBootstrapUpdate,
  showToast
}) => {
  const [search, setSearch] = useState('');
  const [folderFilter, setFolderFilter] = useState<string>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [dateFilter, setDateFilter] = useState<'all' | '7d' | '30d'>('all');
  const [uploadFolder, setUploadFolder] = useState<CmsMediaFolder>('General Website Media');
  const [dragOver, setDragOver] = useState(false);
  const [uploading, setUploading] = useState(false);

  // URL import modal
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importName, setImportName] = useState('');
  const [importAlt, setImportAlt] = useState('');

  // Metadata edit modal
  const [editingMeta, setEditingMeta] = useState<CmsMediaAsset | null>(null);
  // Visual image editor (ShopifyMediaDetailEditor)
  const [detailAsset, setDetailAsset] = useState<CmsMediaAsset | null>(null);

  // Delete + Usage check state
  const [deleteDialog, setDeleteDialog] = useState<{
    asset: CmsMediaAsset;
    usages: CmsMediaUsageItem[];
  } | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const replaceInputRef = useRef<HTMLInputElement | null>(null);
  const replaceTargetRef = useRef<CmsMediaAsset | null>(null);

  const filteredMedia = useMemo(() => {
    const q = search.trim().toLowerCase();
    const now = Date.now();
    return mediaAssets.filter((m) => {
      if (folderFilter !== 'all' && m.folder !== folderFilter) return false;
      if (typeFilter === 'image' && !m.mimeType.startsWith('image/')) return false;
      if (typeFilter === 'video' && !m.mimeType.startsWith('video/')) return false;
      if (typeFilter === 'pdf' && m.mimeType !== 'application/pdf') return false;
      if (dateFilter !== 'all') {
        const ts = Date.parse(m.uploadedAt);
        const maxAge = dateFilter === '7d' ? 7 * 86400_000 : 30 * 86400_000;
        if (!Number.isNaN(ts) && now - ts > maxAge) return false;
      }
      if (!q) return true;
      return (
        m.name.toLowerCase().includes(q) ||
        m.altText.toLowerCase().includes(q) ||
        m.title.toLowerCase().includes(q) ||
        m.folder.toLowerCase().includes(q)
      );
    });
  }, [mediaAssets, search, folderFilter, typeFilter, dateFilter]);

  const readFileAsDataUrl = (file: File): Promise<{ base64Data: string; dimensions: string }> =>
    new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(new Error('Failed to read file.'));
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (file.type.startsWith('image/') && file.type !== 'image/svg+xml') {
          const img = new Image();
          img.onload = () =>
            resolve({ base64Data: dataUrl, dimensions: `${img.naturalWidth} × ${img.naturalHeight}` });
          img.onerror = () => resolve({ base64Data: dataUrl, dimensions: 'Image' });
          img.src = dataUrl;
        } else {
          resolve({
            base64Data: dataUrl,
            dimensions: file.type === 'application/pdf' ? 'PDF Document' : 'Vector / Video'
          });
        }
      };
      reader.readAsDataURL(file);
    });

  const handleFilesSelected = async (fileList: FileList | null) => {
    if (!fileList || fileList.length === 0) return;
    if (!capabilities.canManageMedia) {
      showToast(`Role "${capabilities.label}" cannot upload media.`);
      return;
    }
    setUploading(true);
    try {
      const prepared = [];
      for (const file of Array.from(fileList)) {
        const { base64Data, dimensions } = await readFileAsDataUrl(file);
        prepared.push({
          name: file.name,
          mimeType: file.type || 'image/png',
          sizeBytes: file.size,
          sizeFormatted: formatBytes(file.size),
          dimensions,
          folder: uploadFolder,
          altText: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
          title: file.name,
          base64Data
        });
      }
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        '/api/admin/cms/media/upload',
        role,
        {
          method: 'POST',
          body: JSON.stringify({ files: prepared })
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Upload failed.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast(`Uploaded ${prepared.length} file(s) to "${uploadFolder}".`);
    } finally {
      setUploading(false);
    }
  };

  const handleUrlImport = async () => {
    if (!importUrl.trim()) return;
    setUploading(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        '/api/admin/cms/media/upload',
        role,
        {
          method: 'POST',
          body: JSON.stringify({
            files: [
              {
                name: importName.trim() || 'external-media.jpg',
                url: importUrl.trim(),
                mimeType: importUrl.toLowerCase().endsWith('.pdf')
                  ? 'application/pdf'
                  : importUrl.toLowerCase().endsWith('.mp4')
                  ? 'video/mp4'
                  : 'image/jpeg',
                folder: uploadFolder,
                altText: importAlt.trim() || importName.trim() || 'BanglaXpress Media',
                title: importName.trim() || 'External Media',
                dimensions: 'External'
              }
            ]
          })
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to import media URL.');
        return;
      }
      onBootstrapUpdate(res.data);
      setShowUrlModal(false);
      setImportUrl('');
      setImportName('');
      setImportAlt('');
      showToast('Media asset added from URL.');
    } finally {
      setUploading(false);
    }
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = replaceTargetRef.current;
    e.target.value = '';
    if (!file || !target) return;
    setUploading(true);
    try {
      const { base64Data, dimensions } = await readFileAsDataUrl(file);
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/media/${target.id}`,
        role,
        {
          method: 'PUT',
          body: JSON.stringify({
            name: target.name,
            mimeType: file.type || 'image/png',
            dimensions,
            replaceBase64Data: base64Data
          })
        }
      );
      if (!res.ok || !res.data) {
        showToast(res.error || 'Failed to replace file.');
        return;
      }
      onBootstrapUpdate(res.data);
      notifyCmsStorefrontUpdated();
      showToast(`Replaced "${target.name}" and synced all active page/banner references.`);
    } finally {
      setUploading(false);
    }
  };

  const handleSaveMeta = async (asset: CmsMediaAsset) => {
    const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
      `/api/admin/cms/media/${asset.id}`,
      role,
      {
        method: 'PUT',
        body: JSON.stringify(asset)
      }
    );
    if (!res.ok || !res.data) {
      showToast(res.error || 'Failed to update media details.');
      return;
    }
    onBootstrapUpdate(res.data);
    setEditingMeta(null);
    showToast(`Updated "${asset.name}".`);
  };

  const handleRequestDelete = async (asset: CmsMediaAsset) => {
    const res = await cmsApiFetch<{ usages: CmsMediaUsageItem[] }>(
      `/api/admin/cms/media/${asset.id}/usage`,
      role
    );
    setDeleteDialog({
      asset,
      usages: Array.isArray(res.usages) ? res.usages : []
    });
  };

  const handleConfirmDelete = async () => {
    if (!deleteDialog) return;
    const force = deleteDialog.usages.length > 0;
    const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
      `/api/admin/cms/media/${deleteDialog.asset.id}?force=${force ? 'true' : 'false'}`,
      role,
      { method: 'DELETE' }
    );
    if (!res.ok || !res.data) {
      showToast(res.error || 'Failed to delete asset.');
      return;
    }
    onBootstrapUpdate(res.data);
    notifyCmsStorefrontUpdated();
    showToast(`Deleted "${deleteDialog.asset.name}".`);
    setDeleteDialog(null);
  };

  if (detailAsset) {
    const mapped: MediaItem = {
      id: detailAsset.id,
      name: detailAsset.name,
      url: detailAsset.url,
      size: detailAsset.sizeFormatted,
      dimensions: detailAsset.dimensions,
      type: (detailAsset.mimeType.includes('png')
        ? 'image/png'
        : detailAsset.mimeType.includes('webp')
        ? 'image/webp'
        : detailAsset.mimeType.includes('svg')
        ? 'image/svg'
        : 'image/jpeg') as MediaItem['type'],
      category: 'General',
      uploadedAt: detailAsset.uploadedAt,
      altText: detailAsset.altText,
      focalPoint: detailAsset.focalPoint || { x: 50, y: 50 }
    };
    return (
      <ShopifyMediaDetailEditor
        media={mapped}
        onBack={() => setDetailAsset(null)}
        onSave={async (updated) => {
          const isDataUrl = updated.url.startsWith('data:');
          const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
            `/api/admin/cms/media/${detailAsset.id}`,
            role,
            {
              method: 'PUT',
              body: JSON.stringify({
                name: updated.name,
                altText: updated.altText,
                dimensions: updated.dimensions,
                focalPoint: updated.focalPoint,
                ...(isDataUrl
                  ? { replaceBase64Data: updated.url, mimeType: 'image/png' }
                  : { url: updated.url })
              })
            }
          );
          if (res.ok && res.data) {
            onBootstrapUpdate(res.data);
            notifyCmsStorefrontUpdated();
            showToast(`Saved edits to "${updated.name}".`);
          } else {
            showToast(res.error || 'Failed to save visual edits.');
          }
          setDetailAsset(null);
        }}
        onDelete={async () => {
          const asset = detailAsset;
          setDetailAsset(null);
          await handleRequestDelete(asset);
        }}
        showToast={showToast}
      />
    );
  }

  return (
    <div className="space-y-4">
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept=".jpg,.jpeg,.png,.webp,.avif,.svg,.gif,.mp4,.pdf,image/*,video/mp4,application/pdf"
        className="hidden"
        onChange={(e) => {
          handleFilesSelected(e.target.files);
          e.target.value = '';
        }}
      />
      <input
        ref={replaceInputRef}
        type="file"
        accept=".jpg,.jpeg,.png,.webp,.avif,.svg,.gif,.mp4,.pdf,image/*,video/mp4,application/pdf"
        className="hidden"
        onChange={handleReplaceFile}
      />

      {/* Drag & Drop Upload Box */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setDragOver(true);
        }}
        onDragLeave={() => setDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragOver(false);
          handleFilesSelected(e.dataTransfer.files);
        }}
        className={`rounded-2xl border-2 border-dashed p-5 transition-colors flex flex-col md:flex-row items-center justify-between gap-4 ${
          dragOver
            ? 'border-rose-500 bg-rose-50/70'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0">
            <Upload className="w-5 h-5" />
          </div>
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Drag & Drop Multi-File Upload
            </h3>
            <p className="text-[11px] text-slate-500">
              Supports JPG, JPEG, PNG, WebP, AVIF, SVG (auto-sanitized), GIF, MP4 video & PDF documents up to 15 MB.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <select
            value={uploadFolder}
            onChange={(e) => setUploadFolder(e.target.value as CmsMediaFolder)}
            className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 outline-none"
          >
            {FOLDERS.map((f) => (
              <option key={f} value={f}>
                Folder: {f}
              </option>
            ))}
          </select>

          <button
            type="button"
            disabled={!capabilities.canManageMedia || uploading}
            onClick={() => setShowUrlModal(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-40"
          >
            <Link2 className="w-3.5 h-3.5" />
            Add by URL
          </button>

          <button
            type="button"
            disabled={!capabilities.canManageMedia || uploading}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold cursor-pointer shadow-xs disabled:opacity-40"
          >
            <Upload className="w-3.5 h-3.5" />
            {uploading ? 'Uploading...' : 'Select Files'}
          </button>
        </div>
      </div>

      {/* Filters Bar */}
      <div className="bg-white p-4 rounded-2xl border border-slate-200 shadow-2xs flex flex-wrap items-center gap-2.5">
        <div className="relative flex-1 min-w-[200px]">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search media by filename, alt text, title..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-300 outline-none focus:border-slate-900"
          />
        </div>

        <select
          value={folderFilter}
          onChange={(e) => setFolderFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-slate-700"
        >
          <option value="all">All Folders ({mediaAssets.length})</option>
          {FOLDERS.map((f) => (
            <option key={f} value={f}>
              {f}
            </option>
          ))}
        </select>

        <select
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-slate-700"
        >
          <option value="all">All File Types</option>
          <option value="image">Images</option>
          <option value="video">Videos (MP4)</option>
          <option value="pdf">Documents (PDF)</option>
        </select>

        <select
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value as 'all' | '7d' | '30d')}
          className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-slate-700"
        >
          <option value="all">Any Upload Date</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
        </select>
      </div>

      {/* Media Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
        {filteredMedia.map((asset) => {
          const isImg = asset.mimeType.startsWith('image/');
          const isVid = asset.mimeType.startsWith('video/');
          return (
            <div
              key={asset.id}
              className="bg-white rounded-2xl border border-slate-200 shadow-2xs overflow-hidden flex flex-col justify-between group"
            >
              <div>
                <div className="aspect-video bg-slate-100 relative overflow-hidden flex items-center justify-center">
                  {isImg ? (
                    <img
                      src={asset.url}
                      alt={asset.altText || asset.name}
                      className="w-full h-full object-cover"
                    />
                  ) : isVid ? (
                    <div className="flex flex-col items-center gap-1 text-slate-600">
                      <Film className="w-8 h-8 text-rose-500" />
                      <span className="text-[11px] font-bold">MP4 Video</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-1 text-slate-600">
                      <FileText className="w-8 h-8 text-sky-600" />
                      <span className="text-[11px] font-bold">PDF Document</span>
                    </div>
                  )}
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-slate-900/80 text-white">
                    {asset.folder}
                  </span>
                  {asset.optimized && (
                    <span className="absolute top-2 right-2 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-600 text-white">
                      Optimized
                    </span>
                  )}
                </div>

                <div className="p-3.5 space-y-1">
                  <p className="text-xs font-bold text-slate-900 truncate" title={asset.name}>
                    {asset.name}
                  </p>
                  <p className="text-[11px] text-slate-500 truncate">
                    {asset.dimensions} · {asset.sizeFormatted}
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Uploaded {formatCmsDate(asset.uploadedAt)}
                  </p>
                </div>
              </div>

              <div className="px-3.5 py-2.5 bg-slate-50 border-t border-slate-100 flex items-center justify-between gap-1">
                <button
                  type="button"
                  onClick={() => {
                    const full = asset.url.startsWith('http')
                      ? asset.url
                      : `${window.location.origin}${asset.url}`;
                    navigator.clipboard?.writeText(full);
                    setCopiedId(asset.id);
                    setTimeout(() => setCopiedId(null), 1500);
                    showToast('Copied image URL to clipboard.');
                  }}
                  title="Copy URL"
                  className="p-1.5 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 text-slate-600 cursor-pointer"
                >
                  {copiedId === asset.id ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                </button>

                <button
                  type="button"
                  disabled={!capabilities.canManageMedia}
                  onClick={() => setEditingMeta({ ...asset })}
                  title="Edit Filename, Alt Text, Folder & Optimization"
                  className="p-1.5 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 text-slate-600 cursor-pointer disabled:opacity-40"
                >
                  <Edit className="w-3.5 h-3.5" />
                </button>

                {isImg && (
                  <button
                    type="button"
                    disabled={!capabilities.canManageMedia}
                    onClick={() => setDetailAsset(asset)}
                    title="Crop, Resize & Focal Point Studio"
                    className="p-1.5 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 text-slate-600 cursor-pointer disabled:opacity-40"
                  >
                    <SlidersHorizontal className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  disabled={!capabilities.canManageMedia}
                  onClick={() => {
                    replaceTargetRef.current = asset;
                    replaceInputRef.current?.click();
                  }}
                  title="Replace file cleanly (keeps existing links intact)"
                  className="p-1.5 rounded-lg hover:bg-white border border-transparent hover:border-slate-200 text-slate-600 cursor-pointer disabled:opacity-40"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                </button>

                <button
                  type="button"
                  disabled={!capabilities.canDeleteMedia}
                  onClick={() => handleRequestDelete(asset)}
                  title={
                    capabilities.canDeleteMedia
                      ? 'Check Usage & Delete'
                      : `Role "${capabilities.label}" cannot delete media`
                  }
                  className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer disabled:opacity-30"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Add By URL Modal */}
      {showUrlModal && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Add Media File by URL</h4>
              <button
                type="button"
                onClick={() => setShowUrlModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <input
              type="text"
              value={importName}
              onChange={(e) => setImportName(e.target.value)}
              placeholder="File Name (e.g. eid-campaign-banner.jpg)"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
            />
            <input
              type="text"
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              placeholder="https://..."
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 font-mono outline-none"
            />
            <input
              type="text"
              value={importAlt}
              onChange={(e) => setImportAlt(e.target.value)}
              placeholder="SEO Alt Text"
              className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none"
            />
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowUrlModal(false)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={uploading}
                onClick={handleUrlImport}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Save Asset
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Edit Metadata Modal */}
      {editingMeta && (
        <div className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-md w-full p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h4 className="text-sm font-bold text-slate-900">Edit Media Metadata</h4>
              <button
                type="button"
                onClick={() => setEditingMeta(null)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Filename</label>
              <input
                type="text"
                value={editingMeta.name}
                onChange={(e) => setEditingMeta({ ...editingMeta, name: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Folder</label>
              <select
                value={editingMeta.folder}
                onChange={(e) =>
                  setEditingMeta({ ...editingMeta, folder: e.target.value as CmsMediaFolder })
                }
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white"
              >
                {FOLDERS.map((f) => (
                  <option key={f} value={f}>
                    {f}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Alt Text</label>
              <input
                type="text"
                value={editingMeta.altText}
                onChange={(e) => setEditingMeta({ ...editingMeta, altText: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">Title</label>
              <input
                type="text"
                value={editingMeta.title}
                onChange={(e) => setEditingMeta({ ...editingMeta, title: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Description
              </label>
              <textarea
                rows={2}
                value={editingMeta.description}
                onChange={(e) => setEditingMeta({ ...editingMeta, description: e.target.value })}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300"
              />
            </div>
            <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={editingMeta.optimized}
                onChange={(e) => setEditingMeta({ ...editingMeta, optimized: e.target.checked })}
              />
              Mark as Web-Optimized
            </label>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingMeta(null)}
                className="px-3.5 py-2 rounded-xl border border-slate-300 text-xs font-semibold cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => handleSaveMeta(editingMeta)}
                className="px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
              >
                Save Details
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Delete + Active Usage Warning Modal */}
      <CmsConfirmDialog
        open={Boolean(deleteDialog)}
        title={
          deleteDialog && deleteDialog.usages.length > 0
            ? 'Warning: Media Asset Currently in Use'
            : 'Delete Media Asset?'
        }
        variant={deleteDialog && deleteDialog.usages.length > 0 ? 'warning' : 'danger'}
        message={
          deleteDialog && deleteDialog.usages.length > 0
            ? `"${deleteDialog.asset.name}" is actively referenced in ${deleteDialog.usages.length} location(s). Deleting it may break images where referenced. Force delete anyway?`
            : `Are you sure you want to permanently remove "${deleteDialog?.asset.name}" from Media Library?`
        }
        details={
          deleteDialog?.usages.map(
            (u) => `${u.sourceType.toUpperCase()}: ${u.sourceName} (${u.field})`
          ) || []
        }
        confirmLabel={
          deleteDialog && deleteDialog.usages.length > 0 ? 'Force Delete' : 'Delete File'
        }
        onCancel={() => setDeleteDialog(null)}
        onConfirm={handleConfirmDelete}
      />
    </div>
  );
};
