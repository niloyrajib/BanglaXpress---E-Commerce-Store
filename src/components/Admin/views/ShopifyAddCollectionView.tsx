import React, { useState, useMemo, useRef } from 'react';
import {
  Tag,
  ChevronRight,
  Share2,
  ChevronsUpDown,
  Plus,
  PlusCircle,
  LayoutGrid,
  List,
  Search,
  ArrowUpDown,
  X,
  Check,
  Image as ImageIcon,
  Sparkles,
  Trash2,
  Eye,
  Upload,
  AlertCircle,
  Loader2,
  Ban
} from 'lucide-react';
import { Product } from '../../../types';
import { CollectionItem } from '../../../data/mockData';
import {
  PRODUCT_PLACEHOLDER_SVG,
  handleImgErrorWithFallbacks,
  normalizeStoreImageUrl
} from '../../../utils/imageFallback';

interface ShopifyAddCollectionViewProps {
  products: Product[];
  initialCollection?: CollectionItem | null;
  onBack: () => void;
  onSaveCollection: (
    col: CollectionItem,
    selectedProductIds?: string[],
    excludedProductIds?: string[]
  ) => Promise<void> | void;
  onDeleteCollection?: (colId: string) => Promise<void> | void;
  onOpenNewProduct?: () => void;
  showToast?: (msg: string) => void;
}

/**
 * Compresses an uploaded image file via HTML5 canvas so multi-MB PNGs
 * never overflow localStorage or HTTP payloads while maintaining crisp visual quality.
 */
async function compressUploadedImage(file: File, maxDimension = 800): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read image file'));
    reader.onload = (event) => {
      const rawDataUrl = event.target?.result as string;
      if (!rawDataUrl) {
        reject(new Error('Empty image data'));
        return;
      }
      const img = new Image();
      img.onerror = () => resolve(rawDataUrl);
      img.onload = () => {
        try {
          let { width, height } = img;
          if (width > maxDimension || height > maxDimension) {
            if (width >= height) {
              height = Math.round((height * maxDimension) / width);
              width = maxDimension;
            } else {
              width = Math.round((width * maxDimension) / height);
              height = maxDimension;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');
          if (!ctx) {
            resolve(rawDataUrl);
            return;
          }
          ctx.fillStyle = '#FFFFFF';
          ctx.fillRect(0, 0, width, height);
          ctx.drawImage(img, 0, 0, width, height);
          const compressed = canvas.toDataURL('image/jpeg', 0.86);
          resolve(compressed.length < rawDataUrl.length ? compressed : rawDataUrl);
        } catch {
          resolve(rawDataUrl);
        }
      };
      img.src = rawDataUrl;
    };
    reader.readAsDataURL(file);
  });
}

