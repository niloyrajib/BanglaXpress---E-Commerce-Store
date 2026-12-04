import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Code2,
  Copy,
  ExternalLink,
  Eye,
  Globe,
  Image as ImageIcon,
  Package,
  RotateCcw,
  Save,
  Search,
  Share2,
  Sparkles,
  Tag
} from 'lucide-react';
import { Product } from '../../../types';
import { generateProductUrl, getCategorySlug, getProductSlug, getStoreBaseUrl } from '../../../utils/productUrl';
import { buildDefaultProductSeo } from '../../../utils/seoHelper';
import { stripHtmlToText } from '../../../utils/richText';

interface ProductMetaTagGeneratorPanelProps {
  products: Product[];
  storeName: string;
  onUpdateProduct?: (updatedProduct: Product) => void;
  showToast?: (message: string) => void;
}

export const ProductMetaTagGeneratorPanel: React.FC<ProductMetaTagGeneratorPanelProps> = ({
  products,
  storeName,
  onUpdateProduct,
  showToast = (_msg: string) => {}
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'custom' | 'default'>('all');
  const [selectedProductId, setSelectedProductId] = useState<string>(
    () => products[0]?.id || ''
  );

  // Selected product lookup
  const selectedProduct = useMemo(
    () => products.find((p) => p.id === selectedProductId) || products[0] || null,
    [products, selectedProductId]
  );

  // Form states for selected product
  const [seoTitle, setSeoTitle] = useState('');
  const [seoDescription, setSeoDescription] = useState('');
  const [seoKeywords, setSeoKeywords] = useState('');
  const [seoHandle, setSeoHandle] = useState('');
  const [ogTitle, setOgTitle] = useState('');
  const [ogDescription, setOgDescription] = useState('');
  const [ogImage, setOgImage] = useState('');
  const [rightTab, setRightTab] = useState<'preview' | 'code'>('preview');
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [savedBanner, setSavedBanner] = useState(false);

  // Sync form when selected product changes
  useEffect(() => {
    if (!selectedProduct) return;
    const defaults = buildDefaultProductSeo(selectedProduct, storeName);
    setSeoTitle(selectedProduct.seo?.title || '');
    setSeoDescription(selectedProduct.seo?.description || '');
    setSeoKeywords(selectedProduct.seo?.keywords || '');
    setSeoHandle(
      selectedProduct.seo?.handle ||
        selectedProduct.slug ||
        getProductSlug(selectedProduct.name)
    );
    setOgTitle(selectedProduct.seo?.ogTitle || '');
    setOgDescription(selectedProduct.seo?.ogDescription || '');
    setOgImage(selectedProduct.seo?.ogImage || defaults.ogImage);
    setSavedBanner(false);
  }, [selectedProduct?.id, storeName]);

  // Filtered product list
  const filteredProducts = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return products.filter((p) => {
      const hasCustom = Boolean(p.seo?.title?.trim() || p.seo?.description?.trim());
      if (filterMode === 'custom' && !hasCustom) return false;
      if (filterMode === 'default' && hasCustom) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        (p.banglaName && p.banglaName.toLowerCase().includes(q)) ||
        p.category.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q)
      );
    });
  }, [products, searchQuery, filterMode]);

  const customizedCount = useMemo(
    () =>
      products.filter((p) => Boolean(p.seo?.title?.trim() || p.seo?.description?.trim()))
        .length,
    [products]
  );

  if (!selectedProduct) {
    return (
      <div className="bg-white p-8 rounded-xl border border-gray-200 text-center text-sm text-gray-500">
        No products found. Add a product first to generate custom product meta tags.
      </div>
    );
  }

  const defaults = buildDefaultProductSeo(selectedProduct, storeName);
  const effectiveTitle = seoTitle.trim() || defaults.title;
  const effectiveDesc = seoDescription.trim() || defaults.description;
  const effectiveKeywords = seoKeywords.trim() || defaults.keywords;
  const effectiveOgTitle = ogTitle.trim() || effectiveTitle;
  const effectiveOgDesc = ogDescription.trim() || effectiveDesc;
  const effectiveOgImage = ogImage.trim() || defaults.ogImage;
  const effectiveSlug =
    seoHandle.trim() || selectedProduct.slug || getProductSlug(selectedProduct.name);
  const canonicalUrl = `${getStoreBaseUrl()}/${getCategorySlug(
    selectedProduct.category
  )}/${effectiveSlug}`;

  const titleLen = effectiveTitle.length;
  const descLen = effectiveDesc.length;

  // 1-Click Smart Auto-Generator for the selected product
  const handleAutoGenerate = () => {
    const cleanName = selectedProduct.name.trim();
    const priceText = `৳${selectedProduct.price.toLocaleString('en-US')}`;
    const brandText =
      selectedProduct.brand && selectedProduct.brand !== storeName
        ? `${selectedProduct.brand} `
        : '';

    let genTitle = `Buy ${brandText}${cleanName} Online | ${storeName}`;
    if (genTitle.length > 60) {
      genTitle = `${cleanName.slice(0, Math.max(25, 57 - storeName.length)).trim()} | ${storeName}`;
    }

    const plainBody = stripHtmlToText(
      selectedProduct.description ||
        selectedProduct.shortDescription ||
        selectedProduct.banglaDescription ||
        ''
    );
    const warrantyNote = selectedProduct.warranty || 'Official Warranty';
    let genDesc = `Shop ${cleanName} at ${priceText} on ${storeName}. ${
      plainBody ? plainBody.slice(0, 75).trim() + '. ' : ''
    }${warrantyNote} & fast Cash on Delivery across Bangladesh.`;
    if (genDesc.length > 160) {
      genDesc = `${genDesc.slice(0, 157).trim()}...`;
    }

    const genKeywords = Array.from(
      new Set(
        [
          cleanName,
          selectedProduct.category,
          selectedProduct.brand,
          `${cleanName} price in Bangladesh`,
          `buy ${cleanName} online bd`,
          ...(selectedProduct.tags || [])
        ]
          .map((item) => item?.trim())
          .filter(Boolean)
      )
    )
      .slice(0, 10)
      .join(', ');

    setSeoTitle(genTitle);
    setSeoDescription(genDesc);
    setSeoKeywords(genKeywords);
    setOgTitle(genTitle);
    setOgDescription(genDesc);
    setOgImage(selectedProduct.images?.[0] || defaults.ogImage);
    setSavedBanner(false);
    showToast(`Generated optimized SEO meta tags for "${selectedProduct.name}"!`);
  };

  // Save custom meta tags to individual product
  const handleSaveProductSEO = () => {
    if (!onUpdateProduct) return;
    const updated: Product = {
      ...selectedProduct,
      slug: effectiveSlug,
      url: canonicalUrl,
      seo: {
        ...(selectedProduct.seo || {}),
        title: seoTitle.trim() || effectiveTitle,
        description: seoDescription.trim() || effectiveDesc,
        keywords: seoKeywords.trim() || effectiveKeywords,
        ogTitle: ogTitle.trim() || effectiveOgTitle,
        ogDescription: ogDescription.trim() || effectiveOgDesc,
        ogImage: effectiveOgImage,
        handle: effectiveSlug,
        url: canonicalUrl
      }
    };
    onUpdateProduct(updated);
    setSavedBanner(true);
    showToast(`Saved custom meta tags for "${selectedProduct.name}"!`);
    setTimeout(() => setSavedBanner(false), 3000);
  };

  // Reset custom overrides back to automatic defaults
  const handleClearCustomSEO = () => {
    if (!onUpdateProduct) return;
    setSeoTitle('');
    setSeoDescription('');
    setSeoKeywords('');
    setOgTitle('');
    setOgDescription('');
    setOgImage(selectedProduct.images?.[0] || defaults.ogImage);

    const updated: Product = {
      ...selectedProduct,
      seo: {
        handle: effectiveSlug,
        url: generateProductUrl(selectedProduct.category, effectiveSlug || selectedProduct.name)
      }
    };
    onUpdateProduct(updated);
    setSavedBanner(false);
    showToast(`Cleared custom SEO overrides for "${selectedProduct.name}".`);
  };

  // Live generated HTML + Schema.org Product JSON-LD snippet
  const generatedHtmlSnippet = `<!-- Product SEO Meta Tags (${selectedProduct.name}) -->
<title>${effectiveTitle}</title>
<meta name="title" content="${effectiveTitle}">
<meta name="description" content="${effectiveDesc}">
<meta name="keywords" content="${effectiveKeywords}">
<link rel="canonical" href="${canonicalUrl}">

<!-- Open Graph / Facebook / WhatsApp -->
<meta property="og:type" content="product">
<meta property="og:url" content="${canonicalUrl}">
<meta property="og:title" content="${effectiveOgTitle}">
<meta property="og:description" content="${effectiveOgDesc}">
<meta property="og:image" content="${effectiveOgImage}">
<meta property="og:site_name" content="${storeName}">
<meta property="product:price:amount" content="${selectedProduct.price}">
<meta property="product:price:currency" content="BDT">

<!-- Twitter Card -->
<meta name="twitter:card" content="summary_large_image">
<meta name="twitter:title" content="${effectiveOgTitle}">
<meta name="twitter:description" content="${effectiveOgDesc}">
<meta name="twitter:image" content="${effectiveOgImage}">

<!-- Schema.org Product JSON-LD -->
<script type="application/ld+json">
${JSON.stringify(
  {
    '@context': 'https://schema.org',
    '@type': 'Product',
    name: selectedProduct.name,
    description: effectiveDesc,
    image: selectedProduct.images?.length ? selectedProduct.images : [effectiveOgImage],
    sku: selectedProduct.sku,
    brand: {
      '@type': 'Brand',
      name: selectedProduct.brand || storeName
    },
    offers: {
      '@type': 'Offer',
      url: canonicalUrl,
      priceCurrency: 'BDT',
      price: String(selectedProduct.price),
      availability:
        selectedProduct.inStock && selectedProduct.stockCount > 0
          ? 'https://schema.org/InStock'
          : 'https://schema.org/OutOfStock'
    }
  },
  null,
  2
)}
</script>`;

  const handleCopyCode = () => {
    navigator.clipboard.writeText(generatedHtmlSnippet);
    setCopiedCode(true);
    showToast('Product HTML Meta Tags copied to clipboard!');
    setTimeout(() => setCopiedCode(false), 2000);
  };

  const handleCopyUrl = () => {
    navigator.clipboard.writeText(canonicalUrl);
    setCopiedUrl(true);
    setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <div className="space-y-5">
      {/* Summary Strip */}
      <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-9 h-9 rounded-lg bg-emerald-50 border border-emerald-200 flex items-center justify-center text-emerald-700">
            <Tag className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-gray-900">
              Individual Product Meta-Tag Generator
            </h2>
            <p className="text-[11px] text-gray-500">
              Define custom SEO titles, descriptions, keywords & OpenGraph tags per product. Injected automatically when a product page is viewed.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 text-xs">
          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200 font-semibold">
            {customizedCount} / {products.length} customized
          </span>
        </div>
      </div>

      {/* Main 3-Pane / 12-Col Layout: Product Picker (4) + Meta Editor (4) + Live Preview (4) */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
        {/* LEFT COLUMN: PRODUCT PICKER */}
        <div className="xl:col-span-4 bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
          <div className="p-3.5 border-b border-gray-200 space-y-2.5 bg-gray-50/70">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products by name, category, SKU..."
                className="w-full pl-8 pr-3 py-1.5 text-xs bg-white border border-gray-300 rounded-lg outline-none focus:border-rose-500"
              />
            </div>

            <div className="grid grid-cols-3 gap-1 bg-gray-200/70 p-0.5 rounded-lg text-[11px] font-semibold">
              <button
                type="button"
                onClick={() => setFilterMode('all')}
                className={`py-1 rounded-md transition-colors cursor-pointer ${
                  filterMode === 'all' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-600'
                }`}
              >
                All ({products.length})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('custom')}
                className={`py-1 rounded-md transition-colors cursor-pointer ${
                  filterMode === 'custom' ? 'bg-white text-emerald-700 shadow-2xs' : 'text-gray-600'
                }`}
              >
                Custom ({customizedCount})
              </button>
              <button
                type="button"
                onClick={() => setFilterMode('default')}
                className={`py-1 rounded-md transition-colors cursor-pointer ${
                  filterMode === 'default' ? 'bg-white text-gray-900 shadow-2xs' : 'text-gray-600'
                }`}
              >
                Auto ({products.length - customizedCount})
              </button>
            </div>
          </div>

          <div className="divide-y divide-gray-100 max-h-[640px] overflow-y-auto">
            {filteredProducts.length === 0 ? (
              <div className="p-6 text-center text-xs text-gray-400">
                No matching products found.
              </div>
            ) : (
              filteredProducts.map((prod) => {
                const isSelected = prod.id === selectedProduct.id;
                const hasCustom = Boolean(
                  prod.seo?.title?.trim() || prod.seo?.description?.trim()
                );
                return (
                  <button
                    key={prod.id}
                    type="button"
                    onClick={() => setSelectedProductId(prod.id)}
                    className={`w-full p-3 text-left flex items-center gap-3 transition-colors cursor-pointer ${
                      isSelected
                        ? 'bg-rose-50/80 border-l-4 border-l-rose-600'
                        : 'hover:bg-gray-50 border-l-4 border-l-transparent'
                    }`}
                  >
                    <div className="w-11 h-11 rounded-lg border border-gray-200 overflow-hidden bg-gray-100 shrink-0">
                      {prod.images?.[0] ? (
                        <img
                          src={prod.images[0]}
                          alt={prod.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-gray-400">
                          <Package className="w-4 h-4" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-bold text-gray-900 truncate">
                        {prod.name}
                      </p>
                      <div className="flex items-center justify-between gap-2 mt-1">
                        <span className="text-[11px] text-gray-500 truncate">
                          {prod.category} • ৳{prod.price.toLocaleString('en-US')}
                        </span>
                        <span
                          className={`text-[9.5px] font-bold px-1.5 py-0.5 rounded shrink-0 ${
                            hasCustom
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-200'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {hasCustom ? 'Custom SEO' : 'Auto'}
                        </span>
                      </div>
                    </div>
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* MIDDLE COLUMN: CUSTOM SEO EDITOR */}
        <div className="xl:col-span-4 bg-white rounded-xl border border-gray-200 shadow-xs p-4 space-y-4">
          <div className="flex items-start justify-between gap-2 pb-3 border-b border-gray-100">
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-rose-600 block">
                Editing Product SEO
              </span>
              <h3 className="text-sm font-bold text-gray-900 truncate">
                {selectedProduct.name}
              </h3>
            </div>
            <button
              type="button"
              onClick={handleAutoGenerate}
              className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold flex items-center gap-1 shrink-0 transition-colors cursor-pointer"
              title="Auto-generate SEO title, description & keywords from product info"
            >
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Auto-Generate</span>
            </button>
          </div>

          {savedBanner && (
            <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-semibold flex items-center gap-1.5">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>Meta tags saved! Live on this Product Detail Page.</span>
            </div>
          )}

          {/* Custom SEO Title */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-gray-800">
                Custom SEO Title
              </label>
              <span
                className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                  titleLen > 60
                    ? 'bg-amber-100 text-amber-800'
                    : titleLen < 25
                    ? 'bg-gray-100 text-gray-600'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {titleLen} / 60 chars
              </span>
            </div>
            <input
              type="text"
              value={seoTitle}
              onChange={(e) => {
                setSeoTitle(e.target.value);
                setSavedBanner(false);
              }}
              placeholder={defaults.title}
              className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-rose-600"
            />
            <p className="text-[10.5px] text-gray-400 mt-1">
              Leave blank to use automatic title. Ideal length: 30–60 chars.
            </p>
          </div>

          {/* Custom Meta Description */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-gray-800">
                Custom Meta Description
              </label>
              <span
                className={`text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded ${
                  descLen > 160
                    ? 'bg-amber-100 text-amber-800'
                    : descLen < 90
                    ? 'bg-gray-100 text-gray-600'
                    : 'bg-emerald-100 text-emerald-800'
                }`}
              >
                {descLen} / 160 chars
              </span>
            </div>
            <textarea
              rows={3}
              value={seoDescription}
              onChange={(e) => {
                setSeoDescription(e.target.value);
                setSavedBanner(false);
              }}
              placeholder={defaults.description}
              className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-rose-600 resize-y"
            />
            <p className="text-[10.5px] text-gray-400 mt-1">
              Optimal search snippet length: 120–160 characters.
            </p>
          </div>

          {/* Keywords */}
          <div>
            <label className="text-xs font-bold text-gray-800 block mb-1">
              Meta Keywords (comma-separated)
            </label>
            <input
              type="text"
              value={seoKeywords}
              onChange={(e) => {
                setSeoKeywords(e.target.value);
                setSavedBanner(false);
              }}
              placeholder={defaults.keywords}
              className="w-full px-3 py-2 text-xs border border-gray-300 rounded-lg outline-none focus:border-rose-600"
            />
          </div>

          {/* URL Handle / Slug */}
          <div>
            <div className="flex items-center justify-between mb-1">
              <label className="text-xs font-bold text-gray-800">
                URL Handle (Slug)
              </label>
              <button
                type="button"
                onClick={handleCopyUrl}
                className="text-[10.5px] text-emerald-700 hover:underline font-semibold flex items-center gap-1"
              >
                {copiedUrl ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
                <span>{copiedUrl ? 'Copied URL' : 'Copy URL'}</span>
              </button>
            </div>
            <input
              type="text"
              value={seoHandle}
              onChange={(e) => {
                setSeoHandle(e.target.value.toLowerCase().replace(/\s+/g, '-'));
                setSavedBanner(false);
              }}
              className="w-full px-3 py-1.5 text-xs font-mono border border-gray-300 rounded-lg outline-none focus:border-rose-600"
            />
            <p className="text-[10px] text-gray-500 font-mono truncate mt-1">
              {canonicalUrl}
            </p>
          </div>

          {/* OpenGraph Overrides */}
          <div className="pt-2 border-t border-gray-100 space-y-3">
            <span className="text-[11px] font-bold text-gray-700 flex items-center gap-1.5">
              <Share2 className="w-3.5 h-3.5 text-[#1877F2]" />
              <span>Social Share Card Overrides (Optional)</span>
            </span>

            <div>
              <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                OG Title (defaults to SEO Title)
              </label>
              <input
                type="text"
                value={ogTitle}
                onChange={(e) => {
                  setOgTitle(e.target.value);
                  setSavedBanner(false);
                }}
                placeholder={effectiveTitle}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-rose-600"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                OG Description (defaults to Meta Description)
              </label>
              <textarea
                rows={2}
                value={ogDescription}
                onChange={(e) => {
                  setOgDescription(e.target.value);
                  setSavedBanner(false);
                }}
                placeholder={effectiveDesc}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-rose-600 resize-y"
              />
            </div>

            <div>
              <label className="text-[11px] font-semibold text-gray-600 block mb-1">
                OG Social Image URL
              </label>
              <input
                type="text"
                value={ogImage}
                onChange={(e) => {
                  setOgImage(e.target.value);
                  setSavedBanner(false);
                }}
                placeholder={defaults.ogImage}
                className="w-full px-2.5 py-1.5 text-xs border border-gray-300 rounded-lg outline-none focus:border-rose-600"
              />
              {selectedProduct.images?.length > 1 && (
                <div className="flex items-center gap-1.5 mt-2 overflow-x-auto pb-1">
                  <span className="text-[10px] text-gray-400 shrink-0">Pick image:</span>
                  {selectedProduct.images.slice(0, 5).map((imgUrl, idx) => (
                    <button
                      key={idx}
                      type="button"
                      onClick={() => {
                        setOgImage(imgUrl);
                        setSavedBanner(false);
                      }}
                      className={`w-8 h-8 rounded border overflow-hidden shrink-0 cursor-pointer ${
                        ogImage === imgUrl ? 'ring-2 ring-rose-500 border-rose-500' : 'border-gray-200'
                      }`}
                    >
                      <img src={imgUrl} alt="" className="w-full h-full object-cover" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Action Buttons */}
          <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleClearCustomSEO}
              className="px-3 py-2 rounded-lg border border-gray-300 hover:bg-gray-100 text-xs font-semibold text-gray-700 flex items-center gap-1.5 cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>

            <button
              type="button"
              onClick={handleSaveProductSEO}
              className="flex-1 py-2 px-4 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center justify-center gap-1.5 shadow-xs cursor-pointer"
            >
              <Save className="w-3.5 h-3.5" />
              <span>Save Product Meta Tags</span>
            </button>
          </div>
        </div>

        {/* RIGHT COLUMN: LIVE GOOGLE SERP + SOCIAL CARD + HTML CODE */}
        <div className="xl:col-span-4 space-y-4">
          {/* Switcher */}
          <div className="bg-white p-1.5 rounded-xl border border-gray-200 shadow-xs grid grid-cols-2 gap-1 text-xs font-semibold">
            <button
              type="button"
              onClick={() => setRightTab('preview')}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                rightTab === 'preview' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Eye className="w-3.5 h-3.5" />
              <span>Live Previews</span>
            </button>
            <button
              type="button"
              onClick={() => setRightTab('code')}
              className={`py-1.5 rounded-lg flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                rightTab === 'code' ? 'bg-gray-900 text-white' : 'text-gray-600 hover:bg-gray-100'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Generated HTML</span>
            </button>
          </div>

          {rightTab === 'preview' ? (
            <>
              {/* Google Product SERP Preview */}
              <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-2">
                <div className="flex items-center justify-between text-[11px] text-gray-400 pb-2 border-b border-gray-100">
                  <span className="font-bold flex items-center gap-1.5 text-gray-700">
                    <Globe className="w-3.5 h-3.5 text-blue-600" />
                    <span>Google Product SERP Preview</span>
                  </span>
                  <span>Rich Snippet</span>
                </div>

                <div className="space-y-1">
                  <div className="text-[11px] text-emerald-800 font-mono truncate">
                    {canonicalUrl}
                  </div>
                  <h4 className="text-sm font-medium text-[#1a0dab] hover:underline leading-snug line-clamp-2">
                    {effectiveTitle}
                  </h4>
                  <p className="text-xs text-[#4d5156] leading-relaxed line-clamp-3">
                    {effectiveDesc}
                  </p>
                  <div className="pt-1 flex flex-wrap items-center gap-2 text-[11px] text-gray-600">
                    {selectedProduct.reviewCount > 0 && selectedProduct.rating > 0 ? (
                      <>
                        <span className="text-amber-500 font-bold">
                          ★ {selectedProduct.rating.toFixed(2).replace(/\.00$/, '')}
                        </span>
                        <span>({selectedProduct.reviewCount} reviews)</span>
                        <span>•</span>
                      </>
                    ) : (
                      <>
                        <span className="text-gray-400">No reviews yet</span>
                        <span>•</span>
                      </>
                    )}
                    <span className="font-bold text-gray-900">
                      ৳{selectedProduct.price.toLocaleString('en-US')} BDT
                    </span>
                    <span>•</span>
                    <span className="text-emerald-700 font-semibold">
                      {selectedProduct.inStock ? 'In stock' : 'Out of stock'}
                    </span>
                  </div>
                </div>
              </div>

              {/* Facebook / WhatsApp Product Share Card */}
              <div className="bg-white rounded-xl border border-gray-200 shadow-xs overflow-hidden">
                <div className="p-3 bg-gray-50 border-b border-gray-200 flex items-center justify-between text-[11px]">
                  <span className="font-bold text-gray-700 flex items-center gap-1.5">
                    <Share2 className="w-3.5 h-3.5 text-[#1877F2]" />
                    <span>Social Share Card (Facebook / WhatsApp)</span>
                  </span>
                </div>

                <div className="aspect-16/9 bg-gray-100 border-b border-gray-100 overflow-hidden">
                  {effectiveOgImage ? (
                    <img
                      src={effectiveOgImage}
                      alt={effectiveOgTitle}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-gray-400">
                      <ImageIcon className="w-7 h-7" />
                    </div>
                  )}
                </div>

                <div className="p-3 bg-gray-50 space-y-1">
                  <span className="text-[10px] uppercase font-bold text-gray-500 tracking-wider block">
                    banglaxpress.store • ৳{selectedProduct.price.toLocaleString('en-US')}
                  </span>
                  <h5 className="text-xs font-bold text-gray-900 line-clamp-2">
                    {effectiveOgTitle}
                  </h5>
                  <p className="text-[11px] text-gray-600 line-clamp-2">
                    {effectiveOgDesc}
                  </p>
                </div>
              </div>

              {/* Product SEO Audit Checklist */}
              <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-2 text-xs">
                <span className="font-bold text-gray-900 block pb-1.5 border-b border-gray-100">
                  Product SEO Checklist
                </span>
                <div className="flex items-center gap-2">
                  {titleLen >= 25 && titleLen <= 65 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  <span className="text-gray-700">
                    SEO Title: {titleLen} chars (Recommended: 30–60)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {descLen >= 100 && descLen <= 165 ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  <span className="text-gray-700">
                    Meta Description: {descLen} chars (Recommended: 120–160)
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  {effectiveKeywords ? (
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  ) : (
                    <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                  )}
                  <span className="text-gray-700">Keywords & Product JSON-LD active</span>
                </div>
              </div>
            </>
          ) : (
            <div className="bg-white p-4 rounded-xl border border-gray-200 shadow-xs space-y-3">
              <div className="flex items-center justify-between">
                <div>
                  <h4 className="text-xs font-bold text-gray-900">
                    Generated Head Markup & JSON-LD
                  </h4>
                  <p className="text-[10.5px] text-gray-500">
                    Automatically injected on ProductDetailPage
                  </p>
                </div>
                <button
                  type="button"
                  onClick={handleCopyCode}
                  className="px-2.5 py-1.5 bg-gray-900 hover:bg-black text-white rounded-lg text-[11px] font-semibold flex items-center gap-1.5 cursor-pointer"
                >
                  {copiedCode ? (
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedCode ? 'Copied!' : 'Copy'}</span>
                </button>
              </div>

              <pre className="bg-slate-950 text-slate-100 p-3 rounded-xl text-[10.5px] font-mono overflow-x-auto max-h-[500px] leading-relaxed">
                {generatedHtmlSnippet}
              </pre>
              <div className="flex items-center gap-1.5 text-[11px] text-gray-500">
                <ExternalLink className="w-3 h-3" />
                <span className="truncate">{canonicalUrl}</span>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
