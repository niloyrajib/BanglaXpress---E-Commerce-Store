import React, { useState, useMemo, useEffect } from 'react';
import {
  Boxes,
  Search,
  Download,
  Plus,
  Minus,
  Check,
  AlertTriangle,
  Building2,
  RefreshCw,
  SlidersHorizontal,
  BellRing,
  ArrowUpDown,
  RotateCcw,
  X
} from 'lucide-react';
import { Product } from '../../../types';
import {
  BX_INVENTORY_THRESHOLD_EVENT,
  DEFAULT_LOW_STOCK_THRESHOLD,
  getEffectiveLowStockThreshold,
  getLowStockThreshold,
  getProductLowStockThresholds,
  isProductLowStock,
  isProductOutOfStock,
  setLowStockThreshold,
  setProductLowStockThreshold
} from '../../../utils/inventoryAlertManager';

interface ShopifyInventoryViewProps {
  products: Product[];
  onUpdateProductStock: (productId: string, newStock: number) => void;
  showToast?: (message: string) => void;
}

export const ShopifyInventoryView: React.FC<ShopifyInventoryViewProps> = ({
  products,
  onUpdateProductStock,
  showToast = (_msg: string) => {}
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedLocation, setSelectedLocation] = useState('All locations');
  const [stockFilter, setStockFilter] = useState<'all' | 'alerts' | 'low' | 'out_of_stock' | 'healthy'>('all');
  const [sortAlertsFirst, setSortAlertsFirst] = useState<boolean>(true);
  const [editingStockId, setEditingStockId] = useState<string | null>(null);
  const [tempStockValue, setTempStockValue] = useState<number>(0);

  // Configurable Global & Per-Product Low-Stock Thresholds
  const [globalThreshold, setGlobalThreshold] = useState<number>(() => getLowStockThreshold());
  const [thresholdInput, setThresholdInput] = useState<string>(() => String(getLowStockThreshold()));
  const [productThresholds, setProductThresholds] = useState<Record<string, number>>(() =>
    getProductLowStockThresholds()
  );
  const [editingThresholdId, setEditingThresholdId] = useState<string | null>(null);
  const [tempProductThreshold, setTempProductThreshold] = useState<string>('');

  // Keep synced if updated elsewhere or across tabs
  useEffect(() => {
    const syncThresholds = () => {
      const nextGlobal = getLowStockThreshold();
      setGlobalThreshold(nextGlobal);
      setThresholdInput(String(nextGlobal));
      setProductThresholds(getProductLowStockThresholds());
    };
    window.addEventListener(BX_INVENTORY_THRESHOLD_EVENT, syncThresholds);
    window.addEventListener('storage', syncThresholds);
    return () => {
      window.removeEventListener(BX_INVENTORY_THRESHOLD_EVENT, syncThresholds);
      window.removeEventListener('storage', syncThresholds);
    };
  }, []);

  // Locations for Bangladeshi logistics
  const LOCATIONS = [
    'All locations',
    'Dhaka Central Warehouse (Mirpur Hub)',
    'Chattogram Port Depot (Agrabad)',
    'Sylhet Regional Fulfillment Center'
  ];

  // Inventory stats using configurable threshold (< threshold)
  const totalStockCount = useMemo(
    () => products.reduce((acc, p) => acc + (p.stockCount || 0), 0),
    [products]
  );

  const lowStockCount = useMemo(
    () => products.filter((p) => isProductLowStock(p, globalThreshold, productThresholds)).length,
    [products, globalThreshold, productThresholds]
  );

  const outOfStockCount = useMemo(
    () => products.filter((p) => isProductOutOfStock(p)).length,
    [products]
  );

  const healthyCount = useMemo(
    () =>
      products.filter(
        (p) => !isProductOutOfStock(p) && !isProductLowStock(p, globalThreshold, productThresholds)
      ).length,
    [products, globalThreshold, productThresholds]
  );

  const totalAlertsCount = lowStockCount + outOfStockCount;

  const filteredProducts = useMemo(() => {
    const filtered = products.filter((p) => {
      const matchesSearch =
        p.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.banglaName && p.banglaName.toLowerCase().includes(searchQuery.toLowerCase())) ||
        p.id.toLowerCase().includes(searchQuery.toLowerCase()) ||
        (p.sku && p.sku.toLowerCase().includes(searchQuery.toLowerCase())) ||
        p.category.toLowerCase().includes(searchQuery.toLowerCase());

      if (!matchesSearch) return false;

      const out = isProductOutOfStock(p);
      const low = isProductLowStock(p, globalThreshold, productThresholds);

      if (stockFilter === 'out_of_stock') return out;
      if (stockFilter === 'low') return low;
      if (stockFilter === 'alerts') return out || low;
      if (stockFilter === 'healthy') return !out && !low;

      return true;
    });

    if (!sortAlertsFirst) return filtered;

    return [...filtered].sort((a, b) => {
      const aOut = isProductOutOfStock(a) ? 0 : isProductLowStock(a, globalThreshold, productThresholds) ? 1 : 2;
      const bOut = isProductOutOfStock(b) ? 0 : isProductLowStock(b, globalThreshold, productThresholds) ? 1 : 2;
      if (aOut !== bOut) return aOut - bOut;
      return (a.stockCount || 0) - (b.stockCount || 0);
    });
  }, [products, searchQuery, stockFilter, globalThreshold, productThresholds, sortAlertsFirst]);

  const handleApplyGlobalThreshold = (nextVal?: number) => {
    const raw = nextVal !== undefined ? nextVal : parseInt(thresholdInput, 10);
    if (Number.isNaN(raw) || raw < 1) {
      setThresholdInput(String(globalThreshold));
      showToast('থ্রেশহোল্ড কমপক্ষে ১ হতে হবে।');
      return;
    }
    const saved = setLowStockThreshold(raw);
    setGlobalThreshold(saved);
    setThresholdInput(String(saved));
    showToast(`Low-stock alert threshold updated: < ${saved} units`);
  };

  const handleStartThresholdEdit = (product: Product) => {
    const effective = getEffectiveLowStockThreshold(product.id, globalThreshold, productThresholds);
    setEditingThresholdId(product.id);
    setTempProductThreshold(String(effective));
  };

  const handleSaveProductThreshold = (productId: string) => {
    const parsed = parseInt(tempProductThreshold, 10);
    if (Number.isNaN(parsed) || parsed < 1) {
      setEditingThresholdId(null);
      return;
    }
    const nextMap = setProductLowStockThreshold(productId, parsed);
    setProductThresholds({ ...nextMap });
    setEditingThresholdId(null);
    showToast(`কাস্টম অ্যালার্ট থ্রেশহোল্ড সেট হয়েছে: < ${parsed} units`);
  };

  const handleResetProductThreshold = (productId: string) => {
    const nextMap = setProductLowStockThreshold(productId, null);
    setProductThresholds({ ...nextMap });
    setEditingThresholdId(null);
    showToast(`ডিফল্ট থ্রেশহোল্ড (< ${globalThreshold}) রিস্টোর করা হয়েছে`);
  };

  const handleStartEdit = (product: Product) => {
    setEditingStockId(product.id);
    setTempStockValue(product.stockCount || 0);
  };

  const handleSaveStock = (productId: string) => {
    const validStock = Math.max(0, tempStockValue);
    onUpdateProductStock(productId, validStock);
    setEditingStockId(null);
    showToast(`স্টক আপডেট সফল: ${validStock} টি নির্ধারণ করা হয়েছে`);
  };

  const handleQuickAdjust = (product: Product, delta: number) => {
    const current = product.stockCount || 0;
    const nextVal = Math.max(0, current + delta);
    onUpdateProductStock(product.id, nextVal);
    showToast(`${product.name}: স্টক ${nextVal} করা হয়েছে`);
  };

  const handleRestockAboveThreshold = (product: Product, threshold: number) => {
    const target = Math.max(threshold + 15, (product.stockCount || 0) + 20);
    onUpdateProductStock(product.id, target);
    showToast(`${product.name} রিস্টক সম্পন্ন: ${target} units`);
  };

  const handleExportCSV = () => {
    const csvRows = [
      [
        'Product ID',
        'Name',
        'SKU',
        'Category',
        'Price BDT',
        'Stock Count',
        'Alert Threshold',
        'Stock Health',
        'Location'
      ],
      ...products.map((p) => {
        const effThreshold = getEffectiveLowStockThreshold(p.id, globalThreshold, productThresholds);
        const health = isProductOutOfStock(p)
          ? 'Out of Stock'
          : isProductLowStock(p, globalThreshold, productThresholds)
          ? `Low Stock (< ${effThreshold})`
          : 'Healthy';
        return [
          p.id,
          `"${p.name.replace(/"/g, '""')}"`,
          p.sku || `BX-${p.id.toUpperCase().substring(0, 7)}`,
          p.category,
          p.price,
          p.stockCount || 0,
          effThreshold,
          health,
          selectedLocation
        ];
      })
    ];

    const csvContent = 'data:text/csv;charset=utf-8,' + csvRows.map((e) => e.join(',')).join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `shopify_inventory_${Date.now()}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    showToast('ইনভেন্টরি রিপোর্ট CSV ফাইল ডাউনলোড সম্পন্ন!');
  };

  const customOverrideCount = Object.keys(productThresholds).length;

  return (
    <div className="space-y-5">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2 flex-wrap">
            <h1 className="text-xl font-bold text-gray-900">Inventory</h1>
            <span className="text-xs px-2.5 py-0.5 bg-gray-100 text-gray-700 rounded-full font-bold">
              {totalStockCount} units on hand
            </span>
            {totalAlertsCount > 0 && (
              <span className="text-xs px-2.5 py-0.5 bg-amber-100 text-amber-800 border border-amber-300 rounded-full font-bold inline-flex items-center gap-1">
                <AlertTriangle className="w-3 h-3 text-amber-600" />
                <span>{totalAlertsCount} alert{totalAlertsCount > 1 ? 's' : ''}</span>
              </span>
            )}
          </div>
          <p className="text-xs text-gray-500 mt-1">
            Track stock levels, configure low-stock alert thresholds, and restock items across warehouse hubs.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-auto">
          <button
            type="button"
            onClick={handleExportCSV}
            className="inline-flex items-center gap-1.5 px-3 py-2 border border-gray-300 text-gray-700 bg-white rounded-lg text-xs font-semibold hover:bg-gray-50 shadow-2xs transition-colors cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            <span>Export report</span>
          </button>
        </div>
      </div>

      {/* Configurable Low-Stock Threshold Control Panel */}
      <div className="bg-white border border-gray-200 rounded-xl p-4 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-9 h-9 rounded-lg bg-amber-100 text-amber-700 border border-amber-200 flex items-center justify-center shrink-0">
            <SlidersHorizontal className="w-4 h-4" />
          </div>
          <div>
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-xs sm:text-sm font-bold text-gray-900">
                Low-Stock Alert Threshold Configuration
              </h2>
              <span className="text-[10.5px] font-mono font-bold px-2 py-0.5 rounded bg-amber-50 text-amber-800 border border-amber-200">
                Active: &lt; {globalThreshold} units
              </span>
              {customOverrideCount > 0 && (
                <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded bg-blue-50 text-blue-700 border border-blue-200">
                  {customOverrideCount} custom SKU override{customOverrideCount > 1 ? 's' : ''}
                </span>
              )}
            </div>
            <p className="text-[11px] text-gray-500 mt-0.5">
              Products with available stock strictly below <strong className="text-gray-700">{globalThreshold}</strong> units are automatically highlighted in amber/rose. Click any product&apos;s threshold pill to customize per SKU.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap shrink-0">
          {/* Quick Presets */}
          <div className="flex items-center gap-1 bg-gray-50 p-1 rounded-lg border border-gray-200">
            <span className="text-[10px] font-bold text-gray-500 px-1.5 uppercase">Presets:</span>
            {[5, 10, 15, 25, 50].map((preset) => (
              <button
                key={preset}
                type="button"
                onClick={() => handleApplyGlobalThreshold(preset)}
                className={`px-2 py-1 rounded-md text-[11px] font-mono font-bold transition-colors cursor-pointer ${
                  globalThreshold === preset
                    ? 'bg-amber-600 text-white shadow-2xs'
                    : 'text-gray-700 hover:bg-white'
                }`}
              >
                &lt;{preset}
              </button>
            ))}
          </div>

          {/* Custom Numeric Input */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleApplyGlobalThreshold();
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="number"
              min={1}
              max={10000}
              value={thresholdInput}
              onChange={(e) => setThresholdInput(e.target.value)}
              aria-label="Low stock alert threshold"
              className="w-16 px-2.5 py-1.5 text-xs font-mono font-bold border border-gray-300 rounded-lg bg-white text-gray-900 outline-none focus:border-amber-600"
            />
            <button
              type="submit"
              className="px-3 py-1.5 bg-[#1a1a1a] hover:bg-[#303030] text-white rounded-lg text-xs font-bold transition-colors cursor-pointer"
            >
              Apply
            </button>
            {globalThreshold !== DEFAULT_LOW_STOCK_THRESHOLD && (
              <button
                type="button"
                onClick={() => handleApplyGlobalThreshold(DEFAULT_LOW_STOCK_THRESHOLD)}
                className="p-1.5 rounded-lg border border-gray-200 text-gray-500 hover:text-gray-900 hover:bg-gray-50 transition-colors cursor-pointer"
                title={`Reset to default (${DEFAULT_LOW_STOCK_THRESHOLD})`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
              </button>
            )}
          </form>
        </div>
      </div>

      {/* Active Low-Stock Alert Banner */}
      {totalAlertsCount > 0 && (
        <div className="bg-gradient-to-r from-amber-50 via-orange-50/70 to-rose-50/70 border border-amber-300 rounded-xl p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-2xs">
          <div className="flex items-start sm:items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-2xs">
              <BellRing className="w-4 h-4 animate-pulse" />
            </div>
            <div className="text-xs">
              <p className="font-bold text-amber-950">
                Low-Stock Warning: {lowStockCount} product{lowStockCount !== 1 ? 's' : ''} below threshold (&lt; {globalThreshold} units)
                {outOfStockCount > 0 ? ` and ${outOfStockCount} out of stock` : ''}.
              </p>
              <p className="text-[11px] text-amber-800/80 mt-0.5">
                Affected products are highlighted below. Restock promptly to prevent missed orders.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setStockFilter(stockFilter === 'alerts' ? 'all' : 'alerts')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold border transition-colors cursor-pointer ${
                stockFilter === 'alerts'
                  ? 'bg-amber-700 text-white border-amber-700'
                  : 'bg-white text-amber-900 border-amber-300 hover:bg-amber-100'
              }`}
            >
              {stockFilter === 'alerts' ? 'Showing All Alerts (Reset)' : `View All Alerts (${totalAlertsCount})`}
            </button>
          </div>
        </div>
      )}

      {/* KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
        <button
          type="button"
          onClick={() => setStockFilter('all')}
          className={`bg-white p-4 rounded-xl border text-left transition-all shadow-2xs flex items-center justify-between cursor-pointer ${
            stockFilter === 'all' ? 'border-gray-900 ring-1 ring-gray-900/10' : 'border-gray-200 hover:border-gray-300'
          }`}
        >
          <div>
            <div className="text-xs font-semibold text-gray-500">Total Products</div>
            <div className="text-xl font-bold text-gray-900 mt-0.5">{products.length}</div>
            <div className="text-[11px] text-gray-400 mt-0.5">{totalStockCount} total units</div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-gray-100 text-gray-600 flex items-center justify-center">
            <Boxes className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter(stockFilter === 'low' ? 'all' : 'low')}
          className={`bg-white p-4 rounded-xl border text-left transition-all shadow-2xs flex items-center justify-between cursor-pointer ${
            stockFilter === 'low'
              ? 'border-amber-500 ring-2 ring-amber-200 bg-amber-50/30'
              : 'border-amber-200 hover:border-amber-400'
          }`}
        >
          <div>
            <div className="text-xs font-semibold text-amber-800">
              Low Stock Alert (&lt; {globalThreshold})
            </div>
            <div className="text-xl font-bold text-amber-600 mt-0.5">{lowStockCount}</div>
            <div className="text-[11px] text-amber-700/80 mt-0.5">
              {lowStockCount > 0 ? 'Click to filter low stock' : 'No products below threshold'}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-amber-100 text-amber-600 flex items-center justify-center">
            <AlertTriangle className="w-5 h-5" />
          </div>
        </button>

        <button
          type="button"
          onClick={() => setStockFilter(stockFilter === 'out_of_stock' ? 'all' : 'out_of_stock')}
          className={`bg-white p-4 rounded-xl border text-left transition-all shadow-2xs flex items-center justify-between cursor-pointer ${
            stockFilter === 'out_of_stock'
              ? 'border-rose-500 ring-2 ring-rose-200 bg-rose-50/30'
              : 'border-rose-200 hover:border-rose-400'
          }`}
        >
          <div>
            <div className="text-xs font-semibold text-rose-700">Out of Stock (0)</div>
            <div className="text-xl font-bold text-rose-600 mt-0.5">{outOfStockCount}</div>
            <div className="text-[11px] text-rose-600/80 mt-0.5">
              {outOfStockCount > 0 ? 'Requires immediate restock' : 'Zero stockouts'}
            </div>
          </div>
          <div className="w-10 h-10 rounded-lg bg-rose-50 text-rose-600 flex items-center justify-center">
            <RefreshCw className="w-5 h-5" />
          </div>
        </button>
      </div>

      {/* Main Inventory Card */}
      <div className="bg-white border border-gray-200 rounded-xl shadow-xs overflow-hidden">
        {/* Filters & Location Selection */}
        <div className="p-4 border-b border-gray-100 flex flex-col xl:flex-row items-stretch xl:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="flex items-center gap-1.5 px-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-semibold text-gray-700">
              <Building2 className="w-3.5 h-3.5 text-gray-500" />
              <select
                value={selectedLocation}
                onChange={(e) => setSelectedLocation(e.target.value)}
                className="bg-transparent border-none text-xs font-semibold text-gray-800 focus:outline-hidden cursor-pointer"
              >
                {LOCATIONS.map((loc) => (
                  <option key={loc} value={loc}>
                    {loc}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center gap-1 border border-gray-200 rounded-lg p-0.5 bg-gray-50 text-xs flex-wrap">
              <button
                type="button"
                onClick={() => setStockFilter('all')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  stockFilter === 'all' ? 'bg-white shadow-xs text-gray-900 font-bold' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                All ({products.length})
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('alerts')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  stockFilter === 'alerts' ? 'bg-white shadow-xs text-orange-700 font-bold' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                All Alerts ({totalAlertsCount})
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('low')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  stockFilter === 'low' ? 'bg-white shadow-xs text-amber-700 font-bold' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Low stock ({lowStockCount})
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('out_of_stock')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  stockFilter === 'out_of_stock' ? 'bg-white shadow-xs text-rose-700 font-bold' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Out of stock ({outOfStockCount})
              </button>
              <button
                type="button"
                onClick={() => setStockFilter('healthy')}
                className={`px-2.5 py-1 rounded-md font-semibold transition-colors cursor-pointer ${
                  stockFilter === 'healthy' ? 'bg-white shadow-xs text-emerald-700 font-bold' : 'text-gray-600 hover:text-gray-900'
                }`}
              >
                Healthy ({healthyCount})
              </button>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setSortAlertsFirst((prev) => !prev)}
              className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-colors cursor-pointer ${
                sortAlertsFirst
                  ? 'bg-amber-50 border-amber-300 text-amber-800'
                  : 'bg-white border-gray-200 text-gray-600 hover:bg-gray-50'
              }`}
              title="Sort low-stock & out-of-stock products to top"
            >
              <ArrowUpDown className="w-3.5 h-3.5" />
              <span>Alerts First</span>
            </button>

            <div className="relative flex-1 min-w-[200px] sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search product name, SKU or ID..."
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-gray-50 border border-gray-200 rounded-lg focus:outline-hidden focus:ring-2 focus:ring-emerald-500 focus:bg-white"
              />
            </div>
          </div>
        </div>

        {/* Inventory Table */}
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-gray-50 border-b border-gray-200 text-gray-600 font-semibold uppercase tracking-wider text-[10.5px]">
              <tr>
                <th className="py-3 px-4">Product & SKU</th>
                <th className="py-3 px-4">Status</th>
                <th className="py-3 px-4">Alert Threshold</th>
                <th className="py-3 px-4">Committed</th>
                <th className="py-3 px-4">Incoming</th>
                <th className="py-3 px-4">Available</th>
                <th className="py-3 px-4">On Hand</th>
                <th className="py-3 px-4 text-right">Quick Adjust</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100 text-gray-700">
              {filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-gray-400">
                    No inventory items found matching your current filter.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const stock = p.stockCount || 0;
                  const effectiveThreshold = getEffectiveLowStockThreshold(
                    p.id,
                    globalThreshold,
                    productThresholds
                  );
                  const hasCustomThreshold = typeof productThresholds[p.id] === 'number';
                  const outOfStock = isProductOutOfStock(p);
                  const lowStock = isProductLowStock(p, globalThreshold, productThresholds);

                  const isEditing = editingStockId === p.id;
                  const isEditingThreshold = editingThresholdId === p.id;
                  const committed = Math.min(2, stock);
                  const incoming = outOfStock || lowStock ? 25 : 0;

                  const rowClass = outOfStock
                    ? 'bg-rose-50/80 hover:bg-rose-100/60 border-l-4 border-l-rose-500 transition-colors'
                    : lowStock
                    ? 'bg-amber-50/85 hover:bg-amber-100/65 border-l-4 border-l-amber-500 transition-colors'
                    : 'hover:bg-gray-50/80 border-l-4 border-l-transparent transition-colors';

                  const thumbSrc =
                    p.images?.[0] || 'https://images.unsplash.com/photo-1523275335684-37898b6baf30';

                  return (
                    <tr key={p.id} className={rowClass}>
                      {/* Product info */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-3">
                          <div className="relative shrink-0">
                            <img
                              src={thumbSrc}
                              alt={p.name}
                              className={`w-11 h-11 rounded-lg object-cover border bg-gray-100 ${
                                outOfStock
                                  ? 'border-rose-300'
                                  : lowStock
                                  ? 'border-amber-300'
                                  : 'border-gray-200'
                              }`}
                            />
                            {(outOfStock || lowStock) && (
                              <span
                                className={`absolute -top-1.5 -right-1.5 w-4 h-4 rounded-full flex items-center justify-center text-white shadow-xs ${
                                  outOfStock ? 'bg-rose-600' : 'bg-amber-500'
                                }`}
                                title={outOfStock ? 'Out of stock' : `Low stock (< ${effectiveThreshold})`}
                              >
                                <AlertTriangle className="w-2.5 h-2.5" />
                              </span>
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="font-bold text-gray-900 truncate max-w-xs flex items-center gap-1.5">
                              <span className="truncate">{p.name}</span>
                            </div>
                            {p.banglaName && (
                              <div className="text-[11px] text-gray-500 truncate max-w-xs">
                                {p.banglaName}
                              </div>
                            )}
                            <div className="font-mono text-[10.5px] text-gray-400 mt-0.5">
                              SKU: {p.sku || `BX-${p.id.toUpperCase().substring(0, 7)}`}
                            </div>
                          </div>
                        </div>
                      </td>

                      {/* Status */}
                      <td className="py-3 px-4">
                        {outOfStock ? (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-rose-100 text-rose-800 border border-rose-200 rounded-md font-bold text-[10.5px] whitespace-nowrap">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            <span>Out of stock</span>
                          </span>
                        ) : lowStock ? (
                          <div className="space-y-0.5">
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-amber-100 text-amber-900 border border-amber-300 rounded-md font-bold text-[10.5px] whitespace-nowrap">
                              <AlertTriangle className="w-3 h-3 text-amber-600" />
                              <span>Low stock ({stock})</span>
                            </span>
                            <span className="block text-[10px] font-semibold text-amber-700">
                              Below {effectiveThreshold} limit
                            </span>
                          </div>
                        ) : (
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-md font-bold text-[10.5px] whitespace-nowrap">
                            <span>In stock</span>
                          </span>
                        )}
                      </td>

                      {/* Configurable Threshold per Product */}
                      <td className="py-3 px-4">
                        {isEditingThreshold ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min={1}
                              max={10000}
                              value={tempProductThreshold}
                              onChange={(e) => setTempProductThreshold(e.target.value)}
                              className="w-14 px-1.5 py-1 border border-amber-500 rounded text-xs font-mono font-bold bg-white outline-hidden"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveProductThreshold(p.id)}
                              className="p-1 bg-amber-600 text-white rounded hover:bg-amber-700 cursor-pointer"
                              title="Save SKU threshold"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                            {hasCustomThreshold && (
                              <button
                                type="button"
                                onClick={() => handleResetProductThreshold(p.id)}
                                className="p-1 bg-gray-100 text-gray-600 rounded hover:bg-gray-200 cursor-pointer"
                                title="Reset to global default"
                              >
                                <RotateCcw className="w-3 h-3" />
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => setEditingThresholdId(null)}
                              className="p-1 text-gray-400 hover:text-gray-700 cursor-pointer"
                              title="Cancel"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartThresholdEdit(p)}
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10.5px] font-mono font-bold transition-colors cursor-pointer ${
                              hasCustomThreshold
                                ? 'bg-blue-50 text-blue-700 border-blue-200 hover:bg-blue-100'
                                : 'bg-white text-gray-600 border-gray-200 hover:border-amber-400 hover:text-amber-700'
                            }`}
                            title="Click to customize low-stock threshold for this product"
                          >
                            <span>&lt; {effectiveThreshold}</span>
                            {hasCustomThreshold && (
                              <span className="text-[9px] font-sans uppercase text-blue-600">custom</span>
                            )}
                          </button>
                        )}
                      </td>

                      {/* Committed */}
                      <td className="py-3 px-4 font-mono text-gray-500">
                        {committed}
                      </td>

                      {/* Incoming */}
                      <td className="py-3 px-4">
                        {incoming > 0 ? (
                          <span className="text-sky-700 font-mono font-semibold bg-sky-50 border border-sky-200 px-1.5 py-0.5 rounded text-[11px]">
                            +{incoming}
                          </span>
                        ) : (
                          <span className="text-gray-400 font-mono">0</span>
                        )}
                      </td>

                      {/* Available (Interactive) */}
                      <td className="py-3 px-4">
                        {isEditing ? (
                          <div className="flex items-center gap-1">
                            <input
                              type="number"
                              min="0"
                              value={tempStockValue}
                              onChange={(e) => setTempStockValue(parseInt(e.target.value) || 0)}
                              className="w-16 px-2 py-1 border border-emerald-500 rounded text-xs font-mono font-bold bg-white focus:outline-hidden"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveStock(p.id)}
                              className="p-1 bg-emerald-600 text-white rounded hover:bg-emerald-700 cursor-pointer"
                              title="Save quantity"
                            >
                              <Check className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleStartEdit(p)}
                            className={`font-mono font-bold underline decoration-dotted text-sm cursor-pointer ${
                              outOfStock
                                ? 'text-rose-700 hover:text-rose-900'
                                : lowStock
                                ? 'text-amber-800 hover:text-amber-950'
                                : 'text-gray-900 hover:text-emerald-700'
                            }`}
                            title="Click to edit stock count"
                          >
                            {stock}
                          </button>
                        )}
                      </td>

                      {/* On Hand */}
                      <td className="py-3 px-4 font-mono font-bold text-gray-800">
                        {stock + committed}
                      </td>

                      {/* Quick Adjust Buttons */}
                      <td className="py-3 px-4 text-right">
                        <div className="inline-flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => handleQuickAdjust(p, -1)}
                            disabled={stock <= 0}
                            className="p-1.5 rounded border border-gray-200 bg-white hover:bg-gray-100 disabled:opacity-30 transition-colors text-gray-700 cursor-pointer"
                            title="Decrease by 1"
                          >
                            <Minus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickAdjust(p, 1)}
                            className="p-1.5 rounded border border-gray-200 bg-white hover:bg-gray-100 transition-colors text-gray-700 cursor-pointer"
                            title="Increase by 1"
                          >
                            <Plus className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleQuickAdjust(p, 10)}
                            className="px-2 py-1 rounded border border-gray-200 bg-white text-[10px] font-bold hover:bg-gray-100 transition-colors text-emerald-700 cursor-pointer"
                            title="Add bulk 10 units"
                          >
                            +10
                          </button>
                          {(outOfStock || lowStock) && (
                            <button
                              type="button"
                              onClick={() => handleRestockAboveThreshold(p, effectiveThreshold)}
                              className="px-2 py-1 rounded border border-amber-300 bg-amber-100 hover:bg-amber-200 text-amber-900 text-[10px] font-bold transition-colors cursor-pointer whitespace-nowrap"
                              title="Restock safely above alert threshold"
                            >
                              Restock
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
