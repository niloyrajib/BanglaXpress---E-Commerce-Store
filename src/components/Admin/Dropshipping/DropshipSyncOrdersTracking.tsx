import React, { useMemo, useState } from 'react';
import {
  RefreshCw,
  AlertTriangle,
  Clock,
  CheckCircle2,
  PackageCheck,
  Truck,
  ShoppingBag,
  Plus,
  X,
  Send,
  History
} from 'lucide-react';
import { DropshipPlatform, Order } from '../../../types';
import {
  DropshipBootstrapPayload,
  RolePermissions,
  SupplierOrderRecord,
  SupplierOrderWorkflowStatus,
  SupplierShipmentRecord,
  SyncIntervalOption
} from '../../../types/dropship';
import { dropshipApi } from '../../../utils/dropshipClient';

// =========================================================================
// 1. PRICE & STOCK SYNCHRONIZATION VIEW
// =========================================================================
interface SyncViewProps {
  bootstrap: DropshipBootstrapPayload;
  permissions: RolePermissions;
  onBootstrapUpdate: (next: DropshipBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const PriceAndStockSyncView: React.FC<SyncViewProps> = ({
  bootstrap,
  permissions,
  onBootstrapUpdate,
  showToast
}) => {
  const [runningId, setRunningId] = useState<DropshipPlatform | null>(null);
  const unavailableProducts = bootstrap.importedProducts.filter(
    (p) => p.syncStatus === 'unavailable' || p.availableStock === 0
  );

  const handleRunSync = async (supplierId: DropshipPlatform) => {
    setRunningId(supplierId);
    try {
      const res = await dropshipApi.runSyncNow(supplierId);
      onBootstrapUpdate(res.bootstrap);
      showToast(res.syncLog?.message || `Sync completed for ${supplierId}.`);
    } catch (err: any) {
      showToast(err?.message || `Sync failed for ${supplierId}.`);
    } finally {
      setRunningId(null);
    }
  };

  const handleScheduleChange = async (
    supplierId: DropshipPlatform,
    syncInterval: SyncIntervalOption,
    autoSyncEnabled: boolean
  ) => {
    try {
      const res = await dropshipApi.updateSyncSchedule(supplierId, syncInterval, autoSyncEnabled);
      onBootstrapUpdate(res.bootstrap);
      showToast(`Updated sync schedule for ${supplierId}.`);
    } catch (err: any) {
      showToast(err?.message || 'Failed updating schedule.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-neutral-200 p-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            Price & Stock Synchronization Engine
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Schedule supplier checks within official rate limits. Products with <code className="font-mono">Lock Selling Price</code> enabled never change retail prices during background syncs.
          </p>
        </div>
      </div>

      {unavailableProducts.length > 0 && (
        <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex items-start gap-3 text-xs text-rose-900">
          <AlertTriangle className="w-4 h-4 text-[#E31B23] shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              {unavailableProducts.length} Imported Product(s) Flagged Out-of-Stock or Unavailable
            </p>
            <p className="text-[11px] mt-0.5">
              {unavailableProducts.map((p) => p.title).join(', ')}
            </p>
          </div>
        </div>
      )}

      {/* Per-Supplier Sync Controls */}
      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
        {bootstrap.suppliers.map((sup) => {
          const conn = bootstrap.connections.find((c) => c.supplierId === sup.id)!;
          const supProductsCount = bootstrap.importedProducts.filter(
            (p) => p.supplierId === sup.id
          ).length;

          return (
            <div
              key={sup.id}
              className="bg-white rounded-xl border border-neutral-200 p-4 space-y-3 text-xs"
            >
              <div className="flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-slate-900">{sup.name}</h3>
                  <p className="text-[11px] text-slate-500">
                    {supProductsCount} imported SKU(s) • Status: {conn.connectionStatus}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={runningId === sup.id || !permissions.canSyncInventory}
                  onClick={() => handleRunSync(sup.id)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${runningId === sup.id ? 'animate-spin' : ''}`} />
                  Sync Now
                </button>
              </div>

              <div className="grid grid-cols-2 gap-2 pt-1 border-t border-neutral-100">
                <div>
                  <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                    Sync Interval
                  </label>
                  <select
                    disabled={!permissions.canSyncInventory}
                    value={conn.syncInterval}
                    onChange={(e) =>
                      handleScheduleChange(
                        sup.id,
                        e.target.value as SyncIntervalOption,
                        conn.autoSyncEnabled
                      )
                    }
                    className="w-full px-2.5 py-1.5 rounded-lg border border-neutral-300 bg-white font-mono text-[11px]"
                  >
                    {sup.capabilities.supportedSyncIntervals.map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="flex items-end pb-1">
                  <label className="inline-flex items-center gap-2 cursor-pointer font-semibold text-slate-700">
                    <input
                      type="checkbox"
                      disabled={!permissions.canSyncInventory}
                      checked={conn.autoSyncEnabled}
                      onChange={(e) =>
                        handleScheduleChange(sup.id, conn.syncInterval, e.target.checked)
                      }
                    />
                    Auto-Sync
                  </label>
                </div>
              </div>

              <div className="text-[11px] text-slate-500 space-y-0.5 pt-1 border-t border-neutral-100">
                <p>
                  Last Synced:{' '}
                  <span className="font-mono text-slate-700">
                    {conn.lastSyncAt ? new Date(conn.lastSyncAt).toLocaleString() : 'Never'}
                  </span>
                </p>
                <p>
                  Next Scheduled:{' '}
                  <span className="font-mono text-slate-700">
                    {conn.nextScheduledSyncAt
                      ? new Date(conn.nextScheduledSyncAt).toLocaleString()
                      : 'Manual'}
                  </span>
                </p>
                <p className="text-[10px] text-slate-400">{sup.rateLimitNote}</p>
              </div>
            </div>
          );
        })}
      </div>

      {/* Audit Tables: Price History & Inventory History */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="bg-white rounded-xl border border-neutral-200 p-4 space-y-3">
          <h3 className="text-xs font-bold text-slate-900">Recent Supplier Price Changes</h3>
          {bootstrap.priceHistory.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No supplier price shifts recorded yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-64">
              <table className="w-full text-left text-[11px] font-mono tabular-nums">
                <thead className="bg-neutral-50 border-b border-neutral-200 font-sans text-slate-600">
                  <tr>
                    <th className="px-2.5 py-2">Supplier</th>
                    <th className="px-2.5 py-2 text-right">Prev → Curr</th>
                    <th className="px-2.5 py-2 text-right">BX Price</th>
                    <th className="px-2.5 py-2">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {bootstrap.priceHistory.slice(0, 20).map((ph) => (
                    <tr key={ph.id}>
                      <td className="px-2.5 py-1.5 uppercase">{ph.supplierId}</td>
                      <td className="px-2.5 py-1.5 text-right">
                        {ph.currency} {ph.previousPrice} → {ph.currentPrice}
                      </td>
                      <td className="px-2.5 py-1.5 text-right">
                        ৳{ph.bxPreviousSellingPrice} → ৳{ph.bxNewSellingPrice}
                      </td>
                      <td className="px-2.5 py-1.5 font-sans text-slate-600">{ph.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="bg-white rounded-xl border border-neutral-200 p-4 space-y-3">
          <h3 className="text-xs font-bold text-slate-900">Recent Supplier Stock Changes</h3>
          {bootstrap.inventoryHistory.length === 0 ? (
            <p className="text-xs text-slate-500 py-4 text-center">No inventory level changes recorded yet.</p>
          ) : (
            <div className="overflow-x-auto max-h-64">
              <table className="w-full text-left text-[11px] font-mono tabular-nums">
                <thead className="bg-neutral-50 border-b border-neutral-200 font-sans text-slate-600">
                  <tr>
                    <th className="px-2.5 py-2">Supplier</th>
                    <th className="px-2.5 py-2 text-right">Prev Stock</th>
                    <th className="px-2.5 py-2 text-right">New Stock</th>
                    <th className="px-2.5 py-2">Alert</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100">
                  {bootstrap.inventoryHistory.slice(0, 20).map((ih) => (
                    <tr key={ih.id}>
                      <td className="px-2.5 py-1.5 uppercase">{ih.supplierId}</td>
                      <td className="px-2.5 py-1.5 text-right">{ih.previousStock ?? 'N/A'}</td>
                      <td className="px-2.5 py-1.5 text-right">{ih.currentStock ?? 'N/A'}</td>
                      <td className="px-2.5 py-1.5 font-sans">
                        {ih.becameUnavailable ? (
                          <span className="text-[#E31B23] font-bold">Unavailable</span>
                        ) : (
                          <span className="text-[#006B3C]">In Stock</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};

// =========================================================================
// 2. SUPPLIER ORDERS WORKFLOW VIEW
// =========================================================================
interface SupplierOrdersProps {
  bootstrap: DropshipBootstrapPayload;
  permissions: RolePermissions;
  storeOrders: Order[];
  onBootstrapUpdate: (next: DropshipBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

const ORDER_STATUSES: SupplierOrderWorkflowStatus[] = [
  'pending_supplier_purchase',
  'awaiting_approval',
  'supplier_order_submitted',
  'supplier_processing',
  'shipped',
  'in_transit',
  'delivered',
  'cancelled',
  'refund_requested',
  'refunded'
];

export const SupplierOrdersView: React.FC<SupplierOrdersProps> = ({
  bootstrap,
  permissions,
  storeOrders,
  onBootstrapUpdate,
  showToast
}) => {
  const [statusFilter, setStatusFilter] = useState<'all' | SupplierOrderWorkflowStatus>('all');
  const [isSyncingQueue, setIsSyncingQueue] = useState(false);
  const [reviewingOrder, setReviewingOrder] = useState<SupplierOrderRecord | null>(null);
  const [manualPoId, setManualPoId] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [isSubmittingPo, setIsSubmittingPo] = useState(false);

  const filteredOrders = useMemo(() => {
    if (statusFilter === 'all') return bootstrap.supplierOrders;
    return bootstrap.supplierOrders.filter((o) => o.status === statusFilter);
  }, [bootstrap.supplierOrders, statusFilter]);

  const handleSyncFromStore = async () => {
    setIsSyncingQueue(true);
    try {
      const res = await dropshipApi.syncStoreOrdersToQueue(storeOrders);
      onBootstrapUpdate(res.bootstrap);
      showToast(
        res.createdCount > 0
          ? `Detected ${res.createdCount} new dropshipping order(s) from BanglaXpress checkout.`
          : 'All store dropshipping orders are already in the supplier queue.'
      );
    } catch (err: any) {
      showToast(err?.message || 'Failed syncing store orders.');
    } finally {
      setIsSyncingQueue(false);
    }
  };

  const handleApproveAndSubmit = async (mode: 'api' | 'manual') => {
    if (!reviewingOrder) return;
    setIsSubmittingPo(true);
    try {
      const storeOrder = storeOrders.find((so) => so.id === reviewingOrder.bxOrderId);
      const res = await dropshipApi.approveAndSubmitOrder(reviewingOrder.id, {
        mode,
        manualExternalOrderId: manualPoId.trim() || undefined,
        shippingAddress: storeOrder
          ? {
              customerName: storeOrder.customerName,
              phone: storeOrder.phone,
              address: storeOrder.address,
              city: storeOrder.district || storeOrder.city || 'Dhaka'
            }
          : {
              customerName: reviewingOrder.customerName,
              phone: '',
              address: reviewingOrder.shippingCityDistrict,
              city: reviewingOrder.shippingCityDistrict
            },
        notes: poNotes.trim() || undefined
      });
      onBootstrapUpdate(res.bootstrap);
      setReviewingOrder(null);
      setManualPoId('');
      setPoNotes('');
      showToast('Supplier order approved & submitted.');
    } catch (err: any) {
      showToast(err?.message || 'Supplier order submission error.');
    } finally {
      setIsSubmittingPo(false);
    }
  };

  const handleStatusChange = async (orderId: string, nextStatus: SupplierOrderWorkflowStatus) => {
    try {
      const res = await dropshipApi.updateSupplierOrderStatus(orderId, { status: nextStatus });
      onBootstrapUpdate(res.bootstrap);
      showToast(`Order status updated to ${nextStatus.replace(/_/g, ' ')}.`);
    } catch (err: any) {
      showToast(err?.message || 'Status update failed.');
    }
  };

  return (
    <div className="space-y-4">
      <div className="bg-white rounded-xl border border-neutral-200 p-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">Supplier Order Fulfillment Queue</h2>
          <p className="text-xs text-slate-500">
            Explicit admin approval is strictly required before submitting any purchase order or funds to a supplier.
          </p>
        </div>
        <button
          type="button"
          disabled={isSyncingQueue}
          onClick={handleSyncFromStore}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-xs font-bold cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${isSyncingQueue ? 'animate-spin' : ''}`} />
          Sync BanglaXpress Store Orders
        </button>
      </div>

      {/* Status Filter Pills */}
      <div className="flex flex-wrap gap-1.5">
        <button
          type="button"
          onClick={() => setStatusFilter('all')}
          className={`px-3 py-1.5 rounded-lg text-xs font-semibold border cursor-pointer ${
            statusFilter === 'all'
              ? 'bg-slate-900 text-white border-slate-900'
              : 'bg-white text-slate-700 border-neutral-200 hover:bg-neutral-50'
          }`}
        >
          All ({bootstrap.supplierOrders.length})
        </button>
        {ORDER_STATUSES.map((st) => {
          const cnt = bootstrap.supplierOrders.filter((o) => o.status === st).length;
          return (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-semibold border capitalize cursor-pointer ${
                statusFilter === st
                  ? 'bg-[#006B3C] text-white border-[#006B3C]'
                  : 'bg-white text-slate-600 border-neutral-200 hover:bg-neutral-50'
              }`}
            >
              {st.replace(/_/g, ' ')} ({cnt})
            </button>
          );
        })}
      </div>

      <div className="bg-white rounded-xl border border-neutral-200 overflow-hidden">
        {filteredOrders.length === 0 ? (
          <div className="p-10 text-center text-xs text-slate-500">
            No supplier purchase orders in this status. Click "Sync BanglaXpress Store Orders" after placing an order with imported dropship items.
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-neutral-50 border-b border-neutral-200 text-slate-600">
                <tr>
                  <th className="px-4 py-2.5">BX Order / Customer</th>
                  <th className="px-4 py-2.5">Supplier</th>
                  <th className="px-4 py-2.5">Items</th>
                  <th className="px-4 py-2.5 text-right">Supplier Cost</th>
                  <th className="px-4 py-2.5 text-right">BX Total</th>
                  <th className="px-4 py-2.5 text-right">Est. Profit</th>
                  <th className="px-4 py-2.5">Status</th>
                  <th className="px-4 py-2.5 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100">
                {filteredOrders.map((ord) => (
                  <tr key={ord.id} className="hover:bg-neutral-50">
                    <td className="px-4 py-3">
                      <p className="font-mono font-bold text-slate-900">#{ord.bxOrderId}</p>
                      <p className="text-[11px] text-slate-600">
                        {ord.customerName} • {ord.shippingCityDistrict}
                      </p>
                      {ord.externalSupplierOrderId && (
                        <p className="text-[10px] font-mono text-[#006B3C]">
                          PO: {ord.externalSupplierOrderId}
                        </p>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-semibold text-slate-800">{ord.supplierName}</p>
                      <span className="text-[10px] text-slate-500">
                        {ord.submissionMode === 'api_supported' ? 'API Order Supported' : 'Manual Purchasing'}
                      </span>
                    </td>
                    <td className="px-4 py-3">
                      {ord.items.map((it) => (
                        <div key={it.id} className="text-[11px]">
                          <span className="font-semibold">{it.productName}</span> × {it.quantity}
                        </div>
                      ))}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums">
                      ৳{ord.totalSupplierCostBDT.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold">
                      ৳{ord.bxCustomerTotalBDT.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 text-right font-mono tabular-nums font-bold text-[#006B3C]">
                      ৳{ord.estimatedGrossProfitBDT.toLocaleString()}
                    </td>
                    <td className="px-4 py-3">
                      <select
                        disabled={!permissions.canManageOrders}
                        value={ord.status}
                        onChange={(e) =>
                          handleStatusChange(ord.id, e.target.value as SupplierOrderWorkflowStatus)
                        }
                        className="px-2 py-1 rounded border border-neutral-300 bg-white text-[11px] font-semibold"
                      >
                        {ORDER_STATUSES.map((s) => (
                          <option key={s} value={s}>
                            {s.replace(/_/g, ' ')}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-4 py-3 text-right">
                      {(ord.status === 'pending_supplier_purchase' ||
                        ord.status === 'awaiting_approval') && (
                        <button
                          type="button"
                          disabled={!permissions.canManageOrders}
                          onClick={() => setReviewingOrder(ord)}
                          className="px-3 py-1 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white text-[11px] font-bold disabled:opacity-50 cursor-pointer"
                        >
                          Approve & Submit
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* APPROVAL & SUBMISSION MODAL */}
      {reviewingOrder && (
        <div className="fixed inset-0 z-[70] bg-slate-900/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-neutral-200 w-full max-w-lg shadow-xl overflow-hidden text-xs">
            <div className="px-5 py-4 border-b border-neutral-200 flex items-center justify-between">
              <h3 className="text-sm font-bold text-slate-900">
                Approve & Submit Supplier Order (#{reviewingOrder.bxOrderId})
              </h3>
              <button
                type="button"
                onClick={() => setReviewingOrder(null)}
                className="p-1 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="p-3 rounded-lg bg-neutral-50 border border-neutral-200 space-y-1">
                <p>
                  <strong>Supplier:</strong> {reviewingOrder.supplierName}
                </p>
                <p>
                  <strong>Estimated Supplier Spend:</strong>{' '}
                  <span className="font-mono font-bold">
                    ৳{reviewingOrder.totalSupplierCostBDT.toLocaleString()}
                  </span>
                </p>
                <p>
                  <strong>Customer Delivery City:</strong> {reviewingOrder.shippingCityDistrict}
                </p>
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">
                  Manual External PO / Supplier Order ID (Required for Manual Purchasing)
                </label>
                <input
                  type="text"
                  value={manualPoId}
                  onChange={(e) => setManualPoId(e.target.value)}
                  placeholder="e.g. 1688-PO-93847291"
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300 font-mono"
                />
              </div>

              <div>
                <label className="block font-bold text-slate-800 mb-1">Purchasing Notes</label>
                <textarea
                  rows={2}
                  value={poNotes}
                  onChange={(e) => setPoNotes(e.target.value)}
                  placeholder="Optional warehouse / QC instruction..."
                  className="w-full px-3 py-2 rounded-lg border border-neutral-300"
                />
              </div>
            </div>

            <div className="px-5 py-3.5 bg-neutral-50 border-t border-neutral-200 flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={isSubmittingPo || !manualPoId.trim()}
                onClick={() => handleApproveAndSubmit('manual')}
                className="px-4 py-2 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-100 font-bold text-slate-800 disabled:opacity-50 cursor-pointer"
              >
                Record Manual PO Submission
              </button>
              {reviewingOrder.submissionMode === 'api_supported' && (
                <button
                  type="button"
                  disabled={isSubmittingPo}
                  onClick={() => handleApproveAndSubmit('api')}
                  className="px-4 py-2 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white font-bold disabled:opacity-50 cursor-pointer"
                >
                  {isSubmittingPo ? 'Submitting via API...' : 'Submit Live via Supplier API'}
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

// =========================================================================
// 3. SHIPMENT TRACKING VIEW
// =========================================================================
interface TrackingViewProps {
  bootstrap: DropshipBootstrapPayload;
  permissions: RolePermissions;
  onBootstrapUpdate: (next: DropshipBootstrapPayload) => void;
  showToast: (msg: string) => void;
}

export const ShipmentTrackingView: React.FC<TrackingViewProps> = ({
  bootstrap,
  permissions,
  onBootstrapUpdate,
  showToast
}) => {
  const [selectedOrderForTracking, setSelectedOrderForTracking] = useState<string>(
    bootstrap.supplierOrders[0]?.id || ''
  );
  const [trackForm, setTrackForm] = useState({
    trackingNumber: '',
    courierName: 'CJ Packet / YunExpress',
    shippingMethod: 'Express Air BD',
    dispatchDate: new Date().toISOString().slice(0, 10),
    estimatedArrival: '',
    currentStatus: 'in_transit' as SupplierShipmentRecord['currentStatus'],
    eventLocation: 'Shenzhen Warehouse',
    eventDescription: 'Parcel handed over to international carrier'
  });
  const [isSavingTrack, setIsSavingTrack] = useState(false);
  const [refreshingId, setRefreshingId] = useState<string | null>(null);

  const handleSaveManualTracking = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrderForTracking || !trackForm.trackingNumber.trim()) {
      showToast('Select a supplier order and provide a valid tracking number.');
      return;
    }
    setIsSavingTrack(true);
    try {
      const res = await dropshipApi.saveTrackingInfo(selectedOrderForTracking, {
        ...trackForm,
        estimatedArrival: trackForm.estimatedArrival.trim() || null
      });
      onBootstrapUpdate(res.bootstrap);
      setTrackForm((prev) => ({ ...prev, trackingNumber: '' }));
      showToast('Shipment tracking & timeline event saved.');
    } catch (err: any) {
      showToast(err?.message || 'Failed saving tracking info.');
    } finally {
      setIsSavingTrack(false);
    }
  };

  const handleRefreshApi = async (supplierOrderId: string) => {
    setRefreshingId(supplierOrderId);
    try {
      const res = await dropshipApi.refreshLiveTracking(supplierOrderId);
      onBootstrapUpdate(res.bootstrap);
      showToast('Live courier tracking synchronized.');
    } catch (err: any) {
      showToast(err?.message || 'Live tracking refresh unavailable for this order.');
    } finally {
      setRefreshingId(null);
    }
  };

  return (
    <div className="space-y-5">
      <div className="bg-white rounded-xl border border-neutral-200 p-5">
        <h2 className="text-base font-bold text-slate-900">
          Cross-Border Shipment Tracking & Fulfillment Timeline
        </h2>
        <p className="text-xs text-slate-500 mt-0.5">
          Sync tracking updates automatically where supported by supplier APIs, or record verified carrier tracking numbers manually.
        </p>
      </div>

      {/* Add / Update Tracking Form */}
      {bootstrap.supplierOrders.length > 0 && (
        <form
          onSubmit={handleSaveManualTracking}
          className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3 text-xs"
        >
          <h3 className="font-bold text-slate-900">Record / Update Carrier Tracking</h3>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Supplier Order</label>
              <select
                value={selectedOrderForTracking}
                onChange={(e) => setSelectedOrderForTracking(e.target.value)}
                className="w-full px-2.5 py-2 rounded-lg border border-neutral-300 bg-white font-mono"
              >
                {bootstrap.supplierOrders.map((o) => (
                  <option key={o.id} value={o.id}>
                    #{o.bxOrderId} ({o.supplierName})
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Tracking Number *</label>
              <input
                type="text"
                required
                value={trackForm.trackingNumber}
                onChange={(e) => setTrackForm({ ...trackForm, trackingNumber: e.target.value })}
                placeholder="YT24089100239CN"
                className="w-full px-2.5 py-2 rounded-lg border border-neutral-300 font-mono"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Courier Name</label>
              <input
                type="text"
                value={trackForm.courierName}
                onChange={(e) => setTrackForm({ ...trackForm, courierName: e.target.value })}
                className="w-full px-2.5 py-2 rounded-lg border border-neutral-300"
              />
            </div>
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Current Status</label>
              <select
                value={trackForm.currentStatus}
                onChange={(e) =>
                  setTrackForm({
                    ...trackForm,
                    currentStatus: e.target.value as SupplierShipmentRecord['currentStatus']
                  })
                }
                className="w-full px-2.5 py-2 rounded-lg border border-neutral-300 bg-white"
              >
                <option value="label_created">Label Created</option>
                <option value="picked_up">Picked Up</option>
                <option value="in_transit">In Transit</option>
                <option value="customs_clearance">BD Customs Clearance</option>
                <option value="out_for_delivery">Out for Delivery</option>
                <option value="delivered">Delivered</option>
                <option value="exception">Exception</option>
              </select>
            </div>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 items-end">
            <div>
              <label className="block font-semibold text-slate-700 mb-1">Location</label>
              <input
                type="text"
                value={trackForm.eventLocation}
                onChange={(e) => setTrackForm({ ...trackForm, eventLocation: e.target.value })}
                className="w-full px-2.5 py-2 rounded-lg border border-neutral-300"
              />
            </div>
            <div className="sm:col-span-2">
              <label className="block font-semibold text-slate-700 mb-1">Event Note</label>
              <input
                type="text"
                value={trackForm.eventDescription}
                onChange={(e) => setTrackForm({ ...trackForm, eventDescription: e.target.value })}
                className="w-full px-2.5 py-2 rounded-lg border border-neutral-300"
              />
            </div>
            <button
              type="submit"
              disabled={isSavingTrack || !permissions.canManageOrders}
              className="py-2 px-4 rounded-lg bg-[#006B3C] hover:bg-[#004F2D] text-white font-bold cursor-pointer"
            >
              {isSavingTrack ? 'Saving...' : 'Save Tracking'}
            </button>
          </div>
        </form>
      )}

      {/* Active Shipments List */}
      <div className="space-y-3">
        {bootstrap.shipments.length === 0 ? (
          <div className="bg-white rounded-xl border border-neutral-200 p-10 text-center text-xs text-slate-500">
            No supplier shipments recorded yet. Submit a Supplier Order first to track fulfillment.
          </div>
        ) : (
          bootstrap.shipments.map((sh) => (
            <div
              key={sh.id}
              className="bg-white rounded-xl border border-neutral-200 p-5 space-y-3 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-3">
                <div>
                  <div className="flex items-center gap-2">
                    <Truck className="w-4 h-4 text-[#006B3C]" />
                    <span className="font-mono font-bold text-slate-900 text-sm">
                      {sh.trackingNumber}
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 text-[#006B3C] border border-emerald-200 text-[10px] font-bold uppercase">
                      {sh.currentStatus.replace(/_/g, ' ')}
                    </span>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    BX Order: <strong className="font-mono">#{sh.bxOrderId}</strong> • Supplier:{' '}
                    <strong>{sh.supplierName}</strong> • Courier: <strong>{sh.courierName}</strong> (
                    {sh.shippingMethod})
                    {sh.estimatedArrival ? ` • ETA: ${sh.estimatedArrival}` : ''}
                  </p>
                </div>
                <button
                  type="button"
                  disabled={refreshingId === sh.supplierOrderId}
                  onClick={() => handleRefreshApi(sh.supplierOrderId)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white hover:bg-neutral-50 font-semibold cursor-pointer"
                >
                  <RefreshCw
                    className={`w-3.5 h-3.5 ${refreshingId === sh.supplierOrderId ? 'animate-spin' : ''}`}
                  />
                  Refresh API Tracking
                </button>
              </div>

              <div className="space-y-2 pl-2 border-l-2 border-neutral-200 ml-1">
                {sh.events.map((ev) => (
                  <div key={ev.id} className="pl-3 relative">
                    <span className="w-2 h-2 rounded-full bg-[#006B3C] absolute -left-[5px] top-1.5" />
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-bold text-slate-800">
                        {ev.statusLabel} — {ev.location}
                      </p>
                      <span className="text-[10px] font-mono text-slate-400">
                        {new Date(ev.timestamp).toLocaleString()} ({ev.source})
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600">{ev.description}</p>
                  </div>
                ))}
              </div>
            </div>
          ))
        )}
      </div>
    </div>
  );
};