export const ShopifyAddCollectionView: React.FC<ShopifyAddCollectionViewProps> = ({
  products,
  initialCollection,
  onBack,
  onSaveCollection,
  onDeleteCollection,
  onOpenNewProduct,
  showToast = (_msg: string) => {}
}) => {
  const isEditing = Boolean(initialCollection);

  // Core Collection Fields
  const [title, setTitle] = useState(initialCollection?.title || '');
  const [description, setDescription] = useState(initialCollection?.description || '');
  const [isEditingDescription, setIsEditingDescription] = useState(
    Boolean(initialCollection?.description)
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [confirmDiscardOpen, setConfirmDiscardOpen] = useState(false);
  const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);

  // Selected Manual Product IDs in this collection (kept separate from automated rules)
  const [selectedProductIds, setSelectedProductIds] = useState<string[]>(() => {
    if (Array.isArray(initialCollection?.productIds)) {
      return initialCollection.productIds;
    }
    if (initialCollection && !initialCollection.conditionField) {
      const titleLower = initialCollection.title.toLowerCase();
      return products
        .filter(
          (p) =>
            p.collectionId === initialCollection.id ||
            p.collectionIds?.includes(initialCollection.id) ||
            p.collections?.some((c) => c.toLowerCase() === titleLower) ||
            p.category.toLowerCase() === titleLower
        )
        .map((p) => p.id);
    }
    return [];
  });

  // Excluded Product IDs
  const [excludedProductIds, setExcludedProductIds] = useState<string[]>(() => {
    if (Array.isArray(initialCollection?.excludedProductIds)) {
      return initialCollection.excludedProductIds;
    }
    return [];
  });

  // Image / Artwork State
  const [imageUrl, setImageUrl] = useState(initialCollection?.image || '');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [isDraggingImage, setIsDraggingImage] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Channels, Archive Status & Storefront visibility
  const [channelsModalOpen, setChannelsModalOpen] = useState(false);
  const [collectionStatus, setCollectionStatus] = useState<'active' | 'archived'>(
    initialCollection?.status === 'archived' ? 'archived' : 'active'
  );
  const [published, setPublished] = useState<boolean>(
    initialCollection?.status === 'archived'
      ? false
      : initialCollection?.published !== undefined
      ? initialCollection.published
      : true
  );
  const [channels, setChannels] = useState(
    initialCollection?.channels || {
      onlineStore: true,
      pos: true,
      facebookInstagram: true,
      shopApp: true
    }
  );
  const [themeTemplate, setThemeTemplate] = useState(
    initialCollection?.themeTemplate || 'Default collection'
  );

  // Automated Conditions State
  const [showConditionBuilder, setShowConditionBuilder] = useState(
    Boolean(initialCollection?.conditionValue)
  );
  const [conditionField, setConditionField] = useState(
    initialCollection?.conditionField || 'Product category'
  );
  const [conditionOperator, setConditionOperator] = useState(
    initialCollection?.conditionOperator || 'is equal to'
  );
  const [conditionValue, setConditionValue] = useState(
    initialCollection?.conditionValue || ''
  );

  // Collection Items View Mode & Filters
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [itemsSearchQuery, setItemsSearchQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<
    'best-selling' | 'title-asc' | 'price-asc' | 'price-desc'
  >('best-selling');
  const [statusFilterActive, setStatusFilterActive] = useState(true);
  const [selectedCheckedItems, setSelectedCheckedItems] = useState<string[]>([]);

  // Product Picker Modal (supports 'include' or 'exclude' mode)
  const [pickerMode, setPickerMode] = useState<'include' | 'exclude' | null>(null);
  const [pickerSearch, setPickerSearch] = useState('');
  const [tempPickerSelectedIds, setTempPickerSelectedIds] = useState<string[]>([]);

  const handleImageFileUpload = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      showToast('Please select a valid image file (PNG, JPG, WebP, SVG).');
      return;
    }
    if (file.size > 10 * 1024 * 1024) {
      showToast('Image size must be under 10MB.');
      return;
    }
    try {
      const optimizedDataUrl = await compressUploadedImage(file, 800);
      setImageUrl(optimizedDataUrl);
      setUploadedFileName(file.name);
      showToast('Collection image uploaded and optimized!');
    } catch {
      showToast('Failed to process uploaded image.');
    }
  };

  // Active channels count
  const activeChannelsCount = Object.values(channels).filter(Boolean).length;

  // Compute products matching automated condition + manual selection minus excludedProductIds
  const effectiveProductIds = useMemo(() => {
    const manualSet = new Set(selectedProductIds);

    if (showConditionBuilder && conditionValue.trim()) {
      const valLower = conditionValue.trim().toLowerCase();
      products.forEach((p) => {
        if (conditionField === 'Product category') {
          if (conditionOperator === 'is equal to' && p.category.toLowerCase() === valLower) {
            manualSet.add(p.id);
          } else if (conditionOperator === 'contains' && p.category.toLowerCase().includes(valLower)) {
            manualSet.add(p.id);
          }
        } else if (conditionField === 'Product title') {
          if (conditionOperator === 'is equal to' && p.name.toLowerCase() === valLower) {
            manualSet.add(p.id);
          } else if (conditionOperator === 'contains' && p.name.toLowerCase().includes(valLower)) {
            manualSet.add(p.id);
          }
        } else if (conditionField === 'Product tag') {
          if (p.tags?.some((t) => t.toLowerCase().includes(valLower))) {
            manualSet.add(p.id);
          }
        } else if (conditionField === 'Product price') {
          const num = Number(conditionValue);
          if (!Number.isNaN(num)) {
            if (conditionOperator === 'is greater than' && p.price > num) manualSet.add(p.id);
            if (conditionOperator === 'is less than' && p.price < num) manualSet.add(p.id);
            if (conditionOperator === 'is equal to' && p.price === num) manualSet.add(p.id);
          }
        }
      });
    }

    excludedProductIds.forEach((exId) => manualSet.delete(exId));
    return Array.from(manualSet);
  }, [
    selectedProductIds,
    excludedProductIds,
    showConditionBuilder,
    conditionField,
    conditionOperator,
    conditionValue,
    products
  ]);

  // Collection items list
  const collectionProducts = useMemo(() => {
    let list = products.filter((p) => effectiveProductIds.includes(p.id));
    if (itemsSearchQuery.trim()) {
      const q = itemsSearchQuery.toLowerCase();
      list = list.filter(
        (p) =>
          p.name.toLowerCase().includes(q) ||
          p.category.toLowerCase().includes(q) ||
          (p.sku && p.sku.toLowerCase().includes(q))
      );
    }
    return [...list].sort((a, b) => {
      if (sortOrder === 'title-asc') return a.name.localeCompare(b.name);
      if (sortOrder === 'price-asc') return a.price - b.price;
      if (sortOrder === 'price-desc') return b.price - a.price;
      return (b.soldCount || 0) - (a.soldCount || 0);
    });
  }, [products, effectiveProductIds, itemsSearchQuery, sortOrder]);

  const excludedProductsList = useMemo(
    () => products.filter((p) => excludedProductIds.includes(p.id)),
    [products, excludedProductIds]
  );

  // Products inside the Picker modal
  const filteredPickerProducts = useMemo(() => {
    if (!pickerSearch.trim()) return products;
    const q = pickerSearch.toLowerCase();
    return products.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        (p.sku && p.sku.toLowerCase().includes(q))
    );
  }, [products, pickerSearch]);

  const handleOpenProductPicker = (mode: 'include' | 'exclude') => {
    setPickerMode(mode);
    setPickerSearch('');
    setTempPickerSelectedIds(mode === 'include' ? [...selectedProductIds] : [...excludedProductIds]);
  };

  const handleToggleTempProduct = (id: string) => {
    setTempPickerSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const handleConfirmPicker = () => {
    if (pickerMode === 'include') {
      setSelectedProductIds(tempPickerSelectedIds);
      // Ensure any newly included product is removed from excluded list
      setExcludedProductIds((prev) => prev.filter((id) => !tempPickerSelectedIds.includes(id)));
      showToast(`${tempPickerSelectedIds.length} product(s) selected for collection`);
    } else if (pickerMode === 'exclude') {
      setExcludedProductIds(tempPickerSelectedIds);
      showToast(`${tempPickerSelectedIds.length} product(s) excluded from collection`);
    }
    setPickerMode(null);
  };

  const handleRemoveProductFromCollection = (id: string) => {
    setSelectedProductIds((prev) => prev.filter((item) => item !== id));
    setSelectedCheckedItems((prev) => prev.filter((item) => item !== id));
  };

  const handleRemoveExcludedProduct = (id: string) => {
    setExcludedProductIds((prev) => prev.filter((item) => item !== id));
  };

  const handleApplyConditionMatch = () => {
    if (!conditionValue.trim()) {
      showToast('Enter a condition value to match products');
      return;
    }
    const val = conditionValue.toLowerCase().trim();
    const matchedIds = products
      .filter((p) => {
        if (conditionField === 'Product category') {
          return conditionOperator === 'is equal to'
            ? p.category.toLowerCase() === val
            : p.category.toLowerCase().includes(val);
        }
        if (conditionField === 'Product title') {
          return conditionOperator === 'is equal to'
            ? p.name.toLowerCase() === val
            : p.name.toLowerCase().includes(val);
        }
        if (conditionField === 'Product tag') {
          return p.tags?.some((t) => t.toLowerCase().includes(val));
        }
        if (conditionField === 'Product price') {
          const num = Number(val);
          if (Number.isNaN(num)) return false;
          if (conditionOperator === 'is greater than') return p.price > num;
          if (conditionOperator === 'is less than') return p.price < num;
          return p.price === num;
        }
        return false;
      })
      .map((p) => p.id);

    setSelectedProductIds((prev) => Array.from(new Set([...prev, ...matchedIds])));
    showToast(`Matched and added ${matchedIds.length} product(s) from condition`);
  };

  const handleSave = async () => {
    if (isSaving) return;

    const trimmedTitle = title.trim();
    if (!trimmedTitle) {
      setValidationError('Collection title is required. Please enter a collection name (e.g. Home Decor).');
      showToast('Please enter a collection title before saving.');
      return;
    }

    setValidationError(null);
    setIsSaving(true);

    try {
      const computedConditionText =
        showConditionBuilder && conditionValue.trim()
          ? `${conditionField} ${conditionOperator} ${conditionValue.trim()}`
          : effectiveProductIds.length > 0
          ? `Manually managed (${effectiveProductIds.length} product${effectiveProductIds.length === 1 ? '' : 's'})`
          : 'No conditions (Manual collection)';

      const slug = trimmedTitle
        .toLowerCase()
        .replace(/[^\w\s-]/g, '')
        .replace(/[\s_-]+/g, '-')
        .replace(/^-+|-+$/g, '');

      const hasActiveCondition = Boolean(showConditionBuilder && conditionValue.trim());
      const finalPublished = collectionStatus === 'archived' ? false : published && channels.onlineStore;
      const finalCollection: CollectionItem & {
        conditionField?: string | null;
        conditionOperator?: string | null;
        conditionValue?: string | null;
      } = {
        id: initialCollection?.id || `col-${Date.now()}`,
        title: trimmedTitle,
        slug: initialCollection?.slug || slug,
        description: description.trim(),
        productsCount: effectiveProductIds.length,
        conditions: computedConditionText,
        conditionField: (hasActiveCondition ? conditionField : null) as any,
        conditionOperator: (hasActiveCondition ? conditionOperator : null) as any,
        conditionValue: (hasActiveCondition ? conditionValue.trim() : null) as any,
        productIds: selectedProductIds,
        excludedProductIds,
        image: imageUrl.trim() || '/favicon.svg',
        badgeLogoText:
          initialCollection?.badgeLogoText || `BANGLA XPRESS ${trimmedTitle.toUpperCase()}`,
        categoryMatch: trimmedTitle,
        themeTemplate,
        published: finalPublished,
        status: collectionStatus,
        channels:
          collectionStatus === 'archived'
            ? { ...channels, onlineStore: false }
            : channels,
        createdAt: initialCollection?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString()
      };

      await onSaveCollection(finalCollection, selectedProductIds, excludedProductIds);
    } catch (err: any) {
      const msg = err?.message || 'Failed to save collection. Please try again.';
      setValidationError(msg);
      showToast(msg);
    } finally {
      setIsSaving(false);
    }
  };

  const handleSelectAllToggle = () => {
    if (selectedCheckedItems.length === collectionProducts.length) {
      setSelectedCheckedItems([]);
    } else {
      setSelectedCheckedItems(collectionProducts.map((p) => p.id));
    }
  };

  return (
    <div className="max-w-[1120px] mx-auto pb-16 font-sans text-[#1a1a1a]">
      {/* Top Action Header */}
      <div className="flex items-center justify-between gap-4 mb-5">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onBack}
            className="p-1.5 rounded-lg text-gray-600 hover:bg-gray-200/70 transition-colors cursor-pointer"
            title="Back to collections"
          >
            <Tag className="w-4 h-4" />
          </button>
          <ChevronRight className="w-4 h-4 text-gray-400" />
          <h1 className="text-lg font-bold text-[#1a1a1a] tracking-tight">
            {isEditing ? initialCollection?.title : 'Add collection'}
          </h1>
        </div>

        <div className="flex items-center gap-2">
          {isEditing && onDeleteCollection && initialCollection && (
            <>
              {confirmDeleteOpen ? (
                <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1 rounded-lg">
                  <span className="text-xs font-semibold text-rose-800">Delete permanently?</span>
                  <button
                    type="button"
                    onClick={() => onDeleteCollection(initialCollection.id)}
                    className="px-2.5 py-1 rounded bg-rose-600 text-white text-xs font-bold hover:bg-rose-700 cursor-pointer"
                  >
                    Confirm Delete
                  </button>
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteOpen(false)}
                    className="px-2 py-1 rounded text-xs text-gray-600 hover:bg-gray-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteOpen(true)}
                  className="px-3.5 py-1.5 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-xs font-semibold text-rose-700 shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>Delete</span>
                </button>
              )}
            </>
          )}

          {confirmDiscardOpen ? (
            <div className="flex items-center gap-1.5 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
              <span className="text-xs font-semibold text-amber-900">Discard changes?</span>
              <button
                type="button"
                onClick={onBack}
                className="px-2.5 py-1 rounded bg-amber-700 text-white text-xs font-bold hover:bg-amber-800 cursor-pointer"
              >
                Yes, Discard
              </button>
              <button
                type="button"
                onClick={() => setConfirmDiscardOpen(false)}
                className="px-2 py-1 rounded text-xs text-gray-600 hover:bg-gray-200 cursor-pointer"
              >
                Keep Editing
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => {
                if (title.trim() !== (initialCollection?.title || '')) {
                  setConfirmDiscardOpen(true);
                } else {
                  onBack();
                }
              }}
              className="px-3.5 py-1.5 rounded-lg border border-gray-300 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 shadow-2xs transition-colors cursor-pointer"
            >
              Discard
            </button>
          )}

          <button
            type="button"
            disabled={isSaving}
            onClick={handleSave}
            className="px-4 py-1.5 rounded-lg bg-[#1a1a1a] hover:bg-[#303030] disabled:opacity-60 text-white text-xs font-semibold shadow-2xs transition-colors cursor-pointer flex items-center gap-1.5"
          >
            {isSaving && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            <span>{isSaving ? 'Saving...' : 'Save'}</span>
          </button>
        </div>
      </div>

      {/* Inline Validation Banner */}
      {validationError && (
        <div className="mb-4 p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-semibold">
            <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
            <span>{validationError}</span>
          </div>
          <button
            type="button"
            onClick={() => setValidationError(null)}
            className="text-rose-500 hover:text-rose-800 p-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN (8 Cols) */}
        <div className="lg:col-span-8 space-y-5">
          {/* Card 1: Artwork + Title + Description + Channels */}
          <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs p-5">
            <div className="flex flex-col sm:flex-row gap-6">
              {/* Left Square Image Upload / Preview Card */}
              <div className="w-full sm:w-[210px] shrink-0">
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) handleImageFileUpload(file);
                    e.target.value = '';
                  }}
                />
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDraggingImage(true);
                  }}
                  onDragLeave={() => setIsDraggingImage(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setIsDraggingImage(false);
                    const file = e.dataTransfer.files?.[0];
                    if (file) handleImageFileUpload(file);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`aspect-square w-full rounded-2xl border overflow-hidden relative group bg-gradient-to-b from-slate-50 to-gray-100 flex items-center justify-center shadow-inner cursor-pointer transition-all ${
                    isDraggingImage
                      ? 'border-emerald-500 ring-2 ring-emerald-500/20 bg-emerald-50/30'
                      : 'border-gray-200/80'
                  }`}
                >
                  {imageUrl ? (
                    <img
                      src={normalizeStoreImageUrl(imageUrl) || '/favicon.svg'}
                      alt={title || 'Collection preview'}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImgErrorWithFallbacks(e, [imageUrl], '/favicon.svg')}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="text-center p-4">
                      <Upload className="w-8 h-8 text-gray-400 mx-auto mb-1.5" />
                      <span className="text-[11px] text-gray-600 font-semibold block">
                        Click or drag image
                      </span>
                      <span className="text-[10px] text-gray-400 block mt-0.5">
                        PNG, JPG, WebP
                      </span>
                    </div>
                  )}

                  {/* Hover Overlay to Upload or Change Image */}
                  <div className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center p-3 gap-2">
                    <span className="px-3 py-1.5 bg-white text-gray-900 rounded-lg text-[11px] font-bold shadow-md flex items-center gap-1.5">
                      <Upload className="w-3.5 h-3.5 text-emerald-600" />
                      <span>{imageUrl ? 'Change image' : 'Upload image'}</span>
                    </span>
                    {imageUrl && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setImageUrl('');
                          setUploadedFileName('');
                        }}
                        className="px-2.5 py-1 bg-rose-600 text-white rounded-md text-[10px] font-semibold hover:bg-rose-700 cursor-pointer"
                      >
                        Remove
                      </button>
                    )}
                  </div>
                </div>

                {/* Direct Image URL Input or Uploaded Status */}
                <div className="mt-2">
                  <input
                    type="text"
                    value={
                      imageUrl.startsWith('data:image/')
                        ? uploadedFileName
                          ? `Uploaded: ${uploadedFileName}`
                          : 'Uploaded custom image (Optimized)'
                        : imageUrl
                    }
                    onChange={(e) => {
                      const val = e.target.value;
                      if (!val.startsWith('Uploaded')) {
                        setImageUrl(val);
                      }
                    }}
                    placeholder="Or paste image URL..."
                    className="w-full px-2.5 py-1 text-[11px] bg-gray-50 border border-gray-200 rounded-lg text-gray-600 focus:bg-white focus:border-gray-400 focus:outline-hidden"
                  />
                </div>
              </div>

              {/* Right Title + Description + Channels */}
              <div className="flex-1 flex flex-col justify-between min-h-[210px]">
                <div className="space-y-3 pt-1">
                  {/* Large Editable Collection Title */}
                  <div>
                    <input
                      type="text"
                      value={title}
                      onChange={(e) => {
                        setTitle(e.target.value);
                        if (validationError) setValidationError(null);
                      }}
                      placeholder="Enter collection title (e.g. Home Decor)"
                      className="w-full text-2xl sm:text-[26px] font-bold text-[#1a1a1a] placeholder-gray-300 bg-transparent border-b border-transparent focus:border-gray-300 focus:outline-hidden pb-1 transition-colors"
                    />
                  </div>

                  {/* Add description toggle or textarea */}
                  {isEditingDescription ? (
                    <div className="space-y-1.5">
                      <label className="block text-[11px] font-semibold text-gray-500">
                        Description (optional)
                      </label>
                      <textarea
                        rows={3}
                        value={description}
                        onChange={(e) => setDescription(e.target.value)}
                        placeholder="Write a description for this collection..."
                        className="w-full px-3 py-2 text-xs text-gray-700 bg-gray-50 border border-gray-200 rounded-xl focus:bg-white focus:border-gray-400 focus:outline-hidden resize-none"
                      />
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setIsEditingDescription(true)}
                      className="text-xs text-gray-400 hover:text-gray-600 transition-colors cursor-pointer block text-left"
                    >
                      {description || 'Add description'}
                    </button>
                  )}
                </div>

                {/* Bottom Right "4 channels" button */}
                <div className="flex items-center justify-end pt-4">
                  <div className="relative">
                    <button
                      type="button"
                      onClick={() => setChannelsModalOpen(!channelsModalOpen)}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-gray-100 text-xs font-medium text-gray-600 transition-colors cursor-pointer"
                    >
                      <Share2 className="w-3.5 h-3.5 text-gray-500" />
                      <span>
                        {activeChannelsCount} channel{activeChannelsCount === 1 ? '' : 's'}
                      </span>
                      <ChevronsUpDown className="w-3.5 h-3.5 text-gray-400" />
                    </button>

                    {channelsModalOpen && (
                      <div className="absolute right-0 bottom-9 z-30 w-64 bg-white rounded-xl border border-gray-200 shadow-xl p-3 space-y-2 text-xs">
                        <div className="flex items-center justify-between border-b border-gray-100 pb-2">
                          <span className="font-bold text-gray-800">Sales channels</span>
                          <button
                            type="button"
                            onClick={() => setChannelsModalOpen(false)}
                            className="text-gray-400 hover:text-gray-600"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        <label className="flex items-center gap-2 py-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channels.onlineStore}
                            onChange={(e) =>
                              setChannels({ ...channels, onlineStore: e.target.checked })
                            }
                            className="rounded border-gray-300 text-gray-900"
                          />
                          <span>Online Store</span>
                        </label>
                        <label className="flex items-center gap-2 py-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channels.pos}
                            onChange={(e) => setChannels({ ...channels, pos: e.target.checked })}
                            className="rounded border-gray-300 text-gray-900"
                          />
                          <span>Point of Sale (POS)</span>
                        </label>
                        <label className="flex items-center gap-2 py-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channels.facebookInstagram}
                            onChange={(e) =>
                              setChannels({ ...channels, facebookInstagram: e.target.checked })
                            }
                            className="rounded border-gray-300 text-gray-900"
                          />
                          <span>Facebook & Instagram</span>
                        </label>
                        <label className="flex items-center gap-2 py-1 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={channels.shopApp}
                            onChange={(e) =>
                              setChannels({ ...channels, shopApp: e.target.checked })
                            }
                            className="rounded border-gray-300 text-gray-900"
                          />
                          <span>Shop App</span>
                        </label>
                      </div>
                    )}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Card 2: Collection items */}
          <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs overflow-hidden">
            {/* Header */}
            <div className="p-5 pb-3">
              <div className="flex items-center gap-2">
                <h2 className="text-sm font-bold text-[#1a1a1a]">Collection items</h2>
                <span className="text-xs font-semibold text-gray-400">
                  {collectionProducts.length}
                </span>
              </div>
              <p className="text-xs text-gray-500 mt-0.5">
                Add conditions or products to populate your collection
              </p>
            </div>

            {/* Toolbar Row */}
            <div className="px-5 py-2.5 flex flex-wrap items-center justify-between gap-3 border-b border-gray-100">
              <div className="flex items-center gap-2">
                {/* Grid / List View Switcher */}
                <div className="inline-flex items-center bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                  <button
                    type="button"
                    onClick={() => setViewMode('grid')}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      viewMode === 'grid'
                        ? 'bg-white text-gray-900 shadow-2xs'
                        : 'text-gray-500 hover:text-gray-800'
                    }`}
                    title="Grid view"
                  >
                    <LayoutGrid className="w-3.5 h-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={() => setViewMode('list')}
                    className={`p-1.5 rounded-md transition-colors cursor-pointer ${
                      viewMode === 'list'
                        ? 'bg-white text-gray-900 shadow-2xs'
                        : 'text-gray-500 hover:text-gray-800'
                    }`}
                    title="List view"
                  >
                    <List className="w-3.5 h-3.5" />
                  </button>
                </div>

                <span className="text-xs font-medium text-gray-400 pl-1">
                  {collectionProducts.length}
                </span>
              </div>

              {/* Right Search, Sort & Checkbox */}
              <div className="flex items-center gap-2">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={itemsSearchQuery}
                    onChange={(e) => setItemsSearchQuery(e.target.value)}
                    placeholder="Search items..."
                    className="pl-8 pr-2.5 py-1 text-xs border border-gray-200 rounded-lg bg-gray-50 focus:bg-white focus:outline-hidden focus:border-gray-400 w-36 sm:w-44 transition-all"
                  />
                </div>

                <div className="relative flex items-center">
                  <select
                    value={sortOrder}
                    onChange={(e) => setSortOrder(e.target.value as any)}
                    className="pl-2.5 pr-6 py-1 text-xs border border-gray-200 rounded-lg bg-white text-gray-700 font-medium focus:outline-hidden cursor-pointer"
                    title="Sort products"
                  >
                    <option value="best-selling">Best selling</option>
                    <option value="title-asc">Title A–Z</option>
                    <option value="price-asc">Price: Low to high</option>
                    <option value="price-desc">Price: High to low</option>
                  </select>
                </div>

                <input
                  type="checkbox"
                  checked={
                    collectionProducts.length > 0 &&
                    selectedCheckedItems.length === collectionProducts.length
                  }
                  onChange={handleSelectAllToggle}
                  className="w-4 h-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900 cursor-pointer ml-1"
                  title="Select all collection items"
                />
              </div>
            </div>

            {/* Active Status Filter Pill Row */}
            {statusFilterActive && (
              <div className="px-5 py-2.5 flex items-center gap-3 border-b border-gray-100 bg-gray-50/40">
                <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-gray-100 border border-gray-200 text-xs text-gray-700 font-medium">
                  <span>Status: Active, Draft, Unlisted, and...</span>
                  <button
                    type="button"
                    onClick={() => setStatusFilterActive(false)}
                    className="text-gray-400 hover:text-gray-700 cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setStatusFilterActive(false);
                    setItemsSearchQuery('');
                  }}
                  className="text-xs text-gray-500 hover:text-gray-800 font-medium cursor-pointer"
                >
                  Clear all
                </button>
              </div>
            )}

            {/* Collection Items Grid or List */}
            <div className="p-5">
              {collectionProducts.length === 0 ? (
                <div className="py-12 text-center border-2 border-dashed border-gray-200 rounded-2xl bg-gray-50/50 space-y-3">
                  <div className="w-10 h-10 rounded-full bg-white border border-gray-200 flex items-center justify-center mx-auto text-gray-400 shadow-2xs">
                    <Tag className="w-5 h-5" />
                  </div>
                  <div>
                    <p className="text-xs font-bold text-gray-800">
                      No products in this collection yet
                    </p>
                    <p className="text-[11px] text-gray-500 mt-0.5">
                      You can save this empty collection now and add products later, or click &ldquo;Add products&rdquo; on the right.
                    </p>
                  </div>
                  <div className="flex items-center justify-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleOpenProductPicker('include')}
                      className="px-3.5 py-1.5 rounded-lg bg-white border border-gray-300 hover:bg-gray-50 text-xs font-semibold text-gray-800 shadow-2xs cursor-pointer inline-flex items-center gap-1.5"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Browse & add products</span>
                    </button>
                    {onOpenNewProduct && (
                      <button
                        type="button"
                        onClick={onOpenNewProduct}
                        className="px-3.5 py-1.5 rounded-lg bg-[#1a1a1a] hover:bg-[#303030] text-xs font-semibold text-white shadow-2xs cursor-pointer inline-flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        <span>Create new product</span>
                      </button>
                    )}
                  </div>
                </div>
              ) : viewMode === 'grid' ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3.5">
                  {collectionProducts.map((prod) => {
                    const isChecked = selectedCheckedItems.includes(prod.id);
                    const totalInventory = prod.stockCount ?? 25;
                    const variantsCount =
                      (prod.colors?.length || 1) * (prod.sizes?.length || 1);

                    return (
                      <div
                        key={prod.id}
                        className={`group rounded-xl border bg-white overflow-hidden transition-all relative flex flex-col justify-between ${
                          isChecked
                            ? 'border-gray-900 ring-1 ring-gray-900/10'
                            : 'border-gray-200 hover:border-gray-300 shadow-2xs'
                        }`}
                      >
                        {/* Top Checkbox & Remove overlay */}
                        <div className="absolute top-2 left-2 right-2 z-10 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-opacity">
                          <input
                            type="checkbox"
                            checked={isChecked}
                            onChange={() => {
                              setSelectedCheckedItems((prev) =>
                                prev.includes(prod.id)
                                  ? prev.filter((i) => i !== prod.id)
                                  : [...prev, prod.id]
                              );
                            }}
                            className="w-4 h-4 rounded border-gray-300 text-gray-900 bg-white shadow-xs cursor-pointer"
                          />
                          <button
                            type="button"
                            onClick={() => handleRemoveProductFromCollection(prod.id)}
                            className="p-1 rounded-md bg-white/90 hover:bg-rose-50 text-gray-500 hover:text-rose-600 shadow-xs border border-gray-200 cursor-pointer"
                            title="Remove from collection"
                          >
                            <X className="w-3 h-3" />
                          </button>
                        </div>

                        {/* Product Thumbnail */}
                        <div className="aspect-[4/3] w-full bg-gray-100 overflow-hidden border-b border-gray-100">
                          <img
                            src={normalizeStoreImageUrl(prod.image) || PRODUCT_PLACEHOLDER_SVG}
                            alt={prod.name}
                            referrerPolicy="no-referrer"
                            onError={(e) => handleImgErrorWithFallbacks(e, prod.images || [prod.image], PRODUCT_PLACEHOLDER_SVG)}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />
                        </div>

                        {/* Card Details */}
                        <div className="p-3 space-y-2 flex-1 flex flex-col justify-between">
                          <h3 className="text-xs font-semibold text-gray-900 line-clamp-2 leading-snug">
                            {prod.name}
                          </h3>

                          <div className="space-y-1.5 pt-1">
                            <div>
                              <span className="inline-block px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#b4fed2] text-[#0c5132]">
                                Active
                              </span>
                            </div>
                            <p className="text-[11px] text-gray-500">
                              {totalInventory} in stock
                              {variantsCount > 1 ? ` for ${variantsCount} variants` : ''}
                            </p>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="divide-y divide-gray-100 border border-gray-200 rounded-xl overflow-hidden">
                  {collectionProducts.map((prod) => {
                    const totalInventory = prod.stockCount ?? 25;
                    return (
                      <div
                        key={prod.id}
                        className="flex items-center justify-between gap-3 p-3 bg-white hover:bg-gray-50 transition-colors"
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <img
                            src={normalizeStoreImageUrl(prod.image) || PRODUCT_PLACEHOLDER_SVG}
                            alt={prod.name}
                            referrerPolicy="no-referrer"
                            onError={(e) => handleImgErrorWithFallbacks(e, prod.images || [prod.image], PRODUCT_PLACEHOLDER_SVG)}
                            className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-gray-900 truncate">
                              {prod.name}
                            </p>
                            <p className="text-[11px] text-gray-500">
                              ৳{prod.price.toLocaleString()} • {totalInventory} in stock
                            </p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#b4fed2] text-[#0c5132]">
                            Active
                          </span>
                          <button
                            type="button"
                            onClick={() => handleRemoveProductFromCollection(prod.id)}
                            className="p-1 text-gray-400 hover:text-rose-600 cursor-pointer"
                            title="Remove from collection"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN (4 Cols) */}
        <div className="lg:col-span-4 space-y-4">
          {/* Right Card 1: Products Control Box */}
          <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#1a1a1a]">
                <Tag className="w-3.5 h-3.5 text-gray-600" />
                <span>Products</span>
              </div>
              <ChevronsUpDown className="w-3.5 h-3.5 text-gray-400" />
            </div>

            {/* Segmented Vertical Action Box: Add condition / Add products */}
            <div className="rounded-xl border border-gray-200 overflow-hidden divide-y divide-gray-200 bg-white">
              <button
                type="button"
                onClick={() => setShowConditionBuilder(!showConditionBuilder)}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer text-left"
              >
                <PlusCircle className="w-4 h-4 text-gray-500 shrink-0" />
                <span>Add condition</span>
              </button>

              <button
                type="button"
                onClick={() => handleOpenProductPicker('include')}
                className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-medium text-gray-700 hover:bg-gray-50 transition-colors cursor-pointer text-left"
              >
                <PlusCircle className="w-4 h-4 text-gray-500 shrink-0" />
                <span>Add products</span>
              </button>
            </div>

            {/* Condition Builder Drawer (if toggled) */}
            {showConditionBuilder && (
              <div className="p-3 rounded-xl bg-gray-50 border border-gray-200 space-y-2.5 text-xs">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-gray-700">Automated condition</span>
                  <button
                    type="button"
                    onClick={() => setShowConditionBuilder(false)}
                    className="text-gray-400 hover:text-gray-700"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                <select
                  value={conditionField}
                  onChange={(e) => setConditionField(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs"
                >
                  <option value="Product category">Product category</option>
                  <option value="Product title">Product title</option>
                  <option value="Product tag">Product tag</option>
                  <option value="Product price">Product price</option>
                </select>
                <select
                  value={conditionOperator}
                  onChange={(e) => setConditionOperator(e.target.value)}
                  className="w-full px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs"
                >
                  <option value="is equal to">is equal to</option>
                  <option value="contains">contains</option>
                  <option value="is greater than">is greater than</option>
                  <option value="is less than">is less than</option>
                </select>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    value={conditionValue}
                    onChange={(e) => setConditionValue(e.target.value)}
                    placeholder="e.g. Gadgets, Home Decor"
                    className="flex-1 px-2.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs focus:outline-hidden"
                  />
                  <button
                    type="button"
                    onClick={handleApplyConditionMatch}
                    className="px-3 py-1.5 rounded-lg bg-[#1a1a1a] text-white font-semibold text-xs hover:bg-[#303030] cursor-pointer"
                  >
                    Match
                  </button>
                </div>
              </div>
            )}

            {/* + Exclude Box */}
            <button
              type="button"
              onClick={() => handleOpenProductPicker('exclude')}
              className="w-full flex items-center justify-between px-3.5 py-2 rounded-xl border border-gray-200 hover:bg-gray-50 text-xs font-medium text-gray-600 transition-colors cursor-pointer text-left"
            >
              <span className="flex items-center gap-2">
                <Plus className="w-3.5 h-3.5 text-gray-500" />
                <span>Exclude</span>
              </span>
              {excludedProductIds.length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-rose-100 text-rose-700">
                  {excludedProductIds.length} excluded
                </span>
              )}
            </button>

            {/* Excluded Products Pills */}
            {excludedProductsList.length > 0 && (
              <div className="p-2.5 rounded-xl bg-rose-50/60 border border-rose-200 space-y-1.5">
                <span className="text-[10.5px] font-bold text-rose-800 block">
                  Excluded from this collection:
                </span>
                <div className="space-y-1 max-h-28 overflow-y-auto">
                  {excludedProductsList.map((ep) => (
                    <div
                      key={ep.id}
                      className="flex items-center justify-between gap-2 text-[11px] bg-white px-2 py-1 rounded border border-rose-200"
                    >
                      <span className="truncate text-gray-700 font-medium">{ep.name}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveExcludedProduct(ep.id)}
                        className="text-rose-500 hover:text-rose-700 shrink-0 cursor-pointer"
                        title="Remove exclusion"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Dashed "+" Add Metafield / Custom Block Button */}
          <button
            type="button"
            onClick={() => handleOpenProductPicker('include')}
            className="w-full py-5 rounded-2xl border-2 border-dashed border-gray-300/90 hover:border-gray-400 bg-white/50 hover:bg-white flex items-center justify-center text-gray-500 hover:text-gray-800 transition-all cursor-pointer"
            title="Add products or custom block"
          >
            <Plus className="w-5 h-5" />
          </button>

          {/* Storefront Visibility & Archive Status Card */}
          <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs font-bold text-[#1a1a1a]">
                <Eye className="w-3.5 h-3.5 text-gray-600" />
                <span>Storefront visibility</span>
              </div>
              <label className="relative inline-flex items-center cursor-pointer">
                <input
                  type="checkbox"
                  checked={collectionStatus !== 'archived' && published && channels.onlineStore}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    if (checked) {
                      setCollectionStatus('active');
                    }
                    setPublished(checked);
                    setChannels((prev) => ({ ...prev, onlineStore: checked }));
                  }}
                  className="sr-only peer"
                />
                <div className="w-9 h-5 bg-gray-300 peer-focus:outline-none rounded-full peer peer-checked:after:translate-x-full peer-checked:after:border-white after:content-[''] after:absolute after:top-[2px] after:left-[2px] after:bg-white after:border-gray-300 after:border after:rounded-full after:h-4 after:w-4 after:transition-all peer-checked:bg-emerald-600"></div>
              </label>
            </div>
            <p className="text-[11px] text-gray-500">
              {collectionStatus === 'archived'
                ? 'Archived — hidden from Product Editor dropdowns and storefront while preserving product links.'
                : published && channels.onlineStore
                ? 'Published — visible in Product Editor dropdown, storefront category grid, and collection pages.'
                : 'Hidden — unpublished from storefront & new product dropdowns while keeping product links.'}
            </p>
            <div className="pt-2 border-t border-gray-100 flex items-center justify-between">
              <span className="text-[11px] font-semibold text-gray-600">Status</span>
              <select
                value={collectionStatus}
                onChange={(e) => {
                  const next = e.target.value === 'archived' ? 'archived' : 'active';
                  setCollectionStatus(next);
                  if (next === 'archived') {
                    setPublished(false);
                    setChannels((prev) => ({ ...prev, onlineStore: false }));
                  } else {
                    setPublished(true);
                    setChannels((prev) => ({ ...prev, onlineStore: true }));
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-gray-100 border border-gray-200 text-xs font-semibold text-gray-800 cursor-pointer"
              >
                <option value="active">Active</option>
                <option value="archived">Archived</option>
              </select>
            </div>
          </div>

          {/* Theme Template Card */}
          <div className="bg-white rounded-2xl border border-gray-200/90 shadow-2xs p-4 flex items-center justify-between">
            <span className="text-xs font-bold text-[#1a1a1a]">Theme template</span>
            <select
              value={themeTemplate}
              onChange={(e) => setThemeTemplate(e.target.value)}
              className="px-2.5 py-1 rounded-lg bg-gray-100 hover:bg-gray-200/70 border border-gray-200 text-xs font-medium text-gray-700 focus:outline-hidden cursor-pointer"
            >
              <option value="Default collection">Default collection</option>
              <option value="Featured grid">Featured grid</option>
              <option value="Flash sale showcase">Flash sale showcase</option>
            </select>
          </div>
        </div>
      </div>

      {/* Product Picker Modal (Include or Exclude Products) */}
      {pickerMode && (
        <div className="fixed inset-0 z-50 bg-black/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-gray-200 shadow-2xl w-full max-w-xl overflow-hidden flex flex-col max-h-[82vh]">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-gray-900 flex items-center gap-2">
                  {pickerMode === 'exclude' && <Ban className="w-4 h-4 text-rose-600" />}
                  <span>
                    {pickerMode === 'include'
                      ? 'Add products to collection'
                      : 'Exclude products from collection'}
                  </span>
                </h3>
                <p className="text-xs text-gray-500 mt-0.5">
                  {pickerMode === 'include'
                    ? 'Select products to include in this collection'
                    : 'Selected products will never appear in this collection'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPickerMode(null)}
                className="p-1.5 rounded-lg text-gray-400 hover:text-gray-700 hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Search Input */}
            <div className="p-4 border-b border-gray-100 bg-gray-50/50">
              <div className="relative">
                <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={pickerSearch}
                  onChange={(e) => setPickerSearch(e.target.value)}
                  placeholder="Search products by title, category, or SKU..."
                  className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-gray-300 rounded-xl focus:outline-hidden focus:border-gray-900"
                  autoFocus
                />
              </div>
            </div>

            {/* Products List */}
            <div className="flex-1 overflow-y-auto divide-y divide-gray-100 p-2">
              {filteredPickerProducts.map((prod) => {
                const isSelected = tempPickerSelectedIds.includes(prod.id);
                return (
                  <label
                    key={prod.id}
                    className={`flex items-center justify-between gap-3 p-2.5 rounded-xl cursor-pointer transition-colors ${
                      isSelected ? 'bg-gray-100/80' : 'hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={isSelected}
                        onChange={() => handleToggleTempProduct(prod.id)}
                        className="w-4 h-4 rounded border-gray-300 text-gray-900 focus:ring-gray-900"
                      />
                      <img
                        src={normalizeStoreImageUrl(prod.image) || PRODUCT_PLACEHOLDER_SVG}
                        alt={prod.name}
                        referrerPolicy="no-referrer"
                        onError={(e) => handleImgErrorWithFallbacks(e, prod.images || [prod.image], PRODUCT_PLACEHOLDER_SVG)}
                        className="w-10 h-10 rounded-lg object-cover border border-gray-200 shrink-0"
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-gray-900 truncate">
                          {prod.name}
                        </p>
                        <p className="text-[11px] text-gray-500">
                          {prod.category} • ৳{prod.price.toLocaleString()}
                        </p>
                      </div>
                    </div>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#b4fed2] text-[#0c5132] shrink-0">
                      {prod.stockCount ?? 25} in stock
                    </span>
                  </label>
                );
              })}
            </div>

            {/* Modal Footer */}
            <div className="px-5 py-3.5 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
              <span className="text-xs font-semibold text-gray-600">
                {tempPickerSelectedIds.length} product(s) selected
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPickerMode(null)}
                  className="px-3.5 py-1.5 rounded-lg border border-gray-300 bg-white text-xs font-semibold text-gray-700 hover:bg-gray-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmPicker}
                  className="px-4 py-1.5 rounded-lg bg-[#1a1a1a] hover:bg-[#303030] text-white text-xs font-semibold cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
