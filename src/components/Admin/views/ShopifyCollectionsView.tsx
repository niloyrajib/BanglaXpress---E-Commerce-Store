import React, { useState, useEffect } from 'react';
import {
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  Plus,
  Trash2,
  Edit3,
  RefreshCw,
  CheckCircle2
} from 'lucide-react';
import { Product, ThemeConfig, Category } from '../../../types';
import { INITIAL_COLLECTIONS, CollectionItem } from '../../../data/mockData';
import { ShopifyAddCollectionView } from './ShopifyAddCollectionView';

export const BX_COLLECTIONS_UPDATED_EVENT = 'bx_collections_updated';

interface ShopifyCollectionsViewProps {
  products: Product[];
  onNavigateToProducts?: () => void;
  onOpenNewProduct?: () => void;
  onUpdateProduct?: (product: Product) => void;
  onOpenStorefrontCategory?: (categoryName: string) => void;
  themeConfig?: ThemeConfig;
  onSaveTheme?: (theme: ThemeConfig) => void;
  showToast?: (msg: string) => void;
}

export const ShopifyCollectionsView: React.FC<ShopifyCollectionsViewProps> = ({
  products,
  onNavigateToProducts = () => {},
  onOpenNewProduct,
  onUpdateProduct,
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
        if (Array.isArray(parsed) && parsed.length > 0) {
          return parsed.map((col: CollectionItem) => {
            if (
              col.id === 'col-1' &&
              col.image.includes('photo-1505740420928-5e560c06d30e')
            ) {
              return {
                ...col,
                image: '/assets/aistudio/BanglaXpress_Smart_Gadget_Picks_03628193.png',
                badgeLogoText: 'BANGLA XPRESS GADGETS'
              };
            }
            return col;
          });
        }
      }
    } catch {
      // fallback
    }
    return INITIAL_COLLECTIONS;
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
              ? 'https://images.unsplash.com/photo-1556911220-e15b29be8c8f?w=600&auto=format&fit=crop&q=80'
              : c.image
        }));
        localStorage.setItem('bx_collections', JSON.stringify(compact));
      } catch {
        // ignore
      }
    }
    window.dispatchEvent(new CustomEvent(BX_COLLECTIONS_UPDATED_EVENT));
  };

  // Load & synchronize collections with backend API on mount
  useEffect(() => {
    let active = true;
    const syncFromBackend = async () => {
      setIsSyncingBackend(true);
      try {
        const res = await fetch('/api/collections');
        if (!res.ok) return;
        const data = await res.json();
        if (active && Array.isArray(data?.collections) && data.collections.length > 0) {
          // Merge any locally saved collections not yet in backend
          const backendList: CollectionItem[] = data.collections;
          const backendIds = new Set(backendList.map((c) => c.id));
          const localOnly = collections.filter(
            (c) => !backendIds.has(c.id) && !INITIAL_COLLECTIONS.some((ic) => ic.id === c.id)
          );

          // Push any unsynced local-only collections to backend
          for (const loc of localOnly) {
            try {
              await fetch('/api/collections', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(loc)
              });
            } catch {
              // ignore
            }
          }

          const merged = [...localOnly, ...backendList];
          persistCollectionsLocallyAndNotify(merged);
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

  // Calculate dynamic product count per collection
  const getDynamicProductCount = (col: CollectionItem) => {
    const excludedSet = new Set(col.excludedProductIds || []);
    if (Array.isArray(col.productIds) && col.productIds.length > 0) {
      return col.productIds.filter((id) => !excludedSet.has(id)).length;
    }

    const titleLower = col.title.toLowerCase();
    const matched = products.filter((p) => {
      if (excludedSet.has(p.id)) return false;
      const inExplicitCols = p.collections?.some((c) => c.toLowerCase() === titleLower);
      const inCategory = p.category.toLowerCase() === titleLower;
      return inExplicitCols || inCategory;
    });

    if (matched.length > 0) return matched.length;
    return typeof col.productsCount === 'number' ? col.productsCount : 0;
  };

  // Filtered and Sorted Collections
  const filteredCollections = collections
    .filter(
      (c) =>
        c.title.toLowerCase().includes(searchQuery.toLowerCase()) ||
        c.conditions.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (c.description && c.description.toLowerCase().includes(searchQuery.toLowerCase()))
    )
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

  const syncCollectionToStorefrontTheme = (
    savedCol: CollectionItem,
    previousTitle?: string
  ) => {
    if (!themeConfig || !onSaveTheme) return;

    const currentItems: Category[] = themeConfig.categoriesSection?.items || [];
    const slug =
      savedCol.slug ||
      savedCol.title
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-');

    const canonicalCatId = savedCol.id.startsWith('cat-')
      ? savedCol.id
      : `cat-${savedCol.id}`;

    const existsIndex = currentItems.findIndex(
      (it) =>
        it.id === canonicalCatId ||
        it.id === savedCol.id ||
        it.name.toLowerCase() === savedCol.title.toLowerCase() ||
        (previousTitle && it.name.toLowerCase() === previousTitle.toLowerCase())
    );

    const updatedCatItem: Category = {
      id: canonicalCatId,
      name: savedCol.title,
      banglaName: existsIndex >= 0 ? currentItems[existsIndex].banglaName : savedCol.title,
      slug,
      iconName: existsIndex >= 0 ? currentItems[existsIndex].iconName : 'Sparkles',
      image: savedCol.image,
      itemCount: savedCol.productsCount
    };

    const rawNextItems =
      existsIndex >= 0
        ? currentItems.map((it, idx) => (idx === existsIndex ? updatedCatItem : it))
        : [updatedCatItem, ...currentItems];

    const seenIds = new Set<string>();
    const seenNames = new Set<string>();
    const nextItems = rawNextItems.filter((it) => {
      if (!it || !it.id || !it.name) return false;
      const idKey = it.id.startsWith('cat-') ? it.id : `cat-${it.id}`;
      const nameKey = it.name.trim().toLowerCase();
      if (seenIds.has(idKey) || seenNames.has(nameKey)) return false;
      seenIds.add(idKey);
      seenNames.add(nameKey);
      return true;
    });

    onSaveTheme({
      ...themeConfig,
      categoriesSection: {
        ...themeConfig.categoriesSection,
        items: nextItems
      }
    });
  };

  // Save handler from Add / Edit Collection detail view -> Persists to Backend API & Database
  const handleSaveFromDetail = async (
    savedCol: CollectionItem,
    selectedProductIds?: string[],
    excludedProductIds?: string[]
  ) => {
    const isExisting = collections.some((c) => c.id === savedCol.id);
    const previousCol = collections.find((c) => c.id === savedCol.id);

    const payload: CollectionItem = {
      ...savedCol,
      productIds: selectedProductIds ?? savedCol.productIds ?? [],
      excludedProductIds: excludedProductIds ?? savedCol.excludedProductIds ?? []
    };

    const endpoint = isExisting
      ? `/api/collections/${encodeURIComponent(savedCol.id)}`
      : '/api/collections';
    const method = isExisting ? 'PUT' : 'POST';

    const response = await fetch(endpoint, {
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

    // Update product-collection relationships if products were modified
    if (onUpdateProduct && Array.isArray(selectedProductIds)) {
      const includedSet = new Set(selectedProductIds);
      const excludedSet = new Set(excludedProductIds || []);
      const colTitle = persistedCol.title;
      const oldTitle = previousCol?.title;

      products.forEach((prod) => {
        const currentCols = Array.isArray(prod.collections) ? [...prod.collections] : [];
        const hasCol = currentCols.some(
          (c) =>
            c.toLowerCase() === colTitle.toLowerCase() ||
            (oldTitle && c.toLowerCase() === oldTitle.toLowerCase())
        );
        const shouldHaveCol = includedSet.has(prod.id) && !excludedSet.has(prod.id);

        if (shouldHaveCol && !hasCol) {
          onUpdateProduct({
            ...prod,
            collections: [...currentCols, colTitle]
          });
        } else if (!shouldHaveCol && hasCol) {
          onUpdateProduct({
            ...prod,
            collections: currentCols.filter(
              (c) =>
                c.toLowerCase() !== colTitle.toLowerCase() &&
                (!oldTitle || c.toLowerCase() !== oldTitle.toLowerCase())
            )
          });
        } else if (shouldHaveCol && oldTitle && oldTitle !== colTitle) {
          onUpdateProduct({
            ...prod,
            collections: currentCols.map((c) =>
              c.toLowerCase() === oldTitle.toLowerCase() ? colTitle : c
            )
          });
        }
      });
    }

    syncCollectionToStorefrontTheme(persistedCol, previousCol?.title);
    setActiveCollectionDetail(null);
    showToast(
      isExisting
        ? `Collection "${persistedCol.title}" updated and saved to database!`
        : `Collection "${persistedCol.title}" created and saved to database!`
    );
  };

  const handleDeleteCollection = async (id: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const target = collections.find((c) => c.id === id);

    try {
      const res = await fetch(`/api/collections/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      const data = await res.json().catch(() => null);
      const updated =
        res.ok && Array.isArray(data?.collections)
          ? data.collections
          : collections.filter((c) => c.id !== id);

      persistCollectionsLocallyAndNotify(updated);
      setSelectedIds((prev) => prev.filter((item) => item !== id));
      setConfirmDeleteId(null);

      // Also remove from storefront themeConfig.categoriesSection if present
      if (themeConfig && onSaveTheme && target) {
        const currentItems: Category[] = themeConfig.categoriesSection?.items || [];
        const nextItems = currentItems.filter(
          (it) =>
            it.id !== `cat-${id}` &&
            it.id !== id &&
            it.name.toLowerCase() !== target.title.toLowerCase()
        );
        if (nextItems.length !== currentItems.length) {
          onSaveTheme({
            ...themeConfig,
            categoriesSection: {
              ...themeConfig.categoriesSection,
              items: nextItems
            }
          });
        }
      }

      if (activeCollectionDetail && activeCollectionDetail !== 'new' && activeCollectionDetail.id === id) {
        setActiveCollectionDetail(null);
      }

      showToast(`Collection "${target?.title || id}" deleted permanently.`);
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
              className="px-3 py-1 rounded-md bg-[#f1f2f3] text-[#202223] font-semibold text-xs cursor-pointer"
            >
              All ({collections.length})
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
                <th className="py-2.5 px-3 font-semibold text-right w-28">Products</th>
                <th className="py-2.5 px-4 font-semibold">Product conditions</th>
                <th className="py-2.5 px-4 font-semibold text-right w-36">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#e1e3e5] text-[#202223]">
              {filteredCollections.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-10 text-center text-gray-500">
                    No collections found matching &ldquo;{searchQuery}&rdquo;
                  </td>
                </tr>
              ) : (
                filteredCollections.map((col) => {
                  const isSelected = selectedIds.includes(col.id);
                  const count = getDynamicProductCount(col);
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
                              src={col.image}
                              alt={col.title}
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
