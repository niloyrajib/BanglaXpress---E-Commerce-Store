import { Product } from '../types';

export const LOW_STOCK_THRESHOLD_STORAGE_KEY = 'bx_low_stock_threshold';
export const PRODUCT_THRESHOLDS_STORAGE_KEY = 'bx_product_low_stock_thresholds';
export const BX_INVENTORY_THRESHOLD_EVENT = 'bx_inventory_threshold_updated';

export const DEFAULT_LOW_STOCK_THRESHOLD = 10;

export const getLowStockThreshold = (): number => {
  try {
    const raw = localStorage.getItem(LOW_STOCK_THRESHOLD_STORAGE_KEY);
    if (raw !== null) {
      const parsed = parseInt(raw, 10);
      if (!Number.isNaN(parsed) && parsed >= 1 && parsed <= 10000) {
        return parsed;
      }
    }
  } catch {
    // ignore storage errors
  }
  return DEFAULT_LOW_STOCK_THRESHOLD;
};

export const setLowStockThreshold = (threshold: number): number => {
  const sanitized = Math.max(1, Math.min(10000, Math.round(threshold || DEFAULT_LOW_STOCK_THRESHOLD)));
  try {
    localStorage.setItem(LOW_STOCK_THRESHOLD_STORAGE_KEY, String(sanitized));
    window.dispatchEvent(
      new CustomEvent(BX_INVENTORY_THRESHOLD_EVENT, { detail: { threshold: sanitized } })
    );
  } catch (e) {
    console.error('Failed to save low stock threshold:', e);
  }
  return sanitized;
};

export const getProductLowStockThresholds = (): Record<string, number> => {
  try {
    const raw = localStorage.getItem(PRODUCT_THRESHOLDS_STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
};

export const setProductLowStockThreshold = (productId: string, threshold: number | null) => {
  const current = getProductLowStockThresholds();
  if (threshold === null || Number.isNaN(threshold) || threshold < 1) {
    delete current[productId];
  } else {
    current[productId] = Math.max(1, Math.min(10000, Math.round(threshold)));
  }
  try {
    localStorage.setItem(PRODUCT_THRESHOLDS_STORAGE_KEY, JSON.stringify(current));
    window.dispatchEvent(
      new CustomEvent(BX_INVENTORY_THRESHOLD_EVENT, { detail: { productThresholds: current } })
    );
  } catch (e) {
    console.error('Failed to save product threshold:', e);
  }
  return current;
};

export const getEffectiveLowStockThreshold = (
  productId: string,
  globalThreshold: number,
  productOverrides?: Record<string, number>
): number => {
  const overrides = productOverrides ?? getProductLowStockThresholds();
  const custom = overrides[productId];
  return typeof custom === 'number' && custom >= 1 ? custom : globalThreshold;
};

export const isProductOutOfStock = (product: Product): boolean => {
  return (product.stockCount || 0) <= 0 || !product.inStock;
};

export const isProductLowStock = (
  product: Product,
  globalThreshold: number,
  productOverrides?: Record<string, number>
): boolean => {
  const stock = product.stockCount || 0;
  if (stock <= 0 || !product.inStock) return false;
  const threshold = getEffectiveLowStockThreshold(product.id, globalThreshold, productOverrides);
  return stock < threshold;
};

export const getInventoryAlertSummary = (
  products: Product[],
  globalThreshold?: number,
  productOverrides?: Record<string, number>
) => {
  const threshold = globalThreshold ?? getLowStockThreshold();
  const overrides = productOverrides ?? getProductLowStockThresholds();

  const outOfStockProducts = products.filter((p) => isProductOutOfStock(p));
  const lowStockProducts = products.filter((p) => isProductLowStock(p, threshold, overrides));
  const healthyProducts = products.filter(
    (p) => !isProductOutOfStock(p) && !isProductLowStock(p, threshold, overrides)
  );

  return {
    threshold,
    outOfStockProducts,
    lowStockProducts,
    healthyProducts,
    totalAlerts: outOfStockProducts.length + lowStockProducts.length
  };
};
