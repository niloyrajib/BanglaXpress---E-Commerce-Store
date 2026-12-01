import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  Copy,
  Edit,
  FileText,
  Film,
  FolderOpen,
  FolderPlus,
  Link2,
  Lock,
  Pencil,
  Plus,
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
  CmsMediaFolderRecord,
  CmsMediaUsageItem,
  CmsRoleCapabilities,
  CmsRoleId
} from '../../../types/cms';
import {
  ShopifyMediaDetailEditor,
  type MediaItem
} from '../views/ShopifyMediaDetailEditor';
import { CmsConfirmDialog, cmsApiFetch, formatCmsDate, notifyCmsStorefrontUpdated } from './CmsShared';
import {
  PRODUCT_PLACEHOLDER_SVG,
  handleImgErrorWithFallbacks,
  normalizeStoreImageUrl
} from '../../../utils/imageFallback';

interface CmsMediaLibraryProps {
  mediaFolders?: CmsMediaFolderRecord[];
  mediaAssets: CmsMediaAsset[];
  role: CmsRoleId;
  capabilities: CmsRoleCapabilities;
  onBootstrapUpdate: (data: CmsAdminBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

const SYSTEM_FOLDERS: CmsMediaFolder[] = [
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
  mediaFolders,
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
  const [uploadError, setUploadError] = useState<string | null>(null);

  // URL import modal
  const [showUrlModal, setShowUrlModal] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [importName, setImportName] = useState('');
  const [importAlt, setImportAlt] = useState('');
  const [urlError, setUrlError] = useState<string | null>(null);

  // Folder management modal
  const [showFolderModal, setShowFolderModal] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [folderSaving, setFolderSaving] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const [renamingFolderId, setRenamingFolderId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteFolder, setConfirmDeleteFolder] = useState<CmsMediaFolderRecord | null>(null);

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

  const availableFolders: CmsMediaFolderRecord[] = useMemo(() => {
    const base: CmsMediaFolderRecord[] =
      Array.isArray(mediaFolders) && mediaFolders.length > 0
        ? [...mediaFolders]
        : SYSTEM_FOLDERS.map((name) => ({
            id: `fld-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
            name,
            slug: name.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
            isSystem: true,
            createdAt: '',
            updatedAt: ''
          }));
    const seen = new Set(base.map((f) => f.name.trim().toLowerCase()));
    for (const asset of mediaAssets) {
      const fName = String(asset.folder || '').trim();
      if (fName && !seen.has(fName.toLowerCase())) {
        seen.add(fName.toLowerCase());
        base.push({
          id: `fld-asset-${fName.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
          name: fName,
          slug: fName.toLowerCase().replace(/[^a-z0-9]+/g, '-'),
          isSystem: false,
          createdAt: '',
          updatedAt: ''
        });
      }
    }
    return base;
  }, [mediaFolders, mediaAssets]);

  const folderCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const f of availableFolders) counts[f.name] = 0;
    for (const asset of mediaAssets) {
      const key = asset.folder || 'General Website Media';
      counts[key] = (counts[key] || 0) + 1;
    }
    return counts;
  }, [availableFolders, mediaAssets]);

  useEffect(() => {
    if (
      availableFolders.length > 0 &&
      !availableFolders.some((f) => f.name === uploadFolder)
    ) {
      setUploadFolder('General Website Media');
    }
  }, [availableFolders, uploadFolder]);

  useEffect(() => {
    if (
      folderFilter !== 'all' &&
      !availableFolders.some((f) => f.name === folderFilter)
    ) {
      setFolderFilter('all');
    }
  }, [availableFolders, folderFilter]);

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
      reader.onerror = () => reject(new Error(`Failed to read "${file.name}".`));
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
    setUploadError(null);
    if (!capabilities.canManageMedia) {
      const msg = `Role "${capabilities.label}" cannot upload media.`;
      setUploadError(msg);
      showToast(msg);
      return;
    }
    const targetFolder = uploadFolder;
    if (!availableFolders.some((f) => f.name === targetFolder)) {
      const msg = `Selected folder "${targetFolder}" is invalid. Please choose an existing folder.`;
      setUploadError(msg);
      showToast(msg);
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
          folder: targetFolder,
          altText: file.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' '),
          title: file.name,
          base64Data
        });
      }
      const res = await cmsApiFetch<
        CmsAdminBootstrapPayload & {
          createdCount?: number;
          reusedCount?: number;
          reassignedCount?: number;
        }
      >('/api/admin/cms/media/upload', role, {
        method: 'POST',
        body: JSON.stringify({ folder: targetFolder, files: prepared })
      });
      if (!res.ok || !res.data) {
        const msg = res.error || 'Upload failed. Please verify the file format and folder.';
        setUploadError(msg);
        showToast(msg);
        return;
      }
      onBootstrapUpdate(res.data);
      setFolderFilter(targetFolder);
      setTypeFilter('all');
      setDateFilter('all');
      notifyCmsStorefrontUpdated();
      const created = Number(res.createdCount || 0);
      const reassigned = Number(res.reassignedCount || 0);
      if (created > 0) {
        showToast(`Uploaded ${created} file(s) to "${targetFolder}".`);
      } else if (reassigned > 0) {
        showToast(`Moved ${reassigned} existing media file(s) into "${targetFolder}".`);
      } else {
        showToast(`Matched existing asset(s) inside "${targetFolder}".`);
      }
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : 'Unexpected upload error.';
      setUploadError(msg);
      showToast(msg);
    } finally {
      setUploading(false);
    }
  };

  const handleUrlImport = async () => {
    setUrlError(null);
    setUploadError(null);
    if (!importUrl.trim()) {
      setUrlError('Please enter a valid image, video, or PDF URL.');
      return;
    }
    const targetFolder = uploadFolder;
    setUploading(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        '/api/admin/cms/media/upload',
        role,
        {
          method: 'POST',
          body: JSON.stringify({
            folder: targetFolder,
            files: [
              {
                name: importName.trim() || 'external-media.jpg',
                url: importUrl.trim(),
                mimeType: importUrl.toLowerCase().endsWith('.pdf')
                  ? 'application/pdf'
                  : importUrl.toLowerCase().endsWith('.mp4')
                  ? 'video/mp4'
                  : 'image/jpeg',
                folder: targetFolder,
                altText: importAlt.trim() || importName.trim() || 'BanglaXpress Media',
                title: importName.trim() || 'External Media',
                dimensions: 'External'
              }
            ]
          })
        }
      );
      if (!res.ok || !res.data) {
        const msg = res.error || 'Failed to import media URL.';
        setUrlError(msg);
        showToast(msg);
        return;
      }
      onBootstrapUpdate(res.data);
      setFolderFilter(targetFolder);
      setTypeFilter('all');
      setDateFilter('all');
      notifyCmsStorefrontUpdated();
      setShowUrlModal(false);
      setImportUrl('');
      setImportName('');
      setImportAlt('');
      showToast(`Media asset saved to "${targetFolder}".`);
    } catch {
      setUrlError('Network error importing media URL.');
    } finally {
      setUploading(false);
    }
  };

  const handleCreateFolder = async () => {
    setFolderError(null);
    const trimmed = newFolderName.trim().replace(/\s+/g, ' ');
    if (trimmed.length < 2 || trimmed.length > 60) {
      setFolderError('Folder name must be between 2 and 60 characters.');
      return;
    }
    if (availableFolders.some((f) => f.name.trim().toLowerCase() === trimmed.toLowerCase())) {
      setFolderError(`A folder named "${trimmed}" already exists.`);
      return;
    }

    setFolderSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload & { folder?: CmsMediaFolderRecord }>(
        '/api/admin/cms/media/folders',
        role,
        {
          method: 'POST',
          body: JSON.stringify({ name: trimmed })
        }
      );
      if (!res.ok || !res.data) {
        setFolderError(res.error || 'Could not create media folder.');
        return;
      }
      onBootstrapUpdate(res.data);
      const createdName = res.folder?.name || trimmed;
      setUploadFolder(createdName);
      setNewFolderName('');
      notifyCmsStorefrontUpdated();
      showToast(`Created folder "${createdName}".`);
    } catch {
      setFolderError('Network error creating folder.');
    } finally {
      setFolderSaving(false);
    }
  };

  const handleRenameFolder = async (folder: CmsMediaFolderRecord) => {
    setFolderError(null);
    const trimmed = renameDraft.trim().replace(/\s+/g, ' ');
    if (trimmed.length < 2 || trimmed.length > 60) {
      setFolderError('Folder name must be between 2 and 60 characters.');
      return;
    }
    if (
      availableFolders.some(
        (f) => f.id !== folder.id && f.name.trim().toLowerCase() === trimmed.toLowerCase()
      )
    ) {
      setFolderError(`Another folder named "${trimmed}" already exists.`);
      return;
    }

    setFolderSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload>(
        `/api/admin/cms/media/folders/${encodeURIComponent(folder.id)}`,
        role,
        {
          method: 'PATCH',
          body: JSON.stringify({ name: trimmed })
        }
      );
      if (!res.ok || !res.data) {
        setFolderError(res.error || 'Failed to rename folder.');
        return;
      }
      onBootstrapUpdate(res.data);
      if (uploadFolder === folder.name) setUploadFolder(trimmed);
      if (folderFilter === folder.name) setFolderFilter(trimmed);
      setRenamingFolderId(null);
      setRenameDraft('');
      notifyCmsStorefrontUpdated();
      showToast(`Renamed "${folder.name}" to "${trimmed}".`);
    } catch {
      setFolderError('Network error renaming folder.');
    } finally {
      setFolderSaving(false);
    }
  };

  const handleDeleteFolder = async (folder: CmsMediaFolderRecord) => {
    setFolderError(null);
    setFolderSaving(true);
    try {
      const res = await cmsApiFetch<CmsAdminBootstrapPayload & { movedAssetsCount?: number }>(
        `/api/admin/cms/media/folders/${encodeURIComponent(folder.id)}`,
        role,
        { method: 'DELETE' }
      );
      if (!res.ok || !res.data) {
        setFolderError(res.error || 'Failed to delete folder.');
        return;
      }
      onBootstrapUpdate(res.data);
      if (uploadFolder === folder.name) setUploadFolder('General Website Media');
      if (folderFilter === folder.name) setFolderFilter('all');
      setConfirmDeleteFolder(null);
      notifyCmsStorefrontUpdated();
      const moved = Number(res.movedAssetsCount || 0);
      showToast(
        moved > 0
          ? `Deleted "${folder.name}" and moved ${moved} file(s) to "General Website Media".`
          : `Deleted empty folder "${folder.name}".`
      );
    } catch {
      setFolderError('Network error deleting folder.');
    } finally {
      setFolderSaving(false);
    }
  };

  const handleReplaceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const target = replaceTargetRef.current;
    e.target.value = '';
    if (!file || !target) return;
    setUploadError(null);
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
        const msg = res.error || 'Failed to replace file.';
        setUploadError(msg);
        showToast(msg);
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
    notifyCmsStorefrontUpdated();
    showToast(`Updated "${asset.name}" (${asset.folder}).`);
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
        className={`rounded-2xl border-2 border-dashed p-5 transition-colors space-y-3 ${
          dragOver
            ? 'border-rose-500 bg-rose-50/70'
            : 'border-slate-300 bg-white hover:border-slate-400'
        }`}
      >
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-4">
          <div className="flex items-center gap-3.5">
            <div className="w-11 h-11 rounded-2xl bg-slate-900 text-white flex items-center justify-center shrink-0">
              <Upload className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Drag & Drop Multi-File Upload
              </h3>
              <p className="text-[11px] text-slate-500">
                Supports JPG, JPEG, PNG, WebP, AVIF, SVG (auto-sanitized), GIF, MP4 video & PDF documents up to 20 MB. Uploads save directly to the selected folder.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex items-center gap-1.5">
              <select
                aria-label="Upload Destination Folder"
                value={uploadFolder}
                onChange={(e) => {
                  setUploadFolder(e.target.value as CmsMediaFolder);
                  setUploadError(null);
                }}
                disabled={uploading}
                className="px-3 py-2 text-xs font-semibold rounded-xl border border-slate-300 bg-slate-50 text-slate-800 outline-none focus:border-slate-900 cursor-pointer"
              >
                {availableFolders.map((f) => (
                  <option key={f.id} value={f.name}>
                    Folder: {f.name} ({folderCounts[f.name] ?? 0})
                  </option>
                ))}
              </select>

              <button
                type="button"
                disabled={!capabilities.canManageMedia}
                onClick={() => {
                  setFolderError(null);
                  setShowFolderModal(true);
                }}
                title="Create, rename, or delete folders"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-40"
              >
                <FolderPlus className="w-3.5 h-3.5" />
                <span>Manage Folders</span>
              </button>
            </div>

            <button
              type="button"
              disabled={!capabilities.canManageMedia || uploading}
              onClick={() => {
                setUrlError(null);
                setShowUrlModal(true);
              }}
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

        {uploadError && (
          <div className="flex items-center justify-between gap-2 px-3.5 py-2.5 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
            <span className="inline-flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              {uploadError}
            </span>
            <button
              type="button"
              onClick={() => setUploadError(null)}
              className="text-rose-500 hover:text-rose-800 cursor-pointer"
              aria-label="Dismiss upload error"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}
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

        <div className="flex items-center gap-1.5">
          <FolderOpen className="w-4 h-4 text-slate-500" />
          <select
            aria-label="Filter by Media Folder"
            value={folderFilter}
            onChange={(e) => setFolderFilter(e.target.value)}
            className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-slate-700 outline-none focus:border-slate-900 cursor-pointer"
          >
            <option value="all">All Folders ({mediaAssets.length})</option>
            {availableFolders.map((f) => (
              <option key={f.id} value={f.name}>
                {f.name} ({folderCounts[f.name] ?? 0})
              </option>
            ))}
          </select>
        </div>

        <select
          aria-label="Filter by File Type"
          value={typeFilter}
          onChange={(e) => setTypeFilter(e.target.value)}
          className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-slate-700 cursor-pointer"
        >
          <option value="all">All File Types</option>
          <option value="image">Images</option>
          <option value="video">Videos (MP4)</option>
          <option value="pdf">Documents (PDF)</option>
        </select>

        <select
          aria-label="Filter by Upload Date"
          value={dateFilter}
          onChange={(e) => setDateFilter(e.target.value as 'all' | '7d' | '30d')}
          className="px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold text-slate-700 cursor-pointer"
        >
          <option value="all">Any Upload Date</option>
          <option value="7d">Last 7 Days</option>
          <option value="30d">Last 30 Days</option>
        </select>
      </div>

      {/* Media Grid / Empty State */}
      {filteredMedia.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2.5">
          <FolderOpen className="w-8 h-8 text-slate-300 mx-auto" />
          <p className="text-sm font-bold text-slate-800">
            No media files found{folderFilter !== 'all' ? ` in "${folderFilter}"` : ''}
          </p>
          <p className="text-xs text-slate-500">
            Upload files into this folder or clear active filters to view all assets.
          </p>
          {(folderFilter !== 'all' || typeFilter !== 'all' || dateFilter !== 'all' || search.trim() !== '') && (
            <button
              type="button"
              onClick={() => {
                setFolderFilter('all');
                setTypeFilter('all');
                setDateFilter('all');
                setSearch('');
              }}
              className="px-3.5 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
            >
              Reset Filters
            </button>
          )}
        </div>
      ) : (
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
                        src={normalizeStoreImageUrl(asset.url) || PRODUCT_PLACEHOLDER_SVG}
                        alt={asset.altText || asset.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => handleImgErrorWithFallbacks(e, [asset.url], PRODUCT_PLACEHOLDER_SVG)}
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
      )}

      {/* Manage Folders Modal */}
      {showFolderModal && (
        <div
          className="fixed inset-0 z-[120] bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4"
          onClick={() => setShowFolderModal(false)}
        >
          <div
            className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-lg w-full p-5 space-y-4 max-h-[85vh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-slate-900">Manage Media Folders</h4>
                <p className="text-[11px] text-slate-500">
                  Create custom folders or rename/remove existing custom folders. System folders are protected.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowFolderModal(false)}
                className="text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {folderError && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700 flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{folderError}</span>
              </div>
            )}

            {/* Create New Folder */}
            <div className="flex gap-2">
              <input
                type="text"
                value={newFolderName}
                onChange={(e) => setNewFolderName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleCreateFolder();
                  }
                }}
                placeholder="New folder name (e.g. Eid Campaign 2026)"
                className="flex-1 px-3 py-2 text-xs rounded-xl border border-slate-300 outline-none focus:border-slate-900"
              />
              <button
                type="button"
                disabled={folderSaving || !newFolderName.trim()}
                onClick={handleCreateFolder}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold cursor-pointer disabled:opacity-40"
              >
                <Plus className="w-3.5 h-3.5" />
                Create
              </button>
            </div>

            {/* Folders List */}
            <div className="overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl">
              {availableFolders.map((folder) => {
                const count = folderCounts[folder.name] ?? 0;
                const isRenaming = renamingFolderId === folder.id;
                const isConfirmingDelete = confirmDeleteFolder?.id === folder.id;

                return (
                  <div key={folder.id} className="p-3 bg-white flex flex-col gap-2">
                    <div className="flex items-center justify-between gap-2">
                      {isRenaming ? (
                        <div className="flex-1 flex items-center gap-2">
                          <input
                            type="text"
                            value={renameDraft}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleRenameFolder(folder);
                              }
                            }}
                            className="flex-1 px-2.5 py-1 text-xs rounded-lg border border-slate-400 outline-none"
                            autoFocus
                          />
                          <button
                            type="button"
                            disabled={folderSaving}
                            onClick={() => handleRenameFolder(folder)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setRenamingFolderId(null);
                              setRenameDraft('');
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-300 text-[11px] font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                        </div>
                      ) : (
                        <>
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-bold text-slate-900 truncate">
                                {folder.name}
                              </span>
                              <span className="px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-100 text-slate-600">
                                {count} file{count === 1 ? '' : 's'}
                              </span>
                              {folder.isSystem && (
                                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-md text-[10px] font-semibold bg-slate-900/5 text-slate-600">
                                  <Lock className="w-2.5 h-2.5" /> System
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                setUploadFolder(folder.name);
                                setFolderFilter(folder.name);
                                setShowFolderModal(false);
                              }}
                              className="px-2.5 py-1 rounded-lg border border-slate-200 hover:bg-slate-50 text-[11px] font-semibold text-slate-700 cursor-pointer"
                            >
                              Select
                            </button>

                            {!folder.isSystem && (
                              <>
                                <button
                                  type="button"
                                  disabled={folderSaving}
                                  onClick={() => {
                                    setRenamingFolderId(folder.id);
                                    setRenameDraft(folder.name);
                                    setConfirmDeleteFolder(null);
                                  }}
                                  title="Rename folder"
                                  className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-600 cursor-pointer"
                                >
                                  <Pencil className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  disabled={folderSaving}
                                  onClick={() => setConfirmDeleteFolder(folder)}
                                  title="Delete folder"
                                  className="p-1.5 rounded-lg hover:bg-rose-50 text-rose-600 cursor-pointer"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </>
                            )}
                          </div>
                        </>
                      )}
                    </div>

                    {isConfirmingDelete && (
                      <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 flex items-center justify-between gap-2 text-[11px]">
                        <span className="text-rose-800 font-semibold">
                          Delete "{folder.name}"?
                          {count > 0
                            ? ` ${count} file(s) will safely move to "General Website Media".`
                            : ' Empty folder will be removed.'}
                        </span>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteFolder(null)}
                            className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 font-semibold cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={folderSaving}
                            onClick={() => handleDeleteFolder(folder)}
                            className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold cursor-pointer"
                          >
                            Confirm Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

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
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Destination Folder
              </label>
              <select
                value={uploadFolder}
                onChange={(e) => setUploadFolder(e.target.value as CmsMediaFolder)}
                className="w-full px-3 py-2 text-xs rounded-xl border border-slate-300 bg-white font-semibold"
              >
                {availableFolders.map((f) => (
                  <option key={f.id} value={f.name}>
                    {f.name} ({folderCounts[f.name] ?? 0})
                  </option>
                ))}
              </select>
            </div>
            {urlError && (
              <div className="px-3 py-2 rounded-xl bg-rose-50 border border-rose-200 text-xs font-semibold text-rose-700">
                {urlError}
              </div>
            )}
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
                {uploading ? 'Saving...' : 'Save Asset'}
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
                {availableFolders.map((f) => (
                  <option key={f.id} value={f.name}>
                    {f.name}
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
