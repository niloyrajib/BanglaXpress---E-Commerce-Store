import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react';
import {
  ArrowLeft,
  Save,
  Check,
  AlertCircle,
  UploadCloud,
  Plus,
  Trash2,
  Image as ImageIcon,
  Tag,
  Sliders,
  DollarSign,
  Package,
  Truck,
  Globe,
  HelpCircle,
  ChevronDown,
  ChevronUp,
  Sparkles,
  Search,
  Copy,
  ExternalLink,
  Layers,
  ShieldCheck,
  BarChart2,
  Box,
  Eye,
  FileText,
  FolderPlus,
  Folder,
  FolderOpen,
  X,
  Upload,
  Award,
  Zap,
  RefreshCw,
  Info,
  GripVertical,
  Database,
  Palette,
  ChevronsUpDown,
  Loader2,
  Pencil
} from 'lucide-react';
import { Product, ProductMediaItem, Category, ThemeConfig, DropshipPlatform, ProductOption, ProductVariant, BulkPricingTier } from '../../types';
import type { CmsMediaAsset, CmsMediaFolder, CmsMediaFolderRecord } from '../../types/cms';
import { CollectionItem } from '../../data/mockData';
import { DEFAULT_THEME_CONFIG } from '../../data/defaultThemeConfig';
import {
  PRODUCT_PLACEHOLDER_SVG,
  handleImgErrorWithFallbacks,
  normalizeStoreImageUrl
} from '../../utils/imageFallback';
import {
  fetchCJProductData,
  CJ_WINNING_CATALOG_DATABASE,
  getStoredCJConfig
} from '../../utils/cjDropshippingApi';
import {
  parseDropshipUrl,
  DROPSHIP_PLATFORMS,
  getStoredPricingRule
} from '../../utils/dropshipImporter';
import { getColorHex, detectColorName, getDisplayNameForColor, getColorSummaryStatement } from '../../utils/colorUtils';
import { generateProductUrl, getCategorySlug, getProductSlug, getStoreBaseUrl, slugify } from '../../utils/productUrl';
import { stripHtmlToText } from '../../utils/richText';
import { normalizeBulkTiers } from '../../utils/bulkPricing';
import { RichTextDescriptionEditor } from './RichTextDescriptionEditor';
import { MediaLibraryPickerModal } from './MediaLibraryPickerModal';
import { BX_CMS_UPDATED_EVENT, cmsApiFetch, notifyCmsStorefrontUpdated } from './Cms/CmsShared';
import {
  SortableMediaGallery,
  createMediaItemId,
  normalizeMediaItems,
  recalculateMediaPositions
} from './SortableMediaGallery';
import {
  SHOPIFY_TAXONOMY_CATEGORIES,
  detectCategoryFromTitle,
  getTaxonomyByNameOrId,
  CategoryTaxonomy,
  MetafieldDefinition
} from '../../utils/categoryTaxonomy';

const PRODUCT_MEDIA_FOLDERS: CmsMediaFolder[] = [
  'Product Images',
  'Category Images',
  'Hero Banners',
  'Promotional Images',
  'Blog Images',
  'Policy Documents',
  'General Website Media'
];

const ALLOWED_PRODUCT_IMAGE_MIMES: Record<string, string> = {
  'image/jpeg': 'image/jpeg',
  'image/jpg': 'image/jpeg',
  'image/png': 'image/png',
  'image/webp': 'image/webp',
  'image/avif': 'image/avif',
  'image/gif': 'image/gif',
  'image/svg+xml': 'image/svg+xml'
};

const MAX_PRODUCT_IMAGE_BYTES = 20 * 1024 * 1024;

function resolveProductImageMimeType(file: File): string | null {
  const rawMime = (file.type || '').toLowerCase().trim();
  if (ALLOWED_PRODUCT_IMAGE_MIMES[rawMime]) {
    return ALLOWED_PRODUCT_IMAGE_MIMES[rawMime];
  }
  const lowerName = (file.name || '').toLowerCase();
  if (lowerName.endsWith('.jpg') || lowerName.endsWith('.jpeg')) return 'image/jpeg';
  if (lowerName.endsWith('.png')) return 'image/png';
  if (lowerName.endsWith('.webp')) return 'image/webp';
  if (lowerName.endsWith('.avif')) return 'image/avif';
  if (lowerName.endsWith('.gif')) return 'image/gif';
  if (lowerName.endsWith('.svg')) return 'image/svg+xml';
  return null;
}

async function readImageFileWithMetadata(file: File): Promise<{
  name: string;
  mimeType: string;
  sizeBytes: number;
  sizeFormatted: string;
  dimensions: string;
  base64Data: string;
}> {
  const mimeType = resolveProductImageMimeType(file);
  if (!mimeType) {
    throw new Error(`"${file.name}" সাপোর্টেড ইমেজ ফরম্যাট নয় (JPG, JPEG, PNG, WebP, AVIF, GIF, SVG সমর্থিত)।`);
  }
  if (file.size <= 0) {
    throw new Error(`"${file.name}" ফাইলটি খালি।`);
  }
  if (file.size > MAX_PRODUCT_IMAGE_BYTES) {
    throw new Error(`"${file.name}" ফাইলটি ২০ MB সীমার চেয়ে বড়।`);
  }

  const base64Data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string' && reader.result.length > 0) {
        resolve(reader.result);
      } else {
        reject(new Error(`"${file.name}" পড়া যায়নি।`));
      }
    };
    reader.onerror = () => reject(new Error(`"${file.name}" লোড করতে সমস্যা হয়েছে।`));
    reader.readAsDataURL(file);
  });

  const dimensions = await new Promise<string>((resolve) => {
    const img = new Image();
    img.onload = () => {
      if (img.naturalWidth > 0 && img.naturalHeight > 0) {
        resolve(`${img.naturalWidth} × ${img.naturalHeight}`);
      } else {
        resolve('Image');
      }
    };
    img.onerror = () => resolve('Image');
    img.src = base64Data;
  });

  const sizeFormatted =
    file.size >= 1024 * 1024
      ? `${(file.size / (1024 * 1024)).toFixed(2)} MB`
      : `${Math.max(1, Math.round(file.size / 1024))} KB`;

  return {
    name: file.name,
    mimeType,
    sizeBytes: file.size,
    sizeFormatted,
    dimensions,
    base64Data
  };
}

interface ShopifyProductEditorProps {
  initialProduct?: Product | null;
  onSave: (product: Product) => void;
  onUpdateProduct?: (product: Product) => void;
  onCancel: () => void;
  allProducts?: Product[];
  themeConfig?: ThemeConfig;
  onSaveTheme?: (updatedTheme: ThemeConfig) => void;
  showToast?: (message: string) => void;
}

