import type { DropshipPlatform } from '../src/types.ts';
import type {
  AdminRole,
  SupplierSyncLog,
  SyncIntervalOption
} from '../src/types/dropship.ts';
import {
  getDecryptedCredentialsForSupplier,
  getSupplierAdapter
} from './adapters/index.ts';
import {
  appendAuditLog,
  OFFICIAL_SUPPLIERS,
  readDb,
  recomputeConnectionCounters,
  writeDb
} from './db.ts';
import { computeBangladeshPricing, selectApplicablePricingRule } from './pricing.ts';

const activeSyncLocks = new Set<DropshipPlatform>();

export function intervalToMs(interval: SyncIntervalOption): number | null {
  switch (interval) {
    case '15m':
      return 15 * 60 * 1000;
    case '30m':
      return 30 * 60 * 1000;
    case '1h':
      return 60 * 60 * 1000;
    case '6h':
      return 6 * 60 * 60 * 1000;
    case '12h':
      return 12 * 60 * 60 * 1000;
    case '24h':
      return 24 * 60 * 60 * 1000;
    default:
      return null;
  }
}

async function withRetry<T>(fn: () => Promise<T>, maxAttempts = 2): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      return await fn();
    } catch (err) {
      lastErr = err;
      if (attempt < maxAttempts) {
        await new Promise((r) => setTimeout(r, 400 * attempt));
      }
    }
  }
  throw lastErr;
}

