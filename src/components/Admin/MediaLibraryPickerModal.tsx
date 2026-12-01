import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Check,
  FolderOpen,
  Image as ImageIcon,
  Loader2,
  RefreshCw,
  Search,
  X
} from 'lucide-react';
import type { CmsMediaAsset, CmsMediaFolder, CmsMediaFolderRecord } from '../../types/cms';
import {
  PRODUCT_PLACEHOLDER_SVG,
  handleImgErrorWithFallbacks,
  normalizeStoreImageUrl
} from '../../utils/imageFallback';
import { cmsApiFetch } from './Cms/CmsShared';

interface MediaLibraryPickerModalProps {
  open: boolean;
  onClose: () => void;
  onSelect: (assets: CmsMediaAsset[]) => void;
  existingUrls?: string[];
  defaultFolder?: CmsMediaFolder | 'all';
  multiple?: boolean;
  title?: string;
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

export const MediaLibraryPickerModal: React.FC<MediaLibraryPickerModalProps> = ({
  open,
  onClose,
  onSelect,
  existingUrls = [],
  defaultFolder = 'Product Images',
  multiple = true,
  title = 'Select from BanglaXpress Media Library'
}) => {
  const [assets, setAssets] = useState<CmsMediaAsset[]>([]);
  const [folders, setFolders] = useState<CmsMediaFolderRecord[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState('');
  const [folder, setFolder] = useState<string>(defaultFolder);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const normalizedExistingSet = useMemo(
    () => new Set(existingUrls.map((u) => normalizeStoreImageUrl(u)).filter(Boolean)),
    [existingUrls]
  );

  const loadAssets = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await cmsApiFetch<{
        ok: boolean;
        mediaAssets?: CmsMediaAsset[];
        folders?: CmsMediaFolderRecord[];
        error?: string;
      }>('/api/admin/cms/media?type=image', 'super_admin');
      if (!res.ok || !Array.isArray(res.mediaAssets)) {
        setError(res.error || 'Failed to load Media Library assets.');
        return;
      }
      setAssets(res.mediaAssets);
      if (Array.isArray(res.folders)) {
        setFolders(res.folders);
      }
    } catch {
      setError('Network error loading Media Library.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (open) {
      setSelectedIds([]);
      setFolder(defaultFolder);
      loadAssets();
    }
  }, [open, defaultFolder, loadAssets]);

