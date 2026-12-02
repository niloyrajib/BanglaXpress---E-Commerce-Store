import React, { useMemo, useState } from 'react';
import {
  Link2,
  Hash,
  Search,
  Layers,
  Scale,
  AlertTriangle,
  CheckCircle2,
  ExternalLink,
  X,
  Plus,
  Trash2,
  ArrowUpDown,
  Package,
  Clock,
  ShieldAlert,
  FileCheck2
} from 'lucide-react';
import { DropshipPlatform } from '../../../types';
import {
  BangladeshPricingBreakdown,
  DropshipBootstrapPayload,
  PricingPreset,
  RolePermissions,
  SupplierProductRecord
} from '../../../types/dropship';
import { dropshipApi } from '../../../utils/dropshipClient';
import { parseAndValidateCjInput } from '../../../utils/cjInputParser';
import { detectPlatformFromUrl } from '../../../utils/dropshipImporter';
import { OFFICIAL_CATEGORIES } from '../../../utils/categoryTaxonomy';

interface DropshipImportAndCompareProps {
  bootstrap: DropshipBootstrapPayload;
  permissions: RolePermissions;
  onBootstrapUpdate: (next: DropshipBootstrapPayload) => void;
  onOpenImportedProduct: (importedId: string) => void;
  showToast: (msg: string) => void;
  initialSubView?: 'import' | 'compare';
}

type ImportMode = 'url' | 'id' | 'search' | 'bulk' | 'manual' | 'compare';
type CompareSortKey = 'supplier_price' | 'landed_cost' | 'profit' | 'delivery' | 'rating';

