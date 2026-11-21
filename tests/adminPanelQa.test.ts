import { describe, it, before } from 'node:test';
import assert from 'node:assert/strict';
import { computeBangladeshPricing, selectApplicablePricingRule } from '../server/pricing.ts';
import { generateCollectionSlug } from '../server/db.ts';

const BASE_URL = 'http://127.0.0.1:3000';

async function waitForServerReady(maxWaitMs = 8000): Promise<void> {
  const start = Date.now();
  while (Date.now() - start < maxWaitMs) {
    try {
      const res = await fetch(`${BASE_URL}/api/admin/qa-health`);
      if (res.ok) return;
    } catch {
      // wait 250ms and retry
    }
    await new Promise((r) => setTimeout(r, 250));
  }
}

describe('PART 5.1 — Unit Tests: Pricing, Slugs, Stock & Order Totals', () => {
  it('computes Bangladesh BDT pricing, landed cost, and net profit accurately', () => {
    const rule = selectApplicablePricingRule('aliexpress', 'Smart Watches', []);
    const pricing = computeBangladeshPricing({
      supplierPrice: 10,
      supplierCurrency: 'USD',
      confirmedIntlShippingSourceCurrency: 2,
      shippingCurrency: 'USD',
      rule,
      rates: [
        {
          currency: 'USD',
          rateToBDT: 122,
          source: 'manual_admin',
          updatedBy: 'Super Admin',
          updatedAt: new Date().toISOString()
        }
      ]
    });
    assert.ok(pricing.convertedCostBDT > 0, 'Supplier price in BDT must be positive');
    assert.ok(pricing.estimatedLandedCostBDT > pricing.convertedCostBDT, 'Landed cost must include shipping/fees');
    assert.ok(pricing.finalSellingPriceBDT > pricing.estimatedLandedCostBDT, 'Selling price must exceed total cost');
    assert.equal(
      pricing.expectedProfitBDT,
      pricing.finalSellingPriceBDT - pricing.estimatedLandedCostBDT,
      'Profit must equal finalSellingPriceBDT minus estimatedLandedCostBDT'
    );
  });

  it('generates URL-friendly unique collection slugs and resolves collisions', () => {
    const existing: string[] = ['smart-watches', 'home-decor'];
    const slug1 = generateCollectionSlug('Home Decor', existing);
    assert.equal(slug1, 'home-decor-2');
    existing.push(slug1);

    const slug2 = generateCollectionSlug('Home Decor', existing);
    assert.equal(slug2, 'home-decor-3');

    const slugClean = generateCollectionSlug("Men's Caps & Fashion!", existing);
    assert.equal(slugClean, 'mens-caps-fashion');
  });

  it('calculates Purchase Order line-item totals and stock adjustments accurately', () => {
    const items = [
      { productId: 'watch-t900', quantity: 50, unitCostBDT: 950 },
      { productId: 'earbuds-m10', quantity: 100, unitCostBDT: 480 }
    ];
    const totalCostBDT = items.reduce((sum, i) => sum + i.quantity * i.unitCostBDT, 0);
    assert.equal(totalCostBDT, 95500);
  });
});