export async function runSupplierSyncJob(params: {
  supplierId: DropshipPlatform;
  trigger: 'manual' | 'scheduled';
  actor: string;
  actorRole: AdminRole;
}): Promise<SupplierSyncLog> {
  const { supplierId, trigger, actor, actorRole } = params;

  if (activeSyncLocks.has(supplierId)) {
    throw new Error(
      `A synchronization job for ${supplierId} is already in progress. Duplicate sync jobs are prevented.`
    );
  }

  activeSyncLocks.add(supplierId);
  const startedAt = new Date().toISOString();
  const startMs = Date.now();

  try {
    const db = readDb();
    const targets = db.imported_products.filter((p) => p.supplierId === supplierId);
    const creds = getDecryptedCredentialsForSupplier(db, supplierId);
    const adapter = getSupplierAdapter(supplierId);

    let productsUpdated = 0;
    let unavailableDetected = 0;
    let errorCount = 0;
    let firstErrorMsg = '';

    for (const item of targets) {
      try {
        const fresh = await withRetry(
          () => adapter.syncProductPriceAndStock(item.supplierProductId, creds),
          2
        );

        const prevPrice = item.pricing.supplierPrice;
        const prevStock = item.availableStock;
        const nextPrice = fresh.originalPrice;
        const nextStock = fresh.availableStock;

        // Track inventory history
        if (prevStock !== nextStock || !fresh.isAvailable) {
          db.supplier_inventory_history.unshift({
            id: `invh-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            importedProductId: item.id,
            supplierId,
            previousStock: prevStock,
            currentStock: fresh.isAvailable ? nextStock : 0,
            becameUnavailable: !fresh.isAvailable || nextStock === 0,
            recordedAt: new Date().toISOString()
          });
        }

        // Respect lockSellingPrice: never overwrite admin-approved prices unless rule allows
        const rule = selectApplicablePricingRule(supplierId, item.category, db.pricing_rules);
        const recalculated = computeBangladeshPricing({
          supplierPrice: nextPrice,
          supplierCurrency: fresh.currency,
          confirmedIntlShippingSourceCurrency: fresh.shippingCostEstimated,
          shippingCurrency: fresh.shippingCostCurrency,
          rule,
          rates: db.exchange_rates,
          presetOverride: item.pricingPreset,
          manualOverridePriceBDT: item.lockSellingPrice
            ? item.pricing.finalSellingPriceBDT
            : item.pricing.manualOverridePriceBDT
        });

        if (prevPrice !== nextPrice) {
          db.supplier_price_history.unshift({
            id: `prh-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            importedProductId: item.id,
            supplierId,
            previousPrice: prevPrice,
            currentPrice: nextPrice,
            currency: fresh.currency,
            bxPreviousSellingPrice: item.pricing.finalSellingPriceBDT,
            bxNewSellingPrice: recalculated.finalSellingPriceBDT,
            priceUpdatedInStore: !item.lockSellingPrice,
            reason: item.lockSellingPrice
              ? 'Supplier price changed; BanglaXpress selling price preserved (price lock enabled)'
              : 'Recalculated from live supplier price using active Bangladesh pricing rule',
            recordedAt: new Date().toISOString()
          });
        }

        item.pricing = recalculated;
        if (item.stockPreference === 'sync_with_supplier') {
          item.availableStock = fresh.isAvailable ? nextStock : 0;
        }
        item.variants = fresh.variants.length > 0 ? fresh.variants : item.variants;
        item.lastSyncedAt = new Date().toISOString();
        item.updatedAt = new Date().toISOString();

        if (!fresh.isAvailable || fresh.availableStock === 0) {
          item.syncStatus = 'unavailable';
          item.syncErrorMessage = 'Supplier product marked Out of Stock or Unavailable upstream.';
          unavailableDetected++;
        } else {
          item.syncStatus = 'synced';
          item.syncErrorMessage = null;
        }
        productsUpdated++;
      } catch (err: any) {
        errorCount++;
        if (!firstErrorMsg) firstErrorMsg = err?.message || 'Sync error';
        item.syncStatus = 'sync_error';
        item.syncErrorMessage = err?.message || 'Upstream API sync failed';
        item.lastSyncedAt = new Date().toISOString();
      }
    }

    const finishedAt = new Date().toISOString();
    const status: SupplierSyncLog['status'] =
      targets.length === 0
        ? 'success'
        : errorCount === 0
        ? 'success'
        : productsUpdated > 0
        ? 'partial'
        : 'failed';

    const syncLog: SupplierSyncLog = {
      id: `sync-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      supplierId,
      trigger,
      status,
      productsChecked: targets.length,
      productsUpdated,
      unavailableDetected,
      errorCount,
      durationMs: Date.now() - startMs,
      message:
        targets.length === 0
          ? 'No imported products queued for this supplier yet.'
          : status === 'success'
          ? `Checked ${targets.length} products, updated ${productsUpdated}, unavailable: ${unavailableDetected}.`
          : `Checked ${targets.length} products (${errorCount} failed: ${firstErrorMsg}).`,
      startedAt,
      finishedAt
    };

    db.supplier_sync_logs.unshift(syncLog);
    const conn = db.supplier_connections.find((c) => c.supplierId === supplierId);
    if (conn) {
      conn.lastSyncAt = finishedAt;
      const ms = intervalToMs(conn.syncInterval);
      conn.nextScheduledSyncAt =
        conn.autoSyncEnabled && ms ? new Date(Date.now() + ms).toISOString() : null;
      if (status === 'failed') conn.lastError = firstErrorMsg;
    }

    appendAuditLog(db, {
      actor,
      actorRole,
      supplierId,
      action: `${trigger === 'scheduled' ? 'Scheduled' : 'Manual'} price & stock sync (${status})`,
      category: 'sync',
      status: status === 'failed' ? 'error' : status === 'partial' ? 'warning' : 'success',
      details: syncLog.message
    });

    recomputeConnectionCounters(db);
    writeDb(db);
    return syncLog;
  } finally {
    activeSyncLocks.delete(supplierId);
  }
}

let schedulerStarted = false;

export function startSyncSchedulerLoop(): void {
  if (schedulerStarted) return;
  schedulerStarted = true;

  setInterval(async () => {
    try {
      const db = readDb();
      const now = Date.now();
      for (const conn of db.supplier_connections) {
        if (!conn.autoSyncEnabled || conn.syncInterval === 'manual') continue;
        if (conn.connectionStatus !== 'connected') continue;
        const supplierDef = OFFICIAL_SUPPLIERS.find((s) => s.id === conn.supplierId);
        if (!supplierDef?.capabilities.supportedSyncIntervals.includes(conn.syncInterval)) {
          continue;
        }
        const due = conn.nextScheduledSyncAt ? Date.parse(conn.nextScheduledSyncAt) : 0;
        if (due <= now && !activeSyncLocks.has(conn.supplierId)) {
          await runSupplierSyncJob({
            supplierId: conn.supplierId,
            trigger: 'scheduled',
            actor: 'Sync Scheduler',
            actorRole: 'inventory_manager'
          });
        }
      }
    } catch (err) {
      console.error('[SyncScheduler] Background tick error:', err);
    }
  }, 60_000);
}
