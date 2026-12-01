import React, { useState, useEffect } from 'react';
import {
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  Plus,
  Trash2,
  Edit3,
  RefreshCw,
  Eye,
  EyeOff
} from 'lucide-react';
import { Product, ThemeConfig } from '../../../types';
import { CollectionItem } from '../../../data/mockData';
import { getCollectionProducts } from '../../../utils/categoryMatcher';
import { ShopifyAddCollectionView } from './ShopifyAddCollectionView';
import {
  handleImgErrorWithFallbacks,
  normalizeStoreImageUrl
} from '../../../utils/imageFallback';
import { adminFetch } from '../../../utils/adminAuth';

export const BX_COLLECTIONS_UPDATED_EVENT = 'bx_collections_updated';
export const BX_PRODUCTS_UPDATED_EVENT = 'bx_products_updated';

interface ShopifyCollectionsViewProps {
  products: Product[];
  onNavigateToProducts?: () => void;
  onOpenNewProduct?: () => void;
  onUpdateProduct?: (product: Product) => void;
  onProductsSynced?: (products: Product[]) => void;
  onOpenStorefrontCategory?: (categoryName: string) => void;
  themeConfig?: ThemeConfig;
  onSaveTheme?: (theme: ThemeConfig) => void;
  showToast?: (msg: string) => void;
}