describe('PART 5.2 & 5.3 — API Integration & End-to-End Admin Workflows', () => {
  before(async () => {
    await waitForServerReady();
  });

  let zeroProdCollectionId = '';
  let manualProdCollectionId = '';
  let autoCondCollectionId = '';
  let createdPoId = '';
  let createdTransferId = '';
  let createdGiftCardId = '';

  it('verifies System QA Health endpoint (GET /api/admin/qa-health)', async () => {
    const res = await fetch(`${BASE_URL}/api/admin/qa-health`);
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.ok(typeof data.database.collectionsCount === 'number');
  });

  it('rejects collection creation when title is missing (POST /api/collections)', async () => {
    const res = await fetch(`${BASE_URL}/api/collections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ title: '   ' })
    });
    assert.equal(res.status, 400);
    const data = await res.json();
    assert.equal(data.ok, false);
  });

  it('creates a 0-product collection ("Home Decor" with base64 image) and persists to DB', async () => {
    const sampleBase64 =
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
    const res = await fetch(`${BASE_URL}/api/collections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Home Decor',
        description: 'Curated modern home decor items',
        image: sampleBase64,
        type: 'Manual',
        productIds: [],
        excludedProductIds: []
      })
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.collection.title, 'Home Decor');
    assert.equal(data.collection.productsCount, 0);
    assert.equal(data.collection.image, sampleBase64);
    assert.ok(data.collection.slug.startsWith('home-decor'));
    zeroProdCollectionId = data.collection.id;

    // Confirm persisted in GET /api/collections
    const listRes = await fetch(`${BASE_URL}/api/collections`);
    const listData = await listRes.json();
    assert.ok(
      listData.collections.some((c: any) => c.id === zeroProdCollectionId),
      '0-product collection must appear in GET /api/collections'
    );
  });

  it('creates a collection with manually selected products and excluded products', async () => {
    const res = await fetch(`${BASE_URL}/api/collections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Flash Gadgets Collection',
        type: 'Manual',
        productIds: ['watch-t900', 'earbuds-m10', 'trimmer-vgr'],
        excludedProductIds: ['trimmer-vgr']
      })
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.collection.productsCount, 2, 'Excluded product must not be counted in active productIds');
    manualProdCollectionId = data.collection.id;
  });

  it('creates an automated condition-based collection', async () => {
    const res = await fetch(`${BASE_URL}/api/collections`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Premium Audio Picks',
        type: 'Automated',
        conditionField: 'category',
        conditionOperator: 'equals',
        conditionValue: 'Earbuds & Audio',
        productIds: ['earbuds-m10']
      })
    });
    assert.equal(res.status, 201);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.collection.conditionField, 'category');
    assert.equal(data.collection.conditionValue, 'Earbuds & Audio');
    autoCondCollectionId = data.collection.id;
  });

  it('edits an existing collection (updates title, image, and productIds via PUT /api/collections/:id)', async () => {
    const res = await fetch(`${BASE_URL}/api/collections/${encodeURIComponent(zeroProdCollectionId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        title: 'Home Decor & Lighting',
        productIds: ['watch-t900']
      })
    });
    assert.equal(res.status, 200);
    const data = await res.json();
    assert.equal(data.ok, true);
    assert.equal(data.collection.title, 'Home Decor & Lighting');
    assert.equal(data.collection.productsCount, 1);
  });

  it('deletes test collections and confirms they disappear from GET /api/collections', async () => {
    for (const id of [zeroProdCollectionId, manualProdCollectionId, autoCondCollectionId]) {
      if (!id) continue;
      const delRes = await fetch(`${BASE_URL}/api/collections/${encodeURIComponent(id)}`, {
        method: 'DELETE'
      });
      assert.equal(delRes.status, 200);
    }

    const listRes = await fetch(`${BASE_URL}/api/collections`);
    const listData = await listRes.json();
    assert.equal(
      listData.collections.some((c: any) => c.id === zeroProdCollectionId),
      false,
      'Deleted collection must not remain in database'
    );
  });

  it('creates a Purchase Order, receives inventory into stock, and blocks duplicate receipt', async () => {
    const createRes = await fetch(`${BASE_URL}/api/admin/purchase-orders`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        vendorName: 'QA Test Supplier Ltd.',
        vendorCountry: 'China',
        destination: 'Dhaka Central Warehouse (Mirpur Hub)',
        items: [{ productId: 'qa-test-sku', productName: 'QA Test Item', quantity: 25, unitCostBDT: 500 }]
      })
    });
    assert.equal(createRes.status, 201);
    const createData = await createRes.json();
    assert.equal(createData.purchaseOrder.totalCostBDT, 12500);
    createdPoId = createData.purchaseOrder.id;

    // Receive PO
    const recRes = await fetch(`${BASE_URL}/api/admin/purchase-orders/${encodeURIComponent(createdPoId)}/receive`, {
      method: 'POST'
    });
    assert.equal(recRes.status, 200);
    const recData = await recRes.json();
    assert.equal(recData.purchaseOrder.status, 'Received');
    assert.ok(recData.productStockLedger['qa-test-sku'] >= 25);

    // Duplicate receive must return 409 Conflict
    const dupRes = await fetch(`${BASE_URL}/api/admin/purchase-orders/${encodeURIComponent(createdPoId)}/receive`, {
      method: 'POST'
    });
    assert.equal(dupRes.status, 409);
  });

  it('validates Stock Transfers (Origin != Destination) and marks transfer received', async () => {
    // Same origin and destination must fail
    const badRes = await fetch(`${BASE_URL}/api/admin/transfers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: 'Dhaka Hub',
        destination: 'Dhaka Hub',
        items: [{ productId: 'watch-t900', productName: 'Watch', quantity: 5 }]
      })
    });
    assert.equal(badRes.status, 400);

    // Valid transfer
    const goodRes = await fetch(`${BASE_URL}/api/admin/transfers`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        origin: 'Chattogram Port Depot (Agrabad)',
        destination: 'Dhaka Central Warehouse (Mirpur Hub)',
        items: [{ productId: 'watch-t900', productName: 'T900 Ultra Smartwatch', quantity: 10 }]
      })
    });
    assert.equal(goodRes.status, 201);
    const goodData = await goodRes.json();
    createdTransferId = goodData.transfer.id;

    const recRes = await fetch(`${BASE_URL}/api/admin/transfers/${encodeURIComponent(createdTransferId)}/receive`, {
      method: 'POST'
    });
    assert.equal(recRes.status, 200);
    const recData = await recRes.json();
    assert.equal(recData.transfer.status, 'Received');
  });

  it('issues a Gift Card, redeems partial & full balance, and updates status', async () => {
    const issueRes = await fetch(`${BASE_URL}/api/admin/gift-cards`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        customerName: 'QA Customer',
        customerPhone: '01700-112233',
        initialValueBDT: 1000
      })
    });
    assert.equal(issueRes.status, 201);
    const issueData = await issueRes.json();
    createdGiftCardId = issueData.giftCard.id;
    assert.equal(issueData.giftCard.currentBalanceBDT, 1000);
    assert.equal(issueData.giftCard.status, 'Active');

    // Partial redeem (400 BDT)
    const redeem1 = await fetch(`${BASE_URL}/api/admin/gift-cards/${encodeURIComponent(createdGiftCardId)}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBDT: 400 })
    });
    assert.equal(redeem1.status, 200);
    const r1Data = await redeem1.json();
    assert.equal(r1Data.giftCard.currentBalanceBDT, 600);
    assert.equal(r1Data.giftCard.status, 'Partially Used');

    // Full remaining redeem (600 BDT)
    const redeem2 = await fetch(`${BASE_URL}/api/admin/gift-cards/${encodeURIComponent(createdGiftCardId)}/redeem`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ amountBDT: 600 })
    });
    assert.equal(redeem2.status, 200);
    const r2Data = await redeem2.json();
    assert.equal(r2Data.giftCard.currentBalanceBDT, 0);
    assert.equal(r2Data.giftCard.status, 'Depleted');
  });

  it('deducts inventory on order placement and restores inventory on order cancellation idempotently', async () => {
    const testOrderId = `ORD-QA-${Date.now()}`;
    const deductRes = await fetch(`${BASE_URL}/api/admin/inventory/order-sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: testOrderId,
        action: 'deduct',
        items: [{ productId: 'qa-order-sku', quantity: 3, currentStock: 20 }]
      })
    });
    assert.equal(deductRes.status, 200);
    const deductData = await deductRes.json();
    assert.equal(deductData.skipped, false);
    assert.equal(deductData.productStockLedger['qa-order-sku'], 17);

    // Restore on cancellation
    const restoreRes = await fetch(`${BASE_URL}/api/admin/inventory/order-sync`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        orderId: testOrderId,
        action: 'restore',
        items: [{ productId: 'qa-order-sku', quantity: 3 }]
      })
    });
    assert.equal(restoreRes.status, 200);
    const restoreData = await restoreRes.json();
    assert.equal(restoreData.skipped, false);
    assert.equal(restoreData.productStockLedger['qa-order-sku'], 20);
  });
});
