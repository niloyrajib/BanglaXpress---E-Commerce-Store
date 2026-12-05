import React, { useState, useEffect, useRef, useMemo } from 'react';
import {
  ArrowLeft,
  Star,
  ShoppingCart,
  Zap,
  ShieldCheck,
  Truck,
  RotateCcw,
  Check,
  Heart,
  Share2,
  Sliders,
  FileText,
  Sparkles,
  PhoneCall,
  CheckCircle2,
  ChevronRight,
  Eye,
  Scale,
  Package,
  Clock,
  ThumbsUp,
  MessageSquare,
  ZoomIn,
  ZoomOut,
  Phone,
  Palette,
  Maximize2,
  ChevronLeft,
  X,
  Layers,
  Tag
} from 'lucide-react';
import { Product, ThemeConfig } from '../types';
import type { CustomerPortalSnapshot, ProductReviewStats } from '../types/customer';
import { STORE_SETTINGS } from '../data/storeConfig';
import { TRANSLATIONS, getProductTitle, getProductDescription } from '../utils/translations';
import { getColorHex, getDisplayNameForColor, isLightColor } from '../utils/colorUtils';
import { normalizeDescriptionToHtml } from '../utils/richText';
import { applyProductSEOMetaTags } from '../utils/seoHelper';
import { calculateItemBulkPricing, normalizeBulkTiers } from '../utils/bulkPricing';
import { fetchProductReviews } from '../utils/reviewApi';
import { ProductReviewsSection } from './ProductReviewsSection';
import {
  ProductSocialShare,
  resolveCanonicalProductUrl,
  copyTextToClipboard
} from './ProductSocialShare';
import {
  PRODUCT_PLACEHOLDER_SVG,
  getPrimaryProductImage,
  handleImgErrorWithFallbacks,
  normalizeStoreImageUrl,
  resolveProductImageCandidates
} from '../utils/imageFallback';

interface ProductDetailPageProps {
  product: Product;
  onBackToStore: () => void;
  onAddToCart: (product: Product, quantity: number, color?: string, size?: string) => void;
  onFastBuyNow: (product: Product, quantity: number, color?: string, size?: string) => void;
  isWishlisted: boolean;
  onToggleWishlist: (product: Product) => void;
  onSelectCategory?: (category: string) => void;
  allProducts: Product[];
  onSelectRelatedProduct: (product: Product) => void;
  isCompared?: boolean;
  onToggleCompare?: (product: Product) => void;
  onOpenCart?: () => void;
  lang?: 'en' | 'bn';
  customerSnapshot?: CustomerPortalSnapshot | null;
  onOpenCustomerLogin?: () => void;
  onProductRatingUpdated?: (productId: string, averageRating: number, reviewCount: number) => void;
}