export const ShopifyCollectionsView: React.FC<ShopifyCollectionsViewProps> = ({
  products,
  onNavigateToProducts = () => {},
  onOpenNewProduct,
  onUpdateProduct: _onUpdateProduct,
  onProductsSynced,
  onOpenStorefrontCategory,
  themeConfig,
  onSaveTheme,
  showToast = (_msg: string) => {}
}) => {
  const [collections, setCollections] = useState<CollectionItem[]>(() => {
    try {
      const saved = localStorage.getItem('bx_collections');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) {
          return parsed;
        }
      }
    } catch {
      // fallback
    }
    return [];
  });

  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [showSearchBar, setShowSearchBar] = useState(false);
  const [sortAsc, setSortAsc] = useState(true);
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [isSyncingBackend, setIsSyncingBackend] = useState(false);

  // Full-page Add / Edit Collection Detail Screen state
  const [activeCollectionDetail, setActiveCollectionDetail] = useState<
    CollectionItem | 'new' | null
  >(null);

  const persistCollectionsLocallyAndNotify = (nextCollections: CollectionItem[]) => {
    setCollections(nextCollections);
    try {
      localStorage.setItem('bx_collections', JSON.stringify(nextCollections));
    } catch {
      // If storage is near quota, store lightweight image references so metadata never drops
      try {
        const compact = nextCollections.map((c) => ({
          ...c,
          image:
            c.image && c.image.length > 180000
              ? '/favicon.svg'
              : c.image
        }));
        localStorage.setItem('bx_collections', JSON.stringify(compact));
      } catch {
        // ignore
      }
    }
    window.dispatchEvent(
      new CustomEvent(BX_COLLECTIONS_UPDATED_EVENT, {
        detail: { collections: nextCollections }
      })
    );
  };

  // Load authoritative collections from backend API on mount
  useEffect(() => {
    let active = true;
    const syncFromBackend = async () => {
      setIsSyncingBackend(true);
      try {
        const res = await fetch('/api/collections', { cache: 'no-store' });
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data?.collections)) {
          persistCollectionsLocallyAndNotify(data.collections);
        }
      } catch {
        // Fallback to local state if offline
      } finally {
        if (active) setIsSyncingBackend(false);
      }
    };
    syncFromBackend();
    return () => {
      active = false;
    };
  }, []);

  // Calculate live deduplicated product count matching storefront logic
  const getDynamicProductCount = (col: CollectionItem) => {
    return getCollectionProducts(products, col).length;
  };

  const [statusFilter, setStatusFilter] = useState<'all' | 'active' | 'archived'>('all');

  const notifySyncedProducts = (nextProducts?: Product[]) => {
    if (!Array.isArray(nextProducts)) return;
    if (onProductsSynced) {
      onProductsSynced(nextProducts);
    }
    window.dispatchEvent(
      new CustomEvent(BX_PRODUCTS_UPDATED_EVENT, {
        detail: { products: nextProducts }
      })
    );
  };

  // Filtered and Sorted Collections
  const filteredCollections = collections
    .filter((c) => {
      const isColActive = c.published !== false && c.status !== 'archived';
      if (statusFilter === 'active' && !isColActive) return false;
      if (statusFilter === 'archived' && isColActive) return false;
      return (
        c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.conditions.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.description && c.description.toLowerCase().includes(searchQuery.toLowerCase()))
      );
    })
    .sort((a, b) =>
      sortAsc ? a.title.localeCompare(b.title) : b.title.localeCompare(a.title)
    );

  const toggleSelectAll = () => {
    if (selectedIds.length === filteredCollections.length) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filteredCollections.map((c) => c.id));
    }
  };

  const toggleSelectOne = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleToggleStorefrontVisibility = async (
    col: CollectionItem,
    e: React.MouseEvent
  ) => {
    e.stopPropagation();
    const currentlyVisible =
      col.status !== 'archived' &&
      col.published !== false &&
      (col.channels ? col.channels.onlineStore !== false : true);
    const nextVisible = !currentlyVisible;
    const baseChannels = col.channels || {
      onlineStore: true,
      pos: true,
      facebookInstagram: true,
      shopApp: true
    };
    try {
      const res = await adminFetch(`/api/collections/${encodeURIComponent(col.id)}`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          published: nextVisible,
          status: nextVisible ? 'active' : 'archived',
          channels: {
            ...baseChannels,
            onlineStore: nextVisible
          }
        })
      });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data?.success) {
        showToast('Failed to update storefront visibility.');
        return;
      }
      const nextCollections: CollectionItem[] = Array.isArray(data.collections)
        ? data.collections
        : collections.map((c) => (c.id === col.id ? data.collection : c));
      persistCollectionsLocallyAndNotify(nextCollections);
      notifySyncedProducts(data.products);
      showToast(
        nextVisible
          ? `"${col.title}" is now active and visible on storefront.`
          : `"${col.title}" is now archived/hidden from storefront & product dropdowns.`
      );
    } catch {
      showToast('Failed to update collection visibility.');
    }
  };

  // Save handler from Add / Edit Collection detail view -> Persists to Backend API & Database
  const handleSaveFromDetail = async (
    savedCol: CollectionItem,
    selectedProductIds?: string[],
    excludedProductIds?: string[]
  ) => {
    const isExisting = collections.some((c) => c.id === savedCol.id);

    const payload: CollectionItem = {
      ...savedCol,
      productIds: selectedProductIds ?? savedCol.productIds ?? [],
      excludedProductIds: excludedProductIds ?? savedCol.excludedProductIds ?? []
    };

    const endpoint = isExisting
      ? `/api/collections/${encodeURIComponent(savedCol.id)}`
      : '/api/collections';
    const method = isExisting ? 'PUT' : 'POST';

    const response = await adminFetch(endpoint, {
      method,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    });

    const data = await response.json().catch(() => null);
    if (!response.ok || !data?.success) {
      throw new Error(data?.error || 'Backend failed to save collection.');
    }

    const persistedCol: CollectionItem = data.collection || payload;
    const nextCollections: CollectionItem[] = Array.isArray(data.collections)
      ? data.collections
      : isExisting
      ? collections.map((c) => (c.id === persistedCol.id ? persistedCol : c))
      : [persistedCol, ...collections];

    persistCollectionsLocallyAndNotify(nextCollections);
    notifySyncedProducts(data.products);

    setActiveCollectionDetail(null);
    showToast(
      isExisting
        ? `Collection "${persistedCol.title}" updated and synced across linked products!`
        : `Collection "${persistedCol.title}" created and saved to database!`
    );
  };

  const handleDeleteCollection = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const target = collections.find((c) => c.id === id);

    try {
      const res = await adminFetch(`/api/collections/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        showToast(data?.error || 'Failed to delete collection from server.');
        return;
      }
      const updated = Array.isArray(data?.collections)
        ? data.collections
        : collections.filter((c) => c.id !== id);

      persistCollectionsLocallyAndNotify(updated);
      notifySyncedProducts(data?.products);
      setSelectedIds((prev) => prev.filter((item) => item !== id));
      setConfirmDeleteId(null);

      if (activeCollectionDetail && activeCollectionDetail !== 'new' && activeCollectionDetail.id === id) {
        setActiveCollectionDetail(null);
      }

      const affected = Number(data?.affectedProductsCount || 0);
      showToast(
        affected > 0
          ? `Collection "${target?.title || id}" deleted safely. ${affected} product(s) kept intact and flagged for category review.`
          : `Collection "${target?.title || id}" deleted without removing any products.`
      );
    } catch {
      showToast('Failed to delete collection from server.');
    }
  };

  // If Add / Edit Collection Detail Screen is active, render full-page ShopifyAddCollectionView
  if (activeCollectionDetail !== null) {
    return (
      <ShopifyAddCollectionView
        products={products}
        initialCollection={activeCollectionDetail === 'new' ? null : activeCollectionDetail}
        onBack={() => setActiveCollectionDetail(null)}
        onSaveCollection={handleSaveFromDetail}
        onDeleteCollection={(colId) => handleDeleteCollection(colId)}
        onOpenNewProduct={onOpenNewProduct}
        showToast={showToast}
      />
    );
  }

  return (
    <div className="space-y-4 max-w-[1200px] mx-auto font-sans">
      {/* Top Header Row */}
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <span className="text-gray-700">🏷️</span>
          <h1 className="text-lg font-bold text-[#202223] tracking-tight">Collections</h1>
          {isSyncingBackend && (
            <span className="inline-flex items-center gap-1 text-[11px] text-gray-500">
              <RefreshCw className="w-3 h-3 animate-spin" />
              <span>Syncing...</span>
            </span>
          )}
        </div>

        <button
          type="button"
          onClick={() => setActiveCollectionDetail('new')}
          className="px-3.5 py-1.5 bg-[#1a1a1a] hover:bg-[#303030] text-white rounded-lg text-xs font-semibold shadow-xs transition-colors cursor-pointer inline-flex items-center gap-1.5"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Add collection</span>
        </button>
      </div>

      {/* Main White Table Card */}
      <div className="bg-white rounded-xl border border-[#e1e3e5] shadow-2xs overflow-hidden">
        {/* Card Filter / Action Bar */}
        <div className="p-2.5 border-b border-[#e1e3e5] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setStatusFilter('all')}
              className={`px-3 py-1 rounded-md text-xs cursor-pointer transition-colors ${
                statusFilter === 'all'
                  ? 'bg-[#f1f2f3] text-[#202223] font-semibold'
                  : 'text-[#5c5f62] hover:bg-[#f6f6f7]'
              }`}
            >
              All ({collections.length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('active')}
              className={`px-3 py-1 rounded-md text-xs cursor-pointer transition-colors ${
                statusFilter === 'active'
                  ? 'bg-emerald-50 text-emerald-800 font-semibold'
                  : 'text-[#5c5f62] hover:bg-[#f6f6f7]'
              }`}
            >
              Active ({collections.filter((c) => c.published !== false && c.status !== 'archived').length})
            </button>
            <button
              type="button"
              onClick={() => setStatusFilter('archived')}
              className={`px-3 py-1 rounded-md text-xs cursor-pointer transition-colors ${
                statusFilter === 'archived'
                  ? 'bg-amber-50 text-amber-800 font-semibold'
                  : 'text-[#5c5f62] hover:bg-[#f6f6f7]'
              }`}
            >
              Archived ({collections.filter((c) => c.published === false || c.status === 'archived').length})
            </button>
            <button
              type="button"
              onClick={() => setActiveCollectionDetail('new')}
              className="p-1 rounded-md text-[#5c5f62] hover:bg-[#f1f2f3] hover:text-[#202223] transition-colors cursor-pointer"
              title="Create new view or collection"
            >
              <Plus className="w-4 h-4" />
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            {showSearchBar && (
              <input
                type="text"
                placeholder="Search collections..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="px-2.5 py-1 text-xs border border-gray-300 rounded-md focus:outline-hidden focus:border-gray-900 w-48 sm:w-64"
                autoFocus
              />
            )}

            <button
              type="button"
              onClick={() => setShowSearchBar(!showSearchBar)}
              className="inline-flex items-center gap-1 p-1.5 px-2 rounded-md border border-[#c9cccf] bg-white hover:bg-[#f6f6f7] text-[#5c5f62] shadow-2xs cursor-pointer"
              title="Search and filter"
            >
              <Search className="w-3.5 h-3.5" />
              <SlidersHorizontal className="w-3.5 h-3.5" />
            </button>

            <button
              type="button"
              onClick={() => setSortAsc(!sortAsc)}
              className="p-1.5 rounded-md border border-[#c9cccf] bg-white hover:bg-[#f6f6f7] text-[#5c5f62] shadow-2xs cursor-pointer"
              title="Sort collections"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        {/* Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#e1e3e5] bg-[#f9fafb] text-[#6d7175] font-semibold">
                <th className="py-2.5 pl-4 pr-2 w-8">
                  <input
                    type="checkbox"
                    checked={
                      filteredCollections.length > 0 &&
                      selectedIds.length === filteredCollections.length
                    }
                    onChange={toggleSelectAll}
                    className="rounded border-gray-300 text-gray-900 focus:ring-gray-900 w-3.5 h-3.5 cursor-pointer"
                  />
                </th>
                <th className="py-2.5 px-3 font-semibold">Title</th>
                <th className="py-2.5 px-3 font-semibold text-right w-24">Products</th>
                <th className="py-2.5 px-4 font-semibold">Product conditions</th>
                <th className="py-2.5 px-3 font-semibold text-center w-28">Storefront</th>
                <th className="py-2.5 px-4 font-semibold text-right w-36">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e1e3e5] text-[#202223]">
              {filteredCollections.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-gray-500">
                    {searchQuery
                      ? `No collections found matching "${searchQuery}"`
                      : 'No collections created yet. Click "Add collection" to create your first storefront category.'}
                  </td>
                </tr>
              ) : (
                filteredCollections.map((col) => {
                  const isSelected = selectedIds.includes(col.id);
                  const count = getDynamicProductCount(col);
                  const isStorefrontVisible =
                    col.status !== 'archived' &&
                    col.published !== false &&
                    (col.channels ? col.channels.onlineStore !== false : true);
                  return (
                    <tr
                      key={col.id}
                      onClick={() => setActiveCollectionDetail(col)}
                      className={`hover:bg-[#f6f6f7] transition-colors cursor-pointer ${
                        isSelected ? 'bg-[#f1f2f3]' : ''
                      }`}
                    >
                      <td
                        className="py-2.5 pl-4 pr-2"
                        onClick={(e) => {
                          e.stopPropagation();
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={() => toggleSelectOne(col.id)}
                          className="rounded border-gray-300 text-gray-900 focus:ring-gray-900 w-3.5 h-3.5 cursor-pointer"
                        />
                      </td>

                      {/* Title + Thumbnail */}
                      <td className="py-2.5 px-3">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-md border border-gray-200 overflow-hidden bg-gray-100 shrink-0 flex items-center justify-center relative">
                            <img
                              src={normalizeStoreImageUrl(col.image) || '/favicon.svg'}
                              alt={col.title}
                              referrerPolicy="no-referrer"
                              onError={(e) => handleImgErrorWithFallbacks(e, [col.image], '/favicon.svg')}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div>
                            <span className="font-semibold text-[#202223] hover:underline block">
                              {col.title}
                            </span>
                            {col.description && (
                              <span className="text-[11px] text-gray-400 line-clamp-1">
                                {col.description}
                              </span>
                            )}
                          </div>
                        </div>
                      </td>

                      {/* Products Count */}
                      <td className="py-2.5 px-3 text-right font-medium text-[#202223]">
                        {count}
                      </td>

                      {/* Product Conditions */}
                      <td className="py-2.5 px-4 text-[#6d7175]">{col.conditions}</td>

                      {/* Storefront Visibility Toggle */}
                      <td
                        className="py-2.5 px-3 text-center"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={(e) => handleToggleStorefrontVisibility(col, e)}
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold transition-colors cursor-pointer ${
                            isStorefrontVisible
                              ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 hover:bg-emerald-100'
                              : col.status === 'archived'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                              : 'bg-gray-100 text-gray-500 border border-gray-200 hover:bg-gray-200'
                          }`}
                          title={
                            isStorefrontVisible
                              ? 'Visible on storefront — click to archive/hide'
                              : 'Archived/Hidden from storefront — click to publish'
                          }
                        >
                          {isStorefrontVisible ? (
                            <>
                              <Eye className="w-3 h-3" />
                              <span>Visible</span>
                            </>
                          ) : (
                            <>
                              <EyeOff className="w-3 h-3" />
                              <span>{col.status === 'archived' ? 'Archived' : 'Hidden'}</span>
                            </>
                          )}
                        </button>
                      </td>

                      {/* Edit & Delete Actions */}
                      <td
                        className="py-2.5 px-4 text-right"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <div className="inline-flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveCollectionDetail(col)}
                            className="p-1.5 text-gray-500 hover:text-gray-900 hover:bg-gray-200/60 rounded transition-colors cursor-pointer"
                            title="Edit collection"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                          </button>

                          {confirmDeleteId === col.id ? (
                            <div className="inline-flex items-center gap-1">
                              <button
                                type="button"
                                onClick={(e) => handleDeleteCollection(col.id, e)}
                                className="px-2 py-0.5 bg-rose-600 text-white rounded text-[10px] font-bold hover:bg-rose-700 cursor-pointer"
                              >
                                Confirm
                              </button>
                              <button
                                type="button"
                                onClick={() => setConfirmDeleteId(null)}
                                className="px-1.5 py-0.5 bg-gray-100 text-gray-600 rounded text-[10px] hover:bg-gray-200 cursor-pointer"
                              >
                                ✕
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setConfirmDeleteId(col.id)}
                              className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                              title="Delete collection"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
};
