import type { BulkPricingTier, Product } from '../types.ts';

export interface ItemBulkPricingResult {
  unitPrice: number;
  originalLineTotal: number;
  activeTier: BulkPricingTier | null;
  discountPercent: number;
  discountedUnitPrice: number;
  lineTotal: number;
  savings: number;
  nextTier: BulkPricingTier | null;
  unitsNeeded: number;
}

export interface CartBulkPricingResult {
  rawSubtotal: number;
  totalBulkSavings: number;
  discountedSubtotal: number;
  itemBreakdowns: ItemBulkPricingResult[];
}

/**
 * Sanitizes, deduplicates, and sorts bulk pricing tiers ascending by minQuantity.
 */
export function normalizeBulkTiers(tiers?: BulkPricingTier[]): BulkPricingTier[] {
  if (!Array.isArray(tiers) || tiers.length === 0) return [];

  const byMinQty = new Map<number, BulkPricingTier>();
  for (const tier of tiers) {
    const minQuantity = Math.floor(Number(tier?.minQuantity));
    const discountPercent = Number(tier?.discountPercent);
    if (
      !Number.isFinite(minQuantity) ||
      !Number.isFinite(discountPercent) ||
      minQuantity < 2 ||
      discountPercent <= 0 ||
      discountPercent > 95
    ) {
      continue;
    }

    const existing = byMinQty.get(minQuantity);
    if (!existing || discountPercent > existing.discountPercent) {
      byMinQty.set(minQuantity, {
        id: tier.id || `tier-${minQuantity}`,
        minQuantity,
        discountPercent: Math.round(discountPercent * 100) / 100,
        label: tier.label?.trim() || undefined
      });
    }
  }

  return Array.from(byMinQty.values()).sort((a, b) => a.minQuantity - b.minQuantity);
}

/**
 * Finds the highest applicable bulk tier for the given quantity.
 */
export function getApplicableBulkTier(
  product: Pick<Product, 'bulkPricingTiers'> | undefined | null,
  quantity: number
): BulkPricingTier | null {
  if (!product) return null;
  const tiers = normalizeBulkTiers(product.bulkPricingTiers);
  if (tiers.length === 0 || quantity < 2) return null;

  let matched: BulkPricingTier | null = null;
  for (const tier of tiers) {
    if (quantity >= tier.minQuantity) {
      matched = tier;
    }
  }
  return matched;
}

/**
 * Finds the next higher bulk tier above the current quantity (for upsell prompts).
 */
export function getNextBulkTier(
  product: Pick<Product, 'bulkPricingTiers'> | undefined | null,
  quantity: number
): { tier: BulkPricingTier; unitsNeeded: number } | null {
  if (!product) return null;
  const tiers = normalizeBulkTiers(product.bulkPricingTiers);
  if (tiers.length === 0) return null;

  const next = tiers.find((t) => t.minQuantity > quantity);
  if (!next) return null;
  return {
    tier: next,
    unitsNeeded: Math.max(1, next.minQuantity - quantity)
  };
}

/**
 * Calculates full line-item bulk pricing breakdown for a product and quantity.
 */
export function calculateItemBulkPricing(
  product: Pick<Product, 'price' | 'bulkPricingTiers'>,
  quantity: number,
  unitPriceOverride?: number
): ItemBulkPricingResult {
  const safeQty = Math.max(0, Math.floor(Number(quantity) || 0));
  const unitPrice = Math.max(0, Number(unitPriceOverride ?? product.price) || 0);
  const originalLineTotal = unitPrice * safeQty;

  const activeTier = getApplicableBulkTier(product, safeQty);
  const discountPercent = activeTier ? activeTier.discountPercent : 0;

  const lineTotal =
    discountPercent > 0
      ? Math.max(0, Math.round(originalLineTotal * (1 - discountPercent / 100)))
      : originalLineTotal;

  const savings = Math.max(0, originalLineTotal - lineTotal);
  const discountedUnitPrice =
    discountPercent > 0
      ? Math.max(0, Math.round(unitPrice * (1 - discountPercent / 100)))
      : unitPrice;

  const nextInfo = getNextBulkTier(product, safeQty);

  return {
    unitPrice,
    originalLineTotal,
    activeTier,
    discountPercent,
    discountedUnitPrice,
    lineTotal,
    savings,
    nextTier: nextInfo ? nextInfo.tier : null,
    unitsNeeded: nextInfo ? nextInfo.unitsNeeded : 0
  };
}

/**
 * Calculates cart-wide bulk pricing totals and per-item breakdowns.
 */
export function calculateCartBulkPricing(
  items: Array<{ product: Pick<Product, 'price' | 'bulkPricingTiers'>; quantity: number }>
): CartBulkPricingResult {
  let rawSubtotal = 0;
  let totalBulkSavings = 0;

  const itemBreakdowns = items.map((item) => {
    const breakdown = calculateItemBulkPricing(item.product, item.quantity);
    rawSubtotal += breakdown.originalLineTotal;
    totalBulkSavings += breakdown.savings;
    return breakdown;
  });

  return {
    rawSubtotal,
    totalBulkSavings,
    discountedSubtotal: Math.max(0, rawSubtotal - totalBulkSavings),
    itemBreakdowns
  };
}
