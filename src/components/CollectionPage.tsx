import React, { useState, useMemo, useEffect } from 'react';
import {
  ArrowLeft,
  ChevronRight,
  Search,
  SlidersHorizontal,
  ArrowUpDown,
  Share2,
  Check,
  PackageOpen,
  LayoutGrid,
  Sparkles,
  Tag,
  X
} from 'lucide-react';
import { Category, Product } from '../types';
import { ProductCard } from './ProductCard';
import { matchesCategory } from '../utils/categoryMatcher';
import { generateCategoryUrl, getCategoryPath, getCategorySlug } from '../utils/productUrl';
import { getCategoryDisplayName, TRANSLATIONS } from '../utils/translations';
import {
  getPrimaryProductImage,
  handleImgErrorWithFallbacks,
  normalizeStoreImageUrl
} from '../utils/imageFallback';

interface CollectionPageProps {
  categoryName: string;
  categoryObj?: Category | null;
  allCategories: Category[];
  products: Product[];
  lang?: 'en' | 'bn';
  wishlist: Product[];
  compareProducts: Product[];
  onBackToHome: () => void;
  onSelectCategory: (cat: string) => void;
  onSelectProduct: (product: Product) => void;
  onAddToCart: (product: Product) => void;
  onFastBuyNow: (product: Product) => void;
  onToggleWishlist: (product: Product) => void;
  onToggleCompare: (product: Product) => void;
}

const FALLBACK_COLLECTION_IMG = '/favicon.svg';

