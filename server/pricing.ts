import type { DropshipPlatform } from '../src/types.ts';
import type {
  BangladeshPricingBreakdown,
  ExchangeRateRecord,
  PricingPreset,
  PricingRuleRecord,
  SupplierCurrency
} from '../src/types/dropship.ts';

export function resolveActiveExchangeRate(
  currency: SupplierCurrency,
  rates: ExchangeRateRecord[]
): { rate: number; updatedAt: string } {
  if (currency === 'BDT') {
    return { rate: 1, updatedAt: new Date().toISOString() };
  }
  const found = rates.find((r) => r.currency === currency);
  if (found && found.rateToBDT > 0) {
    return { rate: found.rateToBDT, updatedAt: found.updatedAt };
  }
  // Safe structural fallback only when rate table is uninitialized
  return {
    rate: currency === 'USD' ? 125 : 17.2,
    updatedAt: new Date().toISOString()
  };
}

export function selectApplicablePricingRule(
  supplierId: DropshipPlatform,
  category: string,
  rules: PricingRuleRecord[]
): PricingRuleRecord {
  const activeRules = rules.filter((r) => r.isActive);
  const categoryMatch = activeRules.find(
    (r) =>
      r.scope === 'category' &&
      r.category &&
      r.category.trim().toLowerCase() === category.trim().toLowerCase()
  );
  if (categoryMatch) return categoryMatch;

  const supplierMatch = activeRules.find(
    (r) => r.scope === 'supplier' && r.supplierId === supplierId
  );
  if (supplierMatch) return supplierMatch;

  const globalRule = activeRules.find((r) => r.scope === 'global');
  if (globalRule) return globalRule;

  return {
    id: 'rule-global-default',
    name: 'Bangladesh Standard Landed Margin',
    scope: 'global',
    preset: 'percentage_markup',
    markupPercent: 35,
    fixedMarkupBDT: 250,
    targetProfitBDT: 400,
    internationalShippingPerUnitBDT: 220,
    domesticLogisticsBDT: 80,
    customsDutyPercent: 8,
    paymentProcessingPercent: 2.0,
    operationalCostBDT: 60,
    minimumProfitMarginPercent: 18,
    roundToNearestBDT: 10,
    compareAtMultiplier: 1.25,
    isActive: true,
    updatedAt: new Date().toISOString()
  };
}

function roundSellingPrice(raw: number, roundTo: 1 | 10 | 50 | 90): number {
  if (roundTo === 50) return Math.max(50, Math.round(raw / 50) * 50);
  if (roundTo === 90) return Math.max(90, Math.floor(raw / 100) * 100 + 90);
  if (roundTo === 10) return Math.max(10, Math.round(raw / 10) * 10);
  return Math.max(1, Math.round(raw));
}

export function computeBangladeshPricing(params: {
  supplierPrice: number;
  supplierCurrency: SupplierCurrency;
  confirmedIntlShippingSourceCurrency?: number | null;
  shippingCurrency?: SupplierCurrency;
  rule: PricingRuleRecord;
  rates: ExchangeRateRecord[];
  presetOverride?: PricingPreset;
  manualOverridePriceBDT?: number | null;
}): BangladeshPricingBreakdown {
  const {
    supplierPrice,
    supplierCurrency,
    confirmedIntlShippingSourceCurrency,
    shippingCurrency,
    rule,
    rates,
    presetOverride,
    manualOverridePriceBDT = null
  } = params;

  const fx = resolveActiveExchangeRate(supplierCurrency, rates);
  const convertedCostBDT = Math.round(supplierPrice * fx.rate);

  let internationalShippingBDT = rule.internationalShippingPerUnitBDT;
  let costBasisLabel: 'confirmed_api' | 'estimated_configured_rules' = 'estimated_configured_rules';

  if (
    confirmedIntlShippingSourceCurrency !== null &&
    confirmedIntlShippingSourceCurrency !== undefined &&
    confirmedIntlShippingSourceCurrency >= 0
  ) {
    const shipFx = resolveActiveExchangeRate(shippingCurrency || supplierCurrency, rates);
    internationalShippingBDT = Math.round(confirmedIntlShippingSourceCurrency * shipFx.rate);
    costBasisLabel = 'confirmed_api';
  }

  const customsDutyBDT = Math.round((convertedCostBDT * rule.customsDutyPercent) / 100);
  const domesticLogisticsBDT = Math.round(rule.domesticLogisticsBDT);
  const operationalCostBDT = Math.round(rule.operationalCostBDT);

  const baseLandedBeforeGateway =
    convertedCostBDT +
    internationalShippingBDT +
    domesticLogisticsBDT +
    customsDutyBDT +
    operationalCostBDT;

  const preset = presetOverride || rule.preset;
  let preFeeTargetPrice = baseLandedBeforeGateway;

  if (preset === 'fixed_markup') {
    preFeeTargetPrice = baseLandedBeforeGateway + rule.fixedMarkupBDT;
  } else if (preset === 'percentage_markup') {
    preFeeTargetPrice = baseLandedBeforeGateway * (1 + rule.markupPercent / 100);
  } else if (preset === 'cost_plus_profit') {
    preFeeTargetPrice = baseLandedBeforeGateway + rule.targetProfitBDT;
  } else {
    preFeeTargetPrice = baseLandedBeforeGateway * (1 + rule.markupPercent / 100) + rule.fixedMarkupBDT;
  }

  // Account for gateway fee on selling price
  const gatewayFactor = Math.max(0.05, 1 - rule.paymentProcessingPercent / 100);
  const calculatedRaw = preFeeTargetPrice / gatewayFactor;
  const calculatedSellingPriceBDT = roundSellingPrice(calculatedRaw, rule.roundToNearestBDT);

  const finalSellingPriceBDT =
    manualOverridePriceBDT !== null && manualOverridePriceBDT > 0
      ? Math.round(manualOverridePriceBDT)
      : calculatedSellingPriceBDT;

  const paymentProcessingFeeBDT = Math.round(
    (finalSellingPriceBDT * rule.paymentProcessingPercent) / 100
  );

  const additionalCostsBDT =
    internationalShippingBDT +
    domesticLogisticsBDT +
    customsDutyBDT +
    paymentProcessingFeeBDT +
    operationalCostBDT;

  const estimatedLandedCostBDT = convertedCostBDT + additionalCostsBDT;
  const expectedProfitBDT = finalSellingPriceBDT - estimatedLandedCostBDT;
  const profitMarginPercent =
    finalSellingPriceBDT > 0
      ? Math.round((expectedProfitBDT / finalSellingPriceBDT) * 1000) / 10
      : 0;

  const promotionalCompareAtBDT = roundSellingPrice(
    finalSellingPriceBDT * Math.max(1.05, rule.compareAtMultiplier),
    rule.roundToNearestBDT
  );

  return {
    supplierPrice,
    supplierCurrency,
    exchangeRateUsed: fx.rate,
    exchangeRateUpdatedAt: fx.updatedAt,
    convertedCostBDT,
    internationalShippingBDT,
    domesticLogisticsBDT,
    customsDutyBDT,
    paymentProcessingFeeBDT,
    operationalCostBDT,
    estimatedLandedCostBDT,
    additionalCostsBDT,
    costBasisLabel,
    calculatedSellingPriceBDT,
    manualOverridePriceBDT,
    finalSellingPriceBDT,
    promotionalCompareAtBDT,
    expectedProfitBDT,
    profitMarginPercent,
    belowMinimumMargin: profitMarginPercent < rule.minimumProfitMarginPercent
  };
}