export const DropshipImportAndCompare: React.FC<DropshipImportAndCompareProps> = ({
  bootstrap,
  permissions,
  onBootstrapUpdate,
  onOpenImportedProduct,
  showToast,
  initialSubView = 'import'
}) => {
  const [mode, setMode] = useState<ImportMode>(initialSubView === 'compare' ? 'compare' : 'url');

  // Single URL / ID import state
  const [urlInput, setUrlInput] = useState('');
  const [idPlatform, setIdPlatform] = useState<DropshipPlatform>('cjdropshipping');
  const [idInput, setIdInput] = useState('');
  const [isFetchingPreview, setIsFetchingPreview] = useState(false);
  const [fetchError, setFetchError] = useState<string | null>(null);

  // Preview Modal state
  const [previewProduct, setPreviewProduct] = useState<SupplierProductRecord | null>(null);
  const [previewPricing, setPreviewPricing] = useState<BangladeshPricingBreakdown | null>(null);
  const [previewCategory, setPreviewCategory] = useState<string>(OFFICIAL_CATEGORIES[0]?.name || 'Home & Kitchen');
  const [previewBrand, setPreviewBrand] = useState('BanglaXpress Import');
  const [previewPreset, setPreviewPreset] = useState<PricingPreset>('percentage_markup');
  const [isCommitting, setIsCommitting] = useState(false);

  // Supplier Search state
  const [searchPlatform, setSearchPlatform] = useState<DropshipPlatform>('cjdropshipping');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearching, setIsSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [searchResults, setSearchResults] = useState<
    Array<{ supplierProduct: SupplierProductRecord; pricingPreview: BangladeshPricingBreakdown }>
  >([]);

  // Bulk Import state
  const [bulkText, setBulkText] = useState('');
  const [bulkCategory, setBulkCategory] = useState<string>(OFFICIAL_CATEGORIES[0]?.name || 'Home & Kitchen');
  const [isBulkRunning, setIsBulkRunning] = useState(false);
  const [bulkReport, setBulkReport] = useState<
    Array<{
      input: string;
      supplierId: string;
      status: 'imported' | 'error';
      importedProductId?: string;
      title?: string;
      error?: string;
    }>
  >([]);

  // Manual Verified Sourcing Entry (for partner-approval-required marketplaces without active gateway)
  const [manualForm, setManualForm] = useState({
    supplierId: '1688' as DropshipPlatform,
    supplierProductId: '',
    supplierProductUrl: '',
    title: '',
    description: '',
    imageUrl: '',
    sku: '',
    originalPrice: '',
    currency: 'CNY' as 'CNY' | 'USD' | 'BDT',
    availableStock: '',
    moq: '1',
    processingTime: '2-4 business days',
    estimatedDelivery: '10-16 days to Bangladesh',
    weightGrams: '350',
    specsText: 'Material: Verified from supplier sheet\nOrigin: China'
  });

  // Comparison Basket
  const [compareBasket, setCompareBasket] = useState<
    Array<{ supplierProduct: SupplierProductRecord; pricingPreview: BangladeshPricingBreakdown }>
  >([]);
  const [compareSort, setCompareSort] = useState<CompareSortKey>('profit');

  const detectedPlatform = useMemo(() => {
    if (!urlInput.trim()) return null;
    return detectPlatformFromUrl(urlInput.trim());
  }, [urlInput]);

  const handleFetchByUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed) {
      setFetchError('Please enter a valid supplier product URL.');
      return;
    }

    const platform = detectPlatformFromUrl(trimmed);
    if (!platform) {
      setFetchError(
        'Unsupported product URL. Paste a valid cjdropshipping.com, aliexpress.com, alibaba.com, 1688.com, taobao.com, or tmall.com product link.'
      );
      return;
    }

    if (platform === 'cjdropshipping') {
      const parsed = parseAndValidateCjInput(trimmed);
      if (!parsed.valid) {
        setFetchError(parsed.error || 'Invalid CJ Dropshipping URL.');
        return;
      }
    }

    setIsFetchingPreview(true);
    setFetchError(null);
    try {
      const normalizedUrl = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const res = await dropshipApi.previewImport({ url: normalizedUrl, supplierId: platform });
      setPreviewProduct(res.supplierProduct);
      setPreviewPricing(res.pricingPreview);
    } catch (err: any) {
      setFetchError(err?.message || 'Unable to retrieve product data from supplier API.');
    } finally {
      setIsFetchingPreview(false);
    }
  };

  const handleFetchById = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = idInput.trim();
    if (!trimmed) {
      setFetchError('Please enter a valid supplier Product ID or SKU.');
      return;
    }

    if (idPlatform === 'cjdropshipping') {
      const parsed = parseAndValidateCjInput(trimmed);
      if (!parsed.valid) {
        setFetchError(parsed.error || 'Invalid CJ Dropshipping Product ID or SKU.');
        return;
      }
    }

    setIsFetchingPreview(true);
    setFetchError(null);
    try {
      const res = await dropshipApi.previewImport({
        supplierId: idPlatform,
        supplierProductId: trimmed
      });
      setPreviewProduct(res.supplierProduct);
      setPreviewPricing(res.pricingPreview);
    } catch (err: any) {
      setFetchError(err?.message || 'Unable to retrieve product by ID from supplier API.');
    } finally {
      setIsFetchingPreview(false);
    }
  };

  const handleSearchCatalog = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!searchQuery.trim()) return;
    setIsSearching(true);
    setSearchError(null);
    try {
      const res = await dropshipApi.searchSupplierCatalog({
        supplierId: searchPlatform,
        query: searchQuery.trim(),
        page: 1,
        pageSize: 16
      });
      setSearchResults(res.results || []);
      if ((res.results || []).length === 0) {
        showToast('No products returned for this query on the connected supplier API.');
      }
    } catch (err: any) {
      setSearchError(err?.message || 'Catalog search failed.');
    } finally {
      setIsSearching(false);
    }
  };

  const handleBulkRun = async (e: React.FormEvent) => {
    e.preventDefault();
    const lines = bulkText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
    if (lines.length === 0) {
      showToast('Paste one or more product URLs or supplierId|productId lines first.');
      return;
    }

    const items = lines.map((line) => {
      if (line.includes('://')) return { url: line };
      const [prefix, pid] = line.split('|').map((s) => s.trim());
      if (pid && ['cjdropshipping', 'aliexpress', 'alibaba', '1688', 'taobao', 'tmall'].includes(prefix)) {
        return { supplierId: prefix as DropshipPlatform, supplierProductId: pid };
      }
      return { supplierId: 'cjdropshipping' as DropshipPlatform, supplierProductId: line };
    });

    setIsBulkRunning(true);
    setBulkReport([]);
    try {
      const res = await dropshipApi.bulkImport({
        items,
        defaultCategory: bulkCategory
      });
      setBulkReport(res.report || []);
      onBootstrapUpdate(res.bootstrap);
      const okCount = (res.report || []).filter((r) => r.status === 'imported').length;
      showToast(`Bulk import finished: ${okCount} imported as Draft, ${(res.report || []).length - okCount} failed.`);
    } catch (err: any) {
      showToast(err?.message || 'Bulk import failed.');
    } finally {
      setIsBulkRunning(false);
    }
  };

  const handleManualPreview = async (e: React.FormEvent) => {
    e.preventDefault();
    const priceNum = Number(manualForm.originalPrice);
    if (!manualForm.title.trim() || !Number.isFinite(priceNum) || priceNum <= 0) {
      showToast('Provide a valid product title and positive supplier unit price.');
      return;
    }
    const supplierMeta = bootstrap.suppliers.find((s) => s.id === manualForm.supplierId);
    const specs: Record<string, string> = {};
    manualForm.specsText.split(/\r?\n/).forEach((line) => {
      const idx = line.indexOf(':');
      if (idx > 0) {
        specs[line.slice(0, idx).trim()] = line.slice(idx + 1).trim();
      }
    });

    const parsedStock =
      manualForm.availableStock.trim() !== '' && Number.isFinite(Number(manualForm.availableStock))
        ? Number(manualForm.availableStock)
        : null;

    const record: SupplierProductRecord = {
      id: `sp_manual_${Date.now()}`,
      supplierId: manualForm.supplierId,
      supplierName: supplierMeta?.name || manualForm.supplierId,
      supplierProductId: manualForm.supplierProductId.trim() || `MAN-${Date.now().toString().slice(-6)}`,
      supplierProductUrl:
        manualForm.supplierProductUrl.trim() || `https://${supplierMeta?.domain || '1688.com'}`,
      title: manualForm.title.trim(),
      originalTitle: manualForm.title.trim(),
      description: manualForm.description.trim() || manualForm.title.trim(),
      images: manualForm.imageUrl.trim() ? [manualForm.imageUrl.trim()] : [],
      sku: manualForm.sku.trim() || `BX-${manualForm.supplierId.toUpperCase()}-${Date.now().toString().slice(-5)}`,
      originalPrice: priceNum,
      currency: manualForm.currency,
      availableStock: parsedStock,
      stockConfirmed: parsedStock !== null,
      moq: Number(manualForm.moq) || 1,
      weightGrams: Number(manualForm.weightGrams) || null,
      dimensionsCm: null,
      processingTime: manualForm.processingTime.trim() || null,
      estimatedDelivery: manualForm.estimatedDelivery.trim() || null,
      shippingCostEstimated: null,
      shippingCostCurrency: manualForm.currency,
      supplierRating: null,
      specifications: specs,
      variants: [],
      dataSource: 'manual_entry',
      retrievedAt: new Date().toISOString(),
      isAvailable: true
    };

    try {
      const res = await dropshipApi.commitImport({
        supplierProduct: record,
        category: OFFICIAL_CATEGORIES[0]?.name || 'Home & Kitchen',
        brand: supplierMeta?.name || 'Supplier Verified',
        approvalStatus: 'draft',
        pricingPreset: 'percentage_markup'
      });
      onBootstrapUpdate(res.bootstrap);
      showToast('Verified supplier entry saved as Draft.');
      onOpenImportedProduct(res.importedProduct.id);
    } catch (err: any) {
      showToast(err?.message || 'Failed to save verified manual entry.');
    }
  };

  const handleCommitPreview = async (
    targetStatus: 'draft' | 'pending_approval',
    openInEditorAfter: boolean
  ) => {
    if (!previewProduct) return;
    setIsCommitting(true);
    try {
      const res = await dropshipApi.commitImport({
        supplierProduct: previewProduct,
        category: previewCategory,
        brand: previewBrand.trim() || previewProduct.supplierName,
        approvalStatus: targetStatus,
        pricingPreset: previewPreset
      });
      onBootstrapUpdate(res.bootstrap);
      const id = res.importedProduct.id;
      setPreviewProduct(null);
      setPreviewPricing(null);
      showToast(
        targetStatus === 'draft'
          ? 'Product saved to Imported Products as Draft (hidden from store).'
          : 'Product queued as Pending Approval.'
      );
      if (openInEditorAfter) {
        onOpenImportedProduct(id);
      }
    } catch (err: any) {
      showToast(err?.message || 'Failed to commit imported product.');
    } finally {
      setIsCommitting(false);
    }
  };

  const toggleCompareItem = (item: {
    supplierProduct: SupplierProductRecord;
    pricingPreview: BangladeshPricingBreakdown;
  }) => {
    setCompareBasket((prev) => {
      const exists = prev.some(
        (x) =>
          x.supplierProduct.supplierId === item.supplierProduct.supplierId &&
          x.supplierProduct.supplierProductId === item.supplierProduct.supplierProductId
      );
      if (exists) {
        return prev.filter(
          (x) =>
            !(
              x.supplierProduct.supplierId === item.supplierProduct.supplierId &&
              x.supplierProduct.supplierProductId === item.supplierProduct.supplierProductId
            )
        );
      }
      return [...prev, item];
    });
  };

  // Combine compareBasket + importedProducts converted into comparable shape if user hasn't added search items yet
  const compareItems = useMemo(() => {
    const importedComparable = bootstrap.importedProducts.map((ip) => ({
      supplierProduct: {
        id: ip.supplierProductRecordId,
        supplierId: ip.supplierId,
        supplierName:
          bootstrap.suppliers.find((s) => s.id === ip.supplierId)?.name || ip.supplierId,
        supplierProductId: ip.supplierProductId,
        supplierProductUrl: ip.supplierProductUrl,
        title: ip.title,
        description: ip.description,
        images: ip.images,
        sku: ip.sku,
        originalPrice: ip.pricing.supplierPrice,
        currency: ip.pricing.supplierCurrency,
        availableStock: ip.availableStock,
        stockConfirmed: ip.availableStock !== null,
        moq: 1,
        weightGrams: null,
        dimensionsCm: null,
        processingTime: null,
        estimatedDelivery: ip.specifications['Estimated Delivery'] || null,
        shippingCostEstimated: ip.pricing.internationalShippingBDT,
        shippingCostCurrency: 'BDT' as const,
        supplierRating: ip.specifications['Supplier Rating'] || null,
        specifications: ip.specifications,
        variants: ip.variants,
        dataSource: 'official_api' as const,
        retrievedAt: ip.updatedAt,
        isAvailable: ip.syncStatus !== 'unavailable'
      },
      pricingPreview: ip.pricing
    }));

    const combined = [...compareBasket];
    importedComparable.forEach((ic) => {
      const dup = combined.some(
        (x) =>
          x.supplierProduct.supplierId === ic.supplierProduct.supplierId &&
          x.supplierProduct.supplierProductId === ic.supplierProduct.supplierProductId
      );
      if (!dup) combined.push(ic);
    });

    return combined.sort((a, b) => {
      if (compareSort === 'supplier_price') {
        return a.pricingPreview.convertedCostBDT - b.pricingPreview.convertedCostBDT;
      }
      if (compareSort === 'landed_cost') {
        return a.pricingPreview.estimatedLandedCostBDT - b.pricingPreview.estimatedLandedCostBDT;
      }
      if (compareSort === 'profit') {
        return b.pricingPreview.expectedProfitBDT - a.pricingPreview.expectedProfitBDT;
      }
      if (compareSort === 'delivery') {
        const da = parseInt((a.supplierProduct.estimatedDelivery || '999').match(/\d+/)?.[0] || '999', 10);
        const db = parseInt((b.supplierProduct.estimatedDelivery || '999').match(/\d+/)?.[0] || '999', 10);
        return da - db;
      }
      const ra = parseFloat(a.supplierProduct.supplierRating || '0') || 0;
      const rb = parseFloat(b.supplierProduct.supplierRating || '0') || 0;
      return rb - ra;
    });
  }, [compareBasket, bootstrap.importedProducts, bootstrap.suppliers, compareSort]);

  return (
    <div className="space-y-5">
      {/* Mode Switcher */}
      <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Universal Dropshipping Product Importer
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Import verified supplier products into Draft status. No item goes live on BanglaXpress without explicit approval.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5 bg-neutral-100 p-1 rounded-lg">
          {[
            { id: 'url' as const, label: 'Product URL', icon: Link2 },
            { id: 'id' as const, label: 'Product ID', icon: Hash },
            { id: 'search' as const, label: 'Supplier Search', icon: Search },
            { id: 'bulk' as const, label: 'Bulk Import', icon: Layers },
            { id: 'manual' as const, label: 'Manual Verified Entry', icon: FileCheck2 },
            { id: 'compare' as const, label: `Compare (${compareItems.length})`, icon: Scale }
          ].map((t) => {
            const Icon = t.icon;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => {
                  setMode(t.id);
                  setFetchError(null);
                  setSearchError(null);
                }}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-colors cursor-pointer ${
                  mode === t.id
                    ? 'bg-[#006B3C] text-white'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Icon className="w-3.5 h-3.5" />
                {t.label}
              </button>
            );
          })}
        </div>
      </div>

      {!permissions.canImportAndEditProducts && (
        <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-800 font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          Your current role cannot import or modify products. Switch to Super Admin or Product Manager in Integration Settings.
        </div>
      )}

      {/* MODE: PRODUCT URL */}
      {mode === 'url' && (
        <form
          onSubmit={handleFetchByUrl}
          className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4"
        >
          <div>
            <label className="block text-xs font-bold text-slate-800 mb-1.5">
              Paste Supplier Product URL (1688, AliExpress, Alibaba, CJ Dropshipping, Taobao, Tmall)
            </label>
            <div className="flex flex-col sm:flex-row gap-2.5">
              <input
                type="url"
                required
                value={urlInput}
                onChange={(e) => setUrlInput(e.target.value)}
                placeholder="https://cjdropshipping.com/product/... or https://www.aliexpress.com/item/100500....html"
                className="flex-1 px-3.5 py-2.5 rounded-lg border border-neutral-300 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-[#006B3C]/20 focus:border-[#006B3C]"
              />
              <button
                type="submit"
                disabled={isFetchingPreview || !permissions.canImportAndEditProducts}
                className="px-5 py-2.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shrink-0"
              >
                {isFetchingPreview ? 'Fetching Live Data...' : 'Fetch Product Preview'}
              </button>
            </div>
            {detectedPlatform && (
              <p className="text-[11px] text-[#006B3C] font-semibold mt-2">
                Detected Marketplace:{' '}
                <span className="uppercase font-mono">{detectedPlatform}</span>
                {(() => {
                  const conn = bootstrap.connections.find((c) => c.supplierId === detectedPlatform);
                  return conn && conn.connectionStatus !== 'connected'
                    ? ` — Status: ${conn.connectionStatus}. Configure credentials in Connect Suppliers first, or use Manual Verified Entry.`
                    : ' — Ready for authorized API retrieval.';
                })()}
              </p>
            )}
          </div>

          {fetchError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 text-[#E31B23] mt-0.5" />
              <div>
                <p className="font-bold">Live API Retrieval Blocked / Unconfigured</p>
                <p className="mt-0.5">{fetchError}</p>
              </div>
            </div>
          )}
        </form>
      )}

      {/* MODE: PRODUCT ID */}
      {mode === 'id' && (
        <form
          onSubmit={handleFetchById}
          className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Supplier</label>
              <select
                value={idPlatform}
                onChange={(e) => setIdPlatform(e.target.value as DropshipPlatform)}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 text-xs bg-white focus:outline-none focus:border-[#006B3C]"
              >
                {bootstrap.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.defaultCurrency})
                  </option>
                ))}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Supplier Product ID / SKU
              </label>
              <div className="flex gap-2">
                <input
                  type="text"
                  required
                  value={idInput}
                  onChange={(e) => setIdInput(e.target.value)}
                  placeholder="e.g. 13970281918464 or CJSJ1000231AZ"
                  className="flex-1 px-3 py-2.5 rounded-lg border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#006B3C]"
                />
                <button
                  type="submit"
                  disabled={isFetchingPreview || !permissions.canImportAndEditProducts}
                  className="px-5 py-2.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {isFetchingPreview ? 'Retrieving...' : 'Lookup Product'}
                </button>
              </div>
            </div>
          </div>
          {fetchError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 text-[#E31B23] mt-0.5" />
              <p>{fetchError}</p>
            </div>
          )}
        </form>
      )}

      {/* MODE: SUPPLIER SEARCH */}
      {mode === 'search' && (
        <div className="space-y-4">
          <form
            onSubmit={handleSearchCatalog}
            className="bg-white rounded-xl border border-neutral-200 p-5 grid grid-cols-1 sm:grid-cols-4 gap-3 items-end"
          >
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Marketplace API
              </label>
              <select
                value={searchPlatform}
                onChange={(e) => setSearchPlatform(e.target.value as DropshipPlatform)}
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 text-xs bg-white focus:outline-none focus:border-[#006B3C]"
              >
                {bootstrap.suppliers.map((s) => {
                  const conn = bootstrap.connections.find((c) => c.supplierId === s.id);
                  return (
                    <option key={s.id} value={s.id}>
                      {s.name} ({conn?.connectionStatus === 'connected' ? 'Connected' : 'Not Connected'})
                    </option>
                  );
                })}
              </select>
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-bold text-slate-800 mb-1">
                Product Keyword, Category or Model
              </label>
              <input
                type="text"
                required
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="e.g. TWS earbuds, laptop stand, smart watch"
                className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 text-xs focus:outline-none focus:border-[#006B3C]"
              />
            </div>
            <button
              type="submit"
              disabled={isSearching}
              className="px-4 py-2.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              {isSearching ? 'Searching API...' : 'Search Supplier Catalog'}
            </button>
          </form>

          {searchError && (
            <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-800 flex items-start gap-2.5">
              <ShieldAlert className="w-4 h-4 shrink-0 text-[#E31B23] mt-0.5" />
              <p>{searchError}</p>
            </div>
          )}

          {searchResults.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
              {searchResults.map(({ supplierProduct, pricingPreview }) => {
                const isCompared = compareBasket.some(
                  (c) =>
                    c.supplierProduct.supplierId === supplierProduct.supplierId &&
                    c.supplierProduct.supplierProductId === supplierProduct.supplierProductId
                );
                return (
                  <div
                    key={`${supplierProduct.supplierId}_${supplierProduct.supplierProductId}`}
                    className="bg-white rounded-xl border border-neutral-200 overflow-hidden flex flex-col"
                  >
                    <div className="aspect-[4/3] bg-neutral-100 relative overflow-hidden">
                      {supplierProduct.images[0] ? (
                        <img
                          src={supplierProduct.images[0]}
                          alt={supplierProduct.title}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-slate-400">
                          <Package className="w-8 h-8" />
                        </div>
                      )}
                      <span className="absolute top-2 left-2 px-2 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-bold uppercase">
                        {supplierProduct.supplierName}
                      </span>
                    </div>
                    <div className="p-3.5 flex-1 flex flex-col justify-between gap-3">
                      <div>
                        <p className="text-xs font-bold text-slate-900 line-clamp-2">
                          {supplierProduct.title}
                        </p>
                        <div className="mt-2 grid grid-cols-2 gap-1.5 text-[11px] font-mono tabular-nums">
                          <div className="bg-neutral-50 rounded p-1.5 border border-neutral-100">
                            <span className="text-slate-500 block text-[10px]">Supplier</span>
                            <span className="font-bold text-slate-900">
                              {supplierProduct.currency} {supplierProduct.originalPrice}
                            </span>
                          </div>
                          <div className="bg-emerald-50 rounded p-1.5 border border-emerald-100">
                            <span className="text-emerald-700 block text-[10px]">BX Selling</span>
                            <span className="font-bold text-[#006B3C]">
                              ৳{pricingPreview.finalSellingPriceBDT.toLocaleString()}
                            </span>
                          </div>
                        </div>
                        <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                          <span>
                            Stock:{' '}
                            <strong className="font-mono">
                              {supplierProduct.availableStock !== null
                                ? supplierProduct.availableStock
                                : 'Unconfirmed'}
                            </strong>
                          </span>
                          <span>
                            Margin:{' '}
                            <strong className="font-mono text-slate-800">
                              {pricingPreview.profitMarginPercent}%
                            </strong>
                          </span>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 pt-2 border-t border-neutral-100">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewProduct(supplierProduct);
                            setPreviewPricing(pricingPreview);
                          }}
                          className="flex-1 py-1.5 px-2.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-[11px] font-bold cursor-pointer"
                        >
                          Preview & Import
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleCompareItem({ supplierProduct, pricingPreview })}
                          className={`py-1.5 px-2.5 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                            isCompared
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-white text-slate-700 border-neutral-300 hover:bg-neutral-50'
                          }`}
                        >
                          {isCompared ? 'Compared' : 'Compare'}
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* MODE: BULK IMPORT */}
      {mode === 'bulk' && (
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <form onSubmit={handleBulkRun} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="md:col-span-2">
                <label className="block text-xs font-bold text-slate-800 mb-1.5">
                  Paste Multiple Product URLs or <code className="font-mono">supplierId|productId</code> (1 per line)
                </label>
                <textarea
                  rows={6}
                  value={bulkText}
                  onChange={(e) => setBulkText(e.target.value)}
                  placeholder={
                    'https://cjdropshipping.com/product/example-p-13970281918464.html\ncjdropshipping|13970281918464\naliexpress|1005006821923412'
                  }
                  className="w-full px-3 py-2.5 rounded-lg border border-neutral-300 text-xs font-mono focus:outline-none focus:border-[#006B3C]"
                />
              </div>
              <div className="space-y-3">
                <div>
                  <label className="block text-xs font-bold text-slate-800 mb-1">
                    Default Category
                  </label>
                  <select
                    value={bulkCategory}
                    onChange={(e) => setBulkCategory(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs bg-white"
                  >
                    {OFFICIAL_CATEGORIES.map((c) => (
                      <option key={c.id} value={c.name}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 text-[11px] text-slate-600 space-y-1">
                  <p className="font-bold text-slate-800">Safe Import Policy</p>
                  <p>
                    Each valid product is saved to <strong>Draft</strong> first. Unconfigured marketplaces will report explicit errors without partial fake items.
                  </p>
                </div>
                <button
                  type="submit"
                  disabled={isBulkRunning || !permissions.canImportAndEditProducts}
                  className="w-full py-2.5 px-4 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {isBulkRunning ? 'Processing Batch...' : 'Start Bulk Import'}
                </button>
              </div>
            </div>
          </form>

          {bulkReport.length > 0 && (
            <div className="border-t border-neutral-200 pt-4">
              <h3 className="text-xs font-bold text-slate-900 mb-2">
                Batch Import Execution Report
              </h3>
              <div className="overflow-x-auto border border-neutral-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-neutral-50 border-b border-neutral-200 text-slate-600">
                    <tr>
                      <th className="px-3 py-2">Input</th>
                      <th className="px-3 py-2">Marketplace</th>
                      <th className="px-3 py-2">Result</th>
                      <th className="px-3 py-2">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-neutral-100">
                    {bulkReport.map((row, idx) => (
                      <tr key={idx}>
                        <td className="px-3 py-2 font-mono text-[11px] max-w-[260px] truncate">
                          {row.input}
                        </td>
                        <td className="px-3 py-2 uppercase font-semibold text-[11px]">
                          {row.supplierId}
                        </td>
                        <td className="px-3 py-2">
                          {row.status === 'imported' ? (
                            <span className="inline-flex items-center gap-1 text-[#006B3C] font-bold">
                              <CheckCircle2 className="w-3.5 h-3.5" /> Imported (Draft)
                            </span>
                          ) : (
                            <span className="inline-flex items-center gap-1 text-[#E31B23] font-bold">
                              <AlertTriangle className="w-3.5 h-3.5" /> Error
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-2 text-slate-600">
                          {row.status === 'imported' ? (
                            <button
                              type="button"
                              onClick={() => row.importedProductId && onOpenImportedProduct(row.importedProductId)}
                              className="text-[#006B3C] underline font-semibold cursor-pointer"
                            >
                              {row.title} — Open Editor
                            </button>
                          ) : (
                            row.error
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      )}

      {/* MODE: MANUAL VERIFIED ENTRY */}
      {mode === 'manual' && (
        <form
          onSubmit={handleManualPreview}
          className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4"
        >
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700">
            Use Manual Verified Entry when sourcing directly from marketplaces whose developer partner program is still pending approval (such as 1688, Taobao, or Tmall without an authorized gateway). Records are clearly tagged as <code className="font-mono font-bold">manual_entry</code>.
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Supplier Marketplace</label>
              <select
                value={manualForm.supplierId}
                onChange={(e) => {
                  const sid = e.target.value as DropshipPlatform;
                  const meta = bootstrap.suppliers.find((s) => s.id === sid);
                  setManualForm((prev) => ({
                    ...prev,
                    supplierId: sid,
                    currency: meta?.defaultCurrency || 'USD'
                  }));
                }}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs bg-white"
              >
                {bootstrap.suppliers.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Supplier Product ID *</label>
              <input
                type="text"
                required
                value={manualForm.supplierProductId}
                onChange={(e) => setManualForm({ ...manualForm, supplierProductId: e.target.value })}
                placeholder="e.g. 683920192831"
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Supplier Product URL</label>
              <input
                type="url"
                value={manualForm.supplierProductUrl}
                onChange={(e) => setManualForm({ ...manualForm, supplierProductUrl: e.target.value })}
                placeholder="https://detail.1688.com/offer/..."
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-800 mb-1">Verified Product Name *</label>
              <input
                type="text"
                required
                value={manualForm.title}
                onChange={(e) => setManualForm({ ...manualForm, title: e.target.value })}
                placeholder="Product name from supplier sheet"
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Unit Cost *</label>
              <input
                type="number"
                step="0.01"
                required
                value={manualForm.originalPrice}
                onChange={(e) => setManualForm({ ...manualForm, originalPrice: e.target.value })}
                placeholder="48.50"
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Currency</label>
              <select
                value={manualForm.currency}
                onChange={(e) =>
                  setManualForm({ ...manualForm, currency: e.target.value as 'CNY' | 'USD' | 'BDT' })
                }
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs bg-white font-mono"
              >
                <option value="CNY">CNY (¥)</option>
                <option value="USD">USD ($)</option>
                <option value="BDT">BDT (৳)</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-3">
            <div className="md:col-span-2">
              <label className="block text-xs font-bold text-slate-800 mb-1">Verified Image URL</label>
              <input
                type="url"
                value={manualForm.imageUrl}
                onChange={(e) => setManualForm({ ...manualForm, imageUrl: e.target.value })}
                placeholder="https://..."
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Confirmed Stock Qty</label>
              <input
                type="number"
                value={manualForm.availableStock}
                onChange={(e) => setManualForm({ ...manualForm, availableStock: e.target.value })}
                placeholder="Leave blank if unconfirmed"
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs font-mono"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">MOQ</label>
              <input
                type="number"
                min={1}
                value={manualForm.moq}
                onChange={(e) => setManualForm({ ...manualForm, moq: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs font-mono"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Supplier Description</label>
              <textarea
                rows={3}
                value={manualForm.description}
                onChange={(e) => setManualForm({ ...manualForm, description: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs"
              />
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-800 mb-1">Specifications (Key: Value per line)</label>
              <textarea
                rows={3}
                value={manualForm.specsText}
                onChange={(e) => setManualForm({ ...manualForm, specsText: e.target.value })}
                className="w-full px-3 py-2 rounded-lg border border-neutral-300 text-xs font-mono"
              />
            </div>
          </div>

          <div className="flex justify-end">
            <button
              type="submit"
              disabled={!permissions.canImportAndEditProducts}
              className="px-5 py-2.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
            >
              Save Verified Entry as Draft & Open Editor
            </button>
          </div>
        </form>
      )}

      {/* MODE: SUPPLIER COMPARISON ENGINE */}
      {mode === 'compare' && (
        <div className="bg-white rounded-xl border border-neutral-200 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-sm font-bold text-slate-900">
                Multi-Supplier Product Comparison Engine
              </h3>
              <p className="text-xs text-slate-500">
                Compare imported & searched listings side-by-side by Bangladesh landed cost, profit margin, MOQ, stock, and supplier delivery estimate.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <ArrowUpDown className="w-3.5 h-3.5 text-slate-500" />
              <select
                value={compareSort}
                onChange={(e) => setCompareSort(e.target.value as CompareSortKey)}
                className="px-3 py-1.5 rounded-lg border border-neutral-300 text-xs font-semibold bg-white"
              >
                <option value="profit">Highest Expected Profit (৳)</option>
                <option value="landed_cost">Lowest Landed Cost (৳)</option>
                <option value="supplier_price">Lowest Base Product Price</option>
                <option value="delivery">Fastest Delivery Estimate</option>
                <option value="rating">Highest Supplier Rating</option>
              </select>
            </div>
          </div>

          {compareItems.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-500 border border-dashed border-neutral-200 rounded-xl">
              Search supplier catalogs or import products first to compare suppliers side-by-side.
            </div>
          ) : (
            <div className="overflow-x-auto border border-neutral-200 rounded-xl">
              <table className="w-full text-left text-xs">
                <thead className="bg-neutral-50 border-b border-neutral-200 text-slate-600">
                  <tr>
                    <th className="px-3 py-2.5">Product / Marketplace</th>
                    <th className="px-3 py-2.5 text-right">Supplier Price</th>
                    <th className="px-3 py-2.5 text-right">MOQ</th>
                    <th className="px-3 py-2.5 text-right">Stock</th>
                    <th className="px-3 py-2.5">Delivery / Rating</th>
                    <th className="px-3 py-2.5 text-right">Est. Landed Cost</th>
                    <th className="px-3 py-2.5 text-right">BX Retail Price</th>
                    <th className="px-3 py-2.5 text-right">Est. Profit</th>
                    <th className="px-3 py-2.5 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 font-mono tabular-nums">
                  {compareItems.map(({ supplierProduct, pricingPreview }, idx) => (
                    <tr key={`${supplierProduct.supplierId}_${supplierProduct.supplierProductId}_${idx}`} className="hover:bg-neutral-50">
                      <td className="px-3 py-2.5 font-sans">
                        <div className="flex items-center gap-2.5 max-w-[260px]">
                          {supplierProduct.images[0] ? (
                            <img
                              src={supplierProduct.images[0]}
                              alt={supplierProduct.title}
                              className="w-9 h-9 rounded-lg object-cover border border-neutral-200 shrink-0"
                            />
                          ) : (
                            <div className="w-9 h-9 rounded-lg bg-neutral-100 border border-neutral-200 shrink-0" />
                          )}
                          <div className="min-w-0">
                            <p className="font-bold text-slate-900 truncate">{supplierProduct.title}</p>
                            <span className="text-[10px] font-semibold uppercase text-[#006B3C]">
                              {supplierProduct.supplierName}
                            </span>
                          </div>
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right">
                        {supplierProduct.currency} {supplierProduct.originalPrice}
                      </td>
                      <td className="px-3 py-2.5 text-right">{supplierProduct.moq ?? '—'}</td>
                      <td className="px-3 py-2.5 text-right">
                        {supplierProduct.availableStock !== null
                          ? supplierProduct.availableStock
                          : 'Unconfirmed'}
                      </td>
                      <td className="px-3 py-2.5 font-sans text-[11px] text-slate-600">
                        <div>{supplierProduct.estimatedDelivery || 'Not specified'}</div>
                        <div className="text-slate-400">
                          Rating: {supplierProduct.supplierRating || 'N/A'}
                        </div>
                      </td>
                      <td className="px-3 py-2.5 text-right font-semibold text-slate-800">
                        ৳{pricingPreview.estimatedLandedCostBDT.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-slate-900">
                        ৳{pricingPreview.finalSellingPriceBDT.toLocaleString()}
                      </td>
                      <td className="px-3 py-2.5 text-right font-bold text-[#006B3C]">
                        ৳{pricingPreview.expectedProfitBDT.toLocaleString()} ({pricingPreview.profitMarginPercent}%)
                      </td>
                      <td className="px-3 py-2.5 text-right font-sans">
                        <button
                          type="button"
                          onClick={() => {
                            setPreviewProduct(supplierProduct);
                            setPreviewPricing(pricingPreview);
                          }}
                          className="px-2.5 py-1 rounded bg-[#006B3C] text-white text-[11px] font-semibold cursor-pointer"
                        >
                          Select
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* PRODUCT PREVIEW & DRAFT COMMIT MODAL */}
      {previewProduct && previewPricing && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-4xl max-h-[90vh] flex flex-col shadow-xl">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Supplier Product Preview Before Importing
                </h3>
                <p className="text-[11px] text-slate-500 font-mono">
                  {previewProduct.supplierName} • ID: {previewProduct.supplierProductId} • Data Source: {previewProduct.dataSource}
                </p>
              </div>
              <button
                type="button"
                onClick={() => {
                  setPreviewProduct(null);
                  setPreviewPricing(null);
                }}
                className="p-1.5 rounded-lg hover:bg-neutral-100 text-slate-500 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 md:grid-cols-2 gap-5 text-xs">
              {/* Left: Media & Supplier Facts */}
              <div className="space-y-3">
                <div className="aspect-[4/3] rounded-xl bg-neutral-100 border border-neutral-200 overflow-hidden">
                  {previewProduct.images[0] ? (
                    <img
                      src={previewProduct.images[0]}
                      alt={previewProduct.title}
                      className="w-full h-full object-cover"
                    />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-slate-400">
                      No image returned by supplier API
                    </div>
                  )}
                </div>
                {previewProduct.images.length > 1 && (
                  <div className="flex gap-2 overflow-x-auto pb-1">
                    {previewProduct.images.slice(0, 6).map((img, i) => (
                      <img
                        key={i}
                        src={img}
                        alt=""
                        className="w-14 h-14 rounded-lg object-cover border border-neutral-200 shrink-0"
                      />
                    ))}
                  </div>
                )}

                <div className="bg-neutral-50 rounded-xl border border-neutral-200 p-3.5 space-y-1.5">
                  <p className="font-bold text-slate-900">{previewProduct.title}</p>
                  <div className="flex flex-wrap gap-2 text-[11px] text-slate-600 pt-1">
                    <span>
                      SKU: <strong className="font-mono">{previewProduct.sku}</strong>
                    </span>
                    <span>•</span>
                    <span>
                      Stock:{' '}
                      <strong className="font-mono">
                        {previewProduct.availableStock !== null
                          ? `${previewProduct.availableStock} confirmed`
                          : 'Unconfirmed (verify before publishing)'}
                      </strong>
                    </span>
                    {previewProduct.moq !== null && (
                      <>
                        <span>•</span>
                        <span>MOQ: {previewProduct.moq}</span>
                      </>
                    )}
                    {previewProduct.weightGrams !== null && (
                      <>
                        <span>•</span>
                        <span>Weight: {previewProduct.weightGrams}g</span>
                      </>
                    )}
                  </div>
                  {previewProduct.supplierProductUrl && (
                    <a
                      href={previewProduct.supplierProductUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-[11px] text-[#006B3C] font-semibold underline pt-1"
                    >
                      View Original Supplier Listing <ExternalLink className="w-3 h-3" />
                    </a>
                  )}
                </div>

                {previewProduct.variants.length > 0 && (
                  <div className="border border-neutral-200 rounded-xl p-3">
                    <p className="font-bold text-slate-800 mb-1.5">
                      Variants ({previewProduct.variants.length})
                    </p>
                    <div className="max-h-32 overflow-y-auto space-y-1">
                      {previewProduct.variants.map((v) => (
                        <div
                          key={v.id}
                          className="flex items-center justify-between text-[11px] bg-neutral-50 px-2 py-1 rounded"
                        >
                          <span className="truncate">{v.title}</span>
                          <span className="font-mono font-semibold shrink-0 ml-2">
                            {v.currency} {v.supplierPrice} • Stock:{' '}
                            {v.stockQty !== null ? v.stockQty : 'N/A'}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Right: Pricing Breakdown & Import Controls */}
              <div className="space-y-4">
                <div className="bg-emerald-50/60 rounded-xl border border-emerald-200 p-4 space-y-2 font-mono tabular-nums">
                  <div className="flex items-center justify-between font-sans">
                    <span className="font-bold text-slate-900">Bangladesh Landed Pricing Preview</span>
                    <span className="text-[10px] px-2 py-0.5 rounded bg-white border border-emerald-200 text-[#006B3C] font-bold">
                      {previewPricing.costBasisLabel === 'confirmed_api'
                        ? 'Confirmed API'
                        : 'Estimated via Rules'}
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span className="font-sans">Supplier Unit Price</span>
                    <span>
                      {previewPricing.supplierCurrency} {previewPricing.supplierPrice} (FX ৳
                      {previewPricing.exchangeRateUsed})
                    </span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span className="font-sans">Converted Product Cost</span>
                    <span>৳{previewPricing.convertedCostBDT.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-slate-600">
                    <span className="font-sans">Additional Logistics / Duty / Fee</span>
                    <span>৳{previewPricing.additionalCostsBDT.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between font-bold text-slate-900 border-t border-emerald-200 pt-1.5">
                    <span className="font-sans">Estimated Landed Cost</span>
                    <span>৳{previewPricing.estimatedLandedCostBDT.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between font-bold text-[#006B3C] text-sm">
                    <span className="font-sans">Suggested Selling Price</span>
                    <span>৳{previewPricing.finalSellingPriceBDT.toLocaleString()}</span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span className="font-sans">Expected Net Profit</span>
                    <span>
                      ৳{previewPricing.expectedProfitBDT.toLocaleString()} ({previewPricing.profitMarginPercent}%)
                    </span>
                  </div>
                </div>

                <div className="space-y-3">
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">
                      Assign BanglaXpress Category
                    </label>
                    <select
                      value={previewCategory}
                      onChange={(e) => setPreviewCategory(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                    >
                      {OFFICIAL_CATEGORIES.map((c) => (
                        <option key={c.id} value={c.name}>
                          {c.name} ({c.banglaName})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">Brand Label</label>
                    <input
                      type="text"
                      value={previewBrand}
                      onChange={(e) => setPreviewBrand(e.target.value)}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                    />
                  </div>
                  <div>
                    <label className="block font-bold text-slate-800 mb-1">Pricing Mode</label>
                    <select
                      value={previewPreset}
                      onChange={(e) => setPreviewPreset(e.target.value as PricingPreset)}
                      className="w-full px-3 py-2 rounded-lg border border-neutral-300 bg-white"
                    >
                      <option value="percentage_markup">Percentage Markup</option>
                      <option value="fixed_markup">Fixed Markup (৳)</option>
                      <option value="cost_plus_profit">Cost + Target Profit</option>
                      <option value="custom">Hybrid Formula</option>
                    </select>
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-amber-50 border border-amber-200 text-[11px] text-amber-800">
                  <strong>Storefront Safety Gate:</strong> Imported products always enter as <strong>Draft</strong> or <strong>Pending Approval</strong> and are never visible to BanglaXpress shoppers until published from the Editor.
                </div>
              </div>
            </div>

            <div className="px-5 py-3.5 border-t border-neutral-200 bg-neutral-50 rounded-b-2xl flex flex-wrap items-center justify-end gap-2">
              <button
                type="button"
                disabled={isCommitting}
                onClick={() => handleCommitPreview('draft', false)}
                className="px-4 py-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 text-xs font-semibold text-slate-700 cursor-pointer"
              >
                Save as Draft
              </button>
              <button
                type="button"
                disabled={isCommitting}
                onClick={() => handleCommitPreview('pending_approval', false)}
                className="px-4 py-2 rounded-lg border border-amber-300 bg-amber-50 hover:bg-amber-100 text-xs font-bold text-amber-900 cursor-pointer"
              >
                Save for Pending Approval
              </button>
              <button
                type="button"
                disabled={isCommitting}
                onClick={() => handleCommitPreview('draft', true)}
                className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold cursor-pointer"
              >
                Import Draft & Open Full Editor
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