export const ShopifyProductEditor: React.FC<ShopifyProductEditorProps> = ({
  initialProduct,
  onSave,
  onUpdateProduct,
  onCancel,
  allProducts = [],
  themeConfig,
  onSaveTheme,
  showToast = (_msg: string) => {}
}) => {
  const isEditing = Boolean(initialProduct);

  // 1. MAIN TITLE & STATUS
  const [name, setName] = useState(
    initialProduct?.name || ''
  );
  const [status, setStatus] = useState<'active' | 'draft' | 'archived'>(
    initialProduct?.status || 'active'
  );

  // 2. DESCRIPTION (WITH RICH TEXT TOOLBAR)
  const defaultDescription =
    initialProduct?.description ||
    `Create a comfortable and organized workspace with this Multi-Function Laptop & Tablet Stand. Designed for modern users, this adjustable stand supports laptops, tablets, and smartphones while providing flexible viewing angles for better comfort during work, study, meetings, and entertainment.

The foldable and lightweight design allows you to carry it easily, while its durable aluminum construction ensures stable support for everyday use.

Key Features:
🔄 Multi-Device Compatibility
Compatible with laptops, tablets, and smartphones, making it a versatile stand for different devices.

📐 Adjustable Viewing Angle
Adjust the stand according to your preferred height and angle for a more comfortable viewing experience.

🎒 Foldable & Portable Design
Easy to fold, store, and carry — ideal for office, home, classroom, and travel use.`;

  const [description, setDescription] = useState(defaultDescription);

  // 3. MEDIA (IMAGES WITH STABLE IDS & POSITION ORDER — STRICTLY PRODUCT'S OWN SAVED MEDIA)
  const initialSavedImages = (initialProduct?.images || []).filter(
    (u) => typeof u === 'string' && u.trim() !== '' && !u.trim().startsWith('data:image/svg+xml')
  );
  const [mediaItems, setMediaItems] = useState<ProductMediaItem[]>(() =>
    normalizeMediaItems(initialSavedImages, initialProduct?.mediaItems)
  );
  const images = useMemo(() => mediaItems.map((item) => item.url), [mediaItems]);
  const [imageUrlInput, setImageUrlInput] = useState('');
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [isUploadingMedia, setIsUploadingMedia] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number } | null>(null);
  const [isMediaLibraryOpen, setIsMediaLibraryOpen] = useState(false);
  const [selectedMediaFolder, setSelectedMediaFolder] = useState<CmsMediaFolder>('Product Images');
  const [availableMediaFolders, setAvailableMediaFolders] = useState<CmsMediaFolder[]>(PRODUCT_MEDIA_FOLDERS);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const loadFolders = async () => {
      try {
        const res = await cmsApiFetch<{ ok: boolean; folders?: CmsMediaFolderRecord[] }>(
          '/api/admin/cms/media/folders',
          'super_admin'
        );
        if (active && res.ok && Array.isArray(res.folders) && res.folders.length > 0) {
          setAvailableMediaFolders(res.folders.map((f) => f.name));
        }
      } catch {
        // Keep system folder defaults on transient error
      }
    };
    loadFolders();
    const onUpdated = () => loadFolders();
    window.addEventListener(BX_CMS_UPDATED_EVENT, onUpdated);
    return () => {
      active = false;
      window.removeEventListener(BX_CMS_UPDATED_EVENT, onUpdated);
    };
  }, []);

  // 4. BACKEND COLLECTIONS (AUTHORITATIVE STOREFRONT CATEGORIES) & METADATA TAXONOMY
  const normalizeColKey = (val: string) => val.trim().replace(/\s+/g, ' ').toLowerCase();

  const [backendCollections, setBackendCollections] = useState<CollectionItem[]>(() => {
    try {
      const cached = localStorage.getItem('bx_collections');
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {
      // ignore invalid cache
    }
    return [];
  });
  const [collectionsLoading, setCollectionsLoading] = useState<boolean>(true);
  const [collectionsError, setCollectionsError] = useState<string | null>(null);
  const [categoryDropdownOpen, setCategoryDropdownOpen] = useState(false);
  const [categorySearchQuery, setCategorySearchQuery] = useState('');
  const [categoryValidationError, setCategoryValidationError] = useState<string | null>(null);
  const [isCreatingCollection, setIsCreatingCollection] = useState(false);
  const [newCollectionError, setNewCollectionError] = useState<string | null>(null);

  const fetchBackendCollections = useCallback(async () => {
    setCollectionsLoading(true);
    setCollectionsError(null);
    try {
      const res = await fetch('/api/collections', { cache: 'no-store' });
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const data = await res.json();
      if (Array.isArray(data?.collections)) {
        setBackendCollections(data.collections);
        try {
          localStorage.setItem('bx_collections', JSON.stringify(data.collections));
        } catch {
          // ignore storage quota errors
        }
      } else {
        throw new Error('Invalid collections response');
      }
    } catch {
      setCollectionsError('Failed to load collections from backend database.');
    } finally {
      setCollectionsLoading(false);
    }
  }, []);

  useEffect(() => {
    void fetchBackendCollections();
    const handleCollectionsUpdated = (ev: Event) => {
      const customEv = ev as CustomEvent<{ collections?: CollectionItem[] }>;
      if (Array.isArray(customEv?.detail?.collections)) {
        setBackendCollections(customEv.detail.collections);
        setCollectionsLoading(false);
        setCollectionsError(null);
      } else {
        void fetchBackendCollections();
      }
    };
    window.addEventListener('bx_collections_updated', handleCollectionsUpdated);
    return () => {
      window.removeEventListener('bx_collections_updated', handleCollectionsUpdated);
    };
  }, [fetchBackendCollections]);

  const isCollectionActive = useCallback((col: CollectionItem) => {
    return col.published !== false && col.status !== 'archived';
  }, []);

  const activeCollections = useMemo(() => {
    const seenIds = new Set<string>();
    const seenTitles = new Set<string>();
    return [...backendCollections]
      .filter((col) => col && col.title && isCollectionActive(col))
      .sort((a, b) => a.title.localeCompare(b.title, 'en', { sensitivity: 'base', numeric: true }))
      .filter((col) => {
        const key = normalizeColKey(col.title);
        if (seenIds.has(col.id) || seenTitles.has(key)) return false;
        seenIds.add(col.id);
        seenTitles.add(key);
        return true;
      });
  }, [backendCollections, isCollectionActive]);

  const [collectionId, setCollectionId] = useState<string>(() => {
    if (initialProduct?.collectionId) return initialProduct.collectionId;
    if (initialProduct?.category) {
      try {
        const cached = localStorage.getItem('bx_collections');
        if (cached) {
          const parsed = JSON.parse(cached) as CollectionItem[];
          const matched = parsed.find(
            (c) => normalizeColKey(c.title) === normalizeColKey(initialProduct.category)
          );
          if (matched) return matched.id;
        }
      } catch {
        // ignore
      }
    }
    return '';
  });

  const [category, setCategory] = useState<string>(() => initialProduct?.category || '');

  // Technical Shopify taxonomy classification preserved strictly for Category Metafields & tax schema
  const [taxonomyCategory, setTaxonomyCategory] = useState<string>(() => {
    if (initialProduct?.taxonomyCategory) return initialProduct.taxonomyCategory;
    if (initialProduct?.category) {
      const matched = getTaxonomyByNameOrId(initialProduct.category);
      if (matched) return matched.name;
    }
    if (initialProduct?.name) {
      const detected = detectCategoryFromTitle(initialProduct.name);
      if (detected) return detected.name;
    }
    return '';
  });

  const [detectedTaxonomy, setDetectedTaxonomy] = useState<CategoryTaxonomy | null>(() => {
    if (initialProduct?.taxonomyCategory) {
      return getTaxonomyByNameOrId(initialProduct.taxonomyCategory) || null;
    }
    if (initialProduct?.category) {
      return getTaxonomyByNameOrId(initialProduct.category) || null;
    }
    if (initialProduct?.name) {
      return detectCategoryFromTitle(initialProduct.name) || null;
    }
    return null;
  });

  const [isAutoDetectedCategory, setIsAutoDetectedCategory] = useState(false);
  const [hasManuallySelectedCategory, setHasManuallySelectedCategory] = useState(
    Boolean(initialProduct?.collectionId || initialProduct?.category)
  );

  // Dynamic Category Metafields State (Shopify standard)
  const [activeMetafields, setActiveMetafields] = useState<Record<string, any>>(() => {
    return initialProduct?.categoryMetafields ? { ...initialProduct.categoryMetafields } : {};
  });

  const [activeMetafieldKeys, setActiveMetafieldKeys] = useState<string[]>(() => {
    if (initialProduct?.categoryMetafields) {
      return Object.keys(initialProduct.categoryMetafields).filter(
        (k) =>
          k !== 'color' &&
          k !== 'features' &&
          k !== 'material' &&
          k !== 'anglesSupported' &&
          k !== 'compatibleDevice' &&
          k !== 'powerSource' &&
          k !== 'connectorGender' &&
          k !== 'wirelessChargingStandard' &&
          k !== 'vesaMountingPattern' &&
          k !== 'neckline' &&
          k !== 'sleeveStyle' &&
          k !== 'decorationTechnique' &&
          initialProduct.categoryMetafields![k] !== undefined
      );
    }
    return [];
  });

  // Custom Metafield Labels (persists custom user-entered labels like 'Battery Capacity' or 'Care Instructions')
  const [customMetafieldLabels, setCustomMetafieldLabels] = useState<Record<string, string>>(() => {
    const labels: Record<string, string> = {};
    if (initialProduct?.categoryMetafields) {
      Object.keys(initialProduct.categoryMetafields).forEach((k) => {
        labels[k] = k.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase());
      });
    }
    return labels;
  });

  // State for "+ Add custom category metafield"
  const [isAddingCustomMetafield, setIsAddingCustomMetafield] = useState(false);
  const [customFieldName, setCustomFieldName] = useState('');
  const [customFieldValue, setCustomFieldValue] = useState('');

  const handleAddCustomMetafield = () => {
    const nameTrimmed = customFieldName.trim();
    if (!nameTrimmed) return;

    // Create safe key
    const rawKey = nameTrimmed
      .toLowerCase()
      .replace(/[^a-zA-Z0-9]+(.)/g, (_, chr) => chr.toUpperCase())
      .replace(/[^a-zA-Z0-9]/g, '');
    const key = rawKey || `custom_${Date.now()}`;

    setCustomMetafieldLabels((prev) => ({
      ...prev,
      [key]: nameTrimmed
    }));

    if (!activeMetafieldKeys.includes(key)) {
      setActiveMetafieldKeys((prev) => [...prev, key]);
    }

    setActiveMetafields((prev) => ({
      ...prev,
      [key]: customFieldValue.trim()
    }));

    setCustomFieldName('');
    setCustomFieldValue('');
    setIsAddingCustomMetafield(false);
    notifyChange();
  };

  // Current active taxonomy based on technical classification or selected category (for metafields only)
  const currentTaxonomy = useMemo(() => {
    if (taxonomyCategory) {
      const matched = getTaxonomyByNameOrId(taxonomyCategory);
      if (matched) return matched;
    }
    if (category) {
      const matched = getTaxonomyByNameOrId(category);
      if (matched) return matched;
    }
    return detectedTaxonomy || null;
  }, [taxonomyCategory, category, detectedTaxonomy]);

  const availableMetafieldDefs = useMemo(() => {
    return (
      currentTaxonomy?.metafields ||
      (SHOPIFY_TAXONOMY_CATEGORIES.find((t) => !t.name.includes('Herbs & Spices')) ||
        SHOPIFY_TAXONOMY_CATEGORIES[0]).metafields
    );
  }, [currentTaxonomy]);

  const handleAddMetafield = (key: string) => {
    if (!activeMetafieldKeys.includes(key)) {
      setActiveMetafieldKeys((prev) => [...prev, key]);
      const def = availableMetafieldDefs.find((d) => d.key === key);
      if (def?.type === 'tags') {
        setActiveMetafields((prev) => ({
          ...prev,
          [key]: prev[key] || []
        }));
      } else {
        setActiveMetafields((prev) => ({
          ...prev,
          [key]: prev[key] || ''
        }));
      }
      notifyChange();
    }
  };

  const handleRemoveMetafield = (key: string) => {
    setActiveMetafieldKeys((prev) => prev.filter((k) => k !== key));
    setActiveMetafields((prev) => {
      const copy = { ...prev };
      delete copy[key];
      return copy;
    });
    notifyChange();
  };

  const handleUpdateMetafieldValue = (key: string, value: any) => {
    setActiveMetafields((prev) => ({
      ...prev,
      [key]: value
    }));
    notifyChange();
  };

  const handleSelectPrimaryCollection = (col: CollectionItem) => {
    setCollectionId(col.id);
    setCategory(col.title);
    setCategoryValidationError(null);
    setCategoryDropdownOpen(false);
    setCategorySearchQuery('');
    setHasManuallySelectedCategory(true);
    setIsAutoDetectedCategory(false);

    // Ensure primary collection is reflected in multi-collection memberships
    setCollectionIds((prev) => (prev.includes(col.id) ? prev : [...prev, col.id]));
    setCollections((prev) =>
      prev.some((c) => normalizeColKey(c) === normalizeColKey(col.title))
        ? prev
        : [...prev, col.title]
    );

    const matched = getTaxonomyByNameOrId(col.title);
    if (matched) {
      setTaxonomyCategory(matched.name);
      setDetectedTaxonomy(matched);
    }
    notifyChange();
  };

  const handleReRunAutoDetection = () => {
    if (!name.trim()) {
      showToast('অনুগ্রহ করে পণ্যের নাম (Title) লিখুন');
      return;
    }
    const matchedTaxon = detectCategoryFromTitle(name);
    if (matchedTaxon) {
      setTaxonomyCategory(matchedTaxon.name);
      setDetectedTaxonomy(matchedTaxon);
      // Match against active backend collections only (never write Shopify taxonomy string into storefront Category)
      const matchedCol = activeCollections.find(
        (c) =>
          normalizeColKey(c.title) === normalizeColKey(matchedTaxon.storeCategoryMatch || '') ||
          normalizeColKey(c.title).includes(normalizeColKey(matchedTaxon.shortName || ''))
      );
      if (matchedCol) {
        setCollectionId(matchedCol.id);
        setCategory(matchedCol.title);
        setCollectionIds((prev) => (prev.includes(matchedCol.id) ? prev : [...prev, matchedCol.id]));
        setCollections((prev) =>
          prev.some((c) => normalizeColKey(c) === normalizeColKey(matchedCol.title))
            ? prev
            : [...prev, matchedCol.title]
        );
        setIsAutoDetectedCategory(true);
        setCategoryValidationError(null);
        showToast(`Matched backend collection: ${matchedCol.title}`);
      } else {
        showToast(`Metafield schema updated (${matchedTaxon.shortName}). Please choose an active collection.`);
      }
    } else {
      showToast('Could not automatically match a collection from this title');
    }
  };

  // Helper to sync newly created backend collection into theme storeCategories if provided
  const syncNewCollectionToThemeConfig = (newCol: CollectionItem) => {
    try {
      const savedTheme = localStorage.getItem('bx_theme_config');
      const baseTheme = savedTheme ? JSON.parse(savedTheme) : (themeConfig || DEFAULT_THEME_CONFIG);
      const existingItems: Category[] = baseTheme?.categoriesSection?.items || [];
      const newCat: Category = {
        id: newCol.id.startsWith('cat-') ? newCol.id : `cat-${newCol.id}`,
        collectionId: newCol.id,
        name: newCol.title,
        banglaName: newCol.description || newCol.title,
        slug: newCol.slug,
        iconName: 'Tag',
        image: newCol.image,
        itemCount: newCol.productsCount || 0,
        published: newCol.published !== false,
        status: newCol.status || 'active',
        subcategories: []
      };
      const updatedCategories = [
        newCat,
        ...existingItems.filter((c: Category) => normalizeColKey(c.name) !== normalizeColKey(newCol.title))
      ];
      const updatedTheme: ThemeConfig = {
        ...baseTheme,
        categoriesSection: {
          ...(baseTheme?.categoriesSection || DEFAULT_THEME_CONFIG.categoriesSection),
          items: updatedCategories
        }
      };
      localStorage.setItem('bx_theme_config', JSON.stringify(updatedTheme));
      if (onSaveTheme) {
        onSaveTheme(updatedTheme);
      }
    } catch {
      // ignore theme cache update failure
    }
  };

  // 5. PRODUCT ORGANIZATION (RIGHT SIDEBAR)
  const [productType, setProductType] = useState(
    initialProduct?.productType || 'Laptop & Tablet Stand'
  );
  const [brand, setBrand] = useState(
    initialProduct?.brand || initialProduct?.vendor || 'Merrono'
  );
  const [vendor, setVendor] = useState(initialProduct?.vendor || 'Merrono');

  // Custom Brands & Dropdown State
  const [customBrands, setCustomBrands] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('banglaxpress_custom_brands');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isNewBrandModalOpen, setIsNewBrandModalOpen] = useState(false);
  const [newBrandName, setNewBrandName] = useState('');
  const [isBrandDropdownOpen, setIsBrandDropdownOpen] = useState(false);
  const [brandSearchQuery, setBrandSearchQuery] = useState('');

  // Custom Types & Dropdown State
  const [customTypes, setCustomTypes] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('banglaxpress_custom_types');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isNewTypeModalOpen, setIsNewTypeModalOpen] = useState(false);
  const [newTypeName, setNewTypeName] = useState('');
  const [isTypeDropdownOpen, setIsTypeDropdownOpen] = useState(false);
  const [typeSearchQuery, setTypeSearchQuery] = useState('');

  // Custom Vendors & Dropdown State
  const [customVendors, setCustomVendors] = useState<string[]>(() => {
    try {
      const saved = localStorage.getItem('banglaxpress_custom_vendors');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });
  const [isNewVendorModalOpen, setIsNewVendorModalOpen] = useState(false);
  const [newVendorName, setNewVendorName] = useState('');
  const [isVendorDropdownOpen, setIsVendorDropdownOpen] = useState(false);
  const [vendorSearchQuery, setVendorSearchQuery] = useState('');

  // Quick Tags & Bulk Modal State
  const [isQuickTagsModalOpen, setIsQuickTagsModalOpen] = useState(false);
  const [bulkTagInput, setBulkTagInput] = useState('');

  // Available Types List (Aggregated from mock, all products & custom)
  const availableTypesList = useMemo(() => {
    const set = new Set<string>();
    const standards = [
      'Laptop & Tablet Stand',
      'Audio & Headphone',
      'Smartwatch & Band',
      'Fast Charger & Adapter',
      'Power Bank',
      'Computer & IT Accessories',
      'Mobile Accessories',
      'Smart Home & Gadgets',
      'Gaming Gear',
      'Cables & Hubs',
      'Camera & Gimbal',
      'Car Accessories'
    ];
    standards.forEach((s) => set.add(s));
    customTypes.forEach((c) => set.add(c));
    allProducts.forEach((p) => {
      if (p.productType?.trim()) set.add(p.productType.trim());
      if (p.subcategory?.trim()) set.add(p.subcategory.trim());
    });
    return Array.from(set);
  }, [customTypes, allProducts]);

  // Available Brands List (Aggregated from mock, all products & custom brands)
  const availableBrandsList = useMemo(() => {
    const set = new Set<string>();
    const standards = [
      'Merrono',
      'Apple',
      'Samsung',
      'Xiaomi',
      'Anker',
      'Baseus',
      'Remax',
      'Hoco',
      'Lenovo',
      'OnePlus',
      'Sony',
      'Ugreen',
      'Realme',
      'Joyroom',
      'Boat',
      'A4Tech',
      'Logitech',
      'Haylou',
      'QCY',
      'Oraimo',
      'No Brand / Non-Brand'
    ];
    standards.forEach((s) => set.add(s));
    customBrands.forEach((c) => set.add(c));
    allProducts.forEach((p) => {
      if (p.brand?.trim()) set.add(p.brand.trim());
      if (p.vendor?.trim()) set.add(p.vendor.trim());
    });
    return Array.from(set);
  }, [customBrands, allProducts]);

  // Available Vendors List (Aggregated from mock, all products & custom)
  const availableVendorsList = useMemo(() => {
    const set = new Set<string>();
    const standards = [
      'Merrono',
      'Apple',
      'Samsung',
      'Xiaomi',
      'Anker',
      'Baseus',
      'Remax',
      'Hoco',
      'Lenovo',
      'OnePlus',
      'Sony',
      'Ugreen',
      'Realme',
      'Joyroom'
    ];
    standards.forEach((s) => set.add(s));
    customVendors.forEach((c) => set.add(c));
    allProducts.forEach((p) => {
      if (p.vendor?.trim()) set.add(p.vendor.trim());
      if (p.brand?.trim()) set.add(p.brand.trim());
    });
    return Array.from(set);
  }, [customVendors, allProducts]);

  // Recommended & Popular Tags
  const recommendedTagsList = useMemo(() => {
    const set = new Set<string>();
    const presets = [
      'Best Seller',
      'Trending',
      'Hot Deal',
      'New Arrival',
      'Free Delivery',
      'Premium Quality',
      'Wireless',
      'Fast Charging',
      'Portable',
      'Waterproof',
      'Gaming',
      'Official Warranty',
      'Discount Offer',
      'Top Rated'
    ];
    presets.forEach((p) => set.add(p));
    allProducts.forEach((p) => {
      p.tags?.forEach((t) => {
        if (t?.trim()) set.add(t.trim());
      });
    });
    return Array.from(set);
  }, [allProducts]);
  const [collectionIds, setCollectionIds] = useState<string[]>(() => {
    if (Array.isArray(initialProduct?.collectionIds) && initialProduct.collectionIds.length > 0) {
      return Array.from(new Set(initialProduct.collectionIds));
    }
    if (initialProduct?.collectionId) {
      return [initialProduct.collectionId];
    }
    return [];
  });
  const [collections, setCollections] = useState<string[]>(() =>
    Array.isArray(initialProduct?.collections) ? Array.from(new Set(initialProduct.collections)) : []
  );
  const [collectionInput, setCollectionInput] = useState('');
  const [isCollectionDropdownOpen, setIsCollectionDropdownOpen] = useState(false);
  const [isNewCategoryModalOpen, setIsNewCategoryModalOpen] = useState(false);
  const [newCategoryName, setNewCategoryName] = useState('');
  const [newCategoryBanglaName, setNewCategoryBanglaName] = useState('');
  const [newCategoryImage, setNewCategoryImage] = useState(
    'https://images.unsplash.com/photo-1550009158-9ebf69173e03?w=600&auto=format&fit=crop&q=80'
  );
  const categoryFileInputRef = useRef<HTMLInputElement>(null);

  // Reconcile product collection IDs & titles whenever authoritative backendCollections load or change (e.g. rename/archive/delete)
  useEffect(() => {
    if (collectionsLoading && backendCollections.length === 0) return;

    const byId = new Map<string, CollectionItem>(backendCollections.map((c) => [c.id, c]));
    const byTitle = new Map<string, CollectionItem>(
      backendCollections.map((c) => [normalizeColKey(c.title), c])
    );

    // 1. Sync Primary Collection title on rename or link legacy category title if active match exists
    if (collectionId) {
      const matched = byId.get(collectionId);
      if (matched && matched.title !== category) {
        setCategory(matched.title);
      }
    } else if (isEditing && category && !initialProduct?.needsCollectionReview) {
      const matched = byTitle.get(normalizeColKey(category));
      if (matched) {
        setCollectionId(matched.id);
        setCategory(matched.title);
      }
    }

    // 2. Sync Multi-Collection IDs & display titles
    if (backendCollections.length > 0) {
      const nextIds = new Set<string>(collectionIds);
      collections.forEach((colName) => {
        const m = byTitle.get(normalizeColKey(colName));
        if (m) nextIds.add(m.id);
      });
      // Also include any collection whose manual productIds explicitly contains this product
      if (initialProduct?.id) {
        backendCollections.forEach((col) => {
          const isManualMember =
            Array.isArray(col.productIds) &&
            col.productIds.includes(initialProduct.id) &&
            !(col.excludedProductIds || []).includes(initialProduct.id) &&
            !(col.conditionField && col.conditionValue?.trim());
          if (isManualMember) {
            nextIds.add(col.id);
          }
        });
      }

      const resolvedIds = Array.from(nextIds);
      const resolvedTitles = Array.from(
        new Set(
          resolvedIds
            .map((cid) => byId.get(cid)?.title)
            .filter((t): t is string => Boolean(t))
        )
      );

      if (
        resolvedIds.length !== collectionIds.length ||
        resolvedIds.some((id, idx) => collectionIds[idx] !== id)
      ) {
        setCollectionIds(resolvedIds);
      }
      if (
        resolvedTitles.length > 0 &&
        (resolvedTitles.length !== collections.length ||
          resolvedTitles.some((t, idx) => collections[idx] !== t))
      ) {
        setCollections(resolvedTitles);
      }
    }
  }, [backendCollections, collectionsLoading]);

  // Primary Category validation / warning status (deleted, archived, or legacy unlinked category)
  const primaryCollectionStatus = useMemo(() => {
    if (collectionsLoading && backendCollections.length === 0) {
      return { state: 'loading' as const, collection: null as CollectionItem | null, warning: null as string | null };
    }
    if (collectionId) {
      const matched = backendCollections.find((c) => c.id === collectionId) || null;
      if (!matched) {
        return {
          state: 'missing' as const,
          collection: null,
          warning: `Previously assigned collection${category ? ` "${category}"` : ''} was deleted. Select an active collection to publish this product cleanly.`
        };
      }
      if (!isCollectionActive(matched)) {
        return {
          state: 'archived' as const,
          collection: matched,
          warning: `Collection "${matched.title}" is currently ${matched.status === 'archived' ? 'archived' : 'unpublished'} and hidden from the storefront. Reassign or republish it.`
        };
      }
      return { state: 'valid' as const, collection: matched, warning: null };
    }
    if (isEditing && (initialProduct?.needsCollectionReview || category)) {
      const matchedByTitle = category
        ? backendCollections.find((c) => normalizeColKey(c.title) === normalizeColKey(category)) || null
        : null;
      if (matchedByTitle && !isCollectionActive(matchedByTitle)) {
        return {
          state: 'archived' as const,
          collection: matchedByTitle,
          warning: `Collection "${matchedByTitle.title}" is archived/unpublished. Select an active collection.`
        };
      }
      if (!matchedByTitle) {
        return {
          state: 'unlinked' as const,
          collection: null,
          warning: category
            ? `Category "${category}" is not linked to an active backend collection (deleted or legacy). Please select an active collection below.`
            : 'This product has no active collection assigned. Please select a collection.'
        };
      }
    }
    return { state: 'empty' as const, collection: null, warning: null };
  }, [backendCollections, collectionsLoading, collectionId, category, isEditing, initialProduct?.needsCollectionReview, isCollectionActive]);

  // Filtered Primary Category suggestions (sorted A–Z, active backend collections only)
  const filteredPrimaryCollections = useMemo(() => {
    const q = categorySearchQuery.trim().toLowerCase();
    if (!q) return activeCollections;
    return activeCollections.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        (c.description && c.description.toLowerCase().includes(q)) ||
        c.slug.toLowerCase().includes(q)
    );
  }, [activeCollections, categorySearchQuery]);

  // Filtered active backend collections for sidebar multi-select (sorted A–Z)
  const filteredSuggestions = useMemo(() => {
    const query = collectionInput.trim().toLowerCase();
    if (!query) return activeCollections;
    return activeCollections.filter(
      (c) =>
        c.title.toLowerCase().includes(query) ||
        (c.description && c.description.toLowerCase().includes(query))
    );
  }, [activeCollections, collectionInput]);

  const [tags, setTags] = useState<string[]>(
    initialProduct?.tags?.length ? initialProduct.tags : ['Laptop & Tablet Stand']
  );
  const [tagInput, setTagInput] = useState('');
  const [themeTemplate, setThemeTemplate] = useState(
    initialProduct?.themeTemplate || 'Default product'
  );

  // 6. PRICING
  const [price, setPrice] = useState<number>(initialProduct?.price ?? 899);

  // Automated collections dynamically matching this product (read-only indicator)
  const autoMatchedCollections = useMemo(() => {
    const pid = initialProduct?.id || '';
    return activeCollections.filter((col) => {
      if (!col.conditionField || !col.conditionValue?.trim()) return false;
      if (pid && Array.isArray(col.excludedProductIds) && col.excludedProductIds.includes(pid)) {
        return false;
      }
      const field = col.conditionField;
      const op = col.conditionOperator || 'is equal to';
      const val = col.conditionValue.trim().toLowerCase();
      if (field === 'Product category') {
        const cat = (category || '').toLowerCase();
        return op === 'is equal to' ? cat === val : cat.includes(val);
      }
      if (field === 'Product title') {
        const titleLower = (name || '').toLowerCase();
        return op === 'is equal to' ? titleLower === val : titleLower.includes(val);
      }
      if (field === 'Product tag') {
        return tags.some((t) => t.toLowerCase().includes(val));
      }
      if (field === 'Product price') {
        const num = Number(val);
        if (Number.isNaN(num)) return false;
        if (op === 'is greater than') return Number(price) > num;
        if (op === 'is less than') return Number(price) < num;
        return Number(price) === num;
      }
      return false;
    });
  }, [activeCollections, initialProduct?.id, category, name, tags, price]);

  const [compareAtPrice, setCompareAtPrice] = useState<number>(
    initialProduct?.originalPrice ?? 1450
  );
  const [costPerItem, setCostPerItem] = useState<number>(
    initialProduct?.costPerItem ?? 560
  );
  const [chargeTax, setChargeTax] = useState<boolean>(
    initialProduct?.chargeTax ?? false
  );
  const [bulkPricingTiers, setBulkPricingTiers] = useState<BulkPricingTier[]>(() =>
    initialProduct?.bulkPricingTiers ? initialProduct.bulkPricingTiers.map((t) => ({ ...t })) : []
  );

  const handleAddBulkTier = () => {
    const existingMaxQty = bulkPricingTiers.reduce((m, t) => Math.max(m, Number(t.minQuantity) || 0), 1);
    const nextQty = existingMaxQty < 3 ? 3 : existingMaxQty < 5 ? 5 : existingMaxQty + 5;
    const existingMaxDisc = bulkPricingTiers.reduce((m, t) => Math.max(m, Number(t.discountPercent) || 0), 0);
    const nextDiscount = Math.min(50, existingMaxDisc === 0 ? 5 : existingMaxDisc + 5);
    setBulkPricingTiers((prev) => [
      ...prev,
      {
        id: `tier-${Date.now()}-${prev.length}`,
        minQuantity: nextQty,
        discountPercent: nextDiscount,
        label: ''
      }
    ]);
    notifyChange();
  };

  const handleUpdateBulkTier = (index: number, patch: Partial<BulkPricingTier>) => {
    setBulkPricingTiers((prev) =>
      prev.map((tier, i) => (i === index ? { ...tier, ...patch } : tier))
    );
    notifyChange();
  };

  const handleRemoveBulkTier = (index: number) => {
    setBulkPricingTiers((prev) => prev.filter((_, i) => i !== index));
    notifyChange();
  };

  const handleApplyBulkPreset = (preset: 'standard' | 'wholesale') => {
    if (preset === 'standard') {
      setBulkPricingTiers([
        { id: `tier-${Date.now()}-1`, minQuantity: 3, discountPercent: 5, label: 'Value Pack' },
        { id: `tier-${Date.now()}-2`, minQuantity: 5, discountPercent: 10, label: 'Bulk Saver' },
        { id: `tier-${Date.now()}-3`, minQuantity: 10, discountPercent: 15, label: 'Wholesale' }
      ]);
    } else {
      setBulkPricingTiers([
        { id: `tier-${Date.now()}-1`, minQuantity: 5, discountPercent: 10, label: 'Starter Bulk' },
        { id: `tier-${Date.now()}-2`, minQuantity: 10, discountPercent: 18, label: 'Reseller' },
        { id: `tier-${Date.now()}-3`, minQuantity: 20, discountPercent: 25, label: 'Distributor' }
      ]);
    }
    notifyChange();
  };

  // Profit & Margin calculations
  const profit = price - costPerItem;
  const margin = price > 0 ? ((profit / price) * 100).toFixed(1) : '0';

  // 7. INVENTORY
  const [inventoryTracked, setInventoryTracked] = useState<boolean>(
    initialProduct?.inventoryTracked ?? true
  );
  const [availableQty, setAvailableQty] = useState<number>(
    initialProduct?.stockCount ?? 5
  );
  const [committedQty, setCommittedQty] = useState<number>(0);
  const [unavailableQty, setUnavailableQty] = useState<number>(0);
  const [sku, setSku] = useState(initialProduct?.sku || 'BX-STAND-881');
  const [barcode, setBarcode] = useState(
    initialProduct?.barcode || '8811531075778'
  );
  const [continueSelling, setContinueSelling] = useState<boolean>(
    initialProduct?.continueSellingWhenOutOfStock ?? false
  );

  // 8. SHIPPING
  const [isPhysicalProduct, setIsPhysicalProduct] = useState<boolean>(
    initialProduct?.isPhysicalProduct ?? true
  );
  const [packageType, setPackageType] = useState(
    initialProduct?.packageType || 'Store default • Sample box - 22'
  );
  const [weight, setWeight] = useState<number>(initialProduct?.weight ?? 0.35);
  const [weightUnit, setWeightUnit] = useState<'kg' | 'g' | 'lb' | 'oz'>(
    initialProduct?.weightUnit || 'kg'
  );
  const [showCustoms, setShowCustoms] = useState(false);
  const [countryOfOrigin, setCountryOfOrigin] = useState(
    initialProduct?.countryOfOrigin || 'China'
  );
  const [hsCode, setHsCode] = useState(initialProduct?.hsCode || '8473.30.00');

  // 9. VARIANTS & OPTIONS (SHOPIFY POLARIS 1:1 REPLICA)
  const initialOptions: (ProductOption & { isEditing?: boolean })[] = useMemo(() => {
    // If initialProduct has options defined (even if empty []), strictly respect it!
    if (initialProduct?.options !== undefined) {
      return initialProduct.options.map((opt) => ({
        ...opt,
        isEditing: false
      }));
    }
    const derived: (ProductOption & { isEditing?: boolean })[] = [];
    if (initialProduct?.sizes && initialProduct.sizes.length > 0) {
      derived.push({
        id: 'opt-size',
        name: 'Size',
        values: [...initialProduct.sizes],
        isEditing: false
      });
    }
    if (initialProduct?.colors && initialProduct.colors.length > 0) {
      derived.push({
        id: 'opt-color',
        name: 'Color',
        values: initialProduct.colors.map((c) => c.name),
        isEditing: false
      });
    }
    return derived;
  }, [initialProduct]);

  const [options, setOptions] = useState<(ProductOption & { isEditing?: boolean })[]>(initialOptions);
  const [hasVariants, setHasVariants] = useState<boolean>(initialOptions.length > 0);
  const [showOptionPicker, setShowOptionPicker] = useState(false);
  const [optionSearchQuery, setOptionSearchQuery] = useState('');
  const [editingOptionValues, setEditingOptionValues] = useState<Record<string, string>>({});
  const [editingColorDisplayNames, setEditingColorDisplayNames] = useState<Record<string, string>>({});
  const [editingColorChip, setEditingColorChip] = useState<{
    optId: string;
    oldVal: string;
    draftName: string;
  } | null>(null);
  const [customOptionName, setCustomOptionName] = useState('');

  const isColorOptionName = (optName: string): boolean => {
    const l = optName.trim().toLowerCase();
    return l === 'color' || l === 'colour' || l === 'কালার' || l.includes('color') || l.includes('colour');
  };

  const [customColorHexMap, setCustomColorHexMap] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    if (initialProduct?.colors) {
      initialProduct.colors.forEach((c) => {
        if (c.name && c.hex) {
          map[c.name.trim().toLowerCase()] = c.hex.toUpperCase();
        }
      });
    }
    const colorOpt = initialProduct?.options?.find((o) => isColorOptionName(o.name));
    if (colorOpt?.values) {
      colorOpt.values.forEach((v) => {
        const hexMatch = String(v).match(/#([A-Fa-f0-9]{6}|[A-Fa-f0-9]{3})/);
        if (hexMatch) {
          const cleanName = getDisplayNameForColor(v).trim().toLowerCase();
          if (cleanName && !map[cleanName]) {
            map[cleanName] = hexMatch[0].toUpperCase();
          }
          map[String(v).trim().toLowerCase()] = hexMatch[0].toUpperCase();
        }
      });
    }
    return map;
  });

  const resolveOptionColorHex = useCallback(
    (val: string) => {
      const clean = val.trim();
      const direct =
        customColorHexMap[clean.toLowerCase()] ||
        customColorHexMap[getDisplayNameForColor(clean).trim().toLowerCase()];
      if (direct) return direct;
      const fallbackList: { name: string; hex: string }[] = Object.keys(customColorHexMap).map((name) => ({
        name,
        hex: customColorHexMap[name]
      }));
      return getColorHex(clean, fallbackList);
    },
    [customColorHexMap]
  );

  const [variantColors, setVariantColors] = useState<string[]>(() => {
    const colOpt = initialProduct?.options?.find(
      (o) => o.name.toLowerCase() === 'color' || o.name.toLowerCase() === 'colour'
    );
    if (colOpt && colOpt.values.length > 0) return colOpt.values;
    if (initialProduct?.colors && initialProduct.colors.length > 0) {
      return initialProduct.colors.map((c) => c.name);
    }
    if (initialProduct?.categoryMetafields?.color) {
      return Array.isArray(initialProduct.categoryMetafields.color)
        ? initialProduct.categoryMetafields.color
        : [initialProduct.categoryMetafields.color];
    }
    return [];
  });
  const [newColorInput, setNewColorInput] = useState('');

  // Variants list for customized pricing/inventory/sku per variant
  const [variantsList, setVariantsList] = useState<ProductVariant[]>(() => {
    if (initialProduct?.variants && initialProduct.variants.length > 0) {
      return initialProduct.variants;
    }
    return [];
  });

  // Recommended options list (matching Shopify Polaris exactly from screenshot)
  const RECOMMENDED_OPTIONS = [
    'Color',
    'Size',
    'Fabric',
    'Features',
    'Clothing features',
    'Material',
    'Style',
    'Neckline',
    'Sleeve length type',
    'Sleeve style',
    'Top length type',
    'Age group',
    'Care instructions',
    'Decoration technique',
    'Size type',
    'Storage capacity'
  ];

  // Quick category recommendation chips (from top right in screenshot)
  const CATEGORY_SUGGESTIONS = [
    'Neckline',
    'Top length type',
    'Decoration technique',
    'Sleeve style',
    'Fabric'
  ];

  // Helper to add an option from picker or chips
  const handleAddOptionByName = (name: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const exists = options.find((o) => o.name.toLowerCase() === trimmed.toLowerCase());
    if (exists) {
      setOptions(options.map((o) => (o.id === exists.id ? { ...o, isEditing: true } : o)));
      setShowOptionPicker(false);
      return;
    }

    const defaultVals =
      trimmed.toLowerCase() === 'size'
        ? ['S', 'M', 'L', 'XL']
        : trimmed.toLowerCase() === 'color'
        ? ['Black', 'White', 'Blue']
        : trimmed.toLowerCase() === 'fabric'
        ? ['Cotton', 'Polyester']
        : trimmed.toLowerCase() === 'neckline'
        ? ['Crewneck', 'V-Neck', 'Collared']
        : trimmed.toLowerCase().includes('feature')
        ? ['Foldable', 'Lightweight', 'Portable', 'Waterproof']
        : trimmed.toLowerCase() === 'material'
        ? ['Aluminum Alloy', 'Silicone', 'Plastic']
        : [];

    const newOpt: ProductOption & { isEditing?: boolean } = {
      id: `opt-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      name: trimmed,
      values: defaultVals,
      isEditing: true
    };

    setOptions([...options, newOpt]);
    setHasVariants(true);
    setShowOptionPicker(false);
    setOptionSearchQuery('');
    setCustomOptionName('');
    notifyChange();
  };

  const handleUpdateOptionName = (optId: string, newName: string) => {
    setOptions(options.map((o) => (o.id === optId ? { ...o, name: newName } : o)));
    notifyChange();
  };

  const handleAddOptionValue = (optId: string) => {
    const rawVal = editingOptionValues[optId]?.trim() || '';
    const customDisplayName = editingColorDisplayNames[optId]?.trim() || '';
    if (!rawVal && !customDisplayName) return;

    const targetOpt = options.find((o) => o.id === optId);
    const isColor = Boolean(targetOpt && isColorOptionName(targetOpt.name));

    const isSingleHex =
      isColor &&
      Boolean(rawVal) &&
      (/^#([A-Fa-f0-9]{3}){1,2}$/.test(rawVal) || /^([A-Fa-f0-9]{6})$/.test(rawVal));

    if (isColor && (isSingleHex || (customDisplayName && !rawVal.includes(',')))) {
      const hexSource = isSingleHex ? rawVal : rawVal || customDisplayName;
      const detected = detectColorName(hexSource);
      const finalHex = isSingleHex
        ? detected.hex
        : rawVal
        ? resolveOptionColorHex(rawVal)
        : detected.hex;
      const finalName = getDisplayNameForColor(customDisplayName || (isSingleHex ? detected.name : rawVal));

      if (finalName) {
        setCustomColorHexMap((prev) => ({
          ...prev,
          [finalName.toLowerCase()]: finalHex
        }));
        setOptions((prev) =>
          prev.map((o) => {
            if (o.id !== optId) return o;
            if (o.values.some((v) => v.toLowerCase() === finalName.toLowerCase())) return o;
            return { ...o, values: [...o.values, finalName] };
          })
        );
        setEditingOptionValues((prev) => ({ ...prev, [optId]: '' }));
        setEditingColorDisplayNames((prev) => ({ ...prev, [optId]: '' }));
        notifyChange();
        return;
      }
    }

    // Support comma separated values e.g. "S, M, L, XL"
    const splitVals = rawVal.split(',').map((v) => v.trim()).filter((v) => v.length > 0);
    const newHexMappings: Record<string, string> = {};

    setOptions((prev) =>
      prev.map((o) => {
        if (o.id !== optId) return o;
        const newVals = [...o.values];
        splitVals.forEach((val) => {
          let finalVal = val;
          // If option is Color and user typed a raw hex code, auto-detect name while keeping hex in map
          if (isColor && (/^#([A-Fa-f0-9]{3}){1,2}$/.test(val) || /^([A-Fa-f0-9]{6})$/.test(val))) {
            const detected = detectColorName(val);
            finalVal = detected.name;
            newHexMappings[finalVal.toLowerCase()] = detected.hex;
          } else if (isColor) {
            const extractedHex = resolveOptionColorHex(val);
            const cleanName = getDisplayNameForColor(val);
            if (cleanName) {
              finalVal = cleanName;
              newHexMappings[cleanName.toLowerCase()] = extractedHex;
            }
          }
          if (!newVals.some((v) => v.toLowerCase() === finalVal.toLowerCase())) {
            newVals.push(finalVal);
          }
        });
        return { ...o, values: newVals };
      })
    );

    if (Object.keys(newHexMappings).length > 0) {
      setCustomColorHexMap((prev) => ({ ...prev, ...newHexMappings }));
    }
    setEditingOptionValues((prev) => ({ ...prev, [optId]: '' }));
    setEditingColorDisplayNames((prev) => ({ ...prev, [optId]: '' }));
    notifyChange();
  };

  const handleRenameColorOptionValue = (optId: string, oldVal: string, newNameRaw: string) => {
    const newName = getDisplayNameForColor(newNameRaw.trim());
    if (!newName) {
      setEditingColorChip(null);
      return;
    }
    const targetOpt = options.find((o) => o.id === optId);
    if (!targetOpt) {
      setEditingColorChip(null);
      return;
    }
    const oldHex = resolveOptionColorHex(oldVal);
    setCustomColorHexMap((prev) => ({
      ...prev,
      [newName.toLowerCase()]: oldHex
    }));
    const updatedOptions = options.map((o) => {
      if (o.id !== optId) return o;
      return {
        ...o,
        values: o.values.map((v) => (v === oldVal ? newName : v))
      };
    });
    setOptions(updatedOptions);
    setVariantsList((prev) =>
      prev.map((v) => {
        if (!v.options || v.options[targetOpt.name] !== oldVal) return v;
        const nextOpts = { ...v.options, [targetOpt.name]: newName };
        return {
          ...v,
          title: Object.values(nextOpts).join(' / '),
          options: nextOpts
        };
      })
    );
    setEditingColorChip(null);
    notifyChange();
  };

  const handleAddSpecificValue = (optId: string, val: string, explicitHex?: string) => {
    const clean = getDisplayNameForColor(val.trim());
    if (!clean) return;
    if (explicitHex) {
      setCustomColorHexMap((prev) => ({
        ...prev,
        [clean.toLowerCase()]: explicitHex.toUpperCase()
      }));
    }
    setOptions((prev) =>
      prev.map((o) => {
        if (o.id !== optId) return o;
        if (o.values.some((v) => v.toLowerCase() === clean.toLowerCase())) return o;
        return { ...o, values: [...o.values, clean] };
      })
    );
    setEditingOptionValues((prev) => ({ ...prev, [optId]: '' }));
    setEditingColorDisplayNames((prev) => ({ ...prev, [optId]: '' }));
    notifyChange();
  };

  const handleRemoveOptionValue = (optId: string, valToRemove: string) => {
    const updated = options.map((o) =>
      o.id === optId ? { ...o, values: o.values.filter((v) => v !== valToRemove) } : o
    );
    setOptions(updated);
    notifyChange();

    const affectedOpt = options.find((o) => o.id === optId);
    if (affectedOpt) {
      const isColor = isColorOptionName(affectedOpt.name);
      if (isColor) {
        const remainingVals = affectedOpt.values.filter((v) => v !== valToRemove);
        setVariantColors(remainingVals);
        if (remainingVals.length === 0) {
          setActiveMetafields((prev) => {
            const next = { ...prev };
            delete next.color;
            delete next.colour;
            return next;
          });
        }
        if (initialProduct && onUpdateProduct) {
          const newColors = remainingVals.map((c) => ({
            name: getDisplayNameForColor(c),
            hex: resolveOptionColorHex(c)
          }));
          onUpdateProduct({
            ...initialProduct,
            colors: newColors,
            options: updated.map((opt) => ({ id: opt.id, name: opt.name, values: opt.values })),
            categoryMetafields: {
              ...(initialProduct.categoryMetafields || {}),
              color: newColors.map((c) => c.name)
            }
          });
        }
      }
    }
  };

  const handleDeleteOption = (optId: string) => {
    const deletedOption = options.find((o) => o.id === optId);
    const updated = options.filter((o) => o.id !== optId);
    setOptions(updated);
    if (updated.length === 0) {
      setHasVariants(false);
    }
    const isColorDel = Boolean(
      deletedOption &&
        (deletedOption.name.toLowerCase().includes('color') ||
          deletedOption.name.toLowerCase().includes('colour') ||
          deletedOption.name === 'কালার')
    );
    if (isColorDel) {
      setVariantColors([]);
      setActiveMetafields((prev) => {
        const next = { ...prev };
        delete next.color;
        delete next.colour;
        return next;
      });
    }
    notifyChange();

    // LIVE INSTANT PERSISTENCE: Immediately sync deletion to store and localStorage
    // so deleting color variants is immediately reflected across all store pages
    if (initialProduct && onUpdateProduct) {
      const activeOptions = updated.filter((o) => o.values.length > 0);
      const remainingColorOpt = activeOptions.find((o) => {
        const l = o.name.toLowerCase();
        return l.includes('color') || l.includes('colour') || l === 'কালার';
      });
      const remainingSizeOpt = activeOptions.find((o) => o.name.toLowerCase().includes('size'));

      const newColors =
        remainingColorOpt && remainingColorOpt.values.length > 0
          ? remainingColorOpt.values.map((c) => ({
              name: getDisplayNameForColor(c),
              hex: resolveOptionColorHex(c)
            }))
          : [];
      const newSizes =
        remainingSizeOpt && remainingSizeOpt.values.length > 0 ? remainingSizeOpt.values : [];

      const syncedProduct: Product = {
        ...initialProduct,
        colors: newColors,
        sizes: newSizes,
        options: updated.map((opt) => ({
          id: opt.id,
          name: opt.name,
          values: opt.values
        })),
        variants: activeOptions.length > 0 ? generatedVariantCombinations : [],
        categoryMetafields: {
          ...(initialProduct.categoryMetafields || {}),
          color: newColors.map((c) => c.name)
        }
      };

      onUpdateProduct(syncedProduct);
      if (showToast) {
        showToast(
          isColorDel
            ? 'কালার ভ্যারিয়েন্ট অপশন মুছে ফেলা হয়েছে ও স্টোরে আপডেট সম্পন্ন!'
            : `'${deletedOption?.name || 'Option'}' মুছে ফেলা হয়েছে!`
        );
      }
    }
  };

  const handleDoneOption = (optId: string) => {
    if (editingOptionValues[optId]?.trim() || editingColorDisplayNames[optId]?.trim()) {
      handleAddOptionValue(optId);
    }
    setOptions((prev) => prev.map((o) => (o.id === optId ? { ...o, isEditing: false } : o)));
    notifyChange();
  };

  const handleEditOption = (optId: string) => {
    setOptions(options.map((o) => (o.id === optId ? { ...o, isEditing: true } : o)));
  };

  // Generate Cartesian combinations for Variants Table
  const generatedVariantCombinations = useMemo(() => {
    const activeOptions = options.filter((o) => o.values.length > 0);
    if (activeOptions.length === 0) return [];

    let combinations: Record<string, string>[] = [{}];
    activeOptions.forEach((opt) => {
      const nextCombos: Record<string, string>[] = [];
      combinations.forEach((prev) => {
        opt.values.forEach((val) => {
          nextCombos.push({ ...prev, [opt.name]: val });
        });
      });
      combinations = nextCombos;
    });

    return combinations.map((combo, idx) => {
      const title = Object.values(combo).join(' / ');
      const existing = variantsList.find((v) => v.title === title || v.id === `var-${title.toLowerCase().replace(/[^a-z0-9]/g, '-')}`);
      const skuSuffix = Object.values(combo)
        .map((v) => v.slice(0, 3).toUpperCase())
        .join('-');
      const normalizedGallerySet = new Set(
        images.map((u) => normalizeStoreImageUrl(u)).filter(Boolean)
      );
      const existingVarImg = existing?.image ? normalizeStoreImageUrl(existing.image) : '';
      const validExistingVarImg =
        existingVarImg && normalizedGallerySet.has(existingVarImg) ? existing.image : undefined;
      return {
        id: existing?.id || `var-${title.toLowerCase().replace(/[^a-z0-9]/g, '-') || idx}`,
        title,
        price: existing?.price !== undefined ? existing.price : price,
        compareAtPrice: existing?.compareAtPrice !== undefined ? existing.compareAtPrice : compareAtPrice,
        sku: existing?.sku || `${sku}-${skuSuffix}`,
        inventory: existing?.inventory !== undefined ? existing.inventory : (availableQty || 100),
        image: validExistingVarImg || (images.length > 0 ? images[0] : undefined),
        options: combo
      };
    });
  }, [options, price, compareAtPrice, sku, variantsList, images, availableQty]);

  const handleUpdateVariantPrice = (comboId: string, newPrice: number) => {
    setVariantsList((prev) => {
      const idx = prev.findIndex((v) => v.id === comboId);
      if (idx > -1) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], price: newPrice };
        return updated;
      }
      const combo = generatedVariantCombinations.find((c) => c.id === comboId);
      if (combo) {
        return [...prev, { ...combo, price: newPrice }];
      }
      return prev;
    });
    notifyChange();
  };

  const handleUpdateVariantInventory = (comboId: string, newInventory: number) => {
    setVariantsList((prev) => {
      const idx = prev.findIndex((v) => v.id === comboId);
      if (idx > -1) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], inventory: newInventory };
        return updated;
      }
      const combo = generatedVariantCombinations.find((c) => c.id === comboId);
      if (combo) {
        return [...prev, { ...combo, inventory: newInventory }];
      }
      return prev;
    });
    notifyChange();
  };

  const handleUpdateVariantSku = (comboId: string, newSku: string) => {
    setVariantsList((prev) => {
      const idx = prev.findIndex((v) => v.id === comboId);
      if (idx > -1) {
        const updated = [...prev];
        updated[idx] = { ...updated[idx], sku: newSku };
        return updated;
      }
      const combo = generatedVariantCombinations.find((c) => c.id === comboId);
      if (combo) {
        return [...prev, { ...combo, sku: newSku }];
      }
      return prev;
    });
    notifyChange();
  };

  const handleApplyBasePriceToAllVariants = () => {
    setVariantsList(
      generatedVariantCombinations.map((c) => ({
        ...c,
        price: price
      }))
    );
    notifyChange();
  };

  const handleApplyBaseInventoryToAllVariants = () => {
    setVariantsList(
      generatedVariantCombinations.map((c) => ({
        ...c,
        inventory: availableQty
      }))
    );
    notifyChange();
  };

  // 10. CATEGORY METAFIELDS (EXACT FROM SHOPIFY PDF PAGE 2 & 3)
  const [material, setMaterial] = useState(
    initialProduct?.categoryMetafields?.material || 'Aluminum'
  );
  const [anglesSupported, setAnglesSupported] = useState(
    initialProduct?.categoryMetafields?.anglesSupported || 'Adjustable'
  );
  const [compatibleDevices, setCompatibleDevices] = useState<string[]>(
    initialProduct?.categoryMetafields?.compatibleDevice || [
      'Tablet',
      'Smartphone',
      'Laptop'
    ]
  );
  const [newDeviceInput, setNewDeviceInput] = useState('');
  const [categoryFeatures, setCategoryFeatures] = useState<string[]>(
    initialProduct?.categoryMetafields?.features || [
      'Foldable',
      'Lightweight',
      'Portable',
      'Adjustable'
    ]
  );
  const [newFeatureInput, setNewFeatureInput] = useState('');

  const handleAddFeature = (featText?: string) => {
    const textToAdd = (featText || newFeatureInput).trim();
    if (textToAdd && !categoryFeatures.includes(textToAdd)) {
      setCategoryFeatures((prev) => [...prev, textToAdd]);
      if (!featText) setNewFeatureInput('');
      notifyChange();
    }
  };

  const handleRemoveFeature = (indexToRemove: number) => {
    setCategoryFeatures((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    notifyChange();
  };

  const featureQuickSuggestions = useMemo(() => {
    const catLower = (category || '').toLowerCase();
    if (
      catLower.includes('laptop') ||
      catLower.includes('stand') ||
      catLower.includes('mount') ||
      catLower.includes('riser')
    ) {
      return [
        'Multi-Device Compatibility',
        'Foldable & Portable',
        'Adjustable Viewing Angle',
        'Premium Aluminum Alloy',
        'Lightweight',
        'Anti-Slip Silicone Pads',
        'Fast Heat Dissipation'
      ];
    }
    if (
      catLower.includes('earbud') ||
      catLower.includes('audio') ||
      catLower.includes('headphone')
    ) {
      return [
        'Active Noise Cancellation',
        'True Wireless Bluetooth 5.3',
        'Long Battery Life (30+ Hrs)',
        'Deep Bass & HD Sound',
        'IPX5 Sweat Resistant',
        'Fast Type-C Charging'
      ];
    }
    if (catLower.includes('watch')) {
      return [
        'AMOLED HD Display',
        'Heart Rate & SpO2 Monitor',
        'Bluetooth Calling',
        '100+ Sports Modes',
        'IP68 Waterproof',
        '7-Day Battery Backup'
      ];
    }
    if (
      catLower.includes('cap') ||
      catLower.includes('clothing') ||
      catLower.includes('fashion') ||
      catLower.includes('shirt')
    ) {
      return [
        '100% Pure Premium Cotton',
        'Breathable & Comfortable Fit',
        'Colorfast & Pre-Shrunk',
        'Adjustable Strap Back',
        'Sweat-Wicking Inner Band'
      ];
    }
    return [
      'Multi-Device Compatibility',
      'Foldable & Portable',
      'Adjustable Viewing Angle',
      'Premium Aluminum Alloy',
      'Lightweight',
      'Anti-Slip Silicone Pads',
      'Fast Heat Dissipation'
    ];
  }, [category]);

  const [powerSource, setPowerSource] = useState(
    initialProduct?.categoryMetafields?.powerSource || 'Manual / No Power'
  );

  // Optional expandable metafields
  const [connectorGender, setConnectorGender] = useState('');
  const [showConnector, setShowConnector] = useState(false);
  const [wirelessStandard, setWirelessStandard] = useState('');
  const [showWireless, setShowWireless] = useState(false);
  const [vesaPattern, setVesaPattern] = useState('');
  const [showVesa, setShowVesa] = useState(false);

  // 11. PRODUCT METAFIELDS (PAGE 3)
  const [specificationText, setSpecificationText] = useState<string>(() => {
    if (initialProduct?.productMetafields?.specification) {
      return initialProduct.productMetafields.specification;
    }
    if (initialProduct?.specifications && Object.keys(initialProduct.specifications).length > 0) {
      return Object.entries(initialProduct.specifications)
        .map(([k, v]) => `${k}: ${v}`)
        .join('\n');
    }
    return `Material: Aluminum\nAngles Supported: Adjustable\nCompatible Device: Tablet, Smartphone, Laptop\nFeatures: Foldable, Lightweight, Portable, Adjustable\nPower Source: Manual / No Power\nProduct Type: Multi-Function Device Stand`;
  });
  const [warrantyText, setWarrantyText] = useState(
    initialProduct?.productMetafields?.warranty ||
      initialProduct?.warranty ||
      'There is no warranty provided with this product.'
  );

  // 12. VARIANT METAFIELDS / GOOGLE SHOPPING (PAGE 3)
  const [googleAgeGroup, setGoogleAgeGroup] = useState(
    initialProduct?.variantMetafields?.googleAgeGroup || 'All Ages'
  );
  const [googleCondition, setGoogleCondition] = useState(
    initialProduct?.variantMetafields?.googleCondition || 'New'
  );
  const [googleGender, setGoogleGender] = useState(
    initialProduct?.variantMetafields?.googleGender || 'Unisex'
  );
  const [googleMpn, setGoogleMpn] = useState(
    initialProduct?.variantMetafields?.googleMpn || 'BX-STAND-881'
  );

  // 13. SEARCH ENGINE LISTING & PRODUCT URL (SEO PREVIEW & EDIT)
  const [seoTitle, setSeoTitle] = useState(
    initialProduct?.seo?.title || initialProduct?.name || ''
  );
  const [seoDescription, setSeoDescription] = useState(
    stripHtmlToText(initialProduct?.seo?.description || '')
  );
  const [seoHandle, setSeoHandle] = useState(
    initialProduct?.seo?.handle || initialProduct?.slug || (initialProduct?.name ? slugify(initialProduct.name) : '')
  );
  const [isHandleCustomized, setIsHandleCustomized] = useState(Boolean(initialProduct?.seo?.handle));
  const [isEditingSeo, setIsEditingSeo] = useState(false);
  const [copiedUrlToast, setCopiedUrlToast] = useState(false);

  // Live Canonical Product URL: https://www.banglaxpress.store/<category>/<product-name>
  const currentProductSlug = seoHandle || (name ? slugify(name) : 'new-product');
  const currentProductUrl = generateProductUrl(category, currentProductSlug);

  // DROPSHIP 1-CLICK IMPORTER STATE (CJ, ALIEXPRESS, 1688, ALIBABA, TAOBAO)
  const [isDropshipQuickImportOpen, setIsDropshipQuickImportOpen] = useState(false);
  const [dropshipUrlInput, setDropshipUrlInput] = useState('');
  const [isDropshipFetching, setIsDropshipFetching] = useState(false);
  const [dropshipExtractedData, setDropshipExtractedData] = useState<Product | null>(null);
  const [dropshipSourcePriceText, setDropshipSourcePriceText] = useState('');
  const [dropshipActiveImgIdx, setDropshipActiveImgIdx] = useState(0);

  const handleFetchDropshipForEditor = async () => {
    if (!dropshipUrlInput.trim()) {
      showToast('অনুগ্রহ করে পণ্যের লিঙ্ক বা Product ID দিন');
      return;
    }
    setIsDropshipFetching(true);
    setDropshipExtractedData(null);
    try {
      const clean = dropshipUrlInput.trim();
      const isCJ = clean.toLowerCase().includes('cjdropshipping') || clean.toLowerCase().includes('cjdropship') || /^\d{8,16}$/.test(clean);
      const rule = getStoredPricingRule();
      
      if (isCJ) {
        const cjConfig = getStoredCJConfig();
        const res = await fetchCJProductData(clean, cjConfig, rule);
        setDropshipExtractedData(res.product);
        setDropshipSourcePriceText(`$${res.rawData.sourcePriceUSD} USD`);
        setDropshipActiveImgIdx(0);
        showToast('CJ Dropshipping পণ্য সফলভাবে ফেচ হয়েছে!');
      } else {
        const parsed = parseDropshipUrl(clean, undefined, rule);
        setDropshipExtractedData(parsed.product);
        setDropshipSourcePriceText(parsed.sourcePriceFormatted);
        setDropshipActiveImgIdx(0);
        showToast('ড্রপশিপ পণ্য সফলভাবে এক্সট্রাক্ট হয়েছে!');
      }
    } catch {
      showToast('পণ্য ফেচ করতে সমস্যা হয়েছে। লিঙ্কটি পুনরায় চেক করুন।');
    } finally {
      setIsDropshipFetching(false);
    }
  };

  const handleApplyDropshipProductToForm = (prod: Product) => {
    setName(prod.name);
    if (prod.category) {
      const taxMatch = getTaxonomyByNameOrId(prod.category);
      if (taxMatch) {
        setTaxonomyCategory(taxMatch.name);
        setDetectedTaxonomy(taxMatch);
      } else {
        setTaxonomyCategory(prod.category);
      }
      const matchedCol = activeCollections.find(
        (c) =>
          normalizeColKey(c.title) === normalizeColKey(prod.category) ||
          (taxMatch?.storeCategoryMatch &&
            normalizeColKey(c.title) === normalizeColKey(taxMatch.storeCategoryMatch))
      );
      if (matchedCol) {
        handleSelectPrimaryCollection(matchedCol);
      } else {
        setCollectionId('');
        setCategory('');
      }
    }
    if (prod.brand) {
      setBrand(prod.brand);
      if (!customBrands.includes(prod.brand)) {
        const updated = [...customBrands, prod.brand];
        setCustomBrands(updated);
        try {
          localStorage.setItem('banglaxpress_custom_brands', JSON.stringify(updated));
        } catch {}
      }
    }
    if (prod.vendor) {
      setVendor(prod.vendor);
      if (!customVendors.includes(prod.vendor)) {
        const updated = [...customVendors, prod.vendor];
        setCustomVendors(updated);
        try {
          localStorage.setItem('banglaxpress_custom_vendors', JSON.stringify(updated));
        } catch {}
      }
    }
    if (prod.productType) {
      setProductType(prod.productType);
    }
    if (prod.description) {
      setDescription(prod.description);
    }
    setMediaItems(
      normalizeMediaItems(
        Array.isArray(prod.images) ? prod.images : [],
        prod.mediaItems,
        'url'
      )
    );
    if (prod.price) {
      setPrice(prod.price);
    }
    if (prod.originalPrice) {
      setCompareAtPrice(prod.originalPrice);
    }
    if (prod.costPerItem) {
      setCostPerItem(prod.costPerItem);
    }
    if (prod.stockCount) {
      setAvailableQty(prod.stockCount);
    }
    if (prod.sku) {
      setSku(prod.sku);
    }
    if (prod.features && prod.features.length > 0) {
      setCategoryFeatures(prod.features);
    }
    if (prod.specifications) {
      const specsStr = Object.entries(prod.specifications).map(([k, v]) => `${k}: ${v}`).join(' | ');
      setSpecificationText(specsStr);
    }
    if (prod.warranty) {
      setWarrantyText(prod.warranty);
    }
    if (prod.colors && prod.colors.length > 0) {
      setVariantColors(prod.colors.map(c => c.name));
      setCustomColorHexMap((prev) => {
        const next = { ...prev };
        prod.colors?.forEach((c) => {
          if (c.name && c.hex) next[c.name.trim().toLowerCase()] = c.hex.toUpperCase();
        });
        return next;
      });
    }
    if (prod.weight) {
      setWeight(prod.weight);
    }
    if (prod.countryOfOrigin) {
      setCountryOfOrigin(prod.countryOfOrigin);
    }
    if (prod.seo) {
      if (prod.seo.title) setSeoTitle(prod.seo.title);
      if (prod.seo.description) setSeoDescription(prod.seo.description);
      if (prod.seo.handle) setSeoHandle(prod.seo.handle);
    }
    if (prod.bulkPricingTiers) {
      setBulkPricingTiers(prod.bulkPricingTiers.map((t) => ({ ...t })));
    }
    setIsDropshipQuickImportOpen(false);
    notifyChange();
    showToast(`'${prod.name}' এর সব তথ্য ও ${prod.images?.length || 0}টি ছবি সফলভাবে এডিটরে লোড হয়েছে!`);
  };

  // SAVE BAR / NOTIFICATION
  const [hasChanges, setHasChanges] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Mark changes
  const notifyChange = () => setHasChanges(true);

  // Type & Vendor helpers
  const handleAddCustomType = (nameToAdd: string) => {
    const trimmed = nameToAdd.trim();
    if (!trimmed) return;
    if (!customTypes.includes(trimmed)) {
      const updated = [...customTypes, trimmed];
      setCustomTypes(updated);
      try {
        localStorage.setItem('banglaxpress_custom_types', JSON.stringify(updated));
      } catch {
        // ignore
      }
    }
    setProductType(trimmed);
    setIsNewTypeModalOpen(false);
    setIsTypeDropdownOpen(false);
    setNewTypeName('');
    showToast(`নতুন প্রোডাক্ট টাইপ '${trimmed}' সফলভাবে নির্ধারণ করা হয়েছে!`);
    notifyChange();
  };

  const handleAddCustomBrand = (nameToAdd: string) => {
    const trimmed = nameToAdd.trim();
    if (!trimmed) return;
    if (!customBrands.includes(trimmed)) {
      const updated = [...customBrands, trimmed];
      setCustomBrands(updated);
      try {
        localStorage.setItem('banglaxpress_custom_brands', JSON.stringify(updated));
      } catch {
        // ignore
      }
    }
    setBrand(trimmed);
    setIsNewBrandModalOpen(false);
    setIsBrandDropdownOpen(false);
    setNewBrandName('');
    showToast(`নতুন ব্র্যান্ড '${trimmed}' সফলভাবে নির্ধারণ করা হয়েছে!`);
    notifyChange();
  };

  const handleAddCustomVendor = (nameToAdd: string) => {
    const trimmed = nameToAdd.trim();
    if (!trimmed) return;
    if (!customVendors.includes(trimmed)) {
      const updated = [...customVendors, trimmed];
      setCustomVendors(updated);
      try {
        localStorage.setItem('banglaxpress_custom_vendors', JSON.stringify(updated));
      } catch {
        // ignore
      }
    }
    setVendor(trimmed);
    setIsNewVendorModalOpen(false);
    setIsVendorDropdownOpen(false);
    setNewVendorName('');
    showToast(`নতুন ভেন্ডর '${trimmed}' সফলভাবে নির্ধারণ করা হয়েছে!`);
    notifyChange();
  };

  // Tag helper
  const handleAddTag = (tagToAdd?: string) => {
    const rawVal = (tagToAdd !== undefined ? tagToAdd : tagInput).trim();
    if (!rawVal) return;

    // Support comma or newline separated tags
    const items = rawVal.split(/[,,\n]+/).map((s) => s.trim()).filter(Boolean);
    const newTags = [...tags];
    let addedCount = 0;
    items.forEach((item) => {
      if (!newTags.includes(item)) {
        newTags.push(item);
        addedCount++;
      }
    });

    if (addedCount > 0) {
      setTags(newTags);
      if (tagToAdd === undefined) setTagInput('');
      notifyChange();
    }
  };

  const handleToggleTag = (t: string) => {
    const trimmed = t.trim();
    if (!trimmed) return;
    if (tags.includes(trimmed)) {
      setTags(tags.filter((item) => item !== trimmed));
    } else {
      setTags([...tags, trimmed]);
    }
    notifyChange();
  };

  const handleRemoveTag = (t: string) => {
    setTags(tags.filter((item) => item !== t));
    notifyChange();
  };

  // Collection & Category helpers (authoritative backend collection sync)
  const createCollectionOnBackend = async (params: {
    title: string;
    description?: string;
    image?: string;
  }): Promise<CollectionItem | null> => {
    const trimmedTitle = params.title.trim().replace(/\s+/g, ' ');
    if (!trimmedTitle) return null;

    // Prevent duplicate collection creation case-insensitively
    const existing = backendCollections.find(
      (c) => normalizeColKey(c.title) === normalizeColKey(trimmedTitle)
    );
    if (existing) {
      if (!isCollectionActive(existing)) {
        setNewCollectionError(
          `Collection "${existing.title}" already exists (archived/unpublished). Please reactivate it in Collections.`
        );
        showToast(`Collection "${existing.title}" already exists as archived/unpublished.`);
        return null;
      }
      return existing;
    }

    const res = await fetch('/api/collections', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: trimmedTitle,
        description: params.description?.trim() || '',
        image: params.image?.trim() || '',
        published: true,
        status: 'active'
      })
    });
    const data = await res.json().catch(() => null);
    if (!res.ok || !data?.success || !data?.collection) {
      throw new Error(data?.error || 'Failed to create collection in backend.');
    }

    const created: CollectionItem = data.collection;
    const nextList: CollectionItem[] = Array.isArray(data.collections)
      ? data.collections
      : [created, ...backendCollections];
    setBackendCollections(nextList);
    try {
      localStorage.setItem('bx_collections', JSON.stringify(nextList));
    } catch {
      // ignore
    }
    window.dispatchEvent(
      new CustomEvent('bx_collections_updated', { detail: { collections: nextList } })
    );
    syncNewCollectionToThemeConfig(created);
    return created;
  };

  const handleAssignCollectionRecord = (col: CollectionItem) => {
    setCollectionIds((prev) => (prev.includes(col.id) ? prev : [...prev, col.id]));
    setCollections((prev) =>
      prev.some((c) => normalizeColKey(c) === normalizeColKey(col.title))
        ? prev
        : [...prev, col.title]
    );
    if (!collectionId) {
      setCollectionId(col.id);
      setCategory(col.title);
      setCategoryValidationError(null);
    }
    showToast(`'${col.title}' কালেকশন প্রোডাক্টে যুক্ত করা হয়েছে!`);
    notifyChange();
  };

  const handleAddCollection = async (colOrName?: CollectionItem | string) => {
    if (colOrName && typeof colOrName !== 'string') {
      handleAssignCollectionRecord(colOrName);
      setCollectionInput('');
      setIsCollectionDropdownOpen(false);
      return;
    }

    const targetName = (typeof colOrName === 'string' ? colOrName : collectionInput).trim();
    if (!targetName) return;

    const matched = activeCollections.find(
      (c) => normalizeColKey(c.title) === normalizeColKey(targetName)
    );
    if (matched) {
      handleAssignCollectionRecord(matched);
      setCollectionInput('');
      setIsCollectionDropdownOpen(false);
      return;
    }

    try {
      setIsCreatingCollection(true);
      const created = await createCollectionOnBackend({ title: targetName });
      if (created) {
        handleAssignCollectionRecord(created);
      }
    } catch (err: any) {
      showToast(err?.message || 'Could not create collection.');
    } finally {
      setIsCreatingCollection(false);
      setCollectionInput('');
      setIsCollectionDropdownOpen(false);
    }
  };

  const handleToggleCollection = (col: CollectionItem) => {
    const isSelected =
      collectionIds.includes(col.id) ||
      collections.some((c) => normalizeColKey(c) === normalizeColKey(col.title));
    if (isSelected) {
      setCollectionIds((prev) => prev.filter((id) => id !== col.id));
      setCollections((prev) =>
        prev.filter((c) => normalizeColKey(c) !== normalizeColKey(col.title))
      );
      if (collectionId === col.id) {
        setCollectionId('');
        setCategory('');
      }
      notifyChange();
    } else {
      handleAssignCollectionRecord(col);
    }
  };

  const handleRemoveAssignedCollection = (colIdOrTitle: string) => {
    const matched = backendCollections.find(
      (c) => c.id === colIdOrTitle || normalizeColKey(c.title) === normalizeColKey(colIdOrTitle)
    );
    setCollectionIds((prev) =>
      prev.filter((id) => id !== colIdOrTitle && (!matched || id !== matched.id))
    );
    setCollections((prev) =>
      prev.filter(
        (c) =>
          normalizeColKey(c) !== normalizeColKey(colIdOrTitle) &&
          (!matched || normalizeColKey(c) !== normalizeColKey(matched.title))
      )
    );
    if (
      collectionId === colIdOrTitle ||
      (matched && collectionId === matched.id) ||
      normalizeColKey(category) === normalizeColKey(colIdOrTitle)
    ) {
      setCollectionId('');
      setCategory('');
    }
    notifyChange();
  };

  const handleCreateNewCategorySubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const nameTrimmed = newCategoryName.trim().replace(/\s+/g, ' ');
    if (!nameTrimmed) return;

    setNewCollectionError(null);
    setIsCreatingCollection(true);
    try {
      const created = await createCollectionOnBackend({
        title: nameTrimmed,
        description: newCategoryBanglaName.trim(),
        image: newCategoryImage.trim()
      });
      if (!created) return;

      handleSelectPrimaryCollection(created);
      showToast(`নতুন কালেকশন '${created.title}' ডাটাবেজে সংরক্ষণ ও প্রোডাক্টে যুক্ত হয়েছে!`);
      setIsNewCategoryModalOpen(false);
      setNewCategoryName('');
      setNewCategoryBanglaName('');
      setIsCollectionDropdownOpen(false);
    } catch (err: any) {
      const msg = err?.message || 'Failed to create collection.';
      setNewCollectionError(msg);
      showToast(msg);
    } finally {
      setIsCreatingCollection(false);
    }
  };

  // Color Variant helper
  const handleAddColor = () => {
    if (newColorInput.trim() && !variantColors.includes(newColorInput.trim())) {
      setVariantColors([...variantColors, newColorInput.trim()]);
      setNewColorInput('');
      notifyChange();
    }
  };

  // Image Upload Handlers (Synchronized with Central Media Library)
  const handleAddImageUrl = async () => {
    const trimmed = imageUrlInput.trim();
    if (!trimmed) return;
    setUploadError(null);

    if (!/^https?:\/\/.+/i.test(trimmed) && !trimmed.startsWith('/')) {
      setUploadError('সঠিক ছবির লিঙ্ক দিন (https://... অথবা /...)');
      return;
    }

    const normInput = normalizeStoreImageUrl(trimmed);
    const alreadyInProduct = mediaItems.some(
      (item) => normalizeStoreImageUrl(item.url) === normInput
    );
    if (alreadyInProduct) {
      setUploadError('এই ছবিটি ইতিমধ্যেই প্রোডাক্টে যুক্ত করা আছে।');
      return;
    }

    setIsUploadingMedia(true);
    setUploadStatus('মিডিয়া লাইব্রেরিতে যুক্ত হচ্ছে...');
    try {
      const cleanName =
        trimmed.split('?')[0].split('/').pop() ||
        `${slugify(name || 'product') || 'product'}-image.jpg`;

      const res = await cmsApiFetch<{
        ok: boolean;
        assets?: CmsMediaAsset[];
        reusedCount?: number;
        error?: string;
      }>('/api/admin/cms/media/upload', 'super_admin', {
        method: 'POST',
        body: JSON.stringify({
          files: [
            {
              name: cleanName,
              url: trimmed,
              folder: selectedMediaFolder,
              title: name.trim() || cleanName,
              altText: name.trim() || cleanName
            }
          ]
        })
      });

      if (!res.ok || !Array.isArray(res.assets) || res.assets.length === 0) {
        setUploadStatus(null);
        setUploadError(res.error || 'ছবির লিঙ্ক মিডিয়া লাইব্রেরিতে সংরক্ষণ করা যায়নি।');
        return;
      }

      const savedAsset = res.assets[0];
      const resolvedUrl = savedAsset.url || trimmed;
      const normResolved = normalizeStoreImageUrl(resolvedUrl);

      setMediaItems((prev) => {
        if (prev.some((item) => normalizeStoreImageUrl(item.url) === normResolved)) {
          return prev;
        }
        return recalculateMediaPositions([
          ...prev,
          {
            id: createMediaItemId('url'),
            mediaAssetId: savedAsset.id,
            url: resolvedUrl,
            position: prev.length,
            source: 'url'
          }
        ]);
      });

      setImageUrlInput('');
      notifyChange();
      notifyCmsStorefrontUpdated();
      const msg =
        (res.reusedCount || 0) > 0
          ? `মিডিয়া লাইব্রেরিতে বিদ্যমান ছবিটি প্রোডাক্টে যুক্ত হয়েছে (${selectedMediaFolder})।`
          : `ছবিটি মিডিয়া লাইব্রেরির "${selectedMediaFolder}" ফোল্ডারে সেভ ও প্রোডাক্টে যুক্ত হয়েছে!`;
      setUploadStatus(msg);
      showToast(msg);
      setTimeout(() => setUploadStatus(null), 3500);
    } catch {
      setUploadStatus(null);
      setUploadError('নেটওয়ার্ক ত্রুটি: মিডিয়া লাইব্রেরির সাথে সংযোগ করা যায়নি।');
    } finally {
      setIsUploadingMedia(false);
    }
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    const selectedFiles = Array.from(files) as File[];
    setUploadError(null);
    setIsUploadingMedia(true);
    setUploadProgress({ current: 0, total: selectedFiles.length });
    setUploadStatus(`ছবি মিডিয়া লাইব্রেরিতে আপলোড হচ্ছে (0/${selectedFiles.length})...`);

    const uploadedAssets: CmsMediaAsset[] = [];
    const errors: string[] = [];
    let reusedCount = 0;

    try {
      for (let idx = 0; idx < selectedFiles.length; idx++) {
        const file = selectedFiles[idx];
        setUploadProgress({ current: idx + 1, total: selectedFiles.length });
        setUploadStatus(`আপলোড হচ্ছে (${idx + 1}/${selectedFiles.length}): ${file.name}`);

        try {
          const payload = await readImageFileWithMetadata(file);
          const res = await cmsApiFetch<{
            ok: boolean;
            assets?: CmsMediaAsset[];
            createdCount?: number;
            reusedCount?: number;
            error?: string;
          }>('/api/admin/cms/media/upload', 'super_admin', {
            method: 'POST',
            body: JSON.stringify({
              files: [
                {
                  ...payload,
                  folder: selectedMediaFolder,
                  title: name.trim() ? `${name.trim()} - ${file.name}` : file.name,
                  altText: name.trim() || file.name.replace(/\.[^.]+$/, '')
                }
              ]
            })
          });

          if (!res.ok || !Array.isArray(res.assets) || res.assets.length === 0) {
            errors.push(`${file.name}: ${res.error || 'Upload failed'}`);
            continue;
          }

          uploadedAssets.push(res.assets[0]);
          if (res.reusedCount) {
            reusedCount += res.reusedCount;
          }
        } catch (fileErr: any) {
          errors.push(fileErr?.message || `${file.name}: আপলোড ব্যর্থ হয়েছে`);
        }
      }

      let attachedNewCount = 0;
      let skippedDuplicateCount = 0;

      if (uploadedAssets.length > 0) {
        setMediaItems((prev) => {
          const existingNormSet = new Set(
            prev.map((item) => normalizeStoreImageUrl(item.url)).filter(Boolean)
          );
          const additions: ProductMediaItem[] = [];
          for (const asset of uploadedAssets) {
            const normUrl = normalizeStoreImageUrl(asset.url);
            if (existingNormSet.has(normUrl)) {
              skippedDuplicateCount++;
              continue;
            }
            existingNormSet.add(normUrl);
            attachedNewCount++;
            additions.push({
              id: createMediaItemId('upload'),
              mediaAssetId: asset.id,
              url: asset.url,
              position: prev.length + additions.length,
              source: 'upload' as const
            });
          }
          if (additions.length === 0) return prev;
          return recalculateMediaPositions([...prev, ...additions]);
        });

        notifyCmsStorefrontUpdated();
        if (attachedNewCount > 0) {
          notifyChange();
        }
      }

      if (errors.length > 0) {
        setUploadError(errors.join(' | '));
      }

      if (attachedNewCount > 0 || reusedCount > 0 || skippedDuplicateCount > 0) {
        const parts: string[] = [];
        if (attachedNewCount > 0) {
          parts.push(
            `${attachedNewCount}টি ছবি "${selectedMediaFolder}" ফোল্ডারে ও প্রোডাক্টে যুক্ত হয়েছে`
          );
        }
        if (reusedCount > 0) {
          parts.push(`${reusedCount}টি ডুপ্লিকেট ফাইল পুনর্ব্যবহার করা হয়েছে`);
        }
        if (skippedDuplicateCount > 0 && attachedNewCount === 0) {
          parts.push(`নির্বাচিত ছবিগুলো ইতিমধ্যেই প্রোডাক্টে যুক্ত আছে`);
        }
        const summaryMsg = parts.join(' • ');
        setUploadStatus(summaryMsg);
        showToast(summaryMsg);
        setTimeout(() => setUploadStatus(null), 4000);
      } else {
        setUploadStatus(null);
      }
    } finally {
      setIsUploadingMedia(false);
      setUploadProgress(null);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleAttachLibraryAssets = (assets: CmsMediaAsset[]) => {
    if (!assets || assets.length === 0) return;
    setUploadError(null);

    let attachedCount = 0;
    let skippedCount = 0;

    setMediaItems((prev) => {
      const existingNormSet = new Set(
        prev.map((item) => normalizeStoreImageUrl(item.url)).filter(Boolean)
      );
      const additions: ProductMediaItem[] = [];
      for (const asset of assets) {
        const normUrl = normalizeStoreImageUrl(asset.url);
        if (!normUrl || existingNormSet.has(normUrl)) {
          skippedCount++;
          continue;
        }
        existingNormSet.add(normUrl);
        attachedCount++;
        additions.push({
          id: createMediaItemId('library'),
          mediaAssetId: asset.id,
          url: asset.url,
          position: prev.length + additions.length,
          source: 'library'
        });
      }
      if (additions.length === 0) return prev;
      return recalculateMediaPositions([...prev, ...additions]);
    });

    if (attachedCount > 0) {
      notifyChange();
      const msg =
        skippedCount > 0
          ? `মিডিয়া লাইব্রেরি থেকে ${attachedCount}টি ছবি যুক্ত হয়েছে (${skippedCount}টি আগে থেকেই ছিল)`
          : `মিডিয়া লাইব্রেরি থেকে ${attachedCount}টি ছবি প্রোডাক্টে যুক্ত হয়েছে!`;
      setUploadStatus(msg);
      showToast(msg);
      setTimeout(() => setUploadStatus(null), 3500);
    } else if (skippedCount > 0) {
      setUploadStatus('নির্বাচিত ছবিগুলো ইতিমধ্যেই এই প্রোডাক্টে যুক্ত আছে।');
      setTimeout(() => setUploadStatus(null), 3000);
    }
  };

  const handleReorderMedia = (nextItems: ProductMediaItem[]) => {
    setMediaItems(recalculateMediaPositions(nextItems));
    notifyChange();
  };

  const handleSetCoverMedia = (mediaId: string) => {
    setMediaItems((prev) => {
      const target = prev.find((item) => item.id === mediaId);
      if (!target) return prev;
      return recalculateMediaPositions([
        target,
        ...prev.filter((item) => item.id !== mediaId)
      ]);
    });
    notifyChange();
  };

  const handleDeleteMedia = (mediaId: string) => {
    setMediaItems((prev) => recalculateMediaPositions(prev.filter((item) => item.id !== mediaId)));
    notifyChange();
  };

  // Load exact PDF preset
  const handleLoadExactShopifyPDFPreset = () => {
    setName(
      'Multi-Function Foldable Laptop & Tablet Stand – Portable Adjustable Desk Stand'
    );
    setStatus('active');
    setTaxonomyCategory('Laptop Stands in Computer Risers & Stands');
    const matchedCol =
      activeCollections.find((c) => normalizeColKey(c.title) === 'computer & it accessories') ||
      activeCollections.find((c) => normalizeColKey(c.title).includes('computer'));
    if (matchedCol) {
      setCollectionId(matchedCol.id);
      setCategory(matchedCol.title);
      setCollectionIds([matchedCol.id]);
      setCollections([matchedCol.title]);
    } else {
      setCollectionId('');
      setCategory('');
      setCollectionIds([]);
      setCollections([]);
    }
    setProductType('Laptop & Tablet Stand');
    setBrand('Merrono');
    setVendor('Merrono');
    setTags(['Laptop & Tablet Stand']);
    setThemeTemplate('Default product');
    setPrice(899);
    setCompareAtPrice(1450);
    setCostPerItem(560);
    setChargeTax(false);
    setInventoryTracked(true);
    setAvailableQty(5);
    setSku('BX-STAND-881');
    setBarcode('8811531075778');
    setIsPhysicalProduct(true);
    setPackageType('Store default • Sample box - 22');
    setWeight(0.35);
    setWeightUnit('kg');
    setVariantColors(['Orange', 'Silver', 'Black']);
    setMaterial('Aluminum');
    setAnglesSupported('Adjustable');
    setCompatibleDevices(['Tablet', 'Smartphone', 'Laptop']);
    setCategoryFeatures([
      'Multi-Device Compatibility',
      'Foldable & Portable',
      'Adjustable Viewing Angle',
      'Premium Aluminum Alloy',
      'Lightweight',
      'Anti-Slip Silicone Pads'
    ]);
    setActiveMetafieldKeys([]);
    setActiveMetafields({});
    setSpecificationText(
      `Material: Aluminum\nAngles Supported: Adjustable\nCompatible Device: Tablet, Smartphone, Laptop\nFeatures: Foldable, Lightweight, Portable, Adjustable\nPower Source: Manual / No Power\nProduct Type: Multi-Function Device Stand`
    );
    setWarrantyText('There is no warranty provided with this product.');
    setGoogleAgeGroup('Adult');
    setGoogleCondition('New');
    setGoogleGender('Unisex');
    setGoogleMpn('BX-STAND-881');
    setSeoTitle(
      'Multi-Function Foldable Laptop & Tablet Stand – Portable Adjustable Desk Stand'
    );
    setSeoDescription(
      'Create a comfortable and organized workspace with this Multi-Function Laptop & Tablet Stand. Designed for modern users, this adjustable stand supports laptops, tablets, and smartphones...'
    );
    setSeoHandle(
      'multi-function-foldable-laptop-tablet-stand-portable-adjustable-desk-stand'
    );
    setHasChanges(true);
  };

  // Final Save Handler
  const handleSaveProduct = () => {
    if (!name.trim()) {
      showToast('অনুগ্রহ করে প্রোডাক্টের শিরোনাম (Title) প্রদান করুন!');
      return;
    }

    // Resolve primary collection & validate active collection selection
    const selectedPrimaryCol = collectionId
      ? backendCollections.find((c) => c.id === collectionId)
      : undefined;
    const hasValidPrimary = Boolean(selectedPrimaryCol && isCollectionActive(selectedPrimaryCol));

    if (!hasValidPrimary && !isEditing) {
      setCategoryValidationError(
        'Please select an active Category (Collection) from the dropdown before saving.'
      );
      setCategoryDropdownOpen(true);
      showToast('অনুগ্রহ করে ব্যাকএন্ড কালেকশন থেকে একটি Category নির্বাচন করুন!');
      return;
    }

    if (collectionId && selectedPrimaryCol && !isCollectionActive(selectedPrimaryCol)) {
      setCategoryValidationError(
        `Collection "${selectedPrimaryCol.title}" is archived/unpublished. Please choose an active collection.`
      );
      setCategoryDropdownOpen(true);
      showToast('আর্কাইভ বা অপ্রকাশিত কালেকশন নির্বাচন করা যাবে না। অনুগ্রহ করে সক্রিয় কালেকশন দিন।');
      return;
    }

    setCategoryValidationError(null);

    const finalCategoryName = selectedPrimaryCol ? selectedPrimaryCol.title : category;
    const finalCollectionId = selectedPrimaryCol ? selectedPrimaryCol.id : undefined;

    // Resolve all assigned collection IDs & titles (deduplicated)
    const validIdsSet = new Set<string>();
    collectionIds.forEach((cid) => {
      if (backendCollections.some((c) => c.id === cid)) {
        validIdsSet.add(cid);
      }
    });
    if (finalCollectionId) {
      validIdsSet.add(finalCollectionId);
    }
    const finalCollectionIds = Array.from(validIdsSet);
    const finalCollectionNames = Array.from(
      new Set(
        finalCollectionIds
          .map((cid) => backendCollections.find((c) => c.id === cid)?.title)
          .filter((t): t is string => Boolean(t))
      )
    );

    // Build specs record from category metafields + specification text
    const specsRecord: Record<string, string> = {};

    // Add all dynamic and custom category metafields into specsRecord
    Object.entries(activeMetafields).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== '') {
        const def = availableMetafieldDefs.find((d) => d.key === k);
        const label =
          customMetafieldLabels[k] ||
          def?.label ||
          k.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase());
        const displayVal = Array.isArray(v) ? v.join(', ') : String(v);
        if (displayVal.trim()) {
          specsRecord[label] = displayVal.trim();
        }
      }
    });

    // Parse specs lines from Specification box (supports newline-separated lines and pipe-separated lines)
    if (specificationText) {
      const rawLines = specificationText.split(/[\r\n|]+/);
      rawLines.forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          const k = trimmed.slice(0, colonIdx).trim();
          const v = trimmed.slice(colonIdx + 1).trim();
          if (k && v && k.toLowerCase() !== 'features' && k.toLowerCase() !== 'feature') {
            specsRecord[k] = v;
          }
        }
      });
    }

    // Clean up any remaining Features entries from specsRecord since features are kept in features: categoryFeatures
    delete specsRecord['Features'];
    delete specsRecord['features'];
    delete specsRecord['Feature'];
    delete specsRecord['feature'];

    const discount =
      compareAtPrice > price
        ? Math.round(((compareAtPrice - price) / compareAtPrice) * 100)
        : 0;

    const finalProductSlug = getProductSlug(seoHandle || name || `product-${Date.now()}`);
    const finalProductUrl = generateProductUrl(finalCategoryName || 'products', finalProductSlug);

    const colorOpt = options.find((o) => {
      const l = o.name.toLowerCase();
      return l.includes('color') || l.includes('colour') || l === 'কালার';
    });
    const sizeOpt = options.find((o) => {
      const l = o.name.toLowerCase();
      return l.includes('size') || l === 'সাইজ';
    });

    const finalColors =
      colorOpt && colorOpt.values && colorOpt.values.length > 0
        ? colorOpt.values.map((c) => ({
            name: getDisplayNameForColor(c),
            hex: resolveOptionColorHex(c)
          }))
        : [];

    if (finalColors.length === 0) {
      delete specsRecord['Color'];
      delete specsRecord['color'];
      delete specsRecord['Colour'];
      delete specsRecord['colour'];
      delete specsRecord['কালার'];
      delete activeMetafields.color;
      delete activeMetafields.colour;
    }

    const finalSizes = sizeOpt && sizeOpt.values && sizeOpt.values.length > 0 ? sizeOpt.values : [];
    const finalVariants = options.length > 0 ? generatedVariantCombinations : [];

    const savedProduct: Product = {
      id: initialProduct?.id || `prod-${Date.now()}`,
      name: name.trim(),
      banglaName:
        initialProduct?.banglaName ||
        name.trim(),
      slug: finalProductSlug,
      url: finalProductUrl,
      category: finalCategoryName,
      collectionId: finalCollectionId,
      collectionIds: finalCollectionIds,
      taxonomyCategory: taxonomyCategory || currentTaxonomy?.name,
      needsCollectionReview: hasValidPrimary ? undefined : true,
      subcategory: productType,
      price: Number(price) || 899,
      originalPrice: Number(compareAtPrice) || Number(price),
      discountPercent: discount,
      rating: initialProduct?.rating ?? 0,
      reviewCount: initialProduct?.reviewCount ?? 0,
      images: images,
      mediaItems: recalculateMediaPositions(mediaItems),
      inStock: availableQty > 0,
      stockCount: Number(availableQty) || 0,
      soldCount: initialProduct?.soldCount || 34,
      isFlashDeal: initialProduct?.isFlashDeal ?? true,
      isFeatured: initialProduct?.isFeatured ?? true,
      brand: brand.trim() || 'BanglaXpress',
      sku: sku,
      shortDescription: (() => {
        const plain = stripHtmlToText(description);
        return plain.length > 160 ? `${plain.slice(0, 160)}...` : plain;
      })(),
      description: description,
      banglaDescription:
        initialProduct?.banglaDescription &&
        initialProduct.banglaDescription !== initialProduct.description
          ? initialProduct.banglaDescription
          : description,
      features: categoryFeatures,
      specifications: specsRecord,
      warranty: warrantyText,
      colors: finalColors,
      sizes: finalSizes,
      options: options.map((opt) => ({
        id: opt.id,
        name: opt.name,
        values: opt.values
      })),
      variants: finalVariants,
      bulkPricingTiers: (() => {
        const cleaned = normalizeBulkTiers(bulkPricingTiers);
        return cleaned.length > 0 ? cleaned : undefined;
      })(),
      tags: tags,

      // Specific Shopify PDF Fields
      status: status,
      publishing: ['All channels', 'Online Store'],
      productType: productType,
      vendor: vendor,
      collections: finalCollectionNames,
      themeTemplate: themeTemplate,
      costPerItem: costPerItem,
      chargeTax: chargeTax,
      inventoryTracked: inventoryTracked,
      continueSellingWhenOutOfStock: continueSelling,
      barcode: barcode,
      isPhysicalProduct: isPhysicalProduct,
      packageType: packageType,
      weight: weight,
      weightUnit: weightUnit,
      countryOfOrigin: countryOfOrigin,
      hsCode: hsCode,
      categoryMetafields: {
        ...activeMetafields,
        color: finalColors.map((c) => c.name),
        features: categoryFeatures
      },
      productMetafields: {
        specification: specificationText,
        warranty: warrantyText
      },
      variantMetafields: {
        googleAgeGroup: googleAgeGroup,
        googleCondition: googleCondition,
        googleGender: googleGender,
        googleMpn: googleMpn
      },
      seo: {
        ...(initialProduct?.seo || {}),
        title: seoTitle.trim() || name.trim(),
        description: seoDescription.trim(),
        ogTitle: seoTitle.trim() || name.trim(),
        ogDescription: seoDescription.trim() || stripHtmlToText(description).slice(0, 160),
        ogImage: images[0] || '',
        handle: finalProductSlug,
        url: finalProductUrl
      }
    };

    onSave(savedProduct);
    setSaveSuccess(true);
    setHasChanges(false);
    setTimeout(() => setSaveSuccess(false), 3000);
  };

  return (
    <div className="bg-[#f1f1f1] text-[#202223] min-h-screen flex flex-col font-sans pb-16">
      {/* TOP STICKY BAR (SHOPIFY POLARIS STYLE - PAGE 1 & PAGE 4) */}
      <div className="sticky top-0 z-30 bg-white border-b border-gray-200 px-4 sm:px-6 py-2.5 flex items-center justify-between shadow-xs">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg text-gray-500 hover:text-gray-900 hover:bg-gray-100 transition-colors"
            title="ফিরে যান"
          >
            <ArrowLeft className="w-4 h-4" />
          </button>
          <div className="flex items-center gap-2 text-xs truncate">
            <span className="text-gray-400">Products</span>
            <span className="text-gray-300">›</span>
            <h1 className="font-bold text-gray-900 truncate max-w-sm sm:max-w-lg">
              {name || 'Untitled product'}
            </h1>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-semibold uppercase tracking-wider ${
                status === 'active'
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-amber-100 text-amber-800'
              }`}
            >
              {status}
            </span>
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setIsDropshipQuickImportOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gradient-to-r from-blue-600 via-indigo-600 to-blue-700 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-bold transition-all shadow-xs cursor-pointer active:scale-95"
            title="সিজে ড্রপশিপিং বা যেকোনো লিংক থেকে ১-ক্লিকে সব তথ্য ও ছবি লোড করুন"
          >
            <Zap className="w-3.5 h-3.5 text-amber-300 fill-current" />
            <span>⚡ ড্রপশিপ ১-ক্লিক ইম্পোর্ট</span>
          </button>

          <button
            type="button"
            onClick={handleLoadExactShopifyPDFPreset}
            className="hidden md:flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-300 hover:bg-gray-50 text-xs font-semibold text-gray-700 transition-all shadow-xs"
            title="পিডিএফের স্ট্যান্ড প্রডাক্টের সম্পূর্ণ ডাটা লোড করুন"
          >
            <Sparkles className="w-3.5 h-3.5 text-amber-500" />
            <span>পিডিএফ ডেমো লোড করুন</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 rounded-lg border border-gray-300 text-gray-700 text-xs font-semibold hover:bg-gray-50"
          >
            বাতিল
          </button>

          <button
            type="button"
            onClick={handleSaveProduct}
            className="px-4 py-1.5 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold flex items-center gap-1.5 shadow-sm transition-all cursor-pointer active:scale-95"
          >
            <Save className="w-3.5 h-3.5" />
            <span>Save</span>
          </button>

          <button
            type="button"
            onClick={onCancel}
            className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:text-rose-600 hover:bg-rose-50 hover:border-rose-200 transition-colors cursor-pointer"
            title="Exit Product Editor"
            aria-label="Exit Product Editor"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Save Success Banner */}
      {saveSuccess && (
        <div className="bg-emerald-600 text-white px-4 py-2.5 text-center text-xs font-bold flex items-center justify-center gap-2 shadow-xs">
          <Check className="w-4 h-4" />
          <span>প্রোডাক্ট সফলভাবে শপিফাই ব্যাকএন্ডে সংরক্ষিত হয়েছে!</span>
        </div>
      )}

      {/* MAIN TWO-COLUMN CONTAINER (EXACT SHOPIFY DESKTOP LAYOUT) */}
      <div className="max-w-6xl w-full mx-auto px-3 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* ========================================================= */}
        {/* LEFT COLUMN: TITLE, DESC, MEDIA, PRICING, INVENTORY, META */}
        {/* ========================================================= */}
        <div className="lg:col-span-8 space-y-5">
          
          {/* 1. TITLE & GENERATED PRODUCT URL CARD */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <label className="block text-xs font-bold text-gray-700">
                Title (পণ্যের নাম)
              </label>
              <span className="text-[11px] text-gray-400">
                {name.length} characters
              </span>
            </div>
            <input
              type="text"
              value={name}
              onChange={(e) => {
                const newName = e.target.value;
                setName(newName);
                if (!isHandleCustomized) {
                  const autoSlug = slugify(newName);
                  setSeoHandle(autoSlug);
                }
                if (!seoTitle || seoTitle === name) {
                  setSeoTitle(newName);
                }
                // Auto-detect metafield schema & matching active backend collection from title
                if (newName.trim()) {
                  const autoMatch = detectCategoryFromTitle(newName);
                  if (autoMatch) {
                    setTaxonomyCategory(autoMatch.name);
                    setDetectedTaxonomy(autoMatch);
                    if (!hasManuallySelectedCategory && !collectionId) {
                      const matchedCol = activeCollections.find(
                        (c) =>
                          normalizeColKey(c.title) ===
                          normalizeColKey(autoMatch.storeCategoryMatch || '')
                      );
                      if (matchedCol) {
                        setCollectionId(matchedCol.id);
                        setCategory(matchedCol.title);
                        setIsAutoDetectedCategory(true);
                      }
                    }
                  }
                }
                notifyChange();
              }}
              placeholder="e.g. T900 Ultra 2 Bluetooth Calling Smartwatch with 2.09 HD Display"
              className="w-full px-3 py-2 text-sm border border-gray-300 rounded-lg outline-none focus:border-[#008060] focus:ring-1 focus:ring-[#008060] transition-all font-medium text-gray-900"
            />

            {/* Generated Product Link Banner matching user specification */}
            <div className="p-3 bg-gradient-to-r from-emerald-50/80 via-slate-50 to-emerald-50/40 border border-emerald-200/90 rounded-xl space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-950">
                  <Globe className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Generated Product Link (পণ্যের লিঙ্ক)</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      if (navigator.clipboard) {
                        navigator.clipboard.writeText(currentProductUrl);
                        setCopiedUrlToast(true);
                        setTimeout(() => setCopiedUrlToast(false), 2000);
                        showToast('প্রোডাক্ট লিঙ্ক কপি হয়েছে!');
                      }
                    }}
                    className="px-2.5 py-1 bg-white hover:bg-emerald-50 text-emerald-700 border border-emerald-300 rounded-md text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                  >
                    {copiedUrlToast ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-600" />
                        <span>Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3 text-emerald-600" />
                        <span>Copy link</span>
                      </>
                    )}
                  </button>

                  <a
                    href={currentProductUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1 hover:bg-emerald-100 text-emerald-700 rounded transition-colors"
                    title="Open product link in new tab"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              </div>

              <div className="flex items-center gap-1 text-[11px] font-mono text-emerald-800 break-all bg-white p-2 rounded-lg border border-emerald-200/70 shadow-2xs select-all">
                <span className="text-gray-400 select-none">URL:</span>
                <span className="font-bold text-emerald-700">
                  {currentProductUrl}
                </span>
              </div>
              <div className="flex items-center justify-between text-[10px] text-gray-500 pt-0.5">
                <span>
                  Category: <span className="font-semibold text-gray-700">{category}</span> • Slug: <span className="font-mono text-gray-700">{currentProductSlug}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setIsEditingSeo(true)}
                  className="text-[#008060] font-semibold hover:underline"
                >
                  Edit handle / slug
                </button>
              </div>
            </div>
          </div>

          {/* 2. DESCRIPTION CARD WITH RICH TEXT & WORD TOOLBAR (PAGE 1) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-2">
            <label className="block text-xs font-bold text-gray-700">
              Description
            </label>

            <RichTextDescriptionEditor
              value={description}
              onChange={(nextHtml) => {
                setDescription(nextHtml);
                notifyChange();
              }}
              placeholder="Write product overview, highlights, tables, links, and features..."
            />
          </div>

          {/* 3. MEDIA CARD (PAGE 1 — SYNCED WITH CENTRAL MEDIA LIBRARY) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5">
                <label className="text-xs font-bold text-gray-700 block">
                  Media
                </label>
                <p className="text-[11px] text-gray-500">
                  Drag and drop images to rearrange their order. Uploaded images automatically sync with Content → Media Library.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <select
                  value={selectedMediaFolder}
                  onChange={(e) => setSelectedMediaFolder(e.target.value as CmsMediaFolder)}
                  disabled={isUploadingMedia}
                  title="Media Library Folder"
                  className="px-2.5 py-1.5 text-[11px] font-semibold border border-gray-300 rounded-lg bg-gray-50 text-gray-700 outline-none focus:border-[#008060]"
                >
                  {availableMediaFolders.map((folder) => (
                    <option key={folder} value={folder}>
                      Folder: {folder}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => setIsMediaLibraryOpen(true)}
                  disabled={isUploadingMedia}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-[#008060]/30 bg-emerald-50 hover:bg-emerald-100 text-[#008060] text-[11px] font-bold transition-colors cursor-pointer disabled:opacity-50"
                >
                  <FolderOpen className="w-3.5 h-3.5" />
                  <span>Select from Media Library</span>
                </button>
                <span className="text-[11px] text-gray-400 font-medium pl-1">
                  {images.length} টি ছবি
                </span>
              </div>
            </div>

            {/* Upload progress indicator */}
            {isUploadingMedia && uploadProgress && (
              <div className="p-2.5 rounded-lg bg-sky-50 border border-sky-200 space-y-1.5">
                <div className="flex items-center justify-between text-[11px] font-semibold text-sky-800">
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                    {uploadStatus || 'আপলোড হচ্ছে...'}
                  </span>
                  <span>
                    {uploadProgress.current} / {uploadProgress.total}
                  </span>
                </div>
                <div className="w-full h-1.5 bg-sky-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#008060] transition-all duration-200"
                    style={{
                      width: `${Math.max(
                        10,
                        Math.round((uploadProgress.current / Math.max(1, uploadProgress.total)) * 100)
                      )}%`
                    }}
                  />
                </div>
              </div>
            )}

            {/* Upload status confirmation */}
            {!isUploadingMedia && uploadStatus && (
              <div className="text-xs text-emerald-700 font-semibold bg-emerald-50 border border-emerald-200 px-3 py-2 rounded-lg flex items-center justify-between gap-2">
                <span>{uploadStatus}</span>
                <button
                  type="button"
                  onClick={() => setUploadStatus(null)}
                  className="text-emerald-600 hover:text-emerald-900 cursor-pointer"
                  aria-label="Dismiss status"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Upload validation / failure error */}
            {uploadError && (
              <div className="text-xs text-rose-700 font-semibold bg-rose-50 border border-rose-200 px-3 py-2 rounded-lg flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  {uploadError}
                </span>
                <button
                  type="button"
                  onClick={() => setUploadError(null)}
                  className="text-rose-600 hover:text-rose-900 cursor-pointer"
                  aria-label="Dismiss error"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              </div>
            )}

            {/* Drag & Drop Sortable Media Gallery Grid */}
            <SortableMediaGallery
              items={mediaItems}
              onReorder={handleReorderMedia}
              onSetCover={handleSetCoverMedia}
              onDelete={handleDeleteMedia}
              onTriggerUpload={() => {
                if (!isUploadingMedia) fileInputRef.current?.click();
              }}
              onOpenLibrary={() => {
                if (!isUploadingMedia) setIsMediaLibraryOpen(true);
              }}
            />

            <input
              ref={fileInputRef}
              type="file"
              multiple
              accept="image/jpeg,image/jpg,image/png,image/webp,image/avif,image/gif,image/svg+xml"
              onChange={handleFileUpload}
              className="hidden"
            />

            {/* Or add from URL */}
            <div className="flex gap-2 pt-1">
              <input
                type="text"
                value={imageUrlInput}
                disabled={isUploadingMedia}
                onChange={(e) => setImageUrlInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    handleAddImageUrl();
                  }
                }}
                placeholder="অথবা সরাসরি ছবির ওয়েব লিঙ্ক দিন (https://...)"
                className="flex-1 px-3 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] disabled:bg-gray-50"
              />
              <button
                type="button"
                disabled={isUploadingMedia || !imageUrlInput.trim()}
                onClick={handleAddImageUrl}
                className="px-3 py-1.5 bg-gray-800 hover:bg-gray-900 text-white rounded-lg text-xs font-semibold cursor-pointer disabled:opacity-50"
              >
                Add URL
              </button>
            </div>

            {/* Central Media Library Multi-Select Modal */}
            <MediaLibraryPickerModal
              open={isMediaLibraryOpen}
              onClose={() => setIsMediaLibraryOpen(false)}
              existingUrls={images}
              defaultFolder={selectedMediaFolder}
              multiple
              title="Select Product Images from Media Library"
              onSelect={handleAttachLibraryAssets}
            />
          </div>

          {/* 4. CATEGORY CARD (DYNAMICALLY SYNCHRONIZED WITH BACKEND COLLECTIONS) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <label className="text-xs font-bold text-gray-800 flex items-center gap-2">
                <span>Category</span>
                {isAutoDetectedCategory && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-purple-50 text-purple-700 border border-purple-200 animate-in fade-in">
                    <Sparkles className="w-2.5 h-2.5 text-purple-600" />
                    Auto-matched
                  </span>
                )}
                {primaryCollectionStatus.state === 'valid' && (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">
                    Synced with Collections
                  </span>
                )}
              </label>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void fetchBackendCollections()}
                  className="text-[11px] text-gray-600 hover:text-gray-900 font-medium flex items-center gap-1 cursor-pointer bg-gray-50 hover:bg-gray-100 px-2 py-0.5 rounded border border-gray-200 transition-colors"
                  title="Refresh categories from backend Collections"
                >
                  <RefreshCw className={`w-2.5 h-2.5 ${collectionsLoading ? 'animate-spin' : ''}`} />
                  <span>Sync</span>
                </button>
                {name.trim() && (
                  <button
                    type="button"
                    onClick={handleReRunAutoDetection}
                    className="text-[11px] text-purple-700 hover:text-purple-900 font-medium flex items-center gap-1 cursor-pointer bg-purple-50/60 hover:bg-purple-100/70 px-2 py-0.5 rounded border border-purple-200 transition-colors"
                    title="Match backend collection & metafield schema from product title"
                  >
                    <Sparkles className="w-2.5 h-2.5" />
                    <span>Auto-match</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setNewCollectionError(null);
                    setIsNewCategoryModalOpen(true);
                  }}
                  className="text-[11px] font-bold text-[#008060] hover:text-[#004e3a] flex items-center gap-1 cursor-pointer bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200"
                >
                  <Plus className="w-3 h-3" />
                  <span>+ নতুন ক্যাটাগরি</span>
                </button>
              </div>
            </div>

            {/* Searchable Backend Collection Dropdown (A-Z sorted) */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setCategoryDropdownOpen((prev) => !prev)}
                className={`w-full flex items-center justify-between gap-2 pl-3.5 pr-3 py-2.5 text-xs rounded-lg bg-white outline-none transition-all cursor-pointer text-left ${
                  categoryValidationError ||
                  primaryCollectionStatus.state === 'missing' ||
                  primaryCollectionStatus.state === 'archived' ||
                  primaryCollectionStatus.state === 'unlinked'
                    ? 'border-2 border-amber-500 ring-2 ring-amber-100 font-semibold text-gray-900'
                    : isAutoDetectedCategory
                    ? 'border-2 border-purple-500/90 ring-2 ring-purple-100 font-semibold text-gray-900'
                    : 'border border-gray-300 hover:border-gray-400 focus:border-[#008060] focus:ring-2 focus:ring-[#008060]/15 font-medium text-gray-900'
                }`}
              >
                <span className="truncate flex items-center gap-2">
                  <Folder className="w-3.5 h-3.5 text-[#008060] shrink-0" />
                  {collectionsLoading && activeCollections.length === 0 ? (
                    <span className="text-gray-400">Loading active collections...</span>
                  ) : primaryCollectionStatus.collection ? (
                    <span className="text-gray-900 font-semibold">
                      {primaryCollectionStatus.collection.title}
                    </span>
                  ) : category ? (
                    <span className="text-amber-800 font-semibold">
                      {category} (Needs review)
                    </span>
                  ) : (
                    <span className="text-gray-400">
                      Select an active collection category (A–Z)...
                    </span>
                  )}
                </span>
                <ChevronsUpDown className="w-4 h-4 text-gray-500 shrink-0" />
              </button>

              {categoryDropdownOpen && (
                <>
                  <div
                    className="fixed inset-0 z-20"
                    onClick={() => setCategoryDropdownOpen(false)}
                  />
                  <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-30 overflow-hidden">
                    <div className="p-2 border-b border-gray-100 bg-gray-50/70">
                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-gray-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                        <input
                          type="text"
                          value={categorySearchQuery}
                          onChange={(e) => setCategorySearchQuery(e.target.value)}
                          placeholder="Search active collections..."
                          className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                          autoFocus
                        />
                      </div>
                    </div>

                    <div className="max-h-60 overflow-y-auto divide-y divide-gray-50 p-1">
                      {collectionsError ? (
                        <div className="p-3 text-center text-xs text-rose-600 space-y-1.5">
                          <p>{collectionsError}</p>
                          <button
                            type="button"
                            onClick={() => void fetchBackendCollections()}
                            className="px-2.5 py-1 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold cursor-pointer"
                          >
                            Retry sync
                          </button>
                        </div>
                      ) : filteredPrimaryCollections.length === 0 ? (
                        <div className="p-4 text-center text-xs text-gray-500">
                          {activeCollections.length === 0
                            ? 'No active collections found. Create a collection first.'
                            : `No active collection matching "${categorySearchQuery}"`}
                        </div>
                      ) : (
                        filteredPrimaryCollections.map((col) => {
                          const isSelected = collectionId === col.id;
                          return (
                            <button
                              key={col.id}
                              type="button"
                              onClick={() => handleSelectPrimaryCollection(col)}
                              className={`w-full text-left px-3 py-2 rounded-lg text-xs flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                                isSelected
                                  ? 'bg-emerald-50 text-emerald-900 font-bold'
                                  : 'hover:bg-gray-50 text-gray-800'
                              }`}
                            >
                              <div className="flex items-center gap-2 min-w-0">
                                <img
                                  src={col.image || '/favicon.svg'}
                                  alt=""
                                  onError={(e) => {
                                    e.currentTarget.src = '/favicon.svg';
                                  }}
                                  className="w-5 h-5 rounded object-cover border border-gray-200 shrink-0"
                                />
                                <span className="truncate">{col.title}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[10px] text-gray-400">
                                  {col.productsCount ?? 0} items
                                </span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-[#008060]" />}
                              </div>
                            </button>
                          );
                        })
                      )}
                    </div>

                    <div className="px-3 py-2 border-t border-gray-100 bg-gray-50 flex items-center justify-between text-[11px]">
                      <span className="text-gray-500">
                        {activeCollections.length} active collection{activeCollections.length === 1 ? '' : 's'} (A–Z)
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setCategoryDropdownOpen(false);
                          setNewCategoryName(categorySearchQuery.trim());
                          setNewCollectionError(null);
                          setIsNewCategoryModalOpen(true);
                        }}
                        className="font-bold text-[#008060] hover:text-[#004e3a] flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3 h-3" />
                        <span>Create collection</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>

            {/* Admin warning for deleted, archived, or legacy unlinked category assignments */}
            {(categoryValidationError || primaryCollectionStatus.warning) && (
              <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-[11px] text-amber-900 flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                <div className="space-y-1 flex-1">
                  <p className="font-semibold">
                    {categoryValidationError || primaryCollectionStatus.warning}
                  </p>
                  <button
                    type="button"
                    onClick={() => setCategoryDropdownOpen(true)}
                    className="text-[11px] font-bold text-[#008060] hover:underline cursor-pointer"
                  >
                    Reassign to an active collection →
                  </button>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap text-[11px] text-gray-400">
              <span>
                Populated dynamically from Shop Admin Panel → Products → Collections (A–Z)
              </span>
              {currentTaxonomy?.shortName && (
                <span className="text-[10.5px] text-gray-500">
                  Metafield schema: <strong className="text-gray-700">{currentTaxonomy.shortName}</strong>
                </span>
              )}
            </div>
          </div>

          {/* 5. PRICING CARD (PAGE 2) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h3 className="text-xs font-bold text-gray-900">Pricing</h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  Price
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">
                    ৳
                  </span>
                  <input
                    type="number"
                    value={price}
                    onChange={(e) => {
                      setPrice(Number(e.target.value));
                      notifyChange();
                    }}
                    className="w-full pl-7 pr-3 py-2 text-xs font-mono font-bold border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  Compare-at price
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">
                    ৳
                  </span>
                  <input
                    type="number"
                    value={compareAtPrice}
                    onChange={(e) => {
                      setCompareAtPrice(Number(e.target.value));
                      notifyChange();
                    }}
                    className="w-full pl-7 pr-3 py-2 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                  />
                </div>
              </div>
            </div>

            {/* Cost per item & Profit Calculator */}
            <div className="pt-3 border-t border-gray-100 grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  Cost per item
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400 text-xs font-bold">
                    ৳
                  </span>
                  <input
                    type="number"
                    value={costPerItem}
                    onChange={(e) => {
                      setCostPerItem(Number(e.target.value));
                      notifyChange();
                    }}
                    className="w-full pl-7 pr-3 py-2 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                  />
                </div>
              </div>

              <div>
                <span className="block text-[11px] text-gray-500 mb-1">Profit</span>
                <p className="text-xs font-mono font-bold text-gray-900 py-2">
                  ৳{profit.toFixed(2)}
                </p>
              </div>

              <div>
                <span className="block text-[11px] text-gray-500 mb-1">Margin</span>
                <p className="text-xs font-mono font-bold text-emerald-600 py-2">
                  {margin}%
                </p>
              </div>
            </div>

            {/* Tax Checkbox */}
            <label className="flex items-center gap-2 cursor-pointer pt-2 select-none">
              <input
                type="checkbox"
                checked={chargeTax}
                onChange={(e) => {
                  setChargeTax(e.target.checked);
                  notifyChange();
                }}
                className="w-4 h-4 text-[#008060] rounded"
              />
              <span className="text-xs text-gray-700">
                Charge tax on this product
              </span>
            </label>

            {/* Bulk & Tiered Volume Discounts */}
            <div className="pt-4 mt-2 border-t border-gray-200 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="flex items-center gap-1.5">
                    <Layers className="w-3.5 h-3.5 text-[#008060]" />
                    <h4 className="text-xs font-bold text-gray-900">
                      Bulk & Tiered Volume Discounts
                    </h4>
                    {bulkPricingTiers.length > 0 && (
                      <span className="px-2 py-0.5 rounded-md bg-emerald-50 text-[#008060] border border-emerald-200 text-[10px] font-bold">
                        {normalizeBulkTiers(bulkPricingTiers).length} Active
                      </span>
                    )}
                  </div>
                  <p className="text-[11px] text-gray-500 mt-0.5">
                    Reward multi-unit buyers (e.g., Buy 5, get 10% off). Calculated automatically in cart & checkout.
                  </p>
                </div>

                <div className="flex items-center gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={() => handleApplyBulkPreset('standard')}
                    className="px-2.5 py-1 rounded-lg border border-gray-300 bg-gray-50 hover:bg-gray-100 text-[11px] font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    + Preset (3/5/10+)
                  </button>
                  <button
                    type="button"
                    onClick={() => handleApplyBulkPreset('wholesale')}
                    className="px-2.5 py-1 rounded-lg border border-gray-300 bg-gray-50 hover:bg-gray-100 text-[11px] font-semibold text-gray-700 transition-colors cursor-pointer"
                  >
                    + Wholesale (5/10/20+)
                  </button>
                  <button
                    type="button"
                    onClick={handleAddBulkTier}
                    className="px-2.5 py-1 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-[11px] font-bold inline-flex items-center gap-1 transition-colors cursor-pointer shadow-2xs"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Add Tier</span>
                  </button>
                </div>
              </div>

              {bulkPricingTiers.length === 0 ? (
                <div className="p-3.5 rounded-xl border border-dashed border-gray-300 bg-gray-50/70 text-center space-y-1">
                  <p className="text-xs font-medium text-gray-600">
                    No bulk pricing tiers configured yet.
                  </p>
                  <p className="text-[11px] text-gray-400">
                    Click &ldquo;+ Add Tier&rdquo; or use a preset above to set automatic quantity discounts.
                  </p>
                </div>
              ) : (
                <div className="border border-gray-200 rounded-xl overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-gray-50 border-b border-gray-200 text-[10.5px] font-bold text-gray-500 uppercase">
                        <tr>
                          <th className="py-2 px-3">Min Qty</th>
                          <th className="py-2 px-3">Discount %</th>
                          <th className="py-2 px-3">Tier Label (Optional)</th>
                          <th className="py-2 px-3">Tier Unit Price</th>
                          <th className="py-2 px-3">Est. Unit Profit</th>
                          <th className="py-2 px-2 text-right">Action</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 bg-white">
                        {bulkPricingTiers.map((tier, idx) => {
                          const discPct = Math.max(0, Math.min(95, Number(tier.discountPercent) || 0));
                          const tierUnitPrice = Math.round((Number(price) || 0) * (1 - discPct / 100));
                          const tierProfit = tierUnitPrice - (Number(costPerItem) || 0);
                          const isInvalidQty = (Number(tier.minQuantity) || 0) < 2;
                          const isInvalidDisc = discPct <= 0;

                          return (
                            <tr key={tier.id || idx} className="hover:bg-gray-50/60">
                              <td className="py-2 px-3">
                                <div className="flex items-center gap-1">
                                  <input
                                    type="number"
                                    min={2}
                                    value={tier.minQuantity}
                                    onChange={(e) =>
                                      handleUpdateBulkTier(idx, {
                                        minQuantity: Math.max(1, parseInt(e.target.value || '2', 10))
                                      })
                                    }
                                    className={`w-16 px-2 py-1 text-xs font-mono font-bold border rounded-lg outline-none focus:border-[#008060] ${
                                      isInvalidQty ? 'border-rose-400 bg-rose-50' : 'border-gray-300'
                                    }`}
                                  />
                                  <span className="text-[11px] text-gray-500">+ units</span>
                                </div>
                              </td>
                              <td className="py-2 px-3">
                                <div className="relative w-20">
                                  <input
                                    type="number"
                                    min={1}
                                    max={95}
                                    step={1}
                                    value={tier.discountPercent}
                                    onChange={(e) =>
                                      handleUpdateBulkTier(idx, {
                                        discountPercent: Math.max(0, Math.min(95, Number(e.target.value)))
                                      })
                                    }
                                    className={`w-full pl-2 pr-6 py-1 text-xs font-mono font-bold border rounded-lg outline-none focus:border-[#008060] ${
                                      isInvalidDisc ? 'border-rose-400 bg-rose-50' : 'border-gray-300'
                                    }`}
                                  />
                                  <span className="absolute right-2 top-1/2 -translate-y-1/2 text-[11px] font-bold text-gray-400">
                                    %
                                  </span>
                                </div>
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={tier.label || ''}
                                  onChange={(e) => handleUpdateBulkTier(idx, { label: e.target.value })}
                                  placeholder="e.g. Bulk Saver"
                                  className="w-32 px-2 py-1 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                                />
                              </td>
                              <td className="py-2 px-3 font-mono font-bold text-gray-900">
                                ৳{tierUnitPrice.toLocaleString()}
                                <span className="block text-[10px] font-normal text-emerald-700">
                                  Save ৳{Math.max(0, (Number(price) || 0) - tierUnitPrice).toLocaleString()}/ea
                                </span>
                              </td>
                              <td className="py-2 px-3 font-mono font-bold">
                                <span className={tierProfit >= 0 ? 'text-emerald-600' : 'text-rose-600'}>
                                  ৳{tierProfit.toLocaleString()}
                                </span>
                              </td>
                              <td className="py-2 px-2 text-right">
                                <button
                                  type="button"
                                  onClick={() => handleRemoveBulkTier(idx)}
                                  className="p-1.5 text-gray-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                  title="Remove tier"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                  <div className="px-3 py-2 bg-gray-50 border-t border-gray-200 flex items-center justify-between text-[11px] text-gray-500">
                    <span>Tiers are sorted automatically by minimum quantity upon save.</span>
                    <button
                      type="button"
                      onClick={() => {
                        setBulkPricingTiers([]);
                        notifyChange();
                      }}
                      className="text-rose-600 hover:text-rose-800 font-semibold cursor-pointer"
                    >
                      Clear all tiers
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 6. INVENTORY CARD (PAGE 2) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-gray-900">Inventory</h3>
              <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 select-none">
                <span>Inventory tracked</span>
                <input
                  type="checkbox"
                  checked={inventoryTracked}
                  onChange={(e) => {
                    setInventoryTracked(e.target.checked);
                    notifyChange();
                  }}
                  className="w-4 h-4 text-[#008060] rounded"
                />
              </label>
            </div>

            {/* Locations Table */}
            <div className="border border-gray-200 rounded-lg overflow-hidden text-xs">
              <table className="w-full text-left">
                <thead className="bg-gray-50 border-b border-gray-200 text-[10.5px] uppercase font-bold text-gray-500">
                  <tr>
                    <th className="p-2.5">Locations</th>
                    <th className="p-2.5 text-center">Unavailable</th>
                    <th className="p-2.5 text-center">Committed</th>
                    <th className="p-2.5 text-right">Available</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-gray-100 font-medium">
                  <tr>
                    <td className="p-2.5 text-gray-800">Shop location</td>
                    <td className="p-2.5 text-center text-gray-400">{unavailableQty}</td>
                    <td className="p-2.5 text-center text-gray-400">{committedQty}</td>
                    <td className="p-2.5 text-right">
                      <input
                        type="number"
                        value={availableQty}
                        onChange={(e) => {
                          setAvailableQty(Number(e.target.value));
                          notifyChange();
                        }}
                        className="w-20 px-2 py-1 text-right text-xs font-mono font-bold border border-gray-300 rounded outline-none focus:border-[#008060]"
                      />
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  SKU (Stock Keeping Unit)
                </label>
                <input
                  type="text"
                  value={sku}
                  onChange={(e) => {
                    setSku(e.target.value);
                    notifyChange();
                  }}
                  className="w-full px-3 py-2 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  Barcode (ISBN, UPC, GTIN, etc.)
                </label>
                <input
                  type="text"
                  value={barcode}
                  onChange={(e) => {
                    setBarcode(e.target.value);
                    notifyChange();
                  }}
                  className="w-full px-3 py-2 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                />
              </div>
            </div>

            <label className="flex items-center gap-2 cursor-pointer pt-1 select-none">
              <input
                type="checkbox"
                checked={continueSelling}
                onChange={(e) => {
                  setContinueSelling(e.target.checked);
                  notifyChange();
                }}
                className="w-4 h-4 text-[#008060] rounded"
              />
              <span className="text-xs text-gray-700">
                Continue selling when out of stock
              </span>
            </label>
          </div>

          {/* 7. SHIPPING CARD (PAGE 2) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-gray-900">Shipping</h3>
              <label className="flex items-center gap-2 cursor-pointer text-xs text-gray-600 select-none">
                <span>Physical product</span>
                <input
                  type="checkbox"
                  checked={isPhysicalProduct}
                  onChange={(e) => {
                    setIsPhysicalProduct(e.target.checked);
                    notifyChange();
                  }}
                  className="w-4 h-4 text-[#008060] rounded"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  Package
                </label>
                <select
                  value={packageType}
                  onChange={(e) => {
                    setPackageType(e.target.value);
                    notifyChange();
                  }}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white outline-none focus:border-[#008060]"
                >
                  <option value="Store default • Sample box - 22">
                    Store default • Sample box - 22
                  </option>
                  <option value="Small Pouch (Flyer)">Small Pouch (Flyer)</option>
                  <option value="Standard Carton">Standard Carton</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-gray-600 mb-1">
                  Product weight
                </label>
                <div className="flex gap-2">
                  <input
                    type="number"
                    step="0.01"
                    value={weight}
                    onChange={(e) => {
                      setWeight(Number(e.target.value));
                      notifyChange();
                    }}
                    className="flex-1 px-3 py-2 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                  />
                  <select
                    value={weightUnit}
                    onChange={(e) => {
                      setWeightUnit(e.target.value as any);
                      notifyChange();
                    }}
                    className="w-20 px-2 py-2 text-xs border border-gray-300 rounded-lg bg-white outline-none focus:border-[#008060]"
                  >
                    <option value="kg">kg</option>
                    <option value="g">g</option>
                    <option value="lb">lb</option>
                    <option value="oz">oz</option>
                  </select>
                </div>
              </div>
            </div>

            {/* Customs Information Toggle */}
            <div className="pt-2 border-t border-gray-100">
              <button
                type="button"
                onClick={() => setShowCustoms(!showCustoms)}
                className="text-xs text-[#008060] font-semibold flex items-center gap-1 hover:underline"
              >
                <span>Country of origin & HS Code</span>
                {showCustoms ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
              </button>

              {showCustoms && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-3">
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">
                      Country/Region of origin
                    </label>
                    <input
                      type="text"
                      value={countryOfOrigin}
                      onChange={(e) => {
                        setCountryOfOrigin(e.target.value);
                        notifyChange();
                      }}
                      className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                    />
                  </div>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">
                      HS (Harmonized System) code
                    </label>
                    <input
                      type="text"
                      value={hsCode}
                      onChange={(e) => {
                        setHsCode(e.target.value);
                        notifyChange();
                      }}
                      className="w-full px-3 py-2 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                    />
                  </div>
                </div>
              )}
            </div>
          </div>

          {/* 8. VARIANTS CARD (EXACT SHOPIFY POLARIS REPLICA MATCHING IMAGES 1 & 2) */}
          <div className="bg-white p-5 rounded-2xl border border-gray-200 shadow-xs space-y-4 relative">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-gray-100 pb-3">
              <div>
                <h3 className="text-sm font-bold text-gray-900">Variants</h3>
                <p className="text-xs text-gray-500">
                  Add options like size or color to manage multi-attribute variants.
                </p>
              </div>

              {/* Category Breadcrumb & Quick Recommendation Chips (from Image 1) */}
              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-[11px] font-bold text-gray-600 bg-gray-100 px-2.5 py-1 rounded-lg">
                  {productType || 'T-Shirts'} <span className="text-gray-400 font-normal">in</span> {category || 'Clothing Tops'}
                </span>
                <div className="flex items-center gap-1.5 flex-wrap">
                  {CATEGORY_SUGGESTIONS.map((sug) => {
                    const alreadyAdded = options.some((o) => o.name.toLowerCase() === sug.toLowerCase());
                    if (alreadyAdded) return null;
                    return (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => handleAddOptionByName(sug)}
                        className="text-[11px] font-semibold text-gray-600 hover:text-gray-900 bg-gray-100 hover:bg-gray-200 px-2 py-0.5 rounded-md transition-colors cursor-pointer border border-gray-200 flex items-center gap-1"
                      >
                        <Plus className="w-3 h-3" />
                        <span>{sug}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* Helper to render the option picker popover right where it was triggered */}
            {(() => {
              const renderOptionPickerPopover = () => {
                if (!showOptionPicker) return null;
                const filtered = RECOMMENDED_OPTIONS.filter((opt) =>
                  opt.toLowerCase().includes(optionSearchQuery.toLowerCase())
                );
                return (
                  <div className="absolute z-50 left-0 top-full mt-2 w-72 bg-white rounded-xl shadow-2xl border border-gray-200 p-2.5 space-y-2 animate-in fade-in zoom-in-95">
                    {/* Search Input */}
                    <div className="relative">
                      <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                      <input
                        type="text"
                        value={optionSearchQuery}
                        onChange={(e) => setOptionSearchQuery(e.target.value)}
                        placeholder="Search"
                        autoFocus
                        className="w-full pl-8 pr-7 py-1.5 text-xs border border-blue-600 rounded-lg outline-none ring-2 ring-blue-100 font-medium"
                      />
                      {optionSearchQuery && (
                        <button
                          type="button"
                          onClick={() => setOptionSearchQuery('')}
                          className="absolute right-2 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>

                    {/* Recommended Header */}
                    <div className="text-[11px] font-bold text-gray-500 px-2 pt-1 uppercase tracking-wider">
                      Recommended
                    </div>

                    {/* Recommended List */}
                    <div className="max-h-56 overflow-y-auto space-y-0.5 scrollbar-thin">
                      {filtered.map((optName) => {
                        const isAdded = options.some((o) => o.name.toLowerCase() === optName.toLowerCase());
                        return (
                          <button
                            key={optName}
                            type="button"
                            onClick={() => handleAddOptionByName(optName)}
                            disabled={isAdded}
                            className={`w-full text-left px-3 py-1.5 text-xs rounded-lg transition-colors flex items-center justify-between cursor-pointer ${
                              isAdded
                                ? 'text-gray-400 bg-gray-50 cursor-not-allowed'
                                : 'text-gray-800 hover:bg-gray-100 font-medium'
                            }`}
                          >
                            <span>{optName}</span>
                            {isAdded && <span className="text-[10px] text-gray-400">Added</span>}
                          </button>
                        );
                      })}
                      {filtered.length === 0 && (
                        <p className="text-xs text-gray-400 px-2 py-1">No options match "{optionSearchQuery}"</p>
                      )}
                    </div>

                    {/* Create Custom Option */}
                    <div className="pt-2 border-t border-gray-100">
                      {optionSearchQuery.trim() ? (
                        <button
                          type="button"
                          onClick={() => handleAddOptionByName(optionSearchQuery.trim())}
                          className="w-full text-left px-2 py-1.5 text-xs font-semibold text-blue-600 hover:bg-blue-50 rounded-lg flex items-center gap-1.5 cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Create custom option "{optionSearchQuery.trim()}"</span>
                        </button>
                      ) : (
                        <div className="flex items-center gap-1.5 px-1">
                          <input
                            type="text"
                            value={customOptionName}
                            onChange={(e) => setCustomOptionName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') {
                                e.preventDefault();
                                handleAddOptionByName(customOptionName);
                              }
                            }}
                            placeholder="Custom option name..."
                            className="flex-1 px-2.5 py-1 text-xs border border-gray-200 rounded-lg outline-none focus:border-blue-600"
                          />
                          <button
                            type="button"
                            onClick={() => handleAddOptionByName(customOptionName)}
                            disabled={!customOptionName.trim()}
                            className="px-2.5 py-1 bg-gray-900 text-white rounded-lg text-xs font-bold disabled:opacity-40 cursor-pointer"
                          >
                            Add
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              };

              return (
                <>
                  {/* If no options yet, show + Add options like size or color button */}
                  {options.length === 0 && (
                    <div className="relative pt-2 inline-block">
                      <button
                        type="button"
                        onClick={() => setShowOptionPicker(!showOptionPicker)}
                        className="inline-flex items-center gap-2 text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Add options like size or color</span>
                      </button>
                      {renderOptionPickerPopover()}
                    </div>
                  )}

                  {/* LIST OF OPTIONS (EXACT TO SHOPIFY SCREENSHOT) */}
                  {options.length > 0 && (
                    <div className="space-y-3 pt-1">
                      {options.map((opt) => (
                        <div key={opt.id}>
                          {opt.isEditing ? (
                            /* ACTIVE OPTION EDITING CARD (EXACT AS IMAGE 2) */
                            <div className="border border-gray-200 rounded-xl p-4 bg-white space-y-3.5 shadow-2xs">
                              {/* Top Row with Drag Handle, Label, and Pill Badge */}
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-2">
                                  <GripVertical className="w-4 h-4 text-gray-400 cursor-grab" />
                                  <label className="text-xs font-bold text-gray-800">Option name</label>
                                </div>
                                <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-sky-50 text-sky-700 border border-sky-200 flex items-center gap-1.5">
                                  <Database className="w-3 h-3 text-sky-600" />
                                  <span>{opt.name}</span>
                                </span>
                              </div>

                              {/* Option Name Input */}
                              <input
                                type="text"
                                value={opt.name}
                                onChange={(e) => handleUpdateOptionName(opt.id, e.target.value)}
                                className="w-full px-3.5 py-2 text-xs border border-gray-300 rounded-xl outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-100 font-medium bg-white"
                                placeholder="Option name (e.g. Size)"
                              />

                              {/* Value Input and Tags */}
                              <div className="space-y-2.5">
                                <div className="flex items-center justify-between">
                                  <label className="text-xs font-bold text-gray-800">Option values</label>
                                  {isColorOptionName(opt.name) && (
                                    <span className="text-[11px] text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full font-bold flex items-center gap-1">
                                      <Sparkles className="w-3 h-3 text-amber-500" />
                                      <span>HEX Auto-detect Active</span>
                                    </span>
                                  )}
                                </div>

                                {/* Existing Values Badges */}
                                {opt.values.length > 0 && (
                                  <div className="flex flex-wrap items-center gap-1.5 p-2 bg-gray-50/80 rounded-xl border border-gray-200">
                                    {opt.values.map((val, vIdx) => {
                                      const isColor = isColorOptionName(opt.name);
                                      const colorHex = isColor ? resolveOptionColorHex(val) : '';
                                      const analysis = isColor ? detectColorName(colorHex || val) : null;
                                      const displayName = isColor ? getDisplayNameForColor(val) : val;
                                      const isRenamingThis =
                                        isColor &&
                                        editingColorChip?.optId === opt.id &&
                                        editingColorChip?.oldVal === val;

                                      return (
                                        <span
                                          key={vIdx}
                                          className="px-3 py-1 bg-white border border-gray-300 rounded-lg text-xs font-semibold text-gray-800 flex items-center gap-2 shadow-2xs group relative"
                                          title={
                                            analysis
                                              ? `${displayName} (${colorHex}): ${analysis.description}`
                                              : val
                                          }
                                        >
                                          {isColor && (
                                            <span
                                              className="w-3.5 h-3.5 rounded-full border border-black/20 shrink-0 shadow-2xs"
                                              style={{ backgroundColor: colorHex }}
                                            />
                                          )}
                                          {isRenamingThis ? (
                                            <span className="inline-flex items-center gap-1">
                                              <input
                                                type="text"
                                                autoFocus
                                                value={editingColorChip.draftName}
                                                onChange={(e) =>
                                                  setEditingColorChip((prev) =>
                                                    prev ? { ...prev, draftName: e.target.value } : null
                                                  )
                                                }
                                                onKeyDown={(e) => {
                                                  if (e.key === 'Enter') {
                                                    e.preventDefault();
                                                    handleRenameColorOptionValue(opt.id, val, editingColorChip.draftName);
                                                  } else if (e.key === 'Escape') {
                                                    e.preventDefault();
                                                    setEditingColorChip(null);
                                                  }
                                                }}
                                                className="w-32 px-1.5 py-0.5 text-xs font-semibold border border-blue-500 rounded outline-none bg-blue-50/40"
                                                placeholder="Shopfront name"
                                              />
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleRenameColorOptionValue(opt.id, val, editingColorChip.draftName)
                                                }
                                                className="text-emerald-600 hover:text-emerald-700 cursor-pointer"
                                                title="Save display name"
                                              >
                                                <Check className="w-3.5 h-3.5" />
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => setEditingColorChip(null)}
                                                className="text-gray-400 hover:text-gray-600 cursor-pointer"
                                                title="Cancel"
                                              >
                                                <X className="w-3.5 h-3.5" />
                                              </button>
                                            </span>
                                          ) : (
                                            <>
                                              <span>{displayName}</span>
                                              {isColor && (
                                                <>
                                                  <span className="font-mono text-[10px] text-gray-500 font-bold uppercase bg-gray-50 px-1 py-0.2 rounded border border-gray-200">
                                                    {colorHex}
                                                  </span>
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setEditingColorChip({
                                                        optId: opt.id,
                                                        oldVal: val,
                                                        draftName: displayName
                                                      })
                                                    }
                                                    className="text-gray-400 hover:text-blue-600 transition-colors cursor-pointer"
                                                    title="Edit shopfront color name"
                                                  >
                                                    <Pencil className="w-3 h-3" />
                                                  </button>
                                                </>
                                              )}
                                            </>
                                          )}
                                          <button
                                            type="button"
                                            onClick={() => handleRemoveOptionValue(opt.id, val)}
                                            className="text-gray-400 hover:text-rose-600 transition-colors cursor-pointer text-base leading-none font-bold ml-0.5"
                                            title="Remove value"
                                          >
                                            ×
                                          </button>
                                        </span>
                                      );
                                    })}
                                  </div>
                                )}

                                {/* Input to Add Values */}
                                {(() => {
                                  const isColor = isColorOptionName(opt.name);
                                  const currentVal = editingOptionValues[opt.id]?.trim() || '';
                                  const analysis = isColor && currentVal ? detectColorName(currentVal) : null;
                                  const customDisplayName = editingColorDisplayNames[opt.id] ?? '';
                                  const resolvedShopfrontName =
                                    customDisplayName.trim() || analysis?.name || '';

                                  return (
                                    <div className="space-y-2">
                                      <div className="flex items-center gap-2">
                                        {/* Color Palette / Picker Trigger */}
                                        {isColor && (
                                          <div
                                            className="relative shrink-0 flex items-center"
                                            title="Click to pick a color or enter HEX code"
                                          >
                                            <input
                                              type="color"
                                              value={analysis ? analysis.hex : '#F54927'}
                                              onChange={(e) => {
                                                const hexVal = e.target.value.toUpperCase();
                                                const detected = detectColorName(hexVal);
                                                setEditingOptionValues((prev) => ({
                                                  ...prev,
                                                  [opt.id]: hexVal
                                                }));
                                                setEditingColorDisplayNames((prev) => ({
                                                  ...prev,
                                                  [opt.id]: detected.name
                                                }));
                                              }}
                                              className="w-9 h-9 rounded-xl border border-gray-300 p-0.5 bg-white shadow-2xs cursor-pointer hover:border-gray-400 transition-all"
                                            />
                                          </div>
                                        )}

                                        <input
                                          type="text"
                                          value={editingOptionValues[opt.id] || ''}
                                          onChange={(e) => {
                                            const nextRaw = e.target.value;
                                            setEditingOptionValues((prev) => ({
                                              ...prev,
                                              [opt.id]: nextRaw
                                            }));
                                            if (isColor) {
                                              const trimmed = nextRaw.trim();
                                              if (
                                                /^#([A-Fa-f0-9]{3}){1,2}$/.test(trimmed) ||
                                                /^([A-Fa-f0-9]{6})$/.test(trimmed)
                                              ) {
                                                const detected = detectColorName(trimmed);
                                                setEditingColorDisplayNames((prev) => ({
                                                  ...prev,
                                                  [opt.id]: detected.name
                                                }));
                                              } else if (!trimmed) {
                                                setEditingColorDisplayNames((prev) => ({
                                                  ...prev,
                                                  [opt.id]: ''
                                                }));
                                              }
                                            }
                                          }}
                                          onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ',') {
                                              e.preventDefault();
                                              handleAddOptionValue(opt.id);
                                            }
                                          }}
                                          placeholder={
                                            isColor
                                              ? 'Enter color name or HEX (e.g. #F54927, Red, Navy Blue)'
                                              : `Add ${opt.name.toLowerCase()}`
                                          }
                                          className="flex-1 px-3.5 py-2 text-xs border border-gray-300 rounded-xl outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-100 bg-white"
                                        />

                                        <button
                                          type="button"
                                          onClick={() => handleAddOptionValue(opt.id)}
                                          disabled={!editingOptionValues[opt.id]?.trim() && !customDisplayName.trim()}
                                          className="px-3.5 py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 rounded-xl text-xs font-bold border border-gray-300 disabled:opacity-40 transition-colors cursor-pointer"
                                        >
                                          Add
                                        </button>
                                      </div>

                                      {/* Live Color HEX Auto-Detection Card with Editable Shopfront Color Name */}
                                      {isColor && analysis && currentVal && (
                                        <div className="p-3 bg-gradient-to-r from-amber-50 via-orange-50/70 to-rose-50/70 rounded-xl border border-amber-300 shadow-xs space-y-2.5 animate-in fade-in zoom-in-95 duration-150">
                                          <div className="flex items-center justify-between flex-wrap gap-2">
                                            <div className="flex items-center gap-2.5">
                                              <div
                                                className="w-8 h-8 rounded-full border-2 border-white shadow-sm shrink-0 ring-2 ring-black/15"
                                                style={{ backgroundColor: analysis.hex }}
                                              />
                                              <div>
                                                <div className="flex items-center gap-2 flex-wrap">
                                                  <span className="text-xs font-black text-gray-900">
                                                    {analysis.name}
                                                  </span>
                                                  <span className="font-mono text-[11px] font-bold px-1.5 py-0.5 rounded bg-white border border-gray-200 text-gray-800 shadow-2xs">
                                                    {analysis.hex}
                                                  </span>
                                                  {analysis.alias && (
                                                    <span className="text-[10px] text-gray-500 font-semibold">
                                                      (or {analysis.alias})
                                                    </span>
                                                  )}
                                                </div>
                                                <p className="text-[11px] text-amber-950 font-semibold leading-tight mt-0.5">
                                                  {getColorSummaryStatement(currentVal)}
                                                </p>
                                                {analysis.banglaName && (
                                                  <p className="text-[10px] text-gray-500 mt-0.5">
                                                    {analysis.banglaName}
                                                  </p>
                                                )}
                                              </div>
                                            </div>
                                            <span className="text-[10px] font-bold text-amber-800 bg-amber-100/90 px-2 py-0.5 rounded-full flex items-center gap-1">
                                              <Sparkles className="w-3 h-3 text-amber-600" />
                                              Auto-detected
                                            </span>
                                          </div>

                                          {/* Editable Shopfront Color Display Name Input */}
                                          <div className="pt-2 border-t border-amber-200/70 space-y-1.5">
                                            <div className="flex items-center justify-between gap-2">
                                              <label className="text-[11px] font-bold text-gray-800">
                                                Color name for shopfront display:
                                              </label>
                                              {customDisplayName.trim() !== '' &&
                                                customDisplayName.trim() !== analysis.name && (
                                                  <button
                                                    type="button"
                                                    onClick={() =>
                                                      setEditingColorDisplayNames((prev) => ({
                                                        ...prev,
                                                        [opt.id]: analysis.name
                                                      }))
                                                    }
                                                    className="text-[10px] font-semibold text-amber-800 hover:underline cursor-pointer"
                                                  >
                                                    Use "{analysis.name}"
                                                  </button>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-2 flex-wrap sm:flex-nowrap">
                                              <div className="relative flex-1 min-w-[180px] flex items-center">
                                                <span
                                                  className="w-4 h-4 rounded-full border border-black/20 shrink-0 absolute left-2.5 pointer-events-none"
                                                  style={{ backgroundColor: analysis.hex }}
                                                />
                                                <input
                                                  type="text"
                                                  value={editingColorDisplayNames[opt.id] ?? analysis.name}
                                                  onChange={(e) =>
                                                    setEditingColorDisplayNames((prev) => ({
                                                      ...prev,
                                                      [opt.id]: e.target.value
                                                    }))
                                                  }
                                                  onKeyDown={(e) => {
                                                    if (e.key === 'Enter') {
                                                      e.preventDefault();
                                                      if (resolvedShopfrontName) {
                                                        handleAddSpecificValue(
                                                          opt.id,
                                                          resolvedShopfrontName,
                                                          analysis.hex
                                                        );
                                                      }
                                                    }
                                                  }}
                                                  placeholder={`Write display name (e.g. ${analysis.name}, Silver)`}
                                                  className="w-full pl-8 pr-3 py-1.5 text-xs font-semibold text-gray-900 bg-white border border-amber-300 rounded-lg outline-none focus:border-rose-500 focus:ring-2 focus:ring-rose-100"
                                                />
                                              </div>
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleAddSpecificValue(
                                                    opt.id,
                                                    resolvedShopfrontName || analysis.name,
                                                    analysis.hex
                                                  )
                                                }
                                                disabled={!resolvedShopfrontName}
                                                className="px-3.5 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-2xs cursor-pointer transition-colors disabled:opacity-40 shrink-0"
                                              >
                                                Add "{resolvedShopfrontName || analysis.name}"
                                              </button>
                                            </div>
                                          </div>
                                        </div>
                                      )}

                                      {/* Quick HEX Palette Suggestions */}
                                      {isColor && (
                                        <div className="pt-0.5 space-y-1">
                                          <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">
                                            HEX Palette Suggestions (Auto-detect):
                                          </span>
                                          <div className="flex items-center gap-1.5 flex-wrap">
                                            {[
                                              { hex: '#F54927', name: 'Bright Red-Orange (Vermilion)' },
                                              { hex: '#EA580C', name: 'Orange' },
                                              { hex: '#1E293B', name: 'Midnight Black' },
                                              { hex: '#94A3B8', name: 'Silver' },
                                              { hex: '#2563EB', name: 'Royal Blue' },
                                              { hex: '#10B981', name: 'Emerald Green' },
                                              { hex: '#E0A99E', name: 'Rose Gold' },
                                              { hex: '#7FD1B9', name: 'Mint Paste' },
                                              { hex: '#FFFFFF', name: 'White' },
                                              { hex: '#BE123C', name: 'Ruby Red' }
                                            ].map((sw) => (
                                              <button
                                                key={sw.hex}
                                                type="button"
                                                onClick={() => {
                                                  const detected = detectColorName(sw.hex);
                                                  setEditingOptionValues((prev) => ({
                                                    ...prev,
                                                    [opt.id]: sw.hex
                                                  }));
                                                  setEditingColorDisplayNames((prev) => ({
                                                    ...prev,
                                                    [opt.id]: detected.name
                                                  }));
                                                }}
                                                title={`${sw.name} (${sw.hex})`}
                                                className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded-lg border text-xs font-medium shadow-2xs cursor-pointer transition-all hover:scale-105 ${
                                                  currentVal.toUpperCase() === sw.hex
                                                    ? 'bg-amber-100 border-amber-400 text-amber-900 font-bold ring-1 ring-amber-300'
                                                    : 'bg-white hover:bg-gray-50 border-gray-200 text-gray-700'
                                                }`}
                                              >
                                                <span
                                                  className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                                                  style={{ backgroundColor: sw.hex }}
                                                />
                                                <span className="font-mono text-[10px]">{sw.hex}</span>
                                              </button>
                                            ))}
                                          </div>
                                        </div>
                                      )}

                                      <p className="text-[11px] text-gray-400">
                                        Type value and press Enter or comma (e.g.{' '}
                                        {opt.name.toLowerCase() === 'size'
                                          ? 'S, M, L, XL'
                                          : isColorOptionName(opt.name)
                                          ? '#F54927, Black, Navy Blue, Silver'
                                          : opt.name.toLowerCase().includes('feature')
                                          ? 'Foldable, Waterproof, Lightweight'
                                          : 'Option 1, Option 2'}
                                        )
                                      </p>
                                    </div>
                                  );
                                })()}
                              </div>

                              {/* Action Buttons: Delete (left) and Done (right) - Exactly as Image 2 */}
                              <div className="flex items-center justify-between pt-2 border-t border-gray-100">
                                <button
                                  type="button"
                                  onClick={() => handleDeleteOption(opt.id)}
                                  className="px-3.5 py-1.5 text-xs font-bold text-red-600 hover:text-red-700 hover:bg-red-50 rounded-xl transition-colors cursor-pointer"
                                >
                                  Delete
                                </button>

                                <button
                                  type="button"
                                  onClick={() => handleDoneOption(opt.id)}
                                  className="px-6 py-1.5 bg-[#1a1a1a] hover:bg-black text-white text-xs font-bold rounded-xl shadow-xs transition-colors cursor-pointer"
                                >
                                  Done
                                </button>
                              </div>
                            </div>
                          ) : (
                            /* COLLAPSED OPTION SUMMARY VIEW */
                            <div className="border border-gray-200 rounded-xl p-3.5 bg-white flex items-center justify-between shadow-2xs hover:border-gray-300 transition-all">
                              <div className="flex items-center gap-3">
                                <GripVertical className="w-4 h-4 text-gray-400 cursor-grab" />
                                <div>
                                  <div className="text-xs font-bold text-gray-900 flex items-center gap-2">
                                    <span>{opt.name}</span>
                                    <span className="text-[10px] text-gray-400 font-normal">
                                      ({opt.values.length} values)
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-1.5 mt-1.5">
                                    {opt.values.map((v, i) => {
                                      const isColor = isColorOptionName(opt.name);
                                      const hex = isColor ? resolveOptionColorHex(v) : '';
                                      const label = isColor ? getDisplayNameForColor(v) : v;
                                      return (
                                        <span
                                          key={i}
                                          className="inline-flex items-center gap-1.5 px-2.5 py-0.5 bg-gray-100 border border-gray-200 rounded-md text-[11px] font-semibold text-gray-800"
                                        >
                                          {isColor && (
                                            <span
                                              className="w-2.5 h-2.5 rounded-full border border-black/20 shrink-0"
                                              style={{ backgroundColor: hex }}
                                            />
                                          )}
                                          <span>{label}</span>
                                        </span>
                                      );
                                    })}
                                  </div>
                                </div>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleEditOption(opt.id)}
                                className="px-3.5 py-1 text-xs font-bold text-blue-600 hover:bg-blue-50 rounded-lg transition-colors cursor-pointer"
                              >
                                Edit
                              </button>
                            </div>
                          )}
                        </div>
                      ))}

                      {/* + Add another option button below (Image 2) */}
                      <div className="pt-2 relative inline-block">
                        <button
                          type="button"
                          onClick={() => setShowOptionPicker(!showOptionPicker)}
                          className="inline-flex items-center gap-1.5 text-xs font-bold text-blue-600 hover:text-blue-700 hover:underline cursor-pointer"
                        >
                          <Plus className="w-4 h-4" />
                          <span>Add another option</span>
                        </button>
                        {renderOptionPickerPopover()}
                      </div>
                    </div>
                  )}
                </>
              );
            })()}

            {/* GENERATED VARIANTS MATRIX TABLE */}
            {generatedVariantCombinations.length > 0 && (
              <div className="mt-4 pt-4 border-t border-gray-200 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                  <div>
                    <h4 className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                      <Sliders className="w-3.5 h-3.5 text-blue-600" />
                      <span>
                        Generated Variants ({generatedVariantCombinations.length} combinations)
                      </span>
                    </h4>
                    <span className="text-[11px] text-gray-500">
                      Individual prices and inventory tracking per variant combination
                    </span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleApplyBasePriceToAllVariants}
                      className="text-[11px] font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 px-2.5 py-1 rounded-lg border border-gray-300 transition-colors cursor-pointer"
                    >
                      Apply price (৳{price}) to all
                    </button>
                    <button
                      type="button"
                      onClick={handleApplyBaseInventoryToAllVariants}
                      className="text-[11px] font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 px-2.5 py-1 rounded-lg border border-gray-300 transition-colors cursor-pointer"
                    >
                      Apply stock ({availableQty}) to all
                    </button>
                  </div>
                </div>

                <div className="overflow-x-auto rounded-xl border border-gray-200">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-gray-50 text-gray-600 font-bold border-b border-gray-200">
                      <tr>
                        <th className="py-2.5 px-3">Variant</th>
                        <th className="py-2.5 px-3">Price (৳)</th>
                        <th className="py-2.5 px-3">Available</th>
                        <th className="py-2.5 px-3">SKU</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100 bg-white">
                      {generatedVariantCombinations.map((combo) => (
                        <tr key={combo.id} className="hover:bg-gray-50/70 transition-colors">
                          <td className="py-2 px-3 font-semibold text-gray-900">
                            <div className="flex items-center gap-2">
                              <span className="w-7 h-7 rounded-lg bg-gray-100 flex items-center justify-center text-[10px] text-gray-700 font-bold border border-gray-200 shrink-0">
                                {combo.title.slice(0, 2).toUpperCase()}
                              </span>
                              <span className="text-xs">{combo.title}</span>
                            </div>
                          </td>
                          <td className="py-2 px-3">
                            <div className="flex items-center gap-1 font-mono">
                              <span className="text-gray-400 text-xs">৳</span>
                              <input
                                type="number"
                                value={combo.price}
                                onChange={(e) => handleUpdateVariantPrice(combo.id, Number(e.target.value))}
                                className="w-24 px-2 py-1 text-xs font-bold font-mono border border-gray-300 rounded-lg outline-none focus:border-blue-600 text-emerald-700 bg-white"
                              />
                            </div>
                          </td>
                          <td className="py-2 px-3 font-mono">
                            <input
                              type="number"
                              value={combo.inventory}
                              onChange={(e) => handleUpdateVariantInventory(combo.id, Number(e.target.value))}
                              className="w-20 px-2 py-1 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-blue-600 text-gray-800 bg-white"
                            />
                          </td>
                          <td className="py-2 px-3 font-mono">
                            <input
                              type="text"
                              value={combo.sku}
                              onChange={(e) => handleUpdateVariantSku(combo.id, e.target.value)}
                              className="w-32 px-2 py-1 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-blue-600 text-gray-600 bg-white"
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {generatedVariantCombinations.length > 25 && (
                    <div className="p-2 text-center bg-gray-50 text-[11px] text-gray-500 border-t border-gray-100 font-medium">
                      Showing all {generatedVariantCombinations.length} total variants.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* 9. CATEGORY METAFIELDS CARD */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-6">
            {/* Header: "Category metafields" on left, Category Path on right */}
            <div className="flex items-center justify-between flex-wrap gap-2 pb-3 border-b border-gray-100">
              <h3 className="text-sm font-bold text-gray-900">
                Category metafields
              </h3>
              <span className="text-xs text-gray-500 font-medium">
                {category || currentTaxonomy?.name || 'General Specifications'}
              </span>
            </div>

            {/* A. FEATURE OPTIONS SECTION (EXACT FROM SCREENSHOT image_5e8452fb.png) */}
            <div className="space-y-3">
              <div>
                <label className="block text-xs font-bold text-gray-800">
                  Features
                </label>
                <span className="text-[11px] text-gray-500 block">
                  Key product highlights
                </span>
              </div>

              {/* Active features tags */}
              {categoryFeatures.length > 0 && (
                <div className="flex flex-wrap gap-1.5 p-2 rounded-lg border border-gray-200 bg-gray-50/70 min-h-[40px] items-center">
                  {categoryFeatures.map((feat, fIdx) => (
                    <span
                      key={fIdx}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-md text-xs bg-white border border-gray-300 font-medium text-gray-800 shadow-2xs group"
                    >
                      <span>{feat}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveFeature(fIdx)}
                        className="text-gray-400 hover:text-rose-600 font-bold ml-1 text-sm leading-none transition-colors cursor-pointer"
                        title="Remove feature"
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {/* Add custom feature input row */}
              <div className="flex gap-2">
                <input
                  type="text"
                  value={newFeatureInput}
                  onChange={(e) => setNewFeatureInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddFeature();
                    }
                  }}
                  placeholder="+ Add custom feature..."
                  className="flex-1 px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] bg-white placeholder-gray-400 font-medium"
                />
                <button
                  type="button"
                  onClick={() => handleAddFeature()}
                  className="px-4 py-2 bg-gray-700 hover:bg-gray-800 text-white text-xs font-semibold rounded-lg transition-colors cursor-pointer"
                >
                  Add
                </button>
              </div>

              {/* QUICK SUGGESTIONS CHIPS */}
              <div className="space-y-1.5 pt-1">
                <span className="text-[10px] font-bold text-gray-500 uppercase tracking-wider block">
                  QUICK SUGGESTIONS:
                </span>
                <div className="flex flex-wrap gap-1.5">
                  {featureQuickSuggestions.map((sug) => {
                    const isAdded = categoryFeatures.includes(sug);
                    return (
                      <button
                        key={sug}
                        type="button"
                        onClick={() => {
                          if (isAdded) {
                            const idx = categoryFeatures.indexOf(sug);
                            handleRemoveFeature(idx);
                          } else {
                            handleAddFeature(sug);
                          }
                        }}
                        className={`text-xs px-2.5 py-1 rounded-full border transition-all cursor-pointer flex items-center gap-1 ${
                          isAdded
                            ? 'bg-emerald-50 text-emerald-800 border-emerald-300 font-semibold shadow-2xs'
                            : 'bg-gray-50 hover:bg-gray-100 text-gray-700 border-gray-200'
                        }`}
                      >
                        <span className="font-bold text-[11px]">{isAdded ? '✓' : '+'}</span>
                        <span>{sug}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {/* B. CATEGORY METAFIELDS & CUSTOM CATEGORY METAFIELDS */}
            <div className="border-t border-gray-100 pt-5 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <div>
                  <h4 className="text-xs font-bold text-gray-800">
                    Category Metafields
                  </h4>
                  <p className="text-[11px] text-gray-500">
                    Auto-generated attributes & custom category metafields
                  </p>
                </div>
                {!isAddingCustomMetafield && (
                  <button
                    type="button"
                    onClick={() => setIsAddingCustomMetafield(true)}
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#008060] hover:text-emerald-800 transition-colors cursor-pointer bg-emerald-50 hover:bg-emerald-100 px-3 py-1.5 rounded-lg border border-emerald-200 shadow-2xs"
                  >
                    <span className="text-sm font-bold">+</span>
                    <span>Add custom category metafield</span>
                  </button>
                )}
              </div>

              {/* ACTIVE METAFIELDS CONTAINER BOX */}
              <div className="rounded-xl border border-gray-200 overflow-hidden bg-white shadow-2xs">
                {activeMetafieldKeys.length === 0 ? (
                  <div className="p-4 sm:p-5 text-xs text-gray-500 italic bg-gray-50/50">
                    No category metafields added yet. Click "+ Add custom category metafield" or choose from suggestions below.
                  </div>
                ) : (
                  <div className="p-4 sm:p-5 space-y-4 divide-y divide-gray-100">
                    {activeMetafieldKeys.map((key) => {
                      const fieldDef = availableMetafieldDefs.find((f) => f.key === key);
                      const displayLabel =
                        customMetafieldLabels[key] ||
                        fieldDef?.label ||
                        key.replace(/([A-Z])/g, ' $1').replace(/^./, (str) => str.toUpperCase());
                      const val = activeMetafields[key];

                      return (
                        <div key={key} className="pt-4 first:pt-0">
                          <div className="flex items-center justify-between mb-1.5">
                            <label className="text-xs font-bold text-gray-800 flex items-center gap-1.5">
                              <span>{displayLabel}</span>
                              {customMetafieldLabels[key] && (
                                <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-50 px-1.5 py-0.5 rounded border border-emerald-200">
                                  Custom
                                </span>
                              )}
                            </label>
                            <button
                              type="button"
                              onClick={() => handleRemoveMetafield(key)}
                              className="text-[11px] text-gray-400 hover:text-rose-600 transition-colors cursor-pointer font-medium"
                            >
                              Remove
                            </button>
                          </div>

                          {/* RENDER FIELD BASED ON TYPE */}
                          {fieldDef?.type === 'tags' ? (
                            <div className="space-y-2">
                              {/* Selected Tags list */}
                              <div className="flex flex-wrap gap-1.5 p-2 rounded-lg border border-gray-200 bg-gray-50/50 min-h-[38px] items-center">
                                {Array.isArray(val) && val.length > 0 ? (
                                  val.map((tagVal: string, tIdx: number) => (
                                    <span
                                      key={tIdx}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs bg-white border border-gray-300 font-medium text-gray-800 shadow-2xs"
                                    >
                                      <span>{tagVal}</span>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const newTags = val.filter((_: any, i: number) => i !== tIdx);
                                          handleUpdateMetafieldValue(key, newTags);
                                        }}
                                        className="text-gray-400 hover:text-rose-600 ml-0.5 text-xs font-bold"
                                      >
                                        ×
                                      </button>
                                    </span>
                                  ))
                                ) : (
                                  <span className="text-[11px] text-gray-400 italic">No tags selected yet (click suggestions below)</span>
                                )}
                              </div>

                              {/* Suggested Tag Chips */}
                              {fieldDef.suggestedValues && fieldDef.suggestedValues.length > 0 && (
                                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Suggestions:</span>
                                  {fieldDef.suggestedValues.map((sug) => {
                                    const isSelected = Array.isArray(val) && val.includes(sug);
                                    return (
                                      <button
                                        key={sug}
                                        type="button"
                                        onClick={() => {
                                          const cur = Array.isArray(val) ? [...val] : [];
                                          if (isSelected) {
                                            handleUpdateMetafieldValue(key, cur.filter((v) => v !== sug));
                                          } else {
                                            handleUpdateMetafieldValue(key, [...cur, sug]);
                                          }
                                        }}
                                        className={`text-[11px] font-medium px-2.5 py-0.5 rounded-full border transition-colors cursor-pointer flex items-center gap-1 ${
                                          isSelected
                                            ? 'bg-emerald-50 text-emerald-700 border-emerald-300 font-semibold'
                                            : 'bg-white text-gray-600 hover:text-gray-900 border-gray-200 hover:border-gray-300'
                                        }`}
                                      >
                                        <span>{isSelected ? '✓' : '+'}</span>
                                        <span>{sug}</span>
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>
                          ) : fieldDef?.type === 'select' ? (
                            <div className="space-y-1.5">
                              <select
                                value={typeof val === 'string' ? val : ''}
                                onChange={(e) => handleUpdateMetafieldValue(key, e.target.value)}
                                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] bg-white font-medium"
                              >
                                <option value="">-- Select {displayLabel} --</option>
                                {fieldDef.options?.map((opt, oIdx) => (
                                  <option key={oIdx} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            </div>
                          ) : (
                            <div className="space-y-1.5">
                              <input
                                type="text"
                                value={typeof val === 'string' ? val : (Array.isArray(val) ? val.join(', ') : '')}
                                onChange={(e) => handleUpdateMetafieldValue(key, e.target.value)}
                                placeholder={fieldDef?.placeholder || `Enter ${displayLabel}...`}
                                className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] font-medium bg-white"
                              />
                              {fieldDef?.suggestedValues && fieldDef.suggestedValues.length > 0 && (
                                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                                  <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider">Suggestions:</span>
                                  {fieldDef.suggestedValues.map((sug) => (
                                    <button
                                      key={sug}
                                      type="button"
                                      onClick={() => handleUpdateMetafieldValue(key, sug)}
                                      className="text-[10.5px] font-medium text-gray-600 hover:text-gray-900 bg-white hover:bg-gray-100 px-2 py-0.5 rounded-full border border-gray-200 transition-colors cursor-pointer"
                                    >
                                      {sug}
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* INLINE FORM: ADD CUSTOM CATEGORY METAFIELD */}
                {isAddingCustomMetafield && (
                  <div className="p-4 bg-emerald-50/60 border-t border-emerald-100 space-y-3">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-emerald-900 flex items-center gap-1.5">
                        <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                        Add Custom Category Metafield
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingCustomMetafield(false);
                          setCustomFieldName('');
                          setCustomFieldValue('');
                        }}
                        className="text-xs text-gray-400 hover:text-gray-700 cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                          Metafield Name
                        </label>
                        <input
                          type="text"
                          value={customFieldName}
                          onChange={(e) => setCustomFieldName(e.target.value)}
                          placeholder="e.g. Battery Capacity, Care Instructions"
                          className="w-full px-3 py-1.5 text-xs border border-emerald-300 rounded-lg outline-none focus:border-[#008060] bg-white font-medium"
                        />
                      </div>
                      <div>
                        <label className="block text-[11px] font-semibold text-gray-700 mb-1">
                          Metafield Value
                        </label>
                        <input
                          type="text"
                          value={customFieldValue}
                          onChange={(e) => setCustomFieldValue(e.target.value)}
                          placeholder="e.g. 5000 mAh, Machine Wash Cold"
                          className="w-full px-3 py-1.5 text-xs border border-emerald-300 rounded-lg outline-none focus:border-[#008060] bg-white font-medium"
                        />
                      </div>
                    </div>

                    <div className="flex justify-end gap-2 pt-1">
                      <button
                        type="button"
                        onClick={() => {
                          setIsAddingCustomMetafield(false);
                          setCustomFieldName('');
                          setCustomFieldValue('');
                        }}
                        className="px-3 py-1.5 text-xs text-gray-600 hover:bg-gray-100 rounded-lg border border-gray-300 transition-colors cursor-pointer"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleAddCustomMetafield}
                        disabled={!customFieldName.trim()}
                        className="px-3.5 py-1.5 text-xs font-semibold text-white bg-[#008060] hover:bg-[#006e52] rounded-lg disabled:opacity-50 transition-colors shadow-2xs cursor-pointer"
                      >
                        Save Metafield
                      </button>
                    </div>
                  </div>
                )}

                {/* BOTTOM PILLS: TAXONOMY SUGGESTIONS & CUSTOM BUTTON */}
                <div className="p-3 sm:p-4 bg-gray-50/70 border-t border-gray-200/80 flex flex-wrap gap-2 items-center">
                  {/* Taxonomy Suggested Pills */}
                  {availableMetafieldDefs
                    .filter((def) => !activeMetafieldKeys.includes(def.key))
                    .map((def) => (
                      <button
                        key={def.key}
                        type="button"
                        onClick={() => handleAddMetafield(def.key)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium bg-[#e4e5e7] hover:bg-gray-300 text-gray-800 transition-all cursor-pointer shadow-2xs active:scale-95"
                      >
                        <span className="text-gray-600 font-bold text-xs">+</span>
                        <span>{def.label}</span>
                      </button>
                    ))}

                  {/* Add Custom Metafield button if not open */}
                  {!isAddingCustomMetafield && (
                    <button
                      type="button"
                      onClick={() => setIsAddingCustomMetafield(true)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-semibold bg-emerald-50 hover:bg-emerald-100 text-[#008060] border border-emerald-200 transition-all cursor-pointer shadow-2xs active:scale-95"
                    >
                      <span className="text-emerald-700 font-bold text-xs">+</span>
                      <span>Add custom category metafield</span>
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>

          {/* 10. PRODUCT METAFIELDS (PAGE 3) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h3 className="text-xs font-bold text-gray-900">
              Product metafields
            </h3>

            <div className="space-y-3">
              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="block text-xs font-semibold text-gray-700">
                    Specification
                  </label>
                  <span className="text-[11px] text-gray-400">
                    Format: Key: Value (one per line)
                  </span>
                </div>
                <textarea
                  rows={6}
                  value={specificationText}
                  onChange={(e) => {
                    setSpecificationText(e.target.value);
                    notifyChange();
                  }}
                  placeholder={`Material: Aluminum\nAngles Supported: Adjustable\nCompatible Device: Tablet, Smartphone, Laptop\nFeatures: Foldable, Lightweight, Portable, Adjustable\nPower Source: Manual / No Power\nProduct Type: Multi-Function Device Stand`}
                  className="w-full px-3 py-2 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-[#008060] bg-white leading-relaxed"
                />
                <p className="text-[11px] text-gray-500 mt-1">
                  Enter specifications in &quot;Key: Value&quot; format on each line. These will render as the specifications table in the Product Page Specifications tab.
                </p>
              </div>

              <div>
                <label className="block text-xs font-semibold text-gray-700 mb-1">
                  Warranty
                </label>
                <input
                  type="text"
                  value={warrantyText}
                  onChange={(e) => {
                    setWarrantyText(e.target.value);
                    notifyChange();
                  }}
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                />
              </div>

              <button
                type="button"
                className="text-xs text-[#008060] font-semibold hover:underline"
              >
                + Disclosures
              </button>
            </div>
          </div>

          {/* 11. VARIANT METAFIELDS / GOOGLE (PAGE 3) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h3 className="text-xs font-bold text-gray-900">
              Variant metafields (Google Shopping)
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Google: Age Group
                </label>
                <select
                  value={googleAgeGroup}
                  onChange={(e) => setGoogleAgeGroup(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white"
                >
                  <option value="All Ages">All Ages</option>
                  <option value="Adult">Adult</option>
                  <option value="Kids">Kids</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Google: Condition
                </label>
                <select
                  value={googleCondition}
                  onChange={(e) => setGoogleCondition(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white"
                >
                  <option value="New">New</option>
                  <option value="Refurbished">Refurbished</option>
                  <option value="Used">Used</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Google: Gender
                </label>
                <select
                  value={googleGender}
                  onChange={(e) => setGoogleGender(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg bg-white"
                >
                  <option value="Unisex">Unisex</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                </select>
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-600 mb-1">
                  Google: MPN
                </label>
                <input
                  type="text"
                  value={googleMpn}
                  onChange={(e) => setGoogleMpn(e.target.value)}
                  className="w-full px-3 py-1.5 text-xs font-mono border border-gray-300 rounded-lg"
                />
              </div>
            </div>
          </div>

          {/* 12. SEARCH ENGINE LISTING CARD (EXACT FROM PAGE 3) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-bold text-gray-900">
                Search engine listing
              </h3>
              <button
                type="button"
                onClick={() => setIsEditingSeo(!isEditingSeo)}
                className="text-xs text-[#008060] font-semibold hover:underline"
              >
                {isEditingSeo ? 'Close SEO editor' : 'Edit website SEO'}
              </button>
            </div>

            {/* Live Google Search Preview Box */}
            <div className="p-4 bg-gray-50/70 border border-gray-200 rounded-xl space-y-1">
              <span className="text-[11px] text-gray-600 block">BanglaXpress</span>
              <p className="text-[11px] text-emerald-800 font-mono truncate">
                {getStoreBaseUrl()} › {getCategorySlug(category)} › {currentProductSlug}
              </p>
              <h4 className="text-sm font-semibold text-[#1a0dab] hover:underline cursor-pointer leading-snug">
                {seoTitle || name || 'Product Title'}
              </h4>
              <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed">
                {seoDescription || stripHtmlToText(description) || 'Product description will appear here in search engine results.'}
              </p>
              <span className="text-xs font-mono font-bold text-gray-800 block pt-1">
                ৳{price.toFixed(2)} BDT
              </span>
            </div>

            {/* SEO Inputs Editor */}
            {isEditingSeo && (
              <div className="space-y-3 pt-3 border-t border-gray-200">
                <div>
                  <div className="flex items-center justify-between text-[11px] text-gray-600 mb-1">
                    <label className="font-bold">Page title</label>
                    <span>{seoTitle.length} of 70 characters used</span>
                  </div>
                  <input
                    type="text"
                    value={seoTitle}
                    placeholder={name || 'Page Title'}
                    onChange={(e) => {
                      setSeoTitle(e.target.value);
                      notifyChange();
                    }}
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                  />
                </div>

                <div>
                  <div className="flex items-center justify-between text-[11px] text-gray-600 mb-1">
                    <label className="font-bold">Description (SEO / Google Search only)</label>
                    <span>{seoDescription.length} of 320 characters used</span>
                  </div>
                  <textarea
                    rows={3}
                    value={seoDescription}
                    placeholder={stripHtmlToText(description).slice(0, 160) || 'Meta description for Google search...'}
                    onChange={(e) => {
                      setSeoDescription(e.target.value);
                      notifyChange();
                    }}
                    className="w-full px-3 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                  />
                  <p className="text-[10px] text-gray-500 mt-1">
                    Only used for Google &amp; search engine meta tags — does not change the main product description.
                  </p>
                </div>

                <div>
                  <label className="block text-[11px] font-bold text-gray-600 mb-1">
                    URL handle (Slug)
                  </label>
                  <div className="flex items-center">
                    <span className="px-3 py-1.5 bg-gray-100 border border-r-0 border-gray-300 rounded-l-lg text-[11px] text-gray-500 font-mono truncate max-w-[240px]">
                      {getStoreBaseUrl()}/{getCategorySlug(category)}/
                    </span>
                    <input
                      type="text"
                      value={seoHandle}
                      placeholder={getProductSlug(name || 'product-title')}
                      onChange={(e) => {
                        setSeoHandle(e.target.value);
                        notifyChange();
                      }}
                      className="flex-1 px-3 py-1.5 text-xs font-mono border border-gray-300 rounded-r-lg outline-none focus:border-[#008060]"
                    />
                  </div>
                  <p className="text-[10px] text-gray-500 mt-1">
                    লাইভ লিঙ্ক: <span className="font-mono text-[#008060] font-medium">{currentProductUrl}</span>
                  </p>
                </div>
              </div>
            )}
          </div>

        </div>

        {/* ========================================================= */}
        {/* RIGHT COLUMN: STATUS, PUBLISHING, ORGANIZATION, THEME     */}
        {/* ========================================================= */}
        <div className="lg:col-span-4 space-y-5">
          
          {/* 1. STATUS CARD (PAGE 1) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-2">
            <label className="block text-xs font-bold text-gray-700">
              Status
            </label>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value as any);
                notifyChange();
              }}
              className="w-full px-3 py-2 text-xs font-bold border border-gray-300 rounded-lg bg-white outline-none focus:border-[#008060] cursor-pointer"
            >
              <option value="active">Active</option>
              <option value="draft">Draft</option>
              <option value="archived">Archived</option>
            </select>
          </div>

          {/* 2. PUBLISHING CARD (PAGE 1) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-2">
            <h4 className="text-xs font-bold text-gray-700">
              Publishing
            </h4>
            <div className="flex items-center gap-2 text-xs text-gray-700">
              <Globe className="w-4 h-4 text-gray-500" />
              <span className="font-semibold">All channels</span>
            </div>
            <p className="text-[11px] text-gray-400">
              Online Store, Point of Sale, Facebook, Google Shop
            </p>
          </div>

          {/* 3. PRODUCT ORGANIZATION CARD (PAGE 1) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-4">
            <h4 className="text-xs font-bold text-gray-900 border-b border-gray-100 pb-2">
              Product organization
            </h4>

            {/* Type */}
            <div className="relative">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5">
                  <Sliders className="w-3 h-3 text-[#008060]" />
                  <span>Type</span>
                  <span className="text-[10px] font-normal text-gray-400 font-sans">(প্রোডাক্ট টাইপ)</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setNewTypeName('');
                    setIsNewTypeModalOpen(true);
                  }}
                  className="text-[10px] font-bold text-[#008060] hover:text-[#004e3a] flex items-center gap-0.5 cursor-pointer bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>নতুন টাইপ</span>
                </button>
              </div>

              <div className="relative">
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={productType}
                    onChange={(e) => {
                      setProductType(e.target.value);
                      notifyChange();
                    }}
                    placeholder="e.g. Laptop & Tablet Stand"
                    className="flex-1 px-3 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setIsTypeDropdownOpen((prev) => !prev);
                      setTypeSearchQuery('');
                    }}
                    className="px-2.5 py-1.5 bg-gray-50 border border-gray-300 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors text-xs flex items-center gap-1"
                    title="তালিকা থেকে টাইপ বেছে নিন"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Type Dropdown */}
                {isTypeDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setIsTypeDropdownOpen(false)}
                    />
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-30 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                      <div className="p-2 border-b border-gray-100 bg-gray-50/70">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                          <input
                            type="text"
                            value={typeSearchQuery}
                            onChange={(e) => setTypeSearchQuery(e.target.value)}
                            placeholder="টাইপ খুঁজুন..."
                            className="w-full pl-8 pr-2.5 py-1 text-xs border border-gray-200 rounded-md outline-none focus:border-blue-500 bg-white"
                            autoFocus
                          />
                        </div>
                      </div>

                      <div className="max-h-48 overflow-y-auto divide-y divide-gray-50 py-1">
                        {availableTypesList
                          .filter((t) =>
                            t.toLowerCase().includes(typeSearchQuery.toLowerCase())
                          )
                          .map((t, idx) => {
                            const isSelected = productType === t;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  setProductType(t);
                                  setIsTypeDropdownOpen(false);
                                  notifyChange();
                                }}
                                className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-blue-50/70 transition-colors ${
                                  isSelected ? 'font-bold text-blue-700 bg-blue-50/40' : 'text-gray-700'
                                }`}
                              >
                                <span className="truncate">{t}</span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-blue-600 shrink-0" />}
                              </button>
                            );
                          })}

                        {availableTypesList.filter((t) =>
                          t.toLowerCase().includes(typeSearchQuery.toLowerCase())
                        ).length === 0 && (
                          <div className="p-3 text-center text-xs text-gray-400">
                            কোনো টাইপ পাওয়া যায়নি
                          </div>
                        )}
                      </div>

                      <div className="p-2 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
                        <span className="text-[10px] text-gray-500">মোট {availableTypesList.length} টি টাইপ</span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsTypeDropdownOpen(false);
                            setNewTypeName(typeSearchQuery || '');
                            setIsNewTypeModalOpen(true);
                          }}
                          className="text-[11px] font-bold text-blue-600 hover:text-blue-800 flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>+ নতুন টাইপ তৈরি করুন</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Quick Type suggestions */}
              <div className="flex flex-wrap gap-1 mt-1.5">
                {availableTypesList.slice(0, 5).map((t, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setProductType(t);
                      notifyChange();
                    }}
                    className={`text-[10px] px-2 py-0.5 rounded border transition-all ${
                      productType === t
                        ? 'bg-blue-50 text-blue-700 border-blue-300 font-bold'
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100 hover:text-gray-900'
                    }`}
                  >
                    {t}
                  </button>
                ))}
              </div>
            </div>

            {/* Brand (Dedicated Option) */}
            <div className="relative">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5">
                  <Award className="w-3 h-3 text-[#008060]" />
                  <span>Brand</span>
                  <span className="text-[10px] font-normal text-gray-400 font-sans">(ব্র্যান্ড)</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setNewBrandName('');
                    setIsNewBrandModalOpen(true);
                  }}
                  className="text-[10px] font-bold text-[#008060] hover:text-[#004e3a] flex items-center gap-0.5 cursor-pointer bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>নতুন ব্র্যান্ড</span>
                </button>
              </div>

              <div className="relative">
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={brand}
                    onChange={(e) => {
                      setBrand(e.target.value);
                      notifyChange();
                    }}
                    placeholder="যেমন: Merrono, Apple, Samsung..."
                    className="flex-1 px-3 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] focus:ring-1 focus:ring-[#008060]"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setIsBrandDropdownOpen((prev) => !prev);
                      setBrandSearchQuery('');
                    }}
                    className="px-2.5 py-1.5 bg-gray-50 border border-gray-300 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors text-xs flex items-center gap-1 cursor-pointer"
                    title="তালিকা থেকে ব্র্যান্ড বেছে নিন"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Brand Dropdown */}
                {isBrandDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setIsBrandDropdownOpen(false)}
                    />
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-30 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                      <div className="p-2 border-b border-gray-100 bg-gray-50/70">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                          <input
                            type="text"
                            value={brandSearchQuery}
                            onChange={(e) => setBrandSearchQuery(e.target.value)}
                            placeholder="ব্র্যান্ড খুঁজুন..."
                            className="w-full pl-8 pr-2.5 py-1 text-xs border border-gray-200 rounded-md outline-none focus:border-[#008060] bg-white"
                            autoFocus
                          />
                        </div>
                      </div>

                      <div className="max-h-48 overflow-y-auto divide-y divide-gray-50 py-1">
                        {availableBrandsList
                          .filter((b) =>
                            b.toLowerCase().includes(brandSearchQuery.toLowerCase())
                          )
                          .map((b, idx) => {
                            const isSelected = brand.toLowerCase() === b.toLowerCase();
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  setBrand(b);
                                  setIsBrandDropdownOpen(false);
                                  notifyChange();
                                }}
                                className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-emerald-50/70 transition-colors ${
                                  isSelected ? 'font-bold text-[#008060] bg-emerald-50/40' : 'text-gray-700'
                                }`}
                              >
                                <span className="truncate">{b}</span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-[#008060] shrink-0" />}
                              </button>
                            );
                          })}

                        {availableBrandsList.filter((b) =>
                          b.toLowerCase().includes(brandSearchQuery.toLowerCase())
                        ).length === 0 && (
                          <div className="p-3 text-center text-xs text-gray-400">
                            কোনো ব্র্যান্ড পাওয়া যায়নি
                          </div>
                        )}
                      </div>

                      <div className="p-2 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
                        <span className="text-[10px] text-gray-500">মোট {availableBrandsList.length} টি ব্র্যান্ড</span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsBrandDropdownOpen(false);
                            setNewBrandName(brandSearchQuery || '');
                            setIsNewBrandModalOpen(true);
                          }}
                          className="text-[11px] font-bold text-[#008060] hover:text-[#004e3a] flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>+ নতুন ব্র্যান্ড তৈরি করুন</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Quick Brand suggestions */}
              <div className="flex flex-wrap gap-1 mt-1.5">
                {availableBrandsList.slice(0, 5).map((b, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setBrand(b);
                      notifyChange();
                    }}
                    className={`text-[10px] px-2 py-0.5 rounded border transition-all cursor-pointer ${
                      brand === b
                        ? 'bg-emerald-50 text-[#008060] border-emerald-300 font-bold'
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100 hover:text-gray-900'
                    }`}
                  >
                    {b}
                  </button>
                ))}
              </div>
            </div>

            {/* Vendor */}
            <div className="relative">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5">
                  <Package className="w-3 h-3 text-[#008060]" />
                  <span>Vendor</span>
                  <span className="text-[10px] font-normal text-gray-400 font-sans">(সাপ্লায়ার / ভেন্ডর)</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setNewVendorName('');
                    setIsNewVendorModalOpen(true);
                  }}
                  className="text-[10px] font-bold text-[#008060] hover:text-[#004e3a] flex items-center gap-0.5 cursor-pointer bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>নতুন ভেন্ডর</span>
                </button>
              </div>

              <div className="relative">
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={vendor}
                    onChange={(e) => {
                      setVendor(e.target.value);
                      notifyChange();
                    }}
                    placeholder="e.g. Merrono"
                    className="flex-1 px-3 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-purple-600 focus:ring-1 focus:ring-purple-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setIsVendorDropdownOpen((prev) => !prev);
                      setVendorSearchQuery('');
                    }}
                    className="px-2.5 py-1.5 bg-gray-50 border border-gray-300 rounded-lg text-gray-600 hover:bg-gray-100 transition-colors text-xs flex items-center gap-1"
                    title="তালিকা থেকে ভেন্ডর বেছে নিন"
                  >
                    <ChevronDown className="w-3.5 h-3.5" />
                  </button>
                </div>

                {/* Vendor Dropdown */}
                {isVendorDropdownOpen && (
                  <>
                    <div
                      className="fixed inset-0 z-20"
                      onClick={() => setIsVendorDropdownOpen(false)}
                    />
                    <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-30 overflow-hidden animate-in fade-in zoom-in-95 duration-100">
                      <div className="p-2 border-b border-gray-100 bg-gray-50/70">
                        <div className="relative">
                          <Search className="w-3.5 h-3.5 absolute left-2.5 top-1/2 -translate-y-1/2 text-gray-400" />
                          <input
                            type="text"
                            value={vendorSearchQuery}
                            onChange={(e) => setVendorSearchQuery(e.target.value)}
                            placeholder="ভেন্ডর খুঁজুন..."
                            className="w-full pl-8 pr-2.5 py-1 text-xs border border-gray-200 rounded-md outline-none focus:border-purple-500 bg-white"
                            autoFocus
                          />
                        </div>
                      </div>

                      <div className="max-h-48 overflow-y-auto divide-y divide-gray-50 py-1">
                        {availableVendorsList
                          .filter((v) =>
                            v.toLowerCase().includes(vendorSearchQuery.toLowerCase())
                          )
                          .map((v, idx) => {
                            const isSelected = vendor === v;
                            return (
                              <button
                                key={idx}
                                type="button"
                                onClick={() => {
                                  setVendor(v);
                                  setIsVendorDropdownOpen(false);
                                  notifyChange();
                                }}
                                className={`w-full text-left px-3 py-1.5 text-xs flex items-center justify-between hover:bg-purple-50/70 transition-colors ${
                                  isSelected ? 'font-bold text-purple-700 bg-purple-50/40' : 'text-gray-700'
                                }`}
                              >
                                <span className="truncate">{v}</span>
                                {isSelected && <Check className="w-3.5 h-3.5 text-purple-600 shrink-0" />}
                              </button>
                            );
                          })}

                        {availableVendorsList.filter((v) =>
                          v.toLowerCase().includes(vendorSearchQuery.toLowerCase())
                        ).length === 0 && (
                          <div className="p-3 text-center text-xs text-gray-400">
                            কোনো ভেন্ডর পাওয়া যায়নি
                          </div>
                        )}
                      </div>

                      <div className="p-2 border-t border-gray-100 bg-gray-50 flex items-center justify-between">
                        <span className="text-[10px] text-gray-500">মোট {availableVendorsList.length} টি ভেন্ডর</span>
                        <button
                          type="button"
                          onClick={() => {
                            setIsVendorDropdownOpen(false);
                            setNewVendorName(vendorSearchQuery || '');
                            setIsNewVendorModalOpen(true);
                          }}
                          className="text-[11px] font-bold text-purple-600 hover:text-purple-800 flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                          <span>+ নতুন ভেন্ডর তৈরি করুন</span>
                        </button>
                      </div>
                    </div>
                  </>
                )}
              </div>

              {/* Quick Vendor suggestions */}
              <div className="flex flex-wrap gap-1 mt-1.5">
                {availableVendorsList.slice(0, 5).map((v, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setVendor(v);
                      notifyChange();
                    }}
                    className={`text-[10px] px-2 py-0.5 rounded border transition-all ${
                      vendor === v
                        ? 'bg-purple-50 text-purple-700 border-purple-300 font-bold'
                        : 'bg-gray-50 text-gray-600 border-gray-200 hover:bg-gray-100 hover:text-gray-900'
                    }`}
                  >
                    {v}
                  </button>
                ))}
              </div>
            </div>

            {/* Collections & Categories */}
            <div className="relative">
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5">
                  <Tag className="w-3 h-3 text-[#008060]" />
                  <span>Collections</span>
                  <span className="text-[10px] font-normal text-gray-400 font-sans">(কালেকশনসমূহ)</span>
                </label>
                <button
                  type="button"
                  onClick={() => {
                    setNewCollectionError(null);
                    setIsNewCategoryModalOpen(true);
                  }}
                  className="text-[10px] font-bold text-[#008060] hover:text-[#004e3a] flex items-center gap-0.5 cursor-pointer bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 transition-colors"
                >
                  <Plus className="w-3 h-3" />
                  <span>নতুন কালেকশন</span>
                </button>
              </div>

              <div className="space-y-2">
                {/* Active Assigned Collections Badges */}
                <div className="flex flex-wrap gap-1.5 min-h-[28px] p-1.5 bg-gray-50/70 rounded-lg border border-gray-100">
                  {collectionIds.length === 0 && collections.length === 0 && autoMatchedCollections.length === 0 ? (
                    <span className="text-[11px] text-gray-400 italic px-1 py-0.5">
                      কোনো কালেকশন যুক্ত নেই
                    </span>
                  ) : (
                    <>
                      {(collectionIds.length > 0
                        ? collectionIds.map((cid) => {
                            const matched = backendCollections.find((c) => c.id === cid);
                            return {
                              id: cid,
                              title: matched?.title || cid,
                              matched
                            };
                          })
                        : collections.map((title) => {
                            const matched = backendCollections.find(
                              (c) => normalizeColKey(c.title) === normalizeColKey(title)
                            );
                            return {
                              id: matched?.id || title,
                              title: matched?.title || title,
                              matched
                            };
                          })
                      ).map((entry) => {
                        const isPrimary =
                          (collectionId && entry.id === collectionId) ||
                          (category && normalizeColKey(entry.title) === normalizeColKey(category));
                        const isArchived = entry.matched ? !isCollectionActive(entry.matched) : false;
                        const isMissing = !entry.matched && backendCollections.length > 0;
                        return (
                          <span
                            key={entry.id}
                            className={`group px-2 py-1 rounded-md text-[11px] flex items-center gap-1.5 border transition-all ${
                              isMissing || isArchived
                                ? 'bg-amber-50 text-amber-900 border-amber-300 font-medium'
                                : isPrimary
                                ? 'bg-emerald-50 text-emerald-900 border-emerald-300 font-semibold shadow-2xs'
                                : 'bg-white text-gray-800 border-gray-200 hover:bg-gray-100'
                            }`}
                          >
                            <span className="truncate max-w-[140px]">{entry.title}</span>
                            {isMissing ? (
                              <span className="text-[9px] bg-rose-600 text-white px-1 rounded font-bold uppercase">
                                Deleted
                              </span>
                            ) : isArchived ? (
                              <span className="text-[9px] bg-amber-600 text-white px-1 rounded font-bold uppercase">
                                Archived
                              </span>
                            ) : isPrimary ? (
                              <span className="text-[9px] bg-emerald-600 text-white px-1 py-0.2 rounded font-bold uppercase tracking-tight">
                                Primary
                              </span>
                            ) : entry.matched ? (
                              <button
                                type="button"
                                onClick={() => {
                                  handleSelectPrimaryCollection(entry.matched!);
                                  showToast(`'${entry.title}' কে প্রাইমারি ক্যাটাগরি নির্ধারণ করা হয়েছে`);
                                }}
                                className="text-[9px] text-gray-400 hover:text-emerald-700 opacity-0 group-hover:opacity-100 transition-opacity underline cursor-pointer"
                                title="Set as primary store category"
                              >
                                Make Primary
                              </button>
                            ) : null}
                            <button
                              type="button"
                              onClick={() => handleRemoveAssignedCollection(entry.id)}
                              className="text-gray-400 hover:text-rose-600 ml-0.5 cursor-pointer"
                              title="Remove"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        );
                      })}
                      {autoMatchedCollections
                        .filter((ac) => !collectionIds.includes(ac.id))
                        .map((ac) => (
                          <span
                            key={`auto-${ac.id}`}
                            className="px-2 py-1 rounded-md text-[11px] flex items-center gap-1 border border-purple-200 bg-purple-50 text-purple-900"
                            title={`Matched automatically by rule: ${ac.conditions}`}
                          >
                            <span className="truncate max-w-[130px]">{ac.title}</span>
                            <span className="text-[9px] bg-purple-600 text-white px-1 rounded font-bold uppercase">
                              Auto
                            </span>
                          </span>
                        ))}
                    </>
                  )}
                </div>

                {/* Input with Autocomplete Dropdown & Quick Add */}
                <div className="relative">
                  <div className="flex gap-1">
                    <div className="relative flex-1">
                      <input
                        type="text"
                        value={collectionInput}
                        onChange={(e) => {
                          setCollectionInput(e.target.value);
                          setIsCollectionDropdownOpen(true);
                        }}
                        onFocus={() => setIsCollectionDropdownOpen(true)}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter') {
                            e.preventDefault();
                            void handleAddCollection();
                          }
                        }}
                        placeholder="+ কালেকশন খুঁজুন বা ড্রপডাউন থেকে বাছুন..."
                        className="w-full pl-2.5 pr-7 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] focus:ring-1 focus:ring-[#008060] bg-white"
                      />
                      <button
                        type="button"
                        onClick={() => setIsCollectionDropdownOpen(!isCollectionDropdownOpen)}
                        className="absolute right-1.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 p-0.5 cursor-pointer"
                      >
                        <ChevronDown className={`w-3.5 h-3.5 transition-transform ${isCollectionDropdownOpen ? 'rotate-180' : ''}`} />
                      </button>
                    </div>
                    <button
                      type="button"
                      disabled={isCreatingCollection}
                      onClick={() => void handleAddCollection()}
                      className="px-3 py-1.5 bg-[#008060] hover:bg-[#004e3a] disabled:opacity-50 text-white font-bold rounded-lg text-xs flex items-center gap-1 shadow-2xs cursor-pointer transition-colors"
                      title="Add collection"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>যোগ করুন</span>
                    </button>
                  </div>

                  {/* Dropdown Menu of Active Backend Collections */}
                  {isCollectionDropdownOpen && (
                    <>
                      <div
                        className="fixed inset-0 z-20"
                        onClick={() => setIsCollectionDropdownOpen(false)}
                      />
                      <div className="absolute left-0 right-0 top-full mt-1 bg-white border border-gray-200 rounded-xl shadow-xl z-30 max-h-64 overflow-y-auto p-1.5 text-xs">
                        <div className="px-2 py-1 text-[10px] font-bold text-gray-400 uppercase tracking-wider flex items-center justify-between border-b border-gray-100 mb-1">
                          <span>Active Collections (A–Z)</span>
                          <span className="text-[9px] text-[#008060] font-semibold">ক্লিক করে সিলেক্ট করুন</span>
                        </div>

                        {/* Quick-create in backend if typed title doesn't match an existing collection */}
                        {collectionInput.trim() &&
                          !backendCollections.some(
                            (c) => normalizeColKey(c.title) === normalizeColKey(collectionInput)
                          ) && (
                            <button
                              type="button"
                              disabled={isCreatingCollection}
                              onClick={() => void handleAddCollection()}
                              className="w-full text-left px-2.5 py-2 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-900 font-bold flex items-center justify-between mb-1.5 transition-colors border border-emerald-200 cursor-pointer"
                            >
                              <span className="flex items-center gap-1.5 truncate">
                                <Plus className="w-3.5 h-3.5 text-emerald-700 shrink-0" />
                                <span className="truncate">নতুন কালেকশন তৈরি করুন: "{collectionInput.trim()}"</span>
                              </span>
                              <span className="text-[10px] text-emerald-700 bg-white px-1.5 py-0.5 rounded shadow-2xs font-semibold shrink-0">
                                Create & Add
                              </span>
                            </button>
                          )}

                        {/* Filtered list of active backend collections */}
                        <div className="space-y-0.5">
                          {filteredSuggestions.length === 0 ? (
                            <div className="p-3 text-center text-gray-500 text-[11px]">
                              কোনো ম্যাচিং সক্রিয় কালেকশন পাওয়া যায়নি।
                            </div>
                          ) : (
                            filteredSuggestions.map((col) => {
                              const isSelected =
                                collectionIds.includes(col.id) ||
                                collections.some((c) => normalizeColKey(c) === normalizeColKey(col.title));
                              return (
                                <div
                                  key={col.id}
                                  onClick={() => handleToggleCollection(col)}
                                  className={`w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg cursor-pointer transition-colors ${
                                    isSelected
                                      ? 'bg-emerald-50 text-emerald-900 font-medium'
                                      : 'hover:bg-gray-50 text-gray-800'
                                  }`}
                                >
                                  <div className="flex items-center gap-2 truncate">
                                    <Tag className={`w-3.5 h-3.5 shrink-0 ${isSelected ? 'text-emerald-600' : 'text-gray-400'}`} />
                                    <div className="truncate">
                                      <span className="font-medium">{col.title}</span>
                                    </div>
                                  </div>
                                  <div className="flex items-center gap-1.5 shrink-0">
                                    {isSelected ? (
                                      <span className="w-5 h-5 rounded-full bg-emerald-600 text-white flex items-center justify-center">
                                        <Check className="w-3 h-3" />
                                      </span>
                                    ) : (
                                      <span className="w-5 h-5 rounded-full bg-gray-100 text-gray-400 hover:text-emerald-700 flex items-center justify-center">
                                        <Plus className="w-3 h-3" />
                                      </span>
                                    )}
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>

                        {/* Bottom action: open detailed new collection modal */}
                        <div className="pt-1.5 mt-1 border-t border-gray-100">
                          <button
                            type="button"
                            onClick={() => {
                              setIsCollectionDropdownOpen(false);
                              setNewCollectionError(null);
                              setIsNewCategoryModalOpen(true);
                            }}
                            className="w-full text-center py-1.5 text-[11px] font-bold text-[#008060] hover:bg-emerald-50 rounded-lg transition-colors flex items-center justify-center gap-1 cursor-pointer"
                          >
                            <FolderPlus className="w-3.5 h-3.5" />
                            <span>+ বিস্তারিত নতুন কালেকশন তৈরি করুন</span>
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>
              </div>
            </div>

            {/* Tags */}
            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5">
                  <Tag className="w-3 h-3 text-[#008060]" />
                  <span>Tags</span>
                  <span className="text-[10px] font-normal text-gray-400 font-sans">({tags.length} টি যুক্ত)</span>
                </label>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setIsQuickTagsModalOpen(true)}
                    className="text-[10px] font-bold text-[#008060] hover:text-[#004e3a] flex items-center gap-0.5 cursor-pointer bg-emerald-50 hover:bg-emerald-100 px-2 py-0.5 rounded border border-emerald-200 transition-colors"
                  >
                    <Plus className="w-3 h-3" />
                    <span>নতুন ট্যাগ</span>
                  </button>
                </div>
              </div>

              <div className="space-y-2">
                {/* Active tags badges */}
                <div className="flex flex-wrap gap-1 min-h-[30px] p-1.5 bg-gray-50/70 rounded-lg border border-gray-200">
                  {tags.length === 0 ? (
                    <span className="text-[11px] text-gray-400 italic px-1 py-0.5">কোনো ট্যাগ যুক্ত নেই</span>
                  ) : (
                    tags.map((t, idx) => (
                      <span
                        key={idx}
                        className="px-2 py-0.5 rounded text-[11px] bg-white text-gray-800 flex items-center gap-1 border border-gray-200 shadow-2xs font-medium"
                      >
                        <span>#{t}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(t)}
                          className="text-gray-400 hover:text-rose-600 transition-colors"
                        >
                          ×
                        </button>
                      </span>
                    ))
                  )}
                </div>

                {/* Add tag input */}
                <div className="flex gap-1">
                  <input
                    type="text"
                    value={tagInput}
                    onChange={(e) => setTagInput(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && (e.preventDefault(), handleAddTag())}
                    placeholder="+ ট্যাগ লিখুন (কমা দিয়ে একাধিক লেখা যাবে)..."
                    className="flex-1 px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] focus:ring-1 focus:ring-[#008060]"
                  />
                  <button
                    type="button"
                    onClick={() => handleAddTag()}
                    className="px-3 py-1.5 bg-[#008060] hover:bg-[#006e52] text-white font-bold rounded-lg text-xs flex items-center gap-1 cursor-pointer transition-colors shadow-2xs"
                  >
                    <Plus className="w-3.5 h-3.5" />
                    <span>Add</span>
                  </button>
                </div>

                {/* Quick 1-click recommended tags */}
                <div className="pt-1">
                  <div className="text-[10px] font-semibold text-gray-500 mb-1 flex items-center justify-between">
                    <span>প্রস্তাবিত ট্যাগ (ক্লিক করে যোগ/বাতিল করুন):</span>
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {recommendedTagsList.slice(0, 8).map((t, idx) => {
                      const isSelected = tags.includes(t);
                      return (
                        <button
                          key={idx}
                          type="button"
                          onClick={() => handleToggleTag(t)}
                          className={`text-[10px] px-2 py-0.5 rounded-full border transition-all flex items-center gap-1 cursor-pointer ${
                            isSelected
                              ? 'bg-amber-100 text-amber-900 border-amber-300 font-bold shadow-2xs'
                              : 'bg-white text-gray-600 border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                          }`}
                        >
                          {isSelected ? (
                            <Check className="w-2.5 h-2.5 text-amber-700" />
                          ) : (
                            <Plus className="w-2.5 h-2.5 text-gray-400" />
                          )}
                          <span>{t}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* 4. THEME TEMPLATE CARD (PAGE 1) */}
          <div className="bg-white p-5 rounded-xl border border-gray-200 shadow-xs space-y-2">
            <label className="block text-xs font-bold text-gray-700">
              Theme template
            </label>
            <select
              value={themeTemplate}
              onChange={(e) => {
                setThemeTemplate(e.target.value);
                notifyChange();
              }}
              className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg bg-white outline-none focus:border-[#008060]"
            >
              <option value="Default product">Default product</option>
              <option value="Landing Page Product">Landing Page Product</option>
              <option value="Flash Sale Exclusive">Flash Sale Exclusive</option>
            </select>
          </div>

          {/* Live Storefront Mini Card Preview */}
          <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-3">
            <div className="flex items-center justify-between text-xs font-bold text-gray-700">
              <span>স্টোরফ্রন্ট লাইভ কার্ড প্রিভিউ</span>
              <span className="text-[10px] text-emerald-600">Active</span>
            </div>
            <div className="border border-gray-200 rounded-xl overflow-hidden bg-white shadow-2xs">
              <div className="aspect-video bg-gray-100 relative">
                <img
                  src={normalizeStoreImageUrl(images[0]) || PRODUCT_PLACEHOLDER_SVG}
                  alt=""
                  referrerPolicy="no-referrer"
                  onError={(e) => handleImgErrorWithFallbacks(e, images, PRODUCT_PLACEHOLDER_SVG)}
                  className="w-full h-full object-cover"
                />
                {compareAtPrice > price && (
                  <span className="absolute top-2 left-2 px-2 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">
                    -{Math.round(((compareAtPrice - price) / compareAtPrice) * 100)}%
                  </span>
                )}
              </div>
              <div className="p-3 space-y-1">
                <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider block">
                  {vendor}
                </span>
                <h5 className="text-xs font-bold text-gray-900 truncate">
                  {name}
                </h5>
                <div className="flex items-center gap-2 pt-1">
                  <span className="text-xs font-black font-mono text-rose-600">
                    ৳{price.toLocaleString()}
                  </span>
                  {compareAtPrice > price && (
                    <span className="text-[11px] font-mono text-gray-400 line-through">
                      ৳{compareAtPrice.toLocaleString()}
                    </span>
                  )}
                </div>
              </div>
            </div>
          </div>

        </div>

      </div>

      {/* BOTTOM FLOATING SAVE BAR (PAGE 4) */}
      <div className="fixed bottom-0 inset-x-0 bg-white border-t border-gray-200 p-3 shadow-lg z-20 flex items-center justify-between max-w-6xl mx-auto px-4 sm:px-6">
        <div className="flex items-center gap-2 text-xs">
          {hasChanges ? (
            <span className="flex items-center gap-1.5 text-amber-600 font-medium">
              <span className="w-2 h-2 rounded-full bg-amber-500 animate-pulse" />
              <span>Unsaved changes</span>
            </span>
          ) : (
            <span className="text-gray-400">All changes saved</span>
          )}
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onCancel}
            className="px-4 py-2 rounded-lg border border-gray-300 text-gray-700 text-xs font-bold hover:bg-gray-50"
          >
            বাতিল
          </button>
          <button
            type="button"
            onClick={handleSaveProduct}
            className="px-6 py-2 rounded-lg bg-[#008060] hover:bg-[#006e52] text-white text-xs font-bold shadow-md shadow-emerald-700/20 active:scale-95 transition-all"
          >
            Save
          </button>
        </div>
      </div>

      {/* NEW CATEGORY / COLLECTION MODAL */}
      {isNewCategoryModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-gray-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <FolderPlus className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">নতুন ক্যাটাগরি তৈরি করুন</h3>
                  <p className="text-[11px] text-gray-500">Create new store category and assign to product</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewCategoryModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateNewCategorySubmit} className="p-5 space-y-4">
              {newCollectionError && (
                <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{newCollectionError}</span>
                </div>
              )}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  ক্যাটাগরি / কালেকশন নাম (English) <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newCategoryName}
                  onChange={(e) => {
                    setNewCategoryName(e.target.value);
                    if (newCollectionError) setNewCollectionError(null);
                  }}
                  placeholder="e.g. Computer Accessories, Gaming Gear"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] focus:ring-1 focus:ring-[#008060]"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  বিবরণ / বাংলা নাম (Description)
                </label>
                <input
                  type="text"
                  value={newCategoryBanglaName}
                  onChange={(e) => setNewCategoryBanglaName(e.target.value)}
                  placeholder="যেমন: কম্পিউটার ও গেমিং এক্সেসরিজ"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] focus:ring-1 focus:ring-[#008060]"
                />
              </div>

              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  ক্যাটাগরি ছবি (Image / Thumbnail)
                </label>
                <div className="flex gap-2 mb-2">
                  <input
                    type="text"
                    value={newCategoryImage}
                    onChange={(e) => setNewCategoryImage(e.target.value)}
                    placeholder="https://images.unsplash.com/..."
                    className="flex-1 px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060]"
                  />
                  <button
                    type="button"
                    onClick={() => categoryFileInputRef.current?.click()}
                    className="px-3 py-2 bg-gray-100 hover:bg-gray-200 text-gray-700 font-semibold rounded-lg text-xs flex items-center gap-1 cursor-pointer"
                    title="Upload image from device"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    <span>আপলোড</span>
                  </button>
                  <input
                    type="file"
                    ref={categoryFileInputRef}
                    accept="image/jpeg,image/jpg,image/png,image/webp,image/avif,image/gif,image/svg+xml"
                    className="hidden"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setNewCollectionError(null);
                      try {
                        const payload = await readImageFileWithMetadata(file);
                        const res = await cmsApiFetch<{
                          ok: boolean;
                          assets?: CmsMediaAsset[];
                          error?: string;
                        }>('/api/admin/cms/media/upload', 'super_admin', {
                          method: 'POST',
                          body: JSON.stringify({
                            files: [
                              {
                                ...payload,
                                folder: 'Category Images',
                                title: newCategoryName.trim() || file.name,
                                altText: newCategoryName.trim() || file.name
                              }
                            ]
                          })
                        });
                        if (res.ok && Array.isArray(res.assets) && res.assets[0]?.url) {
                          setNewCategoryImage(res.assets[0].url);
                          notifyCmsStorefrontUpdated();
                        } else {
                          setNewCollectionError(res.error || 'ক্যাটাগরি ছবি আপলোড করা যায়নি।');
                        }
                      } catch (err: any) {
                        setNewCollectionError(err?.message || 'ক্যাটাগরি ছবি লোড করতে সমস্যা হয়েছে।');
                      } finally {
                        if (categoryFileInputRef.current) categoryFileInputRef.current.value = '';
                      }
                    }}
                  />
                </div>

                {/* Thumbnail Preview */}
                {newCategoryImage && (
                  <div className="flex items-center gap-3 p-2 bg-gray-50 rounded-lg border border-gray-200">
                    <img
                      src={newCategoryImage}
                      alt="Category preview"
                      referrerPolicy="no-referrer"
                      className="w-12 h-12 object-cover rounded-md border border-gray-200"
                    />
                    <div className="text-[11px] text-gray-500 truncate">
                      <span className="font-semibold text-gray-700 block">প্রিভিউ ছবি</span>
                      <span>ব্যাকএন্ড কালেকশন ও স্টোর ক্যাটাগরিতে সেভ হবে</span>
                    </div>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsNewCategoryModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={!newCategoryName.trim() || isCreatingCollection}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#008060] hover:bg-[#006e52] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>{isCreatingCollection ? 'তৈরি হচ্ছে...' : 'তৈরি ও প্রোডাক্টে যুক্ত করুন'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* NEW TYPE MODAL */}
      {isNewTypeModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-blue-50/40">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-700 flex items-center justify-center">
                  <Sliders className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">নতুন প্রোডাক্ট টাইপ যোগ করুন</h3>
                  <p className="text-[11px] text-gray-500">Add custom product type for store categorization</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewTypeModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddCustomType(newTypeName);
              }}
              className="p-5 space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  প্রোডাক্ট টাইপের নাম <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newTypeName}
                  onChange={(e) => setNewTypeName(e.target.value)}
                  placeholder="e.g. Wireless Charger, Mechanical Keyboard, Smart Ring"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5">
                  বা নিচের যেকোনো একটিতে ক্লিক করে বেছে নিন:
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1 bg-gray-50 rounded-lg border border-gray-100">
                  {availableTypesList.map((t, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setNewTypeName(t)}
                      className={`text-[11px] px-2.5 py-1 rounded-md border transition-all ${
                        newTypeName === t
                          ? 'bg-blue-100 text-blue-800 border-blue-300 font-bold'
                          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsNewTypeModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={!newTypeName.trim()}
                  className="px-5 py-2 text-xs font-bold text-white bg-blue-600 hover:bg-blue-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>টাইপ যুক্ত ও সিলেক্ট করুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* NEW BRAND MODAL */}
      {isNewBrandModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-emerald-50/50">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center">
                  <Award className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">নতুন ব্র্যান্ড যোগ করুন</h3>
                  <p className="text-[11px] text-gray-500">Add custom product brand name</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewBrandModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddCustomBrand(newBrandName);
              }}
              className="p-5 space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  ব্র্যান্ডের নাম <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newBrandName}
                  onChange={(e) => setNewBrandName(e.target.value)}
                  placeholder="যেমন: Merrono, Apple, Samsung, Anker, Sony, No Brand"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-[#008060] focus:ring-1 focus:ring-[#008060]"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5">
                  জনপ্রিয় ব্র্যান্ড তালিকা থেকে বেছে নিন:
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1 bg-gray-50 rounded-lg border border-gray-100">
                  {availableBrandsList.map((b, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setNewBrandName(b)}
                      className={`text-[11px] px-2.5 py-1 rounded-md border transition-all cursor-pointer ${
                        newBrandName === b
                          ? 'bg-emerald-100 text-emerald-800 border-emerald-300 font-bold'
                          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {b}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsNewBrandModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={!newBrandName.trim()}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#008060] hover:bg-[#006e52] disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ব্র্যান্ড যুক্ত ও সিলেক্ট করুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* NEW VENDOR MODAL */}
      {isNewVendorModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-md w-full shadow-2xl border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-purple-50/40">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-purple-100 text-purple-700 flex items-center justify-center">
                  <Package className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">নতুন ভেন্ডর / ব্র্যান্ড যোগ করুন</h3>
                  <p className="text-[11px] text-gray-500">Add custom vendor, supplier or manufacturer</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsNewVendorModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                handleAddCustomVendor(newVendorName);
              }}
              className="p-5 space-y-4"
            >
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  ভেন্ডর বা ব্র্যান্ডের নাম <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={newVendorName}
                  onChange={(e) => setNewVendorName(e.target.value)}
                  placeholder="e.g. Merrono, Apple, Baseus, Anker, Joyroom"
                  className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-purple-600 focus:ring-1 focus:ring-purple-600"
                  autoFocus
                />
              </div>

              <div>
                <label className="block text-[11px] font-semibold text-gray-500 mb-1.5">
                  জনপ্রিয় ভেন্ডর তালিকা থেকে বেছে নিন:
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-32 overflow-y-auto p-1 bg-gray-50 rounded-lg border border-gray-100">
                  {availableVendorsList.map((v, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setNewVendorName(v)}
                      className={`text-[11px] px-2.5 py-1 rounded-md border transition-all ${
                        newVendorName === v
                          ? 'bg-purple-100 text-purple-800 border-purple-300 font-bold'
                          : 'bg-white text-gray-700 border-gray-200 hover:bg-gray-100'
                      }`}
                    >
                      {v}
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsNewVendorModalOpen(false)}
                  className="px-4 py-2 text-xs font-semibold text-gray-600 hover:bg-gray-100 rounded-lg cursor-pointer"
                >
                  বাতিল
                </button>
                <button
                  type="submit"
                  disabled={!newVendorName.trim()}
                  className="px-5 py-2 text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 disabled:opacity-50 disabled:cursor-not-allowed rounded-lg shadow-sm flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>ভেন্ডর যুক্ত ও সিলেক্ট করুন</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* QUICK & BULK TAGS MODAL */}
      {isQuickTagsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-lg w-full shadow-2xl border border-gray-200 overflow-hidden animate-in fade-in zoom-in-95 duration-150">
            <div className="px-5 py-4 border-b border-gray-100 flex items-center justify-between bg-amber-50/40">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-amber-100 text-amber-700 flex items-center justify-center">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-gray-900">প্রস্তাবিত ও বাল্ক ট্যাগ ম্যানেজার</h3>
                  <p className="text-[11px] text-gray-500">Quick select recommended tags or add multiple tags at once</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsQuickTagsModalOpen(false)}
                className="text-gray-400 hover:text-gray-600 p-1 rounded-lg hover:bg-gray-100"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              {/* Currently Selected Tags */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5 flex items-center justify-between">
                  <span>বর্তমানে যুক্ত ট্যাগসমূহ ({tags.length} টি)</span>
                  {tags.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setTags([]);
                        notifyChange();
                      }}
                      className="text-[10px] text-rose-600 hover:underline font-normal"
                    >
                      সব মুছুন
                    </button>
                  )}
                </label>
                <div className="flex flex-wrap gap-1.5 p-2 bg-gray-50 rounded-xl border border-gray-200 min-h-[40px] max-h-28 overflow-y-auto">
                  {tags.length === 0 ? (
                    <span className="text-xs text-gray-400 italic">কোনো ট্যাগ যুক্ত নেই</span>
                  ) : (
                    tags.map((t, idx) => (
                      <span
                        key={idx}
                        className="px-2.5 py-1 rounded-lg text-xs bg-white text-gray-800 border border-gray-200 flex items-center gap-1.5 shadow-2xs font-medium"
                      >
                        <span>#{t}</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveTag(t)}
                          className="text-gray-400 hover:text-rose-600 transition-colors"
                        >
                          ×
                        </button>
                      </span>
                    ))
                  )}
                </div>
              </div>

              {/* Recommended Click-to-toggle tags */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1.5">
                  প্রস্তাবিত জনপ্রিয় ট্যাগ (ক্লিক করে টগল করুন):
                </label>
                <div className="flex flex-wrap gap-1.5 max-h-36 overflow-y-auto p-2 bg-amber-50/30 rounded-xl border border-amber-100">
                  {recommendedTagsList.map((t, idx) => {
                    const isSelected = tags.includes(t);
                    return (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => handleToggleTag(t)}
                        className={`text-xs px-3 py-1 rounded-lg border transition-all flex items-center gap-1.5 cursor-pointer ${
                          isSelected
                            ? 'bg-amber-100 text-amber-900 border-amber-300 font-bold shadow-2xs scale-102'
                            : 'bg-white text-gray-700 border-gray-200 hover:border-gray-400 hover:bg-gray-50'
                        }`}
                      >
                        {isSelected ? (
                          <Check className="w-3 h-3 text-amber-700" />
                        ) : (
                          <Plus className="w-3 h-3 text-gray-400" />
                        )}
                        <span>{t}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Bulk Add Input */}
              <div>
                <label className="block text-xs font-bold text-gray-700 mb-1">
                  একাধিক নতুন ট্যাগ একসাথে লিখুন (কমা দিয়ে আলাদা করুন):
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={bulkTagInput}
                    onChange={(e) => setBulkTagInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        if (bulkTagInput.trim()) {
                          handleAddTag(bulkTagInput);
                          setBulkTagInput('');
                        }
                      }
                    }}
                    placeholder="যেমন: Hot Deal, Fast Charging, Premium, Summer Offer"
                    className="flex-1 px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-amber-600 focus:ring-1 focus:ring-amber-600"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (bulkTagInput.trim()) {
                        handleAddTag(bulkTagInput);
                        setBulkTagInput('');
                      }
                    }}
                    disabled={!bulkTagInput.trim()}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    যোগ করুন
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end pt-2 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setIsQuickTagsModalOpen(false)}
                  className="px-5 py-2 text-xs font-bold text-white bg-[#008060] hover:bg-[#006e52] rounded-lg transition-colors cursor-pointer shadow-sm"
                >
                  সম্পন্ন করুন ({tags.length} টি ট্যাগ)
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* DROPSHIP 1-CLICK IMPORTER MODAL */}
      {isDropshipQuickImportOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-xs animate-in fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-2xl w-full max-h-[90vh] flex flex-col overflow-hidden border border-gray-200">
            {/* Modal Header */}
            <div className="px-5 py-4 border-b border-gray-200 flex items-center justify-between bg-gradient-to-r from-blue-900 via-indigo-900 to-gray-900 text-white">
              <div className="flex items-center gap-2.5">
                <div className="w-8 h-8 rounded-lg bg-blue-500/30 border border-blue-400/40 flex items-center justify-center text-amber-300">
                  <Zap className="w-4 h-4 fill-current" />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    <span>ড্রপশিপ ১-ক্লিক প্রোডাক্ট ইম্পোর্টার</span>
                    <span className="text-[10px] bg-blue-500/30 text-blue-200 border border-blue-400/40 px-2 py-0.5 rounded-full font-semibold">
                      CJ & All Platforms
                    </span>
                  </h3>
                  <p className="text-[11px] text-gray-300 mt-0.5">
                    CJ Dropshipping, AliExpress, Alibaba, 1688 বা Taobao থেকে সব তথ্য ও ছবি এক ক্লিকে এডিটরে নিয়ে আসুন
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsDropshipQuickImportOpen(false)}
                className="p-1.5 rounded-lg text-gray-300 hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Body */}
            <div className="p-5 overflow-y-auto space-y-4 text-xs bg-gray-50/50">
              {/* URL / PID Input */}
              <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-2.5">
                <label className="block text-xs font-bold text-gray-800">
                  প্রোডাক্ট লিঙ্ক বা CJ Product ID / SKU দিন:
                </label>
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={dropshipUrlInput}
                    onChange={(e) => setDropshipUrlInput(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        handleFetchDropshipForEditor();
                      }
                    }}
                    placeholder="যেমন: https://cjdropshipping.com/product/item-p-162948102948.html অথবা 162948102948"
                    className="flex-1 px-3.5 py-2 text-xs border border-gray-300 rounded-xl outline-none focus:border-blue-600 focus:ring-1 focus:ring-blue-600 font-mono"
                  />
                  <button
                    type="button"
                    onClick={handleFetchDropshipForEditor}
                    disabled={isDropshipFetching || !dropshipUrlInput.trim()}
                    className="px-5 py-2 bg-blue-600 hover:bg-blue-700 disabled:bg-blue-300 text-white font-bold text-xs rounded-xl flex items-center gap-1.5 transition-colors cursor-pointer shrink-0 shadow-xs"
                  >
                    {isDropshipFetching ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>ফেচ হচ্ছে...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4 text-amber-300" />
                        <span>ফেচ করুন</span>
                      </>
                    )}
                  </button>
                </div>

                {/* Quick Sample Links */}
                <div className="pt-2 border-t border-gray-100 flex flex-wrap items-center gap-1.5">
                  <span className="text-gray-400 text-[11px] font-medium flex items-center gap-1">
                    <Info className="w-3 h-3" />
                    দ্রুত টেস্ট করার জন্য সিজে উইনার্স:
                  </span>
                  {CJ_WINNING_CATALOG_DATABASE.slice(0, 4).map((item) => (
                    <button
                      key={item.pid}
                      type="button"
                      onClick={() => {
                        setDropshipUrlInput(item.pid);
                        setTimeout(() => {
                          const rule = getStoredPricingRule();
                          const cjConfig = getStoredCJConfig();
                          fetchCJProductData(item.pid, cjConfig, rule).then((res) => {
                            setDropshipExtractedData(res.product);
                            setDropshipSourcePriceText(`$${res.rawData.sourcePriceUSD} USD`);
                            setDropshipActiveImgIdx(0);
                            showToast('সিজে উইনার ফেচ সম্পন্ন!');
                          });
                        }, 50);
                      }}
                      className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 hover:bg-blue-100 text-[10.5px] font-medium border border-blue-200/60 cursor-pointer"
                    >
                      {item.productName.split(' ')[0]} {item.productName.split(' ')[1]}
                    </button>
                  ))}
                </div>
              </div>

              {/* Extraction Result Preview */}
              {dropshipExtractedData && (
                <div className="bg-white rounded-2xl border-2 border-blue-500/40 p-4.5 shadow-md space-y-4 animate-in fade-in">
                  <div className="flex items-center justify-between border-b border-gray-200 pb-2.5 flex-wrap gap-2">
                    <div className="flex items-center gap-2">
                      <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-emerald-100 text-emerald-800 flex items-center gap-1">
                        <Check className="w-3 h-3" />
                        সব তথ্য ও ছবি ফেচ সম্পন্ন
                      </span>
                      <span className="px-2 py-0.5 rounded-md text-[10.5px] font-bold bg-blue-100 text-blue-800">
                        {dropshipExtractedData.dropship?.platform?.toUpperCase() || 'DROPSHIP'}
                      </span>
                    </div>
                    <div className="text-[11px] text-gray-500 font-mono">
                      মূল উৎস খরচ: <strong className="text-gray-800 font-bold">{dropshipSourcePriceText}</strong>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-4">
                    {/* Images Column */}
                    <div className="sm:col-span-4 space-y-2">
                      <div className="aspect-square rounded-xl overflow-hidden bg-gray-100 border border-gray-200 shadow-inner">
                        <img
                          src={dropshipExtractedData.images[dropshipActiveImgIdx] || dropshipExtractedData.images[0]}
                          alt={dropshipExtractedData.name}
                          className="w-full h-full object-cover"
                        />
                      </div>
                      <div>
                        <span className="text-[10px] text-gray-500 font-semibold block mb-1">
                          ক্যাপচার্ড ফটো ({dropshipExtractedData.images.length}টি ছবি):
                        </span>
                        <div className="grid grid-cols-4 gap-1">
                          {dropshipExtractedData.images.map((img, i) => (
                            <button
                              key={i}
                              type="button"
                              onClick={() => setDropshipActiveImgIdx(i)}
                              className={`aspect-square rounded-lg overflow-hidden border-2 transition-all cursor-pointer ${
                                dropshipActiveImgIdx === i ? 'border-blue-600 ring-2 ring-blue-200' : 'border-gray-200 opacity-70'
                              }`}
                            >
                              <img
                                src={normalizeStoreImageUrl(img) || PRODUCT_PLACEHOLDER_SVG}
                                alt=""
                                referrerPolicy="no-referrer"
                                onError={(e) => handleImgErrorWithFallbacks(e, [img], PRODUCT_PLACEHOLDER_SVG)}
                                className="w-full h-full object-cover"
                              />
                            </button>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Information Column */}
                    <div className="sm:col-span-8 space-y-2 text-xs">
                      <div>
                        <span className="text-[10.5px] text-blue-600 font-bold block">{dropshipExtractedData.category}</span>
                        <h4 className="font-bold text-gray-900 line-clamp-2 mt-0.5">
                          {dropshipExtractedData.name}
                        </h4>
                        {dropshipExtractedData.banglaName && (
                          <p className="text-[11px] text-gray-600 mt-0.5 line-clamp-1">
                            {dropshipExtractedData.banglaName}
                          </p>
                        )}
                      </div>

                      {/* Pricing Pills */}
                      <div className="p-2.5 bg-blue-50/70 border border-blue-200 rounded-xl grid grid-cols-3 gap-2 text-center text-[11px]">
                        <div>
                          <span className="text-gray-500 block text-[9.5px]">বিক্রয় মূল্য</span>
                          <strong className="text-emerald-700 font-mono font-bold text-sm">৳{dropshipExtractedData.price}</strong>
                        </div>
                        <div>
                          <span className="text-gray-500 block text-[9.5px]">ফ্যাক্টরি খরচ</span>
                          <strong className="text-gray-700 font-mono">৳{dropshipExtractedData.costPerItem || 0}</strong>
                        </div>
                        <div>
                          <span className="text-gray-500 block text-[9.5px]">পূর্বের মূল্য</span>
                          <strong className="text-gray-400 font-mono line-through">৳{dropshipExtractedData.originalPrice}</strong>
                        </div>
                      </div>

                      {/* Specs and Features Badges */}
                      <div className="p-2 bg-gray-50 rounded-xl border border-gray-100 space-y-1 text-[11px]">
                        <div className="flex items-center justify-between text-gray-600">
                          <span>⚙️ টেকনিক্যাল স্পেসিফিকেশন:</span>
                          <strong className="text-gray-800">{Object.keys(dropshipExtractedData.specifications || {}).length}টি প্রোপার্টি</strong>
                        </div>
                        <div className="flex items-center justify-between text-gray-600">
                          <span>✨ মূল ফিচার ও সুবিধা:</span>
                          <strong className="text-gray-800">{dropshipExtractedData.features?.length || 0}টি পয়েন্ট</strong>
                        </div>
                        <div className="flex items-center justify-between text-gray-600">
                          <span>🎨 কালার ও ভ্যারিয়েন্ট:</span>
                          <strong className="text-gray-800">{dropshipExtractedData.colors?.length || 0}টি অপশন</strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  {/* Primary 1-Click Load Button */}
                  <div className="pt-2 border-t border-gray-100 flex items-center justify-between gap-3">
                    <button
                      type="button"
                      onClick={() => setDropshipExtractedData(null)}
                      className="px-3 py-1.5 text-xs text-gray-500 hover:text-gray-800"
                    >
                      ক্লিয়ার করুন
                    </button>

                    <button
                      type="button"
                      onClick={() => handleApplyDropshipProductToForm(dropshipExtractedData)}
                      className="flex-1 py-2.5 bg-gradient-to-r from-emerald-600 via-teal-600 to-emerald-700 hover:from-emerald-700 hover:to-teal-700 text-white font-bold text-xs rounded-xl flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer active:scale-98"
                    >
                      <Sparkles className="w-4 h-4 text-amber-300" />
                      <span>⚡ ১-ক্লিকে সব তথ্য ও {dropshipExtractedData.images.length}টি ছবি এডিটরে লোড করুন</span>
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="p-3.5 border-t border-gray-200 bg-gray-50 flex items-center justify-between">
              <span className="text-[11px] text-gray-500">
                টিপস: প্রোডাক্ট ফেচ করার পর নিচের বাটনে চাপ দিলে ফর্মের সব ফিল্ড ও ইমেজ গ্যালারি অটোমেটিক পূরণ হবে।
              </span>
              <button
                type="button"
                onClick={() => setIsDropshipQuickImportOpen(false)}
                className="px-4 py-1.5 border border-gray-300 hover:bg-gray-100 text-gray-700 rounded-lg text-xs font-semibold cursor-pointer"
              >
                বন্ধ করুন
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