export const CollectionPage: React.FC<CollectionPageProps> = ({
  categoryName,
  categoryObj,
  allCategories,
  products,
  lang = 'bn',
  wishlist,
  compareProducts,
  onBackToHome,
  onSelectCategory,
  onSelectProduct,
  onAddToCart,
  onFastBuyNow,
  onToggleWishlist,
  onToggleCompare
}) => {
  const t = TRANSLATIONS[lang];

  const [localSearch, setLocalSearch] = useState('');
  const [activeSubcategory, setActiveSubcategory] = useState<string>('all');
  const [activeTab, setActiveTab] = useState<'all' | 'featured' | 'bestsellers' | 'trending'>('all');
  const [priceRange, setPriceRange] = useState<'all' | 'under-1000' | '1000-3000' | 'over-3000'>('all');
  const [inStockOnly, setInStockOnly] = useState(false);
  const [sortBy, setSortBy] = useState<'popular' | 'price-low' | 'price-high' | 'discount' | 'rating'>('popular');
  const [copiedUrl, setCopiedUrl] = useState(false);

  // Reset sub-filters whenever user switches to another collection
  useEffect(() => {
    setLocalSearch('');
    setActiveSubcategory('all');
    setActiveTab('all');
    setPriceRange('all');
    setInStockOnly(false);
  }, [categoryName]);

  // All products belonging to this category/collection
  const isAllProductsView = categoryName.toLowerCase().trim() === 'all';
  const isFlashDealsView = categoryName.toLowerCase().trim() === 'flash deals';
  const collectionProducts = useMemo(() => {
    if (isAllProductsView) return products;
    if (isFlashDealsView) {
      const deals = products.filter((p) => (p.discountPercent || 0) > 0 || p.isFeatured);
      return deals.length > 0 ? deals : products;
    }
    return products.filter((p) => matchesCategory(p, categoryName, categoryObj));
  }, [products, categoryName, categoryObj, isAllProductsView, isFlashDealsView]);

  // Subcategories derived from matched products + category metadata
  const availableSubcategories = useMemo(() => {
    const subs = new Set<string>();
    collectionProducts.forEach((p) => {
      if (p.subcategory && p.subcategory.trim()) {
        subs.add(p.subcategory.trim());
      }
    });
    (categoryObj?.subcategories || []).forEach((s) => {
      if (s && s.trim() && collectionProducts.some((p) => (p.subcategory || '').toLowerCase() === s.toLowerCase())) {
        subs.add(s.trim());
      }
    });
    return Array.from(subs);
  }, [collectionProducts, categoryObj]);

  // Apply secondary filters & sort within this collection page
  const displayedProducts = useMemo(() => {
    return collectionProducts
      .filter((p) => {
        if (localSearch.trim()) {
          const q = localSearch.toLowerCase();
          const match =
            p.name.toLowerCase().includes(q) ||
            (p.banglaName && p.banglaName.toLowerCase().includes(q)) ||
            (p.brand && p.brand.toLowerCase().includes(q)) ||
            (p.subcategory && p.subcategory.toLowerCase().includes(q)) ||
            (p.tags && p.tags.some((tag) => tag.toLowerCase().includes(q)));
          if (!match) return false;
        }

        if (activeSubcategory !== 'all') {
          if ((p.subcategory || '').toLowerCase() !== activeSubcategory.toLowerCase()) {
            return false;
          }
        }

        if (activeTab === 'featured' && !p.isFeatured) return false;
        if (activeTab === 'bestsellers' && p.soldCount < 100 && !p.isFeatured) return false;
        if (activeTab === 'trending' && !p.isTrending) return false;

        if (inStockOnly && (!p.inStock || p.stockCount <= 0)) return false;

        if (priceRange === 'under-1000' && p.price >= 1000) return false;
        if (priceRange === '1000-3000' && (p.price < 1000 || p.price > 3000)) return false;
        if (priceRange === 'over-3000' && p.price <= 3000) return false;

        return true;
      })
      .sort((a, b) => {
        if (sortBy === 'price-low') return a.price - b.price;
        if (sortBy === 'price-high') return b.price - a.price;
        if (sortBy === 'discount') return b.discountPercent - a.discountPercent;
        if (sortBy === 'rating') return b.rating - a.rating;
        return b.soldCount - a.soldCount;
      });
  }, [collectionProducts, localSearch, activeSubcategory, activeTab, inStockOnly, priceRange, sortBy]);

  const resolvedTitle = isAllProductsView
    ? lang === 'en'
      ? 'All Products'
      : 'সকল পণ্য'
    : categoryObj
    ? getCategoryDisplayName(categoryObj, lang)
    : categoryName;

  const secondaryTitle =
    categoryObj && lang === 'bn' && categoryObj.name !== resolvedTitle
      ? categoryObj.name
      : categoryObj && lang === 'en' && categoryObj.banglaName && categoryObj.banglaName !== resolvedTitle
      ? categoryObj.banglaName
      : '';

  const firstProductThumb = collectionProducts[0]
    ? getPrimaryProductImage(collectionProducts[0], FALLBACK_COLLECTION_IMG)
    : FALLBACK_COLLECTION_IMG;
  const heroThumbnail =
    normalizeStoreImageUrl(categoryObj?.image) ||
    firstProductThumb ||
    FALLBACK_COLLECTION_IMG;

  const hasActiveFilters =
    localSearch.trim() !== '' ||
    activeSubcategory !== 'all' ||
    activeTab !== 'all' ||
    priceRange !== 'all' ||
    inStockOnly;

  const resetFilters = () => {
    setLocalSearch('');
    setActiveSubcategory('all');
    setActiveTab('all');
    setPriceRange('all');
    setInStockOnly(false);
  };

  const handleCopyCollectionLink = async () => {
    const url = isAllProductsView
      ? `${generateCategoryUrl('all').replace(/\/+$/, '')}/all-products`
      : generateCategoryUrl(categoryName);
    try {
      await navigator.clipboard.writeText(url);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2500);
    } catch {
      // Clipboard fallback ignored cleanly
    }
  };

  return (
    <main className="flex-1 bg-gray-50/70 pb-12">
      {/* Top Breadcrumb & Back Bar */}
      <div className="bg-white border-b border-gray-200/80">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2 sm:gap-3 min-w-0">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onBackToHome();
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold transition-colors shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'Back to Home' : 'হোমে ফিরে যান'}</span>
            </a>

            <nav aria-label="Breadcrumb" className="flex items-center gap-1.5 text-xs text-gray-500 min-w-0 truncate">
              <a
                href="/"
                onClick={(e) => {
                  e.preventDefault();
                  onBackToHome();
                }}
                className="hover:text-rose-600 transition-colors shrink-0"
              >
                {t.home}
              </a>
              <ChevronRight className="w-3.5 h-3.5 text-gray-400 shrink-0" />
              <span className="text-gray-400 hidden sm:inline shrink-0">
                {lang === 'en' ? 'Collections' : 'কালেকশন'}
              </span>
              <ChevronRight className="w-3.5 h-3.5 text-gray-400 hidden sm:inline shrink-0" />
              <span className="font-bold text-gray-900 truncate">{resolvedTitle}</span>
            </nav>
          </div>

          <button
            type="button"
            onClick={handleCopyCollectionLink}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white hover:bg-gray-50 text-xs font-semibold text-gray-700 transition-colors cursor-pointer shrink-0"
          >
            {copiedUrl ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-600" />
                <span className="text-emerald-700">{lang === 'en' ? 'Link Copied' : 'লিংক কপি হয়েছে'}</span>
              </>
            ) : (
              <>
                <Share2 className="w-3.5 h-3.5 text-gray-500" />
                <span>{lang === 'en' ? 'Share' : 'শেয়ার'}</span>
              </>
            )}
          </button>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-6 space-y-5">
        {/* Collection Header Card */}
        <section className="bg-white rounded-2xl border border-gray-200 p-5 sm:p-6 shadow-xs">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl border border-gray-200 bg-gray-50 p-2 shrink-0 overflow-hidden flex items-center justify-center">
                <img
                  src={heroThumbnail}
                  alt={resolvedTitle}
                  referrerPolicy="no-referrer"
                  onError={(e) =>
                    handleImgErrorWithFallbacks(
                      e,
                      firstProductThumb ? [firstProductThumb] : [],
                      FALLBACK_COLLECTION_IMG
                    )
                  }
                  className="w-full h-full object-contain"
                />
              </div>

              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="text-xl sm:text-2xl font-black text-gray-900 tracking-tight">
                    {resolvedTitle}
                  </h1>
                  <span className="text-xs font-mono font-bold px-2.5 py-0.5 rounded-md bg-rose-50 text-rose-700 border border-rose-200">
                    {collectionProducts.length} {lang === 'en' ? 'Products' : 'টি পণ্য'}
                  </span>
                </div>
                {secondaryTitle && (
                  <p className="text-xs sm:text-sm font-medium text-gray-500 mt-0.5">
                    {secondaryTitle}
                  </p>
                )}
                <p className="text-xs text-gray-500 mt-1">
                  {categoryObj?.description
                    ? categoryObj.description
                    : lang === 'en'
                    ? `Browse genuine ${resolvedTitle} products with Cash on Delivery & fast delivery across Bangladesh.`
                    : `${resolvedTitle} কালেকশনের সেরা ও অরিজিনাল পণ্যসমূহ সারা দেশে ক্যাশ অন ডেলিভারিতে অর্ডার করুন।`}
                </p>
              </div>
            </div>

            {/* Subcategory Filter Chips if available */}
            {availableSubcategories.length > 0 && (
              <div className="flex flex-wrap items-center gap-1.5 sm:max-w-md sm:justify-end">
                <button
                  type="button"
                  onClick={() => setActiveSubcategory('all')}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeSubcategory === 'all'
                      ? 'bg-gray-900 text-white'
                      : 'bg-gray-100 text-gray-700 hover:bg-gray-200'
                  }`}
                >
                  {lang === 'en' ? 'All Subcategories' : 'সবগুলো'}
                </button>
                {availableSubcategories.map((sub) => (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => setActiveSubcategory(sub)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer flex items-center gap-1 ${
                      activeSubcategory === sub
                        ? 'bg-rose-600 text-white'
                        : 'bg-gray-100 text-gray-700 hover:bg-rose-50 hover:text-rose-600'
                    }`}
                  >
                    <Tag className="w-3 h-3" />
                    <span>{sub}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </section>

        {/* Quick Collection Switcher Strip */}
        <section aria-label="Switch collection">
          <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-1">
            <a
              href="/"
              onClick={(e) => {
                e.preventDefault();
                onBackToHome();
              }}
              className="shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-gray-200 bg-white text-xs font-semibold text-gray-700 hover:border-rose-300 hover:text-rose-600 transition-colors"
            >
              <LayoutGrid className="w-3.5 h-3.5" />
              <span>{lang === 'en' ? 'All Collections' : 'সকল কালেকশন'}</span>
            </a>

            {allCategories.map((cat) => {
              const isCurrent =
                getCategorySlug(cat.name) === getCategorySlug(categoryName) ||
                cat.name.toLowerCase() === categoryName.toLowerCase();

              return (
                <a
                  key={cat.id}
                  href={getCategoryPath(cat.name)}
                  onClick={(e) => {
                    e.preventDefault();
                    onSelectCategory(cat.name);
                  }}
                  className={`shrink-0 whitespace-nowrap inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border text-xs transition-colors ${
                    isCurrent
                      ? 'bg-rose-600 border-rose-600 text-white font-bold shadow-xs'
                      : 'bg-white border-gray-200 text-gray-700 font-medium hover:border-rose-300 hover:text-rose-600'
                  }`}
                >
                  <Sparkles className={`w-3 h-3 ${isCurrent ? 'text-white' : 'text-gray-400'}`} />
                  <span>{getCategoryDisplayName(cat, lang)}</span>
                </a>
              );
            })}
          </div>
        </section>

        {/* Toolbar: Local Search, Filter Tabs, Price Filter & Sort */}
        <section className="bg-white rounded-2xl border border-gray-200 p-4 shadow-xs space-y-3">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            {/* Search inside collection */}
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={localSearch}
                onChange={(e) => setLocalSearch(e.target.value)}
                placeholder={
                  lang === 'en'
                    ? `Search in ${resolvedTitle}...`
                    : `${resolvedTitle} এর মধ্যে খুঁজুন...`
                }
                className="w-full pl-9 pr-8 py-2 rounded-xl border border-gray-200 bg-gray-50 text-xs sm:text-sm text-gray-900 placeholder:text-gray-400 outline-none focus:bg-white focus:border-rose-500 transition-colors"
              />
              {localSearch && (
                <button
                  type="button"
                  onClick={() => setLocalSearch('')}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 cursor-pointer"
                  aria-label="Clear search"
                >
                  <X className="w-4 h-4" />
                </button>
              )}
            </div>

            {/* Sort & Stock Toggle */}
            <div className="flex flex-wrap items-center gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-gray-700 cursor-pointer select-none px-2.5 py-1.5 rounded-lg bg-gray-50 border border-gray-200">
                <input
                  type="checkbox"
                  checked={inStockOnly}
                  onChange={(e) => setInStockOnly(e.target.checked)}
                  className="w-3.5 h-3.5 accent-rose-600 rounded"
                />
                <span>{lang === 'en' ? 'In Stock Only' : 'শুধু স্টকে আছে'}</span>
              </label>

              <div className="flex items-center gap-2">
                <span className="text-xs font-semibold text-gray-500 flex items-center gap-1">
                  <ArrowUpDown className="w-3.5 h-3.5 text-gray-400" />
                  <span className="hidden sm:inline">{t.sortBy}</span>
                </span>
                <select
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as any)}
                  className="bg-gray-50 border border-gray-200 text-xs font-bold text-gray-800 py-2 px-3 rounded-xl outline-none focus:border-rose-500 cursor-pointer"
                >
                  <option value="popular">{t.sortPopular}</option>
                  <option value="discount">{t.sortDiscount}</option>
                  <option value="price-low">{t.sortPriceLow}</option>
                  <option value="price-high">{t.sortPriceHigh}</option>
                  <option value="rating">{lang === 'en' ? 'Top Rated' : 'সেরা রেটিং'}</option>
                </select>
              </div>
            </div>
          </div>

          {/* Filter Tabs & Price Brackets */}
          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-gray-100">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'all', label: t.tabAll },
                { id: 'featured', label: t.tabFeatured },
                { id: 'bestsellers', label: t.tabBestsellers },
                { id: 'trending', label: t.tabTrending }
              ].map((tab) => (
                <button
                  key={tab.id}
                  type="button"
                  onClick={() => setActiveTab(tab.id as any)}
                  className={`px-3 py-1 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === tab.id
                      ? 'bg-rose-600 text-white shadow-2xs'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-semibold text-gray-500 flex items-center gap-1 mr-1">
                <SlidersHorizontal className="w-3 h-3" />
                <span>{lang === 'en' ? 'Price:' : 'দাম:'}</span>
              </span>
              {[
                { id: 'all', label: lang === 'en' ? 'All' : 'সকল' },
                { id: 'under-1000', label: '< ৳1,000' },
                { id: '1000-3000', label: '৳1,000 - ৳3,000' },
                { id: 'over-3000', label: '> ৳3,000' }
              ].map((bracket) => (
                <button
                  key={bracket.id}
                  type="button"
                  onClick={() => setPriceRange(bracket.id as any)}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-semibold transition-colors cursor-pointer ${
                    priceRange === bracket.id
                      ? 'bg-slate-900 text-white'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {bracket.label}
                </button>
              ))}
            </div>
          </div>
        </section>

        {/* Product Results Grid */}
        {displayedProducts.length === 0 ? (
          <section className="bg-white rounded-2xl border border-gray-200 p-10 sm:p-14 text-center shadow-xs">
            <div className="w-14 h-14 rounded-2xl bg-gray-100 text-gray-400 flex items-center justify-center mx-auto mb-3">
              <PackageOpen className="w-7 h-7" />
            </div>
            <h2 className="text-base sm:text-lg font-black text-gray-900">
              {lang === 'en'
                ? 'No products found in this collection'
                : 'এই কালেকশনে কোনো পণ্য খুঁজে পাওয়া যায়নি'}
            </h2>
            <p className="text-xs sm:text-sm text-gray-500 mt-1 max-w-md mx-auto">
              {hasActiveFilters
                ? lang === 'en'
                  ? 'Try clearing your filters or search query to see more products.'
                  : 'আরও পণ্য দেখতে অনুগ্রহ করে ফিল্টার বা সার্চ রিসেট করুন।'
                : lang === 'en'
                ? 'Explore our full catalog or choose another category above.'
                : 'অন্য কোনো ক্যাটাগরি নির্বাচন করুন অথবা সকল পণ্য ব্রাউজ করুন।'}
            </p>
            <div className="mt-5 flex items-center justify-center gap-3 flex-wrap">
              {hasActiveFilters && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="px-4 py-2 rounded-xl bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-bold cursor-pointer transition-colors"
                >
                  {lang === 'en' ? 'Reset Filters' : 'ফিল্টার রিসেট করুন'}
                </button>
              )}
              <button
                type="button"
                onClick={onBackToHome}
                className="px-5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-xs cursor-pointer transition-colors"
              >
                {lang === 'en' ? 'Browse All Products' : 'সকল পণ্য দেখুন'}
              </button>
            </div>
          </section>
        ) : (
          <section>
            <div className="grid grid-cols-2 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5">
              {displayedProducts.map((product) => (
                <ProductCard
                  key={product.id}
                  product={product}
                  lang={lang}
                  onSelectProduct={onSelectProduct}
                  onAddToCart={onAddToCart}
                  onFastBuyNow={onFastBuyNow}
                  isWishlisted={wishlist.some((w) => w.id === product.id)}
                  onToggleWishlist={onToggleWishlist}
                  isCompared={compareProducts.some((c) => c.id === product.id)}
                  onToggleCompare={onToggleCompare}
                  onSelectCategory={onSelectCategory}
                />
              ))}
            </div>
          </section>
        )}
      </div>
    </main>
  );
};