export const ProductDetailPage: React.FC<ProductDetailPageProps> = ({
  product: incomingProduct,
  onBackToStore,
  onAddToCart,
  onFastBuyNow,
  isWishlisted,
  onToggleWishlist,
  onSelectCategory,
  allProducts,
  onSelectRelatedProduct,
  isCompared = false,
  onToggleCompare,
  onOpenCart,
  lang = 'bn',
  customerSnapshot = null,
  onOpenCustomerLogin,
  onProductRatingUpdated
}) => {
  const [hydratedProduct, setHydratedProduct] = useState<Product | null>(null);
  const [liveRatingStats, setLiveRatingStats] = useState<{
    averageRating: number;
    totalReviews: number;
  } | null>(null);
  const rawProduct =
    hydratedProduct && hydratedProduct.id === incomingProduct.id
      ? hydratedProduct
      : incomingProduct;
  const product: Product = useMemo(
    () =>
      liveRatingStats
        ? {
            ...rawProduct,
            rating: liveRatingStats.averageRating,
            reviewCount: liveRatingStats.totalReviews
          }
        : rawProduct,
    [rawProduct, liveRatingStats]
  );
  const t = TRANSLATIONS[lang];
  const [activeImageIndex, setActiveImageIndex] = useState(0);
  const actualGalleryImages = useMemo(() => {
    return resolveProductImageCandidates(product);
  }, [product]);
  const hasRealProductImages = actualGalleryImages.length > 0;
  const galleryImages = hasRealProductImages
    ? actualGalleryImages
    : [PRODUCT_PLACEHOLDER_SVG];
  const activeDisplayImage =
    galleryImages[activeImageIndex] || galleryImages[0] || PRODUCT_PLACEHOLDER_SVG;

  useEffect(() => {
    if (activeImageIndex >= galleryImages.length) {
      setActiveImageIndex(0);
    }
  }, [activeImageIndex, galleryImages.length]);

  // Always hydrate / revalidate latest backend product media, description & specifications
  useEffect(() => {
    setHydratedProduct(null);
    setActiveImageIndex(0);
    let cancelled = false;
    const qs = new URLSearchParams({
      slug: incomingProduct.seo?.handle || incomingProduct.slug || incomingProduct.id,
      category: incomingProduct.category || ''
    });
    fetch('/api/products/resolve?' + qs.toString(), { cache: 'no-store' })
      .then((res) => (res.ok ? res.json() : null))
      .then((data) => {
        if (!cancelled && data?.ok && data.product && data.product.id === incomingProduct.id) {
          setHydratedProduct(data.product);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [incomingProduct.id, incomingProduct._isSummary, incomingProduct.slug, incomingProduct.seo?.handle, incomingProduct.category, incomingProduct.updatedAt]);

  // Always fetch accurate live review stats on product mount/switch
  useEffect(() => {
    setLiveRatingStats(null);
    let cancelled = false;
    fetchProductReviews(incomingProduct.id, { page: 1, limit: 1 })
      .then((res) => {
        if (!cancelled && res?.ok && res.stats) {
          setLiveRatingStats({
            averageRating: res.stats.averageRating,
            totalReviews: res.stats.totalReviews
          });
          onProductRatingUpdated?.(
            incomingProduct.id,
            res.stats.averageRating,
            res.stats.totalReviews
          );
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [incomingProduct.id]);

  // Dynamically inject product-specific SEO title, meta description, OpenGraph, Twitter & Product JSON-LD
  useEffect(() => {
    applyProductSEOMetaTags(product, STORE_SETTINGS.name || 'BanglaXpress');
  }, [product]);
  const hasColorOption = product.options !== undefined
    ? product.options.some((o) => {
        const l = o.name.toLowerCase();
        return (l === 'color' || l === 'colour' || l === 'কালার' || l.includes('color')) && o.values && o.values.length > 0;
      })
    : Boolean(product.colors && product.colors.length > 0);

  const hasSizeOption = product.options !== undefined
    ? product.options.some((o) => {
        const l = o.name.toLowerCase();
        return (l === 'size' || l === 'সাইজ' || l.includes('size')) && o.values && o.values.length > 0;
      })
    : Boolean(product.sizes && product.sizes.length > 0);

  const [selectedColor, setSelectedColor] = useState<string | undefined>(() => {
    if (!hasColorOption) return undefined;
    const colorOpt = product.options?.find((o) => {
      const l = o.name.toLowerCase();
      return l === 'color' || l === 'colour' || l === 'কালার' || l.includes('color');
    });
    if (colorOpt && colorOpt.values && colorOpt.values.length > 0) return getDisplayNameForColor(colorOpt.values[0]);
    return product.colors && product.colors.length > 0 ? getDisplayNameForColor(product.colors[0].name) : undefined;
  });

  const [selectedSize, setSelectedSize] = useState<string | undefined>(() => {
    if (!hasSizeOption) return undefined;
    const sizeOpt = product.options?.find((o) => {
      const l = o.name.toLowerCase();
      return l === 'size' || l === 'সাইজ' || l.includes('size');
    });
    if (sizeOpt && sizeOpt.values && sizeOpt.values.length > 0) return sizeOpt.values[0];
    return product.sizes && product.sizes.length > 0 ? product.sizes[0] : undefined;
  });

  const [quantity, setQuantity] = useState(1);
  const [copiedLink, setCopiedLink] = useState(false);
  const [activeTab, setActiveTab] = useState<'desc' | 'specs' | 'reviews' | 'warranty'>('desc');
  const [addedAlert, setAddedAlert] = useState(false);

  // Dynamic Option selection map e.g. { Color: 'Orange', Size: 'M', Material: 'Aluminum', Features: 'Foldable' }
  const [selectedOptions, setSelectedOptions] = useState<Record<string, string>>(() => {
    const init: Record<string, string> = {};
    if (product.options && product.options.length > 0) {
      product.options.forEach((opt) => {
        if (opt.values && opt.values.length > 0) {
          init[opt.name] = opt.values[0];
        }
      });
    }
    if (hasColorOption && product.colors && product.colors.length > 0 && !init['Color']) {
      init['Color'] = product.colors[0].name;
    }
    if (hasSizeOption && product.sizes && product.sizes.length > 0 && !init['Size']) {
      init['Size'] = product.sizes[0];
    }
    return init;
  });

  // Hover-to-Zoom states
  const [isZoomed, setIsZoomed] = useState(false);
  const [zoomLevel, setZoomLevel] = useState(2.2); // 2.2x zoom magnification
  const [zoomPosition, setZoomPosition] = useState({ x: 50, y: 50 }); // percentage
  const [zoomMode, setZoomMode] = useState<'inline' | 'loupe'>('inline');
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);
  const [lightboxZoom, setLightboxZoom] = useState(1);
  const [lightboxPan, setLightboxPan] = useState({ x: 50, y: 50 });
  const imageContainerRef = useRef<HTMLDivElement>(null);

  // Mouse move handler for calculating lens position
  const handleMouseMove = (e: React.MouseEvent<HTMLDivElement>) => {
    if (!imageContainerRef.current) return;
    const { left, top, width, height } = imageContainerRef.current.getBoundingClientRect();

    // Calculate cursor position in percentages (0 to 100)
    const x = Math.max(0, Math.min(100, ((e.clientX - left) / width) * 100));
    const y = Math.max(0, Math.min(100, ((e.clientY - top) / height) * 100));
    setZoomPosition({ x, y });
  };

  const handleMouseEnter = () => {
    setIsZoomed(true);
  };

  const handleMouseLeave = () => {
    setIsZoomed(false);
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (!isZoomed) return;
    const levels = [1.8, 2.2, 3.0, 4.0];
    const currentIdx = levels.indexOf(zoomLevel);
    if (e.deltaY < 0 && currentIdx < levels.length - 1) {
      e.preventDefault();
      setZoomLevel(levels[currentIdx + 1]);
    } else if (e.deltaY > 0 && currentIdx > 0) {
      e.preventDefault();
      setZoomLevel(levels[currentIdx - 1]);
    }
  };

  useEffect(() => {
    if (!isLightboxOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setIsLightboxOpen(false);
      } else if (e.key === 'ArrowRight' && galleryImages.length > 1) {
        setActiveImageIndex((prev) => (prev + 1) % galleryImages.length);
      } else if (e.key === 'ArrowLeft' && galleryImages.length > 1) {
        setActiveImageIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isLightboxOpen, galleryImages.length]);

  const hasUserSelectedVariantRef = useRef(false);
  const lastScrolledProductIdRef = useRef<string | null>(null);

  // Scroll to top & reset tab/quantity ONLY when navigating to a different product ID
  useEffect(() => {
    const isNewProduct = lastScrolledProductIdRef.current !== incomingProduct.id;
    lastScrolledProductIdRef.current = incomingProduct.id;

    if (isNewProduct) {
      hasUserSelectedVariantRef.current = false;
      setActiveImageIndex(0);
      setIsZoomed(false);
      setIsLightboxOpen(false);
      setLightboxZoom(1);
      setQuantity(1);
      setActiveTab('desc');
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }, [incomingProduct.id]);

  // Sync default variant options when product options hydrate (without scrolling or resetting tab/quantity)
  useEffect(() => {
    if (hasUserSelectedVariantRef.current) return;
    const init: Record<string, string> = {};
    if (product.options && product.options.length > 0) {
      product.options.forEach((opt) => {
        if (opt.values && opt.values.length > 0) {
          init[opt.name] = opt.values[0];
        }
      });
    }

    const colorOpt = product.options?.find((o) => {
      const l = o.name.toLowerCase();
      return (l === 'color' || l === 'colour' || l === 'কালার' || l.includes('color')) && o.values && o.values.length > 0;
    });
    const canHaveColor = product.options !== undefined
      ? Boolean(colorOpt)
      : Boolean(product.colors && product.colors.length > 0);

    const sizeOpt = product.options?.find((o) => {
      const l = o.name.toLowerCase();
      return (l === 'size' || l === 'সাইজ' || l.includes('size')) && o.values && o.values.length > 0;
    });
    const canHaveSize = product.options !== undefined
      ? Boolean(sizeOpt)
      : Boolean(product.sizes && product.sizes.length > 0);

    if (canHaveColor && product.colors && product.colors.length > 0 && !init['Color']) {
      init['Color'] = product.colors[0].name;
    }
    if (canHaveSize && product.sizes && product.sizes.length > 0 && !init['Size']) {
      init['Size'] = product.sizes[0];
    }
    setSelectedOptions(init);
    setSelectedColor(
      canHaveColor
        ? getDisplayNameForColor(
            init['Color'] || (product.colors && product.colors.length > 0 ? product.colors[0].name : '')
          ) || undefined
        : undefined
    );
    setSelectedSize(
      canHaveSize
        ? init['Size'] || (product.sizes && product.sizes.length > 0 ? product.sizes[0] : undefined)
        : undefined
    );
  }, [product.id, product.options, product.colors, product.sizes]);

  // Find matching variant based on selectedOptions
  const activeVariant = React.useMemo(() => {
    if (!product.variants || product.variants.length === 0) return null;
    return (
      product.variants.find((v) => {
        if (!v.options) return false;
        return Object.entries(selectedOptions).every(([optName, optVal]) => {
          const matchKey = Object.keys(v.options).find(
            (k) => k.toLowerCase() === optName.toLowerCase()
          );
          if (!matchKey) return true;
          return v.options[matchKey] === optVal;
        });
      }) || product.variants[0]
    );
  }, [product.variants, selectedOptions]);

  // Sync active variant image only after the user selects a variant option (strictly within saved galleryImages)
  useEffect(() => {
    if (!hasUserSelectedVariantRef.current) return;
    if (activeVariant?.image) {
      const targetNorm = normalizeStoreImageUrl(activeVariant.image);
      const idx = galleryImages.findIndex((g) => normalizeStoreImageUrl(g) === targetNorm);
      if (idx !== -1) {
        setActiveImageIndex(idx);
      }
    }
  }, [activeVariant, galleryImages]);

  const handleSelectOptionValue = (optName: string, val: string) => {
    hasUserSelectedVariantRef.current = true;
    setSelectedOptions((prev) => ({
      ...prev,
      [optName]: val
    }));
    const lowerOpt = optName.toLowerCase();
    if (lowerOpt === 'color' || lowerOpt === 'colour' || lowerOpt === 'কালার' || lowerOpt.includes('color')) {
      setSelectedColor(getDisplayNameForColor(val));
    }
    if (lowerOpt === 'size' || lowerOpt === 'সাইজ' || lowerOpt.includes('size')) {
      setSelectedSize(val);
    }
  };

  const currentPrice = activeVariant?.price ?? product.price;
  const currentOriginalPrice = activeVariant?.compareAtPrice ?? product.originalPrice;
  const currentSavings = Math.max(0, currentOriginalPrice - currentPrice);
  const currentDiscountPercent =
    currentOriginalPrice > currentPrice
      ? Math.round(((currentOriginalPrice - currentPrice) / currentOriginalPrice) * 100)
      : product.discountPercent;
  const currentStock = activeVariant?.inventory ?? product.stockCount;
  const currentSku = activeVariant?.sku || product.sku;

  const canonicalProductUrl = resolveCanonicalProductUrl(product);

  // Dynamic Specifications merged with Category Metafields and Product Metafield Specification
  const mergedSpecs = useMemo(() => {
    const rawSpecs: Record<string, string> = { ...(product.specifications || {}) };

    // Also parse from product.productMetafields?.specification if present
    if (product.productMetafields?.specification) {
      const rawLines = product.productMetafields.specification.split(/[\r\n|]+/);
      rawLines.forEach((line) => {
        const trimmed = line.trim();
        if (!trimmed) return;
        const colonIdx = trimmed.indexOf(':');
        if (colonIdx !== -1) {
          const k = trimmed.slice(0, colonIdx).trim();
          const v = trimmed.slice(colonIdx + 1).trim();
          if (k && v) {
            rawSpecs[k] = v;
          }
        }
      });
    }

    if (product.categoryMetafields) {
      Object.entries(product.categoryMetafields).forEach(([k, v]) => {
        if (k === 'color' || k === 'features' || v === undefined || v === null || v === '') return;
        const formattedKey = k.replace(/([A-Z])/g, ' $1').replace(/^./, (s) => s.toUpperCase());
        if (!rawSpecs[formattedKey]) {
          rawSpecs[formattedKey] = Array.isArray(v) ? v.join(', ') : String(v);
        }
      });
    }

    // Exclude 'Features' from the Specifications table since features are displayed in the Key Features section
    const specs: Record<string, string> = {};
    Object.entries(rawSpecs).forEach(([k, v]) => {
      const lower = k.trim().toLowerCase();
      if (lower !== 'features' && lower !== 'feature') {
        specs[k] = v;
      }
    });

    return specs;
  }, [product.specifications, product.categoryMetafields, product.productMetafields]);

  const handleShare = async () => {
    const isMobileDevice =
      typeof window !== 'undefined' &&
      typeof navigator !== 'undefined' &&
      typeof navigator.share === 'function' &&
      ((window.matchMedia?.('(pointer: coarse)')?.matches ?? false) ||
        /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini/i.test(
          navigator.userAgent || ''
        ));

    if (isMobileDevice && navigator.share) {
      try {
        await navigator.share({
          title: getProductTitle(product, lang),
          text: `${getProductTitle(product, lang)} — ৳${currentPrice.toLocaleString('en-US')}`,
          url: canonicalProductUrl
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }

    const ok = await copyTextToClipboard(canonicalProductUrl);
    if (ok) {
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleAddToCartWithFeedback = () => {
    const customizedProduct: Product = {
      ...product,
      price: currentPrice,
      originalPrice: currentOriginalPrice,
      sku: currentSku,
      stockCount: currentStock
    };
    onAddToCart(customizedProduct, quantity, selectedColor, selectedSize);
    setAddedAlert(true);
    setTimeout(() => setAddedAlert(false), 3000);
  };

  const handleFastBuyNowWithVariant = () => {
    const customizedProduct: Product = {
      ...product,
      price: currentPrice,
      originalPrice: currentOriginalPrice,
      sku: currentSku,
      stockCount: currentStock
    };
    onFastBuyNow(customizedProduct, quantity, selectedColor, selectedSize);
  };

  const savings = currentSavings;

  const bulkTiers = useMemo(
    () => normalizeBulkTiers(product.bulkPricingTiers),
    [product.bulkPricingTiers]
  );
  const bulkPricing = useMemo(
    () => calculateItemBulkPricing(product, quantity, currentPrice),
    [product, quantity, currentPrice]
  );

  // Filter related products in the same category
  const relatedProducts = allProducts
    .filter((p) => p.id !== product.id && (p.category === product.category || p.vendor === product.vendor))
    .slice(0, 4);

  return (
    <div className="min-h-screen bg-[#f8f9fa] pb-24 sm:pb-16 animate-in fade-in duration-200">
      
      {/* Top Sticky Breadcrumbs & Quick Back Navigation Header */}
      <div className="sticky top-0 z-30 bg-white/95 backdrop-blur-md border-b border-gray-200 shadow-xs">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex items-center justify-between gap-3">
          
          {/* Back button & Breadcrumb Navigation */}
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <button
              id="back-to-store-btn"
              onClick={onBackToStore}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs sm:text-sm font-bold transition-colors cursor-pointer shrink-0"
              title="শপে ফিরে যান"
            >
              <ArrowLeft className="w-4 h-4 text-gray-700" />
              <span className="hidden sm:inline">হোমে ফিরে যান</span>
              <span className="sm:hidden">ফিরে যান</span>
            </button>

            <div className="h-4 w-px bg-gray-300 hidden sm:block" />

            <nav className="hidden md:flex items-center gap-1.5 text-xs text-gray-500 font-medium truncate" aria-label="Breadcrumb">
              <button
                type="button"
                onClick={onBackToStore}
                className="hover:text-rose-600 cursor-pointer"
              >
                Home
              </button>
              <span className="text-gray-400">›</span>
              <button
                type="button"
                onClick={() => {
                  if (onSelectCategory) onSelectCategory(product.category);
                  onBackToStore();
                }}
                className="hover:text-rose-600 text-sky-700 cursor-pointer font-semibold"
              >
                {product.category}
              </button>
              <span className="text-gray-400">›</span>
              <span className="text-gray-800 truncate font-semibold">
                {product.name}
              </span>
            </nav>
          </div>

          {/* Quick Header Actions: Wishlist, Share, Hotline */}
          <div className="flex items-center gap-2 shrink-0">
            {onToggleCompare && (
              <button
                onClick={() => onToggleCompare(product)}
                className={`p-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                  isCompared
                    ? 'bg-rose-50 border-rose-400 text-rose-700'
                    : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
                }`}
                title="তুলনা তালিকায় যুক্ত করুন"
              >
                <Scale className="w-4 h-4" />
                <span className="hidden lg:inline">{isCompared ? 'তুলনায় যুক্ত' : 'তুলনা'}</span>
              </button>
            )}

            <button
              onClick={() => onToggleWishlist(product)}
              className={`p-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-all ${
                isWishlisted
                  ? 'bg-rose-50 border-rose-400 text-rose-600'
                  : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
              title="উইশলিস্টে রাখুন"
            >
              <Heart className={`w-4 h-4 ${isWishlisted ? 'fill-rose-600 text-rose-600' : ''}`} />
              <span className="hidden sm:inline">{isWishlisted ? 'উইশলিস্টে আছে' : 'উইশলিস্ট'}</span>
            </button>

            <button
              onClick={handleShare}
              className="p-2 rounded-xl border border-gray-200 bg-white hover:bg-gray-50 text-gray-700 text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer"
              title={lang === 'en' ? 'Share product link' : 'লিংক শেয়ার করুন'}
            >
              <Share2 className="w-4 h-4 text-gray-600" />
              <span className="hidden sm:inline">
                {copiedLink
                  ? lang === 'en'
                    ? 'Copied!'
                    : 'কপি হয়েছে!'
                  : lang === 'en'
                  ? 'Share'
                  : 'শেয়ার'}
              </span>
            </button>
          </div>

        </div>
      </div>

      {/* Main Full-Screen Body Container */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-8">
        
        {/* Added Alert Toast */}
        {addedAlert && (
          <div className="bg-emerald-600 text-white p-3.5 rounded-xl shadow-lg flex items-center justify-between animate-in slide-in-from-top-3 duration-200">
            <div className="flex items-center gap-2 text-xs sm:text-sm font-bold">
              <CheckCircle2 className="w-5 h-5" />
              <span>পণ্যটি সফলভাবে শপিং কার্টে যুক্ত হয়েছে!</span>
            </div>
            {onOpenCart && (
              <button
                onClick={onOpenCart}
                className="px-3 py-1 bg-white text-emerald-800 text-xs font-black rounded-lg hover:bg-emerald-50 transition-colors"
              >
                কার্ট দেখুন
              </button>
            )}
          </div>
        )}

        {/* 2-Column Product Showcase Grid (Independent content heights prevent blank space below shorter column) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          
          {/* LEFT COLUMN: Gallery Showcase */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-gray-200 p-4 sm:p-6 shadow-sm flex flex-col gap-3.5">
              
              {/* Primary High-Resolution Display Stage with Interactive Hover-to-Zoom */}
              <div className="relative">
                <div
                  ref={imageContainerRef}
                  id="product-image-zoom-container"
                  onMouseMove={handleMouseMove}
                  onMouseEnter={handleMouseEnter}
                  onMouseLeave={handleMouseLeave}
                  onWheel={handleWheelZoom}
                  onClick={() => {
                    setLightboxZoom(1);
                    setLightboxPan({ x: 50, y: 50 });
                    setIsLightboxOpen(true);
                  }}
                  className={`w-full aspect-square sm:h-[480px] rounded-2xl overflow-hidden bg-white border border-gray-200 relative flex items-center justify-center p-3 select-none group ${
                    isZoomed ? 'cursor-crosshair' : 'cursor-zoom-in'
                  }`}
                >
                  {/* Primary Image with smooth cursor-origin hardware zoom */}
                  <img
                    src={activeDisplayImage}
                    alt={product.name}
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImgErrorWithFallbacks(e, galleryImages)}
                    style={{
                      transform:
                        isZoomed && zoomMode === 'inline' ? `scale(${zoomLevel})` : 'scale(1)',
                      transformOrigin: `${zoomPosition.x}% ${zoomPosition.y}%`
                    }}
                    className="w-full h-full object-contain transition-transform duration-150 ease-out will-change-transform pointer-events-none"
                  />

                  {/* Subtle Lens Viewfinder Reticle when hovering */}
                  {isZoomed && (
                    <div
                      className={`pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-xl border-2 transition-opacity duration-100 ${
                        zoomMode === 'loupe'
                          ? 'w-32 h-32 border-rose-500 bg-rose-500/10 shadow-md hidden lg:block'
                          : 'w-20 h-20 border-rose-500/50 bg-white/10 shadow-xs'
                      }`}
                      style={{
                        left: `${zoomPosition.x}%`,
                        top: `${zoomPosition.y}%`
                      }}
                    />
                  )}

                  {/* Floating Discount Badge */}
                  <div className="absolute top-4 left-4 flex flex-col gap-1.5 z-10 pointer-events-none">
                    <span className="px-3 py-1 rounded-lg text-xs font-black bg-rose-600 text-white shadow-md">
                      -{product.discountPercent}% OFF
                    </span>
                    {product.badge && (
                      <span className="px-2.5 py-0.5 rounded-md text-[11px] font-bold bg-slate-900 text-amber-400 shadow-md">
                        {product.badge}
                      </span>
                    )}
                  </div>

                  {/* Fullscreen Expand Button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setLightboxZoom(1);
                      setLightboxPan({ x: 50, y: 50 });
                      setIsLightboxOpen(true);
                    }}
                    className="absolute top-4 right-4 z-10 p-2 rounded-xl bg-white/90 hover:bg-white text-gray-700 hover:text-rose-600 border border-gray-200 shadow-sm transition-all cursor-pointer"
                    title={lang === 'en' ? 'Open fullscreen zoom' : 'ফুলস্ক্রিন জুম দেখুন'}
                  >
                    <Maximize2 className="w-4 h-4" />
                  </button>

                  {/* Free Delivery Tag if high value */}
                  {product.price >= 2000 && (
                    <span className="absolute bottom-4 left-4 px-2.5 py-1 rounded-md text-xs font-bold bg-emerald-600 text-white flex items-center gap-1 shadow-md pointer-events-none z-10">
                      <Truck className="w-3.5 h-3.5" />{' '}
                      {lang === 'en' ? 'Free Delivery Offer' : 'ফ্রি ডেলিভারি অফার'}
                    </span>
                  )}

                  {/* Zoom Hint / Magnifier Indicator Pill */}
                  <div className="absolute bottom-4 right-4 z-10 flex items-center gap-1.5 bg-black/75 backdrop-blur-md text-white text-[11px] font-semibold px-2.5 py-1 rounded-lg pointer-events-none transition-opacity">
                    <ZoomIn className="w-3.5 h-3.5 text-amber-300" />
                    <span>
                      {isZoomed
                        ? lang === 'en'
                          ? `${zoomLevel}x Zoom Active`
                          : `${zoomLevel}x জুম সক্রিয়`
                        : lang === 'en'
                        ? 'Hover to zoom • Click to expand'
                        : 'হোভার করে জুম • ক্লিক করে বড় দেখুন'}
                    </span>
                  </div>
                </div>

                {/* Desktop Side Loupe Magnifier Panel (shown when Loupe mode is selected & hovering) */}
                {isZoomed && zoomMode === 'loupe' && (
                  <div
                    id="product-side-loupe-preview"
                    className="hidden lg:flex items-center justify-center absolute left-[calc(100%+1.5rem)] top-0 w-[440px] h-[480px] rounded-2xl border-2 border-gray-200 bg-white shadow-2xl overflow-hidden z-40 pointer-events-none p-3"
                  >
                    <img
                      src={activeDisplayImage}
                      alt={`${product.name} magnified`}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImgErrorWithFallbacks(e, galleryImages)}
                      style={{
                        transform: `scale(${zoomLevel})`,
                        transformOrigin: `${zoomPosition.x}% ${zoomPosition.y}%`
                      }}
                      className="w-full h-full object-contain will-change-transform"
                    />
                    <div className="absolute top-3 left-3 px-2.5 py-1 rounded-lg bg-black/75 text-white text-[11px] font-bold flex items-center gap-1.5">
                      <ZoomIn className="w-3.5 h-3.5 text-amber-300" />
                      <span>{zoomLevel}x {lang === 'en' ? 'Detail Loupe' : 'ডিটেইল লুপ'}</span>
                    </div>
                  </div>
                )}

                {/* Interactive Zoom Level & Mode Controller */}
                <div className="flex flex-wrap items-center justify-between gap-2 mt-2.5 px-1 text-xs text-gray-500">
                  <span className="text-[11px] text-gray-500 flex items-center gap-1">
                    <ZoomIn className="w-3 h-3 text-gray-400" />{' '}
                    {lang === 'en'
                      ? 'Hover image to inspect fine details'
                      : 'ছবির উপর মাউস আনলে ডিটেইল জুম হবে'}
                  </span>

                  <div className="flex items-center gap-2 flex-wrap">
                    {/* Zoom Mode Toggle (Desktop) */}
                    <div className="hidden lg:flex items-center gap-0.5 bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                      <button
                        type="button"
                        onClick={() => setZoomMode('inline')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                          zoomMode === 'inline'
                            ? 'bg-gray-900 text-white shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        {lang === 'en' ? 'In-Frame' : 'ইন-ফ্রেম'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setZoomMode('loupe')}
                        className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                          zoomMode === 'loupe'
                            ? 'bg-gray-900 text-white shadow-xs'
                            : 'text-gray-600 hover:text-gray-900'
                        }`}
                      >
                        {lang === 'en' ? 'Side Loupe' : 'সাইড লুপ'}
                      </button>
                    </div>

                    {/* Magnification Levels */}
                    <div className="flex items-center gap-1 bg-gray-100 p-0.5 rounded-lg border border-gray-200">
                      <span className="text-[10px] text-gray-600 px-1 font-bold">
                        {lang === 'en' ? 'Zoom:' : 'জুম:'}
                      </span>
                      {[1.8, 2.2, 3.0, 4.0].map((lvl) => (
                        <button
                          key={lvl}
                          type="button"
                          onClick={() => setZoomLevel(lvl)}
                          className={`px-2 py-0.5 rounded text-[10px] font-bold transition-all cursor-pointer ${
                            zoomLevel === lvl
                              ? 'bg-rose-600 text-white shadow-xs'
                              : 'text-gray-600 hover:text-gray-900 hover:bg-gray-200'
                          }`}
                        >
                          {lvl}x
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              </div>

              {/* Product Thumbnails Row: 1 thumbnail for 1 image, exact count for multiple, none for neutral placeholder */}
              {hasRealProductImages && galleryImages.length >= 1 && (
                <div className="flex gap-3 overflow-x-auto pb-1 scrollbar-thin">
                  {galleryImages.map((img, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => setActiveImageIndex(idx)}
                      onMouseEnter={() => setActiveImageIndex(idx)}
                      className={`w-20 h-20 sm:w-24 sm:h-24 rounded-xl overflow-hidden border-2 flex-shrink-0 transition-all p-1 bg-white cursor-pointer ${
                        activeImageIndex === idx
                          ? 'border-rose-600 ring-2 ring-rose-200 shadow-sm'
                          : 'border-gray-200 hover:border-gray-300 opacity-75 hover:opacity-100'
                      }`}
                    >
                      <img
                        src={normalizeStoreImageUrl(img) || PRODUCT_PLACEHOLDER_SVG}
                        alt=""
                        referrerPolicy="no-referrer"
                        onError={(e) => handleImgErrorWithFallbacks(e)}
                        className="w-full h-full object-cover rounded-lg"
                      />
                    </button>
                  ))}
                </div>
              )}

              {/* Fast Assurance Info Box (Bangladesh Courier & Warranty Standard) */}
              <div className="bg-slate-50 rounded-2xl p-4 border border-slate-200">
                <div className="flex items-center gap-2 mb-3 text-xs font-bold text-gray-800">
                  <ShieldCheck className="w-4 h-4 text-emerald-600" />
                  <span>ডেলিভারি ও কাস্টমার সার্ভিস নিশ্চয়তা</span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="p-3 bg-white rounded-xl border border-gray-100 shadow-xs flex items-start gap-2.5">
                    <Truck className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs font-bold text-gray-900">এক্সপ্রেস ডেলিভারি</h4>
                      <div className="text-[10.5px] text-gray-500 mt-1 space-y-0.5 leading-snug">
                        <p>ঢাকার ভেতরে | 60৳ (24 - 48 Hours)</p>
                        <p>ঢাকা উপশহর | 100৳ (24 - 48 Hours)</p>
                        <p>ঢাকার বাইরে | 120৳ (48 - 72 Hours)</p>
                      </div>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-gray-100 shadow-xs flex items-start gap-2.5">
                    <RotateCcw className="w-4 h-4 text-sky-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs font-bold text-gray-900">সহজ রিটার্ন</h4>
                      <p className="text-[11px] font-semibold text-slate-800 mt-0.5">
                        ইনস্ট্যান্ট এক্সচেঞ্জ সুবিধা
                      </p>
                      <p className="text-[10.5px] text-gray-500 mt-0.5 leading-snug">
                        পার্সেল রিসিভ করার পর আনবক্সিং ভিডিও সহ যোগাযোগ করলে দ্রুত সমাধান প্রদান করা হবে।
                      </p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-gray-100 shadow-xs flex items-start gap-2.5">
                    <ShieldCheck className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs font-bold text-gray-900">১০০% আসল পণ্য</h4>
                      <p className="text-[10.5px] text-gray-500 mt-0.5">
                        ওয়ারেন্টি: {product.warranty || '7 Days Replacement Guarantee'}
                      </p>
                    </div>
                  </div>

                  <div className="p-3 bg-white rounded-xl border border-gray-100 shadow-xs flex items-start gap-2.5">
                    <Package className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                    <div>
                      <h4 className="text-xs font-bold text-gray-900">ক্যাশ অন ডেলিভারি</h4>
                      <p className="text-[10.5px] text-gray-500 mt-0.5 leading-snug">
                        অরিজিনাল সকল প্রোডাক্ট ডেলিভারির সময় চেক করে দেখে মূল্য পরিশোধ করুন।
                      </p>
                    </div>
                  </div>
                </div>
              </div>

          </div>

          {/* RIGHT COLUMN: Full Product Information, Pricing, Variants & Purchase Actions */}
          <div className="lg:col-span-6 bg-white rounded-2xl border border-gray-200 p-4 sm:p-6 shadow-sm flex flex-col space-y-4">
            <div className="space-y-4">
                
                {/* Category / Collection Badge Box, Product Link & SKU */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  {/* Collections & Categories Pill / Tag Box */}
                  <div className="flex items-center gap-2 flex-wrap">
                    <div
                      onClick={() => {
                        if (onSelectCategory) onSelectCategory(product.category);
                      }}
                      className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-md text-xs font-bold text-emerald-700 bg-emerald-50 border-2 border-emerald-500 shadow-xs hover:bg-emerald-100/70 transition-all cursor-pointer group"
                      title="ক্যাটাগরি ব্রাউজ করুন"
                    >
                      <span>
                        {product.category || (product.collections && product.collections[0]) || 'Gadgets & Accessories'}
                      </span>
                    </div>
                  </div>

                  {currentSku && (
                    <span className="font-mono text-xs text-gray-400">SKU: {currentSku}</span>
                  )}
                </div>

                {/* Primary Bengali / English Title */}
                <div>
                  <h1 className="text-xl sm:text-2xl lg:text-3xl font-black text-gray-900 leading-snug tracking-tight">
                    {getProductTitle(product, lang)}
                  </h1>
                  <p className="text-sm sm:text-base text-gray-600 mt-1.5 font-medium leading-relaxed">
                    {lang === 'bn' ? product.name : (product.banglaName || '')}
                  </p>
                </div>

                {/* Rating & Stock Status */}
                <div className="flex items-center gap-3 sm:gap-4 flex-wrap pb-1 border-b border-gray-100">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveTab('reviews');
                      setTimeout(() => {
                        document
                          .getElementById('product-reviews-tabs')
                          ?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                      }, 50);
                    }}
                    className="flex items-center gap-1 cursor-pointer hover:opacity-80 transition-opacity"
                  >
                    {[1, 2, 3, 4, 5].map((starIdx) => (
                      <Star
                        key={starIdx}
                        className={`w-4 h-4 ${
                          product.reviewCount > 0 && starIdx <= Math.round(product.rating)
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-gray-200 fill-gray-200'
                        }`}
                      />
                    ))}
                    <span className="text-xs font-bold text-gray-800 ml-1">
                      {product.reviewCount > 0
                        ? `${product.rating.toFixed(2).replace(/\.?0+$/, (m) => (m === '.00' ? '.0' : ''))} (${product.reviewCount} ${lang === 'en' ? (product.reviewCount === 1 ? 'Review' : 'Reviews') : 'কাস্টমার রিভিউ'})`
                        : lang === 'en'
                        ? '0.0 (No reviews yet)'
                        : '০.০ (এখনো কোনো রিভিউ নেই)'}
                    </span>
                  </button>

                  <span className="text-emerald-700 bg-emerald-50 px-3 py-1 rounded-full text-xs font-bold flex items-center gap-1 border border-emerald-200">
                    <Check className="w-3.5 h-3.5" />
                    {lang === 'en' ? `In Stock (${currentStock} available)` : `স্টকে আছে (${currentStock} টি এভেইলেবল)`}
                  </span>
                </div>

                {/* Attractive Pricing Box */}
                <div className="p-4 sm:p-5 bg-gradient-to-r from-rose-50 via-red-50 to-orange-50 rounded-2xl border border-rose-200 flex items-center justify-between flex-wrap gap-4">
                  <div>
                    <span className="text-xs font-bold text-gray-500 block mb-1">
                      {lang === 'en' ? 'Special Offer Price' : 'অফার মূল্য (Special Offer Price)'}
                    </span>
                    <div className="flex items-baseline gap-3 flex-wrap">
                      <span className="text-3xl sm:text-4xl font-black text-rose-600 font-mono">
                        ৳{currentPrice.toLocaleString()}
                      </span>
                      {currentOriginalPrice > currentPrice && (
                        <span className="text-base sm:text-lg text-gray-400 line-through font-mono">
                          ৳{currentOriginalPrice.toLocaleString()}
                        </span>
                      )}
                      {currentDiscountPercent > 0 && (
                        <span className="px-2.5 py-1 rounded-md text-xs font-black bg-rose-600 text-white shadow-xs">
                          -{currentDiscountPercent}% {lang === 'en' ? 'OFF' : 'ছাড়'}
                        </span>
                      )}
                    </div>
                  </div>

                  {currentSavings > 0 && (
                    <div className="text-right">
                      <span className="text-xs text-emerald-800 font-bold bg-white border border-emerald-300 px-3 py-1.5 rounded-xl shadow-xs block">
                        {lang === 'en' ? 'Save: ' : 'সাশ্রয়: '}<strong>৳{currentSavings.toLocaleString()}!</strong>
                      </span>
                    </div>
                  )}
                </div>

                {/* Dynamic Product Options / Variants (e.g. Size, Color, Fabric, Features, etc.) */}
                {product.options && product.options.length > 0 ? (
                  <div className="space-y-5 pt-1">
                    {product.options.map((opt) => {
                      const isColor =
                        opt.name.toLowerCase() === 'color' ||
                        opt.name.toLowerCase() === 'colour' ||
                        opt.name === 'কালার' ||
                        opt.name.toLowerCase().includes('color');
                      const isSize = opt.name.toLowerCase() === 'size';
                      const selectedVal = selectedOptions[opt.name] || opt.values[0];

                      if (isColor) {
                        const selectedDisplayColor = getDisplayNameForColor(selectedVal);
                        return (
                          <div key={opt.id || opt.name} className="space-y-2.5">
                            {/* Color Header with selected color name */}
                            <label className="text-xs font-bold text-gray-800 flex items-center justify-between flex-wrap gap-2">
                              <span className="flex items-center gap-1.5">
                                <Palette className="w-4 h-4 text-rose-600" />
                                <span>{opt.name}:</span>
                                <span className="text-gray-900 font-extrabold text-sm ml-1">{selectedDisplayColor}</span>
                              </span>
                            </label>

                            {/* Visual Circles with actual background color and clear ring highlight */}
                            <div className="flex items-center gap-3.5 flex-wrap pt-0.5">
                              {opt.values.map((val) => {
                                const isSelected = selectedVal.toLowerCase() === val.toLowerCase();
                                const hex = getColorHex(val, product.colors);
                                const isLight = isLightColor(hex);
                                const colorLabel = getDisplayNameForColor(val);

                                return (
                                  <button
                                    key={val}
                                    type="button"
                                    onClick={() => {
                                      handleSelectOptionValue(opt.name, val);
                                      setSelectedColor(colorLabel);
                                    }}
                                    title={colorLabel}
                                    aria-label={`Color ${colorLabel}`}
                                    className="group relative flex flex-col items-center gap-1.5 focus:outline-none cursor-pointer"
                                  >
                                    {/* Visual Circle Swatch */}
                                    <div
                                      className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-all duration-200 ${
                                        isSelected
                                          ? 'ring-3 ring-rose-600 ring-offset-2 ring-offset-white shadow-md scale-105'
                                          : 'ring-1 ring-black/15 hover:ring-2 hover:ring-gray-400 hover:ring-offset-2 hover:scale-105 shadow-2xs'
                                      }`}
                                      style={{ backgroundColor: hex }}
                                    >
                                      {/* Subtle inner border to keep pure white or very light pastel colors crisp */}
                                      <span className="absolute inset-0 rounded-full border border-black/10 pointer-events-none" />

                                      {/* Selection Checkmark */}
                                      {isSelected && (
                                        <Check
                                          className={`w-4 h-4 stroke-[3] transition-transform duration-200 ${
                                            isLight ? 'text-gray-900' : 'text-white'
                                          }`}
                                        />
                                      )}
                                    </div>

                                    {/* Color Name Only */}
                                    <span
                                      className={`text-xs max-w-[80px] truncate text-center leading-tight transition-colors ${
                                        isSelected ? 'font-bold text-gray-900' : 'font-medium text-gray-700 group-hover:text-gray-900'
                                      }`}
                                    >
                                      {colorLabel}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        );
                      }

                      return (
                        <div key={opt.id || opt.name} className="space-y-2">
                          <label className="text-xs font-bold text-gray-800 flex items-center justify-between">
                            <span className="flex items-center gap-1.5">
                              <Sliders className="w-3.5 h-3.5 text-gray-500" />
                              <span>{opt.name}:</span>
                            </span>
                            <span className="text-rose-600 font-black">{selectedVal}</span>
                          </label>

                          <div className="flex items-center gap-2 flex-wrap">
                            {opt.values.map((val) => {
                              const isSelected = selectedVal === val;

                              return (
                                <button
                                  key={val}
                                  type="button"
                                  onClick={() => handleSelectOptionValue(opt.name, val)}
                                  className={`px-3.5 py-1.5 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                                    isSelected
                                      ? 'border-rose-600 bg-rose-50 text-rose-700 ring-2 ring-rose-200 shadow-xs'
                                      : 'border-gray-200 hover:border-gray-300 bg-white text-gray-700 hover:bg-gray-50'
                                  }`}
                                >
                                  {val}
                                </button>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  <>
                    {/* Fallback Color Variations - strictly for legacy products without managed options */}
                    {product.options === undefined && hasColorOption && product.colors && product.colors.length > 0 && (
                      <div className="space-y-2.5">
                        <label className="text-xs font-bold text-gray-800 flex items-center justify-between flex-wrap gap-2">
                          <span className="flex items-center gap-1.5">
                            <Palette className="w-4 h-4 text-rose-600" />
                            <span>{lang === 'en' ? 'Select Color:' : 'কালার পছন্দ করুন (Color):'}</span>
                            <span className="text-gray-900 font-extrabold text-sm ml-1">{selectedColor}</span>
                          </span>
                        </label>
                        <div className="flex items-center gap-3.5 flex-wrap pt-0.5">
                          {product.colors.map((c) => {
                            const isSelected = selectedColor === c.name;
                            const hex = c.hex ? c.hex.toUpperCase() : getColorHex(c.name, product.colors);
                            const isLight = isLightColor(hex);

                            return (
                              <button
                                key={c.name}
                                type="button"
                                onClick={() => {
                                  setSelectedColor(c.name);
                                  handleSelectOptionValue('Color', c.name);
                                }}
                                title={c.name}
                                aria-label={`Color ${c.name}`}
                                className="group relative flex flex-col items-center gap-1.5 focus:outline-none cursor-pointer"
                              >
                                {/* Visual circle swatch with actual background color and clear ring highlight */}
                                <div
                                  className={`relative w-10 h-10 sm:w-11 sm:h-11 rounded-full flex items-center justify-center transition-all duration-200 ${
                                    isSelected
                                      ? 'ring-3 ring-rose-600 ring-offset-2 ring-offset-white shadow-md scale-105'
                                      : 'ring-1 ring-black/15 hover:ring-2 hover:ring-gray-400 hover:ring-offset-2 hover:scale-105 shadow-2xs'
                                  }`}
                                  style={{ backgroundColor: hex }}
                                >
                                  {/* Subtle inner border to keep pure white or very light pastel colors crisp */}
                                  <span className="absolute inset-0 rounded-full border border-black/10 pointer-events-none" />

                                  {/* Selection Checkmark */}
                                  {isSelected && (
                                    <Check
                                      className={`w-4 h-4 stroke-[3] transition-transform duration-200 ${
                                        isLight ? 'text-gray-900' : 'text-white'
                                      }`}
                                    />
                                  )}
                                </div>

                                {/* Color Name Only */}
                                <span
                                  className={`text-xs max-w-[80px] truncate text-center leading-tight transition-colors ${
                                    isSelected ? 'font-bold text-gray-900' : 'font-medium text-gray-700 group-hover:text-gray-900'
                                  }`}
                                >
                                  {c.name}
                                </span>
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Fallback Size Variations - strictly for legacy products without managed options */}
                    {product.options === undefined && hasSizeOption && product.sizes && product.sizes.length > 0 && (
                      <div className="space-y-2">
                        <label className="text-xs font-bold text-gray-800 flex items-center justify-between">
                          <span>{lang === 'en' ? 'Select Size:' : 'সাইজ নির্বাচন করুন (Size):'}</span>
                          <span className="text-rose-600 font-black">{selectedSize}</span>
                        </label>
                        <div className="flex items-center gap-2 flex-wrap">
                          {product.sizes.map((sz) => (
                            <button
                              key={sz}
                              type="button"
                              onClick={() => {
                                setSelectedSize(sz);
                                handleSelectOptionValue('Size', sz);
                              }}
                              className={`px-3.5 py-2 rounded-xl border text-xs font-bold transition-all cursor-pointer ${
                                selectedSize === sz
                                  ? 'border-rose-600 bg-rose-50 text-rose-700 ring-2 ring-rose-200'
                                  : 'border-gray-200 hover:border-gray-300 bg-white text-gray-700'
                              }`}
                            >
                              {sz}
                            </button>
                          ))}
                        </div>
                      </div>
                    )}
                  </>
                )}

                {/* Bulk Volume Tier Discounts Panel */}
                {bulkTiers.length > 0 && (
                  <div className="p-3.5 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-2.5">
                    <div className="flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-900">
                        <Layers className="w-4 h-4 text-emerald-600" />
                        <span>
                          {lang === 'en'
                            ? 'Bulk Volume Savings (Auto-Applied at Checkout)'
                            : 'বাল্ক ডিসকাউন্ট অফার (চেকআউটে অটো হিসাব হবে)'}
                        </span>
                      </div>
                      {bulkPricing.activeTier ? (
                        <span className="px-2 py-0.5 rounded-md bg-emerald-600 text-white text-[10.5px] font-bold">
                          -{bulkPricing.discountPercent}% {lang === 'en' ? 'Active' : 'সক্রিয়'}
                        </span>
                      ) : bulkPricing.nextTier ? (
                        <span className="text-[11px] font-semibold text-emerald-700">
                          {lang === 'en'
                            ? `Add ${bulkPricing.unitsNeeded} more for ${bulkPricing.nextTier.discountPercent}% off`
                            : `আরও ${bulkPricing.unitsNeeded}টি নিলে ${bulkPricing.nextTier.discountPercent}% ছাড়`}
                        </span>
                      ) : null}
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {bulkTiers.map((tier) => {
                        const isActive = bulkPricing.activeTier?.minQuantity === tier.minQuantity;
                        const tierUnit = Math.round(currentPrice * (1 - tier.discountPercent / 100));
                        return (
                          <button
                            key={tier.id || tier.minQuantity}
                            type="button"
                            onClick={() => setQuantity(tier.minQuantity)}
                            className={`text-left p-2.5 rounded-xl border transition-all cursor-pointer ${
                              isActive
                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-sm ring-2 ring-emerald-200'
                                : 'bg-white text-gray-800 border-emerald-200 hover:border-emerald-400 hover:bg-emerald-50/40'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-1">
                              <span className="text-[11px] font-black">
                                {lang === 'en' ? `Buy ${tier.minQuantity}+` : `${tier.minQuantity}+ পিস`}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-1.5 py-0.5 rounded ${
                                  isActive
                                    ? 'bg-white/20 text-white'
                                    : 'bg-emerald-100 text-emerald-800'
                                }`}
                              >
                                -{tier.discountPercent}%
                              </span>
                            </div>
                            <div
                              className={`text-xs font-mono font-bold mt-1 ${
                                isActive ? 'text-emerald-50' : 'text-rose-600'
                              }`}
                            >
                              ৳{tierUnit.toLocaleString()}
                              <span className="text-[10px] font-normal opacity-80"> /ea</span>
                            </div>
                            {tier.label && (
                              <span
                                className={`block text-[10px] truncate mt-0.5 ${
                                  isActive ? 'text-emerald-100' : 'text-gray-500'
                                }`}
                              >
                                {tier.label}
                              </span>
                            )}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* Quantity Selector & Total Calculation */}
                <div className="flex items-center justify-between bg-gray-50 p-3.5 rounded-xl border border-gray-200 gap-3 flex-wrap">
                  <div className="flex items-center gap-3">
                    <label className="text-xs font-bold text-gray-700">{lang === 'en' ? 'Quantity:' : 'পরিমাণ (Quantity):'}</label>
                    <div className="flex items-center border border-gray-300 rounded-xl overflow-hidden bg-white shadow-xs">
                      <button
                        type="button"
                        onClick={() => setQuantity(Math.max(1, quantity - 1))}
                        className="px-3.5 py-1.5 text-base font-bold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                      >
                        -
                      </button>
                      <span className="px-4 py-1.5 text-sm font-bold text-gray-900 min-w-10 text-center font-mono">
                        {quantity}
                      </span>
                      <button
                        type="button"
                        onClick={() => setQuantity(quantity + 1)}
                        className="px-3.5 py-1.5 text-base font-bold text-gray-600 hover:bg-gray-100 transition-colors cursor-pointer"
                      >
                        +
                      </button>
                    </div>
                  </div>

                  <div className="text-right ml-auto">
                    <span className="text-[11px] text-gray-500 block">
                      {lang === 'en' ? 'Total Price:' : 'মোট মূল্য:'}
                    </span>
                    <div className="flex items-baseline justify-end gap-2">
                      {bulkPricing.savings > 0 && (
                        <span className="text-xs text-gray-400 line-through font-mono">
                          ৳{bulkPricing.originalLineTotal.toLocaleString()}
                        </span>
                      )}
                      <span className="text-sm sm:text-base font-black text-rose-600 font-mono">
                        ৳{bulkPricing.lineTotal.toLocaleString()}
                      </span>
                    </div>
                    {bulkPricing.savings > 0 && (
                      <span className="inline-flex items-center gap-1 text-[10.5px] font-bold text-emerald-700 mt-0.5">
                        <Tag className="w-3 h-3" />
                        {lang === 'en'
                          ? `Bulk Save ৳${bulkPricing.savings.toLocaleString()} (-${bulkPricing.discountPercent}%)`
                          : `বাল্ক সাশ্রয় ৳${bulkPricing.savings.toLocaleString()} (-${bulkPricing.discountPercent}%)`}
                      </span>
                    )}
                  </div>
                </div>

              </div>

              {/* Purchase Buttons (Primary 2 CTAs matching user layout) */}
              <div className="pt-4 border-t border-gray-100 flex flex-col sm:flex-row gap-3">
                <button
                  id="page-order-now-btn"
                  onClick={handleFastBuyNowWithVariant}
                  className="flex-1 py-3.5 px-5 rounded-xl bg-[#00966a] hover:bg-[#00815b] text-white text-sm font-black flex items-center justify-center gap-2 shadow-lg shadow-emerald-700/20 hover:shadow-emerald-700/30 transition-all cursor-pointer"
                >
                  <Zap className="w-4 h-4 fill-white" />
                  <span>{lang === 'en' ? 'Order Now (Cash on Delivery)' : 'সরাসরি অর্ডার করুন (ক্যাশ অন ডেলিভারি)'}</span>
                </button>

                <button
                  id="page-add-to-cart-btn"
                  onClick={handleAddToCartWithFeedback}
                  className="py-3.5 px-6 rounded-xl border-2 border-[#00966a] text-[#00966a] hover:bg-emerald-50 text-sm font-bold flex items-center justify-center gap-2 transition-all cursor-pointer shadow-xs shrink-0"
                >
                  <ShoppingCart className="w-4 h-4" />
                  <span>{lang === 'en' ? 'Add to Cart' : 'কার্টে যোগ করুন'}</span>
                </button>
              </div>

              {/* Specification Comparison Action */}
              {onToggleCompare && (
                <button
                  type="button"
                  onClick={() => onToggleCompare(product)}
                  className="w-full py-2.5 px-4 rounded-xl border border-gray-200 hover:border-gray-300 bg-white text-xs font-semibold text-gray-700 flex items-center justify-center gap-2 hover:bg-gray-50 transition-all cursor-pointer"
                >
                  <Scale className="w-3.5 h-3.5 text-rose-500" />
                  <span>{lang === 'en' ? '+ Compare with Other Products' : '+ অন্য পণ্যের সাথে স্পেসিফিকেশন তুলনা করুন'}</span>
                </button>
              )}

              {/* Product Social Sharing (Compact row directly below Compare, above inspection notice) */}
              <ProductSocialShare
                product={product}
                currentPrice={currentPrice}
                lang={lang}
              />

              {/* Product Inspection Reassurance */}
              <div className="flex items-center justify-center gap-2 text-xs text-gray-700 font-medium">
                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>
                  {lang === 'en'
                    ? 'Inspect all original products upon delivery before payment.'
                    : 'অরিজিনাল সকল প্রোডাক্ট ডেলিভারির সময় চেক করে দেখে মূল্য পরিশোধ করুন।'}
                </span>
              </div>

              {/* Direct Phone & WhatsApp Order Banner (Exact match with user requested design) */}
              <div className="p-4 sm:p-5 rounded-2xl bg-[#0c1322] border border-slate-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-md">
                <div className="space-y-1">
                  <p className="text-xs sm:text-sm text-slate-300 font-medium">
                    {lang === 'en' ? 'Want to order directly via Phone or WhatsApp?' : 'ফোনে বা WhatsApp এ সরাসরি অর্ডার করতে চান?'}
                  </p>
                  <a
                    href={`tel:${(STORE_SETTINGS.phone || '+8801938812599').replace(/[^0-9+]/g, '')}`}
                    className="inline-flex items-center gap-2 text-emerald-400 hover:text-emerald-300 font-bold text-base sm:text-lg tracking-wide transition-colors"
                  >
                    <Phone className="w-4 h-4 shrink-0" />
                    <span>{STORE_SETTINGS.phone || '+8801938812599'}</span>
                  </a>
                </div>

                <a
                  href={`https://wa.me/${(STORE_SETTINGS.whatsapp || '+8801938812599').replace(/[^0-9]/g, '')}?text=${encodeURIComponent(`Hello, I want to order "${product.name}". Price: ৳${(product.price * quantity).toLocaleString()}`)}`}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#00a884] hover:bg-[#008f6f] text-white font-bold text-xs sm:text-sm transition-all shadow-md shrink-0 cursor-pointer active:scale-95"
                >
                  <svg className="w-4 h-4 fill-white shrink-0" viewBox="0 0 24 24">
                    <path d="M.057 24l1.687-6.163c-1.041-1.804-1.588-3.849-1.587-5.946.003-6.556 5.338-11.891 11.893-11.891 3.181.001 6.167 1.24 8.413 3.488 2.245 2.248 3.481 5.236 3.48 8.414-.003 6.557-5.338 11.892-11.893 11.892-1.99-.001-3.951-.5-5.688-1.448l-6.305 1.654zm6.597-3.807c1.676.995 3.276 1.591 5.392 1.592 5.448 0 9.886-4.434 9.889-9.885.002-5.462-4.415-9.89-9.881-9.892-5.452 0-9.887 4.434-9.889 9.884-.001 2.225.651 3.891 1.746 5.634l-.999 3.648 3.742-.981zm11.387-5.464c-.074-.124-.272-.198-.57-.347-.297-.149-1.758-.868-2.031-.967-.272-.099-.47-.149-.669.149-.198.297-.768.967-.941 1.165-.173.198-.347.223-.644.074-.297-.149-1.255-.462-2.39-1.475-.883-.788-1.48-1.761-1.653-2.059-.173-.297-.018-.458.13-.606.134-.133.297-.347.446-.521.151-.172.2-.296.3-.495.099-.198.05-.372-.025-.521-.075-.148-.669-1.611-.916-2.206-.242-.579-.487-.501-.669-.51l-.57-.01c-.198 0-.52.074-.792.372s-1.04 1.016-1.04 2.479 1.065 2.876 1.213 3.074c.149.198 2.095 3.2 5.076 4.487.709.306 1.263.489 1.694.626.712.226 1.36.194 1.872.118.571-.085 1.758-.719 2.006-1.413.248-.695.248-1.29.173-1.414z"/>
                  </svg>
                  <span>{lang === 'en' ? 'WhatsApp Order' : 'WhatsApp এ অর্ডার'}</span>
                </a>
              </div>

          </div>

        </div>

        {/* Extended Tabs: Detailed Description, Specs, Reviews, Warranty */}
        <div
          id="product-reviews-tabs"
          className="bg-white rounded-2xl border border-gray-200 shadow-sm overflow-hidden scroll-mt-20"
        >
          {/* Tab Navigation Buttons */}
          <div className="flex items-center gap-2 border-b border-gray-200 px-4 sm:px-6 overflow-x-auto bg-gray-50/70">
            <button
              type="button"
              onClick={() => setActiveTab('desc')}
              className={`flex items-center gap-2 px-4 py-3.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'desc'
                  ? 'border-rose-600 text-rose-600 bg-white'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Description</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('specs')}
              className={`flex items-center gap-2 px-4 py-3.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'specs'
                  ? 'border-rose-600 text-rose-600 bg-white'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <Sliders className="w-4 h-4" />
              <span>Specifications</span>
              {Object.keys(mergedSpecs).length > 0 && (
                <span className="px-2 py-0.5 rounded-full text-[11px] bg-gray-100 text-gray-600 font-mono font-semibold">
                  {Object.keys(mergedSpecs).length}
                </span>
              )}
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('warranty')}
              className={`flex items-center gap-2 px-4 py-3.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'warranty'
                  ? 'border-rose-600 text-rose-600 bg-white'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
              <span>Warranty & Delivery</span>
            </button>

            <button
              type="button"
              id="product-reviews-tab-btn"
              onClick={() => setActiveTab('reviews')}
              className={`flex items-center gap-2 px-4 py-3.5 text-xs sm:text-sm font-bold border-b-2 whitespace-nowrap transition-all cursor-pointer ${
                activeTab === 'reviews'
                  ? 'border-rose-600 text-rose-600 bg-white'
                  : 'border-transparent text-gray-600 hover:text-gray-900'
              }`}
            >
              <Star className="w-4 h-4" />
              <span>
                {lang === 'en' ? 'Customer Reviews' : 'কাস্টমার রিভিউ'} ({product.reviewCount || 0})
              </span>
            </button>
          </div>

          {/* Tab Contents */}
          <div className="p-5 sm:p-8">
            
            {/* Tab 1: Description */}
            {activeTab === 'desc' && (
              <div className="space-y-6 text-sm text-gray-700 leading-relaxed animate-in fade-in duration-200">
                <div
                  className="max-w-none text-gray-700 text-sm sm:text-base leading-relaxed [&_h1]:text-2xl [&_h1]:font-bold [&_h1]:my-3 [&_h1]:text-gray-900 [&_h2]:text-xl [&_h2]:font-bold [&_h2]:my-2.5 [&_h2]:text-gray-900 [&_h3]:text-lg [&_h3]:font-semibold [&_h3]:my-2 [&_h3]:text-gray-900 [&_h4]:text-base [&_h4]:font-semibold [&_h4]:my-1.5 [&_p]:my-2 [&_ul]:list-disc [&_ul]:pl-6 [&_ul]:my-2.5 [&_ol]:list-decimal [&_ol]:pl-6 [&_ol]:my-2.5 [&_li]:my-1 [&_a]:text-rose-600 [&_a]:underline [&_blockquote]:border-l-4 [&_blockquote]:border-rose-500 [&_blockquote]:bg-rose-50/40 [&_blockquote]:pl-4 [&_blockquote]:py-1.5 [&_blockquote]:italic [&_blockquote]:my-3 [&_hr]:my-4 [&_hr]:border-gray-200 [&_img]:rounded-xl [&_img]:my-3 [&_img]:max-w-full [&_table]:w-full [&_table]:border-collapse [&_table]:my-3 [&_th]:border [&_th]:border-gray-200 [&_th]:bg-gray-50 [&_th]:px-3 [&_th]:py-2 [&_th]:text-left [&_th]:font-semibold [&_td]:border [&_td]:border-gray-200 [&_td]:px-3 [&_td]:py-2"
                  dangerouslySetInnerHTML={{
                    __html: normalizeDescriptionToHtml(
                      product.description || product.banglaDescription || product.shortDescription || ''
                    )
                  }}
                />

                {product.features && product.features.length > 0 && (
                  <div className="space-y-3 pt-4 border-t border-gray-100">
                    <h3 className="text-base font-bold text-gray-900 flex items-center gap-2">
                      <Sparkles className="w-4 h-4 text-amber-500" />
                      <span>Key Features & Benefits:</span>
                    </h3>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      {product.features.map((feat, i) => (
                        <div key={i} className="flex items-start gap-3 p-3 rounded-xl bg-gray-50 border border-gray-100">
                          <Check className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                          <span className="text-xs sm:text-sm text-gray-800 font-medium">{feat}</span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {product.tags && product.tags.length > 0 && (
                  <div className="pt-4 border-t border-gray-100">
                    <span className="text-xs font-bold text-gray-500 block mb-2">Tags:</span>
                    <div className="flex flex-wrap gap-2">
                      {product.tags.map((tag, i) => (
                        <span key={i} className="px-3 py-1 rounded-lg bg-gray-100 text-gray-700 text-xs font-semibold hover:bg-gray-200 transition-colors">
                          #{tag}
                        </span>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Tab 2: Specifications Table (Exact from image_247f3d89.png) */}
            {activeTab === 'specs' && (
              <div className="animate-in fade-in duration-200">
                {Object.keys(mergedSpecs).length > 0 ? (
                  <div className="border border-gray-200/90 rounded-2xl overflow-hidden max-w-4xl bg-white shadow-2xs">
                    <table className="w-full text-left text-xs sm:text-sm border-collapse bg-white">
                      <tbody className="divide-y divide-gray-200/80">
                        {Object.entries(mergedSpecs).map(([k, v], idx) => (
                          <tr key={idx} className="bg-white hover:bg-gray-50/40 transition-colors">
                            <td className="py-3.5 px-5 font-bold text-gray-900 w-1/3 sm:w-60 border-r border-gray-200/80 align-middle">
                              {k}
                            </td>
                            <td className="py-3.5 px-5 text-gray-700 font-medium leading-relaxed align-middle">
                              {v}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <p className="text-sm text-gray-500 py-4">
                    No specifications listed for this product yet.
                  </p>
                )}
              </div>
            )}

            {/* Tab 3: Warranty & Delivery Details */}
            {activeTab === 'warranty' && (
              <div className="space-y-5 animate-in fade-in duration-200 max-w-4xl">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div className="p-4 rounded-xl border border-emerald-200 bg-emerald-50/60 text-xs space-y-1.5">
                    <div className="flex items-center gap-2 text-emerald-800 font-bold">
                      <ShieldCheck className="w-5 h-5 text-emerald-600" />
                      <span>ওয়ারেন্টি কভারেজ</span>
                    </div>
                    <p className="text-slate-800 font-bold text-sm">{product.warranty || '৭ দিনের রিপ্লেসমেন্ট গ্যারান্টি'}</p>
                    <p className="text-slate-600 leading-relaxed">
                      পণ্যের কোনো টেকনিক্যাল ত্রুটি থাকলে নির্ধারিত সময়ের মধ্যে ফ্রি সার্ভিসিং বা রিপ্লেসমেন্ট প্রযোজ্য।
                    </p>
                  </div>

                  <div className="p-4 rounded-xl border border-sky-200 bg-sky-50/60 text-xs space-y-1.5">
                    <div className="flex items-center gap-2 text-sky-800 font-bold">
                      <RotateCcw className="w-5 h-5 text-sky-600" />
                      <span>সহজ রিটার্ন</span>
                    </div>
                    <p className="text-slate-800 font-bold text-sm">ইনস্ট্যান্ট এক্সচেঞ্জ সুবিধা</p>
                    <p className="text-slate-600 leading-relaxed">
                      পার্সেল রিসিভ করার পর আনবক্সিং ভিডিও সহ যোগাযোগ করলে দ্রুত সমাধান প্রদান করা হবে।
                    </p>
                  </div>

                  <div className="p-4 rounded-xl border border-amber-200 bg-amber-50/60 text-xs space-y-1.5">
                    <div className="flex items-center gap-2 text-amber-800 font-bold">
                      <Truck className="w-5 h-5 text-amber-600" />
                      <span>কুরিয়ার ডেলিভারি পলিসি</span>
                    </div>
                    <div className="text-slate-800 font-bold text-xs space-y-0.5 leading-snug">
                      <p>ঢাকার ভেতরে | 60৳ (24 - 48 Hours)</p>
                      <p>ঢাকা উপশহর | 100৳ (24 - 48 Hours)</p>
                      <p>ঢাকার বাইরে | 120৳ (48 - 72 Hours)</p>
                    </div>
                    <p className="text-slate-600 leading-relaxed">
                      স্টেডফাস্ট ও পাঠাও কুরিয়ারের মাধ্যমে দ্রুততম সময়ে সারা বাংলাদেশে হোম ডেলিভারি।
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Tab 4: Customer Reviews */}
            {activeTab === 'reviews' && (
              <div className="animate-in fade-in duration-200">
                <ProductReviewsSection
                  productId={product.id}
                  productName={getProductTitle(product, lang)}
                  lang={lang}
                  customerSnapshot={customerSnapshot}
                  onOpenCustomerLogin={onOpenCustomerLogin}
                  onStatsUpdated={(nextStats: ProductReviewStats) => {
                    setLiveRatingStats((prev) =>
                      prev &&
                      prev.averageRating === nextStats.averageRating &&
                      prev.totalReviews === nextStats.totalReviews
                        ? prev
                        : {
                            averageRating: nextStats.averageRating,
                            totalReviews: nextStats.totalReviews
                          }
                    );
                    onProductRatingUpdated?.(
                      product.id,
                      nextStats.averageRating,
                      nextStats.totalReviews
                    );
                  }}
                />
              </div>
            )}

          </div>
        </div>

        {/* Similar / Related Products Section */}
        {relatedProducts.length > 0 && (
          <div className="space-y-4 pt-4">
            <div className="flex items-center justify-between">
              <div>
                <h2 className="text-lg sm:text-xl font-black text-gray-900">
                  {lang === 'en' ? 'Related Products' : 'সম্পর্কিত অন্যান্য পণ্যসমূহ (Related Products)'}
                </h2>
                <p className="text-xs text-gray-500 mt-0.5">
                  {lang === 'en' ? 'Other popular gadgets from this category' : 'এই ক্যাটাগরির আরও কিছু জনপ্রিয় ও ট্রেন্ডিং পণ্য'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-4 gap-3 sm:gap-5">
              {relatedProducts.map((relProduct) => (
                <div
                  key={relProduct.id}
                  onClick={() => onSelectRelatedProduct(relProduct)}
                  className="bg-white rounded-2xl border border-gray-200 hover:shadow-lg transition-all p-3 flex flex-col justify-between group cursor-pointer"
                >
                  <div className="w-full h-36 bg-gray-50 rounded-xl overflow-hidden mb-2 relative">
                    <img
                      src={getPrimaryProductImage(relProduct)}
                      alt={relProduct.name}
                      referrerPolicy="no-referrer"
                      onError={(e) => handleImgErrorWithFallbacks(e, resolveProductImageCandidates(relProduct).slice(1))}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                    />
                    <span className="absolute top-2 left-2 px-1.5 py-0.5 rounded text-[10px] font-bold bg-rose-600 text-white">
                      -{relProduct.discountPercent}%
                    </span>
                  </div>

                  <div>
                    <h3 className="text-xs font-bold text-gray-900 line-clamp-2 group-hover:text-rose-600 transition-colors">
                      {getProductTitle(relProduct, lang)}
                    </h3>
                    <div className="flex items-baseline gap-2 mt-1.5">
                      <span className="text-sm font-black text-rose-600 font-mono">
                        ৳{relProduct.price.toLocaleString()}
                      </span>
                      <span className="text-[11px] text-gray-400 line-through font-mono">
                        ৳{relProduct.originalPrice.toLocaleString()}
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectRelatedProduct(relProduct);
                    }}
                    className="mt-3 w-full py-1.5 px-3 rounded-lg bg-gray-100 group-hover:bg-rose-600 group-hover:text-white text-gray-800 text-xs font-bold transition-colors text-center cursor-pointer"
                  >
                    {lang === 'en' ? 'View Details' : 'বিস্তারিত দেখুন'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

      </main>

      {/* Mobile Bottom Floating Action Bar for 1-Tap Purchase */}
      <div className="fixed bottom-0 left-0 right-0 z-40 bg-white/95 backdrop-blur-md border-t border-gray-200 p-3 sm:hidden flex items-center gap-2 shadow-2xl">
        <button
          onClick={handleAddToCartWithFeedback}
          className="flex-1 py-3 px-2 rounded-xl border border-rose-600 text-rose-600 bg-rose-50 text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer"
        >
          <ShoppingCart className="w-4 h-4" />
          <span>{lang === 'en' ? 'Add to Cart' : 'কার্টে যোগ'}</span>
        </button>

        <button
          onClick={() => onFastBuyNow(product, quantity, selectedColor, selectedSize)}
          className="flex-2 py-3 px-3 rounded-xl bg-gradient-to-r from-rose-600 to-red-600 text-white text-xs font-black flex items-center justify-center gap-1.5 shadow-md shadow-rose-600/30 cursor-pointer"
        >
          <Zap className="w-4 h-4 fill-white" />
          <span>{lang === 'en' ? 'Order Now' : 'সরাসরি অর্ডার করুন'}</span>
        </button>
      </div>

      {/* Fullscreen Image Zoom Lightbox Modal */}
      {isLightboxOpen && (
        <div
          className="fixed inset-0 z-[80] bg-black/90 backdrop-blur-sm flex flex-col justify-between p-4 animate-in fade-in duration-150"
          onClick={() => setIsLightboxOpen(false)}
        >
          {/* Top Bar */}
          <div
            className="flex items-center justify-between text-white max-w-6xl w-full mx-auto"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="min-w-0">
              <p className="text-sm font-bold truncate">{getProductTitle(product, lang)}</p>
              <p className="text-[11px] text-gray-400">
                {activeImageIndex + 1} / {galleryImages.length} •{' '}
                {lightboxZoom > 1
                  ? lang === 'en'
                    ? `${lightboxZoom}x Zoom (Move cursor to pan)`
                    : `${lightboxZoom}x জুম (মাউস সরিয়ে দেখুন)`
                  : lang === 'en'
                  ? 'Click image or + to zoom in'
                  : 'জুম করতে ছবিতে বা + এ ক্লিক করুন'}
              </p>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.max(1, Number((z - 0.5).toFixed(1))))}
                disabled={lightboxZoom <= 1}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white transition-colors cursor-pointer"
                title="Zoom out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <span className="text-xs font-mono font-bold px-2 py-1 rounded bg-white/10 min-w-[48px] text-center">
                {lightboxZoom}x
              </span>
              <button
                type="button"
                onClick={() => setLightboxZoom((z) => Math.min(4, Number((z + 0.5).toFixed(1))))}
                disabled={lightboxZoom >= 4}
                className="p-2 rounded-lg bg-white/10 hover:bg-white/20 disabled:opacity-40 text-white transition-colors cursor-pointer"
                title="Zoom in"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => setIsLightboxOpen(false)}
                className="p-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white transition-colors cursor-pointer ml-1"
                title="Close (Esc)"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Center Zoomable Stage */}
          <div
            className="flex-1 flex items-center justify-center relative max-w-5xl w-full mx-auto my-3 overflow-hidden rounded-2xl bg-white/5 border border-white/10"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxZoom((z) => (z === 1 ? 2.5 : 1));
            }}
            onMouseMove={(e) => {
              if (lightboxZoom <= 1) return;
              const rect = e.currentTarget.getBoundingClientRect();
              const x = Math.max(0, Math.min(100, ((e.clientX - rect.left) / rect.width) * 100));
              const y = Math.max(0, Math.min(100, ((e.clientY - rect.top) / rect.height) * 100));
              setLightboxPan({ x, y });
            }}
          >
            {galleryImages.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveImageIndex((prev) => (prev - 1 + galleryImages.length) % galleryImages.length);
                }}
                className="absolute left-3 z-20 p-2.5 rounded-full bg-black/60 hover:bg-black text-white border border-white/20 cursor-pointer"
                title="Previous image"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}

            <img
              src={activeDisplayImage}
              alt={product.name}
              referrerPolicy="no-referrer"
              onError={(e) => handleImgErrorWithFallbacks(e, galleryImages)}
              style={{
                transform: `scale(${lightboxZoom})`,
                transformOrigin: `${lightboxPan.x}% ${lightboxPan.y}%`
              }}
              className={`max-h-[72vh] max-w-full object-contain transition-transform duration-150 ease-out select-none ${
                lightboxZoom > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in'
              }`}
            />

            {galleryImages.length > 1 && (
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setActiveImageIndex((prev) => (prev + 1) % galleryImages.length);
                }}
                className="absolute right-3 z-20 p-2.5 rounded-full bg-black/60 hover:bg-black text-white border border-white/20 cursor-pointer"
                title="Next image"
              >
                <ChevronRight className="w-5 h-5" />
              </button>
            )}
          </div>

          {/* Thumbnail Strip */}
          {hasRealProductImages && galleryImages.length >= 1 && (
            <div
              className="flex items-center justify-center gap-2 overflow-x-auto pb-1 max-w-4xl mx-auto"
              onClick={(e) => e.stopPropagation()}
            >
              {galleryImages.map((img, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => setActiveImageIndex(idx)}
                  className={`w-14 h-14 rounded-lg overflow-hidden border-2 shrink-0 transition-all bg-white cursor-pointer ${
                    activeImageIndex === idx
                      ? 'border-rose-500 ring-2 ring-rose-400/50'
                      : 'border-white/20 opacity-60 hover:opacity-100'
                  }`}
                >
                  <img
                    src={normalizeStoreImageUrl(img) || PRODUCT_PLACEHOLDER_SVG}
                    alt=""
                    referrerPolicy="no-referrer"
                    onError={(e) => handleImgErrorWithFallbacks(e)}
                    className="w-full h-full object-cover"
                  />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

    </div>
  );
};