  const availableFolderNames = useMemo(() => {
    const names = folders.length > 0 ? folders.map((f) => f.name) : [...SYSTEM_FOLDERS];
    const seen = new Set(names.map((n) => n.toLowerCase()));
    for (const a of assets) {
      if (a.folder && !seen.has(a.folder.toLowerCase())) {
        seen.add(a.folder.toLowerCase());
        names.push(a.folder);
      }
    }
    return names;
  }, [folders, assets]);

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return assets.filter((a) => {
      if (!a.mimeType?.startsWith('image/')) return false;
      if (folder !== 'all' && a.folder !== folder) return false;
      if (!q) return true;
      return (
        a.name.toLowerCase().includes(q) ||
        a.altText.toLowerCase().includes(q) ||
        a.title.toLowerCase().includes(q) ||
        a.folder.toLowerCase().includes(q)
      );
    });
  }, [assets, folder, search]);

  const toggleSelect = (asset: CmsMediaAsset) => {
    if (!multiple) {
      setSelectedIds([asset.id]);
      return;
    }
    setSelectedIds((prev) =>
      prev.includes(asset.id) ? prev.filter((id) => id !== asset.id) : [...prev, asset.id]
    );
  };

  const handleConfirm = () => {
    const selected = assets.filter((a) => selectedIds.includes(a.id));
    if (selected.length === 0) return;
    onSelect(selected);
    onClose();
  };

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[130] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl border border-slate-200 shadow-2xl max-w-4xl w-full max-h-[86vh] flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-gray-200 flex items-center justify-between bg-gray-50/90">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-lg bg-[#008060]/10 text-[#008060] flex items-center justify-center">
              <ImageIcon className="w-4 h-4" />
            </div>
            <div>
              <h3 className="text-sm font-bold text-gray-900">{title}</h3>
              <p className="text-[11px] text-gray-500">
                Attach existing images without creating duplicate server files
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-200/70 transition-colors cursor-pointer"
            aria-label="Close Media Library Picker"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Search & Folder Filters */}
        <div className="px-5 py-3 border-b border-gray-100 bg-white flex flex-wrap items-center gap-2.5">
          <div className="relative flex-1 min-w-[200px]">
            <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search filename, alt text, or product title..."
              className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-gray-300 outline-none focus:border-[#008060]"
            />
          </div>

          <div className="flex items-center gap-1.5">
            <FolderOpen className="w-3.5 h-3.5 text-gray-500" />
            <select
              value={folder}
              onChange={(e) => setFolder(e.target.value)}
              className="px-3 py-2 text-xs rounded-lg border border-gray-300 bg-white font-semibold text-gray-700 outline-none focus:border-[#008060]"
            >
              <option value="all">All Folders ({assets.length})</option>
              {availableFolderNames.map((f) => (
                <option key={f} value={f}>
                  {f} ({assets.filter((a) => a.folder === f).length})
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={loadAssets}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 cursor-pointer disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
            Refresh
          </button>
        </div>

        {/* Content Grid */}
        <div className="flex-1 overflow-y-auto p-5 bg-gray-50/60">
          {loading ? (
            <div className="py-16 flex flex-col items-center justify-center text-gray-500 gap-2">
              <Loader2 className="w-6 h-6 animate-spin text-[#008060]" />
              <span className="text-xs font-medium">Loading central Media Library...</span>
            </div>
          ) : error ? (
            <div className="py-12 text-center text-xs text-rose-600 font-medium bg-rose-50 rounded-xl border border-rose-200 p-4">
              {error}
            </div>
          ) : filteredAssets.length === 0 ? (
            <div className="py-14 text-center text-xs text-gray-500 space-y-2">
              <p className="font-semibold text-gray-700">No images found in "{folder === 'all' ? 'All Folders' : folder}".</p>
              {folder !== 'all' && (
                <button
                  type="button"
                  onClick={() => setFolder('all')}
                  className="px-3 py-1.5 rounded-lg bg-white border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-100 cursor-pointer"
                >
                  Show All Folders
                </button>
              )}
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
              {filteredAssets.map((asset) => {
                const normUrl = normalizeStoreImageUrl(asset.url);
                const isSelected = selectedIds.includes(asset.id);
                const isAlreadyAttached = normalizedExistingSet.has(normUrl);

                return (
                  <button
                    key={asset.id}
                    type="button"
                    onClick={() => toggleSelect(asset)}
                    className={`group text-left rounded-xl overflow-hidden border bg-white transition-all cursor-pointer flex flex-col ${
                      isSelected
                        ? 'ring-2 ring-[#008060] border-[#008060] shadow-md'
                        : 'border-gray-200 hover:border-gray-300 shadow-2xs'
                    }`}
                  >
                    <div className="aspect-square bg-gray-100 relative overflow-hidden w-full">
                      <img
                        src={normUrl || PRODUCT_PLACEHOLDER_SVG}
                        alt={asset.altText || asset.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => handleImgErrorWithFallbacks(e, [asset.url], PRODUCT_PLACEHOLDER_SVG)}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-200"
                      />
                      <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-bold bg-slate-900/80 text-white">
                        {asset.folder}
                      </span>
                      <span
                        className={`absolute top-2 right-2 w-5 h-5 rounded-full flex items-center justify-center border shadow-xs transition-colors ${
                          isSelected
                            ? 'bg-[#008060] border-[#008060] text-white'
                            : 'bg-white/90 border-gray-300 text-transparent group-hover:border-gray-400'
                        }`}
                      >
                        <Check className="w-3 h-3" />
                      </span>
                      {isAlreadyAttached && (
                        <span className="absolute bottom-2 left-2 px-1.5 py-0.5 rounded text-[9px] font-bold bg-emerald-700/90 text-white">
                          Already attached
                        </span>
                      )}
                    </div>
                    <div className="p-2.5 space-y-0.5">
                      <p className="text-[11px] font-bold text-gray-900 truncate" title={asset.name}>
                        {asset.name}
                      </p>
                      <p className="text-[10px] text-gray-500 truncate">
                        {asset.dimensions} · {asset.sizeFormatted}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3 border-t border-gray-200 bg-white flex items-center justify-between gap-3">
          <span className="text-xs text-gray-500">
            {selectedIds.length > 0
              ? `${selectedIds.length} image(s) selected`
              : 'Click images to select'}
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-lg border border-gray-300 text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={selectedIds.length === 0}
              onClick={handleConfirm}
              className="px-4 py-2 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold shadow-xs cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
            >
              Attach Selected ({selectedIds.length})
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
